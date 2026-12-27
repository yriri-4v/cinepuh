import type { ProviderDefinition } from "../types";
import { validateInput } from "../helpers";

/**
 * VidZee — docs: https://vidzee.wtf/ (verified 2026-12-27).
 * Movies: https://player.vidzee.wtf/embed/movie/{tmdb_id}
 * TV:     https://player.vidzee.wtf/embed/tv/{tmdb_id}/{season}/{episode}
 * V2:     https://player.vidzee.wtf/v2/embed/... (alternative player)
 * Params: none documented on the landing page → we add none.
 * Events: none documented.
 */
export const vidzee: ProviderDefinition = {
  id: "vidzee",
  name: "VidZee",
  logo: "/providers/vidzee.svg",
  baseUrl: "https://vidzee.wtf",
  docsUrl: "https://vidzee.wtf/",
  description: "Lightweight, fast embed player with 1080p/4K sources and minimal ads.",
  mediaTypes: ["movie", "tv"],
  supportsSubtitles: true,
  supportsEpisodes: true,
  supportsEvents: false,
  supportsProgress: false,
  availability: "live",
  availabilityNote:
    "Embed endpoint returned HTTP 200 with frame-ancestors * during build verification; docs checked 2026-12-27.",
  verifiedAt: "2026-12-27",
  defaultEnabled: true,
  defaultPosition: 8,
  brandColor: "#F472B6",
  eventOrigins: ["https://player.vidzee.wtf"],
  buildEmbedUrl(input) {
    const v = validateInput(input);
    if (!v) return null;
    const url =
      v.season === null
        ? `https://player.vidzee.wtf/embed/movie/${v.tmdbId}`
        : `https://player.vidzee.wtf/embed/tv/${v.tmdbId}/${v.season}/${v.episode}`;
    return new URL(url).toString();
  },
};
