import { getSupabaseAdminClient, getSupabaseServerClient } from "./clients";
import { asLocalRow, unwrap } from "./shared";
import { mapAnnouncementRow, mapPlaybackErrorRow, mapProviderRow, mapReportRow, sanitizeProviderConfig } from "../local/helpers";
import { DEFAULT_SITE_SETTINGS, HERO_ROTATION_SECONDS, MAX_FEATURED_ITEMS } from "@/lib/config/defaults";
import { DEFAULT_PLAYER_SETTINGS, getDefaultProviderConfigs, getProvider, mergeProviderConfigs } from "@/lib/providers/registry";
import type { PlayerSettings, ProviderBuildOptions } from "@/lib/providers/types";
import type { MediaType } from "@/types/media";
import type { Failure } from "../types";
import type {
  AnnouncementInput,
  AnnouncementRecord,
  FeaturedRecord,
  PlaybackErrorInput,
  ReportInput,
  ReportRecord,
  ReportStatus,
  Result,
  SiteSettings,
  Store,
} from "../types";

const fail = (message: string, error: "INVALID_INPUT" | "NOT_FOUND" | "UNKNOWN" = "UNKNOWN"): Failure => ({ ok: false, error, message });

export function createSupabaseSiteMethods(): Pick<
  Store,
  | "getProviderRows"
  | "updateProvider"
  | "getPlayerSettings"
  | "updatePlayerSettings"
  | "getSiteSettings"
  | "updateSiteSettings"
  | "getAnnouncements"
  | "createAnnouncement"
  | "updateAnnouncement"
  | "deleteAnnouncement"
  | "getFeatured"
  | "addFeatured"
  | "removeFeatured"
  | "setFeaturedOrder"
  | "createReport"
  | "getReports"
  | "updateReport"
  | "logPlaybackError"
  | "getPlaybackErrors"
  | "setPlaybackErrorResolved"
  | "clearResolvedPlaybackErrors"
> {
  const readSettings = async (table: "provider_settings" | "site_settings") => {
    const supa = await getSupabaseServerClient();
    const rows = unwrap(await supa.from(table).select("key, value"));
    return new Map((rows ?? []).map((r) => [String(r.key), String(r.value)]));
  };

  const writeSetting = async (table: "provider_settings" | "site_settings", key: string, value: string) => {
    const admin = getSupabaseAdminClient();
    await admin.from(table).upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: "key" });
  };

  return {
    async getProviderRows() {
      const supa = await getSupabaseServerClient();
      const defaults = getDefaultProviderConfigs();
      const rows = unwrap(await supa.from("providers").select("*").order("position"));
      const map = new Map((rows ?? []).map((r) => [String(r.id), mapProviderRow(asLocalRow(r as Record<string, unknown>))]));
      const merged = defaults.map((d) =>
        map.get(d.id) ?? {
          id: d.id,
          name: d.name,
          baseUrl: d.baseUrl,
          logo: d.logo,
          enabled: d.enabled,
          position: d.position,
          config: {},
          updatedAt: new Date(0).toISOString(),
        },
      );
      return mergeProviderConfigs(merged);
    },

    async updateProvider(id, patch) {
      const def = getProvider(id);
      if (!def) return fail("Unknown provider.", "NOT_FOUND");
      if (def.availability === "unverified" && patch.enabled === true) {
        return fail("Unverified providers cannot be enabled.", "INVALID_INPUT");
      }
      const rows = await this.getProviderRows();
      const current = rows.find((r) => r.id === id);
      const config: ProviderBuildOptions = {
        ...(current?.config ?? {}),
        ...sanitizeProviderConfig(patch.config ?? {}),
      };
      const admin = getSupabaseAdminClient();
      const { error } = await admin.from("providers").upsert(
        {
          id,
          name: def.name,
          base_url: def.baseUrl,
          logo: def.logo,
          enabled: patch.enabled ?? current?.enabled ?? def.defaultEnabled,
          position: Number.isInteger(patch.position) ? Math.max(0, Math.min(100, Number(patch.position))) : (current?.position ?? def.defaultPosition),
          config,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" },
      );
      return error ? fail(error.message) : { ok: true as const };
    },

    async getPlayerSettings() {
      const map = await readSettings("provider_settings");
      const accent = map.get("accent_color") ?? DEFAULT_PLAYER_SETTINGS.accentColor;
      const subtitle = map.get("subtitle_language") ?? DEFAULT_PLAYER_SETTINGS.subtitleLanguage;
      return {
        defaultProviderId: map.get("default_provider") ?? DEFAULT_PLAYER_SETTINGS.defaultProviderId,
        autoplay: map.get("autoplay") === "true",
        accentColor: /^#[0-9a-fA-F]{6}$/.test(accent) ? accent : DEFAULT_PLAYER_SETTINGS.accentColor,
        subtitleLanguage: /^[a-z]{2,3}$/.test(subtitle) ? subtitle : "en",
      } as PlayerSettings;
    },

    async updatePlayerSettings(settings: PlayerSettings) {
      if (!getProvider(settings.defaultProviderId)) return fail("Unknown default provider.", "INVALID_INPUT");
      await writeSetting("provider_settings", "default_provider", settings.defaultProviderId);
      await writeSetting("provider_settings", "autoplay", settings.autoplay ? "true" : "false");
      await writeSetting("provider_settings", "accent_color", /^#[0-9a-fA-F]{6}$/.test(settings.accentColor) ? settings.accentColor : "#e7b45c");
      await writeSetting("provider_settings", "subtitle_language", /^[a-z]{2,3}$/.test(settings.subtitleLanguage) ? settings.subtitleLanguage : "en");
      return { ok: true as const };
    },

    async getSiteSettings() {
      const map = await readSettings("site_settings");
      const rotation = Number(map.get("hero_rotation_seconds") ?? DEFAULT_SITE_SETTINGS.heroRotationSeconds);
      return {
        siteName: map.get("site_name") ?? DEFAULT_SITE_SETTINGS.siteName,
        tagline: map.get("tagline") ?? DEFAULT_SITE_SETTINGS.tagline,
        description: map.get("description") ?? DEFAULT_SITE_SETTINGS.description,
        heroRotationSeconds: Number.isFinite(rotation)
          ? Math.min(HERO_ROTATION_SECONDS.max, Math.max(HERO_ROTATION_SECONDS.min, Math.trunc(rotation)))
          : DEFAULT_SITE_SETTINGS.heroRotationSeconds,
      } as SiteSettings;
    },

    async updateSiteSettings(patch) {
      if (patch.siteName !== undefined) {
        const v = String(patch.siteName).trim();
        if (v.length < 1 || v.length > 60) return fail("Site name must be 1–60 characters.", "INVALID_INPUT");
        await writeSetting("site_settings", "site_name", v);
      }
      if (patch.tagline !== undefined) await writeSetting("site_settings", "tagline", String(patch.tagline).trim().slice(0, 120));
      if (patch.description !== undefined) await writeSetting("site_settings", "description", String(patch.description).trim().slice(0, 300));
      if (patch.heroRotationSeconds !== undefined) {
        const n = Math.trunc(Number(patch.heroRotationSeconds));
        if (!Number.isFinite(n) || n < HERO_ROTATION_SECONDS.min || n > HERO_ROTATION_SECONDS.max) {
          return fail(`Hero rotation must be ${HERO_ROTATION_SECONDS.min}–${HERO_ROTATION_SECONDS.max} seconds.`, "INVALID_INPUT");
        }
        await writeSetting("site_settings", "hero_rotation_seconds", String(n));
      }
      return { ok: true as const };
    },

    async getAnnouncements(activeOnly) {
      const supa = await getSupabaseServerClient();
      let query = supa.from("announcements").select("*").order("updated_at", { ascending: false });
      if (activeOnly) query = query.eq("active", true);
      const rows = unwrap(await query);
      return (rows ?? []).map((r) => mapAnnouncementRow(r as Record<string, unknown>)) as AnnouncementRecord[];
    },

    async createAnnouncement(input: AnnouncementInput) {
      const title = String(input.title ?? "").trim();
      const body = String(input.body ?? "").trim();
      if (title.length < 1 || title.length > 120 || body.length < 1 || body.length > 1000) {
        return fail("Title (1–120) and body (1–1000) are required.", "INVALID_INPUT");
      }
      const admin = getSupabaseAdminClient();
      const { data, error } = await admin
        .from("announcements")
        .insert({
          title,
          body,
          variant: ["info", "success", "warning"].includes(input.variant) ? input.variant : "info",
          active: input.active,
        })
        .select("id")
        .single();
      return error ? fail(error.message) : { ok: true as const, id: String(data.id) };
    },

    async updateAnnouncement(id, patch) {
      const admin = getSupabaseAdminClient();
      const { error } = await admin.from("announcements").update({
        ...(patch.title !== undefined ? { title: String(patch.title).trim().slice(0, 120) } : {}),
        ...(patch.body !== undefined ? { body: String(patch.body).trim().slice(0, 1000) } : {}),
        ...(patch.variant !== undefined ? { variant: patch.variant } : {}),
        ...(patch.active !== undefined ? { active: patch.active } : {}),
        updated_at: new Date().toISOString(),
      }).eq("id", id);
      return error ? fail(error.message) : { ok: true as const };
    },

    async deleteAnnouncement(id) {
      const admin = getSupabaseAdminClient();
      const { error } = await admin.from("announcements").delete().eq("id", id);
      return error ? fail(error.message) : { ok: true as const };
    },

    async getFeatured() {
      const supa = await getSupabaseServerClient();
      const rows = unwrap(await supa.from("featured_content").select("media_type, tmdb_id, position, created_at").order("position"));
      return (rows ?? []).map((r) => ({
        mediaType: r.media_type as MediaType,
        tmdbId: Number(r.tmdb_id),
        position: Number(r.position),
        createdAt: String(r.created_at),
      })) as FeaturedRecord[];
    },

    async addFeatured(mediaType: MediaType, tmdbId: number) {
      if ((mediaType !== "movie" && mediaType !== "tv") || !Number.isInteger(tmdbId) || tmdbId <= 0) {
        return fail("Invalid title.", "INVALID_INPUT");
      }
      const current = await this.getFeatured();
      if (current.length >= MAX_FEATURED_ITEMS) return fail(`You can feature at most ${MAX_FEATURED_ITEMS} titles.`, "INVALID_INPUT");
      const admin = getSupabaseAdminClient();
      const { error } = await admin.from("featured_content").insert({
        media_type: mediaType,
        tmdb_id: tmdbId,
        position: current.length,
      });
      return error ? fail(error.message) : { ok: true as const };
    },

    async removeFeatured(mediaType, tmdbId) {
      const admin = getSupabaseAdminClient();
      const { error } = await admin.from("featured_content").delete().eq("media_type", mediaType).eq("tmdb_id", tmdbId);
      return error ? fail(error.message) : { ok: true as const };
    },

    async setFeaturedOrder(items) {
      const admin = getSupabaseAdminClient();
      await admin.from("featured_content").delete().neq("tmdb_id", -1);
      const rows = items.slice(0, MAX_FEATURED_ITEMS).map((item, i) => ({
        media_type: item.mediaType,
        tmdb_id: item.tmdbId,
        position: i,
      }));
      if (rows.length > 0) {
        const { error } = await admin.from("featured_content").upsert(rows, { onConflict: "media_type,tmdb_id" });
        if (error) return fail(error.message);
      }
      return { ok: true as const };
    },

    async createReport(input: ReportInput & { userId?: string | null }) {
      const message = String(input.message ?? "").trim();
      const category = String(input.category ?? "").trim();
      if (category.length < 1 || category.length > 60 || message.length < 5 || message.length > 2000) {
        return fail("Choose a category and describe the issue (5–2000 characters).", "INVALID_INPUT");
      }
      const supa = await getSupabaseServerClient();
      const { data, error } = await supa
        .from("reports")
        .insert({
          user_id: input.userId ?? null,
          provider_id: input.providerId ?? null,
          media_type: input.mediaType ?? null,
          tmdb_id: input.tmdbId ?? null,
          title: input.title ?? null,
          category,
          message,
        })
        .select("id")
        .single();
      return error ? fail(error.message) : { ok: true as const, id: String(data.id) };
    },

    async getReports(status?: ReportStatus) {
      const admin = getSupabaseAdminClient();
      let query = admin.from("reports").select("*, profiles!reports_user_id_fkey(display_name, username)").order("created_at", { ascending: false });
      if (status) query = query.eq("status", status);
      const rows = unwrap(await query);
      return (rows ?? []).map((r) => {
        const rel = r.profiles as { display_name?: string; username?: string } | null;
        return mapReportRow({ ...r, user_name: rel?.display_name ?? rel?.username ?? null });
      }) as ReportRecord[];
    },

    async updateReport(id, patch) {
      const admin = getSupabaseAdminClient();
      const { error } = await admin.from("reports").update({
        ...(patch.status ? { status: patch.status } : {}),
        ...(patch.adminNote !== undefined ? { admin_note: String(patch.adminNote).slice(0, 2000) } : {}),
        updated_at: new Date().toISOString(),
      }).eq("id", id);
      return error ? fail(error.message) : { ok: true as const };
    },

    async logPlaybackError(input: PlaybackErrorInput & { userId?: string | null }) {
      const supa = await getSupabaseServerClient();
      await supa.from("playback_errors").insert({
        user_id: input.userId ?? null,
        provider_id: String(input.providerId ?? "unknown").slice(0, 60),
        media_type: input.mediaType,
        tmdb_id: input.tmdbId,
        season_number: input.seasonNumber ?? null,
        episode_number: input.episodeNumber ?? null,
        message: String(input.message ?? "Playback failed").slice(0, 1000),
      });
    },

    async getPlaybackErrors(onlyUnresolved = false) {
      const admin = getSupabaseAdminClient();
      let query = admin.from("playback_errors").select("*").order("created_at", { ascending: false }).limit(200);
      if (onlyUnresolved) query = query.eq("resolved", false);
      const rows = unwrap(await query);
      return (rows ?? []).map((r) => mapPlaybackErrorRow(r as Record<string, unknown>));
    },

    async setPlaybackErrorResolved(id, resolved) {
      const admin = getSupabaseAdminClient();
      const { error } = await admin.from("playback_errors").update({ resolved }).eq("id", id);
      return error ? fail(error.message) : { ok: true as const };
    },

    async clearResolvedPlaybackErrors() {
      const admin = getSupabaseAdminClient();
      const { error } = await admin.from("playback_errors").delete().eq("resolved", true);
      return error ? fail(error.message) : { ok: true as const };
    },
  };
}
