import { describe, expect, it } from "vitest";

import { inferType } from "../../src/inferrer/type-inferrer.js";

describe("inferType (key-based)", () => {
  it("should infer url for keys ending in _URL", () => {
    expect(inferType("DATABASE_URL", "postgres://localhost/db")).toBe("url");
  });

  it("should infer email for keys ending in _EMAIL", () => {
    expect(inferType("SUPPORT_EMAIL", "help@example.com")).toBe("email");
  });

  it("should infer email for keys ending in _FROM", () => {
    expect(inferType("SMTP_FROM", "no-reply@example.com")).toBe("email");
  });

  it("should infer boolean for keys starting with ENABLE_", () => {
    expect(inferType("ENABLE_FEATURE_X", "1")).toBe("boolean");
  });

  it("should infer boolean for keys starting with DISABLE_", () => {
    expect(inferType("DISABLE_FEATURE_X", "0")).toBe("boolean");
  });

  it("should infer boolean for keys starting with IS_", () => {
    expect(inferType("IS_ENABLED", "yes")).toBe("boolean");
  });

  it("should infer boolean for keys starting with DEBUG", () => {
    expect(inferType("DEBUG_MODE", "off")).toBe("boolean");
  });

  it("should infer boolean for keys starting with FEATURE_", () => {
    expect(inferType("FEATURE_BETA", "on")).toBe("boolean");
  });

  it("should infer number for key PORT", () => {
    expect(inferType("PORT", "3000")).toBe("number");
  });

  it("should infer number for keys ending in _PORT", () => {
    expect(inferType("HTTP_PORT", "8080")).toBe("number");
  });

  it("should prioritize key-based rules over value-based rules when both fit", () => {
    expect(inferType("ENABLE_FLAG", "1")).toBe("boolean");
    expect(inferType("FEATURE_LIMIT", "0")).toBe("boolean");
  });

  it("should use the key alone when there is no example value", () => {
    expect(inferType("REDIS_URL", "")).toBe("url");
    expect(inferType("SMTP_FROM", "")).toBe("email");
    expect(inferType("DEBUG", "")).toBe("boolean");
    expect(inferType("PORT", "")).toBe("number");
  });
});

describe("inferType (key and example disagree)", () => {
  it.each([
    ["DEBUG", "app:*", "string"],
    ["DATE_FROM", "2026-01-01", "string"],
    ["API_URL", "localhost:3000", "string"],
    ["REDIS_URL", "3000", "number"],
    ["API_PORT", "true", "boolean"],
    ["FEATURE_HOME", "https://example.com", "url"],
  ])("should discard the key rule for %s=%s", (key, value, expected) => {
    expect(inferType(key, value)).toBe(expected);
  });

  it("should keep identifiers that look like numbers as strings", () => {
    expect(inferType("PHONE", "0034600")).toBe("string");
    expect(inferType("ACCOUNT_ID", "123456789012345678")).toBe("string");
    expect(inferType("RATIO", "0.5")).toBe("number");
    expect(inferType("RETRIES", "0")).toBe("number");
  });

  it("should not override a custom rule with the example", () => {
    const extraRules = [
      { id: "custom", priority: 1, match: (key: string) => key === "FLAG", type: "json" as const },
    ];
    expect(inferType("FLAG", "text", { extraRules })).toBe("json");
  });
});

// ---------------------------------------------------------------------------
// BUG-02 — comma-separated URL values must not be inferred as url
// ---------------------------------------------------------------------------

describe("BUG-02 — comma-separated URLs must not be inferred as url type", () => {
  it("should infer string for a comma-separated list of URLs", () => {
    // Pre-fix: the URL regex matched the leading scheme fragment and returned "url".
    // Values like ALLOWED_ORIGINS=https://a.com,https://b.com are CORS allowlists
    // that should be treated as plain strings, not URL types.
    expect(inferType("ALLOWED_ORIGINS", "https://example.com,https://www.example.com")).toBe(
      "string",
    );
  });

  it("should still infer url for a single valid URL value (non-regression)", () => {
    expect(inferType("HOMEPAGE_URL_VALUE", "https://example.com")).toBe("url");
  });

  it("should infer string for comma-separated values with mixed schemes", () => {
    expect(inferType("CORS_ORIGINS", "http://localhost:3000,https://app.example.com")).toBe(
      "string",
    );
  });
});
