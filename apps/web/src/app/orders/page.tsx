import { Suspense } from "react";
import { OrdersTracker } from "./orders-tracker";

export const metadata = {
  title: "Your Orders — Twiggy Genie",
  description: "Track live order status, view itemized receipts, and cancel eligible orders.",
};

export default function OrdersPage() {
  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
      <header className="mb-7">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--accent-orange)]">
          Order Tracking
        </p>
        <h1 className="font-display mt-1.5 text-3xl font-bold tracking-tight text-[var(--ink-primary)] sm:text-4xl">
          Your Orders
        </h1>
        <p className="mt-2 text-sm text-[var(--ink-secondary)] sm:text-base">
          Enter your order number to check live order status, estimated delivery time, itemized receipt, and cancellation options.
        </p>
      </header>

      <Suspense
        fallback={
          <div className="h-48 animate-pulse rounded-2xl border border-[var(--border-warm)] bg-white" />
        }
      >
        <OrdersTracker />
      </Suspense>
    </main>
  );
}
