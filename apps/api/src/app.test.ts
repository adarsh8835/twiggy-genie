import request from "supertest";
import { describe, expect, it } from "vitest";
import { healthResponseSchema, parseApiEnv } from "@twiggy/shared";
import { createApp } from "./app.js";

const baseEnv = parseApiEnv({
  NODE_ENV: "test",
  CORS_ORIGINS: "http://localhost:3000",
});

describe("@twiggy/api", () => {
  it("returns friendly service info JSON on GET / without leaking internals", async () => {
    const app = createApp({
      env: baseEnv,
      checkDatabase: async () => "unconfigured",
    });

    const response = await request(app).get("/");
    expect(response.status).toBe(200);
    expect(response.headers["content-type"]).toMatch(/application\/json/i);
    expect(response.body).toEqual({
      service: "Twiggy Genie API",
      status: "ok",
      message: "Twiggy Genie backend is running.",
      health: "/health",
      mcp: "/mcp",
      documentation: "https://github.com/adarsh8835/twiggy-genie",
    });
  });

  it("keeps protected endpoints rejecting unauthenticated requests", async () => {
    const app = createApp({
      env: baseEnv,
      checkDatabase: async () => "unconfigured",
    });

    const meRes = await request(app).get("/api/me");
    const cartRes = await request(app).get("/api/cart");
    const mcpPostRes = await request(app).post("/mcp").send({});
    const mcpGetRes = await request(app).get("/mcp");
    expect(meRes.status).toBe(401);
    expect(cartRes.status).toBe(401);
    expect(mcpPostRes.status).toBe(401);
    expect(mcpGetRes.status).toBe(401);
  });

  it("returns 200 ok with unconfigured database when DATABASE_URL is absent", async () => {
    const app = createApp({
      env: baseEnv,
      checkDatabase: async () => "unconfigured",
    });

    const response = await request(app).get("/health");
    expect(response.status).toBe(200);
    expect(response.headers["x-request-id"]).toBeTruthy();

    const parsed = healthResponseSchema.parse(response.body);
    expect(parsed.status).toBe("ok");
    expect(parsed.checks.database).toBe("unconfigured");
  });

  it("returns 503 degraded when configured database is unreachable", async () => {
    const app = createApp({
      env: baseEnv,
      checkDatabase: async () => "disconnected",
    });

    const response = await request(app).get("/health");
    expect(response.status).toBe(503);
    const parsed = healthResponseSchema.parse(response.body);
    expect(parsed.status).toBe("degraded");
    expect(parsed.checks.database).toBe("disconnected");
  });

  it("returns structured 404 error with requestId for unimplemented routes", async () => {
    const app = createApp({
      env: baseEnv,
      checkDatabase: async () => "unconfigured",
    });

    const response = await request(app).get("/does-not-exist");
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("NOT_FOUND");
    expect(response.body.error.requestId).toBeTruthy();
  });

  it("blocks disallowed CORS origins", async () => {
    const app = createApp({
      env: baseEnv,
      checkDatabase: async () => "unconfigured",
    });

    const response = await request(app)
      .get("/health")
      .set("Origin", "https://evil.example.com");
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("CORS_FORBIDDEN");
  });
});
