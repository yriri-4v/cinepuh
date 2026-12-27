import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { SCHEMA_SQL } from "./schema";
import { createCookieSessionIO, type SessionIO } from "./session-io";
import { randomUUID } from "node:crypto";
import {
  adminEmails,
  hashPasswordSync,
  hashToken,
  nowIso,
  rowToAuthUser,
  rowToProfile,
  type SessionUserRow,
} from "./helpers";
import { DEFAULT_SITE_SETTINGS, HERO_ROTATION_SECONDS } from "@/lib/config/defaults";
import { DEFAULT_PLAYER_SETTINGS, getDefaultProviderConfigs } from "@/lib/providers/registry";
import type { AuthUser, ProfileRecord, Role } from "../types";

export type SqlParam = string | number | bigint | null | Uint8Array;

export interface LocalStoreOptions {
  dbPath?: string;
  sessionIO?: SessionIO;
  /** Force dev verification/reset links to be returned (used by automated tests). */
  exposeDevLinks?: boolean;
  seedAdmin?: boolean;
}

export interface LocalContext {
  db: DatabaseSync;
  session: SessionIO;
  exposeDevLinks: boolean;
  seedAdmin: boolean;
}

export interface UserWithProfile {
  user: AuthUser;
  profile: ProfileRecord;
}

const DEFAULT_DB_RELATIVE = "./data/lumiere.db";

function resolveDbPath(explicit?: string): string {
  const raw = explicit || process.env.LOCAL_DB_PATH || DEFAULT_DB_RELATIVE;
  return path.isAbsolute(raw) ? raw : path.resolve(process.cwd(), raw);
}

/** Open (and cache on globalThis) the SQLite database for the current process. */
function openDatabase(dbPath: string): DatabaseSync {
  const cache = globalThis as unknown as { __lumiereLocalDbs?: Map<string, DatabaseSync> };
  if (!cache.__lumiereLocalDbs) cache.__lumiereLocalDbs = new Map();
  const existing = cache.__lumiereLocalDbs.get(dbPath);
  if (existing) {
    try {
      existing.prepare("SELECT 1").get();
      return existing;
    } catch {
      cache.__lumiereLocalDbs.delete(dbPath);
    }
  }
  if (dbPath !== ":memory:") mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec(SCHEMA_SQL);
  cache.__lumiereLocalDbs.set(dbPath, db);
  return db;
}

export function createLocalContext(options: LocalStoreOptions = {}): LocalContext {
  const dbPath = options.dbPath ?? resolveDbPath();
  const db = openDatabase(dbPath);
  const ctx: LocalContext = {
    db,
    session: options.sessionIO ?? createCookieSessionIO(),
    exposeDevLinks: options.exposeDevLinks === true,
    seedAdmin: options.seedAdmin !== false && dbPath !== ":memory:",
  };
  seedDefaults(ctx, options.seedAdmin !== false);
  return ctx;
}

/* ─────────────────────────── Query helpers ─────────────────────────── */

export function allRows<T = Record<string, unknown>>(ctx: LocalContext, sql: string, params: SqlParam[] = []): T[] {
  return ctx.db.prepare(sql).all(...params) as unknown as T[];
}

export function getRow<T = Record<string, unknown>>(ctx: LocalContext, sql: string, params: SqlParam[] = []): T | undefined {
  return ctx.db.prepare(sql).get(...params) as unknown as T | undefined;
}

export function run(ctx: LocalContext, sql: string, params: SqlParam[] = []): { changes: number } {
  const result = ctx.db.prepare(sql).run(...params);
  return { changes: Number(result.changes ?? 0) };
}

export function countRows(ctx: LocalContext, sql: string, params: SqlParam[] = []): number {
  const row = getRow<{ c: number }>(ctx, sql, params);
  return Number(row?.c ?? 0);
}

/* ───────────────────────── Seeding & bootstrapping ──────────────────── */

export function seedDefaults(ctx: LocalContext, seedAdmin: boolean): void {
  const now = nowIso();

  // Providers
  const providerStmt = ctx.db.prepare(
    `INSERT OR IGNORE INTO providers (id, name, base_url, logo, enabled, position, config, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, '{}', ?)`,
  );
  for (const row of getDefaultProviderConfigs()) {
    providerStmt.run(row.id, row.name, row.baseUrl, row.logo, row.enabled ? 1 : 0, row.position, now);
  }

  // Player settings
  const settingStmt = ctx.db.prepare(
    `INSERT OR IGNORE INTO provider_settings (key, value, updated_at) VALUES (?, ?, ?)`,
  );
  settingStmt.run("default_provider", DEFAULT_PLAYER_SETTINGS.defaultProviderId, now);
  settingStmt.run("autoplay", DEFAULT_PLAYER_SETTINGS.autoplay ? "true" : "false", now);
  settingStmt.run("accent_color", DEFAULT_PLAYER_SETTINGS.accentColor, now);
  settingStmt.run("subtitle_language", DEFAULT_PLAYER_SETTINGS.subtitleLanguage, now);

  // Site settings
  const siteStmt = ctx.db.prepare(`INSERT OR IGNORE INTO site_settings (key, value, updated_at) VALUES (?, ?, ?)`);
  siteStmt.run("site_name", DEFAULT_SITE_SETTINGS.siteName, now);
  siteStmt.run("tagline", DEFAULT_SITE_SETTINGS.tagline, now);
  siteStmt.run("description", DEFAULT_SITE_SETTINGS.description, now);
  siteStmt.run("hero_rotation_seconds", String(DEFAULT_SITE_SETTINGS.heroRotationSeconds), now);

  if (seedAdmin && process.env.SEED_DEMO_ADMIN === "true") seedDemoAdmin(ctx);
}

function seedDemoAdmin(ctx: LocalContext): void {
  const email = (process.env.LOCAL_ADMIN_EMAIL || "").trim().toLowerCase();
  const password = process.env.LOCAL_ADMIN_PASSWORD || "";
  if (!email || password.length < 8) return;
  const existing = getRow<{ id: string }>(ctx, `SELECT id FROM users WHERE email = ?`, [email]);
  if (existing) return;
  const username = (process.env.LOCAL_ADMIN_USERNAME || "admin").trim().toLowerCase();
  const displayName = process.env.LOCAL_ADMIN_NAME || "Lumière Admin";
  const now = nowIso();
  const userId = randomUUID();
  try {
    run(ctx, `INSERT INTO users (id, email, password_hash, email_verified_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)`, [
      userId,
      email,
      hashPasswordSync(password),
      now,
      now,
      now,
    ]);
    run(
      ctx,
      `INSERT INTO profiles (id, username, display_name, avatar_url, bio, role, banned, created_at, updated_at) VALUES (?, ?, ?, NULL, '', 'admin', 0, ?, ?)`,
      [userId, username, displayName, now, now],
    );
  } catch {
    /* admin already exists with the same username — ignore */
  }
}

/* ───────────────────────────── Session helpers ─────────────────────── */

const SESSION_SELECT = `
  SELECT u.id, u.email, u.email_verified_at, u.created_at,
         COALESCE(p.role, 'user') AS role, COALESCE(p.banned, 0) AS banned
  FROM sessions s
  JOIN users u ON u.id = s.user_id
  LEFT JOIN profiles p ON p.id = u.id
  WHERE s.token_hash = ? AND s.expires_at > ?
`;

/** Resolve the signed-in user from the raw session token (if valid). */
export function resolveSessionToken(ctx: LocalContext, rawToken: string | undefined): AuthUser | null {
  if (!rawToken) return null;
  const tokenHash = hashToken(rawToken);
  const row = getRow<SessionUserRow>(ctx, SESSION_SELECT, [tokenHash, nowIso()]);
  if (!row) return null;
  return rowToAuthUser(row);
}

/** Promote users whose email is listed in ADMIN_EMAILS to the admin role. */
export function ensureAdminRole(ctx: LocalContext, userId: string, email: string): Role {
  const row = getRow<{ role: string }>(ctx, `SELECT role FROM profiles WHERE id = ?`, [userId]);
  const isAdmin = adminEmails().includes(email.toLowerCase());
  if (isAdmin && row?.role !== "admin") {
    run(ctx, `UPDATE profiles SET role = 'admin', updated_at = ? WHERE id = ?`, [nowIso(), userId]);
    return "admin";
  }
  return row?.role === "admin" ? "admin" : "user";
}

export function getUserWithProfile(ctx: LocalContext, userId: string): UserWithProfile | null {
  const row = getRow<Record<string, unknown>>(
    ctx,
    `SELECT u.id AS u_id, u.email, u.email_verified_at, u.created_at AS u_created_at,
            p.username, p.display_name, p.avatar_url, p.bio, p.role, p.banned, p.created_at AS p_created_at
     FROM users u JOIN profiles p ON p.id = u.id WHERE u.id = ?`,
    [userId],
  );
  if (!row) return null;
  const user: AuthUser = {
    id: String(row.u_id),
    email: String(row.email),
    emailVerified: Boolean(row.email_verified_at),
    role: row.role === "admin" ? "admin" : "user",
    banned: Boolean(row.banned),
    createdAt: String(row.u_created_at),
  };
  const profile = rowToProfile(
    {
      id: user.id,
      username: String(row.username),
      display_name: String(row.display_name),
      avatar_url: (row.avatar_url as string | null) ?? null,
      bio: String(row.bio ?? ""),
      role: String(row.role),
      banned: Number(row.banned ?? 0),
      created_at: String(row.p_created_at),
    },
    user.emailVerified,
  );
  return { user, profile };
}

export { allRows as all, getRow as get, run as execute, countRows as count, HERO_ROTATION_SECONDS };
