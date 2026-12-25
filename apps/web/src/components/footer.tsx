import Link from "next/link";
import { Sparkles } from "lucide-react";
import { APP_NAME } from "@twiggy/shared";
import { DATASET_CITIES } from "@/lib/catalog-utils";
import { ApiStatusBadge } from "./api-status-badge";

const FOOTER_CUISINES = [
  "South Indian",
  "North Indian",
  "Biryani",
  "Chinese",
  "Street Food",
  "Healthy",
  "Seafood",
  "Desserts",
];

export function Footer() {
  return (
    <footer className="mt-16 border-t border-[var(--border-warm)] bg-[var(--bg-cream-deep)]/60">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
          <div className="lg:col-span-1">
            <Link href="/" className="inline-flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--accent-orange)] text-white">
                <Sparkles className="h-4 w-4" />
              </span>
              <span className="font-display text-lg font-bold text-[var(--ink-primary)]">
                {APP_NAME}
              </span>
            </Link>
            <p className="mt-3 text-sm leading-relaxed text-[var(--ink-secondary)]">
              Order fresh Indian and global dishes across 6 cities with clear dietary, allergen, and price transparency on every menu.
            </p>
            <div className="mt-4">
              <ApiStatusBadge />
            </div>
          </div>

          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-primary)]">
              Cities We Serve
            </h2>
            <ul className="mt-3 space-y-2 text-sm text-[var(--ink-secondary)]">
              {DATASET_CITIES.map((city) => (
                <li key={city}>
                  <Link
                    href={`/restaurants?city=${encodeURIComponent(city)}`}
                    className="transition-colors hover:text-[var(--accent-orange)]"
                  >
                    {city}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-primary)]">
              Popular Cuisines
            </h2>
            <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm text-[var(--ink-secondary)]">
              {FOOTER_CUISINES.map((cuisine) => (
                <li key={cuisine}>
                  <Link
                    href={`/restaurants?cuisine=${encodeURIComponent(cuisine)}`}
                    className="transition-colors hover:text-[var(--accent-orange)]"
                  >
                    {cuisine}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-primary)]">
              Quick Links
            </h2>
            <ul className="mt-3 space-y-2 text-sm text-[var(--ink-secondary)]">
              <li>
                <Link href="/restaurants" className="transition-colors hover:text-[var(--accent-orange)]">
                  Browse Restaurants
                </Link>
              </li>
              <li>
                <Link
                  href="/restaurants?open=true"
                  className="transition-colors hover:text-[var(--accent-orange)]"
                >
                  Open Now
                </Link>
              </li>
              <li>
                <Link href="/orders" className="transition-colors hover:text-[var(--accent-orange)]">
                  Track Your Order
                </Link>
              </li>
              <li>
                <Link href="/chat" className="transition-colors hover:text-[var(--accent-orange)]">
                  Ask Genie AI
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-start justify-between gap-2 border-t border-[var(--border-warm)] pt-6 text-xs text-[var(--ink-muted)] sm:flex-row sm:items-center">
          <p>© {new Date().getFullYear()} {APP_NAME}. All rights reserved.</p>
          <p>120 restaurants · 3,000 dishes · 6 Indian cities</p>
        </div>
      </div>
    </footer>
  );
}
