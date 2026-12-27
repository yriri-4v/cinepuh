import { createLocalContext, type LocalStoreOptions } from "./core";
import { createAuthMethods } from "./auth";
import { createLibraryMethods } from "./library";
import { createPlaybackMethods } from "./playback";
import { createSiteMethods } from "./site";
import { createAdminMethods } from "./admin";
import type { Store } from "../types";

/** Create a complete local SQLite-backed Store (auth + library + site + admin). */
export function createLocalStore(options: LocalStoreOptions = {}): Store {
  const ctx = createLocalContext(options);
  const auth = createAuthMethods(ctx);
  const library = createLibraryMethods(ctx);
  const site = createSiteMethods(ctx);
  const admin = createAdminMethods(ctx);
  const playback = createPlaybackMethods(ctx, {
    setMovieWatched: library.setMovieWatched,
    setEpisodeWatched: library.setEpisodeWatched,
  });
  return {
    kind: "local",
    ...auth,
    ...library,
    ...playback,
    ...site,
    ...admin,
  };
}

export type { LocalStoreOptions };
