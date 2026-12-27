import { tmdbImage } from "@/lib/tmdb/images";

/** 139 -> "2h 19m", 45 -> "45m" */
export function formatRuntime(minutes?: number | null): string | null {
  if (!minutes || minutes <= 0) return null;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export function formatRating(rating?: number | null): string {
  const n = Number(rating ?? 0);
  if (!Number.isFinite(n) || n <= 0) return "NR";
  return n.toFixed(1);
}

export function formatVoteCount(count?: number | null): string {
  const n = Number(count ?? 0);
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n >= 10_000 ? 0 : 1)}K`;
  return String(n);
}

export function formatDate(date?: string | null, opts?: Intl.DateTimeFormatOptions): string {
  if (!date) return "—";
  const d = new Date(date.length <= 10 ? `${date}T00:00:00Z` : date);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
    ...opts,
  }).format(d);
}

export function formatYear(date?: string | null): string {
  if (!date) return "—";
  const y = /^(\d{4})/.exec(date);
  return y ? y[1] : "—";
}

export function formatLongDate(date?: string | Date | null): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", { year: "numeric", month: "long", day: "numeric" }).format(d);
}

/** Seconds -> "1h 12m" or "12m 05s" for progress readouts. */
export function formatClock(totalSeconds?: number | null): string {
  const s = Math.max(0, Math.floor(Number(totalSeconds ?? 0)));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m`;
  if (m > 0) return `${m}m ${String(sec).padStart(2, "0")}s`;
  return `${sec}s`;
}

export function formatHours(minutes?: number | null): string {
  const total = Math.max(0, Number(minutes ?? 0));
  if (total < 60) return `${Math.round(total)}m`;
  return `${(total / 60).toFixed(total >= 600 ? 0 : 1)}h`;
}

export function resolveAvatarUrl(profilePath?: string | null, size: "w45" | "w185" | "h632" = "w185"): string | null {
  return tmdbImage(profilePath, size);
}

export function initials(name?: string | null): string {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

/** Convert a TMDB genre name or username to a URL-safe slug (used only for ids). */
export function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}
