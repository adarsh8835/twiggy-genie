"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { RotateCcw, Search, SlidersHorizontal, Utensils } from "lucide-react";
import { useCart } from "@/components/cart-provider";
import { RestaurantCard } from "@/components/restaurant-card";
import { fetchLiveRestaurants } from "@/lib/commerce-api";
import {
  DATASET_CITIES,
  formatPriceBand,
  type DatasetRestaurant,
} from "@/lib/catalog-utils";

type SortOption = "rating" | "name" | "price_asc";

interface RestaurantsBrowserProps {
  restaurants: DatasetRestaurant[];
  cuisines: string[];
}

export function RestaurantsBrowser({
  restaurants,
  cuisines,
}: RestaurantsBrowserProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { sessionToken } = useCart();

  const [query, setQuery] = useState(searchParams.get("q") ?? "");
  const [city, setCity] = useState(searchParams.get("city") ?? "");
  const [cuisine, setCuisine] = useState(searchParams.get("cuisine") ?? "");
  const [priceBand, setPriceBand] = useState<string>(searchParams.get("price") ?? "");
  const [openOnly, setOpenOnly] = useState(searchParams.get("open") === "true");
  const [sortBy, setSortBy] = useState<SortOption>("rating");
  const [liveOverrides, setLiveOverrides] = useState<
    Record<string, { is_open: boolean; rating: number; open_hours: string }>
  >({});

  // Sync live open/closed status and ratings from GET /api/restaurants (gracefully falls back to SSG data during cold starts)
  useEffect(() => {
    const controller = new AbortController();
    async function syncLiveStatus() {
      try {
        const [page1, page2] = await Promise.all([
          fetchLiveRestaurants({ page: 1, limit: 100 }, sessionToken, {
            signal: controller.signal,
            timeoutMs: 8000,
          }),
          fetchLiveRestaurants({ page: 2, limit: 100 }, sessionToken, {
            signal: controller.signal,
            timeoutMs: 8000,
          }),
        ]);
        if (controller.signal.aborted) return;
        const next: Record<string, { is_open: boolean; rating: number; open_hours: string }> = {};
        for (const r of [...page1.restaurants, ...page2.restaurants]) {
          next[r.id] = {
            is_open: r.isOpen,
            rating: r.rating,
            open_hours: r.openHours ?? "",
          };
        }
        setLiveOverrides(next);
      } catch {
        // Keep static catalog data seamlessly if API is waking up
      }
    }
    void syncLiveStatus();
    return () => controller.abort();
  }, [sessionToken]);

  const effectiveRestaurants = useMemo(
    () =>
      restaurants.map((r) => {
        const live = liveOverrides[r.id];
        if (!live) return r;
        return {
          ...r,
          is_open: live.is_open,
          rating: live.rating,
          open_hours: live.open_hours || r.open_hours,
        };
      }),
    [restaurants, liveOverrides],
  );

  function syncUrl(next: {
    q?: string;
    city?: string;
    cuisine?: string;
    price?: string;
    open?: boolean;
  }) {
    const params = new URLSearchParams();
    if (next.q?.trim()) params.set("q", next.q.trim());
    if (next.city) params.set("city", next.city);
    if (next.cuisine) params.set("cuisine", next.cuisine);
    if (next.price) params.set("price", next.price);
    if (next.open) params.set("open", "true");
    const qs = params.toString();
    router.replace(qs ? `/restaurants?${qs}` : "/restaurants", { scroll: false });
  }

  function clearFilters() {
    setQuery("");
    setCity("");
    setCuisine("");
    setPriceBand("");
    setOpenOnly(false);
    setSortBy("rating");
    router.replace("/restaurants", { scroll: false });
  }

  const filtered = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    const list = effectiveRestaurants.filter((r) => {
      if (city && r.city !== city) return false;
      if (cuisine && r.cuisine !== cuisine) return false;
      if (priceBand && String(r.price_band) !== priceBand) return false;
      if (openOnly && !r.is_open) return false;
      if (normalizedQuery) {
        const match =
          r.name.toLowerCase().includes(normalizedQuery) ||
          r.cuisine.toLowerCase().includes(normalizedQuery) ||
          r.city.toLowerCase().includes(normalizedQuery) ||
          r.id.toLowerCase().includes(normalizedQuery);
        if (!match) return false;
      }
      return true;
    });

    const sorted = [...list];
    if (sortBy === "rating") {
      sorted.sort((a, b) => b.rating - a.rating || a.name.localeCompare(b.name));
    } else if (sortBy === "name") {
      sorted.sort((a, b) => a.name.localeCompare(b.name));
    } else if (sortBy === "price_asc") {
      sorted.sort((a, b) => a.price_band - b.price_band || b.rating - a.rating);
    }
    return sorted;
  }, [effectiveRestaurants, query, city, cuisine, priceBand, openOnly, sortBy]);

  const hasActiveFilters = Boolean(query.trim() || city || cuisine || priceBand || openOnly);
  const openCount = useMemo(() => filtered.filter((r) => r.is_open).length, [filtered]);

  return (
    <div className="space-y-8">
      {/* Search + filter toolbar */}
      <div className="card-surface space-y-5 rounded-3xl p-5 sm:p-6">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-[var(--accent-orange)]" />
            <input
              type="search"
              value={query}
              onChange={(e) => {
                const value = e.target.value;
                setQuery(value);
                syncUrl({ q: value, city, cuisine, price: priceBand, open: openOnly });
              }}
              placeholder="Search restaurant name, cuisine, city, or ID (e.g. R001)..."
              aria-label="Search restaurants"
              className="w-full rounded-full border border-[var(--border-strong)] bg-[var(--bg-cream)] py-3 pl-11 pr-4 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent-orange)] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="Filter by price band"
              value={priceBand}
              onChange={(e) => {
                const value = e.target.value;
                setPriceBand(value);
                syncUrl({ q: query, city, cuisine, price: value, open: openOnly });
              }}
              className="cursor-pointer rounded-full border border-[var(--border-strong)] bg-white px-4 py-2.5 text-xs font-semibold text-[var(--ink-primary)] focus:border-[var(--accent-orange)] focus:outline-none"
            >
              <option value="">All prices</option>
              <option value="1">{formatPriceBand(1)} · Budget</option>
              <option value="2">{formatPriceBand(2)} · Moderate</option>
              <option value="3">{formatPriceBand(3)} · Upscale</option>
            </select>

            <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-[var(--border-strong)] bg-white px-4 py-2.5 text-xs font-semibold text-[var(--ink-primary)]">
              <input
                type="checkbox"
                checked={openOnly}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setOpenOnly(checked);
                  syncUrl({ q: query, city, cuisine, price: priceBand, open: checked });
                }}
                className="h-3.5 w-3.5 rounded accent-[var(--accent-orange)]"
              />
              Open now only
            </label>

            <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-white px-3.5 py-2.5 text-xs">
              <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
              <select
                aria-label="Sort restaurants"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                className="cursor-pointer bg-transparent font-semibold text-[var(--ink-primary)] focus:outline-none"
              >
                <option value="rating">Top rated</option>
                <option value="name">Name (A–Z)</option>
                <option value="price_asc">Price (Low to high)</option>
              </select>
            </div>
          </div>
        </div>

        {/* City chips */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
            City
          </span>
          <button
            type="button"
            onClick={() => {
              setCity("");
              syncUrl({ q: query, city: "", cuisine, price: priceBand, open: openOnly });
            }}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              city === ""
                ? "bg-[var(--ink-primary)] text-white"
                : "bg-[var(--bg-cream)] text-[var(--ink-secondary)] hover:bg-[var(--bg-cream-deep)]"
            }`}
          >
            All cities
          </button>
          {DATASET_CITIES.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => {
                setCity(c);
                syncUrl({ q: query, city: c, cuisine, price: priceBand, open: openOnly });
              }}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                city === c
                  ? "bg-[var(--accent-orange)] text-white"
                  : "bg-[var(--bg-cream)] text-[var(--ink-secondary)] hover:bg-[var(--bg-cream-deep)]"
              }`}
            >
              {c}
            </button>
          ))}
        </div>

        {/* Cuisine chips */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
            Cuisine
          </span>
          <button
            type="button"
            onClick={() => {
              setCuisine("");
              syncUrl({ q: query, city, cuisine: "", price: priceBand, open: openOnly });
            }}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              cuisine === ""
                ? "bg-[var(--ink-primary)] text-white"
                : "bg-[var(--bg-cream)] text-[var(--ink-secondary)] hover:bg-[var(--bg-cream-deep)]"
            }`}
          >
            All cuisines
          </button>
          {cuisines.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => {
                setCuisine(c);
                syncUrl({ q: query, city, cuisine: c, price: priceBand, open: openOnly });
              }}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                cuisine === c
                  ? "bg-[var(--accent-orange)] text-white"
                  : "bg-[var(--bg-cream)] text-[var(--ink-secondary)] hover:bg-[var(--bg-cream-deep)]"
              }`}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      {/* Results meta bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-[var(--ink-secondary)]">
          Showing{" "}
          <strong className="font-semibold text-[var(--ink-primary)]">
            {filtered.length}
          </strong>{" "}
          of {restaurants.length} restaurants ({openCount} open now)
        </p>

        {hasActiveFilters && (
          <button
            type="button"
            onClick={clearFilters}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-white px-3.5 py-1.5 text-xs font-semibold text-[var(--ink-primary)] transition-colors hover:border-[var(--accent-orange)] hover:text-[var(--accent-orange)]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset filters
          </button>
        )}
      </div>

      {/* Grid or Empty state */}
      {filtered.length === 0 ? (
        <div className="card-surface flex flex-col items-center justify-center rounded-3xl px-6 py-16 text-center">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--accent-orange-soft)] text-[var(--accent-orange)]">
            <Utensils className="h-7 w-7" />
          </div>
          <h2 className="font-display text-2xl font-bold text-[var(--ink-primary)]">
            No matching restaurants
          </h2>
          <p className="mt-2 max-w-md text-sm text-[var(--ink-secondary)]">
            Try clearing a filter, switching cities, or searching for another cuisine or restaurant ID.
          </p>
          <button
            type="button"
            onClick={clearFilters}
            className="mt-6 rounded-full bg-[var(--accent-orange)] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[var(--accent-orange-hover)]"
          >
            Show all {restaurants.length} restaurants
          </button>
        </div>
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((restaurant, idx) => (
            <RestaurantCard
              key={restaurant.id}
              restaurant={restaurant}
              priority={idx < 3}
            />
          ))}
        </div>
      )}
    </div>
  );
}
