import { Suspense } from "react";
import { OrdersTracker } from "./orders-tracker";

export const metadata = {
  title: "Track Orders — Twiggy Genie",
  description: "Track live order status, view itemized receipts, and cancel eligible orders.",
};

export default function OrdersPage() {
  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
      <header className="mb-8">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--accent-orange)]">
          Live Order Tracking
        </p>
        <h1 className="font-display mt-1.5 text-3xl font-bold text-[var(--ink-primary)] sm:text-4xl">
          Your Orders
        </h1>
        <p className="mt-2 text-sm text-[var(--ink-secondary)] sm:text-base">
          Look up any order by ID or order number to check live PostgreSQL status, delivery ETA, and cancellation eligibility.
        </p>
      </header>

      <Suspense
        fallback={
          <div className="h-48 animate-pulse rounded-3xl border border-[var(--border-warm)] bg-white" />
        }
      >
        <OrdersTracker />
      </Suspense>
    </main>
  );
}
