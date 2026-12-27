import { randomUUID } from "node:crypto";
import { all, count, get, HERO_ROTATION_SECONDS, run, type LocalContext } from "./core";
import {
  mapAnnouncementRow,
  mapPlaybackErrorRow,
  mapProviderRow,
  mapReportRow,
  nowIso,
  sanitizeProviderConfig,
} from "./helpers";
import { DEFAULT_SITE_SETTINGS, MAX_FEATURED_ITEMS } from "@/lib/config/defaults";
import { DEFAULT_PLAYER_SETTINGS, getDefaultProviderConfigs, getProvider, mergeProviderConfigs } from "@/lib/providers/registry";
import type { PlayerSettings, ProviderBuildOptions } from "@/lib/providers/types";
import type { MediaType } from "@/types/media";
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

export function createSiteMethods(ctx: LocalContext): Pick<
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
  function readSetting(table: "provider_settings" | "site_settings", key: string): string | null {
    const row = get<{ value: string }>(ctx, `SELECT value FROM ${table} WHERE key = ?`, [key]);
    return row ? row.value : null;
  }

  function writeSetting(table: "provider_settings" | "site_settings", key: string, value: string): void {
    run(
      ctx,
      `INSERT INTO ${table} (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      [key, value, nowIso()],
    );
  }

  return {
    async getProviderRows() {
      // Ensure every registered provider has a row even after a registry update.
      const defaults = getDefaultProviderConfigs();
      const now = nowIso();
      for (const row of defaults) {
        run(ctx, `INSERT OR IGNORE INTO providers (id, name, base_url, logo, enabled, position, config, updated_at) VALUES (?, ?, ?, ?, ?, ?, '{}', ?)`, [
          row.id,
          row.name,
          row.baseUrl,
          row.logo,
          row.enabled ? 1 : 0,
          row.position,
          now,
        ]);
      }
      const rows = all(ctx, `SELECT * FROM providers ORDER BY position ASC`).map((r) => mapProviderRow(r as Record<string, unknown>));
      return mergeProviderConfigs(rows);
    },

    async updateProvider(id, patch) {
      const def = getProvider(id);
      if (!def) return { ok: false, error: "NOT_FOUND", message: "Unknown provider." };
      if (def.availability === "unverified" && patch.enabled === true) {
        return { ok: false, error: "INVALID_INPUT", message: "Unverified providers cannot be enabled." };
      }
      const existing = get<Record<string, unknown>>(ctx, `SELECT * FROM providers WHERE id = ?`, [id]);
      const current = existing ? mapProviderRow(existing) : null;
      const config: ProviderBuildOptions = {
        ...(current?.config ?? {}),
        ...sanitizeProviderConfig(patch.config ?? {}),
      };
      const enabled = patch.enabled ?? current?.enabled ?? def.defaultEnabled;
      const position = Number.isInteger(patch.position) ? Math.min(100, Math.max(0, Number(patch.position))) : (current?.position ?? def.defaultPosition);
      const now = nowIso();
      run(
        ctx,
        `INSERT INTO providers (id, name, base_url, logo, enabled, position, config, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET enabled = excluded.enabled, position = excluded.position, config = excluded.config, updated_at = excluded.updated_at`,
        [id, def.name, def.baseUrl, def.logo, enabled ? 1 : 0, position, JSON.stringify(config), now],
      );
      return { ok: true as const };
    },

    async getPlayerSettings() {
      const accent = readSetting("provider_settings", "accent_color") ?? DEFAULT_PLAYER_SETTINGS.accentColor;
      const subtitle = readSetting("provider_settings", "subtitle_language") ?? DEFAULT_PLAYER_SETTINGS.subtitleLanguage;
      const settings: PlayerSettings = {
        defaultProviderId: readSetting("provider_settings", "default_provider") ?? DEFAULT_PLAYER_SETTINGS.defaultProviderId,
        autoplay: readSetting("provider_settings", "autoplay") === "true",
        accentColor: /^#[0-9a-fA-F]{6}$/.test(accent) ? accent : DEFAULT_PLAYER_SETTINGS.accentColor,
        subtitleLanguage: /^[a-z]{2,3}$/.test(subtitle) ? subtitle : DEFAULT_PLAYER_SETTINGS.subtitleLanguage,
      };
      return settings;
    },

    async updatePlayerSettings(settings: PlayerSettings) {
      const def = getProvider(settings.defaultProviderId);
      if (!def) return { ok: false, error: "INVALID_INPUT", message: "Unknown default provider." };
      const accent = /^#[0-9a-fA-F]{6}$/.test(settings.accentColor) ? settings.accentColor.toLowerCase() : DEFAULT_PLAYER_SETTINGS.accentColor;
      const subtitle = /^[a-z]{2,3}$/.test(settings.subtitleLanguage) ? settings.subtitleLanguage.toLowerCase() : "en";
      writeSetting("provider_settings", "default_provider", settings.defaultProviderId);
      writeSetting("provider_settings", "autoplay", settings.autoplay ? "true" : "false");
      writeSetting("provider_settings", "accent_color", accent);
      writeSetting("provider_settings", "subtitle_language", subtitle);
      return { ok: true as const };
    },

    async getSiteSettings() {
      const rotation = Number(readSetting("site_settings", "hero_rotation_seconds") ?? DEFAULT_SITE_SETTINGS.heroRotationSeconds);
      return {
        siteName: readSetting("site_settings", "site_name") ?? DEFAULT_SITE_SETTINGS.siteName,
        tagline: readSetting("site_settings", "tagline") ?? DEFAULT_SITE_SETTINGS.tagline,
        description: readSetting("site_settings", "description") ?? DEFAULT_SITE_SETTINGS.description,
        heroRotationSeconds: Number.isFinite(rotation)
          ? Math.min(HERO_ROTATION_SECONDS.max, Math.max(HERO_ROTATION_SECONDS.min, Math.trunc(rotation)))
          : DEFAULT_SITE_SETTINGS.heroRotationSeconds,
      } as SiteSettings;
    },

    async updateSiteSettings(patch) {
      if (patch.siteName !== undefined) {
        const v = String(patch.siteName).trim();
        if (v.length < 1 || v.length > 60) return { ok: false, error: "INVALID_INPUT", message: "Site name must be 1–60 characters." };
        writeSetting("site_settings", "site_name", v);
      }
      if (patch.tagline !== undefined) writeSetting("site_settings", "tagline", String(patch.tagline).trim().slice(0, 120));
      if (patch.description !== undefined) writeSetting("site_settings", "description", String(patch.description).trim().slice(0, 300));
      if (patch.heroRotationSeconds !== undefined) {
        const n = Math.trunc(Number(patch.heroRotationSeconds));
        if (!Number.isFinite(n) || n < HERO_ROTATION_SECONDS.min || n > HERO_ROTATION_SECONDS.max) {
          return { ok: false, error: "INVALID_INPUT", message: `Hero rotation must be ${HERO_ROTATION_SECONDS.min}–${HERO_ROTATION_SECONDS.max} seconds.` };
        }
        writeSetting("site_settings", "hero_rotation_seconds", String(n));
      }
      return { ok: true as const };
    },

    async getAnnouncements(activeOnly) {
      const rows = activeOnly
        ? all(ctx, `SELECT * FROM announcements WHERE active = 1 ORDER BY updated_at DESC`)
        : all(ctx, `SELECT * FROM announcements ORDER BY updated_at DESC`);
      return rows.map((r) => mapAnnouncementRow(r as Record<string, unknown>)) as AnnouncementRecord[];
    },

    async createAnnouncement(input: AnnouncementInput) {
      const title = String(input.title ?? "").trim();
      const body = String(input.body ?? "").trim();
      if (title.length < 1 || title.length > 120 || body.length < 1 || body.length > 1000) {
        return { ok: false, error: "INVALID_INPUT", message: "Title (1–120) and body (1–1000) are required." };
      }
      const id = randomUUID();
      const now = nowIso();
      const variant = ["info", "success", "warning"].includes(input.variant) ? input.variant : "info";
      run(ctx, `INSERT INTO announcements (id, title, body, variant, active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`, [
        id,
        title,
        body,
        variant,
        input.active ? 1 : 0,
        now,
        now,
      ]);
      return { ok: true as const, id };
    },

    async updateAnnouncement(id, patch) {
      const existing = get<Record<string, unknown>>(ctx, `SELECT * FROM announcements WHERE id = ?`, [id]);
      if (!existing) return { ok: false, error: "NOT_FOUND", message: "Announcement not found." };
      const current = mapAnnouncementRow(existing);
      const title = patch.title !== undefined ? String(patch.title).trim() : current.title;
      const body = patch.body !== undefined ? String(patch.body).trim() : current.body;
      if (title.length < 1 || title.length > 120 || body.length < 1 || body.length > 1000) {
        return { ok: false, error: "INVALID_INPUT", message: "Title (1–120) and body (1–1000) are required." };
      }
      const variant = patch.variant && ["info", "success", "warning"].includes(patch.variant) ? patch.variant : current.variant;
      run(ctx, `UPDATE announcements SET title = ?, body = ?, variant = ?, active = ?, updated_at = ? WHERE id = ?`, [
        title,
        body,
        variant,
        (patch.active ?? current.active) ? 1 : 0,
        nowIso(),
        id,
      ]);
      return { ok: true as const };
    },

    async deleteAnnouncement(id) {
      run(ctx, `DELETE FROM announcements WHERE id = ?`, [id]);
      return { ok: true as const };
    },

    async getFeatured() {
      return all<{ media_type: string; tmdb_id: number; position: number; created_at: string }>(
        ctx,
        `SELECT media_type, tmdb_id, position, created_at FROM featured_content ORDER BY position ASC, created_at ASC`,
      ).map((r) => ({
        mediaType: r.media_type as MediaType,
        tmdbId: Number(r.tmdb_id),
        position: Number(r.position),
        createdAt: r.created_at,
      })) as FeaturedRecord[];
    },

    async addFeatured(mediaType: MediaType, tmdbId: number) {
      if ((mediaType !== "movie" && mediaType !== "tv") || !Number.isInteger(tmdbId) || tmdbId <= 0) {
        return { ok: false, error: "INVALID_INPUT", message: "Invalid title." };
      }
      const total = count(ctx, `SELECT COUNT(*) AS c FROM featured_content`);
      if (total >= MAX_FEATURED_ITEMS) {
        return { ok: false, error: "INVALID_INPUT", message: `You can feature at most ${MAX_FEATURED_ITEMS} titles.` };
      }
      const maxPos = Number(get<{ m: number }>(ctx, `SELECT COALESCE(MAX(position), -1) AS m FROM featured_content`)?.m ?? -1);
      run(ctx, `INSERT OR IGNORE INTO featured_content (media_type, tmdb_id, position, created_at) VALUES (?, ?, ?, ?)`, [
        mediaType,
        tmdbId,
        maxPos + 1,
        nowIso(),
      ]);
      return { ok: true as const };
    },

    async removeFeatured(mediaType, tmdbId) {
      run(ctx, `DELETE FROM featured_content WHERE media_type = ? AND tmdb_id = ?`, [mediaType, tmdbId]);
      return { ok: true as const };
    },

    async setFeaturedOrder(items) {
      run(ctx, `DELETE FROM featured_content`);
      const now = nowIso();
      for (let i = 0; i < Math.min(items.length, MAX_FEATURED_ITEMS); i++) {
        const item = items[i];
        if ((item.mediaType !== "movie" && item.mediaType !== "tv") || !Number.isInteger(item.tmdbId) || item.tmdbId <= 0) continue;
        run(ctx, `INSERT OR IGNORE INTO featured_content (media_type, tmdb_id, position, created_at) VALUES (?, ?, ?, ?)`, [
          item.mediaType,
          item.tmdbId,
          i,
          now,
        ]);
      }
      return { ok: true as const };
    },

    async createReport(input: ReportInput & { userId?: string | null }) {
      const message = String(input.message ?? "").trim();
      const category = String(input.category ?? "").trim();
      if (category.length < 1 || category.length > 60 || message.length < 5 || message.length > 2000) {
        return { ok: false, error: "INVALID_INPUT", message: "Choose a category and describe the issue (5–2000 characters)." };
      }
      const id = randomUUID();
      const now = nowIso();
      run(
        ctx,
        `INSERT INTO reports (id, user_id, provider_id, media_type, tmdb_id, title, category, message, status, admin_note, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open', '', ?, ?)`,
        [
          id,
          input.userId ?? null,
          input.providerId ? String(input.providerId).slice(0, 60) : null,
          input.mediaType ? String(input.mediaType).slice(0, 20) : null,
          input.tmdbId && Number.isInteger(input.tmdbId) ? input.tmdbId : null,
          input.title ? String(input.title).slice(0, 300) : null,
          category,
          message,
          now,
          now,
        ],
      );
      return { ok: true as const, id };
    },

    async getReports(status?: ReportStatus) {
      const rows = status
        ? all(ctx, `SELECT r.*, p.display_name AS user_name, p.username FROM reports r LEFT JOIN profiles p ON p.id = r.user_id WHERE r.status = ? ORDER BY r.created_at DESC`, [status])
        : all(ctx, `SELECT r.*, p.display_name AS user_name, p.username FROM reports r LEFT JOIN profiles p ON p.id = r.user_id ORDER BY r.created_at DESC`);
      return rows.map((r) => mapReportRow(r as Record<string, unknown>)) as ReportRecord[];
    },

    async updateReport(id, patch) {
      const existing = get<{ id: string }>(ctx, `SELECT id FROM reports WHERE id = ?`, [id]);
      if (!existing) return { ok: false, error: "NOT_FOUND", message: "Report not found." };
      if (patch.status && !["open", "reviewing", "resolved", "dismissed"].includes(patch.status)) {
        return { ok: false, error: "INVALID_INPUT", message: "Invalid status." };
      }
      run(ctx, `UPDATE reports SET status = COALESCE(?, status), admin_note = COALESCE(?, admin_note), updated_at = ? WHERE id = ?`, [
        patch.status ?? null,
        patch.adminNote !== undefined ? String(patch.adminNote).slice(0, 2000) : null,
        nowIso(),
        id,
      ]);
      return { ok: true as const };
    },

    async logPlaybackError(input: PlaybackErrorInput & { userId?: string | null }) {
      run(
        ctx,
        `INSERT INTO playback_errors (id, user_id, provider_id, media_type, tmdb_id, season_number, episode_number, message, resolved, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
        [
          randomUUID(),
          input.userId ?? null,
          String(input.providerId ?? "unknown").slice(0, 60),
          input.mediaType,
          input.tmdbId,
          input.seasonNumber ?? null,
          input.episodeNumber ?? null,
          String(input.message ?? "Playback failed").slice(0, 1000),
          nowIso(),
        ],
      );
    },

    async getPlaybackErrors(onlyUnresolved = false) {
      const rows = onlyUnresolved
        ? all(ctx, `SELECT * FROM playback_errors WHERE resolved = 0 ORDER BY created_at DESC LIMIT 200`)
        : all(ctx, `SELECT * FROM playback_errors ORDER BY created_at DESC LIMIT 200`);
      return rows.map((r) => mapPlaybackErrorRow(r as Record<string, unknown>));
    },

    async setPlaybackErrorResolved(id, resolved) {
      run(ctx, `UPDATE playback_errors SET resolved = ? WHERE id = ?`, [resolved ? 1 : 0, id]);
      return { ok: true as const };
    },

    async clearResolvedPlaybackErrors() {
      run(ctx, `DELETE FROM playback_errors WHERE resolved = 1`);
      return { ok: true as const };
    },
  };
}
