import Link from "next/link";
import { Clock, Leaf, MapPin, Star } from "lucide-react";
import type { RestaurantDietaryMeta } from "@/lib/catalog";
import {
  formatInr,
  formatPriceBand,
  priceBandLabel,
  type DatasetRestaurant,
} from "@/lib/catalog-utils";
import { CuisineVisual } from "./cuisine-visual";

interface RestaurantCardProps {
  restaurant: DatasetRestaurant;
  meta?: RestaurantDietaryMeta;
  priority?: boolean;
}

export function RestaurantCard({
  restaurant,
  meta,
  priority = false,
}: RestaurantCardProps) {
  return (
    <Link
      href={`/restaurants/${restaurant.id}`}
      className="card-surface card-lift group flex flex-col overflow-hidden rounded-2xl"
    >
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-[var(--bg-cream-deep)]">
        <CuisineVisual
          restaurantId={restaurant.id}
          cuisine={restaurant.cuisine}
          alt={`${restaurant.name} — ${restaurant.cuisine}`}
          priority={priority}
          className={`object-cover transition-transform duration-500 ease-out group-hover:scale-105 ${
            restaurant.is_open ? "" : "grayscale-[65%] brightness-90"
          }`}
        />

        <div className="absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3">
          <span className="rounded-full bg-[var(--ink-primary)]/75 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-xs">
            {restaurant.cuisine}
          </span>

          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold shadow-xs backdrop-blur-xs ${
              restaurant.is_open
                ? "bg-emerald-700/95 text-white"
                : "bg-stone-900/90 text-stone-100"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                restaurant.is_open ? "bg-emerald-200" : "bg-red-400"
              }`}
            />
            {restaurant.is_open ? "Open" : "Closed"}
          </span>
        </div>

        <div className="absolute bottom-3 right-3">
          <span className="inline-flex items-center gap-1 rounded-lg bg-white/95 px-2 py-1 text-xs font-bold text-[var(--ink-primary)] shadow-sm tabular-nums">
            <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" />
            {restaurant.rating.toFixed(1)}
          </span>
        </div>
      </div>

      <div className="flex flex-1 flex-col p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <h3 className="font-display text-lg font-bold leading-snug text-[var(--ink-primary)] transition-colors group-hover:text-[var(--accent-orange)]">
            {restaurant.name}
          </h3>
          <span
            title={priceBandLabel(restaurant.price_band)}
            className="shrink-0 rounded-md bg-[var(--bg-cream)] px-2 py-0.5 text-xs font-bold text-[var(--accent-orange)]"
          >
            {formatPriceBand(restaurant.price_band)}
          </span>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--ink-secondary)]">
          <span className="inline-flex items-center gap-1">
            <MapPin className="h-3.5 w-3.5 text-[var(--accent-orange)]" />
            {restaurant.city}
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
            {meta && meta.minPrepMinutes > 0
              ? `From ${meta.minPrepMinutes} min prep`
              : restaurant.open_hours}
          </span>
        </div>

        <div className="mt-4 flex flex-1 flex-col justify-end">
          <div className="flex items-center justify-between gap-2 border-t border-[var(--border-warm)]/80 pt-3.5 text-xs">
          <div className="flex flex-wrap items-center gap-2 text-[var(--ink-muted)]">
            {meta && meta.minPrice > 0 ? (
              <span className="tabular-nums">From {formatInr(meta.minPrice)}</span>
            ) : (
              <span>{restaurant.open_hours}</span>
            )}
            {meta?.hasJain && (
              <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
                <Leaf className="h-3 w-3" />
                Jain options
              </span>
            )}
          </div>
          <span className="shrink-0 font-semibold text-[var(--accent-orange)] group-hover:underline">
            View menu →
          </span>
          </div>
        </div>
      </div>
    </Link>
  );
}
