/** Minimal, hand-written TMDB v3 response types covering the fields we use. */

export interface TmdbPaginated<T> {
  page: number;
  results: T[];
  total_pages: number;
  total_results: number;
}

export interface TmdbMovieSummary {
  id: number;
  media_type?: "movie";
  title: string;
  original_title?: string;
  overview: string;
  poster_path: string | null;
  backdrop_path: string | null;
  release_date?: string;
  genre_ids?: number[];
  vote_average?: number;
  vote_count?: number;
  popularity?: number;
  adult?: boolean;
  original_language?: string;
}

export interface TmdbTvSummary {
  id: number;
  media_type?: "tv";
  name: string;
  original_name?: string;
  overview: string;
  poster_path: string | null;
  backdrop_path: string | null;
  first_air_date?: string;
  genre_ids?: number[];
  vote_average?: number;
  vote_count?: number;
  popularity?: number;
  origin_country?: string[];
  original_language?: string;
}

export interface TmdbPersonSummary {
  id: number;
  media_type?: "person";
  name: string;
  profile_path: string | null;
  known_for_department?: string;
  popularity?: number;
  known_for?: Array<TmdbMovieSummary | TmdbTvSummary>;
}

export interface TmdbGenre {
  id: number;
  name: string;
}

export interface TmdbVideo {
  id: string;
  key: string;
  name: string;
  site: string;
  type: string;
  official?: boolean;
  published_at?: string;
  iso_639_1?: string;
}

export interface TmdbCast {
  id: number;
  name: string;
  character?: string;
  profile_path: string | null;
  order?: number;
  known_for_department?: string;
}

export interface TmdbCrew {
  id: number;
  name: string;
  job?: string;
  department?: string;
  profile_path: string | null;
}

export interface TmdbCompany {
  id: number;
  name: string;
  logo_path: string | null;
  origin_country?: string;
}

export interface TmdbCountry {
  iso_3166_1: string;
  name: string;
}

export interface TmdbExternalIds {
  imdb_id?: string | null;
  facebook_id?: string | null;
  instagram_id?: string | null;
  twitter_id?: string | null;
  wikidata_id?: string | null;
  tiktok_id?: string | null;
  youtube_id?: string | null;
}

export interface TmdbImage {
  file_path: string;
  width: number;
  height: number;
  aspect_ratio: number;
  iso_639_1?: string | null;
  vote_average?: number;
}

export interface TmdbReleaseDateEntry {
  certification: string;
  iso_639_1: string;
  note?: string;
  release_date: string;
  type: number;
}

export interface TmdbMovieDetail extends TmdbMovieSummary {
  genres: TmdbGenre[];
  runtime: number | null;
  status: string;
  tagline: string | null;
  homepage: string | null;
  imdb_id: string | null;
  budget: number;
  revenue: number;
  production_companies: TmdbCompany[];
  production_countries: TmdbCountry[];
  spoken_languages: { iso_639_1: string; english_name: string; name: string }[];
  belongs_to_collection: { id: number; name: string; poster_path: string | null; backdrop_path: string | null } | null;
  credits?: { cast: TmdbCast[]; crew: TmdbCrew[] };
  videos?: { results: TmdbVideo[] };
  recommendations?: TmdbPaginated<TmdbMovieSummary>;
  similar?: TmdbPaginated<TmdbMovieSummary>;
  external_ids?: TmdbExternalIds;
  images?: { backdrops: TmdbImage[]; posters: TmdbImage[] };
  release_dates?: {
    results: Array<{ iso_3166_1: string; release_dates: TmdbReleaseDateEntry[] }>;
  };
}

export interface TmdbSeasonSummary {
  id: number;
  season_number: number;
  name: string;
  overview: string;
  poster_path: string | null;
  air_date: string | null;
  episode_count: number;
  vote_average?: number;
}

export interface TmdbTvDetail extends Omit<TmdbTvSummary, "genre_ids"> {
  genres: TmdbGenre[];
  created_by: { id: number; name: string; profile_path: string | null }[];
  episode_run_time: number[];
  first_air_date?: string;
  last_air_date?: string;
  last_episode_to_air?: TmdbEpisode | null;
  next_episode_to_air?: TmdbEpisode | null;
  homepage?: string | null;
  in_production?: boolean;
  networks?: { id: number; name: string; logo_path: string | null }[];
  number_of_episodes?: number;
  number_of_seasons?: number;
  seasons: TmdbSeasonSummary[];
  status?: string;
  tagline?: string | null;
  type?: string;
  production_companies?: TmdbCompany[];
  production_countries?: TmdbCountry[];
  spoken_languages?: { iso_639_1: string; english_name: string; name: string }[];
  credits?: { cast: TmdbCast[]; crew: TmdbCrew[] };
  aggregate_credits?: {
    cast: Array<{
      id: number;
      name: string;
      profile_path: string | null;
      order?: number;
      roles?: { character: string; episode_count: number }[];
      total_episode_count?: number;
    }>;
  };
  videos?: { results: TmdbVideo[] };
  recommendations?: TmdbPaginated<TmdbTvSummary>;
  similar?: TmdbPaginated<TmdbTvSummary>;
  external_ids?: TmdbExternalIds;
  images?: { backdrops: TmdbImage[]; posters: TmdbImage[] };
  content_ratings?: {
    results: Array<{ iso_3166_1: string; rating: string }>;
  };
}

export interface TmdbEpisode {
  id: number;
  name: string;
  overview: string;
  air_date: string | null;
  episode_number: number;
  season_number: number;
  runtime: number | null;
  still_path: string | null;
  vote_average: number;
  vote_count: number;
  show_id?: number;
}

export interface TmdbSeasonDetail {
  _id: string;
  id: number;
  name: string;
  overview: string;
  poster_path: string | null;
  season_number: number;
  air_date: string | null;
  episodes: TmdbEpisode[];
  vote_average?: number;
}

export interface TmdbPersonDetail extends TmdbPersonSummary {
  biography: string;
  birthday: string | null;
  deathday: string | null;
  place_of_birth: string | null;
  homepage: string | null;
  imdb_id: string | null;
  also_known_as: string[];
  gender?: number;
  combined_credits?: {
    cast: Array<
      (TmdbMovieSummary | TmdbTvSummary) & {
        media_type: "movie" | "tv";
        character?: string;
        credit_id?: string;
        episode_count?: number;
      }
    >;
    crew: Array<
      (TmdbMovieSummary | TmdbTvSummary) & {
        media_type: "movie" | "tv";
        job?: string;
        department?: string;
      }
    >;
  };
  external_ids?: TmdbExternalIds;
}
