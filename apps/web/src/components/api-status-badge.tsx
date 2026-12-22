"use client";

import { useEffect, useState } from "react";
import { Activity, AlertCircle, Loader2, ShieldCheck } from "lucide-react";
import { healthResponseSchema, normalizeApiBaseUrl, type HealthResponse } from "@twiggy/shared";

const API_URL = normalizeApiBaseUrl(process.env.NEXT_PUBLIC_API_URL);

type StatusState =
  | { kind: "loading" }
  | { kind: "ok"; data: HealthResponse }
  | { kind: "offline"; message: string };

export function ApiStatusBadge() {
  const [state, setState] = useState<StatusState>({ kind: "loading" });

  useEffect(() => {
    const controller = new AbortController();

    async function check() {
      try {
        const res = await fetch(`${API_URL}/health`, {
          signal: controller.signal,
        });
        const json: unknown = await res.json();
        const parsed = healthResponseSchema.safeParse(json);
        if (parsed.success) {
          setState({ kind: "ok", data: parsed.data });
        } else {
          setState({ kind: "offline", message: "Unexpected API health payload" });
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        setState({
          kind: "offline",
          message: error instanceof Error ? error.message : "API unreachable",
        });
      }
    }

    void check();
    return () => controller.abort();
  }, []);

  if (state.kind === "loading") {
    return (
      <div className="inline-flex items-center gap-2 rounded-full border border-[var(--border-warm)] bg-[var(--bg-surface)] px-4 py-2 text-sm text-[var(--ink-secondary)]">
        <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-orange)]" />
        Checking API health at {API_URL}...
      </div>
    );
  }

  if (state.kind === "offline") {
    return (
      <div className="inline-flex items-center gap-2 rounded-full border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900">
        <AlertCircle className="h-4 w-4 text-amber-600" />
        API offline ({state.message}). Start it with <code>pnpm dev:api</code>.
      </div>
    );
  }

  return (
    <div className="inline-flex flex-wrap items-center gap-3 rounded-full border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-900">
      <span className="inline-flex items-center gap-1.5 font-medium">
        <Activity className="h-4 w-4 text-emerald-600" />
        API: {state.data.status}
      </span>
      <span className="text-emerald-300">|</span>
      <span className="inline-flex items-center gap-1.5">
        <ShieldCheck className="h-4 w-4 text-emerald-600" />
        Database: {state.data.checks.database}
      </span>
    </div>
  );
}
