import type { MediaType } from "@/types/media";
import type { PlayerSettings, ProviderBuildOptions, ProviderConfigRow } from "@/lib/providers/types";

/* ────────────────────────────── Auth ────────────────────────────── */

export type Role = "user" | "admin";

export interface AuthUser {
  id: string;
  email: string;
  emailVerified: boolean;
  role: Role;
  banned: boolean;
  createdAt: string;
}

export type AuthErrorCode =
  | "INVALID_INPUT"
  | "EMAIL_TAKEN"
  | "USERNAME_TAKEN"
  | "INVALID_CREDENTIALS"
  | "EMAIL_NOT_VERIFIED"
  | "ACCOUNT_BANNED"
  | "INVALID_TOKEN"
  | "TOKEN_EXPIRED"
  | "WEAK_PASSWORD"
  | "INVALID_CURRENT_PASSWORD"
  | "NOT_CONFIGURED"
  | "RATE_LIMITED"
  | "NOT_FOUND"
  | "UNKNOWN";

export interface Failure {
  ok: false;
  error: AuthErrorCode;
  message: string;
  /** Present only in local/dev mode when email delivery is not configured. */
  devUrl?: string;
  devVerificationUrl?: string;
}

export type Result<T = object> = ({ ok: true } & T) | Failure;

/* ──────────────────────────── Profiles ──────────────────────────── */

export interface ProfileRecord {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  bio: string;
  role: Role;
  banned: boolean;
  emailVerified: boolean;
  createdAt: string;
}

export interface FavoriteGenreRecord {
  mediaType: MediaType;
  genreId: number;
  genreName: string;
}

/* ──────────────────────────── Watchlist ─────────────────────────── */

export interface WatchlistRecord {
  id: string;
  userId: string;
  mediaType: MediaType;
  tmdbId: number;
  title: string;
  posterPath: string | null;
  backdropPath: string | null;
  releaseYear: number | null;
  rating: number;
  genreIds: number[];
  addedAt: string;
}

export interface WatchlistInput {
  mediaType: MediaType;
  tmdbId: number;
  title: string;
  posterPath: string | null;
  backdropPath?: string | null;
  releaseYear?: number | null;
  rating?: number;
  genreIds?: number[];
}

export interface WatchedMovieRecord {
  id: string;
  userId: string;
  movieId: number;
  title: string;
  posterPath: string | null;
  backdropPath: string | null;
  releaseYear: number | null;
  runtime: number | null;
  genreIds: number[];
  watchedAt: string;
}

export interface WatchedMovieInput {
  movieId: number;
  title: string;
  posterPath: string | null;
  backdropPath?: string | null;
  releaseYear?: number | null;
  runtime?: number | null;
  genreIds?: number[];
}

export interface WatchedEpisodeRecord {
  id: string;
  userId: string;
  showId: number;
  seasonNumber: number;
  episodeNumber: number;
  episodeTitle: string;
  showTitle: string;
  stillPath: string | null;
  runtime: number | null;
  watchedAt: string;
}

export interface WatchedEpisodeInput {
  showId: number;
  seasonNumber: number;
  episodeNumber: number;
  episodeTitle: string;
  showTitle: string;
  stillPath?: string | null;
  runtime?: number | null;
}

/* ──────────────────────── History / progress ───────────────────── */

export interface HistoryRecord {
  id: string;
  userId: string;
  mediaType: MediaType;
  tmdbId: number;
  seasonNumber: number | null;
  episodeNumber: number | null;
  title: string;
  episodeTitle: string | null;
  posterPath: string | null;
  backdropPath: string | null;
  viewedAt: string;
}

export interface HistoryInput {
  mediaType: MediaType;
  tmdbId: number;
  title: string;
  posterPath: string | null;
  backdropPath?: string | null;
  seasonNumber?: number | null;
  episodeNumber?: number | null;
  episodeTitle?: string | null;
}

export interface ProgressRecord {
  id: string;
  userId: string;
  mediaType: MediaType;
  tmdbId: number;
  seasonNumber: number | null;
  episodeNumber: number | null;
  title: string;
  episodeTitle: string | null;
  posterPath: string | null;
  backdropPath: string | null;
  progressSeconds: number;
  durationSeconds: number;
  updatedAt: string;
}

export interface PlaybackEventInput extends HistoryInput {
  /** "started" records history only; "progress" saves a resume point; "completed" marks watched. */
  event: "started" | "progress" | "completed";
  progressSeconds?: number;
  durationSeconds?: number;
  runtime?: number | null;
  showTitle?: string;
  stillPath?: string | null;
  releaseYear?: number | null;
  rating?: number;
  genreIds?: number[];
}

/* ───────────────────────── Providers / site ────────────────────── */

export type { ProviderConfigRow, PlayerSettings };

export interface SiteSettings {
  siteName: string;
  tagline: string;
  description: string;
  heroRotationSeconds: number;
}

export type AnnouncementVariant = "info" | "success" | "warning";

export interface AnnouncementRecord {
  id: string;
  title: string;
  body: string;
  variant: AnnouncementVariant;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AnnouncementInput {
  title: string;
  body: string;
  variant: AnnouncementVariant;
  active: boolean;
}

export interface FeaturedRecord {
  mediaType: MediaType;
  tmdbId: number;
  position: number;
  createdAt: string;
}

/* ─────────────────────── Reports / errors / audit ──────────────── */

export type ReportStatus = "open" | "reviewing" | "resolved" | "dismissed";

export interface ReportRecord {
  id: string;
  userId: string | null;
  userName: string | null;
  providerId: string | null;
  mediaType: string | null;
  tmdbId: number | null;
  title: string | null;
  category: string;
  message: string;
  status: ReportStatus;
  adminNote: string;
  createdAt: string;
  updatedAt: string;
}

export interface ReportInput {
  providerId?: string | null;
  mediaType?: string | null;
  tmdbId?: number | null;
  title?: string | null;
  category: string;
  message: string;
}

export interface PlaybackErrorRecord {
  id: string;
  userId: string | null;
  providerId: string;
  mediaType: MediaType;
  tmdbId: number;
  seasonNumber: number | null;
  episodeNumber: number | null;
  message: string;
  resolved: boolean;
  createdAt: string;
}

export interface PlaybackErrorInput {
  providerId: string;
  mediaType: MediaType;
  tmdbId: number;
  seasonNumber?: number | null;
  episodeNumber?: number | null;
  message: string;
}

export interface AuditLogRecord {
  id: string;
  actorId: string | null;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface AuditInput {
  actorId: string | null;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  metadata?: Record<string, unknown>;
}

/* ──────────────────────────── Admin ────────────────────────────── */

export interface AdminUserRecord extends ProfileRecord {
  email: string;
  watchlistCount: number;
  watchedCount: number;
}

export interface AdminStats {
  totalUsers: number;
  newUsers7d: number;
  admins: number;
  bannedUsers: number;
  emailUnverified: number;
  watchlistItems: number;
  watchedMovies: number;
  watchedEpisodes: number;
  openReports: number;
  unresolvedErrors: number;
  activeAnnouncements: number;
  enabledProviders: number;
  recentAudit: AuditLogRecord[];
  signupsByDay: { date: string; count: number }[];
}

export interface ProfileStats {
  watchlistCount: number;
  watchedMoviesCount: number;
  watchedEpisodesCount: number;
  watchedMinutes: number;
  historyCount: number;
}

export interface SignUpInput {
  email: string;
  password: string;
  username: string;
  displayName: string;
}

export interface SignInInput {
  email: string;
  password: string;
}

export interface UpdateProfileInput {
  username: string;
  displayName: string;
  bio: string;
  avatarUrl: string | null;
}

export interface ListUsersParams {
  query?: string;
  page?: number;
  pageSize?: number;
}

/**
 * The persistence + auth contract. Two implementations exist:
 *  - LocalStore   (SQLite via node:sqlite)  → default, zero-config, fully tested
 *  - SupabaseStore (Supabase Auth + Postgres with RLS) → production path
 */
export interface Store {
  readonly kind: "local" | "supabase";

  /* Auth */
  signUp(input: SignUpInput): Promise<Result<{ userId: string; needsVerification: boolean; devVerificationUrl?: string }>>;
  signIn(input: SignInInput): Promise<Result<{ user: AuthUser }>>;
  signOut(): Promise<void>;
  getSessionUser(): Promise<AuthUser | null>;
  requestPasswordReset(email: string): Promise<Result<{ devResetUrl?: string }>>;
  resetPassword(token: string, newPassword: string): Promise<Result>;
  resendVerification(email: string): Promise<Result<{ devVerificationUrl?: string }>>;
  verifyEmail(token: string): Promise<Result>;
  changePassword(input: { currentPassword?: string; newPassword: string }): Promise<Result>;

  /* Profiles */
  getProfile(userId: string): Promise<ProfileRecord | null>;
  updateProfile(userId: string, input: UpdateProfileInput): Promise<Result<{ profile: ProfileRecord }>>;
  getFavoriteGenres(userId: string): Promise<FavoriteGenreRecord[]>;
  setFavoriteGenres(userId: string, genres: FavoriteGenreRecord[]): Promise<Result>;

  /* Watchlist */
  getWatchlist(userId: string): Promise<WatchlistRecord[]>;
  getWatchlistKeys(userId: string): Promise<string[]>;
  toggleWatchlist(userId: string, item: WatchlistInput): Promise<Result<{ added: boolean }>>;
  removeWatchlist(userId: string, mediaType: MediaType, tmdbId: number): Promise<Result>;

  /* Watched */
  getWatchedMovies(userId: string): Promise<WatchedMovieRecord[]>;
  setMovieWatched(userId: string, movie: WatchedMovieInput, watched: boolean): Promise<Result<{ watched: boolean }>>;
  toggleWatchedMovie(userId: string, movie: WatchedMovieInput): Promise<Result<{ watched: boolean }>>;
  getWatchedEpisodes(userId: string, showId?: number): Promise<WatchedEpisodeRecord[]>;
  setEpisodeWatched(userId: string, episode: WatchedEpisodeInput, watched: boolean): Promise<Result<{ watched: boolean }>>;
  toggleWatchedEpisode(userId: string, episode: WatchedEpisodeInput): Promise<Result<{ watched: boolean }>>;

  /* History & progress */
  recordView(userId: string, item: HistoryInput): Promise<void>;
  getHistory(userId: string, limit?: number): Promise<HistoryRecord[]>;
  clearHistory(userId: string): Promise<Result>;
  getContinueWatching(userId: string, limit?: number): Promise<ProgressRecord[]>;
  getShowProgress(userId: string, showId: number): Promise<ProgressRecord | null>;
  getPlaybackProgress(
    userId: string,
    mediaType: MediaType,
    tmdbId: number,
    seasonNumber?: number | null,
    episodeNumber?: number | null,
  ): Promise<ProgressRecord | null>;
  savePlaybackEvent(userId: string, input: PlaybackEventInput): Promise<void>;
  removeContinueWatching(
    userId: string,
    mediaType: MediaType,
    tmdbId: number,
    seasonNumber?: number | null,
    episodeNumber?: number | null,
  ): Promise<Result>;
  getProfileStats(userId: string): Promise<ProfileStats>;

  /* Providers & player settings */
  getProviderRows(): Promise<ProviderConfigRow[]>;
  updateProvider(
    id: string,
    patch: { enabled?: boolean; position?: number; config?: ProviderBuildOptions },
  ): Promise<Result>;
  getPlayerSettings(): Promise<PlayerSettings>;
  updatePlayerSettings(settings: PlayerSettings): Promise<Result>;

  /* Site settings, announcements, featured */
  getSiteSettings(): Promise<SiteSettings>;
  updateSiteSettings(patch: Partial<SiteSettings>): Promise<Result>;
  getAnnouncements(activeOnly: boolean): Promise<AnnouncementRecord[]>;
  createAnnouncement(input: AnnouncementInput): Promise<Result<{ id: string }>>;
  updateAnnouncement(id: string, patch: Partial<AnnouncementInput>): Promise<Result>;
  deleteAnnouncement(id: string): Promise<Result>;
  getFeatured(): Promise<FeaturedRecord[]>;
  addFeatured(mediaType: MediaType, tmdbId: number): Promise<Result>;
  removeFeatured(mediaType: MediaType, tmdbId: number): Promise<Result>;
  setFeaturedOrder(items: { mediaType: MediaType; tmdbId: number }[]): Promise<Result>;

  /* Reports & playback errors */
  createReport(input: ReportInput & { userId?: string | null }): Promise<Result<{ id: string }>>;
  getReports(status?: ReportStatus): Promise<ReportRecord[]>;
  updateReport(id: string, patch: { status?: ReportStatus; adminNote?: string }): Promise<Result>;
  logPlaybackError(input: PlaybackErrorInput & { userId?: string | null }): Promise<void>;
  getPlaybackErrors(onlyUnresolved?: boolean): Promise<PlaybackErrorRecord[]>;
  setPlaybackErrorResolved(id: string, resolved: boolean): Promise<Result>;
  clearResolvedPlaybackErrors(): Promise<Result>;

  /* Admin */
  getAdminStats(): Promise<AdminStats>;
  listUsers(params: ListUsersParams): Promise<{ users: AdminUserRecord[]; total: number; page: number; pageSize: number }>;
  setUserBanned(userId: string, banned: boolean): Promise<Result>;
  setUserRole(userId: string, role: Role): Promise<Result>;
  logAudit(entry: AuditInput): Promise<void>;
  getAuditLogs(limit?: number): Promise<AuditLogRecord[]>;
}
