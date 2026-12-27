import { getSupabaseAdminClient, getSupabaseServerClient } from "./clients";
import { SITE } from "@/lib/config/site";
import type { AuthErrorCode, AuthUser, Failure, Result, Role, SignInInput, SignUpInput, Store } from "../types";

function fail(error: AuthErrorCode, message: string): Failure {
  return { ok: false, error, message };
}

function mapAuthError(err: unknown): Failure {
  const message = err instanceof Error ? err.message : String(err ?? "Unknown error");
  const lower = message.toLowerCase();
  if (lower.includes("already registered") || lower.includes("user already exists") || lower.includes("duplicate key")) {
    return fail("EMAIL_TAKEN", "An account with this email already exists.");
  }
  if (lower.includes("password")) return fail("WEAK_PASSWORD", "Password does not meet the requirements.");
  if (lower.includes("email not confirmed")) {
    return fail("EMAIL_NOT_VERIFIED", "Please verify your email address before signing in.");
  }
  if (lower.includes("invalid login credentials")) return fail("INVALID_CREDENTIALS", "Incorrect email or password.");
  if (lower.includes("rate limit") || lower.includes("too many")) return fail("RATE_LIMITED", "Too many attempts. Please try again shortly.");
  return fail("UNKNOWN", message);
}

async function readAuthUser(userId: string, email: string, emailVerified: boolean, createdAt: string): Promise<AuthUser> {
  const supa = await getSupabaseServerClient();
  const { data } = await supa.from("profiles").select("role, banned").eq("id", userId).maybeSingle();
  return {
    id: userId,
    email,
    emailVerified,
    role: (data?.role === "admin" ? "admin" : "user") as Role,
    banned: Boolean(data?.banned),
    createdAt: createdAt || new Date().toISOString(),
  };
}

export function createSupabaseAuthMethods(): Pick<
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
  return {
    async signUp(input: SignUpInput) {
      const username = String(input.username ?? "").trim().toLowerCase();
      if (!/^[a-z0-9_]{3,24}$/.test(username)) {
        return fail("INVALID_INPUT", "Usernames must be 3–24 characters using lowercase letters, numbers or underscores.");
      }
      const admin = getSupabaseAdminClient();
      const { data: existingName } = await admin.from("profiles").select("id").ilike("username", username).maybeSingle();
      if (existingName) return fail("USERNAME_TAKEN", "That username is taken. Try another one.");

      const supa = await getSupabaseServerClient();
      const { data, error } = await supa.auth.signUp({
        email: input.email.trim(),
        password: input.password,
        options: {
          data: { username, display_name: String(input.displayName ?? "").trim() || username },
          emailRedirectTo: `${SITE.url}/auth/confirm?next=/verify-email`,
        },
      });
      if (error) return mapAuthError(error);
      if (!data.user) return fail("UNKNOWN", "Sign up did not return a user.");
      return { ok: true as const, userId: data.user.id, needsVerification: !data.session };
    },

    async signIn(input: SignInInput) {
      const supa = await getSupabaseServerClient();
      const { data, error } = await supa.auth.signInWithPassword({
        email: input.email.trim(),
        password: input.password,
      });
      if (error) return mapAuthError(error);
      if (!data.user) return fail("INVALID_CREDENTIALS", "Incorrect email or password.");
      const user = await readAuthUser(
        data.user.id,
        data.user.email ?? input.email,
        Boolean(data.user.email_confirmed_at),
        data.user.created_at,
      );
      if (user.banned) {
        await supa.auth.signOut();
        return fail("ACCOUNT_BANNED", "This account has been suspended. Contact support for help.");
      }
      return { ok: true as const, user };
    },

    async signOut() {
      const supa = await getSupabaseServerClient();
      await supa.auth.signOut();
    },

    async getSessionUser() {
      const supa = await getSupabaseServerClient();
      const { data, error } = await supa.auth.getUser();
      if (error || !data.user) return null;
      return readAuthUser(data.user.id, data.user.email ?? "", Boolean(data.user.email_confirmed_at), data.user.created_at);
    },

    async requestPasswordReset(email: string) {
      const supa = await getSupabaseServerClient();
      const { error } = await supa.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${SITE.url}/auth/callback?type=recovery`,
      });
      if (error && !String(error.message).toLowerCase().includes("not found")) return mapAuthError(error);
      return { ok: true as const };
    },

    async resetPassword(token: string, newPassword: string) {
      const supa = await getSupabaseServerClient();
      // Recovery sessions are established from the URL hash by /auth/callback before this action runs.
      const { data: session } = await supa.auth.getSession();
      if (!session.session && token) {
        const { error: otpError } = await supa.auth.verifyOtp({ token_hash: token, type: "recovery" });
        if (otpError) return mapAuthError(otpError);
      }
      const { error } = await supa.auth.updateUser({ password: newPassword });
      if (error) return mapAuthError(error);
      return { ok: true as const };
    },

    async resendVerification(email: string) {
      const supa = await getSupabaseServerClient();
      const { error } = await supa.auth.resend({
        type: "signup",
        email: email.trim(),
        options: { emailRedirectTo: `${SITE.url}/auth/confirm?next=/verify-email` },
      });
      if (error) return mapAuthError(error);
      return { ok: true as const };
    },

    async verifyEmail(token: string) {
      const supa = await getSupabaseServerClient();
      const { error } = await supa.auth.verifyOtp({ token_hash: token, type: "email" });
      if (error) return mapAuthError(error);
      return { ok: true as const };
    },

    async changePassword(input: { currentPassword?: string; newPassword: string }) {
      const supa = await getSupabaseServerClient();
      const { data: userData } = await supa.auth.getUser();
      if (!userData.user?.email) return fail("NOT_FOUND", "You need to be signed in.");
      if (input.currentPassword) {
        const { error: checkError } = await supa.auth.signInWithPassword({
          email: userData.user.email,
          password: input.currentPassword,
        });
        if (checkError) return fail("INVALID_CURRENT_PASSWORD", "Your current password is incorrect.");
      }
      const { error } = await supa.auth.updateUser({ password: input.newPassword });
      if (error) return mapAuthError(error);
      return { ok: true as const };
    },
  };
}
