import { adrock } from "./adapters/adrock";
import { vidbolt } from "./adapters/vidbolt";
import { vidcore } from "./adapters/vidcore";
import { videasy } from "./adapters/videasy";
import { vidfast } from "./adapters/vidfast";
import { vidlink } from "./adapters/vidlink";
import { vidnest } from "./adapters/vidnest";
import { vidsrc } from "./adapters/vidsrc";
import { vidup } from "./adapters/vidup";
import { vidzee } from "./adapters/vidzee";
import { isValidTmdbId, isValidSeason, isValidEpisode } from "./helpers";
import type {
  ClientProvider,
  PlayerSettings,
  ProviderBuildInput,
  ProviderBuildOptions,
  ProviderConfigRow,
  ProviderDefinition,
} from "./types";

/**
 * Provider registry. Order here is the fallback order when no database
 * configuration exists; admins can reorder, enable/disable and configure
 * providers at runtime from /admin/providers.
 */
export const PROVIDERS: ProviderDefinition[] = [
  vidlink,
  vidfast,
  videasy,
  vidcore,
  vidsrc,
  vidnest,
  vidup,
  vidzee,
  vidbolt,
  adrock,
];

export const DEFAULT_PLAYER_SETTINGS: PlayerSettings = {
  defaultProviderId: "vidlink",
  autoplay: false,
  accentColor: "#e7b45c",
  subtitleLanguage: "en",
};

export function getProvider(id: string): ProviderDefinition | undefined {
  return PROVIDERS.find((p) => p.id === id);
}

export function getDefaultProviderConfigs(): ProviderConfigRow[] {
  const now = new Date(0).toISOString();
  return PROVIDERS.map((p) => ({
    id: p.id,
    name: p.name,
    baseUrl: p.baseUrl,
    logo: p.logo,
    enabled: p.defaultEnabled,
    position: p.defaultPosition,
    config: {},
    updatedAt: now,
  }));
}

/**
 * Merge persisted provider configuration (enabled / position / options) with
 * the static registry. Unknown DB rows are ignored; missing rows fall back to
 * registry defaults. Disabled or unverified providers are never exposed to
 * the public player.
 */
export function mergeProviderConfigs(rows: ProviderConfigRow[]): ProviderConfigRow[] {
  const byId = new Map(rows.map((r) => [r.id, r]));
  return PROVIDERS.map((def) => {
    const row = byId.get(def.id);
    const merged: ProviderConfigRow = {
      id: def.id,
      name: def.name,
      baseUrl: def.baseUrl,
      logo: def.logo,
      enabled: row ? row.enabled : def.defaultEnabled,
      position: row ? row.position : def.defaultPosition,
      config: row?.config ?? {},
      updatedAt: row?.updatedAt ?? new Date(0).toISOString(),
    };
    // Unverified providers can never be enabled, regardless of stored config.
    if (def.availability === "unverified") merged.enabled = false;
    return merged;
  }).sort((a, b) => a.position - b.position || PROVIDERS.findIndex((p) => p.id === a.id) - PROVIDERS.findIndex((p) => p.id === b.id));
}

/** Providers exposed to the public player: enabled, verified, ordered. */
export function toActiveClientProviders(
  rows: ProviderConfigRow[],
  settings: PlayerSettings,
): ClientProvider[] {
  const merged = mergeProviderConfigs(rows);
  const out: ClientProvider[] = [];
  for (const row of merged) {
    const def = getProvider(row.id);
    if (!def || !row.enabled || def.availability === "unverified") continue;
    out.push({
      id: def.id,
      name: def.name,
      logo: def.logo,
      baseUrl: def.baseUrl,
      docsUrl: def.docsUrl,
      description: def.description,
      mediaTypes: def.mediaTypes,
      supportsSubtitles: def.supportsSubtitles,
      supportsEpisodes: def.supportsEpisodes,
      supportsEvents: def.supportsEvents,
      supportsProgress: def.supportsProgress,
      availability: def.availability,
      availabilityNote: def.availabilityNote,
      brandColor: def.brandColor,
      position: row.position,
      options: {
        autoplay: settings.autoplay,
        accentColor: settings.accentColor,
        subtitleLanguage: settings.subtitleLanguage,
        ...row.config,
      },
    });
  }
  return out;
}

/** Client helper: resolve a provider's embed URL using its stored options. */
export function buildClientEmbedUrl(
  provider: ClientProvider,
  input: Omit<ProviderBuildInput, "options">,
): string | null {
  const def = getProvider(provider.id);
  if (!def || !provider.mediaTypes.includes(input.mediaType)) return null;
  return def.buildEmbedUrl({ ...input, options: provider.options });
}

/** Validate untrusted build input (e.g. from query params). */
export function sanitizeBuildInput(input: ProviderBuildInput): ProviderBuildInput | null {
  if (!isValidTmdbId(input.tmdbId)) return null;
  if (input.mediaType === "tv" && (!isValidSeason(input.season) || !isValidEpisode(input.episode))) return null;
  const opts: ProviderBuildOptions = {};
  if (input.options?.autoplay) opts.autoplay = true;
  return { ...input, options: opts };
}

export const PROVIDER_AVAILABILITY_LABEL: Record<string, string> = {
  live: "Live",
  degraded: "Degraded",
  unverified: "Unverified",
};
