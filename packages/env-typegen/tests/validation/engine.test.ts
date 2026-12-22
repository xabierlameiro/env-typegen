import { describe, expect, it } from "vitest";

import type { EnvContract, EnvContractEntry } from "../../src/schema/schema-model.js";
import { validateEnv, validateSources } from "../../src/validation/engine.js";

function contractOf(...vars: (Partial<EnvContractEntry> & { name: string })[]): EnvContract {
  return { vars: vars.map((entry) => ({ expectedType: "string", required: true, ...entry })) };
}

/** `CODE severity KEY` of each issue. */
function summarize(report: ReturnType<typeof validateEnv>): string[] {
  return report.issues.map(({ code, severity, key }) => `${code} ${severity} ${key}`);
}

const PORT = {
  name: "PORT",
  expectedType: "number",
  constraints: { min: 1, max: 5000 },
} as const;

describe("validateEnv", () => {
  it("should report a missing and an empty required variable alike", () => {
    const contract = contractOf({ name: "KEY" });
    expect(summarize(validateEnv(contract, {}))).toEqual(["ENV_MISSING error KEY"]);
    expect(summarize(validateEnv(contract, { KEY: "" }))).toEqual(["ENV_MISSING error KEY"]);
    expect(validateEnv(contract, { KEY: "x" }).status).toBe("ok");
  });

  it("should not find inherited properties", () => {
    expect(summarize(validateEnv(contractOf({ name: "constructor" }), {}))).toHaveLength(1);
  });

  it("should accept a missing variable that is optional or has a default", () => {
    const contract = contractOf(
      { name: "OPTIONAL", expectedType: "url", required: false },
      { ...PORT, default: "3000" },
    );
    expect(validateEnv(contract, { PORT: "" }).issues).toEqual([]);
  });

  it("should tell a wrong type from a wrong value", () => {
    const contract = contractOf(PORT, { name: "MODE", enumValues: ["a", "b"] });
    expect(summarize(validateEnv(contract, { PORT: "x", MODE: "c" }))).toEqual([
      "ENV_INVALID_TYPE error PORT",
      "ENV_INVALID_VALUE error MODE",
    ]);
    const [issue] = validateEnv(contract, { PORT: "9999", MODE: "a" }).issues;
    expect(issue).toMatchObject({
      code: "ENV_INVALID_VALUE",
      expected: { type: "number", min: 1, max: 5000 },
      receivedType: "number",
    });
  });

  it("should not trim values", () => {
    const contract = contractOf({ name: "FLAG", expectedType: "boolean" });
    expect(validateEnv(contract, { FLAG: "true " }).status).toBe("fail");
  });

  it.each(["source: process", "source: file"])(
    "should treat undeclared variables by %s",
    (name) => {
      const source = name === "source: file" ? "file" : "process";
      const report = validateEnv(contractOf(), { PATH: "/bin" }, { source });
      expect(summarize(report)).toEqual(source === "file" ? ["ENV_EXTRA warning PATH"] : []);
      expect(report.status).toBe("ok");
    },
  );

  it("should not judge a reference of a file, and judge it in the process", () => {
    const contract = contractOf({ name: "API_URL", expectedType: "url" }, { name: "TEXT" });
    const values = { API_URL: "${HOST}/api", TEXT: "${HOST}" };
    expect(summarize(validateEnv(contract, values, { source: "file" }))).toEqual([
      "ENV_UNRESOLVED_REFERENCE warning API_URL",
    ]);
    expect(summarize(validateEnv(contract, values))).toEqual(["ENV_INVALID_TYPE error API_URL"]);
  });

  it("should report a secret that reaches the browser", () => {
    const contract = contractOf(
      { name: "NEXT_PUBLIC_TOKEN" },
      { name: "NEXT_PUBLIC_API_KEY", isSecret: false },
      { name: "KEY", runtime: "client", isSecret: true },
    );
    const values = { NEXT_PUBLIC_TOKEN: "x", NEXT_PUBLIC_API_KEY: "x", KEY: "x" };
    expect(summarize(validateEnv(contract, values))).toEqual([
      "ENV_SECRET_EXPOSED error NEXT_PUBLIC_TOKEN",
      "ENV_SECRET_EXPOSED error KEY",
    ]);
  });

  it("should only show values that are not secret, and only when asked", () => {
    const contract = contractOf(
      PORT,
      { name: "PIN", expectedType: "number", isSecret: true },
      { name: "DB_PASSWORD", expectedType: "number" },
      { name: "TOKEN_TTL", expectedType: "number", isSecret: false },
    );
    const values = {
      ...{ PORT: "v1", PIN: "v2", DB_PASSWORD: "v3", TOKEN_TTL: "v4" },
      ...{ EXTRA: "v5", EXTRA_SECRET: "v6" },
    };
    const run = (debugValues: boolean) =>
      validateEnv(contract, values, { source: "file", debugValues });
    expect(JSON.stringify(run(false))).not.toMatch(/"v\d"/);
    expect(run(true).issues.map(({ value }) => value)).toEqual([
      ...["v1", null, null, "v4"],
      ...["v5", null],
    ]);
  });

  it("should throw when the contract is not valid", () => {
    expect(() => validateEnv(contractOf({ name: "" }), {})).toThrow("Invalid contract");
  });
});

describe("validateSources", () => {
  const contract = contractOf(
    { name: "REDIS_URL", expectedType: "url" },
    { name: "SENTRY_DSN", required: false },
    { name: "PORT", expectedType: "number", default: "3000" },
  );
  const compare = (first: Record<string, string>, second: Record<string, string>) =>
    validateSources(
      contract,
      [
        { environment: ".env", values: first, kind: "file" },
        { environment: ".env.production", values: second, kind: "file" },
      ],
      { name: "diff", debugValues: true },
    );

  it("should report a variable that is missing in one environment", () => {
    const { issues } = compare({ REDIS_URL: "redis://a" }, {});
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ code: "ENV_MISSING", environment: ".env.production" });
  });

  it("should ignore different values and what may be missing", () => {
    const { issues } = compare(
      { REDIS_URL: "redis://a" },
      { REDIS_URL: "https://b.com:1", SENTRY_DSN: "1.2.3", PORT: "1" },
    );
    expect(issues).toEqual([]);
  });
});
