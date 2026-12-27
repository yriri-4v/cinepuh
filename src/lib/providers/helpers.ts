import type { ProviderBuildInput, ProviderBuildOptions } from "./types";

/** Shared validation + URL helpers for provider adapters. */

export function isValidTmdbId(id: number): boolean {
  return Number.isInteger(id) && id > 0 && id < 100_000_000;
}

export function isValidSeason(season: unknown): season is number {
  return Number.isInteger(season) && (season as number) >= 0 && (season as number) < 200;
}

export function isValidEpisode(episode: unknown): episode is number {
  return Number.isInteger(episode) && (episode as number) >= 1 && (episode as number) < 5000;
}

export function isValidStartAt(startAt: unknown): startAt is number {
  return typeof startAt === "number" && Number.isFinite(startAt) && startAt >= 0 && startAt < 86_400;
}

/** Normalize a 6-digit hex colour, accepting an optional leading '#'. */
export function normalizeHexColor(color?: string | null): string | null {
  if (!color) return null;
  const clean = color.trim().replace(/^#/, "");
  return /^[0-9a-fA-F]{6}$/.test(clean) ? clean.toLowerCase() : null;
}

export function normalizeSubtitleLanguage(lang?: string | null): string | null {
  if (!lang) return null;
  const clean = lang.trim().toLowerCase();
  return /^[a-z]{2,3}$/.test(clean) ? clean : null;
}

/** Validate the common part of a build input, returning TV coordinates when relevant. */
export function validateInput(
  input: ProviderBuildInput,
): { tmdbId: number; season: number | null; episode: number | null } | null {
  if (!isValidTmdbId(input.tmdbId)) return null;
  if (input.mediaType === "movie") return { tmdbId: input.tmdbId, season: null, episode: null };
  if (input.mediaType === "tv") {
    if (!isValidSeason(input.season) || !isValidEpisode(input.episode)) return null;
    return { tmdbId: input.tmdbId, season: input.season, episode: input.episode };
  }
  return null;
}

export function startAtParam(startAt: number | null | undefined): string | null {
  return isValidStartAt(startAt) && startAt > 5 ? String(Math.floor(startAt)) : null;
}

export function setIf(url: URL, key: string, value: string | null | undefined): void {
  if (value !== null && value !== undefined && value !== "") url.searchParams.set(key, value);
}

/** Only allow https URLs when a provider setting is interpolated into an embed URL. */
export function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}
