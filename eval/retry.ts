const SECRET_PATTERNS: readonly RegExp[] = [
  /\b(tg_eval_[A-Za-z0-9_-]+|tg_cfm_[A-Za-z0-9_-]+)\b/g,
  /\bAIza[A-Za-z0-9_-]{10,}\b/g,
  /\bBearer\s+[A-Za-z0-9._-]+/gi,
  /(api[_-]?key|authorization|password|secret|token)\s*[:=]\s*[^\s,;]+/gi,
];

export function sanitizeForEvalReport(input: unknown, maxLength = 280): string {
  let out = String(input ?? "").replace(/\s+/g, " ").trim();
  for (const pattern of SECRET_PATTERNS) {
    out = out.replace(pattern, "[REDACTED]");
  }
  if (out.length > maxLength) {
    return `${out.slice(0, maxLength - 3)}...`;
  }
  return out;
}

export interface RetryDecision {
  retry: boolean;
  category: string;
  statusCode: number | null;
  maxRetries: number;
  retryAfterMs?: number;
}

/**
 * Classifies an error strictly for evaluation retry eligibility:
 * - HTTP 429 / AI_RATE_LIMITED: bounded retries (default max 4) honoring Retry-After.
 * - Transient HTTP 503 AI_PROVIDER_UNAVAILABLE and HTTP 504 AI_TIMEOUT: at most 1 retry.
 * - Never retries 400, 401, 403, 404, config errors, domain errors, or safety errors.
 */
export function classifyRetryableError(err: unknown): RetryDecision {
  if (!err || typeof err !== "object") {
    return { retry: false, category: "UNKNOWN_ERROR", statusCode: null, maxRetries: 0 };
  }

  const code = "code" in err && typeof err.code === "string" ? err.code : undefined;
  const statusCode =
    "statusCode" in err && typeof err.statusCode === "number"
      ? err.statusCode
      : "status" in err && typeof err.status === "number"
        ? err.status
        : null;
  const details =
    "details" in err && err.details && typeof err.details === "object"
      ? (err.details as { retryAfterMs?: number })
      : undefined;
  const retryAfterMs =
    typeof details?.retryAfterMs === "number" && Number.isFinite(details.retryAfterMs) && details.retryAfterMs > 0
      ? details.retryAfterMs
      : undefined;

  if (statusCode === 400 || statusCode === 401 || statusCode === 403 || statusCode === 404) {
    return {
      retry: false,
      category: code ?? `HTTP_${statusCode}`,
      statusCode,
      maxRetries: 0,
    };
  }

  if (code === "AI_RATE_LIMITED" || statusCode === 429) {
    return {
      retry: true,
      category: "AI_RATE_LIMITED",
      statusCode: 429,
      maxRetries: 4,
      retryAfterMs,
    };
  }

  if (code === "AI_PROVIDER_UNAVAILABLE" && (statusCode === null || statusCode === 503)) {
    return {
      retry: true,
      category: "AI_PROVIDER_UNAVAILABLE",
      statusCode: 503,
      maxRetries: 1,
      retryAfterMs,
    };
  }

  if (code === "AI_TIMEOUT" && (statusCode === null || statusCode === 504)) {
    return {
      retry: true,
      category: "AI_TIMEOUT",
      statusCode: 504,
      maxRetries: 1,
      retryAfterMs,
    };
  }

  return {
    retry: false,
    category: code ?? (statusCode !== null ? `HTTP_${statusCode}` : "ERROR"),
    statusCode,
    maxRetries: 0,
  };
}

export interface RetryOptions {
  baseRateLimitBackoffMs?: number;
  maxRateLimitBackoffMs?: number;
  transientBackoffMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function runWithProviderRetry<T>(
  fn: () => Promise<T>,
  options: RetryOptions = {},
): Promise<T> {
  const base429 = options.baseRateLimitBackoffMs ?? 10_000;
  const max429 = options.maxRateLimitBackoffMs ?? 65_000;
  const transientMs = options.transientBackoffMs ?? 2_000;
  const sleep = options.sleep ?? defaultSleep;

  let rateLimitAttempts = 0;
  let transientAttempts = 0;

  while (true) {
    try {
      return await fn();
    } catch (err) {
      const decision = classifyRetryableError(err);
      if (!decision.retry) {
        throw err;
      }

      if (decision.category === "AI_RATE_LIMITED") {
        if (rateLimitAttempts >= decision.maxRetries) {
          throw err;
        }
        const computed = Math.min(max429, base429 * 2 ** rateLimitAttempts);
        const waitMs =
          decision.retryAfterMs !== undefined ? Math.max(decision.retryAfterMs, 1000) : computed;
        rateLimitAttempts += 1;
        await sleep(waitMs);
        continue;
      }

      if (transientAttempts >= decision.maxRetries) {
        throw err;
      }
      const waitMs =
        decision.retryAfterMs !== undefined ? Math.max(decision.retryAfterMs, 500) : transientMs;
      transientAttempts += 1;
      await sleep(waitMs);
    }
  }
}
