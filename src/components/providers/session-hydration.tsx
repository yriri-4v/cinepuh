"use client";

import { useEffect } from "react";
import { useSession } from "./session-provider";
import type { AuthUser, ProfileRecord } from "@/lib/db/types";

export function SessionHydration({
  snapshot,
}: {
  snapshot: { user: AuthUser | null; profile: ProfileRecord | null; watchlistKeys: string[] };
}) {
  const { setSession } = useSession();
  useEffect(() => {
    setSession(snapshot);
  }, [snapshot, setSession]);
  return null;
}
