import "server-only";
import { supabaseConfigured } from "./supabase/clients";
import { createSupabaseStore } from "./supabase";
import { createLocalStore } from "./local";
import type { Store } from "./types";

let cached: Store | null = null;

/**
 * Selects the persistence backend:
 * - `DATA_BACKEND=supabase` forces Supabase; `DATA_BACKEND=local` forces local SQLite.
 * - Otherwise Supabase is used when NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY
 *   and SUPABASE_SERVICE_ROLE_KEY are set; otherwise the zero-config local SQLite store.
 */
export function getStore(): Store {
  if (cached) return cached;
  const forced = process.env.DATA_BACKEND?.trim().toLowerCase();
  const useSupabase = forced === "supabase" || (forced !== "local" && supabaseConfigured());
  cached = useSupabase ? createSupabaseStore() : createLocalStore();
  return cached;
}

export type { Store } from "./types";
