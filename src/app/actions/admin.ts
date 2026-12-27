"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getStore } from "@/lib/db";
import { actionError, requireAdmin } from "@/lib/session";
import { getProvider } from "@/lib/providers/registry";
import type { PlayerSettings, ProviderBuildOptions } from "@/lib/providers/types";
import type { AnnouncementInput, ReportStatus, Role } from "@/lib/db/types";
import type { MediaType } from "@/types/media";

type AdminResult = { ok: true; message?: string; id?: string } | { ok: false; error: string };

async function audit(action: string, targetType: string, targetId: string, metadata?: Record<string, unknown>) {
  const actor = await requireAdmin();
  await getStore().logAudit({
    actorId: actor.id,
    actorEmail: actor.email,
    action,
    targetType,
    targetId,
    metadata,
  });
  revalidatePath("/admin", "layout");
}

const announcementSchema = z.object({
  title: z.string().trim().min(1).max(120),
  body: z.string().trim().min(1).max(1000),
  variant: z.enum(["info", "success", "warning"]),
  active: z.boolean(),
});

export async function adminUpdateProviderAction(
  id: string,
  patch: { enabled?: boolean; position?: number; config?: ProviderBuildOptions },
): Promise<AdminResult> {
  try {
    await requireAdmin();
    if (!getProvider(id)) return { ok: false, error: "Unknown provider." };
    const res = await getStore().updateProvider(id, patch);
    if (!res.ok) return { ok: false, error: res.message };
    await audit("provider.update", "provider", id, patch as Record<string, unknown>);
    revalidatePath("/admin/providers");
    revalidatePath("/watch/movie/[id]", "page");
    return { ok: true, message: "Provider updated." };
  } catch (err) {
    return actionError(err);
  }
}

export async function adminUpdatePlayerSettingsAction(settings: PlayerSettings): Promise<AdminResult> {
  try {
    await requireAdmin();
    const res = await getStore().updatePlayerSettings(settings);
    if (!res.ok) return { ok: false, error: res.message };
    await audit("player_settings.update", "settings", "player", settings as unknown as Record<string, unknown>);
    revalidatePath("/admin/providers");
    return { ok: true, message: "Player settings saved." };
  } catch (err) {
    return actionError(err);
  }
}

export async function adminUpdateSiteSettingsAction(patch: {
  siteName?: string;
  tagline?: string;
  description?: string;
  heroRotationSeconds?: number;
}): Promise<AdminResult> {
  try {
    await requireAdmin();
    const res = await getStore().updateSiteSettings(patch);
    if (!res.ok) return { ok: false, error: res.message };
    await audit("site_settings.update", "settings", "site", patch as Record<string, unknown>);
    revalidatePath("/admin/settings");
    return { ok: true, message: "Site settings saved." };
  } catch (err) {
    return actionError(err);
  }
}

export async function adminCreateAnnouncementAction(input: AnnouncementInput): Promise<AdminResult> {
  try {
    await requireAdmin();
    const parsed = announcementSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Title (1–120) and body (1–1000) are required." };
    const res = await getStore().createAnnouncement(parsed.data);
    if (!res.ok) return { ok: false, error: res.message };
    await audit("announcement.create", "announcement", res.id, { title: parsed.data.title });
    revalidatePath("/admin/announcements");
    return { ok: true, id: res.id, message: "Announcement created." };
  } catch (err) {
    return actionError(err);
  }
}

export async function adminUpdateAnnouncementAction(
  id: string,
  patch: Partial<AnnouncementInput>,
): Promise<AdminResult> {
  try {
    await requireAdmin();
    const res = await getStore().updateAnnouncement(id, patch);
    if (!res.ok) return { ok: false, error: res.message };
    await audit("announcement.update", "announcement", id, patch as Record<string, unknown>);
    revalidatePath("/admin/announcements");
    return { ok: true, message: "Announcement updated." };
  } catch (err) {
    return actionError(err);
  }
}

export async function adminDeleteAnnouncementAction(id: string): Promise<AdminResult> {
  try {
    await requireAdmin();
    const res = await getStore().deleteAnnouncement(id);
    if (!res.ok) return { ok: false, error: res.message };
    await audit("announcement.delete", "announcement", id);
    revalidatePath("/admin/announcements");
    return { ok: true, message: "Announcement deleted." };
  } catch (err) {
    return actionError(err);
  }
}

export async function adminAddFeaturedAction(mediaType: MediaType, tmdbId: number, title?: string): Promise<AdminResult> {
  try {
    await requireAdmin();
    const res = await getStore().addFeatured(mediaType, tmdbId);
    if (!res.ok) return { ok: false, error: res.message };
    await audit("featured.add", "featured", `${mediaType}:${tmdbId}`, { title });
    revalidatePath("/admin/featured");
    revalidatePath("/");
    revalidatePath("/", "layout");
    return { ok: true, message: "Added to the featured hero rotation." };
  } catch (err) {
    return actionError(err);
  }
}

export async function adminRemoveFeaturedAction(mediaType: MediaType, tmdbId: number): Promise<AdminResult> {
  try {
    await requireAdmin();
    const res = await getStore().removeFeatured(mediaType, tmdbId);
    if (!res.ok) return { ok: false, error: res.message };
    await audit("featured.remove", "featured", `${mediaType}:${tmdbId}`);
    revalidatePath("/admin/featured");
    revalidatePath("/");
    revalidatePath("/", "layout");
    return { ok: true, message: "Removed from featured." };
  } catch (err) {
    return actionError(err);
  }
}

export async function adminSetFeaturedOrderAction(items: { mediaType: MediaType; tmdbId: number }[]): Promise<AdminResult> {
  try {
    await requireAdmin();
    const res = await getStore().setFeaturedOrder(items);
    if (!res.ok) return { ok: false, error: res.message };
    await audit("featured.reorder", "featured", "order", { count: items.length });
    revalidatePath("/admin/featured");
    revalidatePath("/");
    return { ok: true, message: "Hero order saved." };
  } catch (err) {
    return actionError(err);
  }
}

export async function adminUpdateReportAction(
  id: string,
  patch: { status?: ReportStatus; adminNote?: string },
): Promise<AdminResult> {
  try {
    await requireAdmin();
    const res = await getStore().updateReport(id, patch);
    if (!res.ok) return { ok: false, error: res.message };
    await audit("report.update", "report", id, patch as Record<string, unknown>);
    revalidatePath("/admin/reports");
    return { ok: true, message: "Report updated." };
  } catch (err) {
    return actionError(err);
  }
}

export async function adminSetPlaybackErrorResolvedAction(id: string, resolved: boolean): Promise<AdminResult> {
  try {
    await requireAdmin();
    const res = await getStore().setPlaybackErrorResolved(id, resolved);
    if (!res.ok) return { ok: false, error: res.message };
    await audit("playback_error.resolve", "playback_error", id, { resolved });
    revalidatePath("/admin/errors");
    return { ok: true, message: resolved ? "Marked resolved." : "Reopened." };
  } catch (err) {
    return actionError(err);
  }
}

export async function adminClearResolvedErrorsAction(): Promise<AdminResult> {
  try {
    await requireAdmin();
    const res = await getStore().clearResolvedPlaybackErrors();
    if (!res.ok) return { ok: false, error: res.message };
    await audit("playback_error.clear", "playback_error", "resolved");
    revalidatePath("/admin/errors");
    return { ok: true, message: "Resolved errors cleared." };
  } catch (err) {
    return actionError(err);
  }
}

export async function adminSetUserBannedAction(userId: string, banned: boolean): Promise<AdminResult> {
  try {
    const actor = await requireAdmin();
    if (actor.id === userId && banned) return { ok: false, error: "You cannot ban yourself." };
    const res = await getStore().setUserBanned(userId, banned);
    if (!res.ok) return { ok: false, error: res.message };
    await audit(banned ? "user.ban" : "user.unban", "user", userId);
    revalidatePath("/admin/users");
    return { ok: true, message: banned ? "User banned and sessions revoked." : "User unbanned." };
  } catch (err) {
    return actionError(err);
  }
}

export async function adminSetUserRoleAction(userId: string, role: Role): Promise<AdminResult> {
  try {
    const actor = await requireAdmin();
    if (actor.id === userId && role !== "admin") return { ok: false, error: "You cannot remove your own admin role." };
    const res = await getStore().setUserRole(userId, role);
    if (!res.ok) return { ok: false, error: res.message };
    await audit("user.role", "user", userId, { role });
    revalidatePath("/admin/users");
    return { ok: true, message: `Role set to ${role}.` };
  } catch (err) {
    return actionError(err);
  }
}
