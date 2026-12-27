import "server-only";
import { getStore } from "@/lib/db";
import type { AuthUser, ProfileRecord } from "@/lib/db/types";

export interface SessionSnapshot {
  user: AuthUser | null;
  profile: ProfileRecord | null;
  watchlistKeys: string[];
}

/** Reads the current session using the active store (local SQLite or Supabase). */
export async function getSessionSnapshot(): Promise<SessionSnapshot> {
  const store = getStore();
  const user = await store.getSessionUser();
  if (!user) return { user: null, profile: null, watchlistKeys: [] };
  const [profile, watchlistKeys] = await Promise.all([
    store.getProfile(user.id),
    store.getWatchlistKeys(user.id),
  ]);
  return { user: user.banned ? null : user, profile: user.banned ? null : profile, watchlistKeys };
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  return (await getSessionSnapshot()).user;
}

export class AuthRequiredError extends Error {
  constructor(message = "Please sign in to continue.") {
    super(message);
    this.name = "AuthRequiredError";
  }
}

export class ForbiddenError extends Error {
  constructor(message = "You don't have permission to do that.") {
    super(message);
    this.name = "ForbiddenError";
  }
}

export async function requireUser(): Promise<AuthUser> {
  const user = await getCurrentUser();
  if (!user) throw new AuthRequiredError();
  return user;
}

export async function requireAdmin(): Promise<AuthUser> {
  const user = await requireUser();
  if (user.role !== "admin") throw new ForbiddenError();
  return user;
}

/** Safe result wrapper for server actions. */
export function actionError(err: unknown): { ok: false; error: string } {
  if (err instanceof AuthRequiredError) return { ok: false, error: "Please sign in to continue." };
  if (err instanceof ForbiddenError) return { ok: false, error: "You don't have permission to do that." };
  console.error("[action]", err);
  return { ok: false, error: err instanceof Error ? err.message : "Something went wrong. Please try again." };
}
