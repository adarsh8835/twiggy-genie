import { Suspense } from "react";
import { getAllRestaurants, getCuisineSummaries } from "@/lib/catalog";
import { RestaurantsBrowser } from "./restaurants-browser";

export const metadata = {
  title: "Restaurants — Twiggy Genie",
  description:
    "Browse 120 official restaurants across Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, and Pune.",
};

export default function RestaurantsPage() {
  const restaurants = getAllRestaurants();
  const cuisines = getCuisineSummaries().map((c) => c.name);

  return (
    <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <header className="mb-8">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--accent-orange)]">
          Discovery · Official Dataset
        </p>
        <h1 className="font-display mt-1.5 text-3xl font-bold text-[var(--ink-primary)] sm:text-4xl">
          All Restaurants
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-[var(--ink-secondary)] sm:text-base">
          Filter by city, cuisine, price tier, or live open status. Click any restaurant to inspect its full 25-dish menu with allergens, spice levels, and Jain-friendly tags.
        </p>
      </header>

      <Suspense
        fallback={
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="h-80 animate-pulse rounded-3xl border border-[var(--border-warm)] bg-white"
              />
            ))}
          </div>
        }
      >
        <RestaurantsBrowser restaurants={restaurants} cuisines={cuisines} />
      </Suspense>
    </main>
  );
}
