import request from "supertest";
import { describe, expect, it } from "vitest";
import { healthResponseSchema, parseApiEnv } from "@twiggy/shared";
import { createApp } from "./app.js";

const baseEnv = parseApiEnv({
  NODE_ENV: "test",
  CORS_ORIGINS: "http://localhost:3000",
});

describe("@twiggy/api", () => {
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
