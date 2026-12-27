import { SITE } from "./site";
import type { SiteSettings } from "@/lib/db/types";

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  siteName: SITE.name,
  tagline: SITE.tagline,
  description: SITE.description,
  heroRotationSeconds: 8,
};

export const HERO_ROTATION_SECONDS = { min: 4, max: 20 } as const;
export const MAX_FEATURED_ITEMS = 8;
