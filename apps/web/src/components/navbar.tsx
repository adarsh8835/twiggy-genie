"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Home,
  MapPin,
  ReceiptText,
  ShoppingBag,
  Sparkles,
  UtensilsCrossed,
  X,
} from "lucide-react";
import { APP_NAME } from "@twiggy/shared";
import { DATASET_CITIES, formatInr } from "@/lib/catalog-utils";
import { useCart } from "./cart-provider";

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { totals, profile, openDrawer, toastMessage, dismissToast } = useCart();

  function handleCityJump(city: string) {
    if (!city) {
      router.push("/restaurants");
      return;
    }
    router.push(`/restaurants?city=${encodeURIComponent(city)}`);
  }

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-[var(--border-warm)] bg-[var(--bg-cream)]/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-4 min-w-0">
            <Link
              href="/"
              className="group inline-flex shrink-0 items-center gap-2.5"
              aria-label={`${APP_NAME} Home`}
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-orange)] text-white shadow-sm transition-transform group-hover:scale-105">
                <Sparkles className="h-4.5 w-4.5" />
              </span>
              <span className="flex flex-col leading-none">
                <span className="font-display text-lg font-bold tracking-tight text-[var(--ink-primary)]">
                  Twiggy <span className="text-[var(--accent-orange)]">Genie</span>
                </span>
                <span className="mt-0.5 hidden text-[10px] font-medium tracking-[0.06em] text-[var(--ink-muted)] sm:block">
                  Food Delivery
                </span>
              </span>
            </Link>

            <label className="hidden items-center gap-1.5 rounded-lg border border-[var(--border-warm)] bg-white px-2.5 py-1.5 text-xs font-medium text-[var(--ink-secondary)] shadow-xs transition-colors hover:border-[var(--border-strong)] lg:inline-flex">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-[var(--accent-orange)]" />
              <select
                aria-label="Deliver to city"
                defaultValue={profile?.city ?? ""}
                onChange={(e) => handleCityJump(e.target.value)}
                className="cursor-pointer bg-transparent pr-1 text-xs font-semibold text-[var(--ink-primary)] focus:outline-none"
              >
                <option value="">All cities</option>
                {DATASET_CITIES.map((city) => (
                  <option key={city} value={city}>
                    {city}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
            <Link
              href="/"
              className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                pathname === "/"
                  ? "bg-[var(--accent-orange-soft)] text-[var(--accent-orange)]"
                  : "text-[var(--ink-secondary)] hover:bg-[var(--bg-cream-deep)] hover:text-[var(--ink-primary)]"
              }`}
            >
              Home
            </Link>
            <Link
              href="/restaurants"
              className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                pathname.startsWith("/restaurants")
                  ? "bg-[var(--accent-orange-soft)] text-[var(--accent-orange)]"
                  : "text-[var(--ink-secondary)] hover:bg-[var(--bg-cream-deep)] hover:text-[var(--ink-primary)]"
              }`}
            >
              Restaurants
            </Link>
            <Link
              href="/orders"
              className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                pathname.startsWith("/orders")
                  ? "bg-[var(--accent-orange-soft)] text-[var(--accent-orange)]"
                  : "text-[var(--ink-secondary)] hover:bg-[var(--bg-cream-deep)] hover:text-[var(--ink-primary)]"
              }`}
            >
              Orders
            </Link>
            <Link
              href="/chat"
              className={`ml-1 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors ${
                pathname.startsWith("/chat")
                  ? "bg-[var(--accent-orange)] text-white"
                  : "border border-[var(--accent-orange)]/25 bg-[var(--accent-orange-soft)] text-[var(--accent-orange)] hover:bg-[var(--accent-orange)] hover:text-white"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Genie AI
            </Link>
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            <label className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-warm)] bg-white px-2 py-1.5 text-xs font-medium text-[var(--ink-secondary)] lg:hidden">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-[var(--accent-orange)]" />
              <select
                aria-label="Choose city"
                defaultValue={profile?.city ?? ""}
                onChange={(e) => handleCityJump(e.target.value)}
                className="max-w-[92px] cursor-pointer bg-transparent text-xs font-semibold text-[var(--ink-primary)] focus:outline-none"
              >
                <option value="">City</option>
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
              className="inline-flex items-center gap-2 rounded-lg bg-[var(--ink-primary)] px-3 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[var(--accent-orange)] sm:px-4 sm:text-sm"
            >
              <ShoppingBag className="h-4 w-4" />
              <span className="hidden sm:inline">Cart</span>
              {totals.itemCount > 0 ? (
                <span className="tabular-nums rounded-md bg-white/18 px-1.5 py-0.5 text-[11px] font-bold">
                  {totals.itemCount} · {formatInr(totals.totalInr)}
                </span>
              ) : (
                <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-md bg-white/18 px-1.5 text-[11px] font-bold tabular-nums">
                  0
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile bottom navigation bar */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-[var(--border-warm)] bg-[var(--bg-surface)]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
      >
        {[
          { href: "/", label: "Home", icon: Home, active: pathname === "/" },
          {
            href: "/restaurants",
            label: "Order",
            icon: UtensilsCrossed,
            active: pathname.startsWith("/restaurants"),
          },
          {
            href: "/chat",
            label: "Genie AI",
            icon: Sparkles,
            active: pathname.startsWith("/chat"),
          },
          {
            href: "/orders",
            label: "Orders",
            icon: ReceiptText,
            active: pathname.startsWith("/orders"),
          },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex flex-col items-center justify-center gap-0.5 py-2.5 text-[11px] font-semibold transition-colors ${
                item.active
                  ? "text-[var(--accent-orange)]"
                  : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <Icon className="h-4.5 w-4.5" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 left-1/2 z-50 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-3 rounded-xl bg-[var(--ink-primary)] px-4 py-2.5 text-sm font-medium text-white shadow-xl md:bottom-6"
        >
          <span className="truncate">{toastMessage}</span>
          <button
            type="button"
            onClick={dismissToast}
            aria-label="Dismiss notification"
            className="shrink-0 text-white/70 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </>
  );
}
