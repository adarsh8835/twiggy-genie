import { getBestDishOfferPreview } from "@twiggy/shared";
import { formatInr } from "@/lib/catalog-utils";

interface DishPriceDisplayProps {
  priceInr: number;
  restaurantId?: string | null;
  restaurantCuisine?: string | null;
  size?: "sm" | "md";
  showCodeHint?: boolean;
}

/**
 * Displays a dish's authentic dataset price alongside a real, backend-redeemable
 * offer calculated through the shared `@twiggy/shared` promotions engine.
 * Never displays a strikethrough price unless a universal promo actually applies.
 */
export function DishPriceDisplay({
  priceInr,
  restaurantId,
  restaurantCuisine,
  size = "sm",
  showCodeHint = false,
}: DishPriceDisplayProps) {
  const offer = getBestDishOfferPreview({
    priceInr,
    restaurantId,
    restaurantCuisine,
  });

  const mainText = size === "md" ? "text-sm sm:text-base" : "text-sm";
  const strikeText = size === "md" ? "text-xs sm:text-sm" : "text-xs";

  if (!offer) {
    return (
      <span className={`${mainText} font-bold text-[var(--ink-primary)] tabular-nums`}>
        {formatInr(priceInr)}
      </span>
    );
  }

  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
      <span className={`${mainText} font-bold text-[var(--ink-primary)] tabular-nums`}>
        {formatInr(offer.discountedPriceInr)}
      </span>
      <span
        className={`${strikeText} font-medium text-[var(--ink-muted)] line-through tabular-nums`}
      >
        {formatInr(offer.originalPriceInr)}
      </span>
      <span
        title={`Use code ${offer.promoCode} at checkout`}
        className="inline-flex items-center rounded-md bg-[var(--accent-orange-soft)] px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-[var(--accent-orange)]"
      >
        {offer.badgeLabel}
        {showCodeHint ? ` · ${offer.promoCode}` : ""}
      </span>
    </span>
  );
}
