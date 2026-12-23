import { describe, expect, it, vi } from "vitest";
import {
  HEALTH_RETRY_MAX_DURATION_MS,
  WAKING_UP_MESSAGE,
  getNextHealthRetryDelayMs,
  waitForApiHealth,
} from "./health-check";

function makeHealthJson(status: "ok" | "degraded" = "ok", database: "connected" | "disconnected" = "connected") {
  return {
    status,
    service: "twiggy-genie-api",
    version: "0.1.0",
    timestamp: "2026-12-23T05:30:00.000Z",
    uptimeSeconds: 12.5,
    checks: { database },
  };
}

describe("health-check cold-start retry helper", () => {
  it("computes bounded backoff delays and stops at the 90-second budget", () => {
    expect(getNextHealthRetryDelayMs(0, 0)).toBe(2_000);
    expect(getNextHealthRetryDelayMs(1, 2_000)).toBe(3_000);
    expect(getNextHealthRetryDelayMs(10, 40_000)).toBe(12_000);
    // Clamps final delay to remaining time budget
    expect(getNextHealthRetryDelayMs(5, HEALTH_RETRY_MAX_DURATION_MS - 3_000)).toBe(3_000);
    // Stops once remaining budget is too small for another retry
    expect(getNextHealthRetryDelayMs(5, HEALTH_RETRY_MAX_DURATION_MS - 200)).toBeNull();
    expect(getNextHealthRetryDelayMs(5, HEALTH_RETRY_MAX_DURATION_MS)).toBeNull();
    expect(WAKING_UP_MESSAGE).toBe("Waking up Twiggy Genie. Please wait...");
  });

  it("returns ok immediately on a healthy first response without retrying", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(JSON.stringify(makeHealthJson()), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const onWakingUp = vi.fn();
    const result = await waitForApiHealth("https://api.example.com", {
      fetchImpl: fetchMock,
      slowNoticeMs: 500,
      onWakingUp,
    });

    expect(result.status).toBe("ok");
    if (result.status === "ok") {
      expect(result.attempts).toBe(1);
      expect(result.data.checks.database).toBe("connected");
    }
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]![0]).toBe("https://api.example.com/health");
    expect(onWakingUp).not.toHaveBeenCalled();
  });

  it("retries transient cold-start failures (network error, 502, degraded 503) and recovers automatically", async () => {
    let clock = 0;
    const sleepDurations: number[] = [];
    const onWakingUp = vi.fn();

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(new Response("Bad Gateway", { status: 502 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify(makeHealthJson("degraded", "disconnected")), {
          status: 503,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify(makeHealthJson("ok", "connected")), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );

    const result = await waitForApiHealth("https://api.example.com", {
      fetchImpl: fetchMock,
      now: () => clock,
      sleep: async (ms) => {
        sleepDurations.push(ms);
        clock += ms;
        return true;
      },
      onWakingUp,
    });

    expect(result.status).toBe("ok");
    if (result.status === "ok") {
      expect(result.attempts).toBe(4);
      expect(result.data.status).toBe("ok");
    }
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(onWakingUp).toHaveBeenCalledTimes(1);
    expect(sleepDurations).toEqual([2_000, 3_000, 5_000]);
  });

  it("stops retrying after the bounded 90-second window and preserves last degraded payload", async () => {
    let clock = 0;
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async () => {
      clock += 1_000;
      return new Response(JSON.stringify(makeHealthJson("degraded", "disconnected")), {
        status: 503,
        headers: { "Content-Type": "application/json" },
      });
    });

    const result = await waitForApiHealth("https://api.example.com", {
      fetchImpl: fetchMock,
      now: () => clock,
      sleep: async (ms) => {
        clock += ms;
        return true;
      },
      maxDurationMs: 90_000,
    });

    expect(result.status).toBe("offline");
    if (result.status === "offline") {
      expect(result.data?.checks.database).toBe("disconnected");
      expect(result.attempts).toBeLessThanOrEqual(12);
    }
    expect(clock).toBeGreaterThanOrEqual(90_000);
  });

  it("triggers onWakingUp when the first health check is slow", async () => {
    vi.useFakeTimers();
    try {
      const onWakingUp = vi.fn();
      const fetchMock = vi.fn<typeof fetch>().mockImplementation(
        () =>
          new Promise<Response>((resolve) => {
            setTimeout(() => {
              resolve(
                new Response(JSON.stringify(makeHealthJson()), {
                  status: 200,
                  headers: { "Content-Type": "application/json" },
                }),
              );
            }, 2_000);
          }),
      );

      const promise = waitForApiHealth("https://api.example.com", {
        fetchImpl: fetchMock,
        slowNoticeMs: 1_200,
        onWakingUp,
      });

      await vi.advanceTimersByTimeAsync(1_250);
      expect(onWakingUp).toHaveBeenCalledTimes(1);

      await vi.advanceTimersByTimeAsync(1_000);
      const result = await promise;
      expect(result.status).toBe("ok");
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("stops immediately when aborted without making extra retry requests", async () => {
    const controller = new AbortController();
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"));

    const result = await waitForApiHealth("https://api.example.com", {
      fetchImpl: fetchMock,
      signal: controller.signal,
      sleep: async () => {
        controller.abort();
        return false;
      },
    });

    expect(result.status).toBe("aborted");
    expect(result.attempts).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
