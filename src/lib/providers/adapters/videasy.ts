import type { ProviderDefinition } from "../types";
import { normalizeSubtitleLanguage, setIf, startAtParam, validateInput } from "../helpers";

/**
 * VidEasy — docs: https://videasy.ws/docs.html (verified 2026-12-27).
 * Movies:  https://player.videasy.ws/embed/movie/{tmdb_id}
 * TV:      https://player.videasy.ws/embed/tv/{tmdb_id}/{season}/{episode}
 * Params:  autoplay=1, autonext=1 (TV), startAt=<seconds>, ds_lang=<iso 639-1>
 * Events:  postMessage { type: "PLAYER_EVENT", data: { player_info, player_status, player_progress, player_duration } }
 */
export const videasy: ProviderDefinition = {
  id: "videasy",
  name: "VidEasy",
  logo: "/providers/videasy.svg",
  baseUrl: "https://videasy.ws",
  docsUrl: "https://videasy.ws/docs.html",
  description: "Fast multi-source player with autoplay-next, resume positions and 30+ subtitle languages.",
  mediaTypes: ["movie", "tv"],
  supportsSubtitles: true,
  supportsEpisodes: true,
  supportsEvents: true,
  supportsProgress: true,
  availability: "live",
  availabilityNote: "Embed endpoint returned HTTP 200 during build verification; docs checked 2026-12-27.",
  verifiedAt: "2026-12-27",
  defaultEnabled: true,
  defaultPosition: 3,
  brandColor: "#8B5CF6",
  eventOrigins: ["https://player.videasy.ws"],
  buildEmbedUrl(input) {
    const v = validateInput(input);
    if (!v) return null;
    const url = new URL(
      v.season === null
        ? `https://player.videasy.ws/embed/movie/${v.tmdbId}`
        : `https://player.videasy.ws/embed/tv/${v.tmdbId}/${v.season}/${v.episode}`,
    );
    const opts = input.options ?? {};
    if (opts.autoplay) url.searchParams.set("autoplay", "1");
    if (v.season !== null) url.searchParams.set("autonext", "1");
    setIf(url, "startAt", startAtParam(input.startAt));
    setIf(url, "ds_lang", normalizeSubtitleLanguage(opts.subtitleLanguage));
    return url.toString();
  },
};
