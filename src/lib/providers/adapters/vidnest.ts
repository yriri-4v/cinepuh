import type { ProviderDefinition } from "../types";
import { setIf, startAtParam, validateInput } from "../helpers";

const ALLOWED_SERVERS = new Set(["lamda", "primesrc", "sigma", "alfa", "beta", "gama", "catflix", "hexa", "delta"]);

/**
 * VidNest — docs: https://vidnest.fun/ (verified 2026-12-27).
 * Movies: https://vidnest.fun/movie/{TMDB_ID}
 * TV:     https://vidnest.fun/tv/{TMDB_ID}/{SEASON}/{EPISODE}
 * Params: startAt=<seconds>, server=<allowed name>
 * Events: progress docs exist on the landing page but the wire format was not fully
 *         verifiable, so progress is not consumed automatically.
 */
export const vidnest: ProviderDefinition = {
  id: "vidnest",
  name: "VidNest",
  logo: "/providers/vidnest.svg",
  baseUrl: "https://vidnest.fun",
  docsUrl: "https://vidnest.fun/",
  description: "Large library with selectable internal servers and a clean, ad-free player.",
  mediaTypes: ["movie", "tv"],
  supportsSubtitles: true,
  supportsEpisodes: true,
  supportsEvents: false,
  supportsProgress: false,
  availability: "live",
  availabilityNote: "Embed endpoint returned HTTP 200 during build verification; docs checked 2026-12-27.",
  verifiedAt: "2026-12-27",
  defaultEnabled: true,
  defaultPosition: 6,
  brandColor: "#34D399",
  eventOrigins: ["https://vidnest.fun"],
  buildEmbedUrl(input) {
    const v = validateInput(input);
    if (!v) return null;
    const url = new URL(
      v.season === null
        ? `https://vidnest.fun/movie/${v.tmdbId}`
        : `https://vidnest.fun/tv/${v.tmdbId}/${v.season}/${v.episode}`,
    );
    const opts = input.options ?? {};
    setIf(url, "startAt", startAtParam(input.startAt));
    setIf(url, "server", opts.server && ALLOWED_SERVERS.has(opts.server) ? opts.server : null);
    return url.toString();
  },
};
