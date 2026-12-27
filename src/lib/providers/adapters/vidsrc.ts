import type { ProviderDefinition } from "../types";
import { normalizeSubtitleLanguage, setIf, startAtParam, validateInput } from "../helpers";

/**
 * VidSrc — docs: https://vidsrc.sh/vidsrc/docs (verified 2026-12-27).
 * Movies: https://vidsrc.sh/embed/movie/{tmdb or imdb id}
 * TV:     https://vidsrc.sh/embed/tv/{id}/{season}/{episode}
 * Params: autoplay=1, autonext=1, startAt=<seconds>, ds_lang=<code>
 * Events: postMessage { type: "PLAYER_EVENT", data: { player_info, player_status, player_progress, player_duration } }
 * Also exposes /info/movie/{id}.json for availability checks (not used for playback).
 */
export const vidsrc: ProviderDefinition = {
  id: "vidsrc",
  name: "VidSrc",
  logo: "/providers/vidsrc.svg",
  baseUrl: "https://vidsrc.sh",
  docsUrl: "https://vidsrc.sh/vidsrc/docs",
  description: "Long-running embed API with 1080p sources, multi-language subtitles and documented playback events.",
  mediaTypes: ["movie", "tv"],
  supportsSubtitles: true,
  supportsEpisodes: true,
  supportsEvents: true,
  supportsProgress: true,
  availability: "live",
  availabilityNote: "Embed endpoint returned HTTP 200 and the documented /info endpoint resolved TMDB ID 550 during verification.",
  verifiedAt: "2026-12-27",
  defaultEnabled: true,
  defaultPosition: 5,
  brandColor: "#38BDF8",
  eventOrigins: ["https://vidsrc.sh"],
  buildEmbedUrl(input) {
    const v = validateInput(input);
    if (!v) return null;
    const url = new URL(
      v.season === null
        ? `https://vidsrc.sh/embed/movie/${v.tmdbId}`
        : `https://vidsrc.sh/embed/tv/${v.tmdbId}/${v.season}/${v.episode}`,
    );
    const opts = input.options ?? {};
    if (opts.autoplay) url.searchParams.set("autoplay", "1");
    if (v.season !== null) url.searchParams.set("autonext", "1");
    setIf(url, "startAt", startAtParam(input.startAt));
    setIf(url, "ds_lang", normalizeSubtitleLanguage(opts.subtitleLanguage));
    return url.toString();
  },
};
