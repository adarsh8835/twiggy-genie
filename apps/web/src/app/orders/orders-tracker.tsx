"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  Clock,
  Loader2,
  Package,
  RefreshCw,
  Search,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { useCart } from "@/components/cart-provider";
import { formatInr } from "@/lib/catalog-utils";

const LIFECYCLE_STEPS = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];

const STEP_LABELS: Record<string, string> = {
  PLACED: "Placed",
  ACCEPTED: "Accepted",
  PREPARING: "Preparing",
  OUT_FOR_DELIVERY: "Out for delivery",
  DELIVERED: "Delivered",
};

export function OrdersTracker() {
  const searchParams = useSearchParams();
  const initialQuery = searchParams.get("orderId") ?? "";

  const {
    authReady,
    isAuthenticated,
    activeOrder,
    recentOrders,
    checkoutBusy,
    cartError,
    clearCartError,
    trackOrder,
    cancelOrder,
    openDrawer,
  } = useCart();

  const [lookupId, setLookupId] = useState(initialQuery);
  const [cancelReason, setCancelReason] = useState("");
  const [autoLoaded, setAutoLoaded] = useState(false);

  useEffect(() => {
    if (!authReady || !isAuthenticated || autoLoaded) return;
    const target = initialQuery.trim() || recentOrders[0]?.id;
    if (target) {
      setAutoLoaded(true);
      setLookupId(initialQuery.trim() || recentOrders[0]?.orderNumber || target);
      void trackOrder(target);
    }
  }, [authReady, isAuthenticated, autoLoaded, initialQuery, recentOrders, trackOrder]);

  async function handleLookup(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = lookupId.trim();
    if (!trimmed) return;
    clearCartError();
    await trackOrder(trimmed);
  }

  async function handleCancel() {
    if (!activeOrder) return;
    await cancelOrder(
      activeOrder.id,
      cancelReason.trim() || "Cancelled by customer from orders page",
    );
    setCancelReason("");
  }

  if (!authReady) {
    return (
      <div className="card-surface flex items-center justify-center gap-2 rounded-3xl p-10 text-sm text-[var(--ink-secondary)]">
        <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-orange)]" />
        Loading your session...
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="card-surface rounded-3xl p-8 text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-orange-soft)] text-[var(--accent-orange)]">
          <ShieldCheck className="h-6 w-6" />
        </div>
        <h2 className="font-display text-2xl font-bold text-[var(--ink-primary)]">
          Sign in to track your orders
        </h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-[var(--ink-secondary)]">
          Your order history and live tracking are private to your account session. Set your dietary profile to place an order or check an existing one.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={openDrawer}
            className="rounded-full bg-[var(--accent-orange)] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[var(--accent-orange-hover)]"
          >
            Set Profile / Open Cart
          </button>
          <Link
            href="/restaurants"
            className="rounded-full border border-[var(--border-strong)] bg-white px-5 py-2.5 text-sm font-semibold text-[var(--ink-primary)] hover:border-[var(--accent-orange)]"
          >
            Explore Restaurants
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <form onSubmit={handleLookup} className="card-surface flex flex-col gap-3 rounded-3xl p-5 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--accent-orange)]" />
          <input
            type="text"
            value={lookupId}
            onChange={(e) => setLookupId(e.target.value)}
            placeholder="Enter order number (e.g. TG-20261225-...)"
            aria-label="Order ID or order number"
            className="w-full rounded-full border border-[var(--border-strong)] bg-[var(--bg-cream)] py-2.5 pl-10 pr-4 text-sm focus:border-[var(--accent-orange)] focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={checkoutBusy || !lookupId.trim()}
          className="inline-flex items-center justify-center gap-2 rounded-full bg-[var(--accent-orange)] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[var(--accent-orange-hover)] disabled:opacity-60"
        >
          {checkoutBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
          Track Order
        </button>
      </form>

      {cartError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
          <span>{cartError}</span>
        </div>
      )}

      {activeOrder ? (
        <section className="card-surface rounded-3xl p-6 sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-warm)] pb-5">
            <div>
              <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--accent-orange)]">
                Order {activeOrder.orderNumber}
              </p>
              <h2 className="font-display mt-1 text-2xl font-bold text-[var(--ink-primary)]">
                {activeOrder.restaurant.name}
              </h2>
              <p className="mt-1 flex flex-wrap items-center gap-3 text-xs text-[var(--ink-secondary)]">
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" />
                  ETA ~{activeOrder.estimatedDeliveryMinutes} min
                </span>
                <span>Placed {new Date(activeOrder.placedAt).toLocaleString()}</span>
              </p>
            </div>
            <button
              type="button"
              disabled={checkoutBusy}
              onClick={() => void trackOrder(activeOrder.id)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-white px-4 py-2 text-xs font-semibold text-[var(--ink-primary)] hover:border-[var(--accent-orange)]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${checkoutBusy ? "animate-spin" : ""}`} />
              Refresh Status
            </button>
          </div>

          <div className="my-6 flex flex-wrap gap-2">
            {activeOrder.status === "CANCELLED" ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-red-100 px-3.5 py-1.5 text-xs font-bold text-red-800">
                <XCircle className="h-4 w-4" />
                CANCELLED
              </span>
            ) : (
              LIFECYCLE_STEPS.map((step) => {
                const cur = LIFECYCLE_STEPS.indexOf(activeOrder.status);
                const idx = LIFECYCLE_STEPS.indexOf(step);
                return (
                  <span
                    key={step}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ${
                      idx <= cur
                        ? "bg-[var(--accent-orange)] text-white"
                        : "bg-[var(--bg-cream-deep)] text-[var(--ink-muted)]"
                    }`}
                  >
                    {STEP_LABELS[step] ?? step}
                  </span>
                );
              })
            )}
          </div>

          <p className="text-xs text-[var(--ink-secondary)]">
            <strong className="text-[var(--ink-primary)]">Delivery address:</strong>{" "}
            {activeOrder.deliveryAddress}
          </p>

          <ul className="mt-4 divide-y divide-[var(--border-warm)] border-y border-[var(--border-warm)]">
            {activeOrder.items.map((item, idx) => (
              <li
                key={`${item.dishId ?? item.name}-${idx}`}
                className="flex items-center justify-between py-3 text-sm"
              >
                <span>
                  {item.quantity}× {item.name}
                </span>
                <span className="font-semibold">{formatInr(item.lineTotalInr)}</span>
              </li>
            ))}
          </ul>

          <dl className="mt-4 space-y-1.5 text-sm">
            <div className="flex justify-between text-[var(--ink-secondary)]">
              <dt>Subtotal</dt>
              <dd className="tabular-nums">{formatInr(activeOrder.subtotalInr)}</dd>
            </div>
            {(activeOrder.discountInr ?? 0) > 0 && (
              <div className="flex justify-between text-xs font-semibold text-emerald-700">
                <dt>Offer discount {activeOrder.promoCode ? `(${activeOrder.promoCode})` : ""}</dt>
                <dd className="tabular-nums">-{formatInr(activeOrder.discountInr ?? 0)}</dd>
              </div>
            )}
            <div className="flex justify-between text-xs text-[var(--ink-secondary)]">
              <dt>Delivery fee</dt>
              <dd className="tabular-nums">
                {activeOrder.deliveryFeeInr === 0 ? "Free" : formatInr(activeOrder.deliveryFeeInr)}
              </dd>
            </div>
            <div className="flex justify-between text-xs text-[var(--ink-secondary)]">
              <dt>Taxes</dt>
              <dd className="tabular-nums">{formatInr(activeOrder.taxInr)}</dd>
            </div>
            <div className="flex justify-between border-t border-[var(--border-strong)] pt-2 text-base font-bold text-[var(--ink-primary)]">
              <dt>Total</dt>
              <dd className="tabular-nums">{formatInr(activeOrder.totalInr)}</dd>
            </div>
          </dl>

          {activeOrder.canCancel && (
            <div className="mt-6 flex flex-col gap-3 rounded-2xl border border-red-200 bg-red-50/70 p-4 sm:flex-row sm:items-center">
              <input
                type="text"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Optional cancellation reason"
                className="flex-1 rounded-xl border border-red-200 bg-white px-3 py-2 text-xs focus:outline-none"
              />
              <button
                type="button"
                disabled={checkoutBusy}
                onClick={() => void handleCancel()}
                className="rounded-full bg-red-600 px-5 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
              >
                Cancel Order
              </button>
            </div>
          )}
        </section>
      ) : (
        <div className="card-surface flex flex-col items-center justify-center rounded-3xl px-6 py-12 text-center">
          <Package className="mb-3 h-8 w-8 text-[var(--ink-muted)]" />
          <h2 className="font-display text-xl font-bold text-[var(--ink-primary)]">
            No active order selected
          </h2>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Enter an order ID above or place an order from any restaurant menu.
          </p>
        </div>
      )}

      {recentOrders.length > 0 && (
        <section className="card-surface rounded-3xl p-5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--ink-muted)]">
            Recent orders in this session
          </h3>
          <ul className="mt-3 divide-y divide-[var(--border-warm)]">
            {recentOrders.map((entry) => (
              <li key={entry.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <div>
                  <p className="font-semibold text-[var(--ink-primary)]">
                    {entry.orderNumber} · {entry.restaurantName}
                  </p>
                  <p className="text-xs text-[var(--ink-muted)]">
                    {formatInr(entry.totalInr)} · {new Date(entry.placedAt).toLocaleString()}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setLookupId(entry.orderNumber);
                    void trackOrder(entry.id);
                  }}
                  className="rounded-full border border-[var(--border-strong)] px-3 py-1 text-xs font-semibold text-[var(--ink-primary)] hover:border-[var(--accent-orange)]"
                >
                  View
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
