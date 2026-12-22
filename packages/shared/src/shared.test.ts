import { describe, expect, it } from "vitest";
import {
  DIET_OPTIONS,
  MCP_TOOL_NAMES,
  REQUIRED_ENDPOINTS,
  evalTokenRequestSchema,
  healthResponseSchema,
  normalizeApiBaseUrl,
  parseApiEnv,
  parseCorsOrigins,
  resolveApiPort,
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

  it("accepts all required eval token diet options including eggetarian", () => {
    expect(DIET_OPTIONS).toEqual(["veg", "jain", "eggetarian", "nonveg"]);
    for (const diet of DIET_OPTIONS) {
      const parsed = evalTokenRequestSchema.parse({
        diet,
        allergens: ["peanut", "peanut", "dairy"],
        city: "bengaluru",
        budget: 500,
      });
      expect(parsed.diet).toBe(diet);
      expect(parsed.allergens).toEqual(["peanut", "dairy"]);
      expect(parsed.city).toBe("Bengaluru");
      expect(parsed.budget).toBe(500);
    }
  });

  it("rejects invalid eval token inputs and unknown fields", () => {
    expect(
      evalTokenRequestSchema.safeParse({
        diet: "keto",
        allergens: [],
        city: "Bengaluru",
        budget: 500,
      }).success,
    ).toBe(false);
    expect(
      evalTokenRequestSchema.safeParse({
        diet: "veg",
        allergens: ["unknown_allergen"],
        city: "Bengaluru",
        budget: 500,
      }).success,
    ).toBe(false);
    expect(
      evalTokenRequestSchema.safeParse({
        diet: "veg",
        allergens: [],
        city: "Atlantis",
        budget: 500,
      }).success,
    ).toBe(false);
    for (const badBudget of [0, -100, 499.5, "500"]) {
      expect(
        evalTokenRequestSchema.safeParse({
          diet: "veg",
          allergens: [],
          city: "Bengaluru",
          budget: badBudget,
        }).success,
      ).toBe(false);
    }
    expect(
      evalTokenRequestSchema.safeParse({
        diet: "veg",
        allergens: [],
        city: "Bengaluru",
        budget: 500,
        role: "ADMIN",
      }).success,
    ).toBe(false);
  });

  it("validates EVAL_TOKEN_TTL_SECONDS bounds", () => {
    expect(parseApiEnv({}).EVAL_TOKEN_TTL_SECONDS).toBe(3600);
    expect(() => parseApiEnv({ EVAL_TOKEN_TTL_SECONDS: "10" })).toThrow(
      /EVAL_TOKEN_TTL_SECONDS/,
    );
    expect(() => parseApiEnv({ EVAL_TOKEN_TTL_SECONDS: "999999" })).toThrow(
      /EVAL_TOKEN_TTL_SECONDS/,
    );
  });

  it("prefers Render PORT over API_PORT and normalizes public API URLs", () => {
    expect(resolveApiPort(parseApiEnv({ API_PORT: "4000" }))).toBe(4000);
    expect(resolveApiPort(parseApiEnv({ PORT: "10000", API_PORT: "4000" }))).toBe(10000);
    expect(resolveApiPort(parseApiEnv({ PORT: "", API_PORT: "4100" }))).toBe(4100);
    expect(() => parseApiEnv({ PORT: "99999" })).toThrow(/PORT/);

    expect(normalizeApiBaseUrl("https://api.example.com///")).toBe("https://api.example.com");
    expect(normalizeApiBaseUrl("  https://api.example.com/ ")).toBe("https://api.example.com");
    expect(normalizeApiBaseUrl("")).toBe("http://localhost:4000");
    expect(parseCorsOrigins("https://web.example.com/, https://other.example.com///")).toEqual([
      "https://web.example.com",
      "https://other.example.com",
    ]);
  });
});
