"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Flame,
  Leaf,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  UtensilsCrossed,
} from "lucide-react";
import { useCart } from "@/components/cart-provider";
import { DishRow } from "@/components/dish-row";
import { fetchLiveMenu } from "@/lib/commerce-api";
import {
  formatAllergenLabel,
  formatInr,
  type DatasetDish,
  type DatasetRestaurant,
} from "@/lib/catalog-utils";

type CategoryTab = "all" | "veg" | "jain" | "egg" | "nonveg" | "spicy";

interface MenuBrowserProps {
  restaurant: DatasetRestaurant;
  dishes: DatasetDish[];
}

export function MenuBrowser({ restaurant, dishes }: MenuBrowserProps) {
  const { sessionToken, profile } = useCart();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<CategoryTab>("all");
  const [excludedAllergens, setExcludedAllergens] = useState<string[]>([]);
  const [maxPrice, setMaxPrice] = useState<number>(0); // 0 = no limit
  const [minSpice, setMinSpice] = useState<number>(0);
  const [liveRestaurantOpen, setLiveRestaurantOpen] = useState<boolean>(restaurant.is_open);
  const [liveDishesById, setLiveDishesById] = useState<Map<
    string,
    { priceInr: number; isAvailable: boolean }
  > | null>(null);

  // Sync live menu availability & pricing from GET /api/restaurants/:id/menu
  useEffect(() => {
    const controller = new AbortController();
    async function syncMenu() {
      try {
        const live = await fetchLiveMenu(restaurant.id, sessionToken, {
          signal: controller.signal,
          timeoutMs: 8000,
        });
        if (controller.signal.aborted) return;
        setLiveRestaurantOpen(live.restaurant.isOpen);
        const byId = new Map<string, { priceInr: number; isAvailable: boolean }>();
        for (const d of live.dishes) {
          byId.set(d.id, { priceInr: d.priceInr, isAvailable: d.isAvailable });
        }
        setLiveDishesById(byId);
      } catch {
        // Keep static menu display gracefully if API is waking up
      }
    }
    void syncMenu();
    return () => controller.abort();
  }, [restaurant.id, sessionToken]);

  const effectiveRestaurant = useMemo(
    () => ({ ...restaurant, is_open: liveRestaurantOpen }),
    [restaurant, liveRestaurantOpen],
  );

  const effectiveDishes = useMemo(
    () =>
      dishes
        .filter((d) => {
          if (!liveDishesById) return true;
          const live = liveDishesById.get(d.id);
          return live ? live.isAvailable : true;
        })
        .map((d) => {
          const live = liveDishesById?.get(d.id);
          return live ? { ...d, price: live.priceInr } : d;
        }),
    [dishes, liveDishesById],
  );

  const categoryCounts = useMemo(
    () => ({
      all: effectiveDishes.length,
      veg: effectiveDishes.filter((d) => d.veg_type === "veg").length,
      jain: effectiveDishes.filter((d) => d.jain_friendly).length,
      egg: effectiveDishes.filter((d) => d.veg_type === "egg").length,
      nonveg: effectiveDishes.filter((d) => d.veg_type === "nonveg").length,
      spicy: effectiveDishes.filter((d) => d.spice_level >= 4).length,
    }),
    [effectiveDishes],
  );

  const availableAllergens = useMemo(() => {
    const set = new Set<string>();
    for (const d of dishes) {
      for (const a of d.allergens) set.add(a);
    }
    return Array.from(set).sort();
  }, [dishes]);

  function toggleAllergen(allergen: string) {
    setExcludedAllergens((prev) =>
      prev.includes(allergen) ? prev.filter((a) => a !== allergen) : [...prev, allergen],
    );
  }

  function resetFilters() {
    setQuery("");
    setCategory("all");
    setExcludedAllergens([]);
    setMaxPrice(0);
    setMinSpice(0);
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return effectiveDishes.filter((dish) => {
      if (category === "veg" && dish.veg_type !== "veg") return false;
      if (category === "egg" && dish.veg_type !== "egg") return false;
      if (category === "nonveg" && dish.veg_type !== "nonveg") return false;
      if (category === "jain" && !dish.jain_friendly) return false;
      if (category === "spicy" && dish.spice_level < 4) return false;
      if (maxPrice > 0 && dish.price > maxPrice) return false;
      if (minSpice > 0 && dish.spice_level < minSpice) return false;
      if (excludedAllergens.some((a) => dish.allergens.includes(a))) return false;
      if (q && !dish.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [effectiveDishes, query, category, excludedAllergens, maxPrice, minSpice]);

  const hasFilters = Boolean(
    query.trim() ||
      category !== "all" ||
      excludedAllergens.length > 0 ||
      maxPrice > 0 ||
      minSpice > 0,
  );

  const tabs: Array<{ id: CategoryTab; label: string; count: number; icon?: "leaf" | "flame" }> = [
    { id: "all", label: "All Dishes", count: categoryCounts.all },
    { id: "veg", label: "Vegetarian", count: categoryCounts.veg },
    { id: "jain", label: "Jain-friendly", count: categoryCounts.jain, icon: "leaf" },
    { id: "egg", label: "Egg", count: categoryCounts.egg },
    { id: "nonveg", label: "Non-veg", count: categoryCounts.nonveg },
    { id: "spicy", label: "Spicy (4–5)", count: categoryCounts.spicy, icon: "flame" },
  ];

  return (
    <div className="space-y-5">
      {/* Sticky Menu Category Jump Bar */}
      <div className="sticky top-16 z-20 -mx-4 border-b border-[var(--border-warm)]/80 bg-[var(--bg-cream)]/95 px-4 py-2.5 backdrop-blur-md sm:mx-0 sm:rounded-2xl sm:border sm:px-3">
        <div
          role="tablist"
          aria-label="Menu categories"
          className="no-scrollbar flex items-center gap-2 overflow-x-auto"
        >
          {tabs
            .filter((tab) => tab.id === "all" || tab.count > 0)
            .map((tab) => {
              const active = category === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setCategory(tab.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? tab.id === "jain"
                        ? "bg-emerald-700 text-white"
                        : "bg-[var(--ink-primary)] text-white"
                      : "bg-white text-[var(--ink-secondary)] border border-[var(--border-warm)] hover:border-[var(--accent-orange)] hover:text-[var(--accent-orange)]"
                  }`}
                >
                  {tab.icon === "leaf" && <Leaf className="h-3.5 w-3.5" />}
                  {tab.icon === "flame" && <Flame className="h-3.5 w-3.5" />}
                  <span>{tab.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[10px] tabular-nums ${
                      active ? "bg-white/20 text-white" : "bg-[var(--bg-cream)] text-[var(--ink-muted)]"
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
        </div>
      </div>

      {/* Menu Search & Filter Controls */}
      <div className="card-surface space-y-4 rounded-2xl p-4 sm:p-5">
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--accent-orange)]" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search dishes on this menu..."
              aria-label="Search menu dishes"
              className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-cream)] py-2.5 pl-10 pr-4 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent-orange)] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--ink-secondary)]">
              Max price:
              <select
                aria-label="Filter dishes by maximum price"
                value={maxPrice}
                onChange={(e) => setMaxPrice(Number(e.target.value))}
                className="cursor-pointer rounded-xl border border-[var(--border-strong)] bg-white px-3 py-2 text-xs font-semibold text-[var(--ink-primary)]"
              >
                <option value={0}>Any price</option>
                <option value={200}>Under {formatInr(200)}</option>
                <option value={300}>Under {formatInr(300)}</option>
                <option value={400}>Under {formatInr(400)}</option>
                <option value={500}>Under {formatInr(500)}</option>
              </select>
            </label>

            <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--ink-secondary)]">
              Spice:
              <select
                aria-label="Filter dishes by minimum spice level"
                value={minSpice}
                onChange={(e) => setMinSpice(Number(e.target.value))}
                className="cursor-pointer rounded-xl border border-[var(--border-strong)] bg-white px-3 py-2 text-xs font-semibold text-[var(--ink-primary)]"
              >
                <option value={0}>Any heat</option>
                <option value={2}>Gentle+</option>
                <option value={3}>Medium+</option>
                <option value={4}>Spicy+</option>
                <option value={5}>Fiery only</option>
              </select>
            </label>
          </div>
        </div>

        {availableAllergens.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--border-warm)] pt-3.5">
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-900">
              <ShieldAlert className="h-3.5 w-3.5 text-amber-600" />
              Hide allergens:
            </span>
            {availableAllergens.map((allergen) => {
              const active = excludedAllergens.includes(allergen);
              return (
                <button
                  key={allergen}
                  type="button"
                  onClick={() => toggleAllergen(allergen)}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    active
                      ? "bg-amber-700 text-white"
                      : "border border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100"
                  }`}
                >
                  {active ? "× " : "No "}
                  {formatAllergenLabel(allergen)}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Active profile dietary check note */}
      {profile && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/75 px-4 py-2.5 text-xs text-emerald-900">
          <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700" />
          <span>
            Active dietary protection:{" "}
            <strong className="capitalize">{profile.diet ?? "custom"}</strong>
            {profile.allergens.length > 0
              ? ` · Blocking ${profile.allergens.map(formatAllergenLabel).join(", ")}`
              : ""}
            {profile.budget ? ` · Budget ${formatInr(profile.budget)}` : ""}
          </span>
        </div>
      )}

      {/* Results count */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-[var(--ink-secondary)] tabular-nums">
          Showing{" "}
          <strong className="font-semibold text-[var(--ink-primary)]">
            {filtered.length}
          </strong>{" "}
          of {dishes.length} dishes
        </p>

        {hasFilters && (
          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-white px-3.5 py-1.5 text-xs font-semibold text-[var(--ink-primary)] hover:border-[var(--accent-orange)] hover:text-[var(--accent-orange)]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Clear filters
          </button>
        )}
      </div>

      {/* Dish list or Empty state */}
      {filtered.length === 0 ? (
        <div className="card-surface flex flex-col items-center justify-center rounded-2xl px-6 py-14 text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-orange-soft)] text-[var(--accent-orange)]">
            <UtensilsCrossed className="h-6 w-6" />
          </div>
          <h2 className="font-display text-xl font-bold text-[var(--ink-primary)]">
            No dishes match your filters
          </h2>
          <p className="mt-2 max-w-md text-sm text-[var(--ink-secondary)]">
            Try relaxing a price, spice, or allergen filter to see more dishes from {restaurant.name}.
          </p>
          <button
            type="button"
            onClick={resetFilters}
            className="mt-5 rounded-xl bg-[var(--accent-orange)] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[var(--accent-orange-hover)]"
          >
            Show all {dishes.length} dishes
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((dish) => (
            <DishRow key={dish.id} restaurant={effectiveRestaurant} dish={dish} />
          ))}
        </div>
      )}
    </div>
  );
}
