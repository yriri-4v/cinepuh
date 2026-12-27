import { IMAGE_HOST } from "@/lib/config/site";

export type PosterSize = "w92" | "w154" | "w185" | "w300" | "w342" | "w500" | "w780";
export type BackdropSize = "w300" | "w780" | "w1280" | "original";
export type ProfileSize = "w45" | "w185" | "h632";
export type StillSize = "w92" | "w185" | "w300" | "original";

/** Build an absolute TMDB image URL using the official size configurations. */
export function tmdbImage(path: string | null | undefined, size: PosterSize | BackdropSize | ProfileSize | StillSize): string | null {
  if (!path) return null;
  const clean = path.startsWith("/") ? path : `/${path}`;
  return `${IMAGE_HOST}/t/p/${size}${clean}`;
}

/** Pick the best available YouTube trailer key. */
export function pickTrailerKey(
  videos:
    | {
        results?: Array<{
          key?: string;
          site?: string;
          type?: string;
          official?: boolean;
          name?: string;
          published_at?: string;
          iso_639_1?: string;
        }>;
      }
    | null
    | undefined,
): string | null {
  const list = (videos?.results ?? []).filter((v) => v.site === "YouTube" && v.key);
  if (list.length === 0) return null;
  const score = (v: (typeof list)[number]) => {
    let s = 0;
    if (v.type === "Trailer") s += 5;
    else if (v.type === "Teaser") s += 3;
    else if (v.type === "Clip") s += 1;
    if (v.official) s += 2;
    if (v.iso_639_1 === "en") s += 1;
    return s;
  };
  return [...list].sort((a, b) => score(b) - score(a))[0]?.key ?? null;
}
