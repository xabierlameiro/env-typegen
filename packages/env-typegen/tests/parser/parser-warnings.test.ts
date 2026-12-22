import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { runCli } from "../../src/cli.js";
import { loadValidationContract } from "../../src/contract.js";
import { parseCommentBlock } from "../../src/parser/comment-parser.js";
import { parseEnvFileContent } from "../../src/parser/env-parser.js";
import { loadEnvSource } from "../../src/validation/env-source.js";

function parse(...lines: string[]) {
  return parseEnvFileContent(lines.join("\n"), ".env.example");
}

describe("parser warnings", () => {
  it("should report a line that is not a declaration and keep the rest", () => {
    const { vars, warnings } = parse("A=1", "", "B=2", "sk_live_SECRET", "C=3");
    expect(vars.map(({ key }) => key)).toEqual(["A", "B", "C"]);
    expect(warnings).toMatchObject([{ code: "ENV_UNPARSED_LINE", line: 4 }]);
    expect(JSON.stringify(warnings)).not.toContain("SECRET");
  });

  it("should report the line that opens an unterminated quote", () => {
    const { vars, warnings } = parse("A=1", 'KEY="SECRET', "B=2");
    expect(vars).toHaveLength(3);
    expect(warnings).toMatchObject([{ code: "ENV_UNPARSED_LINE", line: 2, key: "KEY" }]);
    expect(JSON.stringify(warnings)).not.toContain("SECRET");
  });

  it("should report text after a closing quote, also when the quote swallows other lines", () => {
    const { vars, warnings } = parse('A="1" SECRET', 'B="abc', "C=1", 'D="x"', 'E="ok" # note');
    expect(vars.map(({ key }) => key)).toEqual(["A", "B", "E"]);
    expect(warnings).toMatchObject([
      { code: "ENV_UNPARSED_LINE", line: 1, key: "A" },
      { code: "ENV_UNPARSED_LINE", line: 2, key: "B" },
    ]);
    expect(JSON.stringify(warnings)).not.toContain("SECRET");
  });

  it("should read a file with BOM and CRLF", () => {
    const { vars, warnings } = parse("\uFEFFA=1\r", 'B="2"\r', "");
    expect(vars.map(({ key, rawValue }) => [key, rawValue])).toEqual([
      ["A", "1"],
      ["B", "2"],
    ]);
    expect(warnings).toBeUndefined();
  });

  it("should report every discarded duplicate in line order", () => {
    const { vars, warnings } = parse("A=1", "A=2", "oops", "A=3");
    expect(vars).toMatchObject([{ key: "A", rawValue: "3" }]);
    expect(warnings?.map(({ code, line }) => [code, line])).toEqual([
      ["ENV_DUPLICATE_KEY", 1],
      ["ENV_DUPLICATE_KEY", 2],
      ["ENV_UNPARSED_LINE", 3],
    ]);
  });
});

describe("annotations", () => {
  it("should make a variable with an example optional with @optional", () => {
    expect(parse("# @optional", "LOG_LEVEL=info").vars).toMatchObject([
      { isRequired: false, isOptional: true },
    ]);
  });

  it("should make an empty variable required with @required", () => {
    expect(parse("# @required", "API_KEY=").vars).toMatchObject([
      { isRequired: true, isOptional: false },
    ]);
  });

  it("should prefer @required and report the conflict", () => {
    const { vars, warnings } = parse("# @optional", "# @required", "A=1");
    expect(vars).toMatchObject([{ isRequired: true, isOptional: false }]);
    expect(warnings).toMatchObject([{ code: "ENV_INVALID_ANNOTATION", line: 2, key: "A" }]);
  });

  it("should report an invalid type and use the inferred one", () => {
    const { vars, warnings } = parse("# @type integer", "PORT=3000");
    expect(vars).toMatchObject([{ inferredType: "number" }]);
    expect(vars[0]?.annotatedType).toBeUndefined();
    expect(warnings?.[0]?.message).toMatch(/Line 1: .*@type: expected one of string, number/);
  });

  it("should report a misspelled annotation and not use it as description", () => {
    const { vars, warnings } = parse("# @requierd", "# Real description", "A=");
    expect(vars).toMatchObject([{ isRequired: false, description: "Real description" }]);
    expect(warnings).toMatchObject([{ code: "ENV_INVALID_ANNOTATION", line: 1 }]);
    expect(warnings?.[0]?.message).toContain("@requierd");
  });

  it("should report a range on a variable that is not a number", () => {
    expect(parse("# @min 1", "REPLICAS=").warnings).toMatchObject([
      { code: "ENV_INVALID_ANNOTATION", key: "REPLICAS" },
    ]);
    expect(parse("# @min 1", "# @type number", "REPLICAS=").warnings).toBeUndefined();
  });

  it.each(["@enum", "@min abc", "@max", "@runtime browser", "@required yes", "@toString"])(
    "should report %s",
    (annotation) => {
      expect(parse(`# ${annotation}`, "A=1").warnings).toMatchObject([
        { code: "ENV_INVALID_ANNOTATION", line: 1 },
      ]);
    },
  );
});

describe("long annotations", () => {
  it("should not slow down with many spaces before a line break", () => {
    const start = performance.now();
    parseCommentBlock([`# @a ${" ".repeat(100_000)}x\ny`]);
    expect(performance.now() - start).toBeLessThan(1000);
  });
});

describe("references", () => {
  it("should keep the value and infer string", () => {
    expect(parse("API_URL=${HOST}/api").vars).toMatchObject([
      { rawValue: "${HOST}/api", inferredType: "string" },
    ]);
  });

  it("should let @type win", () => {
    expect(parse("# @type url", "API_URL=${HOST}/api").vars).toMatchObject([
      { annotatedType: "url" },
    ]);
  });
});

describe("one reader for every command", () => {
  let dir: string;
  let filePath: string;
  const warned = vi.fn<(message: string) => void>();

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "env-typegen-reader-"));
    filePath = path.join(dir, ".env.example");
    warned.mockClear();
    vi.spyOn(console, "warn").mockImplementation(warned);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await rm(dir, { recursive: true, force: true });
  });

  it("should give the same keys to generate and check", async () => {
    await writeFile(filePath, 'export A=1\nlower_case=x\nB="2" # note\n');
    const contract = await loadValidationContract({ fallbackExamplePath: filePath, cwd: dir });
    const values = await loadEnvSource({ filePath });
    expect(values).toEqual({ A: "1", lower_case: "x", B: "2" });
    expect(Object.keys(contract.variables)).toEqual(Object.keys(values));
  });

  it("should count the variables it generates and warn without the content", async () => {
    await writeFile(filePath, 'A=1\nB="x\nY=2"\nC=\nA=3\nD=1\nE=1\nSECRET LINE\n');
    const logged = vi.spyOn(console, "log").mockImplementation(() => undefined);
    await runCli(["--no-format"], dir);
    expect(logged.mock.calls.flat().join("\n")).toContain("Found .env.example (5 variables)");
    const warnings = warned.mock.calls.flat().join("\n");
    expect(warnings).toContain("ENV_UNPARSED_LINE");
    expect(warnings).not.toContain("SECRET");
  });

  it("should warn when reading a file to validate", async () => {
    await writeFile(filePath, "A=1\nSECRET LINE\n");
    await loadEnvSource({ filePath });
    expect(warned.mock.calls.flat().join("\n")).toMatch(/ENV_UNPARSED_LINE.*Line 2/);
  });
});
