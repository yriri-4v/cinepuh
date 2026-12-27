import { getSessionSnapshot } from "@/lib/session";
import { SessionHydration } from "./session-hydration";

/**
 * Async server component rendered inside <Suspense> in the root layout.
 * Reads cookies + DB on the server without making the root layout dynamic.
 */
export async function SessionSeed() {
  const snapshot = await getSessionSnapshot();
  return <SessionHydration snapshot={snapshot} />;
}
