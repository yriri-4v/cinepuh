import type { MediaItem, MediaType, PersonItem } from "@/types/media";
import type {
  TmdbCast,
  TmdbCrew,
  TmdbEpisode,
  TmdbMovieDetail,
  TmdbMovieSummary,
  TmdbPersonSummary,
  TmdbTvDetail,
  TmdbTvSummary,
} from "./types";

export function parseYear(date?: string | null): number | null {
  if (!date) return null;
  const match = /^(\d{4})/.exec(date);
  return match ? Number(match[1]) : null;
}

export function normalizeMovie(m: TmdbMovieSummary): MediaItem {
  return {
    id: m.id,
    mediaType: "movie",
    title: m.title || "Untitled",
    originalTitle: m.original_title ?? null,
    overview: m.overview ?? "",
    posterPath: m.poster_path ?? null,
    backdropPath: m.backdrop_path ?? null,
    releaseDate: m.release_date || null,
    year: parseYear(m.release_date),
    rating: Number(m.vote_average ?? 0),
    voteCount: Number(m.vote_count ?? 0),
    popularity: Number(m.popularity ?? 0),
    genreIds: Array.isArray(m.genre_ids) ? m.genre_ids : [],
  };
}

export function normalizeTv(t: TmdbTvSummary): MediaItem {
  return {
    id: t.id,
    mediaType: "tv",
    title: t.name || "Untitled",
    originalTitle: t.original_name ?? null,
    overview: t.overview ?? "",
    posterPath: t.poster_path ?? null,
    backdropPath: t.backdrop_path ?? null,
    releaseDate: t.first_air_date || null,
    year: parseYear(t.first_air_date),
    rating: Number(t.vote_average ?? 0),
    voteCount: Number(t.vote_count ?? 0),
    popularity: Number(t.popularity ?? 0),
    genreIds: Array.isArray(t.genre_ids) ? t.genre_ids : [],
  };
}

/** Normalize a title when the media type comes from context (search endpoints). */
export function normalizeTyped(item: TmdbMovieSummary | TmdbTvSummary, mediaType: MediaType): MediaItem {
  return mediaType === "movie"
    ? normalizeMovie(item as TmdbMovieSummary)
    : normalizeTv(item as TmdbTvSummary);
}

export function normalizePerson(p: TmdbPersonSummary): PersonItem {
  const knownFor: MediaItem[] = [];
  for (const credit of p.known_for ?? []) {
    const type = credit.media_type ?? ("title" in credit ? "movie" : "tv");
    if (type === "movie") knownFor.push(normalizeMovie(credit as TmdbMovieSummary));
    else if (type === "tv") knownFor.push(normalizeTv(credit as TmdbTvSummary));
  }
  return {
    id: p.id,
    name: p.name || "Unknown",
    profilePath: p.profile_path ?? null,
    knownForDepartment: p.known_for_department ?? null,
    popularity: Number(p.popularity ?? 0),
    knownFor,
  };
}

const US_CERT_ORDER = ["G", "PG", "PG-13", "R", "NC-17", "NR", "TV-Y", "TV-Y7", "TV-G", "TV-PG", "TV-14", "TV-MA"];

/** Pick a content rating, preferring the US, then the first non-empty rating. */
export function getMovieCertification(movie: Pick<TmdbMovieDetail, "release_dates" | "adult">): string | null {
  const results = movie.release_dates?.results ?? [];
  const us = results.find((r) => r.iso_3166_1 === "US");
  const pick = (entries: { certification: string }[]) =>
    entries.map((e) => e.certification?.trim()).find((c) => c && c.length > 0 && c.length <= 6) ?? null;
  const usCert = us ? pick(us.release_dates) : null;
  if (usCert) return usCert;
  for (const country of results) {
    const cert = pick(country.release_dates);
    if (cert && US_CERT_ORDER.includes(cert)) return cert;
  }
  return null;
}

export function getTvCertification(tv: Pick<TmdbTvDetail, "content_ratings">): string | null {
  const results = tv.content_ratings?.results ?? [];
  const us = results.find((r) => r.iso_3166_1 === "US" && r.rating);
  if (us?.rating) return us.rating;
  const first = results.find((r) => r.rating && US_CERT_ORDER.includes(r.rating));
  return first?.rating ?? null;
}

export function extractDirectors(crew: TmdbCrew[] | undefined): TmdbCrew[] {
  const directors = (crew ?? []).filter((c) => c.job === "Director");
  const seen = new Set<number>();
  return directors.filter((d) => (seen.has(d.id) ? false : (seen.add(d.id), true)));
}

const WRITER_JOBS = new Set(["Screenplay", "Writer", "Story", "Novel", "Comic Book", "Author", "Teleplay"]);

export function extractWriters(crew: TmdbCrew[] | undefined): TmdbCrew[] {
  const seen = new Set<number>();
  return (crew ?? []).filter((c) => {
    if (!c.job || !WRITER_JOBS.has(c.job)) return false;
    if (seen.has(c.id)) return false;
    seen.add(c.id);
    return true;
  });
}

export function topCast(cast: TmdbCast[] | undefined, limit = 14): TmdbCast[] {
  return [...(cast ?? [])].sort((a, b) => (a.order ?? 999) - (b.order ?? 999)).slice(0, limit);
}

export function normalizeEpisode(ep: TmdbEpisode) {
  return {
    id: ep.id,
    seasonNumber: ep.season_number,
    episodeNumber: ep.episode_number,
    name: ep.name || `Episode ${ep.episode_number}`,
    overview: ep.overview ?? "",
    airDate: ep.air_date || null,
    runtime: ep.runtime ?? null,
    stillPath: ep.still_path ?? null,
    rating: Number(ep.vote_average ?? 0),
    voteCount: Number(ep.vote_count ?? 0),
  };
}
