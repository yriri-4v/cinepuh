export const SESSION_COOKIE = "lum_session";
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export interface SessionIO {
  get(): Promise<string | undefined>;
  set(token: string, expiresAt: Date): Promise<void>;
  clear(): Promise<void>;
}

/** Cookie-backed session IO used by the Next.js server actions / route handlers. */
export function createCookieSessionIO(cookieName = SESSION_COOKIE): SessionIO {
  const secure = () => process.env.COOKIE_SECURE === "true";
  return {
    async get() {
      const { cookies } = await import("next/headers");
      return (await cookies()).get(cookieName)?.value;
    },
    async set(token, expiresAt) {
      const { cookies } = await import("next/headers");
      (await cookies()).set(cookieName, token, {
        httpOnly: true,
        sameSite: "lax",
        secure: secure(),
        path: "/",
        expires: expiresAt,
      });
    },
    async clear() {
      const { cookies } = await import("next/headers");
      (await cookies()).delete(cookieName);
    },
  };
}
