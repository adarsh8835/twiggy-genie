"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Lock,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import {
  HIGH_VALUE_CONFIRMATION_THRESHOLD_INR,
  formatAllergenLabel,
  formatInr,
} from "@/lib/catalog-utils";
import { useCart } from "./cart-provider";

const BUDGET_PRESETS = [300, 500, 800, 1500, 2500];

export function CartDrawer() {
  const {
    restaurant,
    items,
    budgetInr,
    totals,
    isDrawerOpen,
    pendingSwitch,
    closeDrawer,
    setBudgetInr,
    incrementItem,
    decrementItem,
    removeItem,
    clearCart,
    confirmSwitchAndAdd,
    cancelSwitch,
  } = useCart();

  const dialogRef = useRef<HTMLDialogElement>(null);
  const switchDialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isDrawerOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isDrawerOpen && dialog.open) {
      dialog.close();
    }
  }, [isDrawerOpen]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handleClose = () => {
      closeDrawer();
    };
    dialog.addEventListener("close", handleClose);

    // Progressive enhancement click-outside light dismiss (for Safari where closedby is unsupported)
    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        dialog.close();
      }
      pressedOutside = false;
    };
    dialog.addEventListener("pointerdown", onPointerDown);
    dialog.addEventListener("pointerup", onPointerUp);

    return () => {
      dialog.removeEventListener("close", handleClose);
      dialog.removeEventListener("pointerdown", onPointerDown);
      dialog.removeEventListener("pointerup", onPointerUp);
    };
  }, [closeDrawer]);

  useEffect(() => {
    const dialog = switchDialogRef.current;
    if (!dialog) return;
    if (pendingSwitch && !dialog.open) {
      dialog.showModal();
    } else if (!pendingSwitch && dialog.open) {
      dialog.close();
    }
  }, [pendingSwitch]);

  const budgetPercent =
    budgetInr > 0 ? Math.min(100, Math.round((totals.subtotalInr / budgetInr) * 100)) : 0;

  return (
    <>
      <dialog
        ref={dialogRef}
        aria-labelledby="cart-drawer-title"
        className="cart-dialog"
      >
        <div className="flex items-center justify-between border-b border-[var(--border-warm)] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-orange-soft)] text-[var(--accent-orange)]">
              <ShoppingBag className="h-4.5 w-4.5" />
            </div>
            <div>
              <h1 id="cart-drawer-title" className="text-base font-semibold text-[var(--ink-primary)]">
                Your Preview Cart
              </h1>
              <p className="text-xs text-[var(--ink-muted)]">
                {totals.itemCount === 0
                  ? "No items added yet"
                  : `${totals.itemCount} item${totals.itemCount === 1 ? "" : "s"}`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close cart"
            className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-cream-deep)] hover:text-[var(--ink-primary)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          {items.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center py-12 text-center">
              <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-[var(--bg-cream)] text-[var(--accent-orange)]">
                <ShoppingBag className="h-8 w-8 stroke-[1.5]" />
              </div>
              <h2 className="font-display text-xl font-semibold text-[var(--ink-primary)]">
                Your plate is empty
              </h2>
              <p className="mt-2 max-w-[260px] text-sm text-[var(--ink-secondary)]">
                Explore 120 restaurants across 6 cities and add dishes to preview your meal and track your budget.
              </p>
              <Link
                href="/restaurants"
                onClick={() => dialogRef.current?.close()}
                className="mt-6 inline-flex items-center justify-center rounded-full bg-[var(--accent-orange)] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[var(--accent-orange-hover)]"
              >
                Browse restaurants
              </Link>
            </div>
          ) : (
            <div className="space-y-5">
              {restaurant && (
                <div className="flex items-center justify-between rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-cream)] px-4 py-3">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent-orange)]">
                      {restaurant.id} · {restaurant.city}
                    </p>
                    <Link
                      href={`/restaurants/${restaurant.id}`}
                      onClick={() => dialogRef.current?.close()}
                      className="text-sm font-semibold text-[var(--ink-primary)] hover:text-[var(--accent-orange)]"
                    >
                      {restaurant.name}
                    </Link>
                  </div>
                  <button
                    type="button"
                    onClick={clearCart}
                    className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:bg-white hover:text-red-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Clear
                  </button>
                </div>
              )}

              {/* Budget visibility panel */}
              <div className="rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-surface)] p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-primary)]">
                    <Wallet className="h-3.5 w-3.5 text-[var(--accent-orange)]" />
                    Personal budget target
                  </span>
                  <label className="inline-flex items-center gap-1 text-xs font-medium text-[var(--ink-secondary)]">
                    ₹
                    <input
                      type="number"
                      min={0}
                      max={50000}
                      step={50}
                      value={budgetInr}
                      onChange={(e) => setBudgetInr(Number(e.target.value))}
                      aria-label="Personal budget in rupees"
                      className="w-20 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-cream)] px-2 py-1 text-right text-xs font-semibold text-[var(--ink-primary)]"
                    />
                  </label>
                </div>

                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {BUDGET_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setBudgetInr(preset)}
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                        budgetInr === preset
                          ? "bg-[var(--ink-primary)] text-white"
                          : "bg-[var(--bg-cream)] text-[var(--ink-secondary)] hover:bg-[var(--bg-cream-deep)]"
                      }`}
                    >
                      {formatInr(preset)}
                    </button>
                  ))}
                </div>

                {budgetInr > 0 && (
                  <div className="mt-3">
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-cream-deep)]">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          totals.budgetExceeded ? "bg-red-600" : "bg-[var(--accent-orange)]"
                        }`}
                        style={{ width: `${budgetPercent}%` }}
                      />
                    </div>
                    <p
                      className={`mt-1.5 text-xs ${
                        totals.budgetExceeded
                          ? "font-medium text-red-700"
                          : "text-[var(--ink-secondary)]"
                      }`}
                    >
                      {totals.budgetExceeded
                        ? `Over budget by ${formatInr(totals.subtotalInr - budgetInr)} (${formatInr(totals.subtotalInr)} / ${formatInr(budgetInr)})`
                        : `${formatInr(totals.remainingBudgetInr)} remaining within your ${formatInr(budgetInr)} target`}
                    </p>
                  </div>
                )}
              </div>

              {totals.highValueThresholdExceeded && (
                <div className="flex items-start gap-2.5 rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                  <p>
                    <strong className="font-semibold">
                      High-value order ({formatInr(totals.subtotalInr)} &gt; {formatInr(HIGH_VALUE_CONFIRMATION_THRESHOLD_INR)}).
                    </strong>{" "}
                    In Phase 8, our backend will enforce an explicit second confirmation before any order above ₹2,000 can be placed.
                  </p>
                </div>
              )}

              {/* Cart items */}
              <ul className="divide-y divide-[var(--border-warm)]">
                {items.map((item) => (
                  <li key={item.dishId} className="flex items-start justify-between gap-3 py-3.5">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[3px] border ${
                            item.vegType === "veg"
                              ? "border-green-700"
                              : item.vegType === "egg"
                                ? "border-amber-700"
                                : "border-red-700"
                          }`}
                          title={item.vegType}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              item.vegType === "veg"
                                ? "bg-green-700"
                                : item.vegType === "egg"
                                  ? "bg-amber-700"
                                  : "bg-red-700"
                            }`}
                          />
                        </span>
                        <p className="truncate text-sm font-medium text-[var(--ink-primary)]">
                          {item.name}
                        </p>
                      </div>
                      <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                        {item.dishId} · {formatInr(item.price)} each
                        {item.jainFriendly ? " · Jain" : ""}
                      </p>
                      {item.allergens.length > 0 && (
                        <p className="mt-1 text-[11px] font-medium text-amber-800">
                          Contains: {item.allergens.map(formatAllergenLabel).join(", ")}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-col items-end gap-2">
                      <div className="inline-flex items-center rounded-full border border-[var(--border-strong)] bg-[var(--bg-cream)]">
                        <button
                          type="button"
                          onClick={() => decrementItem(item.dishId)}
                          aria-label={`Decrease quantity of ${item.name}`}
                          className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--ink-primary)] hover:bg-[var(--bg-cream-deep)]"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="min-w-6 text-center text-xs font-semibold">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => incrementItem(item.dishId)}
                          aria-label={`Increase quantity of ${item.name}`}
                          className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--ink-primary)] hover:bg-[var(--bg-cream-deep)]"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-[var(--ink-primary)]">
                          {formatInr(item.price * item.quantity)}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeItem(item.dishId)}
                          aria-label={`Remove ${item.name}`}
                          className="text-[var(--ink-muted)] hover:text-red-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {items.length > 0 && (
          <div className="border-t border-[var(--border-warm)] bg-[var(--bg-cream)] px-6 py-4">
            <dl className="space-y-1.5 text-sm">
              <div className="flex justify-between text-[var(--ink-secondary)]">
                <dt>Item subtotal</dt>
                <dd className="font-medium text-[var(--ink-primary)]">
                  {formatInr(totals.subtotalInr)}
                </dd>
              </div>
              <div className="flex justify-between text-xs text-[var(--ink-muted)]">
                <dt>Delivery fee & taxes</dt>
                <dd>Calculated at checkout (Phase 5)</dd>
              </div>
              <div className="flex justify-between border-t border-[var(--border-strong)] pt-2 text-base font-bold text-[var(--ink-primary)]">
                <dt>Estimated Total</dt>
                <dd>{formatInr(totals.subtotalInr)}</dd>
              </div>
            </dl>

            <button
              type="button"
              disabled
              className="mt-4 flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-full bg-[var(--ink-primary)]/80 px-5 py-3 text-sm font-semibold text-white"
            >
              <Lock className="h-4 w-4" />
              Order placement unlocks in Phase 5–8
            </button>
            <p className="mt-2 text-center text-[11px] leading-relaxed text-[var(--ink-muted)]">
              Preview cart only — no order has been placed. Real checkout requires backend dietary checks, allergen validation, and single-use confirmation IDs.
            </p>
          </div>
        )}
      </dialog>

      {/* Single-restaurant cart switch confirmation modal */}
      <dialog
        ref={switchDialogRef}
        aria-labelledby="switch-cart-title"
        onClose={cancelSwitch}
        className="m-auto w-[min(92vw,420px)] rounded-3xl border border-[var(--border-warm)] bg-white p-6 shadow-2xl backdrop:bg-black/40"
      >
        <h1 id="switch-cart-title" className="font-display text-xl font-semibold text-[var(--ink-primary)]">
          Start a new cart?
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
          Your preview cart currently has items from{" "}
          <strong className="text-[var(--ink-primary)]">{restaurant?.name}</strong>. Would you like to replace them with{" "}
          <strong className="text-[var(--ink-primary)]">{pendingSwitch?.dish.name}</strong> from{" "}
          <strong className="text-[var(--ink-primary)]">{pendingSwitch?.restaurant.name}</strong>?
        </p>
        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            autoFocus
            onClick={cancelSwitch}
            className="rounded-full border border-[var(--border-strong)] px-4 py-2 text-sm font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-cream)]"
          >
            Keep current cart
          </button>
          <button
            type="button"
            onClick={confirmSwitchAndAdd}
            className="rounded-full bg-[var(--accent-orange)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--accent-orange-hover)]"
          >
            Replace cart
          </button>
        </div>
      </dialog>
    </>
  );
}
