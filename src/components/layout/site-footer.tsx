import Link from "next/link";
import { cacheLife } from "next/cache";
import { TMDB_ATTRIBUTION } from "@/lib/config/site";
import { BrandMark } from "./site-header";

async function getCopyrightYear() {
  "use cache";
  cacheLife("max");
  return new Date().getUTCFullYear();
}

export async function SiteFooter() {
  const year = await getCopyrightYear();
  return (
    <footer className="mt-20 border-t border-border-soft bg-[#09090d]">
      <div className="container mx-auto px-4 py-12 sm:px-6 lg:px-10">
        <div className="grid gap-10 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div>
            <BrandMark />
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-muted">{TMDB_ATTRIBUTION}</p>
            <p className="mt-2 text-xs text-muted-2">Lumière does not host video files. Playback is provided by independent third-party providers.</p>
          </div>
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-2">Discover</h3>
            <ul className="mt-4 space-y-2.5 text-sm text-muted">
              <li><Link href="/movies" className="hover:text-gold-bright">Movies</Link></li>
              <li><Link href="/tv" className="hover:text-gold-bright">TV Shows</Link></li>
              <li><Link href="/genres" className="hover:text-gold-bright">Genres</Link></li>
              <li><Link href="/search" className="hover:text-gold-bright">Advanced search</Link></li>
            </ul>
          </div>
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-2">Your library</h3>
            <ul className="mt-4 space-y-2.5 text-sm text-muted">
              <li><Link href="/watchlist" className="hover:text-gold-bright">Watchlist</Link></li>
              <li><Link href="/profile" className="hover:text-gold-bright">Profile &amp; stats</Link></li>
              <li><Link href="/settings" className="hover:text-gold-bright">Settings</Link></li>
            </ul>
          </div>
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-2">About</h3>
            <ul className="mt-4 space-y-2.5 text-sm text-muted">
              <li><Link href="/privacy" className="hover:text-gold-bright">Privacy</Link></li>
              <li><Link href="/search?category=report" className="hover:text-gold-bright">Report an issue</Link></li>
              <li><a href="https://www.themoviedb.org/" target="_blank" rel="noopener noreferrer" className="hover:text-gold-bright">TMDB</a></li>
            </ul>
          </div>
        </div>
        <div className="mt-10 flex flex-col gap-2 border-t border-border-soft pt-6 text-xs text-muted-2 sm:flex-row sm:items-center sm:justify-between">
          <span>© {year} Lumière. Stories in the dark.</span>
          <span>Movie &amp; TV metadata from TMDB · Provider embeds from their respective operators.</span>
        </div>
      </div>
    </footer>
  );
}
