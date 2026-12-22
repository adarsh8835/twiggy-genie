import crypto from "node:crypto";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@twiggy/db";
import { parseApiEnv } from "@twiggy/shared";
import { createApp } from "./app.js";
import type { EvalAuthStore, StoredEvalSessionRecord } from "./auth/eval-service.js";
import { hashBearerToken } from "./auth/tokens.js";
import { DEFAULT_RATE_LIMITS } from "./rate-limit.js";

const TEST_SECRET = crypto.randomBytes(32).toString("hex");

function createAuthFixture() {
  const sessions = new Map<string, StoredEvalSessionRecord>();
  const tokenA = `tg_eval_${crypto.randomBytes(32).toString("base64url")}`;
  const tokenB = `tg_eval_${crypto.randomBytes(32).toString("base64url")}`;

  for (const [token, userId] of [
    [tokenA, "rl-user-a"],
    [tokenB, "rl-user-b"],
  ] as const) {
    const hash = hashBearerToken(token, TEST_SECRET);
    sessions.set(hash, {
      id: `s-${userId}`,
      userId,
      tokenHash: hash,
      expiresAt: new Date(Date.now() + 3600_000),
      revokedAt: null,
      user: {
        id: userId,
        name: userId,
        role: "EVAL",
        profile: null,
      },
    });
  }

  const authStore: EvalAuthStore = {
    async createEvalSession(input) {
      return { sessionId: "s-new", userId: "u-new", expiresAt: input.expiresAt };
    },
    async findSessionByTokenHash(tokenHash) {
      return sessions.get(tokenHash) ?? null;
    },
  };

  return { authStore, tokenA, tokenB };
}

describe("Phase 10B — Production hardening", () => {
  it("enables trust proxy only in production (1 hop for Render)", () => {
    const prodApp = createApp({
      env: parseApiEnv({ NODE_ENV: "production", EVAL_TOKEN_SECRET: TEST_SECRET }),
      checkDatabase: async () => "connected",
    });
    const testApp = createApp({
      env: parseApiEnv({ NODE_ENV: "test", EVAL_TOKEN_SECRET: TEST_SECRET }),
      checkDatabase: async () => "connected",
    });
    expect(prodApp.get("trust proxy")).toBe(1);
    expect(testApp.get("trust proxy")).toBe(false);
  });

  it("defines sensible non-blocking default rate limits for eval and MCP", () => {
    expect(DEFAULT_RATE_LIMITS.evalToken.max).toBeGreaterThanOrEqual(40);
    expect(DEFAULT_RATE_LIMITS.chat.max).toBeGreaterThanOrEqual(20);
    expect(DEFAULT_RATE_LIMITS.mcp.max).toBeGreaterThanOrEqual(60);
    expect(DEFAULT_RATE_LIMITS.global.max).toBeGreaterThanOrEqual(200);
  });

  it("rate-limits POST /api/eval/token with sanitized JSON 429 and skips GET /health", async () => {
    const { authStore } = createAuthFixture();
    const app = createApp({
      env: parseApiEnv({ NODE_ENV: "test", EVAL_TOKEN_SECRET: TEST_SECRET }),
      checkDatabase: async () => "connected",
      authStore,
      rateLimits: {
        global: { windowMs: 60_000, max: 10 },
        evalToken: { windowMs: 60_000, max: 2 },
      },
    });

    const payload = { diet: "veg", allergens: [], city: "Bengaluru", budget: 500 };
    expect((await request(app).post("/api/eval/token").send(payload)).status).toBe(201);
    expect((await request(app).post("/api/eval/token").send(payload)).status).toBe(201);

    const limited = await request(app).post("/api/eval/token").send(payload);
    expect(limited.status).toBe(429);
    expect(limited.headers["cache-control"]).toBe("no-store");
    expect(limited.headers["ratelimit"]).toBeTruthy();
    expect(limited.body.error.code).toBe("RATE_LIMITED");
    expect(limited.body.error.requestId).toBeTruthy();
    expect(limited.body.error.details.retryAfterSeconds).toBeGreaterThanOrEqual(1);

    // Health check must never be throttled even under tight global limits
    const healthApp = createApp({
      env: parseApiEnv({ NODE_ENV: "test", EVAL_TOKEN_SECRET: TEST_SECRET }),
      checkDatabase: async () => "connected",
      rateLimits: { global: { windowMs: 60_000, max: 1 } },
    });
    expect((await request(healthApp).get("/health")).status).toBe(200);
    expect((await request(healthApp).get("/health")).status).toBe(200);
    expect((await request(healthApp).get("/health")).status).toBe(200);
  });

  it("rate-limits /api/chat and /mcp per authenticated user without blocking other users", async () => {
    const { authStore, tokenA, tokenB } = createAuthFixture();
    const stubPrisma = {} as PrismaClient;

    const app = createApp({
      env: parseApiEnv({ NODE_ENV: "test", EVAL_TOKEN_SECRET: TEST_SECRET }),
      checkDatabase: async () => "connected",
      prisma: stubPrisma,
      authStore,
      rateLimits: {
        global: { windowMs: 60_000, max: 100 },
        chat: { windowMs: 60_000, max: 1 },
        mcp: { windowMs: 60_000, max: 1 },
      },
    });

    // User A hits chat limit (fails with 400 validation or 503 missing key, still counted by limiter)
    const chatA1 = await request(app)
      .post("/api/chat")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ message: "" });
    expect(chatA1.status).toBe(400);

    const chatA2 = await request(app)
      .post("/api/chat")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ message: "hi" });
    expect(chatA2.status).toBe(429);
    expect(chatA2.body.error.code).toBe("RATE_LIMITED");

    // User B is unaffected by User A's chat limit
    const chatB1 = await request(app)
      .post("/api/chat")
      .set("Authorization", `Bearer ${tokenB}`)
      .send({ message: "" });
    expect(chatB1.status).toBe(400);

    // User A hits MCP limit while User B remains unaffected
    const mcpA1 = await request(app)
      .post("/mcp")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ jsonrpc: "2.0", id: 1, method: "tools/list" });
    expect(mcpA1.status).toBe(400); // Missing Mcp-Session-Id

    const mcpA2 = await request(app)
      .post("/mcp")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ jsonrpc: "2.0", id: 2, method: "tools/list" });
    expect(mcpA2.status).toBe(429);
    expect(mcpA2.body.error.code).toBe("RATE_LIMITED");

    const mcpB1 = await request(app)
      .post("/mcp")
      .set("Authorization", `Bearer ${tokenB}`)
      .send({ jsonrpc: "2.0", id: 1, method: "tools/list" });
    expect(mcpB1.status).toBe(400);
  });

  it("never leaks database URLs, secrets, or stack traces in production error responses", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const app = createApp({
        env: parseApiEnv({ NODE_ENV: "production", EVAL_TOKEN_SECRET: TEST_SECRET }),
        checkDatabase: async () => {
          throw new Error("postgresql://user:supersecret@host/db stack trace detail");
        },
      });

      const res = await request(app).get("/health");
      expect(res.status).toBe(500);
      const bodyStr = JSON.stringify(res.body);
      expect(res.body.error.code).toBe("INTERNAL_ERROR");
      expect(bodyStr).not.toContain("supersecret");
      expect(bodyStr).not.toContain("postgresql://");
      expect(bodyStr).not.toContain("stack trace");

      const logged = errorSpy.mock.calls.flat().join(" ");
      expect(logged).not.toContain("supersecret");
      expect(logged).not.toContain("postgresql://");
    } finally {
      errorSpy.mockRestore();
    }
  });
});
