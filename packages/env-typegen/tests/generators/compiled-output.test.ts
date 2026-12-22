import path from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { GeneratorName } from "../../src/config.js";
import { generationHint } from "../../src/generation-hint.js";
import { generateDeclaration } from "../../src/generators/declaration-generator.js";
import { generateT3Env } from "../../src/generators/t3-generator.js";
import { generateTypeScriptTypes } from "../../src/generators/typescript-generator.js";
import { toVariableModels } from "../../src/generators/variable-model.js";
import { generateZodSchema } from "../../src/generators/zod-generator.js";
import { contractFromParsed } from "../../src/contract.js";
import { parseEnvFileContent } from "../../src/parser/env-parser.js";
import type { EnvContract } from "../../src/schema/schema-model.js";
import { validateEnv } from "../../src/validation/engine.js";
import { matchesType } from "../../src/value-rules.js";
import { compile, type CompiledProject } from "../helpers/compile.js";

const COMPILE_TIMEOUT = 60_000;

function parse(...lines: string[]) {
  return parseEnvFileContent(lines.join("\n"), "/project/.env.example");
}

const ALL_TYPES = parse(
  "# @type string",
  "TEXT=x",
  "# @type number",
  "# @min -10",
  "# @max 5000",
  "NUM=1",
  "# @type boolean",
  "FLAG=true",
  "# @type url",
  "LINK=https://example.com",
  "# @type email",
  "MAIL=a@b.co",
  "# @type semver",
  "VERSION=1.0.0",
  "# @type json",
  "DATA={}",
  "# @enum a,b",
  "CHOICE=a",
  "NODE_ENV=development",
  "TZ=UTC",
  "",
  "OPT_TEXT=",
  "# @type number",
  "OPT_NUM=",
  "# @type url",
  "OPT_URL=",
  "# @enum a,b",
  "OPT_CHOICE=",
  "NEXT_PUBLIC_FLAG=true",
  "NEXT_PUBLIC_NAME=",
);

const HOSTILE = parse(
  "# @description */ globalThis.injected = 1; /*",
  String.raw`# @enum a"b,c\,</script>,d'e,${"${x}"},` + "`",
  "my-key.name=1",
  '# @description quote " back \\ slash ${globalThis.injected = 1} `',
  "1ST=1",
  "class=x",
  "__proto__=x",
  "constructor=x",
  "NEXT_PUBLIC_my-key=1",
);

const VALUES = [
  ...["", " ", "a", "a ", " a", "x", "b"],
  ...[" 3 ", "3", "-5", "+5", ".5", "5.", "1e3", "0x10", "Infinity", "NaN", "1_000", "007", "9999"],
  ...["true", "TRUE", "true ", "yes", "On", "y", "enabled", "1"],
  ...["false", "0", "no", "OFF", "n", "disabled", "maybe"],
  ...["localhost:3000", "HTTP://EXAMPLE.com", "http://a.com:80", "http:/a", "http://", "redis://h"],
  ...["postgres://u:p@h/db", "http://a b", "mailto:a@b.co", "a@b.co", " a@b.co ", "a@b", "a@b..co"],
  ...["1.2", "1.2.3", "1.2.3-beta.1+5", "v1.2.3", "[1]", '{"a":1}', ' {"a":1} ', "null", "{"],
];

const VALID: Record<string, string> = {
  ...{ TEXT: "x", NUM: "1", FLAG: "true", LINK: "https://example.com", MAIL: "a@b.co" },
  ...{ VERSION: "1.0.0", DATA: "{}", CHOICE: "a", NODE_ENV: "test", TZ: "UTC" },
  ...{ NEXT_PUBLIC_FLAG: "true" },
};
const KEYS = [
  ...["TEXT", "NUM", "FLAG", "LINK", "MAIL", "VERSION", "DATA", "CHOICE"],
  ...["OPT_TEXT", "OPT_NUM", "OPT_URL", "OPT_CHOICE"],
];

/** Prints, for each variable and value, `[value]` when it is accepted and `null` when not. */
function corpusScript(readEnv: string): string {
  return `
${readEnv}
const valid: Record<string, string> = ${JSON.stringify(VALID)};
const results: Record<string, unknown[]> = {};
for (const key of ${JSON.stringify(KEYS)}) {
  const row: unknown[] = [];
  for (const value of ${JSON.stringify(VALUES)}) {
    try {
      const env = (await read({ ...valid, [key]: value })) as Record<string, unknown>;
      row.push(env[key] === undefined ? ["undefined"] : [env[key]]);
    } catch {
      row.push(null);
    }
  }
  results[key] = row;
}
console.log(JSON.stringify(results));
export {};
`;
}

const READ_ZOD = `import { envSchema } from "./zod.js";
const read = async (env: Record<string, string>) => envSchema.parse(env);`;
const READ_T3 = `let round = 0;
const read = async (env: Record<string, string>) => {
  for (const key of Object.keys(process.env)) delete process.env[key];
  Object.assign(process.env, env);
  return ((await import(\`./t3.js?\${round++}\`)) as { env: unknown }).env;
};`;

function expectedRow(key: string): unknown[] {
  const model = toVariableModels(ALL_TYPES).find((item) => item.key === key);
  if (model === undefined) throw new Error(key);
  const { schemaType, enumValues, constraints, isOptional } = model;
  const { min = -Infinity, max = Infinity } = constraints;
  const isFalse = /^(?:false|0|no|off|n|disabled)$/i;
  return VALUES.map((value) => {
    if (value === "") return isOptional ? ["undefined"] : null;
    if (schemaType === "enum") return enumValues.includes(value) ? [value] : null;
    if (!matchesType(schemaType, value)) return null;
    if (schemaType === "boolean") return [!isFalse.test(value)];
    if (schemaType !== "number") return [value];
    return Number(value) >= min && Number(value) <= max ? [Number(value)] : null;
  });
}

describe("compiled output", () => {
  let project: CompiledProject;

  beforeAll(() => {
    project = compile({
      "env.ts": generateTypeScriptTypes(ALL_TYPES),
      // What Next.js and @types/node add to process.env.
      "platform.d.ts": `
/// <reference types="node" />
declare namespace NodeJS {
  interface ProcessEnv {
    readonly NODE_ENV: "development" | "production" | "test";
    TZ?: string;
  }
}`,
      "zod.ts": generateZodSchema(ALL_TYPES),
      "t3.ts": generateT3Env(ALL_TYPES),
      "types.ts": `
import type { ClientEnvVars, EnvVars, ServerEnvVars } from "./env";
import type { Env } from "./zod";
type Same<A, B> =
  (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;
type Flat<T> = { [K in keyof T]: T[K] };
export const isSame: Same<Flat<EnvVars>, Flat<Env>> = true;
export const required: string = process.env.LINK;
export const choice: "a" | "b" = process.env.CHOICE;
export const num: string = process.env.NUM;
export const mode: EnvVars["NODE_ENV"] = process.env.NODE_ENV;
export const client: keyof ClientEnvVars = "NEXT_PUBLIC_FLAG";
export const server: keyof ServerEnvVars = "LINK";
// @ts-expect-error optional
export const optional: string = process.env.OPT_URL;
// @ts-expect-error not in the enum
export const wrongChoice: EnvVars["CHOICE"] = "c";
`,
      "run-zod.ts": corpusScript(READ_ZOD),
      "run-t3.ts": corpusScript(READ_T3),
    });
  }, COMPILE_TIMEOUT);

  afterAll(() => project.remove());

  it("should type process.env and match EnvVars with the Zod type", () => {
    expect(project.errors).toEqual([]);
  });

  it("should accept and convert the same values in zod", () => {
    const actual = project.run("run-zod.ts");
    expect(actual).toEqual(Object.fromEntries(KEYS.map((key) => [key, expectedRow(key)])));
  });

  it("should accept and convert the same values in t3", () => {
    expect(project.run("run-t3.ts")).toEqual(project.run("run-zod.ts"));
  });

  it("should accept the same values in check", () => {
    const contract = contractFromParsed(ALL_TYPES);
    const accepted = (key: string) =>
      VALUES.map((value) => validateEnv(contract, { ...VALID, [key]: value }).status === "ok");
    const rows = project.run("run-zod.ts") as Record<string, unknown[]>;
    for (const key of KEYS) {
      expect(accepted(key), key).toEqual(rows[key]?.map((result) => result !== null));
    }
  });

  it("should read real values", () => {
    const rows = project.run("run-zod.ts") as Record<string, unknown[]>;
    const read = (key: string, value: string) => rows[key]?.[VALUES.indexOf(value)];
    expect(read("FLAG", "false")).toEqual([false]);
    expect(read("FLAG", "maybe")).toBeNull();
    expect(read("NUM", "")).toBeNull();
    expect(read("NUM", "9999")).toBeNull();
    expect(read("OPT_URL", "")).toEqual(["undefined"]);
    expect(read("LINK", "HTTP://EXAMPLE.com")).toEqual(["HTTP://EXAMPLE.com"]);
    expect(read("LINK", "localhost:3000")).toBeNull();
    expect(read("TEXT", " ")).toEqual([" "]);
    expect(read("VERSION", "1.2")).toBeNull();
  });
});

describe("compiled output with defaults", () => {
  const CONTRACT: EnvContract = {
    vars: [
      { name: "PORT", expectedType: "number", required: true, default: "3000" },
      { name: "FLAG", expectedType: "boolean", required: false, default: "off" },
      { name: "LINK", expectedType: "url", required: false, default: "https://example.com" },
      { name: "DATA", expectedType: "json", required: false, default: '{"a":"</script>"}' },
      { name: "TEXT", expectedType: "string", required: false, default: "" },
      {
        name: "MODE",
        expectedType: "string",
        required: true,
        enumValues: ["a", "b"],
        default: "b",
        description: "Mode",
      },
    ],
  };
  const EXPECTED = {
    ...{ PORT: 3000, FLAG: false, LINK: "https://example.com" },
    ...{ DATA: '{"a":"</script>"}', TEXT: "", MODE: "b" },
  };
  let project: CompiledProject;

  beforeAll(() => {
    project = compile({
      "env.ts": generateTypeScriptTypes(CONTRACT),
      "zod.ts": generateZodSchema(CONTRACT),
      "t3.ts": generateT3Env(CONTRACT),
      "types.ts": `
import type { EnvVars } from "./env";
import type { Env } from "./zod";
export const port = (env: EnvVars): number => env.PORT;
export const mode = (env: Env): "a" | "b" => env.MODE;
export const flag = (env: Env): boolean => env.FLAG;
// @ts-expect-error process.env does not have the default
export const raw: string = process.env.PORT;`,
      "run.ts": `
import { envSchema } from "./zod.js";
const { env } = await import("./t3.js");
const t3 = Object.fromEntries(Object.keys(env).map((key) => [key, env[key as keyof typeof env]]));
console.log(JSON.stringify({ zod: envSchema.parse(process.env), t3 }));`,
    });
  }, COMPILE_TIMEOUT);

  afterAll(() => project.remove());

  it("should type a variable with a default as always present, except in process.env", () => {
    expect(project.errors).toEqual([]);
  });

  it.each([
    ["missing", {}],
    ["empty", { PORT: "", FLAG: "", LINK: "", DATA: "", TEXT: "", MODE: "" }],
  ])("should return the converted defaults when it is %s", (_name, env) => {
    expect(project.run("run.ts", env)).toEqual({ zod: EXPECTED, t3: EXPECTED });
    expect(validateEnv(CONTRACT, env).status).toBe("ok");
  });

  it("should prefer a value", () => {
    expect(project.run("run.ts", { PORT: "1" })).toMatchObject({
      zod: { PORT: 1 },
      t3: { PORT: 1 },
    });
  });
});

describe("compiled output for hostile names and texts", () => {
  let project: CompiledProject;

  beforeAll(() => {
    project = compile({
      "env.ts": generateTypeScriptTypes(HOSTILE),
      "zod.ts": generateZodSchema(HOSTILE),
      "t3.ts": generateT3Env(HOSTILE),
      "run.ts": `
import type { EnvVars } from "./env.js";
import { envSchema } from "./zod.js";
const choices: Array<EnvVars["my-key.name"]> = ${JSON.stringify(HOSTILE.vars[0]?.enumValues)};
const { env } = await import("./t3.js");
const parsed = envSchema.parse(process.env);
console.log(JSON.stringify({
  zod: parsed["my-key.name"],
  t3: env["my-key.name"],
  choices: choices.length,
  injected: "injected" in globalThis,
}));
`,
    });
  }, COMPILE_TIMEOUT);

  afterAll(() => project.remove());

  it("should compile and not run any text of the input", () => {
    expect(project.errors).toEqual([]);
    const env = Object.fromEntries(HOSTILE.vars.map(({ key }) => [key, "1"]));
    const choice = 'a"b';
    expect(project.run("run.ts", { ...env, "my-key.name": choice })).toEqual({
      zod: choice,
      t3: choice,
      choices: HOSTILE.vars[0]?.enumValues?.length,
      injected: false,
    });
  });
});

describe("declaration output and printed hints", () => {
  const PARSED = parse("NODE_ENV=development", "# @enum a,b", "MODE=a", "OPT=");
  const GENERATORS: GeneratorName[] = ["typescript", "zod", "t3", "declaration"];
  let project: CompiledProject;

  beforeAll(() => {
    const hint = (generator: GeneratorName) =>
      generationHint(
        {
          generator,
          path: path.join("/project", "src", `${generator}.ts`),
          content: "",
          variables: toVariableModels(PARSED),
        },
        "/project",
      ).join("\n");
    project = compile({
      "env.d.ts": generateDeclaration(PARSED),
      "src/typescript.ts": generateTypeScriptTypes(PARSED),
      "src/zod.ts": generateZodSchema(PARSED),
      "src/t3.ts": generateT3Env(PARSED),
      "use.ts": 'export const mode: "a" | "b" = process.env.MODE;',
      ...Object.fromEntries(
        GENERATORS.map((name) => [
          `hint-${name}.ts`,
          // noUnusedLocals needs `env` to be used, as whoever pastes the hint will do.
          `${hint(name)}\n${name === "zod" || name === "t3" ? "export const mode = env.MODE;" : "export {};"}`,
        ]),
      ),
    });
  }, COMPILE_TIMEOUT);

  afterAll(() => project.remove());

  it("should compile together and as printed", () => {
    expect(project.errors).toEqual([]);
  });
});
