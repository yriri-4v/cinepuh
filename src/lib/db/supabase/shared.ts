import type { PostgrestError } from "@supabase/supabase-js";
import { getSupabaseServerClient } from "./clients";

/** Supabase jsonb columns come back as objects; local mappers expect JSON strings. */
export function asLocalRow<T extends Record<string, unknown>>(row: T): Record<string, unknown> {
  const out: Record<string, unknown> = { ...row };
  for (const key of ["genre_ids", "config", "metadata"]) {
    if (key in out && out[key] !== null && typeof out[key] !== "string") {
      out[key] = JSON.stringify(out[key]);
    }
  }
  return out;
}

export function unwrap<T>(result: { data: T | null; error: PostgrestError | null }): T {
  if (result.error) throw new Error(result.error.message);
  return result.data as T;
}

export async function currentUserId(): Promise<string | null> {
  const supa = await getSupabaseServerClient();
  const { data } = await supa.auth.getUser();
  return data.user?.id ?? null;
}
