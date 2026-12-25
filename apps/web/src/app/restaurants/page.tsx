import { Suspense } from "react";
import {
  getAllRestaurants,
  getCuisineSummaries,
  getRestaurantDietaryMetaMap,
} from "@/lib/catalog";
import { RestaurantsBrowser } from "./restaurants-browser";

export const metadata = {
  title: "Restaurants — Twiggy Genie",
  description:
    "Discover 120 restaurants across Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, and Pune.",
};

export default function RestaurantsPage() {
  const restaurants = getAllRestaurants();
  const cuisines = getCuisineSummaries().map((c) => c.name);
  const dietaryMetaMap = getRestaurantDietaryMetaMap();

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
      <header className="mb-7">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--accent-orange)]">
          Order food online
        </p>
        <h1 className="font-display mt-1.5 text-3xl font-bold tracking-tight text-[var(--ink-primary)] sm:text-4xl">
          Restaurants near you
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-[var(--ink-secondary)] sm:text-base">
          Browse by city, cuisine, dietary preference, price tier, or kitchens open right now.
        </p>
      </header>

      <Suspense
        fallback={
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="h-72 animate-pulse rounded-2xl border border-[var(--border-warm)] bg-white"
              />
            ))}
          </div>
        }
      >
        <RestaurantsBrowser
          restaurants={restaurants}
          cuisines={cuisines}
          dietaryMetaMap={dietaryMetaMap}
        />
      </Suspense>
    </main>
  );
}
