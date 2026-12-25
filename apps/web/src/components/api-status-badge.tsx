"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2, RefreshCw } from "lucide-react";
import { normalizeApiBaseUrl, type HealthResponse } from "@twiggy/shared";
import { WAKING_UP_MESSAGE, waitForApiHealth } from "@/lib/health-check";

const API_URL = normalizeApiBaseUrl(process.env.NEXT_PUBLIC_API_URL);

type StatusState =
  | { kind: "checking" }
  | { kind: "waking" }
  | { kind: "ok"; data: HealthResponse }
  | { kind: "offline"; data?: HealthResponse };

export function ApiStatusBadge() {
  const [state, setState] = useState<StatusState>({ kind: "checking" });
  const activeControllerRef = useRef<AbortController | null>(null);
  const inFlightRef = useRef(false);

  const runHealthCheck = useCallback((showWakingImmediately: boolean) => {
    if (inFlightRef.current) {
      return;
    }

    inFlightRef.current = true;
    const controller = new AbortController();
    activeControllerRef.current = controller;
    setState({ kind: showWakingImmediately ? "waking" : "checking" });

    void waitForApiHealth(API_URL, {
      signal: controller.signal,
      onWakingUp: () => {
        if (!controller.signal.aborted) {
          setState({ kind: "waking" });
        }
      },
    }).then((result) => {
      if (activeControllerRef.current === controller) {
        activeControllerRef.current = null;
        inFlightRef.current = false;
      }
      if (result.status === "aborted" || controller.signal.aborted) {
        return;
      }
      if (result.status === "ok") {
        setState({ kind: "ok", data: result.data });
        return;
      }
      setState({
        kind: "offline",
        ...(result.data ? { data: result.data } : {}),
      });
    });
  }, []);

  useEffect(() => {
    runHealthCheck(false);
    return () => {
      activeControllerRef.current?.abort();
      activeControllerRef.current = null;
      inFlightRef.current = false;
    };
  }, [runHealthCheck]);

  if (state.kind === "checking") {
    return (
      <div
        role="status"
        aria-live="polite"
        className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-warm)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs text-[var(--ink-secondary)]"
      >
        <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent-orange)]" />
        Checking availability...
      </div>
    );
  }

  if (state.kind === "waking") {
    return (
      <div
        role="status"
        aria-live="polite"
        className="inline-flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-900"
      >
        <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent-orange)]" />
        {WAKING_UP_MESSAGE}
      </div>
    );
  }

  if (state.kind === "offline") {
    return (
      <div
        role="status"
        aria-live="polite"
        className="inline-flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs text-amber-900"
      >
        <span className="inline-flex items-center gap-1.5">
          <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
          Ordering service temporarily unavailable
        </span>
        <button
          type="button"
          onClick={() => runHealthCheck(true)}
          className="inline-flex items-center gap-1 rounded-md border border-amber-400 bg-white px-2 py-0.5 text-[11px] font-semibold text-amber-900 transition-colors hover:bg-amber-100"
        >
          <RefreshCw className="h-3 w-3" />
          Retry
        </button>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-900"
    >
      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
      Online &amp; accepting orders
    </div>
  );
}
