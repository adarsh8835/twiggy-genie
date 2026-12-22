import Link from "next/link";
import { Sparkles } from "lucide-react";
import { APP_NAME, APP_TAGLINE, MCP_TOOL_NAMES } from "@twiggy/shared";
import { DATASET_CITIES } from "@/lib/catalog-utils";
import { ApiStatusBadge } from "./api-status-badge";

export function Footer() {
  return (
    <footer className="mt-20 border-t border-[var(--border-warm)] bg-[var(--bg-cream-deep)]/65">
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid gap-10 md:grid-cols-4">
          <div className="md:col-span-2">
            <Link href="/" className="inline-flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--accent-orange)] text-white">
                <Sparkles className="h-4 w-4" />
              </span>
              <span className="font-display text-lg font-bold text-[var(--ink-primary)]">
                {APP_NAME}
              </span>
            </Link>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-[var(--ink-secondary)]">
              {APP_TAGLINE} Phase 2 showcases real catalog browsing, dietary &amp; allergen visibility, and a preview cart built directly from the official dataset (120 restaurants, 3,000 dishes, 6 cities).
            </p>
            <div className="mt-5">
              <ApiStatusBadge />
            </div>
          </div>

          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-primary)]">
              Explore Cities
            </h2>
            <ul className="mt-3 space-y-2 text-sm text-[var(--ink-secondary)]">
              {DATASET_CITIES.map((city) => (
                <li key={city}>
                  <Link
                    href={`/restaurants?city=${encodeURIComponent(city)}`}
                    className="transition-colors hover:text-[var(--accent-orange)]"
                  >
                    {city}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-primary)]">
              MCP Tools (Phase 6)
            </h2>
            <ul className="mt-3 flex flex-wrap gap-1.5">
              {MCP_TOOL_NAMES.map((tool) => (
                <li
                  key={tool}
                  className="rounded-md border border-[var(--border-strong)] bg-white/80 px-2 py-1 font-mono text-[11px] text-[var(--ink-primary)]"
                >
                  {tool}
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-start justify-between gap-3 border-t border-[var(--border-warm)] pt-6 text-xs text-[var(--ink-muted)] sm:flex-row sm:items-center">
          <p>
            Twiggy Genie · India AI Open Round 2 · Phase 2 UI Preview (no live checkout yet)
          </p>
          <p>
            Original IDs preserved: <span className="font-mono">R001–R120</span> ·{" "}
            <span className="font-mono">D0001–D3000</span>
          </p>
        </div>
      </div>
    </footer>
  );
}
