/**
 * Static site configuration. User-editable settings (site name, tagline, etc.)
 * live in the database (`site_settings`) and are layered on top at runtime.
 */
export const SITE = {
  name: "Lumière",
  shortName: "Lumière",
  tagline: "Stories in the dark.",
  description:
    "Lumière is a cinematic discovery club for films and television — browse trending titles, build a watchlist, track every episode and press play.",
  url: (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, ""),
  locale: "en_US",
  twitter: "@lumiere",
  accent: "#E7B45C",
} as const;

export const NAV_LINKS = [
  { href: "/", label: "Home" },
  { href: "/movies", label: "Movies" },
  { href: "/tv", label: "TV Shows" },
  { href: "/genres", label: "Genres" },
] as const;

export const TMDB_ATTRIBUTION =
  "This product uses the TMDB API but is not endorsed or certified by TMDB.";

export const IMAGE_HOST = "https://image.tmdb.org";

export const PLAYER_EVENT_ORIGINS = [
  "https://player.videasy.ws",
  "https://vidcore.org",
  "https://vidlink.pro",
  "https://vidsrc.sh",
  "https://vidbolt.xyz",
  "https://vidup.cx",
  "https://vidnest.fun",
  "https://player.vidzee.wtf",
  "https://player.vidfast.vc",
];
