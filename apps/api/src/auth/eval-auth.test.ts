import crypto from "node:crypto";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import {
  authenticatedUserResponseSchema,
  evalTokenResponseSchema,
  parseApiEnv,
} from "@twiggy/shared";
import { createApp } from "../app.js";
import type {
  CreateEvalSessionInput,
  EvalAuthStore,
  StoredEvalSessionRecord,
} from "./eval-service.js";
import { isWellFormedEvalToken } from "./tokens.js";

const TEST_SECRET = crypto.randomBytes(32).toString("hex");
const ALT_SECRET = crypto.randomBytes(32).toString("hex");

function createAuthEnv(overrides: Record<string, string | undefined> = {}) {
  return parseApiEnv({
    NODE_ENV: "test",
    CORS_ORIGINS: "http://localhost:3000",
    EVAL_TOKEN_SECRET: TEST_SECRET,
    EVAL_TOKEN_TTL_SECONDS: "3600",
    ...overrides,
  });
}

function createInMemoryAuthStore() {
  const users = new Map<string, CreateEvalSessionInput>();
  const sessions = new Map<string, StoredEvalSessionRecord>();
  let seq = 0;

  const store: EvalAuthStore = {
    async createEvalSession(input) {
      seq += 1;
      const userId = `u-${seq}`;
      const sessionId = `s-${seq}`;
      users.set(userId, input);
      sessions.set(input.tokenHash, {
        id: sessionId,
        userId,
        tokenHash: input.tokenHash,
        expiresAt: input.expiresAt,
        revokedAt: null,
        user: {
          id: userId,
          name: input.name,
          role: "EVAL",
          profile: {
            dietPreference: input.dietPreference,
            dietaryRestrictions: input.dietaryRestrictions,
            allergens: input.allergens,
            city: input.city,
            defaultBudgetInr: input.defaultBudgetInr,
          },
        },
      });
      return { sessionId, userId, expiresAt: input.expiresAt };
    },

    async findSessionByTokenHash(tokenHash) {
      return sessions.get(tokenHash) ?? null;
    },

    async touchSessionLastUsed() {
      // No-op in memory
    },
  };

  return { store, users, sessions };
}

describe("Phase 3B — Evaluation token auth & profiles", () => {
  it("creates a fresh user, profile, and hashed session for each POST /api/eval/token call", async () => {
    const { store, users, sessions } = createInMemoryAuthStore();
    const app = createApp({
      env: createAuthEnv(),
      checkDatabase: async () => "connected",
      authStore: store,
    });

    const first = await request(app)
      .post("/api/eval/token")
      .send({
        diet: "eggetarian",
        allergens: ["peanut", "shellfish"],
        city: "Bengaluru",
        budget: 500,
      });

    const second = await request(app)
      .post("/api/eval/token")
      .send({
        diet: "jain",
        allergens: ["dairy"],
        city: "Mumbai",
        budget: 750,
      });

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(first.headers["cache-control"]).toBe("no-store");
    expect(first.headers["pragma"]).toBe("no-cache");

    const firstBody = evalTokenResponseSchema.parse(first.body);
    const secondBody = evalTokenResponseSchema.parse(second.body);

    expect(Object.keys(first.body)).toEqual(["token"]);
    expect(isWellFormedEvalToken(firstBody.token)).toBe(true);
    expect(isWellFormedEvalToken(secondBody.token)).toBe(true);
    expect(firstBody.token).not.toBe(secondBody.token);

    // Fresh user + session per request
    expect(users.size).toBe(2);
    expect(sessions.size).toBe(2);

    // Plaintext bearer tokens must never be persisted
    for (const storedHash of sessions.keys()) {
      expect(storedHash).not.toBe(firstBody.token);
      expect(storedHash).not.toBe(secondBody.token);
      expect(storedHash).toMatch(/^[a-f0-9]{64}$/);
    }

    // Stored profiles preserve exact diet (including eggetarian) and passwordHash is salted scrypt
    const firstStored = users.get("u-1")!;
    expect(firstStored.dietPreference).toBe("EGGETARIAN");
    expect(firstStored.allergens).toEqual(["PEANUTS", "SHELLFISH"]);
    expect(firstStored.city).toBe("Bengaluru");
    expect(firstStored.defaultBudgetInr).toBe(500);
    expect(firstStored.passwordHash.startsWith("scrypt$")).toBe(true);

    const secondStored = users.get("u-2")!;
    expect(secondStored.dietPreference).toBe("JAIN");
    expect(secondStored.dietaryRestrictions).toEqual(["JAIN", "VEGETARIAN", "EGG_FREE"]);

    // Issued token authenticates GET /api/me and returns profile without sensitive fields
    const me = await request(app)
      .get("/api/me")
      .set("Authorization", `Bearer ${firstBody.token}`);
    expect(me.status).toBe(200);
    expect(me.headers["cache-control"]).toBe("no-store");

    const meBody = authenticatedUserResponseSchema.parse(me.body);
    expect(meBody.user.id).toBe("u-1");
    expect(meBody.user.role).toBe("EVAL");
    expect(meBody.profile).toEqual({
      diet: "eggetarian",
      dietaryRestrictions: [],
      allergens: ["peanut", "shellfish"],
      city: "Bengaluru",
      budget: 500,
    });
    const rawMeJson = JSON.stringify(me.body);
    expect(rawMeJson).not.toContain(firstBody.token);
    expect(rawMeJson).not.toContain("passwordHash");
    expect(rawMeJson).not.toContain("tokenHash");
  });

  it("rejects invalid request payloads with 400 VALIDATION_ERROR", async () => {
    const { store, sessions } = createInMemoryAuthStore();
    const app = createApp({
      env: createAuthEnv(),
      checkDatabase: async () => "connected",
      authStore: store,
    });

    const invalidCases = [
      { diet: "vegan", allergens: [], city: "Bengaluru", budget: 500 },
      { diet: "veg", allergens: ["peanuts"], city: "Bengaluru", budget: 500 },
      { diet: "veg", allergens: [], city: "UnknownCity", budget: 500 },
      { diet: "veg", allergens: [], city: "Bengaluru", budget: 0 },
      { diet: "veg", allergens: [], city: "Bengaluru", budget: -50 },
      { diet: "veg", allergens: [], city: "Bengaluru", budget: 499.99 },
      { diet: "veg", allergens: [], city: "Bengaluru", budget: "500" },
      { diet: "veg", allergens: [], city: "Bengaluru", budget: 500, role: "ADMIN" },
    ];

    for (const payload of invalidCases) {
      const response = await request(app).post("/api/eval/token").send(payload);
      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe("VALIDATION_ERROR");
    }
    expect(sessions.size).toBe(0);
  });

  it("rejects missing, malformed, unknown, revoked, and mismatched-secret tokens", async () => {
    const { store, sessions } = createInMemoryAuthStore();
    const app = createApp({
      env: createAuthEnv(),
      checkDatabase: async () => "connected",
      authStore: store,
    });

    // Missing header
    const missing = await request(app).get("/api/me");
    expect(missing.status).toBe(401);
    expect(missing.body.error.code).toBe("MISSING_AUTH_TOKEN");

    // Non-bearer scheme
    const badScheme = await request(app)
      .get("/api/me")
      .set("Authorization", "Basic dXNlcjpwYXNz");
    expect(badScheme.status).toBe(401);
    expect(badScheme.body.error.code).toBe("MISSING_AUTH_TOKEN");

    // Malformed / unknown token
    const malformed = await request(app)
      .get("/api/me")
      .set("Authorization", "Bearer not-a-real-token");
    expect(malformed.status).toBe(401);
    expect(malformed.body.error.code).toBe("INVALID_TOKEN");

    const issued = await request(app).post("/api/eval/token").send({
      diet: "veg",
      allergens: [],
      city: "Delhi",
      budget: 400,
    });
    const { token } = evalTokenResponseSchema.parse(issued.body);

    // Token signed under a different secret cannot authenticate
    const altApp = createApp({
      env: createAuthEnv({ EVAL_TOKEN_SECRET: ALT_SECRET }),
      checkDatabase: async () => "connected",
      authStore: store,
    });
    const wrongSecret = await request(altApp)
      .get("/api/me")
      .set("Authorization", `Bearer ${token}`);
    expect(wrongSecret.status).toBe(401);
    expect(wrongSecret.body.error.code).toBe("INVALID_TOKEN");

    // Revoked session is rejected
    const [sessionRecord] = sessions.values();
    sessionRecord!.revokedAt = new Date();
    const revoked = await request(app)
      .get("/api/me")
      .set("Authorization", `Bearer ${token}`);
    expect(revoked.status).toBe(401);
    expect(revoked.body.error.code).toBe("TOKEN_REVOKED");
  });

  it("rejects expired tokens with 401 TOKEN_EXPIRED", async () => {
    const { store } = createInMemoryAuthStore();
    let currentTime = new Date("2026-12-22T02:00:00.000Z");

    const app = createApp({
      env: createAuthEnv({ EVAL_TOKEN_TTL_SECONDS: "60" }),
      checkDatabase: async () => "connected",
      authStore: store,
      now: () => currentTime,
    });

    const issued = await request(app).post("/api/eval/token").send({
      diet: "nonveg",
      allergens: ["egg"],
      city: "Pune",
      budget: 800,
    });
    expect(issued.status).toBe(201);
    const { token } = evalTokenResponseSchema.parse(issued.body);

    // Valid at +59s
    currentTime = new Date("2026-12-22T02:00:59.000Z");
    const stillValid = await request(app)
      .get("/api/me")
      .set("Authorization", `Bearer ${token}`);
    expect(stillValid.status).toBe(200);

    // Expired at +60s
    currentTime = new Date("2026-12-22T02:01:00.000Z");
    const expired = await request(app)
      .get("/api/me")
      .set("Authorization", `Bearer ${token}`);
    expect(expired.status).toBe(401);
    expect(expired.body.error.code).toBe("TOKEN_EXPIRED");
  });

  it("returns 500 AUTH_NOT_CONFIGURED when EVAL_TOKEN_SECRET is unset", async () => {
    const { store } = createInMemoryAuthStore();
    const app = createApp({
      env: parseApiEnv({
        NODE_ENV: "test",
        CORS_ORIGINS: "http://localhost:3000",
      }),
      checkDatabase: async () => "connected",
      authStore: store,
    });

    const response = await request(app).post("/api/eval/token").send({
      diet: "veg",
      allergens: [],
      city: "Hyderabad",
      budget: 450,
    });
    expect(response.status).toBe(500);
    expect(response.body.error.code).toBe("AUTH_NOT_CONFIGURED");
  });

  it("returns 503 when database authStore is unavailable", async () => {
    const app = createApp({
      env: createAuthEnv(),
      checkDatabase: async () => "unconfigured",
    });

    const response = await request(app).post("/api/eval/token").send({
      diet: "veg",
      allergens: [],
      city: "Chennai",
      budget: 350,
    });
    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe("DATABASE_UNAVAILABLE");
  });

  it("handles database failures without leaking internal errors or tokens", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const failingStore: EvalAuthStore = {
        async createEvalSession() {
          throw new Error("Simulated Neon outage with secret=do-not-leak");
        },
        async findSessionByTokenHash() {
          throw new Error("Simulated lookup failure with token=do-not-leak");
        },
      };

      const app = createApp({
        env: createAuthEnv(),
        checkDatabase: async () => "connected",
        authStore: failingStore,
      });

      const createRes = await request(app).post("/api/eval/token").send({
        diet: "veg",
        allergens: ["soy"],
        city: "Bengaluru",
        budget: 600,
      });
      expect(createRes.status).toBe(500);
      expect(createRes.body.error.code).toBe("INTERNAL_ERROR");
      expect(JSON.stringify(createRes.body)).not.toContain("do-not-leak");
      expect(JSON.stringify(createRes.body)).not.toContain("Neon outage");

      const fakeToken = `tg_eval_${"A".repeat(43)}`;
      const authRes = await request(app)
        .get("/api/me")
        .set("Authorization", `Bearer ${fakeToken}`);
      expect(authRes.status).toBe(500);
      expect(authRes.body.error.code).toBe("INTERNAL_ERROR");
      expect(JSON.stringify(authRes.body)).not.toContain("do-not-leak");
      expect(JSON.stringify(authRes.body)).not.toContain(fakeToken);

      // Console log must never include secret/token material
      const loggedOutput = errorSpy.mock.calls.flat().join(" ");
      expect(loggedOutput).not.toContain("do-not-leak");
      expect(loggedOutput).not.toContain(fakeToken);
    } finally {
      errorSpy.mockRestore();
    }
  });
});
