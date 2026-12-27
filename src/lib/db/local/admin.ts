import { randomUUID } from "node:crypto";
import { all, count, get, run, type LocalContext } from "./core";
import { mapAdminUserRow, mapAuditRow, nowIso } from "./helpers";
import { getProvider } from "@/lib/providers/registry";
import type { AdminStats, AdminUserRecord, AuditInput, AuditLogRecord, ListUsersParams, Result, Role, Store } from "../types";

export function createAdminMethods(ctx: LocalContext): Pick<
  Store,
  "getAdminStats" | "listUsers" | "setUserBanned" | "setUserRole" | "logAudit" | "getAuditLogs"
> {
  return {
    async getAdminStats(): Promise<AdminStats> {
      const totalUsers = count(ctx, `SELECT COUNT(*) AS c FROM users`);
      const admins = count(ctx, `SELECT COUNT(*) AS c FROM profiles WHERE role = 'admin'`);
      const bannedUsers = count(ctx, `SELECT COUNT(*) AS c FROM profiles WHERE banned = 1`);
      const emailUnverified = count(ctx, `SELECT COUNT(*) AS c FROM users WHERE email_verified_at IS NULL`);
      const newUsers7d = count(
        ctx,
        `SELECT COUNT(*) AS c FROM users WHERE created_at >= ?`,
        [new Date(Date.now() - 7 * 86_400_000).toISOString()],
      );
      const watchlistItems = count(ctx, `SELECT COUNT(*) AS c FROM watchlists`);
      const watchedMovies = count(ctx, `SELECT COUNT(*) AS c FROM watched_movies`);
      const watchedEpisodes = count(ctx, `SELECT COUNT(*) AS c FROM watched_episodes`);
      const openReports = count(ctx, `SELECT COUNT(*) AS c FROM reports WHERE status IN ('open','reviewing')`);
      const unresolvedErrors = count(ctx, `SELECT COUNT(*) AS c FROM playback_errors WHERE resolved = 0`);
      const activeAnnouncements = count(ctx, `SELECT COUNT(*) AS c FROM announcements WHERE active = 1`);
      const providers = all<{ id: string; enabled: number }>(ctx, `SELECT id, enabled FROM providers`);
      const enabledProviders = providers.filter((p) => p.enabled === 1 && getProvider(p.id)?.availability !== "unverified").length;
      const recentAudit = all(ctx, `SELECT * FROM admin_audit_logs ORDER BY created_at DESC LIMIT 12`).map((r) =>
        mapAuditRow(r as Record<string, unknown>),
      ) as AuditLogRecord[];
      const since = new Date(Date.now() - 6 * 86_400_000).toISOString().slice(0, 10);
      const signupsByDay = all<{ date: string; count: number }>(
        ctx,
        `SELECT substr(created_at, 1, 10) AS date, COUNT(*) AS count FROM users WHERE substr(created_at, 1, 10) >= ? GROUP BY date ORDER BY date`,
        [since],
      );
      return {
        totalUsers,
        newUsers7d,
        admins,
        bannedUsers,
        emailUnverified,
        watchlistItems,
        watchedMovies,
        watchedEpisodes,
        openReports,
        unresolvedErrors,
        activeAnnouncements,
        enabledProviders,
        recentAudit,
        signupsByDay,
      };
    },

    async listUsers(params: ListUsersParams) {
      const page = Math.max(1, Math.trunc(Number(params.page ?? 1)) || 1);
      const pageSize = Math.min(50, Math.max(5, Math.trunc(Number(params.pageSize ?? 20)) || 20));
      const q = String(params.query ?? "").trim().slice(0, 100);
      const where = q
        ? `WHERE u.email LIKE ? OR p.username LIKE ? OR p.display_name LIKE ?`
        : "";
      const like = `%${q.replace(/[%_]/g, "\\$&")}%`;
      const args = q ? [like, like, like] : [];
      const total = count(
        ctx,
        `SELECT COUNT(*) AS c FROM users u JOIN profiles p ON p.id = u.id ${where}`,
        args,
      );
      const rows = all(
        ctx,
        `SELECT u.id, u.email, u.email_verified_at, u.created_at AS u_created_at,
                p.username, p.display_name, p.avatar_url, p.bio, p.role, p.banned, p.created_at AS p_created_at,
                (SELECT COUNT(*) FROM watchlists w WHERE w.user_id = u.id) AS watchlist_count,
                (SELECT COUNT(*) FROM watched_movies wm WHERE wm.user_id = u.id) +
                (SELECT COUNT(*) FROM watched_episodes we WHERE we.user_id = u.id) AS watched_count
         FROM users u JOIN profiles p ON p.id = u.id ${where}
         ORDER BY u.created_at DESC LIMIT ? OFFSET ?`,
        [...args, pageSize, (page - 1) * pageSize],
      );
      const users = rows.map((r) => {
        const rec = r as Record<string, unknown>;
        return mapAdminUserRow({
          ...rec,
          created_at: rec.u_created_at,
          email_verified_at: rec.email_verified_at,
        });
      }) as AdminUserRecord[];
      return { users, total, page, pageSize };
    },

    async setUserBanned(userId, banned) {
      const existing = get<{ id: string }>(ctx, `SELECT id FROM profiles WHERE id = ?`, [userId]);
      if (!existing) return { ok: false, error: "NOT_FOUND", message: "User not found." };
      run(ctx, `UPDATE profiles SET banned = ?, updated_at = ? WHERE id = ?`, [banned ? 1 : 0, nowIso(), userId]);
      if (banned) run(ctx, `DELETE FROM sessions WHERE user_id = ?`, [userId]);
      return { ok: true as const };
    },

    async setUserRole(userId, role: Role) {
      if (role !== "user" && role !== "admin") return { ok: false, error: "INVALID_INPUT", message: "Invalid role." };
      const existing = get<{ id: string }>(ctx, `SELECT id FROM profiles WHERE id = ?`, [userId]);
      if (!existing) return { ok: false, error: "NOT_FOUND", message: "User not found." };
      run(ctx, `UPDATE profiles SET role = ?, updated_at = ? WHERE id = ?`, [role, nowIso(), userId]);
      return { ok: true as const };
    },

    async logAudit(entry: AuditInput) {
      run(ctx, `INSERT INTO admin_audit_logs (id, actor_id, actor_email, action, target_type, target_id, metadata, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, [
        randomUUID(),
        entry.actorId ?? null,
        String(entry.actorEmail ?? "system").slice(0, 254),
        String(entry.action ?? "unknown").slice(0, 120),
        String(entry.targetType ?? "unknown").slice(0, 60),
        String(entry.targetId ?? "").slice(0, 120),
        JSON.stringify(entry.metadata ?? {}),
        nowIso(),
      ]);
    },

    async getAuditLogs(limit = 100) {
      const rows = all(ctx, `SELECT * FROM admin_audit_logs ORDER BY created_at DESC LIMIT ?`, [Math.min(500, Math.max(1, limit))]);
      return rows.map((r) => mapAuditRow(r as Record<string, unknown>)) as AuditLogRecord[];
    },
  };
}
