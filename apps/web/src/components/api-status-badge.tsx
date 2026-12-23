"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Activity, AlertCircle, Loader2, RefreshCw, ShieldCheck } from "lucide-react";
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
        className="inline-flex items-center gap-2 rounded-full border border-[var(--border-warm)] bg-[var(--bg-surface)] px-4 py-2 text-sm text-[var(--ink-secondary)]"
      >
        <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-orange)]" />
        Checking service status...
      </div>
    );
  }

  if (state.kind === "waking") {
    return (
      <div
        role="status"
        aria-live="polite"
        className="inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900"
      >
        <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-orange)]" />
        {WAKING_UP_MESSAGE}
      </div>
    );
  }

  if (state.kind === "offline") {
    const message =
      state.data?.checks.database === "disconnected"
        ? "Database is currently unavailable."
        : "Twiggy Genie is temporarily unavailable.";

    return (
      <div
        role="status"
        aria-live="polite"
        className="inline-flex flex-wrap items-center gap-2.5 rounded-full border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900"
      >
        <span className="inline-flex items-center gap-1.5">
          <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
          {message}
        </span>
        <button
          type="button"
          onClick={() => runHealthCheck(true)}
          className="inline-flex items-center gap-1 rounded-full border border-amber-400 bg-white px-2.5 py-0.5 text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-100"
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
      className="inline-flex flex-wrap items-center gap-3 rounded-full border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-900"
    >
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
