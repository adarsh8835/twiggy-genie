"use client";

import Image from "next/image";
import { AlertCircle, Clock, Flame, Leaf, Loader2, Minus, Plus, Star } from "lucide-react";
import {
  formatAllergenLabel,
  spiceLevelLabel,
  type DatasetDish,
  type DatasetRestaurant,
} from "@/lib/catalog-utils";
import { getDishImageSrc } from "@/lib/dish-images";
import { DishPriceDisplay } from "./dish-price-display";
import { useCart } from "./cart-provider";

interface DishRowProps {
  restaurant: DatasetRestaurant;
  dish: DatasetDish;
}

function VegTypeBadge({ vegType }: { vegType: DatasetDish["veg_type"] }) {
  const config =
    vegType === "veg"
      ? {
          border: "border-green-700",
          dot: "bg-green-700",
          text: "text-green-800",
          label: "Veg",
        }
      : vegType === "egg"
        ? {
            border: "border-amber-700",
            dot: "bg-amber-700",
            text: "text-amber-800",
            label: "Egg",
          }
        : {
            border: "border-red-700",
            dot: "bg-red-700",
            text: "text-red-800",
            label: "Non-veg",
          };

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${config.text}`}>
      <span
        aria-hidden="true"
        className={`inline-flex h-4 w-4 items-center justify-center rounded-[4px] border-2 ${config.border}`}
      >
        <span className={`h-2 w-2 rounded-full ${config.dot}`} />
      </span>
      {config.label}
    </span>
  );
}

function SpiceMeter({ level }: { level: number }) {
  const clamped = Math.max(0, Math.min(5, level));
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-cream)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
      title={`Spice level ${clamped} out of 5`}
    >
      <span className="inline-flex items-center" aria-hidden="true">
        {clamped === 0 ? (
          <Flame className="h-3 w-3 text-stone-300" />
        ) : (
          Array.from({ length: clamped }).map((_, idx) => (
            <Flame
              key={idx}
              className={`-ml-0.5 h-3 w-3 first:ml-0 ${
                clamped >= 4 ? "fill-red-500 text-red-600" : "fill-orange-400 text-orange-500"
              }`}
            />
          ))
        )}
      </span>
      <span>{spiceLevelLabel(clamped)}</span>
    </span>
  );
}

export function DishRow({ restaurant, dish }: DishRowProps) {
  const { addItem, incrementItem, decrementItem, getItemQuantity, pendingDishId } = useCart();
  const quantity = getItemQuantity(dish.id);
  const isClosed = !restaurant.is_open;
  const isBusy = pendingDishId === dish.id;
  const thumbnailSrc = getDishImageSrc(dish.name, restaurant.cuisine);

  return (
    <article className="card-surface flex items-start gap-3.5 rounded-2xl p-4 transition-colors hover:border-[var(--border-strong)] sm:items-center sm:gap-5 sm:p-5">
      {/* Food thumbnail */}
      <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-[var(--bg-cream-deep)] sm:h-24 sm:w-24">
        <Image
          src={thumbnailSrc}
          alt={dish.name}
          fill
          sizes="96px"
          className={`object-cover ${isClosed ? "grayscale-[50%] brightness-95" : ""}`}
        />
      </div>

      {/* Dish details */}
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <VegTypeBadge vegType={dish.veg_type} />
          {dish.jain_friendly && (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
              <Leaf className="h-3 w-3" />
              Jain
            </span>
          )}
        </div>

        <div>
          <h3 className="text-sm font-bold leading-snug text-[var(--ink-primary)] sm:text-base">
            {dish.name}
          </h3>
          <div className="mt-1 flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs sm:text-sm">
            <DishPriceDisplay
              priceInr={dish.price}
              restaurantId={restaurant.id}
              restaurantCuisine={restaurant.cuisine}
              size="md"
              showCodeHint
            />
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--ink-secondary)] tabular-nums">
              <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" />
              {dish.rating.toFixed(1)}
            </span>
            <span className="inline-flex items-center gap-1 text-xs text-[var(--ink-muted)] tabular-nums">
              <Clock className="h-3.5 w-3.5" />
              {dish.prep_minutes} min
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <SpiceMeter level={dish.spice_level} />
          {dish.allergens.length > 0 ? (
            dish.allergens.map((allergen) => (
              <span
                key={allergen}
                className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-900"
              >
                <AlertCircle className="h-3 w-3 text-amber-700" />
                {formatAllergenLabel(allergen)}
              </span>
            ))
          ) : (
            <span className="rounded-full border border-[var(--border-warm)] bg-[var(--bg-cream)] px-2 py-0.5 text-[11px] text-[var(--ink-muted)]">
              No listed allergens
            </span>
          )}
        </div>

        {/* Mobile add button */}
        <div className="pt-1 sm:hidden">
          {isClosed ? (
            <button
              type="button"
              disabled
              className="cursor-not-allowed rounded-lg border border-stone-200 bg-stone-100 px-3.5 py-1.5 text-xs font-semibold text-stone-500"
            >
              Closed
            </button>
          ) : quantity > 0 ? (
            <div className="inline-flex items-center rounded-lg border border-[var(--accent-orange)] bg-[var(--accent-orange-soft)] p-0.5">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void decrementItem(dish.id)}
                aria-label={`Remove one ${dish.name}`}
                className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--accent-orange)] hover:bg-white disabled:opacity-50"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <span className="min-w-7 text-center text-xs font-bold text-[var(--ink-primary)] tabular-nums">
                {isBusy ? <Loader2 className="mx-auto h-3.5 w-3.5 animate-spin" /> : quantity}
              </span>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void incrementItem(dish.id)}
                aria-label={`Add one more ${dish.name}`}
                className="flex h-7 w-7 items-center justify-center rounded-md bg-[var(--accent-orange)] text-white hover:bg-[var(--accent-orange-hover)] disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void addItem(restaurant, dish)}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--accent-orange)] bg-white px-4 py-1.5 text-xs font-bold text-[var(--accent-orange)] transition-colors hover:bg-[var(--accent-orange)] hover:text-white disabled:opacity-60"
            >
              {isBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
              Add
            </button>
          )}
        </div>
      </div>

      {/* Desktop add button */}
      <div className="hidden shrink-0 items-center sm:flex">
        {isClosed ? (
          <button
            type="button"
            disabled
            className="cursor-not-allowed rounded-xl border border-stone-200 bg-stone-100 px-4 py-2 text-xs font-semibold text-stone-500"
          >
            Closed
          </button>
        ) : quantity > 0 ? (
          <div className="inline-flex items-center rounded-xl border border-[var(--accent-orange)] bg-[var(--accent-orange-soft)] p-1 shadow-xs">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void decrementItem(dish.id)}
              aria-label={`Remove one ${dish.name}`}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--accent-orange)] transition-colors hover:bg-white disabled:opacity-50"
            >
              <Minus className="h-4 w-4" />
            </button>
            <span className="min-w-8 text-center text-sm font-bold text-[var(--ink-primary)] tabular-nums">
              {isBusy ? <Loader2 className="mx-auto h-3.5 w-3.5 animate-spin" /> : quantity}
            </span>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void incrementItem(dish.id)}
              aria-label={`Add one more ${dish.name}`}
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--accent-orange)] text-white transition-colors hover:bg-[var(--accent-orange-hover)] disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void addItem(restaurant, dish)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--accent-orange)] bg-white px-5 py-2.5 text-sm font-bold text-[var(--accent-orange)] shadow-xs transition-colors hover:bg-[var(--accent-orange)] hover:text-white disabled:opacity-60"
          >
            {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            Add
          </button>
        )}
      </div>
    </article>
  );
}
