import type { ProviderDefinition } from "../types";
import { normalizeHexColor, setIf, startAtParam, validateInput } from "../helpers";

/**
 * VidUp — docs: https://vidup.to/ (documentation bundled in the site, verified 2026-12-27).
 * Embed origin is vidup.cx (as documented in the site's endpoint examples).
 * Movies: https://vidup.cx/movie/{tmdb or imdb id}
 * TV:     https://vidup.cx/tv/{id}/{season}/{episode}
 * Params: autoPlay=true, theme=<hex>, startAt=<seconds>, nextButton=true, autoNext=true (TV)
 * Events: none documented — progress tracking falls back to manual "mark watched".
 */
export const vidup: ProviderDefinition = {
  id: "vidup",
  name: "VidUp",
  logo: "/providers/vidup.svg",
  baseUrl: "https://vidup.to",
  docsUrl: "https://vidup.to/",
  description: "Premium embedding service with theme colour, autoplay and next-episode controls.",
  mediaTypes: ["movie", "tv"],
  supportsSubtitles: true,
  supportsEpisodes: true,
  supportsEvents: false,
  supportsProgress: false,
  availability: "live",
  availabilityNote: "Embed endpoint vidup.cx/movie/550 returned HTTP 200 during build verification.",
  verifiedAt: "2026-12-27",
  defaultEnabled: true,
  defaultPosition: 7,
  brandColor: "#FB923C",
  eventOrigins: ["https://vidup.cx"],
  buildEmbedUrl(input) {
    const v = validateInput(input);
    if (!v) return null;
    const url = new URL(
      v.season === null
        ? `https://vidup.cx/movie/${v.tmdbId}`
        : `https://vidup.cx/tv/${v.tmdbId}/${v.season}/${v.episode}`,
    );
    const opts = input.options ?? {};
    if (opts.autoplay) url.searchParams.set("autoPlay", "true");
    setIf(url, "theme", normalizeHexColor(opts.accentColor));
    setIf(url, "startAt", startAtParam(input.startAt));
    if (v.season !== null) {
      url.searchParams.set("nextButton", "true");
      url.searchParams.set("autoNext", "true");
    }
    return url.toString();
  },
};
