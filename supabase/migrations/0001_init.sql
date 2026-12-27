-- Lumière initial schema (Supabase / PostgreSQL)
-- Run via `supabase db push` or paste into the Supabase SQL editor.
-- Row Level Security is enabled on every table; admin writes use the service role key
-- on the server only, never in the browser.

create extension if not exists pgcrypto;

-- ─────────────────────────── Helper functions ───────────────────────────

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin' and coalesce(banned, false) = false
  );
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  desired_username text;
  desired_name text;
begin
  desired_username := lower(regexp_replace(
    coalesce(new.raw_user_meta_data->>'username', split_part(new.email, '@', 1), 'viewer'),
    '[^a-z0-9_]', '', 'g'
  ));
  if length(desired_username) < 3 then
    desired_username := 'u' || substr(replace(new.id::text, '-', ''), 1, 12);
  end if;
  -- Avoid unique username collisions on signup.
  while exists (select 1 from public.profiles where username = desired_username) loop
    desired_username := desired_username || substr(replace(new.id::text, '-', ''), 1, 3);
  end loop;

  desired_name := coalesce(nullif(trim(new.raw_user_meta_data->>'display_name'), ''), desired_username);

  insert into public.profiles (id, username, display_name, role)
  values (new.id, desired_username, desired_name, 'user')
  on conflict (id) do nothing;

  return new;
end;
$$;

create or replace function public.prevent_profile_privilege_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    new.role := old.role;
    new.banned := old.banned;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

-- ───────────────────────────── Profiles ─────────────────────────────────

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9_]{3,24}$'),
  display_name text not null check (char_length(display_name) between 1 and 50),
  avatar_url text,
  bio text not null default '',
  role text not null default 'user' check (role in ('user', 'admin')),
  banned boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

drop trigger if exists prevent_profile_escalation on public.profiles;
create trigger prevent_profile_escalation
  before update on public.profiles
  for each row execute function public.prevent_profile_privilege_escalation();

-- ───────────────────────────── Watchlists ───────────────────────────────

create table if not exists public.watchlists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  media_type text not null check (media_type in ('movie', 'tv')),
  tmdb_id integer not null check (tmdb_id > 0),
  title text not null,
  poster_path text,
  backdrop_path text,
  release_year integer,
  rating real not null default 0,
  genre_ids jsonb not null default '[]'::jsonb,
  added_at timestamptz not null default now(),
  unique (user_id, media_type, tmdb_id)
);
create index if not exists idx_watchlists_user_added on public.watchlists(user_id, added_at desc);

-- ──────────────────────────── Watched titles ────────────────────────────

create table if not exists public.watched_movies (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  movie_id integer not null check (movie_id > 0),
  title text not null,
  poster_path text,
  backdrop_path text,
  release_year integer,
  runtime integer,
  genre_ids jsonb not null default '[]'::jsonb,
  watched_at timestamptz not null default now(),
  unique (user_id, movie_id)
);
create index if not exists idx_watched_movies_user on public.watched_movies(user_id, watched_at desc);

create table if not exists public.watched_episodes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  show_id integer not null check (show_id > 0),
  season_number integer not null check (season_number >= 0),
  episode_number integer not null check (episode_number >= 1),
  episode_title text not null,
  show_title text not null,
  still_path text,
  runtime integer,
  watched_at timestamptz not null default now(),
  unique (user_id, show_id, season_number, episode_number)
);
create index if not exists idx_watched_episodes_user_show on public.watched_episodes(user_id, show_id);
create index if not exists idx_watched_episodes_user_watched on public.watched_episodes(user_id, watched_at desc);

-- ──────────────────────── History & continue watching ───────────────────

create table if not exists public.viewing_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  media_type text not null check (media_type in ('movie', 'tv')),
  tmdb_id integer not null check (tmdb_id > 0),
  season_number integer not null default 0,
  episode_number integer not null default 0,
  title text not null,
  episode_title text,
  poster_path text,
  backdrop_path text,
  viewed_at timestamptz not null default now(),
  unique (user_id, media_type, tmdb_id, season_number, episode_number)
);
create index if not exists idx_viewing_history_user_viewed on public.viewing_history(user_id, viewed_at desc);

create table if not exists public.continue_watching (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  media_type text not null check (media_type in ('movie', 'tv')),
  tmdb_id integer not null check (tmdb_id > 0),
  season_number integer not null default 0,
  episode_number integer not null default 0,
  title text not null,
  episode_title text,
  poster_path text,
  backdrop_path text,
  progress_seconds double precision not null default 0,
  duration_seconds double precision not null default 0,
  updated_at timestamptz not null default now(),
  unique (user_id, media_type, tmdb_id, season_number, episode_number)
);
create index if not exists idx_continue_watching_user_updated on public.continue_watching(user_id, updated_at desc);

create table if not exists public.favorite_genres (
  user_id uuid not null references public.profiles(id) on delete cascade,
  media_type text not null check (media_type in ('movie', 'tv')),
  genre_id integer not null check (genre_id > 0),
  genre_name text not null,
  primary key (user_id, media_type, genre_id)
);

-- ────────────────────── Providers & site configuration ─────────────────

create table if not exists public.providers (
  id text primary key,
  name text not null,
  base_url text not null default '',
  logo text not null default '',
  enabled boolean not null default false,
  position integer not null default 0,
  config jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.provider_settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.site_settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  variant text not null default 'info' check (variant in ('info', 'success', 'warning')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.featured_content (
  media_type text not null check (media_type in ('movie', 'tv')),
  tmdb_id integer not null check (tmdb_id > 0),
  position integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (media_type, tmdb_id)
);

-- ──────────────────── Reports, errors & audit logs ──────────────────────

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  provider_id text,
  media_type text,
  tmdb_id integer,
  title text,
  category text not null,
  message text not null,
  status text not null default 'open' check (status in ('open', 'reviewing', 'resolved', 'dismissed')),
  admin_note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_reports_status_created on public.reports(status, created_at desc);

create table if not exists public.playback_errors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  provider_id text not null,
  media_type text not null check (media_type in ('movie', 'tv')),
  tmdb_id integer not null,
  season_number integer,
  episode_number integer,
  message text not null,
  resolved boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists idx_playback_errors_resolved on public.playback_errors(resolved, created_at desc);

create table if not exists public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid,
  actor_email text not null,
  action text not null,
  target_type text not null,
  target_id text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_audit_created on public.admin_audit_logs(created_at desc);

-- ──────────────────────────── Row Level Security ────────────────────────

alter table public.profiles enable row level security;
alter table public.watchlists enable row level security;
alter table public.watched_movies enable row level security;
alter table public.watched_episodes enable row level security;
alter table public.viewing_history enable row level security;
alter table public.continue_watching enable row level security;
alter table public.favorite_genres enable row level security;
alter table public.providers enable row level security;
alter table public.provider_settings enable row level security;
alter table public.site_settings enable row level security;
alter table public.announcements enable row level security;
alter table public.featured_content enable row level security;
alter table public.reports enable row level security;
alter table public.playback_errors enable row level security;
alter table public.admin_audit_logs enable row level security;

-- Public profile directory (banned users hidden from non-admins)
drop policy if exists "profiles_read" on public.profiles;
create policy "profiles_read" on public.profiles for select
  using (banned = false or auth.uid() = id or public.is_admin());
drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles for update
  using (auth.uid() = id) with check (auth.uid() = id);

-- Own-row policies for all user-generated data
do $$
declare t text;
begin
  foreach t in array array[
    'watchlists', 'watched_movies', 'watched_episodes',
    'viewing_history', 'continue_watching', 'favorite_genres'
  ] loop
    execute format('drop policy if exists %I on public.%I', 'own_select', t);
    execute format('create policy own_select on public.%I for select using (auth.uid() = user_id)', t);
    execute format('drop policy if exists %I on public.%I', 'own_insert', t);
    execute format('create policy own_insert on public.%I for insert with check (auth.uid() = user_id)', t);
    execute format('drop policy if exists %I on public.%I', 'own_update', t);
    execute format('create policy own_update on public.%I for update using (auth.uid() = user_id) with check (auth.uid() = user_id)', t);
    execute format('drop policy if exists %I on public.%I', 'own_delete', t);
    execute format('create policy own_delete on public.%I for delete using (auth.uid() = user_id)', t);
  end loop;
end $$;

-- Public configuration (no secrets stored here); writes admin only
do $$
declare t text;
begin
  foreach t in array array['providers', 'provider_settings', 'site_settings', 'featured_content'] loop
    execute format('drop policy if exists %I on public.%I', 'config_read', t);
    execute format('create policy config_read on public.%I for select using (true)', t);
    execute format('drop policy if exists %I on public.%I', 'config_admin_write', t);
    execute format('create policy config_admin_write on public.%I for all using (public.is_admin()) with check (public.is_admin())', t);
  end loop;
end $$;

drop policy if exists "announcements_read" on public.announcements;
create policy "announcements_read" on public.announcements for select using (active = true or public.is_admin());
drop policy if exists "announcements_admin_write" on public.announcements;
create policy "announcements_admin_write" on public.announcements for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "reports_insert" on public.reports;
create policy "reports_insert" on public.reports for insert
  with check (auth.uid() is null or auth.uid() = user_id);
drop policy if exists "reports_select" on public.reports;
create policy "reports_select" on public.reports for select
  using (auth.uid() = user_id or public.is_admin());
drop policy if exists "reports_admin_write" on public.reports;
create policy "reports_admin_write" on public.reports for update
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "playback_errors_insert" on public.playback_errors;
create policy "playback_errors_insert" on public.playback_errors for insert
  with check (auth.uid() is null or auth.uid() = user_id);
drop policy if exists "playback_errors_admin_read" on public.playback_errors;
create policy "playback_errors_admin_read" on public.playback_errors for select using (public.is_admin());
drop policy if exists "playback_errors_admin_write" on public.playback_errors;
create policy "playback_errors_admin_write" on public.playback_errors for update
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "audit_admin_read" on public.admin_audit_logs;
create policy "audit_admin_read" on public.admin_audit_logs for select using (public.is_admin());

-- Default provider configuration (safe public settings only)
insert into public.providers (id, name, base_url, logo, enabled, position)
values
  ('vidlink', 'VidLink', 'https://vidlink.pro', '/providers/vidlink.svg', true, 1),
  ('vidfast', 'VidFast', 'https://vidfast.vc', '/providers/vidfast.svg', true, 2),
  ('videasy', 'VidEasy', 'https://videasy.ws', '/providers/videasy.svg', true, 3),
  ('vidcore', 'VidCore', 'https://vidcore.org', '/providers/vidcore.svg', true, 4),
  ('vidsrc', 'VidSrc', 'https://vidsrc.sh', '/providers/vidsrc.svg', true, 5),
  ('vidnest', 'VidNest', 'https://vidnest.fun', '/providers/vidnest.svg', true, 6),
  ('vidup', 'VidUp', 'https://vidup.to', '/providers/vidup.svg', true, 7),
  ('vidzee', 'VidZee', 'https://vidzee.wtf', '/providers/vidzee.svg', true, 8),
  ('vidbolt', 'VidBolt', 'https://vidbolt.pro', '/providers/vidbolt.svg', false, 9),
  ('adrock', 'AdRock', '', '/providers/adrock.svg', false, 10)
on conflict (id) do nothing;

insert into public.provider_settings (key, value) values
  ('default_provider', 'vidlink'),
  ('autoplay', 'false'),
  ('accent_color', '#e7b45c'),
  ('subtitle_language', 'en')
on conflict (key) do nothing;

insert into public.site_settings (key, value) values
  ('site_name', 'Lumière'),
  ('tagline', 'Stories in the dark.'),
  ('description', 'Discover films and series, keep your watchlist in sync, and watch with your preferred provider.'),
  ('hero_rotation_seconds', '8')
on conflict (key) do nothing;
