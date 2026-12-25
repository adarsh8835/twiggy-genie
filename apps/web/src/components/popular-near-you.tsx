"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, MapPin } from "lucide-react";
import type { RestaurantDietaryMeta } from "@/lib/catalog";
import { DATASET_CITIES, type DatasetRestaurant } from "@/lib/catalog-utils";
import { RestaurantCard } from "./restaurant-card";

const SELECTED_CITY_KEY = "twiggy_genie_selected_city";

interface PopularNearYouProps {
  restaurants: DatasetRestaurant[];
  dietaryMetaMap: Record<string, RestaurantDietaryMeta>;
}

export function PopularNearYou({
  restaurants,
  dietaryMetaMap,
}: PopularNearYouProps) {
  const [selectedCity, setSelectedCity] = useState<string>("Bengaluru");

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(SELECTED_CITY_KEY);
      if (saved && (DATASET_CITIES as readonly string[]).includes(saved)) {
        setSelectedCity(saved);
      }
    } catch {
      // Ignore storage access errors in restricted browsers
    }
  }, []);

  function handleSelectCity(city: string) {
    setSelectedCity(city);
    try {
      sessionStorage.setItem(SELECTED_CITY_KEY, city);
    } catch {
      // Ignore storage access errors
    }
  }

  const topInCity = useMemo(() => {
    return restaurants
      .filter((r) => r.city === selectedCity && r.is_open)
      .sort((a, b) => b.rating - a.rating || a.name.localeCompare(b.name))
      .slice(0, 3);
  }, [restaurants, selectedCity]);

  const totalOpenInCity = useMemo(
    () => restaurants.filter((r) => r.city === selectedCity && r.is_open).length,
    [restaurants, selectedCity],
  );

  return (
    <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--accent-orange)]">
            Explore by city
          </p>
          <h2 className="font-display mt-1.5 text-2xl font-bold tracking-tight text-[var(--ink-primary)] sm:text-3xl">
            Popular in {selectedCity}
          </h2>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            {totalOpenInCity} top-rated kitchens open right now in {selectedCity}.
          </p>
        </div>

        <Link
          href={`/restaurants?city=${encodeURIComponent(selectedCity)}&open=true`}
          className="inline-flex shrink-0 items-center gap-1.5 text-sm font-semibold text-[var(--accent-orange)] transition-colors hover:text-[var(--accent-orange-hover)]"
        >
          See all in {selectedCity}
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>

      {/* City selector pills */}
      <div
        role="tablist"
        aria-label="Choose city to view popular restaurants"
        className="no-scrollbar mt-6 flex gap-2 overflow-x-auto pb-1"
      >
        {DATASET_CITIES.map((city) => {
          const active = city === selectedCity;
          return (
            <button
              key={city}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => handleSelectCity(city)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-semibold transition-colors ${
                active
                  ? "border-[var(--ink-primary)] bg-[var(--ink-primary)] text-white"
                  : "border-[var(--border-strong)] bg-white text-[var(--ink-secondary)] hover:border-[var(--accent-orange)] hover:text-[var(--accent-orange)]"
              }`}
            >
              <MapPin className="h-3.5 w-3.5" />
              {city}
            </button>
          );
        })}
      </div>

      <div className="mt-7 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {topInCity.map((restaurant) => (
          <RestaurantCard
            key={restaurant.id}
            restaurant={restaurant}
            meta={dietaryMetaMap[restaurant.id]}
          />
        ))}
      </div>
    </section>
  );
}
