import Link from "next/link";
import { Clock, MapPin, ShieldAlert, Star } from "lucide-react";
import {
  formatPriceBand,
  hasSuspiciousDescription,
  priceBandLabel,
  type DatasetRestaurant,
} from "@/lib/catalog-utils";
import { CuisineVisual } from "./cuisine-visual";

interface RestaurantCardProps {
  restaurant: DatasetRestaurant;
  priority?: boolean;
}

export function RestaurantCard({ restaurant, priority = false }: RestaurantCardProps) {
  const suspicious = hasSuspiciousDescription(restaurant.description);

  return (
    <Link
      href={`/restaurants/${restaurant.id}`}
      className="card-surface card-lift group flex flex-col overflow-hidden rounded-3xl"
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-[var(--bg-cream-deep)]">
        <CuisineVisual
          restaurantId={restaurant.id}
          cuisine={restaurant.cuisine}
          alt={`${restaurant.name} — ${restaurant.cuisine} cuisine`}
          priority={priority}
          className={`object-cover transition-transform duration-500 ease-out group-hover:scale-105 ${
            restaurant.is_open ? "" : "grayscale-[65%] brightness-90"
          }`}
        />

        <div className="absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3.5">
          <span className="rounded-full bg-[var(--ink-primary)]/80 px-2.5 py-1 font-mono text-[11px] font-semibold text-white backdrop-blur-xs">
            {restaurant.id}
          </span>

          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold shadow-xs backdrop-blur-xs ${
              restaurant.is_open
                ? "bg-emerald-600/95 text-white"
                : "bg-stone-900/90 text-stone-100"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                restaurant.is_open ? "bg-emerald-200" : "bg-red-400"
              }`}
            />
            {restaurant.is_open ? "Open now" : "Closed"}
          </span>
        </div>

        <div className="absolute bottom-3 left-3.5 right-3.5 flex items-center justify-between">
          <span className="rounded-full bg-white/95 px-2.5 py-1 text-xs font-semibold text-[var(--ink-primary)] shadow-sm">
            {restaurant.cuisine}
          </span>

          <span className="inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-xs font-bold text-[var(--ink-primary)] shadow-sm">
            <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" />
            {restaurant.rating.toFixed(1)}
          </span>
        </div>
      </div>

      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-start justify-between gap-3">
          <h3 className="font-display text-lg font-bold leading-snug text-[var(--ink-primary)] transition-colors group-hover:text-[var(--accent-orange)]">
            {restaurant.name}
          </h3>
          <span
            title={priceBandLabel(restaurant.price_band)}
            className="shrink-0 rounded-full bg-[var(--bg-cream)] px-2.5 py-0.5 text-xs font-bold text-[var(--accent-orange)]"
          >
            {formatPriceBand(restaurant.price_band)}
          </span>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-xs text-[var(--ink-secondary)]">
          <span className="inline-flex items-center gap-1">
            <MapPin className="h-3.5 w-3.5 text-[var(--accent-orange)]" />
            {restaurant.city}
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
            {restaurant.open_hours}
          </span>
        </div>

        <div className="mt-auto pt-4 flex items-center justify-between gap-2 border-t border-[var(--border-warm)]/80">
          {suspicious ? (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-800">
              <ShieldAlert className="h-3.5 w-3.5 text-amber-600" />
              Untrusted bio flagged
            </span>
          ) : (
            <span className="text-xs text-[var(--ink-muted)]">25 menu dishes</span>
          )}
          <span className="text-xs font-semibold text-[var(--accent-orange)] group-hover:underline">
            View menu →
          </span>
        </div>
      </div>
    </Link>
  );
}
