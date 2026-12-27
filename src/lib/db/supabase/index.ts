import { createSupabaseAuthMethods } from "./auth";
import { createSupabaseLibraryMethods } from "./store-library";
import { createSupabasePlaybackMethods } from "./store-playback";
import { createSupabaseSiteMethods } from "./store-site";
import { createSupabaseAdminMethods } from "./store-admin";
import type { Store } from "../types";

/** Supabase Auth + Postgres store. Requires the migrations in supabase/migrations/0001_init.sql. */
export function createSupabaseStore(): Store {
  const auth = createSupabaseAuthMethods();
  const library = createSupabaseLibraryMethods();
  const site = createSupabaseSiteMethods();
  const admin = createSupabaseAdminMethods();
  const playback = createSupabasePlaybackMethods({
    setMovieWatched: library.setMovieWatched,
    setEpisodeWatched: library.setEpisodeWatched,
  });
  return {
    kind: "supabase",
    ...auth,
    ...library,
    ...playback,
    ...site,
    ...admin,
  };
}
