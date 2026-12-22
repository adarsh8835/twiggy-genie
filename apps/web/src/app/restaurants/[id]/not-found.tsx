import Link from "next/link";
import { Utensils } from "lucide-react";

export default function RestaurantNotFound() {
  return (
    <main className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center px-6 py-20 text-center">
      <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-[var(--accent-orange-soft)] text-[var(--accent-orange)]">
        <Utensils className="h-8 w-8" />
      </div>
      <h1 className="font-display text-3xl font-bold text-[var(--ink-primary)]">
        Restaurant not found
      </h1>
      <p className="mt-3 text-sm text-[var(--ink-secondary)]">
        Valid restaurant IDs in the official dataset range from{" "}
        <span className="font-mono font-semibold text-[var(--ink-primary)]">R001</span> to{" "}
        <span className="font-mono font-semibold text-[var(--ink-primary)]">R120</span>.
      </p>
      <Link
        href="/restaurants"
        className="mt-7 rounded-full bg-[var(--accent-orange)] px-6 py-3 text-sm font-semibold text-white hover:bg-[var(--accent-orange-hover)]"
      >
        Browse all restaurants
      </Link>
    </main>
  );
}
