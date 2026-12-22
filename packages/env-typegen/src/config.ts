import { existsSync } from "node:fs";
import path from "node:path";

import type { InferenceRule } from "./inferrer/rules.js";
import type { PluginReference } from "./plugins.js";
import { assertNoRemovedConfigKeys, assertNoRenamedConfigFile } from "./removed.js";
import { suggest } from "./utils/suggest.js";
import { importModule } from "./utils/import-module.js";

export type { InferenceRule } from "./inferrer/rules.js";
export type { PluginReference } from "./plugins.js";

const GENERATOR_NAMES = ["typescript", "zod", "t3", "declaration"] as const;
const RULE_TYPES = [
  ...(["string", "number", "boolean", "url"] as const),
  ...(["email", "semver", "json", "unknown"] as const),
];

/** Generator identifiers supported by dotenv-codegen. */
export type GeneratorName = (typeof GENERATOR_NAMES)[number];

/** Configuration shape accepted by dotenv-codegen's CLI and programmatic API. */
export type DotenvCodegenConfig = {
  /** Path(s) to the .env.example file(s) to parse. Defaults to the one in the current directory. */
  input?: string | string[];
  /** Path of the generated file. Defaults to `src/env.ts`. */
  output?: string;
  /** Which generators to run. Defaults to `typescript`. */
  generators?: GeneratorName[];
  /** Format generated output with prettier. Defaults to true. */
  format?: boolean;
  /**
   * Additional inference rules to prepend before the built-in rules.
   * Rules are matched in ascending priority order; lower numbers win.
   */
  inferenceRules?: InferenceRule[];

  /**
   * Path to the contract file, relative to the config file. It wins over `input`.
   */
  schemaFile?: string;

  /** Default target files for `dotenv-codegen diff` when --targets is omitted. */
  diffTargets?: string[];

  /** Plugin references (module paths or plugin objects). */
  plugins?: PluginReference[];
};

/** Config file names searched in order when calling loadConfig(). */
export const CONFIG_FILE_NAMES = [
  "dotenv-codegen.config.ts",
  "dotenv-codegen.config.mts",
  "dotenv-codegen.config.mjs",
  "dotenv-codegen.config.js",
] as const;

/**
 * Type-safe config helper.
 * Returns the config object unchanged — exists purely for IDE autocompletion
 * and compile-time validation of the config shape.
 */
export function defineConfig(config: DotenvCodegenConfig): DotenvCodegenConfig {
  return config;
}

type Check = (value: unknown, label: string) => string[];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function expected(isValid: boolean, label: string, text: string): string[] {
  return isValid ? [] : [`${label}: expected ${text}`];
}

const isPath: Check = (value, label) =>
  expected(typeof value === "string" && value !== "", label, "a path");

const isGenerator: Check = (value, label) =>
  expected(
    (GENERATOR_NAMES as readonly unknown[]).includes(value),
    label,
    `one of ${GENERATOR_NAMES.join(", ")}`,
  );

const isPlugin: Check = (value, label) =>
  expected(
    typeof value === "string" || (isRecord(value) && typeof value.name === "string"),
    label,
    "a path or an object with a name",
  );

const isInferenceRule: Check = (value, label) => {
  if (!isRecord(value)) return [`${label}: expected an object`];
  return [
    ...expected(typeof value.id === "string", `${label}.id`, "a text"),
    ...expected(typeof value.priority === "number", `${label}.priority`, "a number"),
    ...expected(typeof value.match === "function", `${label}.match`, "a function"),
    ...expected(
      (RULE_TYPES as unknown[]).includes(value.type),
      `${label}.type`,
      `one of ${RULE_TYPES.join(", ")}`,
    ),
  ];
};

function listOf(check: Check): Check {
  return (value, label) =>
    Array.isArray(value)
      ? value.flatMap((item, index) => check(item, `${label}[${index}]`))
      : [`${label}: expected a list`];
}

/** For the lists that leave nothing to do when they are empty. */
function filledListOf(check: Check): Check {
  return (value, label) =>
    Array.isArray(value) && value.length === 0
      ? [`${label}: expected at least one`]
      : listOf(check)(value, label);
}

/** How to check each key. The type makes it impossible to forget one. */
const CONFIG_CHECKS: Readonly<Record<keyof DotenvCodegenConfig, Check>> = {
  input: (value, label) =>
    Array.isArray(value) ? filledListOf(isPath)(value, label) : isPath(value, label),
  output: isPath,
  generators: filledListOf(isGenerator),
  format: (value, label) => expected(typeof value === "boolean", label, "true or false"),
  inferenceRules: listOf(isInferenceRule),
  schemaFile: isPath,
  diffTargets: listOf(isPath),
  plugins: listOf(isPlugin),
};

function assertValidConfig(
  config: unknown,
  filePath: string,
): asserts config is DotenvCodegenConfig {
  if (!isRecord(config)) {
    throw new Error(`${filePath} has to export the configuration object by default.`);
  }
  assertNoRemovedConfigKeys(config, filePath);
  const names = Object.keys(CONFIG_CHECKS);
  const errors = Object.entries(config).flatMap(([key, value]) => {
    if (!Object.hasOwn(CONFIG_CHECKS, key))
      return [`${key}: unknown option.${suggest(key, names)}`];
    return value === undefined ? [] : CONFIG_CHECKS[key as keyof DotenvCodegenConfig](value, key);
  });
  if (errors.length === 0) return;
  throw new Error(
    [`Invalid configuration in ${filePath}:`, ...errors.map((item) => `  - ${item}`)].join("\n"),
  );
}

async function importConfigFile(filePath: string): Promise<DotenvCodegenConfig> {
  const module = await importModule(filePath);
  assertValidConfig(module.default, filePath);
  return module.default;
}

function findConfigFile(cwd: string): string | undefined {
  const found = CONFIG_FILE_NAMES.map((name) => path.resolve(cwd, name)).find((filePath) =>
    existsSync(filePath),
  );
  if (found === undefined) assertNoRenamedConfigFile(cwd);
  return found;
}

/**
 * Loads the config file of a directory, by default the current one. Returns `undefined` when
 * there is none.
 */
export async function loadConfig(
  cwd: string = process.cwd(),
): Promise<DotenvCodegenConfig | undefined> {
  const filePath = findConfigFile(cwd);
  return filePath === undefined ? undefined : importConfigFile(filePath);
}

/** Makes every path of a config absolute. They are relative to the config file. */
function resolveConfigPaths(config: DotenvCodegenConfig, configDir: string): DotenvCodegenConfig {
  const resolve = (value: string): string => path.resolve(configDir, value);
  const { input, output, schemaFile, diffTargets, plugins } = config;
  return {
    ...config,
    ...(input !== undefined && {
      input: Array.isArray(input) ? input.map((item) => resolve(item)) : resolve(input),
    }),
    ...(output !== undefined && { output: resolve(output) }),
    ...(schemaFile !== undefined && { schemaFile: resolve(schemaFile) }),
    ...(diffTargets !== undefined && { diffTargets: diffTargets.map((item) => resolve(item)) }),
    ...(plugins !== undefined && {
      plugins: plugins.map((item) => (typeof item === "string" ? resolve(item) : item)),
    }),
  };
}

/** Loads the config that a command uses: the one given with `--config`, or the one in `cwd`. */
export async function loadCommandConfig(
  configPath: string | undefined,
  cwd: string,
): Promise<{ filePath: string; config: DotenvCodegenConfig } | undefined> {
  const filePath = configPath === undefined ? findConfigFile(cwd) : path.resolve(cwd, configPath);
  if (filePath === undefined) return undefined;
  if (!existsSync(filePath)) throw new Error(`Config file not found: ${filePath}`);
  const config = await importConfigFile(filePath);
  return { filePath, config: resolveConfigPaths(config, path.dirname(filePath)) };
}
