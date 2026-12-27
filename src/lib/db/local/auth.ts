import { randomUUID } from "node:crypto";
import {
  SESSION_TTL_MS,
} from "./session-io";
import {
  addMs,
  burnPasswordCheck,
  hashPasswordSync,
  hashToken,
  isExpired,
  newRawToken,
  nowIso,
  rowToAuthUser,
  sendPasswordResetEmail,
  sendVerificationEmail,
  verifyPasswordSync,
  type SessionUserRow,
  type UserRow,
} from "./helpers";
import { ensureAdminRole, get, run, type LocalContext } from "./core";
import { devLinksAllowed } from "@/lib/email";
import { SITE } from "@/lib/config/site";
import type { AuthErrorCode, AuthUser, Failure, Result, SignInInput, SignUpInput, Store } from "../types";

const VERIFY_TTL_MS = 24 * 60 * 60 * 1000;
const RECOVERY_TTL_MS = 60 * 60 * 1000;

export function isStrongPassword(password: string): boolean {
  return (
    typeof password === "string" &&
    password.length >= 8 &&
    password.length <= 200 &&
    /[A-Za-z]/.test(password) &&
    /\d/.test(password)
  );
}

export function normalizeEmail(email: string): string | null {
  const clean = String(email ?? "").trim().toLowerCase();
  if (clean.length < 5 || clean.length > 254) return null;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clean) ? clean : null;
}

export function normalizeUsername(username: string): string | null {
  const clean = String(username ?? "").trim().toLowerCase();
  return /^[a-z0-9_]{3,24}$/.test(clean) ? clean : null;
}

function fail(error: AuthErrorCode, message: string, extra?: { devUrl?: string; devVerificationUrl?: string }): Failure {
  return { ok: false, error, message, ...extra };
}

function linksAllowed(ctx: LocalContext): boolean {
  return ctx.exposeDevLinks || devLinksAllowed();
}

function devLinksActive(ctx: LocalContext): boolean {
  if (ctx.exposeDevLinks) return true;
  return devLinksAllowed();
}

export function createAuthMethods(ctx: LocalContext): Pick<
  Store,
  | "signUp"
  | "signIn"
  | "signOut"
  | "getSessionUser"
  | "requestPasswordReset"
  | "resetPassword"
  | "resendVerification"
  | "verifyEmail"
  | "changePassword"
> {
  async function startSession(userId: string, email: string): Promise<AuthUser | null> {
    const raw = newRawToken();
    const now = Date.now();
    const expiresAt = new Date(now + SESSION_TTL_MS);
    run(ctx, `DELETE FROM sessions WHERE expires_at <= ?`, [nowIso()]);
    run(ctx, `INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)`, [
      randomUUID(),
      userId,
      hashToken(raw),
      expiresAt.toISOString(),
      nowIso(),
    ]);
    try {
      await ctx.session.set(raw, expiresAt);
    } catch (err) {
      console.error("[auth] unable to set session cookie:", err instanceof Error ? err.message : err);
    }
    const role = ensureAdminRole(ctx, userId, email);
    return readUserById(userId, role);
  }

  function readUserById(userId: string, role?: string): AuthUser | null {
    const row = get<SessionUserRow>(
      ctx,
      `SELECT u.id, u.email, u.email_verified_at, u.created_at, COALESCE(p.role,'user') AS role, COALESCE(p.banned,0) AS banned
       FROM users u LEFT JOIN profiles p ON p.id = u.id WHERE u.id = ?`,
      [userId],
    );
    if (!row) return null;
    const user = rowToAuthUser(row);
    return role ? { ...user, role: role === "admin" ? "admin" : user.role } : user;
  }

  function createToken(userId: string, type: "verify" | "recovery", ttlMs: number): string {
    const raw = newRawToken();
    const now = nowIso();
    // Invalidate previous unused tokens of the same type.
    run(ctx, `UPDATE auth_tokens SET used_at = ? WHERE user_id = ? AND type = ? AND used_at IS NULL`, [now, userId, type]);
    run(ctx, `INSERT INTO auth_tokens (id, user_id, type, token_hash, expires_at, used_at, created_at) VALUES (?, ?, ?, ?, ?, NULL, ?)`, [
      randomUUID(),
      userId,
      type,
      hashToken(raw),
      addMs(ttlMs),
      now,
    ]);
    return raw;
  }

  function consumeToken(raw: string, type: "verify" | "recovery"): { ok: true; userId: string } | Failure {
    const tokenHash = hashToken(String(raw ?? "").trim());
    const row = get<{ id: string; user_id: string; expires_at: string; used_at: string | null }>(
      ctx,
      `SELECT id, user_id, expires_at, used_at FROM auth_tokens WHERE token_hash = ? AND type = ?`,
      [tokenHash, type],
    );
    if (!row || row.used_at) return fail("INVALID_TOKEN", "This link is invalid or has already been used.");
    if (isExpired(row.expires_at)) return fail("TOKEN_EXPIRED", "This link has expired. Please request a new one.");
    run(ctx, `UPDATE auth_tokens SET used_at = ? WHERE id = ?`, [nowIso(), row.id]);
    return { ok: true, userId: row.user_id };
  }

  return {
    async signUp(input: SignUpInput) {
      const email = normalizeEmail(input.email);
      if (!email) return fail("INVALID_INPUT", "Enter a valid email address.");
      const username = normalizeUsername(input.username);
      if (!username) {
        return fail("INVALID_INPUT", "Usernames must be 3–24 characters using lowercase letters, numbers or underscores.");
      }
      const displayName = String(input.displayName ?? "").trim();
      if (displayName.length < 1 || displayName.length > 50) {
        return fail("INVALID_INPUT", "Display name must be between 1 and 50 characters.");
      }
      if (!isStrongPassword(input.password)) {
        return fail("WEAK_PASSWORD", "Password must be at least 8 characters and include a letter and a number.");
      }

      const emailTaken = get<{ id: string }>(ctx, `SELECT id FROM users WHERE email = ?`, [email]);
      if (emailTaken) return fail("EMAIL_TAKEN", "An account with this email already exists.");
      const usernameTaken = get<{ id: string }>(ctx, `SELECT id FROM profiles WHERE username = ? COLLATE NOCASE`, [username]);
      if (usernameTaken) return fail("USERNAME_TAKEN", "That username is taken. Try another one.");

      const now = nowIso();
      const userId = randomUUID();
      try {
        run(ctx, `INSERT INTO users (id, email, password_hash, email_verified_at, created_at, updated_at) VALUES (?, ?, ?, NULL, ?, ?)`, [
          userId,
          email,
          hashPasswordSync(input.password),
          now,
          now,
        ]);
        run(
          ctx,
          `INSERT INTO profiles (id, username, display_name, avatar_url, bio, role, banned, created_at, updated_at) VALUES (?, ?, ?, NULL, '', ?, 0, ?, ?)`,
          [userId, username, displayName, ensureAdminRole(ctx, userId, email), now, now],
        );
      } catch {
        return fail("EMAIL_TAKEN", "An account with this email or username already exists.");
      }

      const raw = createToken(userId, "verify", VERIFY_TTL_MS);
      await sendVerificationEmail(email, raw);
      const expose = linksAllowed(ctx);
      return {
        ok: true as const,
        userId,
        needsVerification: true,
        ...(expose ? { devVerificationUrl: `${SITE.url}/verify-email?token=${encodeURIComponent(raw)}` } : {}),
      };
    },

    async signIn(input: SignInInput) {
      const email = normalizeEmail(input.email);
      if (!email || !input.password) return fail("INVALID_CREDENTIALS", "Incorrect email or password.");
      const row = get<UserRow>(ctx, `SELECT * FROM users WHERE email = ?`, [email]);
      if (!row) {
        burnPasswordCheck(input.password);
        return fail("INVALID_CREDENTIALS", "Incorrect email or password.");
      }
      if (!verifyPasswordSync(input.password, row.password_hash)) {
        return fail("INVALID_CREDENTIALS", "Incorrect email or password.");
      }
      const profile = get<{ banned: number }>(ctx, `SELECT banned FROM profiles WHERE id = ?`, [row.id]);
      if (profile?.banned) return fail("ACCOUNT_BANNED", "This account has been suspended. Contact support for help.");
      if (!row.email_verified_at) {
        return fail("EMAIL_NOT_VERIFIED", "Please verify your email address before signing in.");
      }
      const user = await startSession(row.id, row.email);
      if (!user) return fail("UNKNOWN", "Unable to start your session. Please try again.");
      return { ok: true as const, user };
    },

    async signOut() {
      const raw = await ctx.session.get().catch(() => undefined);
      if (raw) run(ctx, `DELETE FROM sessions WHERE token_hash = ?`, [hashToken(raw)]);
      await ctx.session.clear().catch(() => undefined);
    },

    async getSessionUser() {
      const raw = await ctx.session.get().catch(() => undefined);
      if (!raw) return null;
      const row = get<SessionUserRow>(
        ctx,
        `SELECT u.id, u.email, u.email_verified_at, u.created_at, COALESCE(p.role,'user') AS role, COALESCE(p.banned,0) AS banned
         FROM sessions s JOIN users u ON u.id = s.user_id LEFT JOIN profiles p ON p.id = u.id
         WHERE s.token_hash = ? AND s.expires_at > ?`,
        [hashToken(raw), nowIso()],
      );
      return row ? rowToAuthUser(row) : null;
    },

    async requestPasswordReset(rawEmail: string) {
      const email = normalizeEmail(rawEmail);
      if (!email) return fail("INVALID_INPUT", "Enter a valid email address.");
      const user = get<UserRow>(ctx, `SELECT * FROM users WHERE email = ?`, [email]);
      let devResetUrl: string | undefined;
      if (user) {
        const raw = createToken(user.id, "recovery", RECOVERY_TTL_MS);
        await sendPasswordResetEmail(email, raw);
        if (linksAllowed(ctx)) devResetUrl = `${SITE.url}/reset-password?token=${encodeURIComponent(raw)}`;
      }
      return { ok: true as const, ...(devResetUrl ? { devResetUrl } : {}) };
    },

    async resetPassword(rawToken: string, newPassword: string) {
      if (!isStrongPassword(newPassword)) {
        return fail("WEAK_PASSWORD", "Password must be at least 8 characters and include a letter and a number.");
      }
      const consumed = consumeToken(rawToken, "recovery");
      if (!consumed.ok) return consumed;
      const now = nowIso();
      run(ctx, `UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?`, [
        hashPasswordSync(newPassword),
        now,
        consumed.userId,
      ]);
      run(ctx, `DELETE FROM sessions WHERE user_id = ?`, [consumed.userId]);
      return { ok: true as const };
    },

    async resendVerification(rawEmail: string) {
      const email = normalizeEmail(rawEmail);
      if (!email) return fail("INVALID_INPUT", "Enter a valid email address.");
      const user = get<UserRow>(ctx, `SELECT * FROM users WHERE email = ?`, [email]);
      let devVerificationUrl: string | undefined;
      if (user && !user.email_verified_at) {
        const raw = createToken(user.id, "verify", VERIFY_TTL_MS);
        await sendVerificationEmail(email, raw);
        if (linksAllowed(ctx)) devVerificationUrl = `${SITE.url}/verify-email?token=${encodeURIComponent(raw)}`;
      }
      return { ok: true as const, ...(devVerificationUrl ? { devVerificationUrl } : {}) };
    },

    async verifyEmail(rawToken: string) {
      const consumed = consumeToken(rawToken, "verify");
      if (!consumed.ok) return consumed;
      const now = nowIso();
      run(ctx, `UPDATE users SET email_verified_at = COALESCE(email_verified_at, ?), updated_at = ? WHERE id = ?`, [
        now,
        now,
        consumed.userId,
      ]);
      const user = get<UserRow>(ctx, `SELECT * FROM users WHERE id = ?`, [consumed.userId]);
      if (!user) return fail("NOT_FOUND", "Account not found.");
      const profile = get<{ banned: number }>(ctx, `SELECT banned FROM profiles WHERE id = ?`, [user.id]);
      if (profile?.banned) return fail("ACCOUNT_BANNED", "This account has been suspended.");
      await startSession(user.id, user.email);
      return { ok: true as const };
    },

    async changePassword(input: { currentPassword?: string; newPassword: string }) {
      const raw = await ctx.session.get().catch(() => undefined);
      if (!raw) return fail("NOT_FOUND", "You need to be signed in.");
      const session = get<{ user_id: string; id: string }>(ctx, `SELECT user_id, id FROM sessions WHERE token_hash = ?`, [hashToken(raw)]);
      if (!session) return fail("NOT_FOUND", "You need to be signed in.");
      if (!isStrongPassword(input.newPassword)) {
        return fail("WEAK_PASSWORD", "Password must be at least 8 characters and include a letter and a number.");
      }
      const user = get<UserRow>(ctx, `SELECT * FROM users WHERE id = ?`, [session.user_id]);
      if (!user) return fail("NOT_FOUND", "Account not found.");
      if (user.password_hash && !verifyPasswordSync(input.currentPassword ?? "", user.password_hash)) {
        return fail("INVALID_CURRENT_PASSWORD", "Your current password is incorrect.");
      }
      const now = nowIso();
      run(ctx, `UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?`, [hashPasswordSync(input.newPassword), now, user.id]);
      run(ctx, `DELETE FROM sessions WHERE user_id = ? AND id <> ?`, [user.id, session.id]);
      return { ok: true as const };
    },
  };
}

export type { Result };
export { devLinksActive };
