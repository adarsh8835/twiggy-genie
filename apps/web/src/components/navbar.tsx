"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { MapPin, ShoppingBag, Sparkles, X } from "lucide-react";
import { APP_NAME } from "@twiggy/shared";
import { DATASET_CITIES, formatInr } from "@/lib/catalog-utils";
import { useCart } from "./cart-provider";

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { totals, openDrawer, toastMessage, dismissToast } = useCart();

  function handleCityJump(city: string) {
    if (!city) {
      router.push("/restaurants");
      return;
    }
    router.push(`/restaurants?city=${encodeURIComponent(city)}`);
  }

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-[var(--border-warm)]/90 bg-[var(--bg-cream)]/92 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link
            href="/"
            className="group inline-flex items-center gap-2.5 shrink-0"
            aria-label={`${APP_NAME} Home`}
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-orange)] text-white shadow-sm transition-transform group-hover:scale-105">
              <Sparkles className="h-4.5 w-4.5" />
            </span>
            <span className="flex flex-col leading-none">
              <span className="font-display text-lg font-bold tracking-tight text-[var(--ink-primary)]">
                Twiggy <span className="text-[var(--accent-orange)]">Genie</span>
              </span>
              <span className="mt-0.5 hidden text-[10px] font-medium uppercase tracking-[0.16em] text-[var(--ink-muted)] sm:block">
                AI Food Commerce
              </span>
            </span>
          </Link>

          <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
            <Link
              href="/"
              className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
                pathname === "/"
                  ? "bg-[var(--accent-orange-soft)] text-[var(--accent-orange)]"
                  : "text-[var(--ink-secondary)] hover:bg-[var(--bg-cream-deep)] hover:text-[var(--ink-primary)]"
              }`}
            >
              Home
            </Link>
            <Link
              href="/restaurants"
              className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
                pathname.startsWith("/restaurants")
                  ? "bg-[var(--accent-orange-soft)] text-[var(--accent-orange)]"
                  : "text-[var(--ink-secondary)] hover:bg-[var(--bg-cream-deep)] hover:text-[var(--ink-primary)]"
              }`}
            >
              Restaurants
            </Link>
            <Link
              href="/orders"
              className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
                pathname.startsWith("/orders")
                  ? "bg-[var(--accent-orange-soft)] text-[var(--accent-orange)]"
                  : "text-[var(--ink-secondary)] hover:bg-[var(--bg-cream-deep)] hover:text-[var(--ink-primary)]"
              }`}
            >
              Orders
            </Link>
            <Link
              href="/chat"
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-semibold transition-colors ${
                pathname.startsWith("/chat")
                  ? "bg-[var(--accent-orange)] text-white shadow-xs"
                  : "bg-[var(--accent-orange-soft)] text-[var(--accent-orange)] hover:bg-[var(--accent-orange)] hover:text-white"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Genie AI
            </Link>
            <Link
              href="/#safety"
              className="rounded-full px-3.5 py-1.5 text-sm font-medium text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-cream-deep)] hover:text-[var(--ink-primary)]"
            >
              Safety & MCP
            </Link>
          </nav>

          <div className="flex items-center gap-2.5">
            <label className="hidden items-center gap-1.5 rounded-full border border-[var(--border-warm)] bg-white px-3 py-1.5 text-xs font-medium text-[var(--ink-secondary)] shadow-xs sm:inline-flex">
              <MapPin className="h-3.5 w-3.5 text-[var(--accent-orange)]" />
              <select
                aria-label="Filter restaurants by city"
                defaultValue=""
                onChange={(e) => handleCityJump(e.target.value)}
                className="cursor-pointer bg-transparent pr-1 text-xs font-semibold text-[var(--ink-primary)] focus:outline-none"
              >
                <option value="">All 6 cities</option>
                {DATASET_CITIES.map((city) => (
                  <option key={city} value={city}>
                    {city}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              onClick={openDrawer}
              className="inline-flex items-center gap-2 rounded-full bg-[var(--ink-primary)] px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-[var(--accent-orange)] sm:px-4 sm:text-sm"
            >
              <ShoppingBag className="h-4 w-4" />
              <span className="hidden sm:inline">Cart</span>
              {totals.itemCount > 0 ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-white/18 px-2 py-0.5 text-[11px] font-bold">
                  {totals.itemCount} · {formatInr(totals.totalInr)}
                </span>
              ) : (
                <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-white/18 px-1.5 text-[11px] font-bold">
                  0
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-full bg-[var(--ink-primary)] px-4 py-2.5 text-sm font-medium text-white shadow-xl"
        >
          <span>{toastMessage}</span>
          <button
            type="button"
            onClick={dismissToast}
            aria-label="Dismiss notification"
            className="text-white/70 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </>
  );
}
