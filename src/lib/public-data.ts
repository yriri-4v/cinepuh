"use cache";

import { cacheLife, cacheTag } from "next/cache";
import { getStore } from "@/lib/db";
import {
  getMovieDetail,
  getMovieList,
  getTvDetail,
  getTvList,
  getTrending,
  discoverMovies,
  discoverTv,
  type MovieListCategory,
  type TvListCategory,
} from "@/lib/tmdb/service";
import { pickTrailerKey } from "@/lib/tmdb/images";
import { getMovieCertification, getTvCertification } from "@/lib/tmdb/normalize";
import type { TmdbMovieDetail, TmdbTvDetail } from "@/lib/tmdb/types";
import type { HeroSlide, MediaItem, MediaType } from "@/types/media";
import type { AnnouncementRecord, FeaturedRecord, PlayerSettings, SiteSettings } from "@/lib/db/types";
import type { ProviderConfigRow } from "@/lib/providers/types";

/**
 * Public, cacheable DB configuration. Reads go through the active Store
 * (local SQLite or Supabase) and are tagged for invalidation.
 * Admin mutations call revalidatePath/updateTag so changes appear promptly.
 */

export async function getPublicSiteSettings(): Promise<SiteSettings> {
  cacheLife("hours");
  cacheTag("site-settings");
  return getStore().getSiteSettings();
}

export async function getActiveAnnouncements(): Promise<AnnouncementRecord[]> {
  cacheLife("minutes");
  cacheTag("announcements");
  return getStore().getAnnouncements(true);
}

export async function getPublicProviderRows(): Promise<ProviderConfigRow[]> {
  cacheLife("hours");
  cacheTag("providers");
  return getStore().getProviderRows();
}

export async function getPublicPlayerSettings(): Promise<PlayerSettings> {
  cacheLife("hours");
  cacheTag("player-settings");
  return getStore().getPlayerSettings();
}

export async function getCachedFeatured(): Promise<FeaturedRecord[]> {
  cacheLife("hours");
  cacheTag("featured");
  return getStore().getFeatured();
}

function slideFromDetails(detail: TmdbMovieDetail | TmdbTvDetail): HeroSlide {
  const mediaType: MediaType = "title" in detail ? "movie" : "tv";
  const movie = mediaType === "movie" ? (detail as TmdbMovieDetail) : null;
  const tv = mediaType === "tv" ? (detail as TmdbTvDetail) : null;
  const date = movie?.release_date ?? tv?.first_air_date;
  const year = date ? Number(date.slice(0, 4)) || null : null;
  return {
    id: detail.id,
    mediaType,
    title: movie?.title ?? tv?.name ?? "Untitled",
    overview: detail.overview ?? "",
    backdropPath: detail.backdrop_path ?? null,
    posterPath: detail.poster_path ?? null,
    year,
    rating: Number(detail.vote_average ?? 0),
    voteCount: Number(detail.vote_count ?? 0),
    genres: (detail.genres ?? []).map((g) => g.name).slice(0, 3),
    trailerKey: pickTrailerKey(detail.videos),
    runtime: movie?.runtime ?? tv?.episode_run_time?.[0] ?? null,
    certification: movie ? getMovieCertification(movie) : tv ? getTvCertification(tv) : null,
    watchHref: mediaType === "movie" ? `/watch/movie/${detail.id}` : `/watch/tv/${detail.id}`,
    detailsHref: mediaType === "movie" ? `/movie/${detail.id}` : `/tv/${detail.id}`,
  };
}

/** Build hero slides from admin-configured featured titles, else trending week. */
export async function getHeroSlides(): Promise<HeroSlide[]> {
  cacheLife({ stale: 300, revalidate: 1800, expire: 86_400 });
  cacheTag("hero");
  const featured = await getCachedFeatured();
  if (featured.length > 0) {
    const details = await Promise.all(
      featured.slice(0, 8).map((f) => (f.mediaType === "movie" ? getMovieDetail(f.tmdbId) : getTvDetail(f.tmdbId))),
    );
    return featured.slice(0, 8).map((_, i) => slideFromDetails(details[i] as TmdbMovieDetail | TmdbTvDetail));
  }
  const trending = await getTrending("all", "week", 1);
  const top = trending.results.filter((i) => i.backdropPath).slice(0, 5);
  const details = await Promise.all(
    top.map((item: MediaItem) => (item.mediaType === "movie" ? getMovieDetail(item.id) : getTvDetail(item.id))),
  );
  return top.map((_, i) => slideFromDetails(details[i] as TmdbMovieDetail | TmdbTvDetail));
}

/** Public rows used by the homepage and cacheable by category. */
export async function getHomeRow(
  row:
    | { kind: "trending_day" }
    | { kind: "trending_week" }
    | { kind: "movie_list"; category: MovieListCategory }
    | { kind: "tv_list"; category: TvListCategory },
): Promise<MediaItem[]> {
  cacheLife({ stale: 600, revalidate: 3600, expire: 86_400 });
  cacheTag("home-rows");
  switch (row.kind) {
    case "trending_day": return (await getTrending("all", "day", 1)).results.slice(0, 18);
    case "trending_week": return (await getTrending("all", "week", 1)).results.slice(0, 18);
    case "movie_list": return (await getMovieList(row.category, 1)).results.slice(0, 18);
    case "tv_list": return (await getTvList(row.category, 1)).results.slice(0, 18);
  }
}

export async function getDiscoverFallback(type: MediaType): Promise<MediaItem[]> {
  cacheLife({ stale: 600, revalidate: 3600, expire: 86_400 });
  cacheTag("recommendations");
  return (type === "movie" ? await discoverMovies({ sort: "popular", page: 1 }) : await discoverTv({ sort: "popular", page: 1 })).results.slice(0, 14);
}
