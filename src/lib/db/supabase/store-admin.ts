import { getSupabaseAdminClient } from "./clients";
import { asLocalRow, unwrap } from "./shared";
import { mapAdminUserRow, mapAuditRow } from "../local/helpers";
import { getProvider } from "@/lib/providers/registry";
import type { AdminStats, AdminUserRecord, AuditInput, AuditLogRecord, Role, Store } from "../types";

export function createSupabaseAdminMethods(): Pick<
  Store,
  "getAdminStats" | "listUsers" | "setUserBanned" | "setUserRole" | "logAudit" | "getAuditLogs"
> {
  return {
    async getAdminStats(): Promise<AdminStats> {
      const admin = getSupabaseAdminClient();
      const [users, authUsers, watchlists, watchedMovies, watchedEpisodes, reports, errors, announcements, providers, audit, signups] =
        await Promise.all([
          admin.from("profiles").select("id, role, banned, created_at"),
          admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
          admin.from("watchlists").select("id", { count: "exact", head: true }),
          admin.from("watched_movies").select("id", { count: "exact", head: true }),
          admin.from("watched_episodes").select("id", { count: "exact", head: true }),
          admin.from("reports").select("status").in("status", ["open", "reviewing"]),
          admin.from("playback_errors").select("id", { count: "exact", head: true }).eq("resolved", false),
          admin.from("announcements").select("id", { count: "exact", head: true }).eq("active", true),
          admin.from("providers").select("id, enabled"),
          admin.from("admin_audit_logs").select("*").order("created_at", { ascending: false }).limit(12),
          admin.from("profiles").select("created_at"),
        ]);
      const rows = (users.data ?? []) as { id: string; role: string; banned: boolean; created_at: string }[];
      const authData = authUsers.data as { users: { email_confirmed_at?: string | null }[]; total?: number };
      const totalUsers = authData.total ?? rows.length;
      const emailUnverified = (authData.users ?? []).filter((u) => !u.email_confirmed_at).length;
      const sevenDaysAgo = Date.now() - 7 * 86_400_000;
      const byDay = new Map<string, number>();
      for (const r of (signups.data ?? []) as { created_at: string }[]) {
        const day = String(r.created_at).slice(0, 10);
        byDay.set(day, (byDay.get(day) ?? 0) + 1);
      }
      const recentAudit = ((audit.data ?? []) as Record<string, unknown>[]).map((r) => mapAuditRow(asLocalRow(r)));
      return {
        totalUsers,
        newUsers7d: rows.filter((r) => new Date(r.created_at).getTime() >= sevenDaysAgo).length,
        admins: rows.filter((r) => r.role === "admin").length,
        bannedUsers: rows.filter((r) => r.banned).length,
        emailUnverified,
        watchlistItems: watchlists.count ?? 0,
        watchedMovies: watchedMovies.count ?? 0,
        watchedEpisodes: watchedEpisodes.count ?? 0,
        openReports: (reports.data ?? []).length,
        unresolvedErrors: errors.count ?? 0,
        activeAnnouncements: announcements.count ?? 0,
        enabledProviders: ((providers.data ?? []) as { id: string; enabled: boolean }[]).filter(
          (p) => p.enabled && getProvider(p.id)?.availability !== "unverified",
        ).length,
        recentAudit,
        signupsByDay: [...byDay.entries()]
          .sort(([a], [b]) => a.localeCompare(b))
          .slice(-7)
          .map(([date, count]) => ({ date, count })),
      };
    },

    async listUsers(params) {
      const admin = getSupabaseAdminClient();
      const page = Math.max(1, Math.trunc(Number(params.page ?? 1)) || 1);
      const pageSize = Math.min(50, Math.max(5, Math.trunc(Number(params.pageSize ?? 20)) || 20));
      const q = String(params.query ?? "").trim().slice(0, 100);
      let query = admin
        .from("profiles")
        .select("*, watchlists(count), watched_movies(count), watched_episodes(count)", { count: "exact" })
        .order("created_at", { ascending: false })
        .range((page - 1) * pageSize, page * pageSize - 1);
      if (q) {
        const safe = q.replace(/[%_,]/g, "");
        query = query.or(`username.ilike.%${safe}%,display_name.ilike.%${safe}%`);
      }
      const { data, count } = await query;
      const users = ((data ?? []) as Record<string, unknown>[]).map((r) => {
        const watchlists = r.watchlists as { count: number }[] | null;
        const watchedMovies = r.watched_movies as { count: number }[] | null;
        const watchedEpisodes = r.watched_episodes as { count: number }[] | null;
        return mapAdminUserRow({
          ...r,
          email: "",
          email_verified_at: null,
          watchlist_count: watchlists?.[0]?.count ?? 0,
          watched_count: (watchedMovies?.[0]?.count ?? 0) + (watchedEpisodes?.[0]?.count ?? 0),
        });
      }) as AdminUserRecord[];
      // Fill emails from Auth admin for the current page only.
      await Promise.all(
        users.map(async (u) => {
          try {
            const { data: auth } = await admin.auth.admin.getUserById(u.id);
            u.email = auth.user?.email ?? "";
            u.emailVerified = Boolean(auth.user?.email_confirmed_at);
          } catch {
            u.email = "(unavailable)";
          }
        }),
      );
      return { users, total: count ?? 0, page, pageSize };
    },

    async setUserBanned(userId, banned) {
      const admin = getSupabaseAdminClient();
      const { error } = await admin.from("profiles").update({ banned, updated_at: new Date().toISOString() }).eq("id", userId);
      if (error) return { ok: false, error: "UNKNOWN", message: error.message };
      if (banned) await admin.auth.admin.signOut(userId);
      return { ok: true as const };
    },

    async setUserRole(userId, role: Role) {
      if (role !== "user" && role !== "admin") return { ok: false, error: "INVALID_INPUT", message: "Invalid role." };
      const admin = getSupabaseAdminClient();
      const { error } = await admin.from("profiles").update({ role, updated_at: new Date().toISOString() }).eq("id", userId);
      return error ? { ok: false, error: "UNKNOWN", message: error.message } : { ok: true as const };
    },

    async logAudit(entry: AuditInput) {
      const admin = getSupabaseAdminClient();
      await admin.from("admin_audit_logs").insert({
        actor_id: entry.actorId,
        actor_email: String(entry.actorEmail ?? "system").slice(0, 254),
        action: String(entry.action ?? "unknown").slice(0, 120),
        target_type: String(entry.targetType ?? "unknown").slice(0, 60),
        target_id: String(entry.targetId ?? "").slice(0, 120),
        metadata: entry.metadata ?? {},
      });
    },

    async getAuditLogs(limit = 100) {
      const admin = getSupabaseAdminClient();
      const rows = unwrap(
        await admin.from("admin_audit_logs").select("*").order("created_at", { ascending: false }).limit(Math.min(500, Math.max(1, limit))),
      );
      return (rows ?? []).map((r) => mapAuditRow(asLocalRow(r as Record<string, unknown>))) as AuditLogRecord[];
    },
  };
}
