import { getSupabaseAdminClient, getSupabaseServerClient } from "./clients";
import { asLocalRow, currentUserId, unwrap } from "./shared";
import {
  mapWatchlistRow,
  mapWatchedEpisodeRow,
  mapWatchedMovieRow,
  rowToProfile,
} from "../local/helpers";
import { normalizeUsername } from "../local/auth";
import type { MediaType } from "@/types/media";
import type { AuthErrorCode, Failure } from "../types";
import type { ProfileRow } from "../local/helpers";
import type {
  FavoriteGenreRecord,
  ProfileRecord,
  Result,
  Store,
  UpdateProfileInput,
  WatchlistInput,
  WatchedEpisodeInput,
  WatchedMovieInput,
} from "../types";

const fail = (error: AuthErrorCode, message: string): Failure => ({ ok: false, error, message });

export function createSupabaseLibraryMethods(): Pick<
  Store,
  | "getProfile"
  | "updateProfile"
  | "getFavoriteGenres"
  | "setFavoriteGenres"
  | "getWatchlist"
  | "getWatchlistKeys"
  | "toggleWatchlist"
  | "removeWatchlist"
  | "getWatchedMovies"
  | "setMovieWatched"
  | "toggleWatchedMovie"
  | "getWatchedEpisodes"
  | "setEpisodeWatched"
  | "toggleWatchedEpisode"
> {
  return {
    async getProfile(userId: string): Promise<ProfileRecord | null> {
      const admin = getSupabaseAdminClient();
      const [profileRes, userRes] = await Promise.all([
        admin.from("profiles").select("*").eq("id", userId).maybeSingle(),
        admin.auth.admin.getUserById(userId),
      ]);
      if (!profileRes.data) return null;
      return rowToProfile(
        {
          ...(profileRes.data as unknown as Record<string, unknown>),
          banned: (profileRes.data as unknown as { banned?: boolean }).banned ? 1 : 0,
        } as unknown as ProfileRow,
        Boolean(userRes.data.user?.email_confirmed_at),
      );
    },

    async updateProfile(userId: string, input: UpdateProfileInput) {
      const username = normalizeUsername(input.username);
      if (!username) return fail("INVALID_INPUT", "Usernames must be 3–24 characters using lowercase letters, numbers or underscores.");
      const displayName = String(input.displayName ?? "").trim();
      if (displayName.length < 1 || displayName.length > 50) return fail("INVALID_INPUT", "Display name must be between 1 and 50 characters.");
      const bio = String(input.bio ?? "").trim();
      if (bio.length > 300) return fail("INVALID_INPUT", "Bio must be 300 characters or fewer.");
      let avatarUrl: string | null = null;
      if (input.avatarUrl) {
        try {
          const url = new URL(input.avatarUrl);
          if (url.protocol !== "https:") return fail("INVALID_INPUT", "Avatar URL must be https://.");
          avatarUrl = url.toString();
        } catch {
          return fail("INVALID_INPUT", "Avatar URL must be a valid https:// image URL.");
        }
      }
      const supa = await getSupabaseServerClient();
      const { error: taken } = await supa.from("profiles").select("id").eq("username", username).neq("id", userId).maybeSingle();
      if (taken) return fail("USERNAME_TAKEN", "That username is already taken.");
      const { error } = await supa
        .from("profiles")
        .update({ username, display_name: displayName, bio, avatar_url: avatarUrl, updated_at: new Date().toISOString() })
        .eq("id", userId);
      if (error) return fail("UNKNOWN", error.message);
      const profile = await this.getProfile(userId);
      if (!profile) return fail("NOT_FOUND", "Profile not found.");
      return { ok: true as const, profile };
    },

    async getFavoriteGenres(userId: string): Promise<FavoriteGenreRecord[]> {
      const supa = await getSupabaseServerClient();
      const rows = unwrap(await supa.from("favorite_genres").select("media_type, genre_id, genre_name").eq("user_id", userId));
      return (rows ?? []).map((r) => ({
        mediaType: r.media_type as MediaType,
        genreId: Number(r.genre_id),
        genreName: String(r.genre_name),
      }));
    },

    async setFavoriteGenres(userId: string, genres: FavoriteGenreRecord[]) {
      const supa = await getSupabaseServerClient();
      const clean = genres
        .filter((g) => (g.mediaType === "movie" || g.mediaType === "tv") && Number.isInteger(g.genreId) && g.genreId > 0)
        .slice(0, 24)
        .map((g) => ({
          user_id: userId,
          media_type: g.mediaType,
          genre_id: g.genreId,
          genre_name: String(g.genreName ?? "").trim().slice(0, 60),
        }))
        .filter((g) => g.genre_name.length > 0);
      // Requires an RLS delete policy for own rows (migration provides it).
      const { error: delError } = await supa.from("favorite_genres").delete().eq("user_id", userId);
      if (delError) return fail("UNKNOWN", delError.message);
      if (clean.length > 0) {
        const { error } = await supa.from("favorite_genres").upsert(clean, { onConflict: "user_id,media_type,genre_id" });
        if (error) return fail("UNKNOWN", error.message);
      }
      return { ok: true as const };
    },

    async getWatchlist(userId: string) {
      const supa = await getSupabaseServerClient();
      const rows = unwrap(await supa.from("watchlists").select("*").eq("user_id", userId).order("added_at", { ascending: false }));
      return (rows ?? []).map((r) => mapWatchlistRow(asLocalRow(r as Record<string, unknown>)));
    },

    async getWatchlistKeys(userId: string) {
      const supa = await getSupabaseServerClient();
      const rows = unwrap(await supa.from("watchlists").select("media_type, tmdb_id").eq("user_id", userId));
      return (rows ?? []).map((r) => `${r.media_type}:${Number(r.tmdb_id)}`);
    },

    async toggleWatchlist(userId: string, item: WatchlistInput) {
      if ((item.mediaType !== "movie" && item.mediaType !== "tv") || !Number.isInteger(item.tmdbId) || item.tmdbId <= 0) {
        return fail("INVALID_INPUT", "Invalid title.");
      }
      const title = String(item.title ?? "").trim().slice(0, 300);
      if (!title) return fail("INVALID_INPUT", "Title is required.");
      const supa = await getSupabaseServerClient();
      const { data: existing } = await supa
        .from("watchlists")
        .select("id")
        .eq("user_id", userId)
        .eq("media_type", item.mediaType)
        .eq("tmdb_id", item.tmdbId)
        .maybeSingle();
      if (existing) {
        const { error } = await supa.from("watchlists").delete().eq("id", existing.id);
        if (error) return fail("UNKNOWN", error.message);
        return { ok: true as const, added: false };
      }
      const { error } = await supa.from("watchlists").insert({
        user_id: userId,
        media_type: item.mediaType,
        tmdb_id: item.tmdbId,
        title,
        poster_path: item.posterPath ?? null,
        backdrop_path: item.backdropPath ?? null,
        release_year: item.releaseYear ?? null,
        rating: Number(item.rating ?? 0),
        genre_ids: item.genreIds ?? [],
      });
      if (error) return fail("UNKNOWN", error.message);
      return { ok: true as const, added: true };
    },

    async removeWatchlist(userId: string, mediaType: MediaType, tmdbId: number) {
      const supa = await getSupabaseServerClient();
      const { error } = await supa
        .from("watchlists")
        .delete()
        .eq("user_id", userId)
        .eq("media_type", mediaType)
        .eq("tmdb_id", tmdbId);
      if (error) return fail("UNKNOWN", error.message);
      return { ok: true as const };
    },

    async getWatchedMovies(userId: string) {
      const supa = await getSupabaseServerClient();
      const rows = unwrap(await supa.from("watched_movies").select("*").eq("user_id", userId).order("watched_at", { ascending: false }));
      return (rows ?? []).map((r) => mapWatchedMovieRow(asLocalRow(r as Record<string, unknown>)));
    },

    async setMovieWatched(userId: string, movie: WatchedMovieInput, watched: boolean) {
      if (!Number.isInteger(movie.movieId) || movie.movieId <= 0) return fail("INVALID_INPUT", "Invalid movie.");
      const supa = await getSupabaseServerClient();
      if (!watched) {
        const { error } = await supa.from("watched_movies").delete().eq("user_id", userId).eq("movie_id", movie.movieId);
        if (error) return fail("UNKNOWN", error.message);
        return { ok: true as const, watched };
      }
      const { error } = await supa.from("watched_movies").upsert(
        {
          user_id: userId,
          movie_id: movie.movieId,
          title: String(movie.title ?? "").trim().slice(0, 300) || "Untitled",
          poster_path: movie.posterPath ?? null,
          backdrop_path: movie.backdropPath ?? null,
          release_year: movie.releaseYear ?? null,
          runtime: movie.runtime ?? null,
          genre_ids: movie.genreIds ?? [],
          watched_at: new Date().toISOString(),
        },
        { onConflict: "user_id,movie_id" },
      );
      if (error) return fail("UNKNOWN", error.message);
      return { ok: true as const, watched };
    },

    async toggleWatchedMovie(userId: string, movie: WatchedMovieInput) {
      const supa = await getSupabaseServerClient();
      const { data: existing } = await supa.from("watched_movies").select("id").eq("user_id", userId).eq("movie_id", movie.movieId).maybeSingle();
      return this.setMovieWatched(userId, movie, !existing);
    },

    async getWatchedEpisodes(userId: string, showId?: number) {
      const supa = await getSupabaseServerClient();
      let query = supa.from("watched_episodes").select("*").eq("user_id", userId);
      if (showId !== undefined) query = query.eq("show_id", showId).order("season_number").order("episode_number");
      else query = query.order("watched_at", { ascending: false });
      const rows = unwrap(await query);
      return (rows ?? []).map((r) => mapWatchedEpisodeRow(r as Record<string, unknown>));
    },

    async setEpisodeWatched(userId: string, ep: WatchedEpisodeInput, watched: boolean) {
      if (!Number.isInteger(ep.showId) || ep.showId <= 0 || ep.seasonNumber < 0 || ep.episodeNumber < 1) {
        return fail("INVALID_INPUT", "Invalid episode.");
      }
      const supa = await getSupabaseServerClient();
      const match = { user_id: userId, show_id: ep.showId, season_number: ep.seasonNumber, episode_number: ep.episodeNumber };
      if (!watched) {
        const { error } = await supa.from("watched_episodes").delete().match(match);
        if (error) return fail("UNKNOWN", error.message);
        return { ok: true as const, watched };
      }
      const { error } = await supa.from("watched_episodes").upsert(
        {
          ...match,
          episode_title: String(ep.episodeTitle ?? "").trim().slice(0, 300) || `Episode ${ep.episodeNumber}`,
          show_title: String(ep.showTitle ?? "").trim().slice(0, 300) || "Untitled",
          still_path: ep.stillPath ?? null,
          runtime: ep.runtime ?? null,
          watched_at: new Date().toISOString(),
        },
        { onConflict: "user_id,show_id,season_number,episode_number" },
      );
      if (error) return fail("UNKNOWN", error.message);
      return { ok: true as const, watched };
    },

    async toggleWatchedEpisode(userId: string, ep: WatchedEpisodeInput) {
      const supa = await getSupabaseServerClient();
      const { data: existing } = await supa
        .from("watched_episodes")
        .select("id")
        .match({ user_id: userId, show_id: ep.showId, season_number: ep.seasonNumber, episode_number: ep.episodeNumber })
        .maybeSingle();
      return this.setEpisodeWatched(userId, ep, !existing);
    },
  };
}

export { currentUserId };
