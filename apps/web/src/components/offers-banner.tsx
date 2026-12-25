"use client";

import { useState } from "react";
import { Check, Copy, Tag } from "lucide-react";
import { PROMOTIONS } from "@twiggy/shared";
import { formatInr } from "@/lib/catalog-utils";
import { useCart } from "./cart-provider";

export function OffersBanner() {
  const { items, applyPromoCode, openDrawer, isAuthenticated } = useCart();
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [applyingCode, setApplyingCode] = useState<string | null>(null);

  async function handleSelectOffer(code: string) {
    try {
      await navigator.clipboard?.writeText(code);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
    setCopiedCode(code);
    window.setTimeout(() => setCopiedCode((prev) => (prev === code ? null : prev)), 2500);

    if (isAuthenticated && items.length > 0) {
      setApplyingCode(code);
      try {
        await applyPromoCode(code);
        openDrawer();
      } finally {
        setApplyingCode(null);
      }
    }
  }

  return (
    <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8" aria-labelledby="offers-heading">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-[var(--accent-orange)]">
            <Tag className="h-3.5 w-3.5" />
            Current offers
          </p>
          <h2
            id="offers-heading"
            className="font-display mt-1 text-2xl font-bold tracking-tight text-[var(--ink-primary)] sm:text-3xl"
          >
            Offers verified at checkout
          </h2>
        </div>
        <p className="text-xs text-[var(--ink-muted)]">
          One offer per order · Applied automatically on eligibility
        </p>
      </div>

      <div className="no-scrollbar mt-5 flex gap-3.5 overflow-x-auto pb-2 lg:grid lg:grid-cols-5 lg:overflow-x-visible lg:pb-0">
        {PROMOTIONS.map((promo) => {
          const isCopied = copiedCode === promo.code;
          const isApplying = applyingCode === promo.code;
          return (
            <article
              key={promo.code}
              className="card-surface flex w-[250px] shrink-0 flex-col justify-between rounded-2xl border border-[var(--border-strong)] bg-white p-4 transition-colors hover:border-[var(--accent-orange)] lg:w-auto"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex rounded-lg bg-[var(--accent-orange-soft)] px-2.5 py-1 text-xs font-bold tracking-wide text-[var(--accent-orange)]">
                    {promo.shortLabel}
                  </span>
                  {promo.firstOrderOnly && (
                    <span className="rounded-full bg-[var(--bg-cream-deep)] px-2 py-0.5 text-[10px] font-semibold text-[var(--ink-secondary)]">
                      1st order
                    </span>
                  )}
                  {promo.cuisines && promo.cuisines.length > 0 && (
                    <span className="rounded-full bg-[var(--bg-cream-deep)] px-2 py-0.5 text-[10px] font-semibold text-[var(--ink-secondary)]">
                      {promo.cuisines[0]}
                    </span>
                  )}
                </div>

                <h3 className="mt-3 text-sm font-bold leading-snug text-[var(--ink-primary)]">
                  {promo.title}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
                  Min {formatInr(promo.minOrderInr)}
                  {promo.maxDiscountInr && promo.type === "PERCENT"
                    ? ` · Up to ${formatInr(promo.maxDiscountInr)}`
                    : ""}
                </p>
              </div>

              <div className="mt-4 flex items-center justify-between gap-2 border-t border-dashed border-[var(--border-strong)] pt-3">
                <span className="font-mono text-xs font-bold tracking-wider text-[var(--ink-primary)]">
                  {promo.code}
                </span>
                <button
                  type="button"
                  disabled={isApplying}
                  onClick={() => void handleSelectOffer(promo.code)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    isCopied
                      ? "bg-emerald-700 text-white"
                      : "bg-[var(--ink-primary)] text-white hover:bg-[var(--accent-orange)]"
                  } disabled:opacity-60`}
                >
                  {isCopied ? (
                    <>
                      <Check className="h-3 w-3" />
                      {items.length > 0 ? "Applied" : "Copied"}
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      {items.length > 0 ? "Apply" : "Copy"}
                    </>
                  )}
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
