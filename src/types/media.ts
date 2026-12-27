export type MediaType = "movie" | "tv";

/** Normalized title used across cards, carousels, watchlists and history. */
export interface MediaItem {
  id: number;
  mediaType: MediaType;
  title: string;
  originalTitle: string | null;
  overview: string;
  posterPath: string | null;
  backdropPath: string | null;
  releaseDate: string | null;
  year: number | null;
  rating: number;
  voteCount: number;
  popularity: number;
  genreIds: number[];
}

export interface PersonItem {
  id: number;
  name: string;
  profilePath: string | null;
  knownForDepartment: string | null;
  popularity: number;
  knownFor: MediaItem[];
}

export type SearchResultItem =
  | { kind: "media"; item: MediaItem }
  | { kind: "person"; item: PersonItem };

export interface Paginated<T> {
  page: number;
  results: T[];
  totalPages: number;
  totalResults: number;
}

export interface Genre {
  id: number;
  name: string;
}

export interface HeroSlide {
  id: number;
  mediaType: MediaType;
  title: string;
  overview: string;
  backdropPath: string | null;
  posterPath: string | null;
  year: number | null;
  rating: number;
  voteCount: number;
  genres: string[];
  trailerKey: string | null;
  runtime: number | null;
  certification: string | null;
  watchHref: string;
  detailsHref: string;
}

/** Item shape stored in watchlists / history / continue-watching. */
export interface StoredMediaItem {
  mediaType: MediaType;
  tmdbId: number;
  title: string;
  posterPath: string | null;
  backdropPath?: string | null;
  year?: number | null;
  rating?: number;
  genreIds?: number[];
  episodeTitle?: string | null;
  seasonNumber?: number | null;
  episodeNumber?: number | null;
}

/** Lightweight summary passed from server to player (never full TMDB payloads). */
export interface PlayerEpisodeInfo {
  seasonNumber: number;
  episodeNumber: number;
  name: string;
  overview: string;
  stillPath: string | null;
  airDate: string | null;
  runtime: number | null;
  rating: number;
}

export interface PlayerSeasonInfo {
  seasonNumber: number;
  name: string;
  episodeCount: number;
}
