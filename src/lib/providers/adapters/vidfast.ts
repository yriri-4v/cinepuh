import type { ProviderDefinition } from "../types";
import { normalizeHexColor, normalizeSubtitleLanguage, setIf, startAtParam, validateInput } from "../helpers";

/**
 * VidFast — docs: https://docs.vidfast.vc/ (verified 2026-12-27).
 * Movies: https://player.vidfast.vc/movie/{tmdbId}
 * TV:     https://player.vidfast.vc/tv/{tmdbId}/{season}/{episode}
 * Params: autoPlay, startAt, sub, theme, nextButton, autoNext, playerId
 * Events: postMessage { type: "PLAYER_EVENT", data: { event, currentTime, duration, tmdbId, mediaType, season, episode } }
 *         events include ready, play, pause, seeked, timeupdate, ended, error.
 */
export const vidfast: ProviderDefinition = {
  id: "vidfast",
  name: "VidFast",
  logo: "/providers/vidfast.svg",
  baseUrl: "https://vidfast.vc",
  docsUrl: "https://docs.vidfast.vc/",
  description: "Modern embeddable player with themes, servers, subtitles, resume-at and rich player events.",
  mediaTypes: ["movie", "tv"],
  supportsSubtitles: true,
  supportsEpisodes: true,
  supportsEvents: true,
  supportsProgress: true,
  availability: "live",
  availabilityNote: "Embed endpoint returned HTTP 200 during build verification; documentation checked 2026-12-27.",
  verifiedAt: "2026-12-27",
  defaultEnabled: true,
  defaultPosition: 2,
  brandColor: "#FBBF24",
  eventOrigins: ["https://player.vidfast.vc"],
  buildEmbedUrl(input) {
    const v = validateInput(input);
    if (!v) return null;
    const url = new URL(
      v.season === null
        ? `https://player.vidfast.vc/movie/${v.tmdbId}`
        : `https://player.vidfast.vc/tv/${v.tmdbId}/${v.season}/${v.episode}`,
    );
    const opts = input.options ?? {};
    url.searchParams.set("playerId", "lumiere");
    if (opts.autoplay) url.searchParams.set("autoPlay", "true");
    setIf(url, "startAt", startAtParam(input.startAt));
    setIf(url, "sub", normalizeSubtitleLanguage(opts.subtitleLanguage));
    setIf(url, "theme", normalizeHexColor(opts.accentColor));
    if (v.season !== null) {
      url.searchParams.set("nextButton", "true");
      url.searchParams.set("autoNext", "false");
    }
    return url.toString();
  },
};
