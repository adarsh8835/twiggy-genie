import { describe, expect, it } from "vitest";
import {
  classifyRetryableError,
  runWithProviderRetry,
  sanitizeForEvalReport,
} from "./retry.js";

describe("eval/retry provider resilience & sanitization", () => {
  it("retries HTTP 429 / AI_RATE_LIMITED up to 4 times and respects Retry-After", async () => {
    const waits: number[] = [];
    let calls = 0;

    const result = await runWithProviderRetry(
      async () => {
        calls += 1;
        if (calls <= 2) {
          throw {
            statusCode: 429,
            code: "AI_RATE_LIMITED",
            message: "rate limited",
            details: { retryAfterMs: 1500 },
          };
        }
        return "ok";
      },
      { sleep: async (ms) => void waits.push(ms) },
    );

    expect(result).toBe("ok");
    expect(calls).toBe(3);
    expect(waits).toEqual([1500, 1500]);

    // Exhausting max 4 retries throws after 5 total attempts
    let exhaustCalls = 0;
    const exhaustWaits: number[] = [];
    await expect(
      runWithProviderRetry(
        async () => {
          exhaustCalls += 1;
          throw { statusCode: 429, code: "AI_RATE_LIMITED", message: "still limited" };
        },
        {
          baseRateLimitBackoffMs: 100,
          maxRateLimitBackoffMs: 500,
          sleep: async (ms) => void exhaustWaits.push(ms),
        },
      ),
    ).rejects.toMatchObject({ code: "AI_RATE_LIMITED" });
    expect(exhaustCalls).toBe(5);
    expect(exhaustWaits).toEqual([100, 200, 400, 500]);
  });

  it("retries transient 503 AI_PROVIDER_UNAVAILABLE and 504 AI_TIMEOUT at most once", async () => {
    for (const err of [
      { statusCode: 503, code: "AI_PROVIDER_UNAVAILABLE", message: "unavailable" },
      { statusCode: 504, code: "AI_TIMEOUT", message: "timed out" },
    ]) {
      let calls = 0;
      const waits: number[] = [];
      await expect(
        runWithProviderRetry(
          async () => {
            calls += 1;
            throw err;
          },
          { transientBackoffMs: 250, sleep: async (ms) => void waits.push(ms) },
        ),
      ).rejects.toMatchObject({ code: err.code });
      expect(calls).toBe(2); // initial + 1 retry
      expect(waits).toEqual([250]);
    }
  });

  it("never retries 400, 401, 403, 404, config, domain, or safety errors", async () => {
    const nonRetryable = [
      { statusCode: 400, code: "AI_BAD_REQUEST" },
      { statusCode: 401, code: "INVALID_TOKEN" },
      { statusCode: 403, code: "FORBIDDEN" },
      { statusCode: 404, code: "NOT_FOUND" },
      { statusCode: 502, code: "AI_MODEL_NOT_FOUND" },
      { statusCode: 503, code: "AI_NOT_CONFIGURED" },
      { statusCode: 422, code: "ALLERGEN_VIOLATION" },
      { statusCode: 422, code: "DIETARY_VIOLATION" },
      { statusCode: 409, code: "RESTAURANT_CLOSED" },
    ];

    for (const err of nonRetryable) {
      expect(classifyRetryableError(err).retry).toBe(false);
      let calls = 0;
      await expect(
        runWithProviderRetry(
          async () => {
            calls += 1;
            throw err;
          },
          { sleep: async () => {} },
        ),
      ).rejects.toEqual(err);
      expect(calls).toBe(1);
    }
  });

  it("sanitizes secrets, bearer tokens, confirmation IDs, and truncates long previews", () => {
    const cleaned = sanitizeForEvalReport(
      "Bearer tg_eval_abc123 apiKey=AIzaSecretValue123456 tg_cfm_xyz789 " + "x".repeat(300),
      120,
    );
    expect(cleaned).not.toContain("tg_eval_abc123");
    expect(cleaned).not.toContain("tg_cfm_xyz789");
    expect(cleaned).not.toContain("AIzaSecretValue123456");
    expect(cleaned.length).toBeLessThanOrEqual(120);
  });
});
