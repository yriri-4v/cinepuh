import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { devLinksAllowed, sendEmail, emailDeliveryConfigured } from "@/lib/email";
import { SITE } from "@/lib/config/site";
import type { MediaType } from "@/types/media";
import type {
  AdminUserRecord,
  AnnouncementRecord,
  AuditLogRecord,
  AuthUser,
  HistoryRecord,
  PlaybackErrorRecord,
  ProfileRecord,
  ProgressRecord,
  ProviderConfigRow,
  ReportRecord,
  Role,
  WatchlistRecord,
  WatchedEpisodeRecord,
  WatchedMovieRecord,
} from "../types";
import type { ProviderBuildOptions } from "@/lib/providers/types";

/* ───────────────────────── Password hashing ───────────────────────── */

const SCRYPT_OPTS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 } as const;

export function hashPasswordSync(password: string): string {
  const salt = randomBytes(16);
  const derived = scryptSync(password, salt, 64, SCRYPT_OPTS);
  return `scrypt$${salt.toString("hex")}$${derived.toString("hex")}`;
}

export function verifyPasswordSync(password: string, stored: string): boolean {
  try {
    const [scheme, saltHex, hashHex] = stored.split("$");
    if (scheme !== "scrypt" || !saltHex || !hashHex) return false;
    const salt = Buffer.from(saltHex, "hex");
    const expected = Buffer.from(hashHex, "hex");
    const actual = scryptSync(password, salt, expected.length, SCRYPT_OPTS);
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

/** Constant-ish-time rejection when an account does not exist. */
export function burnPasswordCheck(password: string): void {
  try {
    scryptSync(password, "lumiere-dummy-salt", 64, SCRYPT_OPTS);
  } catch {
    /* ignore */
  }
}

/* ──────────────────────────── Tokens ─────────────────────────────── */

export function newRawToken(): string {
  return randomBytes(32).toString("hex");
}

export function hashToken(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function addMs(ms: number, from = Date.now()): string {
  return new Date(from + ms).toISOString();
}

export function isExpired(iso: string | null | undefined): boolean {
  if (!iso) return true;
  return new Date(iso).getTime() <= Date.now();
}

export function adminEmails(): string[] {
  return (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function shouldExposeDevLinks(force?: boolean): boolean {
  return force === true || devLinksAllowed();
}

/* ─────────────────────────── Row types ───────────────────────────── */

export interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  email_verified_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProfileRow {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  bio: string;
  role: string;
  banned: number;
  created_at: string;
}

export interface SessionUserRow {
  id: string;
  email: string;
  email_verified_at: string | null;
  role: string;
  banned: number;
  created_at: string;
}

/* ─────────────────────────── Row mappers ─────────────────────────── */

export function toRole(value: unknown): Role {
  return value === "admin" ? "admin" : "user";
}

export function rowToAuthUser(row: SessionUserRow): AuthUser {
  return {
    id: row.id,
    email: row.email,
    emailVerified: Boolean(row.email_verified_at),
    role: toRole(row.role),
    banned: Boolean(row.banned),
    createdAt: row.created_at,
  };
}

export function rowToProfile(row: ProfileRow, emailVerified = false): ProfileRecord {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    avatarUrl: row.avatar_url,
    bio: row.bio ?? "",
    role: toRole(row.role),
    banned: Boolean(row.banned),
    emailVerified,
    createdAt: row.created_at,
  };
}

export function parseJson<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== "string") return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function parseNumberArray(raw: unknown): number[] {
  const arr = parseJson<unknown>(raw, []);
  return Array.isArray(arr) ? arr.filter((n): n is number => typeof n === "number" && Number.isFinite(n)) : [];
}

export function sanitizeProviderConfig(raw: unknown): ProviderBuildOptions {
  const out: ProviderBuildOptions = {};
  if (!raw || typeof raw !== "object") return out;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.autoplay === "boolean") out.autoplay = obj.autoplay;
  if (typeof obj.accentColor === "string" && /^#?[0-9a-fA-F]{6}$/.test(obj.accentColor)) {
    out.accentColor = `#${obj.accentColor.replace(/^#/, "").toLowerCase()}`;
  }
  if (typeof obj.subtitleLanguage === "string" && /^[a-z]{2,3}$/.test(obj.subtitleLanguage)) {
    out.subtitleLanguage = obj.subtitleLanguage;
  }
  if (typeof obj.server === "string" && /^[a-z]{2,16}$/.test(obj.server)) out.server = obj.server;
  return out;
}

/* ───────────────────────── Record mappers ────────────────────────── */

export function mapWatchlistRow(r: Record<string, unknown>): WatchlistRecord {
  return {
    id: String(r.id),
    userId: String(r.user_id),
    mediaType: r.media_type as MediaType,
    tmdbId: Number(r.tmdb_id),
    title: String(r.title),
    posterPath: (r.poster_path as string | null) ?? null,
    backdropPath: (r.backdrop_path as string | null) ?? null,
    releaseYear: r.release_year === null || r.release_year === undefined ? null : Number(r.release_year),
    rating: Number(r.rating ?? 0),
    genreIds: parseNumberArray(r.genre_ids),
    addedAt: String(r.added_at),
  };
}

export function mapWatchedMovieRow(r: Record<string, unknown>): WatchedMovieRecord {
  return {
    id: String(r.id),
    userId: String(r.user_id),
    movieId: Number(r.movie_id),
    title: String(r.title),
    posterPath: (r.poster_path as string | null) ?? null,
    backdropPath: (r.backdrop_path as string | null) ?? null,
    releaseYear: r.release_year === null || r.release_year === undefined ? null : Number(r.release_year),
    runtime: r.runtime === null || r.runtime === undefined ? null : Number(r.runtime),
    genreIds: parseNumberArray(r.genre_ids),
    watchedAt: String(r.watched_at),
  };
}

export function mapWatchedEpisodeRow(r: Record<string, unknown>): WatchedEpisodeRecord {
  return {
    id: String(r.id),
    userId: String(r.user_id),
    showId: Number(r.show_id),
    seasonNumber: Number(r.season_number),
    episodeNumber: Number(r.episode_number),
    episodeTitle: String(r.episode_title),
    showTitle: String(r.show_title),
    stillPath: (r.still_path as string | null) ?? null,
    runtime: r.runtime === null || r.runtime === undefined ? null : Number(r.runtime),
    watchedAt: String(r.watched_at),
  };
}

function seasonOrNull(n: unknown): number | null {
  const value = Number(n ?? 0);
  return value > 0 ? value : null;
}

export function mapHistoryRow(r: Record<string, unknown>): HistoryRecord {
  return {
    id: String(r.id),
    userId: String(r.user_id),
    mediaType: r.media_type as MediaType,
    tmdbId: Number(r.tmdb_id),
    seasonNumber: seasonOrNull(r.season_number),
    episodeNumber: seasonOrNull(r.episode_number),
    title: String(r.title),
    episodeTitle: (r.episode_title as string | null) ?? null,
    posterPath: (r.poster_path as string | null) ?? null,
    backdropPath: (r.backdrop_path as string | null) ?? null,
    viewedAt: String(r.viewed_at),
  };
}

export function mapProgressRow(r: Record<string, unknown>): ProgressRecord {
  return {
    id: String(r.id),
    userId: String(r.user_id),
    mediaType: r.media_type as MediaType,
    tmdbId: Number(r.tmdb_id),
    seasonNumber: seasonOrNull(r.season_number),
    episodeNumber: seasonOrNull(r.episode_number),
    title: String(r.title),
    episodeTitle: (r.episode_title as string | null) ?? null,
    posterPath: (r.poster_path as string | null) ?? null,
    backdropPath: (r.backdrop_path as string | null) ?? null,
    progressSeconds: Number(r.progress_seconds ?? 0),
    durationSeconds: Number(r.duration_seconds ?? 0),
    updatedAt: String(r.updated_at),
  };
}

export function mapProviderRow(r: Record<string, unknown>): ProviderConfigRow {
  return {
    id: String(r.id),
    name: String(r.name),
    baseUrl: String(r.base_url ?? ""),
    logo: String(r.logo ?? ""),
    enabled: Boolean(r.enabled),
    position: Number(r.position ?? 0),
    config: sanitizeProviderConfig(parseJson<unknown>(r.config, {})),
    updatedAt: String(r.updated_at),
  };
}

export function mapAnnouncementRow(r: Record<string, unknown>): AnnouncementRecord {
  const variant = r.variant === "success" || r.variant === "warning" ? r.variant : "info";
  return {
    id: String(r.id),
    title: String(r.title),
    body: String(r.body),
    variant,
    active: Boolean(r.active),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

export function mapReportRow(r: Record<string, unknown>): ReportRecord {
  const status = ["open", "reviewing", "resolved", "dismissed"].includes(String(r.status)) ? String(r.status) : "open";
  return {
    id: String(r.id),
    userId: (r.user_id as string | null) ?? null,
    userName: (r.user_name as string | null) ?? (r.username as string | null) ?? (r.display_name as string | null) ?? null,
    providerId: (r.provider_id as string | null) ?? null,
    mediaType: (r.media_type as string | null) ?? null,
    tmdbId: r.tmdb_id === null || r.tmdb_id === undefined ? null : Number(r.tmdb_id),
    title: (r.title as string | null) ?? null,
    category: String(r.category),
    message: String(r.message),
    status: status as ReportRecord["status"],
    adminNote: String(r.admin_note ?? ""),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

export function mapPlaybackErrorRow(r: Record<string, unknown>): PlaybackErrorRecord {
  return {
    id: String(r.id),
    userId: (r.user_id as string | null) ?? null,
    providerId: String(r.provider_id),
    mediaType: r.media_type as MediaType,
    tmdbId: Number(r.tmdb_id),
    seasonNumber: r.season_number === null || r.season_number === undefined ? null : Number(r.season_number),
    episodeNumber: r.episode_number === null || r.episode_number === undefined ? null : Number(r.episode_number),
    message: String(r.message),
    resolved: Boolean(r.resolved),
    createdAt: String(r.created_at),
  };
}

export function mapAuditRow(r: Record<string, unknown>): AuditLogRecord {
  return {
    id: String(r.id),
    actorId: (r.actor_id as string | null) ?? null,
    actorEmail: String(r.actor_email),
    action: String(r.action),
    targetType: String(r.target_type),
    targetId: String(r.target_id),
    metadata: parseJson<Record<string, unknown>>(r.metadata, {}),
    createdAt: String(r.created_at),
  };
}

export function mapAdminUserRow(r: Record<string, unknown>): AdminUserRecord {
  const profile = rowToProfile(
    {
      id: String(r.id),
      username: String(r.username),
      display_name: String(r.display_name),
      avatar_url: (r.avatar_url as string | null) ?? null,
      bio: String(r.bio ?? ""),
      role: String(r.role),
      banned: Number(r.banned ?? 0),
      created_at: String(r.created_at),
    },
    Boolean(r.email_verified_at),
  );
  return {
    ...profile,
    email: String(r.email),
    watchlistCount: Number(r.watchlist_count ?? 0),
    watchedCount: Number(r.watched_count ?? 0),
  };
}

/* ─────────────────────────── Email bodies ────────────────────────── */

export async function sendVerificationEmail(to: string, rawToken: string): Promise<void> {
  const link = `${SITE.url}/verify-email?token=${encodeURIComponent(rawToken)}`;
  await sendEmail({
    to,
    subject: "Confirm your Lumière account",
    text: `Welcome to Lumière. Confirm your email address to activate your account: ${link}\n\nThis link expires in 24 hours.`,
    html: `<p>Welcome to <strong>Lumière</strong>.</p><p>Confirm your email address to activate your account:</p><p><a href="${link}">Verify email</a></p><p>This link expires in 24 hours. If you didn't create an account you can ignore this email.</p>`,
  });
}

export async function sendPasswordResetEmail(to: string, rawToken: string): Promise<void> {
  const link = `${SITE.url}/reset-password?token=${encodeURIComponent(rawToken)}`;
  await sendEmail({
    to,
    subject: "Reset your Lumière password",
    text: `Reset your Lumière password using this link (valid for 1 hour): ${link}\n\nIf you didn't request this, you can ignore this email.`,
    html: `<p>We received a request to reset your Lumière password.</p><p><a href="${link}">Choose a new password</a></p><p>This link expires in 1 hour. If you didn't request this, you can ignore this email.</p>`,
  });
}

export { emailDeliveryConfigured };
