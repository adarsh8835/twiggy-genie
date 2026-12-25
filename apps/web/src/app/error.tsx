"use client";

import Link from "next/link";
import { AlertCircle, RotateCcw } from "lucide-react";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center px-6 py-20 text-center">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-red-50 text-red-700">
        <AlertCircle className="h-7 w-7" />
      </div>
      <h1 className="font-display text-2xl font-bold text-[var(--ink-primary)]">
        Something went wrong
      </h1>
      <p className="mt-2 text-sm text-[var(--ink-secondary)]">
        We couldn&apos;t load this page right now. Please try again or return to the homepage.
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={reset}
          className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent-orange)] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[var(--accent-orange-hover)]"
        >
          <RotateCcw className="h-4 w-4" />
          Try again
        </button>
        <Link
          href="/"
          className="rounded-xl border border-[var(--border-strong)] bg-white px-5 py-2.5 text-sm font-semibold text-[var(--ink-primary)] hover:border-[var(--accent-orange)]"
        >
          Back to Home
        </Link>
      </div>
    </main>
  );
}
