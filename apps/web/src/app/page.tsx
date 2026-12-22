import { Sparkles } from "lucide-react";
import { APP_NAME, APP_TAGLINE, MCP_TOOL_NAMES } from "@twiggy/shared";
import { ApiStatusBadge } from "@/components/api-status-badge";

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col items-center justify-center px-6 py-20 text-center">
      <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-[var(--border-warm)] bg-[var(--bg-surface)] px-4 py-1.5 text-xs font-semibold uppercase tracking-widest text-[var(--accent-orange)]">
        <Sparkles className="h-3.5 w-3.5" />
        Phase 1 · Engineering Foundation
      </div>

      <h1 className="text-5xl font-bold tracking-tight text-[var(--ink-primary)] sm:text-6xl">
        {APP_NAME}
      </h1>
      <p className="mt-4 max-w-xl text-lg text-[var(--ink-secondary)]">
        {APP_TAGLINE}
      </p>

      <div className="mt-8">
        <ApiStatusBadge />
      </div>

      <section className="mt-12 w-full rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-surface)] p-6 text-left shadow-sm">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-[var(--ink-secondary)]">
          Reserved MCP Tool Contract ({MCP_TOOL_NAMES.length} tools — Phase 6)
        </h2>
        <ul className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {MCP_TOOL_NAMES.map((tool) => (
            <li
              key={tool}
              className="rounded-lg border border-[var(--border-warm)] bg-[var(--bg-cream)] px-3 py-2 font-mono text-xs text-[var(--ink-primary)]"
            >
              {tool}
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
