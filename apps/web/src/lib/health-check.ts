import { healthResponseSchema, type HealthResponse } from "@twiggy/shared";

/**
 * Bounded cold-start retry configuration tuned for Render Free (~30–90s wake-up)
 * without aggressive polling.
 */
export const HEALTH_RETRY_MAX_DURATION_MS = 90_000;
export const HEALTH_REQUEST_TIMEOUT_MS = 12_000;
export const HEALTH_SLOW_NOTICE_MS = 1_200;
export const HEALTH_RETRY_DELAYS_MS = [2_000, 3_000, 5_000, 8_000, 10_000, 12_000] as const;

export const WAKING_UP_MESSAGE = "Waking up Twiggy Genie. Please wait...";

export type HealthCheckAttemptResult =
  | { kind: "ok"; data: HealthResponse }
  | { kind: "aborted" }
  | { kind: "failed"; data?: HealthResponse };

export type WaitForHealthResult =
  | { status: "ok"; data: HealthResponse; attempts: number }
  | { status: "aborted"; attempts: number }
  | { status: "offline"; data?: HealthResponse; attempts: number };

export function getNextHealthRetryDelayMs(
  attemptIndex: number,
  elapsedMs: number,
  maxDurationMs = HEALTH_RETRY_MAX_DURATION_MS,
  retryDelaysMs: readonly number[] = HEALTH_RETRY_DELAYS_MS,
): number | null {
  const remainingMs = maxDurationMs - elapsedMs;
  if (remainingMs < 500 || retryDelaysMs.length === 0) {
    return null;
  }
  const idx = Math.max(0, Math.min(attemptIndex, retryDelaysMs.length - 1));
  const targetDelay = retryDelaysMs[idx]!;
  return Math.min(targetDelay, remainingMs);
}

function waitAbortable(ms: number, signal?: AbortSignal): Promise<boolean> {
  if (signal?.aborted) {
    return Promise.resolve(false);
  }
  return new Promise((resolve) => {
    const onAbort = () => {
      clearTimeout(timer);
      resolve(false);
    };
    const timer = setTimeout(() => {
      if (signal) {
        signal.removeEventListener("abort", onAbort);
      }
      resolve(true);
    }, ms);
    if (signal) {
      signal.addEventListener("abort", onAbort, { once: true });
    }
  });
}

export async function checkApiHealthOnce(
  apiUrl: string,
  options: {
    fetchImpl?: typeof fetch;
    signal?: AbortSignal;
    timeoutMs?: number;
  } = {},
): Promise<HealthCheckAttemptResult> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? HEALTH_REQUEST_TIMEOUT_MS;
  const externalSignal = options.signal;

  if (externalSignal?.aborted) {
    return { kind: "aborted" };
  }

  const attemptController = new AbortController();
  const onExternalAbort = () => attemptController.abort();
  if (externalSignal) {
    externalSignal.addEventListener("abort", onExternalAbort, { once: true });
  }
  const timeoutTimer = setTimeout(() => attemptController.abort(), timeoutMs);

  try {
    const res = await fetchImpl(`${apiUrl}/health`, {
      signal: attemptController.signal,
      cache: "no-store",
    });
    const json: unknown = await res.json().catch(() => null);
    const parsed = healthResponseSchema.safeParse(json);

    if (res.ok && parsed.success && parsed.data.status === "ok") {
      return { kind: "ok", data: parsed.data };
    }
    return {
      kind: "failed",
      ...(parsed.success ? { data: parsed.data } : {}),
    };
  } catch {
    if (externalSignal?.aborted) {
      return { kind: "aborted" };
    }
    return { kind: "failed" };
  } finally {
    clearTimeout(timeoutTimer);
    if (externalSignal) {
      externalSignal.removeEventListener("abort", onExternalAbort);
    }
  }
}

export interface WaitForApiHealthOptions {
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  now?: () => number;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<boolean>;
  maxDurationMs?: number;
  requestTimeoutMs?: number;
  slowNoticeMs?: number;
  retryDelaysMs?: readonly number[];
  onWakingUp?: (attempt: number) => void;
}

/**
 * Polls `${apiUrl}/health` with bounded backoff up to `maxDurationMs` (~90s)
 * so Render Free cold starts resolve smoothly without flooding the backend.
 */
export async function waitForApiHealth(
  apiUrl: string,
  options: WaitForApiHealthOptions = {},
): Promise<WaitForHealthResult> {
  const now = options.now ?? Date.now;
  const sleep = options.sleep ?? waitAbortable;
  const maxDurationMs = options.maxDurationMs ?? HEALTH_RETRY_MAX_DURATION_MS;
  const requestTimeoutMs = options.requestTimeoutMs ?? HEALTH_REQUEST_TIMEOUT_MS;
  const slowNoticeMs = options.slowNoticeMs ?? HEALTH_SLOW_NOTICE_MS;
  const retryDelaysMs = options.retryDelaysMs ?? HEALTH_RETRY_DELAYS_MS;
  const signal = options.signal;

  const startedAt = now();
  let attempts = 0;
  let lastData: HealthResponse | undefined;
  let notifiedWaking = false;

  const notifyWakingOnce = () => {
    if (!notifiedWaking && !signal?.aborted) {
      notifiedWaking = true;
      options.onWakingUp?.(attempts);
    }
  };

  while (true) {
    if (signal?.aborted) {
      return { status: "aborted", attempts };
    }

    attempts += 1;
    const elapsedBefore = now() - startedAt;
    const remainingBudgetMs = Math.max(1, maxDurationMs - elapsedBefore);
    const attemptTimeoutMs = Math.min(requestTimeoutMs, remainingBudgetMs);

    const slowTimer =
      !notifiedWaking && slowNoticeMs >= 0
        ? setTimeout(notifyWakingOnce, slowNoticeMs)
        : undefined;

    let result: HealthCheckAttemptResult;
    try {
      result = await checkApiHealthOnce(apiUrl, {
        fetchImpl: options.fetchImpl,
        signal,
        timeoutMs: attemptTimeoutMs,
      });
    } finally {
      if (slowTimer !== undefined) {
        clearTimeout(slowTimer);
      }
    }

    if (result.kind === "aborted") {
      return { status: "aborted", attempts };
    }
    if (result.kind === "ok") {
      return { status: "ok", data: result.data, attempts };
    }

    lastData = result.data ?? lastData;
    const elapsedAfter = now() - startedAt;
    const nextDelayMs = getNextHealthRetryDelayMs(
      attempts - 1,
      elapsedAfter,
      maxDurationMs,
      retryDelaysMs,
    );
    if (nextDelayMs === null) {
      return {
        status: "offline",
        ...(lastData ? { data: lastData } : {}),
        attempts,
      };
    }

    notifyWakingOnce();
    const continued = await sleep(nextDelayMs, signal);
    if (!continued) {
      return { status: "aborted", attempts };
    }
  }
}
