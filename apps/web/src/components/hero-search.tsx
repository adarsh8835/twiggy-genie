"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { MapPin, Search } from "lucide-react";
import { DATASET_CITIES } from "@/lib/catalog-utils";

export function HeroSearch() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [city, setCity] = useState("");

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    if (city) params.set("city", city);
    const qs = params.toString();
    router.push(qs ? `/restaurants?${qs}` : "/restaurants");
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="mt-7 flex flex-col gap-2 rounded-2xl border border-[var(--border-strong)] bg-white p-2 shadow-[var(--shadow-card)] sm:flex-row sm:items-center"
    >
      <div className="flex flex-1 items-center gap-2.5 px-3 py-2">
        <Search className="h-4.5 w-4.5 shrink-0 text-[var(--accent-orange)]" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search restaurants, biryani, dosa, or cuisines..."
          aria-label="Search restaurants or cuisines"
          className="w-full bg-transparent text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none"
        />
      </div>

      <div className="hidden h-7 w-px bg-[var(--border-warm)] sm:block" />

      <label className="flex items-center gap-2 border-t border-[var(--border-warm)] px-3 pt-2.5 pb-1 sm:border-t-0 sm:py-0">
        <MapPin className="h-4 w-4 shrink-0 text-[var(--ink-muted)]" />
        <select
          value={city}
          onChange={(e) => setCity(e.target.value)}
          aria-label="Choose city"
          className="w-full cursor-pointer bg-transparent pr-2 text-sm font-semibold text-[var(--ink-primary)] focus:outline-none sm:w-auto"
        >
          <option value="">All cities</option>
          {DATASET_CITIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </label>

      <button
        type="submit"
        className="rounded-xl bg-[var(--accent-orange)] px-5 py-3 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[var(--accent-orange-hover)] sm:shrink-0"
      >
        Find Food
      </button>
    </form>
  );
}
