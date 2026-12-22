import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import * as dotenvCodegen from "../src/index.js";

const ROOT = path.resolve(import.meta.dirname, "..");
const INDEX_SOURCE = readFileSync(path.join(ROOT, "src/index.ts"), "utf8");
const API_REFERENCE = readFileSync(path.join(ROOT, "../../content/docs/api.mdx"), "utf8");

const FUNCTIONS = [
  "defineConfig",
  "defineContract",
  "generateDeclaration",
  "generateT3Env",
  "generateTypeScriptTypes",
  "generateZodSchema",
  "inferType",
  "loadConfig",
  "loadContract",
  "parseEnvFile",
  "parseEnvFileContent",
  "runGenerate",
  "validateEnv",
];

const TYPES = [
  "DotenvCodegenConfig",
  "DotenvCodegenPlugin",
  "EnvContract",
  "EnvContractEntry",
  "EnvVarRuntime",
  "EnvVarType",
  "GeneratorName",
  "InferenceRule",
  "ParsedEnvFile",
  "ParsedEnvVar",
  "PluginReference",
  "RunGenerateOptions",
  "ValidateEnvOptions",
  "ValidationIssue",
  "ValidationReport",
];

function exportedTypes(source: string): string[] {
  return [...source.matchAll(/export type \{([^}]*)\}/g)]
    .flatMap(([, names]) => (names ?? "").split(","))
    .map((name) => name.trim())
    .filter((name) => name !== "");
}

describe("public API", () => {
  it("should export exactly the documented functions", () => {
    expect(Object.keys(dotenvCodegen).toSorted()).toEqual(FUNCTIONS);
  });

  it("should export exactly the documented types", () => {
    expect(exportedTypes(INDEX_SOURCE).toSorted()).toEqual(TYPES);
  });

  it.each([...FUNCTIONS, ...TYPES])("should document %s in the API reference", (name) => {
    expect(API_REFERENCE).toMatch(new RegExp(String.raw`^#{2,4} \`${name}\`$`, "m"));
  });

  it("should parse and generate output through the public exports", () => {
    const parsed = dotenvCodegen.parseEnvFileContent(
      "APP_URL=https://example.com\nAPP_PORT=3000\n",
      "/tmp/.env.example",
    );

    const generatedTypescript = dotenvCodegen.generateTypeScriptTypes(parsed);
    const generatedZod = dotenvCodegen.generateZodSchema(parsed);

    expect(generatedTypescript).toContain("APP_URL");
    expect(generatedTypescript).toContain("APP_PORT");
    expect(generatedZod).toContain("urlText");
    expect(generatedZod).toContain("numberText");
  });
});
