"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import type { ProfileRecord, AuthUser } from "@/lib/db/types";

export interface SessionState {
  user: AuthUser | null;
  profile: ProfileRecord | null;
  watchlistKeys: string[];
  ready: boolean;
  setSession: (snapshot: { user: AuthUser | null; profile: ProfileRecord | null; watchlistKeys: string[] }) => void;
  setWatchlistKeys: (keys: string[]) => void;
  refresh: () => Promise<void>;
}

const SessionContext = createContext<SessionState | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<{
    user: AuthUser | null;
    profile: ProfileRecord | null;
    watchlistKeys: string[];
    ready: boolean;
  }>({ user: null, profile: null, watchlistKeys: [], ready: false });

  const setSession = useCallback(
    (snapshot: { user: AuthUser | null; profile: ProfileRecord | null; watchlistKeys: string[] }) => {
      setState({ ...snapshot, ready: true });
    },
    [],
  );

  const setWatchlistKeys = useCallback((keys: string[]) => {
    setState((prev) => ({ ...prev, watchlistKeys: keys }));
  }, []);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/session", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as {
        user: AuthUser | null;
        profile: ProfileRecord | null;
        watchlistKeys: string[];
      };
      setState({ ...data, ready: true });
    } catch {
      // keep last known state on transient network error
    }
  }, []);

  const value = useMemo<SessionState>(
    () => ({ ...state, setSession, setWatchlistKeys, refresh }),
    [state, setSession, setWatchlistKeys, refresh],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionState {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used inside SessionProvider");
  return ctx;
}
