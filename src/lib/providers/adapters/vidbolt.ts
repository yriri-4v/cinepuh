import type { ProviderDefinition } from "../types";
import { normalizeHexColor, normalizeSubtitleLanguage, setIf, startAtParam, validateInput } from "../helpers";

/**
 * VidBolt — docs: https://vidbolt.pro/ (verified 2026-12-27). The docs embed
 * URLs use the `vidbolt.xyz` origin.
 * Movies: https://vidbolt.xyz/movie/{tmdb_id}
 * TV:     https://vidbolt.xyz/tv/{tmdb_id}/{season}/{episode}
 * Params: theme=<hex>, autoPlay=true, startAt=<seconds>, audio=<lang>
 * Events: postMessage { type: "ready" | "play" | "pause" | "timeupdate" | "durationchange" | "ended" }
 *
 * Availability note: during verification on 2026-12-27 both documented example
 * URLs (movie/1007757 and tv/1399/1/1) returned HTTP 404 from this network, so
 * the provider ships disabled ("degraded") until it can be confirmed working.
 */
export const vidbolt: ProviderDefinition = {
  id: "vidbolt",
  name: "VidBolt",
  logo: "/providers/vidbolt.svg",
  baseUrl: "https://vidbolt.pro",
  docsUrl: "https://vidbolt.pro/",
  description: "Beta player with multi-audio tracks, subtitles and postMessage playback events.",
  mediaTypes: ["movie", "tv"],
  supportsSubtitles: true,
  supportsEpisodes: true,
  supportsEvents: true,
  supportsProgress: true,
  availability: "degraded",
  availabilityNote:
    "Documented embed URLs returned HTTP 404 during build verification on 2026-12-27 — disabled by default until confirmed working.",
  verifiedAt: "2026-12-27",
  defaultEnabled: false,
  defaultPosition: 9,
  brandColor: "#A78BFA",
  eventOrigins: ["https://vidbolt.xyz"],
  buildEmbedUrl(input) {
    const v = validateInput(input);
    if (!v) return null;
    const url = new URL(
      v.season === null
        ? `https://vidbolt.xyz/movie/${v.tmdbId}`
        : `https://vidbolt.xyz/tv/${v.tmdbId}/${v.season}/${v.episode}`,
    );
    const opts = input.options ?? {};
    setIf(url, "theme", normalizeHexColor(opts.accentColor));
    if (opts.autoplay) url.searchParams.set("autoPlay", "true");
    setIf(url, "startAt", startAtParam(input.startAt));
    setIf(url, "audio", normalizeSubtitleLanguage(opts.subtitleLanguage));
    return url.toString();
  },
};
