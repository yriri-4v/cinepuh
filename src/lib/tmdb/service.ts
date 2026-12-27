"use cache";

import { cacheLife, cacheTag } from "next/cache";
import { TmdbError, tmdbFetch } from "./client";
import { normalizeMovie, normalizePerson, normalizeTyped, normalizeTv } from "./normalize";
import type {
  TmdbGenre,
  TmdbMovieDetail,
  TmdbMovieSummary,
  TmdbPaginated,
  TmdbPersonDetail,
  TmdbPersonSummary,
  TmdbSeasonDetail,
  TmdbEpisode,
  TmdbTvDetail,
  TmdbTvSummary,
  TmdbCast,
  TmdbCrew,
  TmdbExternalIds,
  TmdbImage,
  TmdbVideo,
} from "./types";
import type {
  Genre,
  MediaItem,
  MediaType,
  Paginated,
  PersonItem,
  SearchResultItem,
} from "@/types/media";

/**
 * Cached TMDB service. Every exported function is a Next.js `"use cache"`
 * entry with an explicit lifetime and a shared `tmdb` cache tag, so pages can
 * be prerendered/streamed without hammering the TMDB API.
 */

const TRENDING_LIFE = { stale: 300, revalidate: 1800, expire: 86_400 };
const LIST_LIFE = { stale: 600, revalidate: 3600, expire: 259_200 };
const DETAIL_LIFE = { stale: 300, revalidate: 21_600, expire: 604_800 };
const SEARCH_LIFE = { stale: 60, revalidate: 300, expire: 3600 };
const GENRE_LIFE = { stale: 3600, revalidate: 604_800, expire: 2_592_000 };
const DISCOVER_LIFE = { stale: 300, revalidate: 1800, expire: 86_400 };

const MAX_PAGE = 500;
const MOVIE_APPEND = "credits,videos,recommendations,similar,external_ids,images,release_dates";
const TV_APPEND = "credits,videos,recommendations,similar,external_ids,images,content_ratings";

function clampPage(page?: number): number {
  const n = Number(page ?? 1);
  if (!Number.isFinite(n)) return 1;
  return Math.min(MAX_PAGE, Math.max(1, Math.trunc(n)));
}

function assertId(id: number): number {
  if (!Number.isInteger(id) || id <= 0) {
    throw new TmdbError("Invalid TMDB id.", 404, "NOT_FOUND");
  }
  return id;
}

function tagTmdb() {
  cacheTag("tmdb");
}

function emptyPage<T>(page = 1): Paginated<T> {
  return { page, results: [], totalPages: 0, totalResults: 0 };
}

/* ────────────────────────────── Trending ────────────────────────────── */

export type TimeWindow = "day" | "week";
export type TrendingMedia = "all" | "movie" | "tv";

export async function getTrending(
  mediaType: TrendingMedia,
  timeWindow: TimeWindow,
  page = 1,
): Promise<Paginated<MediaItem>> {
  cacheLife(TRENDING_LIFE);
  tagTmdb();
  const p = clampPage(page);
  const data = await tmdbFetch<TmdbPaginated<TmdbMovieSummary | TmdbTvSummary | TmdbPersonSummary>>(
    `/trending/${mediaType}/${timeWindow}`,
    { page: p, language: "en-US" },
  );
  const results: MediaItem[] = [];
  for (const item of data.results ?? []) {
    if (item.media_type === "person") continue;
    if (item.media_type === "tv") results.push(normalizeTv(item as TmdbTvSummary));
    else if (item.media_type === "movie") results.push(normalizeMovie(item as TmdbMovieSummary));
  }
  return {
    page: data.page ?? p,
    results,
    totalPages: Math.min(data.total_pages ?? 0, MAX_PAGE),
    totalResults: data.total_results ?? results.length,
  };
}

/* ─────────────────────────── Curated lists ──────────────────────────── */

export type MovieListCategory = "popular" | "top_rated" | "now_playing" | "upcoming";
export type TvListCategory = "popular" | "top_rated" | "on_the_air" | "airing_today";

const MOVIE_LIST_PATHS: Record<MovieListCategory, string> = {
  popular: "/movie/popular",
  top_rated: "/movie/top_rated",
  now_playing: "/movie/now_playing",
  upcoming: "/movie/upcoming",
};

const TV_LIST_PATHS: Record<TvListCategory, string> = {
  popular: "/tv/popular",
  top_rated: "/tv/top_rated",
  on_the_air: "/tv/on_the_air",
  airing_today: "/tv/airing_today",
};

export async function getMovieList(category: MovieListCategory, page = 1): Promise<Paginated<MediaItem>> {
  cacheLife(LIST_LIFE);
  tagTmdb();
  const p = clampPage(page);
  const data = await tmdbFetch<TmdbPaginated<TmdbMovieSummary>>(MOVIE_LIST_PATHS[category], {
    page: p,
    language: "en-US",
    include_adult: false,
  });
  return {
    page: data.page ?? p,
    results: (data.results ?? []).map(normalizeMovie),
    totalPages: Math.min(data.total_pages ?? 0, MAX_PAGE),
    totalResults: data.total_results ?? 0,
  };
}

export async function getTvList(category: TvListCategory, page = 1): Promise<Paginated<MediaItem>> {
  cacheLife(LIST_LIFE);
  tagTmdb();
  const p = clampPage(page);
  const data = await tmdbFetch<TmdbPaginated<TmdbTvSummary>>(TV_LIST_PATHS[category], {
    page: p,
    language: "en-US",
    include_adult: false,
  });
  return {
    page: data.page ?? p,
    results: (data.results ?? []).map(normalizeTv),
    totalPages: Math.min(data.total_pages ?? 0, MAX_PAGE),
    totalResults: data.total_results ?? 0,
  };
}

/* ─────────────────────────────── Genres ─────────────────────────────── */

export async function getGenres(mediaType: MediaType): Promise<Genre[]> {
  cacheLife(GENRE_LIFE);
  tagTmdb();
  const data = await tmdbFetch<{ genres: TmdbGenre[] }>(`/genre/${mediaType}/list`, { language: "en-US" });
  return [...(data.genres ?? [])].sort((a, b) => a.name.localeCompare(b.name));
}

/* ────────────────────────────── Discover ────────────────────────────── */

export type CatalogSort = "popular" | "rating" | "newest" | "oldest" | "title";

export interface CatalogFilters {
  genre?: number;
  year?: number;
  minRating?: number;
  sort?: CatalogSort;
}

export interface DiscoverParams extends CatalogFilters {
  page?: number;
}

function discoverSort(sort: CatalogSort | undefined, type: MediaType): string {
  switch (sort) {
    case "rating":
      return "vote_average.desc";
    case "newest":
      return type === "movie" ? "primary_release_date.desc" : "first_air_date.desc";
    case "oldest":
      return type === "movie" ? "primary_release_date.asc" : "first_air_date.asc";
    case "title":
      return type === "movie" ? "original_title.asc" : "original_name.asc";
    default:
      return "popularity.desc";
  }
}

async function fetchDiscover(
  type: MediaType,
  params: DiscoverParams,
): Promise<Paginated<MediaItem>> {
  const p = clampPage(params.page);
  const sort = params.sort ?? "popular";
  const query: Record<string, string | number | boolean | undefined> = {
    page: p,
    language: "en-US",
    include_adult: false,
    sort_by: discoverSort(sort, type),
  };
  if (Number.isInteger(params.genre) && (params.genre as number) > 0) {
    query.with_genres = params.genre as number;
  }
  if (Number.isInteger(params.year) && (params.year as number) > 1800) {
    if (type === "movie") query.primary_release_year = params.year as number;
    else query.first_air_date_year = params.year as number;
  }
  const minRating = Number(params.minRating ?? 0);
  if (Number.isFinite(minRating) && minRating > 0) {
    query["vote_average.gte"] = Math.min(10, minRating);
    query["vote_count.gte"] = 80;
  } else if (sort === "rating") {
    query["vote_count.gte"] = 200;
  }
  if (type === "movie") {
    query["certification_country"] = "US";
  }

  const data = await tmdbFetch<TmdbPaginated<TmdbMovieSummary | TmdbTvSummary>>(`/discover/${type}`, query);
  const results = (data.results ?? []).map((item) =>
    type === "movie" ? normalizeMovie(item as TmdbMovieSummary) : normalizeTv(item as TmdbTvSummary),
  );
  return {
    page: data.page ?? p,
    results,
    totalPages: Math.min(data.total_pages ?? 0, MAX_PAGE),
    totalResults: data.total_results ?? 0,
  };
}

export async function discoverMovies(params: DiscoverParams = {}): Promise<Paginated<MediaItem>> {
  cacheLife(DISCOVER_LIFE);
  tagTmdb();
  return fetchDiscover("movie", params);
}

export async function discoverTv(params: DiscoverParams = {}): Promise<Paginated<MediaItem>> {
  cacheLife(DISCOVER_LIFE);
  tagTmdb();
  return fetchDiscover("tv", params);
}

/* ────────────────────────── Detail endpoints ────────────────────────── */

export async function getMovieDetail(id: number): Promise<TmdbMovieDetail> {
  cacheLife(DETAIL_LIFE);
  tagTmdb();
  const movieId = assertId(id);
  return tmdbFetch<TmdbMovieDetail>(`/movie/${movieId}`, {
    language: "en-US",
    append_to_response: MOVIE_APPEND,
    include_image_language: "en,null",
  });
}

export async function getTvDetail(id: number): Promise<TmdbTvDetail> {
  cacheLife(DETAIL_LIFE);
  tagTmdb();
  const showId = assertId(id);
  return tmdbFetch<TmdbTvDetail>(`/tv/${showId}`, {
    language: "en-US",
    append_to_response: TV_APPEND,
    include_image_language: "en,null",
  });
}

export async function getTvSeason(id: number, seasonNumber: number): Promise<TmdbSeasonDetail> {
  cacheLife(DETAIL_LIFE);
  tagTmdb();
  const showId = assertId(id);
  if (!Number.isInteger(seasonNumber) || seasonNumber < 0 || seasonNumber > 200) {
    throw new TmdbError("Invalid season number.", 404, "NOT_FOUND");
  }
  return tmdbFetch<TmdbSeasonDetail>(`/tv/${showId}/season/${seasonNumber}`, { language: "en-US" });
}

export async function getTvEpisode(
  id: number,
  seasonNumber: number,
  episodeNumber: number,
): Promise<TmdbEpisode> {
  cacheLife(DETAIL_LIFE);
  tagTmdb();
  const showId = assertId(id);
  if (!Number.isInteger(seasonNumber) || seasonNumber < 0 || !Number.isInteger(episodeNumber) || episodeNumber < 1) {
    throw new TmdbError("Invalid episode.", 404, "NOT_FOUND");
  }
  return tmdbFetch<TmdbEpisode>(`/tv/${showId}/season/${seasonNumber}/episode/${episodeNumber}`, {
    language: "en-US",
  });
}

export async function getPerson(id: number): Promise<TmdbPersonDetail> {
  cacheLife(DETAIL_LIFE);
  tagTmdb();
  const personId = assertId(id);
  return tmdbFetch<TmdbPersonDetail>(`/person/${personId}`, {
    language: "en-US",
    append_to_response: "combined_credits,external_ids,images",
    include_image_language: "en,null",
  });
}

/* Dedicated sub-resource endpoints (also served through append_to_response above). */

export async function getMovieVideos(id: number): Promise<{ results: TmdbVideo[] }> {
  cacheLife(DETAIL_LIFE);
  tagTmdb();
  return tmdbFetch(`/movie/${assertId(id)}/videos`, { language: "en-US" });
}

export async function getTvVideos(id: number): Promise<{ results: TmdbVideo[] }> {
  cacheLife(DETAIL_LIFE);
  tagTmdb();
  return tmdbFetch(`/tv/${assertId(id)}/videos`, { language: "en-US" });
}

export async function getMovieCredits(id: number): Promise<{ cast: TmdbCast[]; crew: TmdbCrew[] }> {
  cacheLife(DETAIL_LIFE);
  tagTmdb();
  return tmdbFetch(`/movie/${assertId(id)}/credits`, { language: "en-US" });
}

export async function getTvCredits(id: number): Promise<{ cast: TmdbCast[]; crew: TmdbCrew[] }> {
  cacheLife(DETAIL_LIFE);
  tagTmdb();
  return tmdbFetch(`/tv/${assertId(id)}/credits`, { language: "en-US" });
}

export async function getMovieRecommendations(id: number, page = 1): Promise<Paginated<MediaItem>> {
  cacheLife(LIST_LIFE);
  tagTmdb();
  const data = await tmdbFetch<TmdbPaginated<TmdbMovieSummary>>(`/movie/${assertId(id)}/recommendations`, {
    page: clampPage(page),
    language: "en-US",
  });
  return {
    page: data.page ?? 1,
    results: (data.results ?? []).map(normalizeMovie),
    totalPages: Math.min(data.total_pages ?? 0, MAX_PAGE),
    totalResults: data.total_results ?? 0,
  };
}

export async function getTvRecommendations(id: number, page = 1): Promise<Paginated<MediaItem>> {
  cacheLife(LIST_LIFE);
  tagTmdb();
  const data = await tmdbFetch<TmdbPaginated<TmdbTvSummary>>(`/tv/${assertId(id)}/recommendations`, {
    page: clampPage(page),
    language: "en-US",
  });
  return {
    page: data.page ?? 1,
    results: (data.results ?? []).map(normalizeTv),
    totalPages: Math.min(data.total_pages ?? 0, MAX_PAGE),
    totalResults: data.total_results ?? 0,
  };
}

export async function getMovieSimilar(id: number, page = 1): Promise<Paginated<MediaItem>> {
  cacheLife(LIST_LIFE);
  tagTmdb();
  const data = await tmdbFetch<TmdbPaginated<TmdbMovieSummary>>(`/movie/${assertId(id)}/similar`, {
    page: clampPage(page),
    language: "en-US",
  });
  return {
    page: data.page ?? 1,
    results: (data.results ?? []).map(normalizeMovie),
    totalPages: Math.min(data.total_pages ?? 1, MAX_PAGE),
    totalResults: data.total_results ?? 0,
  };
}

export async function getTvSimilar(id: number, page = 1): Promise<Paginated<MediaItem>> {
  cacheLife(LIST_LIFE);
  tagTmdb();
  const data = await tmdbFetch<TmdbPaginated<TmdbTvSummary>>(`/tv/${assertId(id)}/similar`, {
    page: clampPage(page),
    language: "en-US",
  });
  return {
    page: data.page ?? 1,
    results: (data.results ?? []).map(normalizeTv),
    totalPages: Math.min(data.total_pages ?? 1, MAX_PAGE),
    totalResults: data.total_results ?? 0,
  };
}

export async function getMovieExternalIds(id: number): Promise<TmdbExternalIds> {
  cacheLife(DETAIL_LIFE);
  tagTmdb();
  return tmdbFetch(`/movie/${assertId(id)}/external_ids`);
}

export async function getTvExternalIds(id: number): Promise<TmdbExternalIds> {
  cacheLife(DETAIL_LIFE);
  tagTmdb();
  return tmdbFetch(`/tv/${assertId(id)}/external_ids`);
}

export async function getMovieImages(id: number): Promise<{ backdrops: TmdbImage[]; posters: TmdbImage[] }> {
  cacheLife(LIST_LIFE);
  tagTmdb();
  return tmdbFetch(`/movie/${assertId(id)}/images`, { include_image_language: "en,null" });
}

export async function getTvImages(id: number): Promise<{ backdrops: TmdbImage[]; posters: TmdbImage[] }> {
  cacheLife(LIST_LIFE);
  tagTmdb();
  return tmdbFetch(`/tv/${assertId(id)}/images`, { include_image_language: "en,null" });
}

export async function getMovieReleaseDates(
  id: number,
): Promise<{ results: Array<{ iso_3166_1: string; release_dates: Array<{ certification: string; release_date: string; type: number }> }> }> {
  cacheLife(LIST_LIFE);
  tagTmdb();
  return tmdbFetch(`/movie/${assertId(id)}/release_dates`);
}

export async function getTvContentRatings(
  id: number,
): Promise<{ results: Array<{ iso_3166_1: string; rating: string }> }> {
  cacheLife(LIST_LIFE);
  tagTmdb();
  return tmdbFetch(`/tv/${assertId(id)}/content_ratings`);
}

/* ────────────────────────────── Search ──────────────────────────────── */

export interface SearchSuggestions {
  query: string;
  media: MediaItem[];
  people: PersonItem[];
}

export async function getSearchSuggestions(rawQuery: string): Promise<SearchSuggestions> {
  cacheLife(SEARCH_LIFE);
  tagTmdb();
  const query = String(rawQuery ?? "").trim().slice(0, 80);
  if (query.length < 2) return { query, media: [], people: [] };
  const data = await tmdbFetch<TmdbPaginated<TmdbMovieSummary | TmdbTvSummary | TmdbPersonSummary>>(
    "/search/multi",
    { query, page: 1, include_adult: false, language: "en-US" },
  );
  const media: MediaItem[] = [];
  const people: PersonItem[] = [];
  for (const item of data.results ?? []) {
    if (item.media_type === "person") {
      if (people.length < 3) people.push(normalizePerson(item as TmdbPersonSummary));
    } else if (item.media_type === "tv") {
      if (media.length < 7) media.push(normalizeTv(item as TmdbTvSummary));
    } else {
      if (media.length < 7) media.push(normalizeMovie(item as TmdbMovieSummary));
    }
  }
  return { query, media, people };
}

export type SearchKind = "all" | "movie" | "tv" | "person";

export interface SearchCatalogParams extends CatalogFilters {
  query: string;
  kind: SearchKind;
  page?: number;
}

function compareBySort(sort: CatalogSort | undefined, a: MediaItem, b: MediaItem): number {
  switch (sort) {
    case "rating":
      return b.rating - a.rating || b.voteCount - a.voteCount;
    case "newest":
      return (b.releaseDate ?? "").localeCompare(a.releaseDate ?? "");
    case "oldest":
      return (a.releaseDate ?? "9999").localeCompare(b.releaseDate ?? "9999");
    case "title":
      return a.title.localeCompare(b.title);
    default:
      return b.popularity - a.popularity;
  }
}

function filterLocal(items: MediaItem[], filters: CatalogFilters): MediaItem[] {
  let out = items;
  if (filters.genre) out = out.filter((i) => i.genreIds.includes(filters.genre as number));
  if (filters.year) out = out.filter((i) => i.year === filters.year);
  if (filters.minRating) out = out.filter((i) => i.rating >= (filters.minRating as number));
  return out;
}

function interleave(a: MediaItem[], b: MediaItem[]): MediaItem[] {
  const out: MediaItem[] = [];
  const max = Math.max(a.length, b.length);
  for (let i = 0; i < max; i++) {
    if (i < a.length) out.push(a[i]);
    if (i < b.length) out.push(b[i]);
  }
  return out;
}

async function searchTyped(
  type: MediaType,
  query: string,
  page: number,
  year: number | undefined,
): Promise<{ items: MediaItem[]; totalPages: number; totalResults: number }> {
  cacheLife(SEARCH_LIFE);
  tagTmdb();
  const params: Record<string, string | number | boolean> = {
    query,
    page,
    include_adult: false,
    language: "en-US",
  };
  if (year) {
    if (type === "movie") params.year = year;
    else params.first_air_date_year = year;
  }
  const data = await tmdbFetch<TmdbPaginated<TmdbMovieSummary | TmdbTvSummary>>(`/search/${type}`, params);
  return {
    items: (data.results ?? []).map((item) => normalizeTyped(item, type)),
    totalPages: Math.min(data.total_pages ?? 0, MAX_PAGE),
    totalResults: data.total_results ?? 0,
  };
}

/**
 * Unified search / browse used by the /search results page.
 * - Empty query → discover (filters apply natively through TMDB).
 * - Text query → TMDB search endpoints; optional filters/sort are applied to
 *   the current result page (TMDB search has no discover filters).
 */
export async function searchCatalog(params: SearchCatalogParams): Promise<Paginated<SearchResultItem>> {
  cacheLife(SEARCH_LIFE);
  tagTmdb();
  const query = String(params.query ?? "").trim().slice(0, 120);
  const kind: SearchKind = ["all", "movie", "tv", "person"].includes(params.kind) ? params.kind : "all";
  const page = clampPage(params.page);
  const hasFilters = Boolean(params.genre || params.year || params.minRating || (params.sort && params.sort !== "popular"));

  if (kind === "person") {
    const data = await tmdbFetch<TmdbPaginated<TmdbPersonSummary>>(query ? "/search/person" : "/person/popular", {
      query: query || undefined,
      page,
      include_adult: false,
      language: "en-US",
    });
    return {
      page: data.page ?? page,
      results: (data.results ?? []).map((p) => ({ kind: "person" as const, item: normalizePerson(p) })),
      totalPages: Math.min(data.total_pages ?? 0, MAX_PAGE),
      totalResults: data.total_results ?? 0,
    };
  }

  if (!query) {
    // No text query → browse via discover.
    if (kind === "movie") {
      const res = await discoverMovies({ ...params, page });
      return { ...res, results: res.results.map((item) => ({ kind: "media" as const, item })) };
    }
    if (kind === "tv") {
      const res = await discoverTv({ ...params, page });
      return { ...res, results: res.results.map((item) => ({ kind: "media" as const, item })) };
    }
    const [movies, tv] = await Promise.all([
      discoverMovies({ ...params, page }),
      discoverTv({ ...params, page }),
    ]);
    let merged = interleave(movies.results, tv.results);
    merged = [...merged].sort((a, b) => compareBySort(params.sort, a, b));
    return {
      page,
      results: merged.map((item) => ({ kind: "media" as const, item })),
      totalPages: Math.max(movies.totalPages, tv.totalPages),
      totalResults: movies.totalResults + tv.totalResults,
    };
  }

  if (kind === "movie") {
    const res = await searchTyped("movie", query, page, params.year);
    let items = filterLocal(res.items, params);
    if (params.sort) items = [...items].sort((a, b) => compareBySort(params.sort, a, b));
    return {
      page,
      results: items.map((item) => ({ kind: "media" as const, item })),
      totalPages: res.totalPages,
      totalResults: res.totalResults,
    };
  }

  if (kind === "tv") {
    const res = await searchTyped("tv", query, page, params.year);
    let items = filterLocal(res.items, params);
    if (params.sort) items = [...items].sort((a, b) => compareBySort(params.sort, a, b));
    return {
      page,
      results: items.map((item) => ({ kind: "media" as const, item })),
      totalPages: res.totalPages,
      totalResults: res.totalResults,
    };
  }

  // kind === "all" with a text query
  if (!hasFilters) {
    const data = await tmdbFetch<TmdbPaginated<TmdbMovieSummary | TmdbTvSummary | TmdbPersonSummary>>(
      "/search/multi",
      { query, page, include_adult: false, language: "en-US" },
    );
    const results: SearchResultItem[] = [];
    for (const item of data.results ?? []) {
      if (item.media_type === "person") {
        results.push({ kind: "person", item: normalizePerson(item as TmdbPersonSummary) });
      } else if (item.media_type === "tv") {
        results.push({ kind: "media", item: normalizeTv(item as TmdbTvSummary) });
      } else if (item.media_type === "movie") {
        results.push({ kind: "media", item: normalizeMovie(item as TmdbMovieSummary) });
      }
    }
    return {
      page: data.page ?? page,
      results,
      totalPages: Math.min(data.total_pages ?? 0, MAX_PAGE),
      totalResults: data.total_results ?? 0,
    };
  }

  const [movies, tv] = await Promise.all([
    searchTyped("movie", query, page, undefined),
    searchTyped("tv", query, page, undefined),
  ]);
  let merged = filterLocal(interleave(movies.items, tv.items), params);
  merged = [...merged].sort((a, b) => compareBySort(params.sort, a, b));
  return {
    page,
    results: merged.map((item) => ({ kind: "media" as const, item })),
    totalPages: Math.max(movies.totalPages, tv.totalPages),
    totalResults: movies.totalResults + tv.totalResults,
  };
}

/** Search movies / TV / people individually (used by service consumers). */
export async function searchMovies(query: string, page = 1, year?: number): Promise<Paginated<MediaItem>> {
  const res = await searchTyped("movie", query.trim().slice(0, 120), clampPage(page), year);
  return { page: clampPage(page), results: res.items, totalPages: res.totalPages, totalResults: res.totalResults };
}

export async function searchTv(query: string, page = 1, year?: number): Promise<Paginated<MediaItem>> {
  const res = await searchTyped("tv", query.trim().slice(0, 120), clampPage(page), year);
  return { page: clampPage(page), results: res.items, totalPages: res.totalPages, totalResults: res.totalResults };
}

export async function searchPeople(query: string, page = 1): Promise<Paginated<PersonItem>> {
  cacheLife(SEARCH_LIFE);
  tagTmdb();
  const q = query.trim().slice(0, 120);
  const p = clampPage(page);
  if (!q) return emptyPage<PersonItem>(p);
  const data = await tmdbFetch<TmdbPaginated<TmdbPersonSummary>>("/search/person", {
    query: q,
    page: p,
    include_adult: false,
    language: "en-US",
  });
  return {
    page: data.page ?? p,
    results: (data.results ?? []).map(normalizePerson),
    totalPages: Math.min(data.total_pages ?? 0, MAX_PAGE),
    totalResults: data.total_results ?? 0,
  };
}
