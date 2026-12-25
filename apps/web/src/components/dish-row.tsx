"use client";

import { AlertCircle, Clock, Flame, Leaf, Loader2, Minus, Plus, Star } from "lucide-react";
import {
  formatAllergenLabel,
  formatInr,
  spiceLevelLabel,
  type DatasetDish,
  type DatasetRestaurant,
} from "@/lib/catalog-utils";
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
      <span>
        {spiceLevelLabel(clamped)} ({clamped}/5)
      </span>
    </span>
  );
}

export function DishRow({ restaurant, dish }: DishRowProps) {
  const { addItem, incrementItem, decrementItem, getItemQuantity, pendingDishId } = useCart();
  const quantity = getItemQuantity(dish.id);
  const isClosed = !restaurant.is_open;
  const isBusy = pendingDishId === dish.id;

  return (
    <article className="card-surface flex flex-col justify-between gap-4 rounded-2xl p-5 transition-colors hover:border-[var(--border-strong)] sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1 space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <VegTypeBadge vegType={dish.veg_type} />

          {dish.jain_friendly && (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
              <Leaf className="h-3 w-3" />
              Jain-friendly
            </span>
          )}

          <span className="rounded-md bg-[var(--bg-cream-deep)]/80 px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--ink-muted)]">
            {dish.id}
          </span>
        </div>

        <div>
          <h3 className="text-base font-bold text-[var(--ink-primary)] sm:text-lg">
            {dish.name}
          </h3>
          <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <span className="font-bold text-[var(--ink-primary)]">{formatInr(dish.price)}</span>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--ink-secondary)]">
              <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" />
              {dish.rating.toFixed(1)}
            </span>
            <span className="inline-flex items-center gap-1 text-xs text-[var(--ink-secondary)]">
              <Clock className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
              {dish.prep_minutes} min prep
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <SpiceMeter level={dish.spice_level} />

          {dish.allergens.length > 0 ? (
            dish.allergens.map((allergen) => (
              <span
                key={allergen}
                className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-900"
              >
                <AlertCircle className="h-3 w-3 text-amber-700" />
                {formatAllergenLabel(allergen)}
              </span>
            ))
          ) : (
            <span className="rounded-full border border-[var(--border-warm)] bg-[var(--bg-cream)] px-2.5 py-0.5 text-[11px] text-[var(--ink-muted)]">
              No listed allergens
            </span>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center justify-end sm:flex-col sm:items-end">
        {isClosed ? (
          <button
            type="button"
            disabled
            className="cursor-not-allowed rounded-full border border-stone-200 bg-stone-100 px-5 py-2 text-xs font-semibold text-stone-500"
          >
            Restaurant closed
          </button>
        ) : quantity > 0 ? (
          <div className="inline-flex items-center rounded-full border border-[var(--accent-orange)] bg-[var(--accent-orange-soft)] p-1 shadow-xs">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void decrementItem(dish.id)}
              aria-label={`Remove one ${dish.name}`}
              className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--accent-orange)] transition-colors hover:bg-white disabled:opacity-50"
            >
              <Minus className="h-4 w-4" />
            </button>
            <span className="min-w-8 text-center text-sm font-bold text-[var(--ink-primary)]">
              {isBusy ? <Loader2 className="mx-auto h-3.5 w-3.5 animate-spin" /> : quantity}
            </span>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void incrementItem(dish.id)}
              aria-label={`Add one more ${dish.name}`}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--accent-orange)] text-white transition-colors hover:bg-[var(--accent-orange-hover)] disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void addItem(restaurant, dish)}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--accent-orange)] bg-white px-5 py-2 text-sm font-semibold text-[var(--accent-orange)] shadow-xs transition-colors hover:bg-[var(--accent-orange)] hover:text-white disabled:opacity-60"
          >
            {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            Add
          </button>
        )}
      </div>
    </article>
  );
}
