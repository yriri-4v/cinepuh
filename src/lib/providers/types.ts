import type { MediaType } from "@/types/media";

export type ProviderAvailability = "live" | "degraded" | "unverified";

export interface ProviderBuildOptions {
  /** Request autoplay where the provider documents it. */
  autoplay?: boolean;
  /** Six-digit hex accent colour (no leading #). */
  accentColor?: string;
  /** ISO 639-1 subtitle language (e.g. "en"). */
  subtitleLanguage?: string;
  /** Provider-specific preferred server (only where documented). */
  server?: string;
}

export interface ProviderBuildInput {
  mediaType: MediaType;
  tmdbId: number;
  season?: number;
  episode?: number;
  options?: ProviderBuildOptions;
  /** Resume position in seconds, where the provider documents a startAt parameter. */
  startAt?: number | null;
}

/**
 * A provider adapter. Every adapter is independent and only builds embed URLs
 * that are documented by the provider — nothing is guessed.
 */
export interface ProviderDefinition {
  id: string;
  name: string;
  /** Public path of an original monogram logo (not a third-party trademark). */
  logo: string;
  baseUrl: string;
  docsUrl: string | null;
  description: string;
  mediaTypes: MediaType[];
  supportsSubtitles: boolean;
  supportsEpisodes: boolean;
  supportsEvents: boolean;
  supportsProgress: boolean;
  availability: ProviderAvailability;
  availabilityNote: string;
  /** Date the embed endpoint was last checked (ISO date) or null. */
  verifiedAt: string | null;
  defaultEnabled: boolean;
  defaultPosition: number;
  brandColor: string;
  /** Origins accepted for postMessage events from this provider's iframe. */
  eventOrigins: string[];
  /**
   * Build a validated embed URL for the given title. Returns null when the
   * input is not supported (e.g. TV without a season/episode, unverified
   * provider, malformed options).
   */
  buildEmbedUrl: (input: ProviderBuildInput) => string | null;
}

/** Provider config surfaced to the client player (no server-only code). */
export interface ClientProvider {
  id: string;
  name: string;
  logo: string;
  baseUrl: string;
  docsUrl: string | null;
  description: string;
  mediaTypes: MediaType[];
  supportsSubtitles: boolean;
  supportsEpisodes: boolean;
  supportsEvents: boolean;
  supportsProgress: boolean;
  availability: ProviderAvailability;
  availabilityNote: string;
  brandColor: string;
  position: number;
  options: ProviderBuildOptions;
}

export interface ProviderConfigRow {
  id: string;
  name: string;
  baseUrl: string;
  logo: string;
  enabled: boolean;
  position: number;
  config: ProviderBuildOptions;
  updatedAt: string;
}

export interface PlayerSettings {
  defaultProviderId: string;
  autoplay: boolean;
  accentColor: string;
  subtitleLanguage: string;
}
