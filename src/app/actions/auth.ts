"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getStore } from "@/lib/db";
import { actionError, getSessionSnapshot } from "@/lib/session";
import type { AuthUser, ProfileRecord } from "@/lib/db/types";

export type ActionState = {
  ok: boolean;
  error?: string;
  message?: string;
  devUrl?: string;
  devVerificationUrl?: string;
  user?: AuthUser;
  profile?: ProfileRecord;
  watchlistKeys?: string[];
};

const signUpSchema = z.object({
  email: z.string().trim().min(5).max(254),
  username: z.string().trim().min(3).max(24),
  displayName: z.string().trim().min(1).max(50),
  password: z.string().min(8).max(200),
});

const signInSchema = z.object({
  email: z.string().trim().min(3).max(254),
  password: z.string().min(1).max(200),
});

function okSession(): ActionState {
  return { ok: true };
}

export async function signUpAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const parsed = signUpSchema.safeParse({
      email: formData.get("email"),
      username: formData.get("username"),
      displayName: formData.get("displayName") || formData.get("username"),
      password: formData.get("password"),
    });
    if (!parsed.success) {
      return { ok: false, error: "Check your details: valid email, 3–24 character username, and an 8+ character password with a letter and a number." };
    }
    const res = await getStore().signUp(parsed.data);
    if (!res.ok) return { ok: false, error: res.message };
    return {
      ok: true,
      message: "Account created. Check your inbox to verify your email address.",
      devVerificationUrl: res.devVerificationUrl ?? res.devUrl,
    };
  } catch (err) {
    return actionError(err);
  }
}

export async function signInAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const parsed = signInSchema.safeParse({
      email: formData.get("email"),
      password: formData.get("password"),
    });
    if (!parsed.success) return { ok: false, error: "Enter your email and password." };
    const res = await getStore().signIn(parsed.data);
    if (!res.ok) return { ok: false, error: res.message };
    const snapshot = await getSessionSnapshot();
    revalidatePath("/", "layout");
    return { ok: true, ...okSession(), user: res.user, profile: snapshot.profile, watchlistKeys: snapshot.watchlistKeys };
  } catch (err) {
    return actionError(err);
  }
}

export async function signOutAction(): Promise<ActionState> {
  try {
    await getStore().signOut();
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (err) {
    return actionError(err);
  }
}

export async function requestPasswordResetAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const email = String(formData.get("email") ?? "").trim();
    if (!email) return { ok: false, error: "Enter your email address." };
    const res = await getStore().requestPasswordReset(email);
    if (!res.ok) return { ok: false, error: res.message };
    return {
      ok: true,
      message: "If an account exists for that email, a password reset link is on its way.",
      devUrl: res.devResetUrl,
    };
  } catch (err) {
    return actionError(err);
  }
}

export async function resetPasswordAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const token = String(formData.get("token") ?? "").trim();
    const password = String(formData.get("password") ?? "");
    const res = await getStore().resetPassword(token, password);
    if (!res.ok) return { ok: false, error: res.message };
    return { ok: true, message: "Your password has been updated. You can now sign in." };
  } catch (err) {
    return actionError(err);
  }
}

export async function resendVerificationAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const email = String(formData.get("email") ?? "").trim();
    if (!email) return { ok: false, error: "Enter your email address." };
    const res = await getStore().resendVerification(email);
    if (!res.ok) return { ok: false, error: res.message };
    return { ok: true, message: "A fresh verification link has been sent.", devVerificationUrl: res.devVerificationUrl };
  } catch (err) {
    return actionError(err);
  }
}

export async function verifyEmailAction(token: string): Promise<ActionState> {
  try {
    const res = await getStore().verifyEmail(token);
    if (!res.ok) return { ok: false, error: res.message };
    const snapshot = await getSessionSnapshot();
    revalidatePath("/", "layout");
    return { ok: true, message: "Email verified — welcome to Lumière.", user: snapshot.user ?? undefined, profile: snapshot.profile, watchlistKeys: snapshot.watchlistKeys };
  } catch (err) {
    return actionError(err);
  }
}

export async function changePasswordAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const res = await getStore().changePassword({
      currentPassword: String(formData.get("currentPassword") ?? ""),
      newPassword: String(formData.get("newPassword") ?? ""),
    });
    if (!res.ok) return { ok: false, error: res.message };
    return { ok: true, message: "Password updated. Other sessions have been signed out." };
  } catch (err) {
    return actionError(err);
  }
}

export async function refreshSessionAction(): Promise<ActionState> {
  try {
    const snapshot = await getSessionSnapshot();
    return { ok: true, user: snapshot.user, profile: snapshot.profile, watchlistKeys: snapshot.watchlistKeys };
  } catch (err) {
    return actionError(err);
  }
}
