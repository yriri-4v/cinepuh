import "server-only";

/**
 * Low-level TMDB v3 client. Runs only on the server: the bearer token is never
 * shipped to the browser. Caching is handled by the `use cache` service layer
 * (`src/lib/tmdb/service.ts`), not by fetch itself.
 */

const TMDB_BASE = "https://api.themoviedb.org/3";
const MAX_RETRIES = 2;
const REQUEST_TIMEOUT_MS = 10_000;

export type TmdbErrorCode =
  | "CONFIG"
  | "UNAUTHORIZED"
  | "NOT_FOUND"
  | "RATE_LIMITED"
  | "UPSTREAM"
  | "NETWORK"
  | "BAD_REQUEST";

export class TmdbError extends Error {
  readonly status: number;
  readonly code: TmdbErrorCode;

  constructor(message: string, status: number, code: TmdbErrorCode) {
    super(message);
    this.name = "TmdbError";
    this.status = status;
    this.code = code;
  }
}

export type TmdbParam = string | number | boolean | null | undefined;

function getAccessToken(): string {
  const token = process.env.TMDB_ACCESS_TOKEN?.trim();
  if (!token) {
    throw new TmdbError("TMDB_ACCESS_TOKEN is not configured on the server.", 500, "CONFIG");
  }
  return token;
}

function buildUrl(path: string, params?: Record<string, TmdbParam>): string {
  if (!path.startsWith("/") || path.includes("..")) {
    throw new TmdbError("Invalid TMDB path.", 400, "BAD_REQUEST");
  }
  const url = new URL(`${TMDB_BASE}${path}`);
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value === undefined || value === null || value === "") continue;
      url.searchParams.set(key, String(value));
    }
  }
  return url.toString();
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function mapStatus(status: number): TmdbErrorCode {
  if (status === 401 || status === 403) return "UNAUTHORIZED";
  if (status === 404) return "NOT_FOUND";
  if (status === 429) return "RATE_LIMITED";
  if (status >= 500) return "UPSTREAM";
  return "BAD_REQUEST";
}

/**
 * Perform an authenticated TMDB GET request with timeout, retry/backoff for
 * rate limits and transient upstream failures. The bearer token is only ever
 * sent to api.themoviedb.org.
 */
export async function tmdbFetch<T>(
  path: string,
  params?: Record<string, TmdbParam>,
): Promise<T> {
  const token = getAccessToken();
  const url = buildUrl(path, params);

  let lastError: TmdbError | null = null;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const response = await fetch(url, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
        },
        signal: controller.signal,
      });

      if (response.ok) {
        return (await response.json()) as T;
      }

      const status = response.status;
      let detail = "";
      try {
        const body = (await response.json()) as { status_message?: string };
        detail = body?.status_message ? `: ${body.status_message}` : "";
      } catch {
        /* ignore non-JSON error bodies */
      }

      const error = new TmdbError(
        `TMDB request failed (${status}) for ${path}${detail}`,
        status,
        mapStatus(status),
      );

      const retryable = status === 429 || status >= 500;
      if (retryable && attempt < MAX_RETRIES) {
        const retryAfter = Number(response.headers.get("retry-after"));
        const waitMs =
          status === 429
            ? Math.min(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 1000, 5000)
            : 250 * 2 ** attempt;
        await sleep(waitMs);
        lastError = error;
        continue;
      }
      throw error;
    } catch (err) {
      if (err instanceof TmdbError) {
        if (err.code === "RATE_LIMITED" || err.code === "UPSTREAM" || err.status >= 500) {
          if (attempt < MAX_RETRIES) {
            lastError = err;
            await sleep(250 * 2 ** attempt);
            continue;
          }
        }
        throw err;
      }
      // Network failure or timeout — retry, then surface a clean error.
      lastError = new TmdbError(
        `TMDB network error for ${path}: ${err instanceof Error ? err.message : "unknown error"}`,
        504,
        "NETWORK",
      );
      if (attempt < MAX_RETRIES) {
        await sleep(300 * 2 ** attempt);
        continue;
      }
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError ?? new TmdbError("TMDB request failed.", 502, "UPSTREAM");
}

/** Lightweight connectivity/auth check used by health endpoints and scripts. */
export async function pingTmdb(): Promise<{ ok: boolean; status: number }> {
  try {
    await tmdbFetch<{ images?: unknown }>("/configuration");
    return { ok: true, status: 200 };
  } catch (err) {
    return { ok: false, status: err instanceof TmdbError ? err.status : 500 };
  }
}
