import type { ProviderDefinition } from "../types";
import { normalizeHexColor, setIf, startAtParam, validateInput } from "../helpers";

/**
 * VidLink — docs: https://vidlink.pro/ (verified 2026-12-27).
 * Movies: https://vidlink.pro/movie/{tmdbId}
 * TV:     https://vidlink.pro/tv/{tmdbId}/{season}/{episode}
 * Params: primaryColor, secondaryColor, iconColor, icons, title, poster, autoplay, nextbutton, startAt
 * Events: postMessage { type: "PLAYER_EVENT", data: { event, currentTime, duration, ... } }
 */
export const vidlink: ProviderDefinition = {
  id: "vidlink",
  name: "VidLink",
  logo: "/providers/vidlink.svg",
  baseUrl: "https://vidlink.pro",
  docsUrl: "https://vidlink.pro/",
  description: "One of the largest multi-source libraries with colour theming, next-episode button and live progress events.",
  mediaTypes: ["movie", "tv"],
  supportsSubtitles: true,
  supportsEpisodes: true,
  supportsEvents: true,
  supportsProgress: true,
  availability: "live",
  availabilityNote: "Embed endpoint returned HTTP 200 during build verification; docs checked 2026-12-27.",
  verifiedAt: "2026-12-27",
  defaultEnabled: true,
  defaultPosition: 1,
  brandColor: "#FB7185",
  eventOrigins: ["https://vidlink.pro"],
  buildEmbedUrl(input) {
    const v = validateInput(input);
    if (!v) return null;
    const url = new URL(
      v.season === null
        ? `https://vidlink.pro/movie/${v.tmdbId}`
        : `https://vidlink.pro/tv/${v.tmdbId}/${v.season}/${v.episode}`,
    );
    const opts = input.options ?? {};
    const primary = normalizeHexColor(opts.accentColor) ?? "e7b45c";
    url.searchParams.set("primaryColor", primary);
    url.searchParams.set("secondaryColor", "2a2a33");
    url.searchParams.set("iconColor", "f5f2ea");
    url.searchParams.set("icons", "default");
    url.searchParams.set("title", "true");
    url.searchParams.set("poster", "true");
    url.searchParams.set("autoplay", opts.autoplay ? "true" : "false");
    if (v.season !== null) url.searchParams.set("nextbutton", "true");
    setIf(url, "startAt", startAtParam(input.startAt));
    return url.toString();
  },
};
