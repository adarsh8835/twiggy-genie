"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  Minus,
  Plus,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Tag,
  Trash2,
  Wallet,
  X,
  XCircle,
} from "lucide-react";
import {
  DATASET_ALLERGENS,
  DATASET_CITIES,
  DIET_OPTIONS,
  HIGH_VALUE_ORDER_THRESHOLD_INR,
  PROMOTIONS,
  type DatasetAllergen,
  type DatasetCity,
  type DietOption,
} from "@twiggy/shared";
import { formatAllergenLabel, formatInr } from "@/lib/catalog-utils";
import { useCart } from "./cart-provider";

const LIFECYCLE_STEPS = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];

const STEP_LABELS: Record<string, string> = {
  PLACED: "Placed",
  ACCEPTED: "Accepted",
  PREPARING: "Preparing",
  OUT_FOR_DELIVERY: "On the way",
  DELIVERED: "Delivered",
};

export function CartDrawer() {
  const {
    authReady,
    isAuthenticated,
    profile,
    authBusy,
    startSession,
    signOut,
    restaurant,
    items,
    budgetInr,
    totals,
    cartLoading,
    pendingDishId,
    cartError,
    clearCartError,
    refreshCart,
    promoCode,
    appliedPromotion,
    promoError,
    applyPromoCode,
    removePromoCode,
    preview,
    activeOrder,
    checkoutBusy,
    generateOrderPreview,
    confirmOrder,
    clearPreview,
    trackOrder,
    cancelOrder,
    isDrawerOpen,
    pendingSwitch,
    pendingAdd,
    closeDrawer,
    confirmSwitchAndAdd,
    cancelSwitch,
    incrementItem,
    decrementItem,
    removeItem,
    clearCart,
  } = useCart();

  // Onboarding profile form state
  const [formCity, setFormCity] = useState<DatasetCity>("Bengaluru");
  const [formDiet, setFormDiet] = useState<DietOption>("veg");
  const [formBudget, setFormBudget] = useState<number>(500);
  const [formAllergens, setFormAllergens] = useState<DatasetAllergen[]>([]);

  // Checkout state
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [specialInstructions, setSpecialInstructions] = useState("");
  const [confirmHighValue, setConfirmHighValue] = useState(false);
  const [promoInput, setPromoInput] = useState("");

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

  useEffect(() => {
    setConfirmHighValue(false);
    if (preview?.deliveryAddress) {
      setDeliveryAddress((prev) => prev || preview.deliveryAddress || "");
    }
  }, [preview]);

  function toggleAllergen(item: DatasetAllergen) {
    setFormAllergens((prev) =>
      prev.includes(item) ? prev.filter((a) => a !== item) : [...prev, item],
    );
  }

  async function handleStartSession(e: React.FormEvent) {
    e.preventDefault();
    await startSession({
      city: formCity,
      diet: formDiet,
      budget: Math.max(1, Math.round(formBudget)),
      allergens: formAllergens,
    });
  }

  async function handlePreviewOrder() {
    clearCartError();
    await generateOrderPreview(deliveryAddress, specialInstructions);
  }

  async function handleConfirmOrder() {
    await confirmOrder({
      deliveryAddress,
      specialInstructions,
      confirmHighValue,
    });
  }

  const budgetPercent =
    budgetInr && budgetInr > 0
      ? Math.min(100, Math.round((totals.totalInr / budgetInr) * 100))
      : 0;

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
                Your Cart &amp; Checkout
              </h1>
              <p className="text-xs text-[var(--ink-muted)]">
                {!isAuthenticated
                  ? "Sign in with your dietary profile to order"
                  : totals.itemCount === 0
                    ? "No items added yet"
                    : `${totals.itemCount} item${totals.itemCount === 1 ? "" : "s"} · ${formatInr(totals.totalInr)}`}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            {isAuthenticated && (
              <button
                type="button"
                onClick={() => void refreshCart()}
                aria-label="Refresh cart from server"
                disabled={cartLoading}
                className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-cream-deep)]"
              >
                <RefreshCw className={`h-4 w-4 ${cartLoading ? "animate-spin" : ""}`} />
              </button>
            )}
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              aria-label="Close cart"
              className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-cream-deep)] hover:text-[var(--ink-primary)]"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          {cartError && (
            <div
              role="alert"
              className="mb-4 flex items-start justify-between gap-2 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-900"
            >
              <span className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
                <span>{cartError}</span>
              </span>
              <button
                type="button"
                onClick={clearCartError}
                aria-label="Dismiss error"
                className="text-red-700 hover:text-red-950"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {!authReady ? (
            <div className="flex flex-col items-center justify-center gap-2 py-12 text-sm text-[var(--ink-secondary)]">
              <Loader2 className="h-5 w-5 animate-spin text-[var(--accent-orange)]" />
              Checking your cart...
            </div>
          ) : !isAuthenticated ? (
            <div className="space-y-4">
              <div className="rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-cream)] p-4">
                <h2 className="font-display text-xl font-bold text-[var(--ink-primary)]">
                  Set your dietary profile
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
                  {pendingAdd
                    ? `To add ${pendingAdd.dish.name} from ${pendingAdd.restaurant.name} safely, choose your diet, allergens, and budget. Every item is checked on our server.`
                    : "Choose your city, diet, allergens, and budget to start ordering directly from any restaurant."}
                </p>
              </div>

              <form onSubmit={handleStartSession} className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                      City
                    </span>
                    <select
                      value={formCity}
                      onChange={(e) => setFormCity(e.target.value as DatasetCity)}
                      className="w-full rounded-xl border border-[var(--border-warm)] bg-white px-3 py-2 text-xs font-semibold focus:border-[var(--accent-orange)] focus:outline-none"
                    >
                      {DATASET_CITIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block">
                    <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                      Diet
                    </span>
                    <select
                      value={formDiet}
                      onChange={(e) => setFormDiet(e.target.value as DietOption)}
                      className="w-full rounded-xl border border-[var(--border-warm)] bg-white px-3 py-2 text-xs font-semibold capitalize focus:border-[var(--accent-orange)] focus:outline-none"
                    >
                      {DIET_OPTIONS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <label className="block">
                  <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                    Budget target (₹)
                  </span>
                  <input
                    type="number"
                    min={50}
                    max={1000000}
                    value={formBudget}
                    onChange={(e) => setFormBudget(Number(e.target.value))}
                    className="w-full rounded-xl border border-[var(--border-warm)] bg-white px-3 py-2 text-xs font-semibold focus:border-[var(--accent-orange)] focus:outline-none"
                  />
                </label>

                <div>
                  <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                    Allergens to block
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {DATASET_ALLERGENS.slice(0, 7).map((a) => {
                      const active = formAllergens.includes(a);
                      return (
                        <button
                          key={a}
                          type="button"
                          onClick={() => toggleAllergen(a)}
                          className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                            active
                              ? "border-[var(--accent-orange)] bg-[var(--accent-orange)] text-white"
                              : "border-[var(--border-warm)] bg-white text-[var(--ink-secondary)] hover:border-[var(--border-strong)]"
                          }`}
                        >
                          {formatAllergenLabel(a)}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={authBusy}
                  className="flex w-full items-center justify-center gap-2 rounded-full bg-[var(--accent-orange)] px-5 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[var(--accent-orange-hover)] disabled:opacity-60"
                >
                  {authBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                  {pendingAdd ? "Save Profile & Add Dish" : "Save Profile & Start Ordering"}
                </button>
                <p className="text-center text-[11px] text-[var(--ink-muted)]">
                  Dietary, allergen, pricing, and confirmation checks are enforced on our server.
                </p>
              </form>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Active profile summary */}
              {profile && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-cream)] px-3.5 py-2.5 text-xs">
                  <span className="text-[var(--ink-secondary)]">
                    <strong className="capitalize text-[var(--ink-primary)]">
                      {profile.diet ?? "Custom"}
                    </strong>
                    {profile.city ? ` · ${profile.city}` : ""}
                    {profile.budget ? ` · ${formatInr(profile.budget)}` : ""}
                    {profile.allergens.length > 0
                      ? ` · No ${profile.allergens.map(formatAllergenLabel).join(", ")}`
                      : ""}
                  </span>
                  <button
                    type="button"
                    onClick={signOut}
                    className="font-semibold text-[var(--accent-orange)] hover:underline"
                  >
                    Change
                  </button>
                </div>
              )}

              {/* Active order confirmation card */}
              {activeOrder && items.length === 0 && (
                <div className="rounded-2xl border-2 border-emerald-300 bg-emerald-50/70 p-4 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="inline-flex items-center gap-1.5 font-bold text-emerald-900">
                        <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                        Order {activeOrder.orderNumber}
                      </p>
                      <p className="mt-0.5 text-emerald-800">
                        {activeOrder.restaurant.name} · {formatInr(activeOrder.totalInr)} · ETA ~
                        {activeOrder.estimatedDeliveryMinutes} min
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void trackOrder(activeOrder.id)}
                      aria-label="Refresh order status"
                      disabled={checkoutBusy}
                      className="rounded-full p-1 text-emerald-800 hover:bg-emerald-100"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${checkoutBusy ? "animate-spin" : ""}`} />
                    </button>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {activeOrder.status === "CANCELLED" ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 text-[10px] font-bold text-red-800">
                        <XCircle className="h-3 w-3" />
                        CANCELLED
                      </span>
                    ) : (
                      LIFECYCLE_STEPS.map((step) => {
                        const cur = LIFECYCLE_STEPS.indexOf(activeOrder.status);
                        const idx = LIFECYCLE_STEPS.indexOf(step);
                        return (
                          <span
                            key={step}
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                              idx <= cur
                                ? "bg-emerald-700 text-white"
                                : "bg-white text-emerald-900/60"
                            }`}
                          >
                            {STEP_LABELS[step] ?? step}
                          </span>
                        );
                      })
                    )}
                  </div>

                  <div className="mt-3 flex flex-wrap gap-2">
                    <Link
                      href={`/orders?orderId=${encodeURIComponent(activeOrder.orderNumber)}`}
                      onClick={() => dialogRef.current?.close()}
                      className="inline-flex items-center gap-1 rounded-full bg-emerald-700 px-3 py-1.5 font-semibold text-white hover:bg-emerald-800"
                    >
                      Track Order
                    </Link>
                    {activeOrder.canCancel && (
                      <button
                        type="button"
                        disabled={checkoutBusy}
                        onClick={() =>
                          void cancelOrder(activeOrder.id, "Cancelled by customer")
                        }
                        className="rounded-full border border-red-200 bg-white px-3 py-1.5 font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60"
                      >
                        Cancel Order
                      </button>
                    )}
                  </div>
                </div>
              )}

              {items.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-8 text-center">
                  <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--bg-cream)] text-[var(--accent-orange)]">
                    <ShoppingBag className="h-7 w-7 stroke-[1.5]" />
                  </div>
                  <h2 className="font-display text-xl font-semibold text-[var(--ink-primary)]">
                    Your cart is empty
                  </h2>
                  <p className="mt-2 max-w-[260px] text-sm text-[var(--ink-secondary)]">
                    Browse 120 restaurants across 6 cities and add dishes to order directly with transparent pricing.
                  </p>
                  <div className="mt-5 flex flex-wrap justify-center gap-2">
                    <Link
                      href="/restaurants"
                      onClick={() => dialogRef.current?.close()}
                      className="inline-flex items-center justify-center rounded-full bg-[var(--accent-orange)] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[var(--accent-orange-hover)]"
                    >
                      Browse restaurants
                    </Link>
                    <Link
                      href="/orders"
                      onClick={() => dialogRef.current?.close()}
                      className="inline-flex items-center justify-center rounded-full border border-[var(--border-strong)] bg-white px-4 py-2.5 text-sm font-semibold text-[var(--ink-primary)] hover:border-[var(--accent-orange)]"
                    >
                      Track orders
                    </Link>
                  </div>
                </div>
              ) : (
                <>
                    {restaurant && (
                    <div className="flex items-center justify-between rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-cream)] px-4 py-3">
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent-orange)]">
                          {restaurant.city ?? "India"}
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
                        disabled={cartLoading}
                        onClick={() => void clearCart()}
                        className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:bg-white hover:text-red-700 disabled:opacity-60"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Clear
                      </button>
                    </div>
                  )}

                  {/* Budget status from server */}
                  {budgetInr !== null && budgetInr > 0 && (
                    <div className="rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-surface)] p-3.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--ink-primary)]">
                          <Wallet className="h-3.5 w-3.5 text-[var(--accent-orange)]" />
                          Spending budget
                        </span>
                        <span className="font-semibold text-[var(--ink-primary)]">
                          {formatInr(budgetInr)}
                        </span>
                      </div>
                      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-cream-deep)]">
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
                          ? `Over budget by ${formatInr(totals.totalInr - budgetInr)} (${formatInr(totals.totalInr)} / ${formatInr(budgetInr)}) — additional approval required`
                          : `${formatInr(totals.remainingBudgetInr)} remaining within your ${formatInr(budgetInr)} budget`}
                      </p>
                    </div>
                  )}

                  {totals.highValueThresholdExceeded && !preview && (
                    <div className="flex items-start gap-2.5 rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                      <p>
                        <strong className="font-semibold">
                          High-value order ({formatInr(totals.totalInr)} &gt;{" "}
                          {formatInr(HIGH_VALUE_ORDER_THRESHOLD_INR)}).
                        </strong>{" "}
                        Explicit additional approval is required before placing this order.
                      </p>
                    </div>
                  )}

                  {/* Server-persisted cart items */}
                  <ul className="divide-y divide-[var(--border-warm)]">
                    {items.map((item) => {
                      const isMutating = pendingDishId === item.dishId;
                      return (
                        <li
                          key={item.dishId}
                          className="flex items-start justify-between gap-3 py-3.5"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span
                                className={`inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[3px] border ${
                                  item.vegType === "VEG"
                                    ? "border-green-700"
                                    : item.vegType === "EGG"
                                      ? "border-amber-700"
                                      : "border-red-700"
                                }`}
                                title={item.vegType}
                              >
                                <span
                                  className={`h-1.5 w-1.5 rounded-full ${
                                    item.vegType === "VEG"
                                      ? "bg-green-700"
                                      : item.vegType === "EGG"
                                        ? "bg-amber-700"
                                        : "bg-red-700"
                                  }`}
                                />
                              </span>
                              <p className="truncate text-sm font-medium text-[var(--ink-primary)]">
                                {item.name}
                              </p>
                            </div>
                            <p className="mt-0.5 text-xs text-[var(--ink-muted)] tabular-nums">
                              {formatInr(item.unitPriceInr)} each
                              {item.isJainFriendly ? " · Jain-friendly" : ""}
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
                                disabled={isMutating}
                                onClick={() => void decrementItem(item.dishId)}
                                aria-label={`Decrease quantity of ${item.name}`}
                                className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--ink-primary)] hover:bg-[var(--bg-cream-deep)] disabled:opacity-50"
                              >
                                <Minus className="h-3.5 w-3.5" />
                              </button>
                              <span className="min-w-6 text-center text-xs font-semibold">
                                {isMutating ? (
                                  <Loader2 className="mx-auto h-3 w-3 animate-spin" />
                                ) : (
                                  item.quantity
                                )}
                              </span>
                              <button
                                type="button"
                                disabled={isMutating}
                                onClick={() => void incrementItem(item.dishId)}
                                aria-label={`Increase quantity of ${item.name}`}
                                className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--ink-primary)] hover:bg-[var(--bg-cream-deep)] disabled:opacity-50"
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </button>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-semibold text-[var(--ink-primary)]">
                                {formatInr(item.lineTotalInr)}
                              </span>
                              <button
                                type="button"
                                disabled={isMutating}
                                onClick={() => void removeItem(item.dishId)}
                                aria-label={`Remove ${item.name}`}
                                className="text-[var(--ink-muted)] hover:text-red-700 disabled:opacity-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>

                  {/* Promo Code Section (Backend Verified) */}
                  <div className="space-y-2.5 rounded-2xl border border-[var(--border-warm)] bg-white p-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--ink-primary)]">
                        <Tag className="h-3.5 w-3.5 text-[var(--accent-orange)]" />
                        Promo Code
                      </span>
                      {appliedPromotion && (
                        <button
                          type="button"
                          onClick={() => {
                            setPromoInput("");
                            void removePromoCode();
                          }}
                          className="text-[11px] font-semibold text-red-700 hover:underline"
                        >
                          Remove {appliedPromotion.code}
                        </button>
                      )}
                    </div>

                    {appliedPromotion && totals.discountInr > 0 ? (
                      <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
                        <div>
                          <p className="font-bold">{appliedPromotion.code} applied</p>
                          <p className="text-[11px] text-emerald-800">{appliedPromotion.title}</p>
                        </div>
                        <span className="font-bold tabular-nums">
                          -{formatInr(totals.discountInr)}
                        </span>
                      </div>
                    ) : (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void applyPromoCode(promoInput);
                        }}
                        className="flex gap-2"
                      >
                        <input
                          type="text"
                          value={promoInput}
                          onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                          placeholder="Enter code (e.g. SAVE50)"
                          aria-label="Promo code"
                          className="min-w-0 flex-1 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-cream)] px-3 py-2 font-mono text-xs uppercase focus:border-[var(--accent-orange)] focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={cartLoading || !promoInput.trim()}
                          className="shrink-0 rounded-xl bg-[var(--ink-primary)] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--accent-orange)] disabled:opacity-50"
                        >
                          Apply
                        </button>
                      </form>
                    )}

                    {promoError && (
                      <p role="alert" className="text-[11px] font-medium text-red-700">
                        {promoError}
                      </p>
                    )}

                    {!appliedPromotion && (
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {PROMOTIONS.slice(0, 4).map((p) => (
                          <button
                            key={p.code}
                            type="button"
                            onClick={() => {
                              setPromoInput(p.code);
                              void applyPromoCode(p.code);
                            }}
                            className="rounded-full border border-dashed border-[var(--border-strong)] bg-[var(--bg-cream)] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--ink-secondary)] transition-colors hover:border-[var(--accent-orange)] hover:text-[var(--accent-orange)]"
                          >
                            {p.code} · {p.shortLabel}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Delivery address & preview confirmation section */}
                  <div className="space-y-3 rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-cream)]/60 p-4">
                    <label className="block">
                      <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                        Delivery Address
                      </span>
                      <input
                        type="text"
                        value={deliveryAddress}
                        onChange={(e) => setDeliveryAddress(e.target.value)}
                        placeholder="Enter delivery address to confirm"
                        className="w-full rounded-xl border border-[var(--border-warm)] bg-white px-3 py-2 text-xs focus:border-[var(--accent-orange)] focus:outline-none"
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                        Instructions (optional)
                      </span>
                      <input
                        type="text"
                        value={specialInstructions}
                        onChange={(e) => setSpecialInstructions(e.target.value)}
                        placeholder="Gate code, cutlery note, etc."
                        className="w-full rounded-xl border border-[var(--border-warm)] bg-white px-3 py-2 text-xs focus:border-[var(--accent-orange)] focus:outline-none"
                      />
                    </label>

                    {preview && (
                      <div className="rounded-xl border-2 border-[var(--accent-orange)] bg-white p-3.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 font-bold text-[var(--ink-primary)]">
                            <ShieldCheck className="h-4 w-4 text-[var(--accent-orange)]" />
                            Order Preview Verified
                          </span>
                          <button
                            type="button"
                            onClick={clearPreview}
                            className="text-[11px] font-medium text-[var(--ink-muted)] hover:underline"
                          >
                            Edit
                          </button>
                        </div>
                        <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-[var(--ink-secondary)]">
                          <Clock className="h-3 w-3" />
                          ETA ~{preview.estimatedDeliveryMinutes ?? "—"} min · Expires{" "}
                          {new Date(preview.expiresAt).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </p>

                        {preview.requiresAdditionalConfirmation && (
                          <div className="mt-2.5 rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-amber-950">
                            <p className="font-semibold">Additional approval required</p>
                            <p className="mt-0.5 text-[11px]">
                              {preview.additionalConfirmationReason}
                            </p>
                            <label className="mt-2 flex cursor-pointer items-center gap-2 font-semibold">
                              <input
                                type="checkbox"
                                checked={confirmHighValue}
                                onChange={(e) => setConfirmHighValue(e.target.checked)}
                                className="accent-[var(--accent-orange)]"
                              />
                              I explicitly approve this {formatInr(preview.totalInr)} order
                            </label>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {isAuthenticated && items.length > 0 && (
          <div className="border-t border-[var(--border-warm)] bg-[var(--bg-cream)] px-6 py-4">
            <dl className="space-y-1.5 text-sm">
              <div className="flex justify-between text-[var(--ink-secondary)]">
                <dt>Item subtotal</dt>
                <dd className="font-medium text-[var(--ink-primary)] tabular-nums">
                  {formatInr(totals.subtotalInr)}
                </dd>
              </div>
              {totals.discountInr > 0 && (
                <div className="flex justify-between text-xs font-semibold text-emerald-700">
                  <dt>Discount {promoCode ? `(${promoCode})` : ""}</dt>
                  <dd className="tabular-nums">-{formatInr(totals.discountInr)}</dd>
                </div>
              )}
              <div className="flex justify-between text-xs text-[var(--ink-secondary)]">
                <dt>Delivery fee</dt>
                <dd className="tabular-nums">
                  {totals.deliveryFeeInr === 0 ? "Free" : formatInr(totals.deliveryFeeInr)}
                </dd>
              </div>
              <div className="flex justify-between text-xs text-[var(--ink-secondary)]">
                <dt>Taxes</dt>
                <dd className="tabular-nums">{formatInr(totals.taxInr)}</dd>
              </div>
              <div className="flex justify-between border-t border-[var(--border-strong)] pt-2 text-base font-bold text-[var(--ink-primary)]">
                <dt>Total</dt>
                <dd className="tabular-nums">{formatInr(totals.totalInr)}</dd>
              </div>
            </dl>

            {preview ? (
              <button
                type="button"
                disabled={checkoutBusy}
                onClick={() => void handleConfirmOrder()}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-full bg-[var(--accent-orange)] px-5 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[var(--accent-orange-hover)] disabled:opacity-60"
              >
                {checkoutBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" />
                )}
                Confirm &amp; Place Order ({formatInr(preview.totalInr)})
              </button>
            ) : (
              <button
                type="button"
                disabled={checkoutBusy}
                onClick={() => void handlePreviewOrder()}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-full bg-[var(--ink-primary)] px-5 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[var(--accent-orange)] disabled:opacity-60"
              >
                {checkoutBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ShieldCheck className="h-4 w-4" />
                )}
                Preview Order
              </button>
            )}
            <p className="mt-2 text-center text-[11px] leading-relaxed text-[var(--ink-muted)]">
              All prices and totals are verified at checkout. No order is placed until you confirm.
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
          Your cart currently has items from{" "}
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
            onClick={() => void confirmSwitchAndAdd()}
            className="rounded-full bg-[var(--accent-orange)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--accent-orange-hover)]"
          >
            Replace cart
          </button>
        </div>
      </dialog>
    </>
  );
}
