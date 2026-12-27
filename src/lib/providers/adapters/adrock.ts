import type { ProviderDefinition } from "../types";

/**
 * AdRock — UNVERIFIED.
 *
 * Candidate service #3 from the project brief. As of 2026-12-27 no official
 * website, documentation, or embed URL format could be located for "AdRock".
 * Per the project rules ("Never invent embed URL formats"), this adapter is
 * registered with availability "unverified", ships disabled, and deliberately
 * returns null from buildEmbedUrl. If AdRock publishes authorized embedding
 * documentation, implement buildEmbedUrl here, update availability metadata
 * and enable it from the admin dashboard.
 */
export const adrock: ProviderDefinition = {
  id: "adrock",
  name: "AdRock",
  logo: "/providers/adrock.svg",
  baseUrl: "",
  docsUrl: null,
  description: "Candidate provider — no verifiable public documentation or embed endpoint was found.",
  mediaTypes: ["movie", "tv"],
  supportsSubtitles: false,
  supportsEpisodes: false,
  supportsEvents: false,
  supportsProgress: false,
  availability: "unverified",
  availabilityNote:
    "No official website, documentation or embed URL format could be verified as of 2026-12-27. Not integrated and disabled by default.",
  verifiedAt: null,
  defaultEnabled: false,
  defaultPosition: 10,
  brandColor: "#94A3B8",
  eventOrigins: [],
  buildEmbedUrl() {
    return null;
  },
};
