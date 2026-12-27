import { getSupabaseServerClient } from "./clients";
import { mapHistoryRow, mapProgressRow } from "../local/helpers";
import type { MediaType } from "@/types/media";
import type {
  HistoryInput,
  HistoryRecord,
  PlaybackEventInput,
  ProgressRecord,
  Store,
  WatchedEpisodeInput,
  WatchedMovieInput,
} from "../types";

function key(mediaType: MediaType, tmdbId: number, season?: number | null, episode?: number | null) {
  return {
    media_type: mediaType,
    tmdb_id: tmdbId,
    season_number: Math.max(0, Math.trunc(Number(season ?? 0))),
    episode_number: Math.max(0, Math.trunc(Number(episode ?? 0))),
  };
}

export function createSupabasePlaybackMethods(deps: {
  setMovieWatched: Store["setMovieWatched"];
  setEpisodeWatched: Store["setEpisodeWatched"];
}): Pick<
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
  return {
    async recordView(userId: string, item: HistoryInput) {
      if (!Number.isInteger(item.tmdbId) || item.tmdbId <= 0) return;
      const supa = await getSupabaseServerClient();
      const { error } = await supa.from("viewing_history").upsert(
        {
          user_id: userId,
          ...key(item.mediaType, item.tmdbId, item.seasonNumber, item.episodeNumber),
          title: String(item.title ?? "").slice(0, 300),
          episode_title: item.episodeTitle ?? null,
          poster_path: item.posterPath ?? null,
          backdrop_path: item.backdropPath ?? null,
          viewed_at: new Date().toISOString(),
        },
        { onConflict: "user_id,media_type,tmdb_id,season_number,episode_number" },
      );
      if (error) console.error("[supabase:history]", error.message);
    },

    async getHistory(userId: string, limit = 60) {
      const supa = await getSupabaseServerClient();
      const { data } = await supa
        .from("viewing_history")
        .select("*")
        .eq("user_id", userId)
        .order("viewed_at", { ascending: false })
        .limit(Math.min(200, Math.max(1, limit)));
      return ((data ?? []) as Record<string, unknown>[]).map((r) => mapHistoryRow(r)) as HistoryRecord[];
    },

    async clearHistory(userId: string) {
      const supa = await getSupabaseServerClient();
      await supa.from("viewing_history").delete().eq("user_id", userId);
      await supa.from("continue_watching").delete().eq("user_id", userId);
      return { ok: true as const };
    },

    async getContinueWatching(userId: string, limit = 20) {
      const supa = await getSupabaseServerClient();
      const { data } = await supa
        .from("continue_watching")
        .select("*")
        .eq("user_id", userId)
        .gt("progress_seconds", 0)
        .order("updated_at", { ascending: false })
        .limit(Math.min(50, Math.max(1, limit)));
      return ((data ?? []) as Record<string, unknown>[]).map((r) => mapProgressRow(r)) as ProgressRecord[];
    },

    async getShowProgress(userId: string, showId: number) {
      const supa = await getSupabaseServerClient();
      const { data } = await supa
        .from("continue_watching")
        .select("*")
        .eq("user_id", userId)
        .eq("media_type", "tv")
        .eq("tmdb_id", showId)
        .gt("progress_seconds", 0)
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      return data ? (mapProgressRow(data as Record<string, unknown>) as ProgressRecord) : null;
    },

    async getPlaybackProgress(userId: string, mediaType: MediaType, tmdbId: number, seasonNumber?: number | null, episodeNumber?: number | null) {
      const supa = await getSupabaseServerClient();
      const { data } = await supa.from("continue_watching").select("*").eq("user_id", userId).match(key(mediaType, tmdbId, seasonNumber, episodeNumber)).maybeSingle();
      return data ? (mapProgressRow(data as Record<string, unknown>) as ProgressRecord) : null;
    },

    async savePlaybackEvent(userId: string, input: PlaybackEventInput) {
      if (!Number.isInteger(input.tmdbId) || input.tmdbId <= 0) return;
      await this.recordView(userId, input);
      if (input.event === "started") return;
      const supa = await getSupabaseServerClient();
      const match = key(input.mediaType, input.tmdbId, input.seasonNumber, input.episodeNumber);

      if (input.event === "completed") {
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
        await supa.from("continue_watching").delete().eq("user_id", userId).match(match);
        return;
      }

      const progressSeconds = Math.max(0, Math.min(86_400, Number(input.progressSeconds ?? 0) || 0));
      const durationSeconds = Math.max(0, Math.min(86_400, Number(input.durationSeconds ?? 0) || 0));
      if (durationSeconds > 0 && progressSeconds >= durationSeconds * 0.95) {
        await this.savePlaybackEvent(userId, { ...input, event: "completed" });
        return;
      }
      if (progressSeconds < 5) return;
      const { error } = await supa.from("continue_watching").upsert(
        {
          user_id: userId,
          ...match,
          title: String(input.title ?? "").slice(0, 300),
          episode_title: input.episodeTitle ?? null,
          poster_path: input.posterPath ?? null,
          backdrop_path: input.backdropPath ?? null,
          progress_seconds: progressSeconds,
          duration_seconds: durationSeconds,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id,media_type,tmdb_id,season_number,episode_number" },
      );
      if (error) console.error("[supabase:progress]", error.message);
    },

    async removeContinueWatching(userId: string, mediaType: MediaType, tmdbId: number, seasonNumber?: number | null, episodeNumber?: number | null) {
      const supa = await getSupabaseServerClient();
      await supa.from("continue_watching").delete().eq("user_id", userId).match(key(mediaType, tmdbId, seasonNumber, episodeNumber));
      return { ok: true as const };
    },

    async getProfileStats(userId: string) {
      const supa = await getSupabaseServerClient();
      const [w, wm, we, wh, mMin, eMin] = await Promise.all([
        supa.from("watchlists").select("id", { count: "exact", head: true }).eq("user_id", userId),
        supa.from("watched_movies").select("id", { count: "exact", head: true }).eq("user_id", userId),
        supa.from("watched_episodes").select("id", { count: "exact", head: true }).eq("user_id", userId),
        supa.from("viewing_history").select("id", { count: "exact", head: true }).eq("user_id", userId),
        supa.from("watched_movies").select("runtime").eq("user_id", userId),
        supa.from("watched_episodes").select("runtime").eq("user_id", userId),
      ]);
      const sum = (rows: { runtime: number | null }[] | null) =>
        (rows ?? []).reduce((acc, r) => acc + Number(r.runtime ?? 0), 0);
      return {
        watchlistCount: w.count ?? 0,
        watchedMoviesCount: wm.count ?? 0,
        watchedEpisodesCount: we.count ?? 0,
        watchedMinutes: sum(mMin.data as { runtime: number | null }[] | null) + sum(eMin.data as { runtime: number | null }[] | null),
        historyCount: wh.count ?? 0,
      };
    },
  };
}
