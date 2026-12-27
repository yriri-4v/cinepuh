"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import { Menu, X, LogOut, User as UserIcon, Bookmark, Shield, Settings, Search as SearchIcon, Sparkles } from "lucide-react";
import { useSession } from "@/components/providers/session-provider";
import { SearchBox } from "./search-box";
import { signOutAction } from "@/app/actions/auth";
import { NAV_LINKS, SITE } from "@/lib/config/site";
import { cn } from "@/lib/utils/cn";
import { initials } from "@/lib/utils/format";

export function BrandMark({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <svg viewBox="0 0 36 36" className="h-8 w-8 shrink-0" aria-hidden>
        <defs>
          <linearGradient id="lumiere-g" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#F6D08A" />
            <stop offset="100%" stopColor="#D69B3E" />
          </linearGradient>
        </defs>
        <rect x="1" y="1" width="34" height="34" rx="10" fill="#17171E" stroke="url(#lumiere-g)" strokeWidth="1.5" />
        <circle cx="18" cy="18" r="7.5" fill="none" stroke="url(#lumiere-g)" strokeWidth="1.7" />
        <path d="M18 6.5v3M18 26.5v3M6.5 18h3M26.5 18h3" stroke="url(#lumiere-g)" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="18" cy="18" r="2.6" fill="url(#lumiere-g)" />
      </svg>
      <span className="font-display text-[26px] leading-none tracking-tight text-fg">
        Lumière<span className="text-gold">.</span>
      </span>
    </span>
  );
}

export function SiteHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, profile, watchlistKeys, ready } = useSession();
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [mobileSearch, setMobileSearch] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => { setMobileOpen(false); setAccountOpen(false); setMobileSearch(false); }, [pathname]);

  const onSignOut = async () => {
    const res = await signOutAction();
    if (res.ok) {
      toast.success("Signed out");
      router.refresh();
      router.push("/");
    } else toast.error(res.error ?? "Could not sign out");
  };

  return (
    <header
      className={cn(
        "fixed inset-x-0 top-0 z-50 transition-all duration-300",
        scrolled ? "glass border-b border-white/10 shadow-[0_8px_32px_-16px_rgba(0,0,0,0.9)]" : "bg-gradient-to-b from-black/75 via-black/35 to-transparent",
      )}
    >
      <a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-2 focus:z-[60] focus:rounded-lg focus:bg-gold focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-black">
        Skip to content
      </a>
      <div className="container mx-auto flex h-16 items-center gap-4 px-4 sm:px-6 lg:px-10">
        <Link href="/" aria-label={`${SITE.name} home`} className="shrink-0">
          <BrandMark />
        </Link>

        <nav aria-label="Main navigation" className="hidden items-center gap-1 lg:flex">
          {NAV_LINKS.map((link) => {
            const active = link.href === "/" ? pathname === "/" : pathname.startsWith(link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                className={cn(
                  "rounded-lg px-3.5 py-2 text-sm font-medium transition-colors",
                  active ? "text-gold-bright bg-gold-dim" : "text-muted hover:text-fg hover:bg-white/5",
                )}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        <div className="ml-auto hidden flex-1 justify-end lg:flex">
          <SearchBox className="w-full max-w-[280px] xl:max-w-[340px]" />
        </div>

        {/* Mobile right controls */}
        <div className="ml-auto flex items-center gap-1 lg:hidden">
          <button type="button" aria-label="Search" onClick={() => setMobileSearch((v) => !v)} className="rounded-lg p-2 text-muted hover:text-fg hover:bg-white/5 cursor-pointer">
            <SearchIcon className="h-5 w-5" />
          </button>
          <button type="button" aria-label="Menu" aria-expanded={mobileOpen} onClick={() => setMobileOpen((v) => !v)} className="rounded-lg p-2 text-muted hover:text-fg hover:bg-white/5 cursor-pointer">
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {/* Account */}
        <div className="relative hidden lg:block">
          {!ready ? (
            <div className="skeleton h-9 w-24 rounded-xl" aria-label="Loading account" />
          ) : user ? (
            <>
              <button
                type="button"
                onClick={() => setAccountOpen((v) => !v)}
                aria-expanded={accountOpen}
                className="flex items-center gap-2 rounded-xl border border-border bg-surface-2/80 py-1 pl-1 pr-2.5 text-sm hover:border-gold/50 cursor-pointer"
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-lg gold-gradient text-xs font-bold text-[#14100a]">
                  {initials(profile?.displayName || user.email)}
                </span>
                <span className="max-w-[100px] truncate text-fg">{profile?.displayName ?? profile?.username ?? "Account"}</span>
              </button>
              {accountOpen && (
                <div className="absolute right-0 top-[calc(100%+8px)] z-50 w-56 rounded-2xl surface-2 p-1.5 shadow-2xl animate-fade-up">
                  <div className="px-3 py-2 border-b border-border-soft">
                    <div className="text-sm font-semibold text-fg truncate">{profile?.displayName ?? "Member"}</div>
                    <div className="text-xs text-muted truncate">@{profile?.username ?? "viewer"}</div>
                  </div>
                  <AccountLinks
                    role={user.role}
                    watchlistCount={watchlistKeys.length}
                    onSignOut={onSignOut}
                  />
                </div>
              )}
            </>
          ) : (
            <div className="flex items-center gap-2">
              <Link href="/login" className="rounded-lg px-3 py-2 text-sm font-medium text-muted hover:text-fg">Sign in</Link>
              <Link href="/register" className="gold-gradient rounded-xl px-4 py-2 text-sm font-semibold text-[#14100a] hover:brightness-110">Join free</Link>
            </div>
          )}
        </div>
      </div>

      {mobileSearch && (
        <div className="border-t border-white/10 bg-[#0b0b0f]/95 px-4 py-3 lg:hidden">
          <SearchBox autoFocus className="w-full" />
        </div>
      )}

      {mobileOpen && (
        <div className="border-t border-white/10 bg-[#0b0b0f]/98 backdrop-blur-xl px-4 py-4 lg:hidden animate-fade-up">
          <nav className="flex flex-col gap-1" aria-label="Mobile navigation">
            {NAV_LINKS.map((link) => (
              <Link key={link.href} href={link.href} className="rounded-xl px-3 py-3 text-base font-medium text-fg hover:bg-white/5">
                {link.label}
              </Link>
            ))}
            <Link href="/watchlist" className="rounded-xl px-3 py-3 text-base font-medium text-fg hover:bg-white/5">My Watchlist</Link>
          </nav>
          <div className="mt-4 border-t border-border-soft pt-4">
            {ready && user ? (
              <>
                <div className="mb-3 flex items-center gap-3 px-2">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl gold-gradient text-sm font-bold text-[#14100a]">
                    {initials(profile?.displayName || user.email)}
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-fg">{profile?.displayName ?? "Member"}</div>
                    <div className="truncate text-xs text-muted">@{profile?.username ?? "viewer"}</div>
                  </div>
                </div>
                <AccountLinks role={user.role} watchlistCount={watchlistKeys.length} onSignOut={onSignOut} mobile />
              </>
            ) : (
              <div className="flex gap-2">
                <Link href="/login" className="flex-1 rounded-xl border border-border bg-surface-2 px-4 py-2.5 text-center text-sm font-medium text-fg">Sign in</Link>
                <Link href="/register" className="flex-1 gold-gradient rounded-xl px-4 py-2.5 text-center text-sm font-semibold text-[#14100a]">Join free</Link>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}

function AccountLinks({
  role,
  watchlistCount,
  onSignOut,
  mobile = false,
}: {
  role: "user" | "admin";
  watchlistCount: number;
  onSignOut: () => void;
  mobile?: boolean;
}) {
  const cls = mobile
    ? "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-muted hover:bg-white/5 hover:text-fg"
    : "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-muted hover:bg-white/5 hover:text-fg";
  return (
    <div className={mobile ? "space-y-0.5" : "pt-1"}>
      <Link href="/profile" className={cls}><UserIcon className="h-4 w-4" /> Profile</Link>
      <Link href="/watchlist" className={cls}><Bookmark className="h-4 w-4" /> Watchlist {watchlistCount > 0 && <span className="ml-auto text-xs text-gold">{watchlistCount}</span>}</Link>
      <Link href="/settings" className={cls}><Settings className="h-4 w-4" /> Settings</Link>
      {role === "admin" && <Link href="/admin" className={cls}><Shield className="h-4 w-4" /> Admin dashboard</Link>}
      <button type="button" onClick={onSignOut} className={`${cls} w-full cursor-pointer text-left`}>
        <LogOut className="h-4 w-4" /> Sign out
      </button>
      {!mobile && <div className="mt-1 border-t border-border-soft px-3 py-2 text-[10px] text-muted-2 flex items-center gap-1"><Sparkles className="h-3 w-3" /> {SITE.tagline}</div>}
    </div>
  );
}
