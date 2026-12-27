import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils/cn";

export function buildPageHref(basePath: string, params: Record<string, string | number | undefined>, page: number) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== "" && v !== "all") sp.set(k, String(v));
  }
  if (page > 1) sp.set("page", String(page));
  const qs = sp.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}

export function Pagination({
  page,
  totalPages,
  basePath,
  params = {},
  className,
}: {
  page: number;
  totalPages: number;
  basePath: string;
  params?: Record<string, string | number | undefined>;
  className?: string;
}) {
  if (totalPages <= 1) return null;
  const window = 2;
  const pages: number[] = [];
  for (let p = Math.max(1, page - window); p <= Math.min(totalPages, page + window); p++) pages.push(p);
  const showFirst = page > window + 2;
  const showLast = page < totalPages - window - 1;

  const linkCls = (active: boolean, disabled = false) =>
    cn(
      "inline-flex h-9 min-w-9 items-center justify-center rounded-lg border px-3 text-sm transition-colors",
      disabled
        ? "border-border-soft text-muted-2 opacity-40 pointer-events-none"
        : active
          ? "border-gold/60 bg-gold text-[#14100a] font-semibold"
          : "border-border bg-surface text-muted hover:text-fg hover:border-gold/40",
    );

  return (
    <nav aria-label="Pagination" className={cn("flex flex-wrap items-center justify-center gap-1.5 pt-4", className)}>
      <Link href={buildPageHref(basePath, params, Math.max(1, page - 1))} aria-label="Previous page" className={linkCls(false, page <= 1)}>
        <ChevronLeft className="h-4 w-4" />
      </Link>
      {showFirst && <Link href={buildPageHref(basePath, params, 1)} className={linkCls(false)}>1</Link>}
      {showFirst && <span className="px-1 text-muted-2">…</span>}
      {pages.map((p) => (
        <Link key={p} href={buildPageHref(basePath, params, p)} aria-current={p === page ? "page" : undefined} className={linkCls(p === page)}>
          {p}
        </Link>
      ))}
      {showLast && <span className="px-1 text-muted-2">…</span>}
      {showLast && <Link href={buildPageHref(basePath, params, totalPages)} className={linkCls(false)}>{totalPages}</Link>}
      <Link href={buildPageHref(basePath, params, Math.min(totalPages, page + 1))} aria-label="Next page" className={linkCls(false, page >= totalPages)}>
        <ChevronRight className="h-4 w-4" />
      </Link>
    </nav>
  );
}
