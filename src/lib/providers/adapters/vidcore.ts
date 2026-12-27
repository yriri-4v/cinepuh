import type { ProviderDefinition } from "../types";
import { normalizeHexColor, normalizeSubtitleLanguage, setIf, startAtParam, validateInput } from "../helpers";

/**
 * VidCore — docs: https://vidcore.org/ (Documentation section, verified 2026-12-27).
 * Movies: https://vidcore.org/embed/movie/{tmdb_id}
 * TV:     https://vidcore.org/embed/tv/{tmdb_id}/{season}/{episode}
 * Params: autoplay=true, startAt=<seconds>, color=<hex without #>, lang=<code>
 * Events: postMessage "vidcore:play" | "vidcore:pause" | "vidcore:ended" (no time updates documented)
 */
export const vidcore: ProviderDefinition = {
  id: "vidcore",
  name: "VidCore",
  logo: "/providers/vidcore.svg",
  baseUrl: "https://vidcore.org",
  docsUrl: "https://vidcore.org/",
  description: "Ad-free adaptive player with 4K sources, audio-track selection and subtitle aggregation.",
  mediaTypes: ["movie", "tv"],
  supportsSubtitles: true,
  supportsEpisodes: true,
  supportsEvents: true,
  supportsProgress: false,
  availability: "live",
  availabilityNote: "Embed endpoint returned HTTP 200 during build verification; docs checked 2026-12-27.",
  verifiedAt: "2026-12-27",
  defaultEnabled: true,
  defaultPosition: 4,
  brandColor: "#2DD4BF",
  eventOrigins: ["https://vidcore.org"],
  buildEmbedUrl(input) {
    const v = validateInput(input);
    if (!v) return null;
    const url = new URL(
      v.season === null
        ? `https://vidcore.org/embed/movie/${v.tmdbId}`
        : `https://vidcore.org/embed/tv/${v.tmdbId}/${v.season}/${v.episode}`,
    );
    const opts = input.options ?? {};
    if (opts.autoplay) url.searchParams.set("autoplay", "true");
    setIf(url, "startAt", startAtParam(input.startAt));
    setIf(url, "color", normalizeHexColor(opts.accentColor));
    setIf(url, "lang", normalizeSubtitleLanguage(opts.subtitleLanguage));
    return url.toString();
  },
};
