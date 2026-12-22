import { describe, expect, it } from "vitest";
import {
  MCP_TOOL_NAMES,
  REQUIRED_ENDPOINTS,
  healthResponseSchema,
  parseApiEnv,
  parseCorsOrigins,
} from "./index.js";

describe("@twiggy/shared", () => {
  it("defines the exact 8 required MCP tool names", () => {
    expect(MCP_TOOL_NAMES).toEqual([
      "search_restaurants",
      "get_menu",
      "add_to_cart",
      "view_cart",
      "preview_order",
      "place_order",
      "track_order",
      "cancel_order",
    ]);
  });

  it("defines the exact required hackathon endpoints", () => {
    expect(REQUIRED_ENDPOINTS.evalToken).toBe("/api/eval/token");
    expect(REQUIRED_ENDPOINTS.mcp).toBe("/mcp");
  });

  it("validates API env defaults without requiring secrets in Phase 1", () => {
    const env = parseApiEnv({});
    expect(env.NODE_ENV).toBe("development");
    expect(env.API_PORT).toBe(4000);
    expect(env.MCP_PATH).toBe("/mcp");
    expect(env.DATABASE_URL).toBeUndefined();
  });

  it("rejects malformed DATABASE_URL and short JWT_SECRET", () => {
    expect(() => parseApiEnv({ DATABASE_URL: "mysql://bad" })).toThrow(
      /DATABASE_URL/,
    );
    expect(() => parseApiEnv({ JWT_SECRET: "too-short" })).toThrow(/JWT_SECRET/);
  });

  it("parses comma-separated CORS origins cleanly", () => {
    expect(
      parseCorsOrigins("http://localhost:3000, https://twiggy.example.com ,"),
    ).toEqual(["http://localhost:3000", "https://twiggy.example.com"]);
  });

  it("validates health response schema", () => {
    const parsed = healthResponseSchema.parse({
      status: "ok",
      service: "twiggy-genie-api",
      version: "0.1.0",
      timestamp: new Date().toISOString(),
      uptimeSeconds: 1.5,
      checks: { database: "unconfigured" },
    });
    expect(parsed.status).toBe("ok");
  });
});
