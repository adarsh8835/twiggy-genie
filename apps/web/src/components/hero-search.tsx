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
      className="mt-8 flex flex-col gap-2 rounded-3xl border border-[var(--border-strong)] bg-white p-2 shadow-[var(--shadow-card)] sm:flex-row sm:items-center sm:rounded-full"
    >
      <div className="flex flex-1 items-center gap-2.5 px-4 py-2">
        <Search className="h-5 w-5 shrink-0 text-[var(--accent-orange)]" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search biryani, dosa, Chaat Hub, or R001..."
          aria-label="Search restaurants or cuisines"
          className="w-full bg-transparent text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none sm:text-base"
        />
      </div>

      <div className="hidden h-7 w-px bg-[var(--border-warm)] sm:block" />

      <label className="flex items-center gap-2 px-4 py-2 sm:py-0">
        <MapPin className="h-4 w-4 shrink-0 text-[var(--ink-muted)]" />
        <select
          value={city}
          onChange={(e) => setCity(e.target.value)}
          aria-label="Choose city"
          className="cursor-pointer bg-transparent pr-2 text-sm font-semibold text-[var(--ink-primary)] focus:outline-none"
        >
          <option value="">All 6 cities</option>
          {DATASET_CITIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </label>

      <button
        type="submit"
        className="rounded-full bg-[var(--accent-orange)] px-6 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[var(--accent-orange-hover)]"
      >
        Explore food
      </button>
    </form>
  );
}
