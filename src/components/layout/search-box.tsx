"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Search, X, Clock, Film, Tv, User as UserIcon, ArrowUpRight, Trash2 } from "lucide-react";
import { tmdbImage } from "@/lib/tmdb/images";
import { cn } from "@/lib/utils/cn";
import type { SearchSuggestions } from "@/lib/tmdb/service";
import type { PersonItem } from "@/types/media";

const HISTORY_KEY = "lumiere:search-history";
const MAX_HISTORY = 8;

export function SearchBox({ className, autoFocus = false }: { className?: string; autoFocus?: boolean }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [suggestions, setSuggestions] = useState<SearchSuggestions | null>(null);
  const [history, setHistory] = useState<string[]>([]);
  const [activeIdx, setActiveIdx] = useState(-1);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      if (raw) setHistory(JSON.parse(raw) as string[]);
    } catch {
      /* ignore */
    }
  }, []);

  const saveHistory = useCallback((q: string) => {
    const clean = q.trim();
    if (clean.length < 2) return;
    setHistory((prev) => {
      const next = [clean, ...prev.filter((x) => x.toLowerCase() !== clean.toLowerCase())].slice(0, MAX_HISTORY);
      try { localStorage.setItem(HISTORY_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  }, []);

  const clearHistory = () => {
    setHistory([]);
    try { localStorage.removeItem(HISTORY_KEY); } catch { /* ignore */ }
  };

  // Global "/" shortcut focuses search unless typing in a field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || (e.target as HTMLElement | null)?.isContentEditable) return;
        e.preventDefault();
        inputRef.current?.focus();
      }
      if (e.key === "Escape" && document.activeElement === inputRef.current) {
        setOpen(false);
        inputRef.current?.blur();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  useEffect(() => {
    const clean = query.trim();
    if (clean.length < 2) {
      setSuggestions(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search/suggest?q=${encodeURIComponent(clean)}`);
        if (!res.ok) return;
        const data = (await res.json()) as SearchSuggestions;
        if (!cancelled) {
          setSuggestions(data);
          setActiveIdx(-1);
        }
      } catch {
        /* ignore transient errors */
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 260);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [query]);

  const submit = (q: string) => {
    const clean = q.trim();
    if (!clean) return;
    saveHistory(clean);
    setOpen(false);
    setQuery("");
    inputRef.current?.blur();
    router.push(`/search?q=${encodeURIComponent(clean)}`);
  };

  const rows: { href: string; title: string; subtitle?: string; image?: string | null; type: "movie" | "tv" | "person" }[] = [];
  for (const item of suggestions?.media ?? []) {
    rows.push({
      href: item.mediaType === "movie" ? `/movie/${item.id}` : `/tv/${item.id}`,
      title: item.title,
      subtitle: `${item.mediaType === "movie" ? "Movie" : "TV"} · ${item.year ?? "—"}`,
      image: tmdbImage(item.posterPath, "w92"),
      type: item.mediaType,
    });
  }
  for (const person of (suggestions?.people ?? []) as PersonItem[]) {
    rows.push({
      href: `/person/${person.id}`,
      title: person.name,
      subtitle: person.knownForDepartment ?? "Person",
      image: tmdbImage(person.profilePath, "w92"),
      type: "person",
    });
  }

  const onInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIdx((i) => Math.min(rows.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx((i) => Math.max(-1, i - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (activeIdx >= 0 && rows[activeIdx]) {
        setOpen(false);
        setQuery("");
        inputRef.current?.blur();
        router.push(rows[activeIdx].href);
      } else submit(query);
    }
  };

  return (
    <div ref={boxRef} className={cn("relative", className)}>
      <div className="relative flex items-center">
        <Search className="pointer-events-none absolute left-3 h-4 w-4 text-muted" aria-hidden />
        <input
          ref={inputRef}
          type="search"
          value={query}
          autoFocus={autoFocus}
          onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onKeyDown={onInputKeyDown}
          placeholder="Search films, series, people…"
          aria-label="Search films, series and people"
          aria-expanded={open}
          autoComplete="off"
          className="h-9 w-full rounded-xl border border-border bg-surface-2/90 pl-9 pr-8 text-sm text-fg placeholder:text-muted-2 transition-colors focus:border-gold/60 focus:bg-surface-2 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
        />
        {query && (
          <button type="button" aria-label="Clear search" onClick={() => { setQuery(""); inputRef.current?.focus(); }} className="absolute right-2 text-muted hover:text-fg cursor-pointer p-1">
            <X className="h-3.5 w-3.5" />
          </button>
        )}
        {!query && (
          <kbd className="pointer-events-none absolute right-2.5 hidden rounded border border-border px-1.5 py-0.5 text-[10px] text-muted-2 sm:inline">/</kbd>
        )}
      </div>

      {open && (
        <div className="absolute left-0 right-0 top-[calc(100%+8px)] z-50 overflow-hidden rounded-2xl surface-2 shadow-2xl animate-fade-up min-w-[280px] sm:min-w-[360px]">
          {query.trim().length < 2 ? (
            <div className="p-3">
              {history.length > 0 && (
                <>
                  <div className="flex items-center justify-between px-2 pb-2">
                    <span className="text-[11px] font-semibold uppercase tracking-widest text-muted-2">Recent searches</span>
                    <button type="button" onClick={clearHistory} className="inline-flex items-center gap-1 text-[11px] text-muted hover:text-gold cursor-pointer">
                      <Trash2 className="h-3 w-3" /> Clear
                    </button>
                  </div>
                  <div className="space-y-0.5">
                    {history.map((h) => (
                      <button key={h} type="button" onClick={() => submit(h)} className="flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left text-sm text-muted hover:bg-white/5 hover:text-fg cursor-pointer">
                        <Clock className="h-3.5 w-3.5 text-muted-2" /> {h}
                      </button>
                    ))}
                  </div>
                </>
              )}
              {history.length === 0 && (
                <div className="px-2 py-4 text-center text-sm text-muted-2">Type at least 2 characters to search</div>
              )}
            </div>
          ) : (
            <div className="max-h-[70vh] overflow-y-auto p-2">
              {loading && !suggestions && (
                <div className="space-y-2 p-2">
                  {[0, 1, 2].map((i) => <div key={i} className="skeleton h-12 rounded-lg" />)}
                </div>
              )}
              {rows.map((r, i) => (
                <Link
                  key={`${r.href}-${i}`}
                  href={r.href}
                  onClick={() => { saveHistory(query); setOpen(false); setQuery(""); }}
                  className={cn("flex items-center gap-3 rounded-xl px-2 py-2 transition-colors", i === activeIdx ? "bg-gold-dim" : "hover:bg-white/5")}
                >
                  <div className="h-12 w-8 shrink-0 overflow-hidden rounded bg-surface-3">
                    {r.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={r.image} alt="" className="h-full w-full object-cover" loading="lazy" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-muted-2">
                        {r.type === "person" ? <UserIcon className="h-4 w-4" /> : r.type === "tv" ? <Tv className="h-4 w-4" /> : <Film className="h-4 w-4" />}
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-fg">{r.title}</div>
                    <div className="text-xs text-muted-2">{r.subtitle}</div>
                  </div>
                  <ArrowUpRight className="h-3.5 w-3.5 text-muted-2" />
                </Link>
              ))}
              {suggestions && rows.length === 0 && !loading && (
                <div className="p-4 text-center text-sm text-muted">No results for “{query}”</div>
              )}
              <button
                type="button"
                onClick={() => submit(query)}
                className="mt-1 flex w-full items-center justify-center gap-1.5 rounded-lg border border-gold/25 bg-gold-dim px-3 py-2 text-xs font-medium text-gold-bright hover:bg-gold/20 cursor-pointer"
              >
                See all results for “{query.trim()}” <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
