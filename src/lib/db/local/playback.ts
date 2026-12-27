import { randomUUID } from "node:crypto";
import { all, get, run, type LocalContext } from "./core";
import {
  mapHistoryRow,
  mapProgressRow,
  nowIso,
} from "./helpers";
import type { MediaType } from "@/types/media";
import type {
  HistoryInput,
  HistoryRecord,
  PlaybackEventInput,
  ProfileStats,
  ProgressRecord,
  Result,
  Store,
  WatchedEpisodeInput,
  WatchedMovieInput,
} from "../types";

function playbackKey(
  mediaType: MediaType,
  tmdbId: number,
  seasonNumber?: number | null,
  episodeNumber?: number | null,
): [string, number, number, number] {
  return [mediaType, tmdbId, Math.max(0, Math.trunc(Number(seasonNumber ?? 0))), Math.max(0, Math.trunc(Number(episodeNumber ?? 0)))];
}

function clampNumber(value: unknown, fallback = 0): number {
  const n = Number(value ?? fallback);
  return Number.isFinite(n) && n >= 0 ? Math.min(n, 86_400) : fallback;
}

export function createPlaybackMethods(
  ctx: LocalContext,
  deps: {
    setMovieWatched: Store["setMovieWatched"];
    setEpisodeWatched: Store["setEpisodeWatched"];
  },
): Pick<
  Store,
  | "recordView"
  | "getHistory"
  | "clearHistory"
  | "getContinueWatching"
  | "getShowProgress"
  | "getPlaybackProgress"
  | "savePlaybackEvent"
  | "removeContinueWatching"
  | "getProfileStats"
> {
  const upsertHistory = (userId: string, item: HistoryInput): void => {
    const [mediaType, tmdbId, seasonNumber, episodeNumber] = playbackKey(
      item.mediaType,
      item.tmdbId,
      item.seasonNumber,
      item.episodeNumber,
    );
    run(
      ctx,
      `INSERT INTO viewing_history (id, user_id, media_type, tmdb_id, season_number, episode_number, title, episode_title, poster_path, backdrop_path, viewed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, media_type, tmdb_id, season_number, episode_number) DO UPDATE SET
         title = excluded.title, episode_title = excluded.episode_title,
         poster_path = excluded.poster_path, backdrop_path = excluded.backdrop_path,
         viewed_at = excluded.viewed_at`,
      [
        randomUUID(),
        userId,
        mediaType,
        tmdbId,
        seasonNumber,
        episodeNumber,
        String(item.title ?? "").slice(0, 300),
        item.episodeTitle ? String(item.episodeTitle).slice(0, 300) : null,
        item.posterPath ? String(item.posterPath).slice(0, 300) : null,
        item.backdropPath ? String(item.backdropPath).slice(0, 300) : null,
        nowIso(),
      ],
    );
  };

  const deleteProgress = (
    userId: string,
    mediaType: MediaType,
    tmdbId: number,
    seasonNumber?: number | null,
    episodeNumber?: number | null,
  ): void => {
    const [type, id, s, e] = playbackKey(mediaType, tmdbId, seasonNumber, episodeNumber);
    run(ctx, `DELETE FROM continue_watching WHERE user_id = ? AND media_type = ? AND tmdb_id = ? AND season_number = ? AND episode_number = ?`, [
      userId,
      type,
      id,
      s,
      e,
    ]);
  };

  const markCompleted = async (userId: string, input: PlaybackEventInput): Promise<void> => {
    if (input.mediaType === "movie") {
      const movie: WatchedMovieInput = {
        movieId: input.tmdbId,
        title: input.title,
        posterPath: input.posterPath,
        backdropPath: input.backdropPath,
        releaseYear: input.releaseYear ?? null,
        runtime: input.runtime ?? null,
        genreIds: input.genreIds,
      };
      await deps.setMovieWatched(userId, movie, true);
    } else {
      const ep: WatchedEpisodeInput = {
        showId: input.tmdbId,
        seasonNumber: Number(input.seasonNumber ?? 0),
        episodeNumber: Number(input.episodeNumber ?? 0),
        episodeTitle: input.episodeTitle || input.title,
        showTitle: input.showTitle || input.title,
        stillPath: input.stillPath ?? input.backdropPath ?? null,
        runtime: input.runtime ?? null,
      };
      await deps.setEpisodeWatched(userId, ep, true);
    }
    deleteProgress(userId, input.mediaType, input.tmdbId, input.seasonNumber, input.episodeNumber);
  };

  return {
    async recordView(userId, item) {
      if (!Number.isInteger(item.tmdbId) || item.tmdbId <= 0) return;
      upsertHistory(userId, item);
    },

    async getHistory(userId, limit = 60) {
      const rows = all(ctx, `SELECT * FROM viewing_history WHERE user_id = ? ORDER BY viewed_at DESC LIMIT ?`, [
        userId,
        Math.min(200, Math.max(1, limit)),
      ]);
      return rows.map((r) => mapHistoryRow(r as Record<string, unknown>)) as HistoryRecord[];
    },

    async clearHistory(userId) {
      run(ctx, `DELETE FROM viewing_history WHERE user_id = ?`, [userId]);
      run(ctx, `DELETE FROM continue_watching WHERE user_id = ?`, [userId]);
      return { ok: true as const };
    },

    async getContinueWatching(userId, limit = 20) {
      const rows = all(
        ctx,
        `SELECT * FROM continue_watching WHERE user_id = ? AND progress_seconds > 0 ORDER BY updated_at DESC LIMIT ?`,
        [userId, Math.min(50, Math.max(1, limit))],
      );
      return rows.map((r) => mapProgressRow(r as Record<string, unknown>)) as ProgressRecord[];
    },

    async getShowProgress(userId, showId) {
      const row = get(
        ctx,
        `SELECT * FROM continue_watching WHERE user_id = ? AND media_type = 'tv' AND tmdb_id = ? AND progress_seconds > 0 ORDER BY updated_at DESC LIMIT 1`,
        [userId, showId],
      );
      return row ? (mapProgressRow(row as Record<string, unknown>) as ProgressRecord) : null;
    },

    async getPlaybackProgress(userId, mediaType, tmdbId, seasonNumber, episodeNumber) {
      const [type, id, s, e] = playbackKey(mediaType, tmdbId, seasonNumber, episodeNumber);
      const row = get(
        ctx,
        `SELECT * FROM continue_watching WHERE user_id = ? AND media_type = ? AND tmdb_id = ? AND season_number = ? AND episode_number = ?`,
        [userId, type, id, s, e],
      );
      return row ? (mapProgressRow(row as Record<string, unknown>) as ProgressRecord) : null;
    },

    async savePlaybackEvent(userId, input) {
      if (!Number.isInteger(input.tmdbId) || input.tmdbId <= 0 || (input.mediaType !== "movie" && input.mediaType !== "tv")) return;
      upsertHistory(userId, input);
      if (input.event === "started") return;
      if (input.event === "completed") {
        await markCompleted(userId, input);
        return;
      }
      const progressSeconds = clampNumber(input.progressSeconds);
      const durationSeconds = clampNumber(input.durationSeconds);
      if (durationSeconds > 0 && progressSeconds >= durationSeconds * 0.95) {
        await markCompleted(userId, input);
        return;
      }
      if (progressSeconds < 5) return;
      const [type, id, s, e] = playbackKey(input.mediaType, input.tmdbId, input.seasonNumber, input.episodeNumber);
      run(
        ctx,
        `INSERT INTO continue_watching (id, user_id, media_type, tmdb_id, season_number, episode_number, title, episode_title, poster_path, backdrop_path, progress_seconds, duration_seconds, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id, media_type, tmdb_id, season_number, episode_number) DO UPDATE SET
           title = excluded.title, episode_title = excluded.episode_title,
           poster_path = excluded.poster_path, backdrop_path = excluded.backdrop_path,
           progress_seconds = excluded.progress_seconds, duration_seconds = excluded.duration_seconds,
           updated_at = excluded.updated_at`,
        [
          randomUUID(),
          userId,
          type,
          id,
          s,
          e,
          String(input.title ?? "").slice(0, 300),
          input.episodeTitle ? String(input.episodeTitle).slice(0, 300) : null,
          input.posterPath ? String(input.posterPath).slice(0, 300) : null,
          input.backdropPath ? String(input.backdropPath).slice(0, 300) : null,
          progressSeconds,
          durationSeconds,
          nowIso(),
        ],
      );
    },

    async removeContinueWatching(userId, mediaType, tmdbId, seasonNumber, episodeNumber) {
      deleteProgress(userId, mediaType, tmdbId, seasonNumber, episodeNumber);
      return { ok: true as const };
    },

    async getProfileStats(userId) {
      const scalar = (sql: string, params: (string | number)[] = []) =>
        Number(get<{ c: number }>(ctx, sql, [userId, ...params])?.c ?? 0);
      const movieMinutes = Number(
        get<{ total: number }>(ctx, `SELECT COALESCE(SUM(runtime), 0) AS total FROM watched_movies WHERE user_id = ?`, [userId])?.total ?? 0,
      );
      const episodeMinutes = Number(
        get<{ total: number }>(ctx, `SELECT COALESCE(SUM(runtime), 0) AS total FROM watched_episodes WHERE user_id = ?`, [userId])?.total ?? 0,
      );
      const stats: ProfileStats = {
        watchlistCount: scalar(`SELECT COUNT(*) AS c FROM watchlists WHERE user_id = ?`),
        watchedMoviesCount: scalar(`SELECT COUNT(*) AS c FROM watched_movies WHERE user_id = ?`),
        watchedEpisodesCount: scalar(`SELECT COUNT(*) AS c FROM watched_episodes WHERE user_id = ?`),
        watchedMinutes: movieMinutes + episodeMinutes,
        historyCount: scalar(`SELECT COUNT(*) AS c FROM viewing_history WHERE user_id = ?`),
      };
      return stats;
    },
  };
}

export type { Result };
