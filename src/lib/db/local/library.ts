import { randomUUID } from "node:crypto";
import { all, count, get, run, type LocalContext, type SqlParam } from "./core";
import {
  mapWatchlistRow,
  mapWatchedEpisodeRow,
  mapWatchedMovieRow,
  nowIso,
  rowToProfile,
  type ProfileRow,
} from "./helpers";
import { normalizeUsername } from "./auth";
import type { MediaType } from "@/types/media";
import type {
  FavoriteGenreRecord,
  ProfileRecord,
  Result,
  Store,
  UpdateProfileInput,
  WatchlistInput,
  WatchlistRecord,
  WatchedEpisodeInput,
  WatchedEpisodeRecord,
  WatchedMovieInput,
  WatchedMovieRecord,
} from "../types";

function isMediaType(value: unknown): value is MediaType {
  return value === "movie" || value === "tv";
}

function isValidTmdbId(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) > 0 && (value as number) < 100_000_000;
}

function encodeGenreIds(ids: number[] | undefined): string {
  return JSON.stringify((ids ?? []).filter((n) => Number.isInteger(n) && n > 0).slice(0, 30));
}

function cleanTitle(title: unknown): string | null {
  const t = String(title ?? "").trim().slice(0, 300);
  return t.length > 0 ? t : null;
}

function cleanPoster(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim();
  return v.length > 0 && v.length <= 300 ? v : null;
}

function cleanAvatarUrl(value: unknown): string | null | undefined {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string") return undefined;
  const v = value.trim();
  if (v.length > 500) return undefined;
  try {
    const url = new URL(v);
    return url.protocol === "https:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

const PROFILE_SELECT = `
  SELECT p.id, p.username, p.display_name, p.avatar_url, p.bio, p.role, p.banned, p.created_at,
         CASE WHEN u.email_verified_at IS NOT NULL THEN 1 ELSE 0 END AS email_verified
  FROM profiles p JOIN users u ON u.id = p.id
`;

export function createLibraryMethods(ctx: LocalContext): Pick<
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
  function readProfile(userId: string): ProfileRecord | null {
    const row = get<ProfileRow & { email_verified: number }>(ctx, `${PROFILE_SELECT} WHERE p.id = ?`, [userId]);
    if (!row) return null;
    return rowToProfile(row, Boolean(row.email_verified));
  }

  const insertWatchlist = (userId: string, item: WatchlistInput): Result => {
    const existing = get<{ id: string }>(ctx, `SELECT id FROM watchlists WHERE user_id = ? AND media_type = ? AND tmdb_id = ?`, [
      userId,
      item.mediaType,
      item.tmdbId,
    ]);
    if (existing) {
      run(ctx, `DELETE FROM watchlists WHERE id = ?`, [existing.id]);
      return { ok: true };
    }
    run(
      ctx,
      `INSERT INTO watchlists (id, user_id, media_type, tmdb_id, title, poster_path, backdrop_path, release_year, rating, genre_ids, added_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        randomUUID(),
        userId,
        item.mediaType,
        item.tmdbId,
        item.title,
        cleanPoster(item.posterPath),
        cleanPoster(item.backdropPath),
        item.releaseYear ?? null,
        Number.isFinite(item.rating) ? Number(item.rating) : 0,
        encodeGenreIds(item.genreIds),
        nowIso(),
      ],
    );
    return { ok: true };
  };

  const upsertWatchedMovie = (userId: string, movie: WatchedMovieInput): void => {
    run(
      ctx,
      `INSERT INTO watched_movies (id, user_id, movie_id, title, poster_path, backdrop_path, release_year, runtime, genre_ids, watched_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, movie_id) DO UPDATE SET
         title = excluded.title, poster_path = excluded.poster_path, backdrop_path = excluded.backdrop_path,
         release_year = excluded.release_year, runtime = excluded.runtime, genre_ids = excluded.genre_ids,
         watched_at = excluded.watched_at`,
      [
        randomUUID(),
        userId,
        movie.movieId,
        movie.title,
        cleanPoster(movie.posterPath),
        cleanPoster(movie.backdropPath),
        movie.releaseYear ?? null,
        movie.runtime ?? null,
        encodeGenreIds(movie.genreIds),
        nowIso(),
      ],
    );
  };

  const upsertWatchedEpisode = (userId: string, ep: WatchedEpisodeInput): void => {
    run(
      ctx,
      `INSERT INTO watched_episodes (id, user_id, show_id, season_number, episode_number, episode_title, show_title, still_path, runtime, watched_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, show_id, season_number, episode_number) DO UPDATE SET
         episode_title = excluded.episode_title, show_title = excluded.show_title,
         still_path = excluded.still_path, runtime = excluded.runtime, watched_at = excluded.watched_at`,
      [
        randomUUID(),
        userId,
        ep.showId,
        ep.seasonNumber,
        ep.episodeNumber,
        ep.episodeTitle,
        ep.showTitle,
        cleanPoster(ep.stillPath),
        ep.runtime ?? null,
        nowIso(),
      ],
    );
  };

  const setEpisodeWatchedMethod: Store["setEpisodeWatched"] = async (userId, ep, watched) => {
    if (!isValidTmdbId(ep.showId) || !Number.isInteger(ep.seasonNumber) || ep.seasonNumber < 0 || !Number.isInteger(ep.episodeNumber) || ep.episodeNumber < 1) {
      return { ok: false, error: "INVALID_INPUT", message: "Invalid episode." };
    }
    if (watched) {
      upsertWatchedEpisode(userId, {
        ...ep,
        episodeTitle: cleanTitle(ep.episodeTitle) ?? `Episode ${ep.episodeNumber}`,
        showTitle: cleanTitle(ep.showTitle) ?? "Untitled",
      });
    } else {
      run(ctx, `DELETE FROM watched_episodes WHERE user_id = ? AND show_id = ? AND season_number = ? AND episode_number = ?`, [
        userId,
        ep.showId,
        ep.seasonNumber,
        ep.episodeNumber,
      ]);
    }
    return { ok: true as const, watched };
  };

  return {
    async getProfile(userId) {
      return readProfile(userId);
    },

    async updateProfile(userId: string, input: UpdateProfileInput) {
      const username = normalizeUsername(input.username);
      if (!username) {
        return { ok: false, error: "INVALID_INPUT", message: "Usernames must be 3–24 characters using lowercase letters, numbers or underscores." };
      }
      const displayName = String(input.displayName ?? "").trim();
      if (displayName.length < 1 || displayName.length > 50) {
        return { ok: false, error: "INVALID_INPUT", message: "Display name must be between 1 and 50 characters." };
      }
      const bio = String(input.bio ?? "").trim();
      if (bio.length > 300) {
        return { ok: false, error: "INVALID_INPUT", message: "Bio must be 300 characters or fewer." };
      }
      const avatarUrl = cleanAvatarUrl(input.avatarUrl);
      if (avatarUrl === undefined) {
        return { ok: false, error: "INVALID_INPUT", message: "Avatar URL must be a valid https:// image URL." };
      }
      const taken = get<{ id: string }>(ctx, `SELECT id FROM profiles WHERE username = ? COLLATE NOCASE AND id <> ?`, [username, userId]);
      if (taken) return { ok: false, error: "USERNAME_TAKEN", message: "That username is already taken." };
      const current = get<{ id: string }>(ctx, `SELECT id FROM profiles WHERE id = ?`, [userId]);
      if (!current) return { ok: false, error: "NOT_FOUND", message: "Profile not found." };
      run(ctx, `UPDATE profiles SET username = ?, display_name = ?, bio = ?, avatar_url = ?, updated_at = ? WHERE id = ?`, [
        username,
        displayName,
        bio,
        avatarUrl,
        nowIso(),
        userId,
      ]);
      const profile = readProfile(userId);
      if (!profile) return { ok: false, error: "NOT_FOUND", message: "Profile not found." };
      return { ok: true as const, profile };
    },

    async getFavoriteGenres(userId: string) {
      const rows = all<{ media_type: string; genre_id: number; genre_name: string }>(
        ctx,
        `SELECT media_type, genre_id, genre_name FROM favorite_genres WHERE user_id = ? ORDER BY genre_name`,
        [userId],
      );
      return rows
        .filter((r) => isMediaType(r.media_type))
        .map((r) => ({ mediaType: r.media_type as MediaType, genreId: Number(r.genre_id), genreName: r.genre_name }));
    },

    async setFavoriteGenres(userId: string, genres: FavoriteGenreRecord[]) {
      const clean = genres
        .filter((g) => isMediaType(g.mediaType) && Number.isInteger(g.genreId) && g.genreId > 0 && String(g.genreName ?? "").trim().length > 0)
        .slice(0, 24);
      run(ctx, `DELETE FROM favorite_genres WHERE user_id = ?`, [userId]);
      for (const g of clean) {
        run(ctx, `INSERT OR IGNORE INTO favorite_genres (user_id, media_type, genre_id, genre_name) VALUES (?, ?, ?, ?)`, [
          userId,
          g.mediaType,
          g.genreId,
          String(g.genreName).trim().slice(0, 60),
        ]);
      }
      return { ok: true as const };
    },

    async getWatchlist(userId: string) {
      return all(ctx, `SELECT * FROM watchlists WHERE user_id = ? ORDER BY added_at DESC, id DESC`, [userId]).map((r) =>
        mapWatchlistRow(r as Record<string, unknown>),
      );
    },

    async getWatchlistKeys(userId: string) {
      return all<{ media_type: string; tmdb_id: number }>(ctx, `SELECT media_type, tmdb_id FROM watchlists WHERE user_id = ?`, [userId]).map(
        (r) => `${r.media_type}:${Number(r.tmdb_id)}`,
      );
    },

    async toggleWatchlist(userId: string, item: WatchlistInput) {
      if (!isMediaType(item.mediaType) || !isValidTmdbId(item.tmdbId)) {
        return { ok: false, error: "INVALID_INPUT", message: "Invalid title." };
      }
      const title = cleanTitle(item.title);
      if (!title) return { ok: false, error: "INVALID_INPUT", message: "Title is required." };
      const existing = get<{ id: string }>(ctx, `SELECT id FROM watchlists WHERE user_id = ? AND media_type = ? AND tmdb_id = ?`, [
        userId,
        item.mediaType,
        item.tmdbId,
      ]);
      if (existing) {
        run(ctx, `DELETE FROM watchlists WHERE id = ?`, [existing.id]);
        return { ok: true as const, added: false };
      }
      insertWatchlist(userId, { ...item, title });
      return { ok: true as const, added: true };
    },

    async removeWatchlist(userId: string, mediaType: MediaType, tmdbId: number) {
      run(ctx, `DELETE FROM watchlists WHERE user_id = ? AND media_type = ? AND tmdb_id = ?`, [userId, mediaType, tmdbId]);
      return { ok: true as const };
    },

    async getWatchedMovies(userId: string) {
      return all(ctx, `SELECT * FROM watched_movies WHERE user_id = ? ORDER BY watched_at DESC`, [userId]).map((r) =>
        mapWatchedMovieRow(r as Record<string, unknown>),
      );
    },

    async setMovieWatched(userId: string, movie: WatchedMovieInput, watched: boolean) {
      if (!isValidTmdbId(movie.movieId)) return { ok: false, error: "INVALID_INPUT", message: "Invalid movie." };
      const title = cleanTitle(movie.title);
      if (!title) return { ok: false, error: "INVALID_INPUT", message: "Title is required." };
      if (watched) upsertWatchedMovie(userId, { ...movie, title });
      else run(ctx, `DELETE FROM watched_movies WHERE user_id = ? AND movie_id = ?`, [userId, movie.movieId]);
      return { ok: true as const, watched };
    },

    async toggleWatchedMovie(userId: string, movie: WatchedMovieInput) {
      if (!isValidTmdbId(movie.movieId)) return { ok: false, error: "INVALID_INPUT", message: "Invalid movie." };
      const existing = get<{ id: string }>(ctx, `SELECT id FROM watched_movies WHERE user_id = ? AND movie_id = ?`, [userId, movie.movieId]);
      if (existing) {
        run(ctx, `DELETE FROM watched_movies WHERE id = ?`, [existing.id]);
        return { ok: true as const, watched: false };
      }
      const title = cleanTitle(movie.title);
      if (!title) return { ok: false, error: "INVALID_INPUT", message: "Title is required." };
      upsertWatchedMovie(userId, { ...movie, title });
      return { ok: true as const, watched: true };
    },

    async getWatchedEpisodes(userId: string, showId?: number) {
      const rows =
        showId !== undefined
          ? all(ctx, `SELECT * FROM watched_episodes WHERE user_id = ? AND show_id = ? ORDER BY season_number, episode_number`, [userId, showId])
          : all(ctx, `SELECT * FROM watched_episodes WHERE user_id = ? ORDER BY watched_at DESC`, [userId]);
      return rows.map((r) => mapWatchedEpisodeRow(r as Record<string, unknown>)) as WatchedEpisodeRecord[];
    },

    setEpisodeWatched: setEpisodeWatchedMethod,

    async toggleWatchedEpisode(userId: string, ep: WatchedEpisodeInput) {
      const existing = get<{ id: string }>(
        ctx,
        `SELECT id FROM watched_episodes WHERE user_id = ? AND show_id = ? AND season_number = ? AND episode_number = ?`,
        [userId, ep.showId, ep.seasonNumber, ep.episodeNumber],
      );
      return setEpisodeWatchedMethod(userId, ep, !existing);
    },
  };
}

export type { SqlParam, count };
export type { WatchlistRecord, WatchedMovieRecord };
