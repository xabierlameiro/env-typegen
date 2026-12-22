import { existsSync } from "node:fs";
import path from "node:path";

import type { InferenceRule } from "./inferrer/rules.js";
import type { PluginReference } from "./plugins.js";
import { assertNoRemovedConfigKeys } from "./removed.js";
import { importModule } from "./utils/import-module.js";

export type { InferenceRule } from "./inferrer/rules.js";
export type { PluginReference } from "./plugins.js";

/** Generator identifiers supported by env-typegen. */
export type GeneratorName = "typescript" | "zod" | "t3" | "declaration";

/** Configuration shape accepted by env-typegen's CLI and programmatic API. */
export type EnvTypegenConfig = {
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

  /** Default target files for `env-typegen diff` when --targets is omitted. */
  diffTargets?: string[];

  /** Plugin references (module paths or plugin objects). */
  plugins?: PluginReference[];
};

/** Config file names searched in order when calling loadConfig(). */
export const CONFIG_FILE_NAMES = [
  "env-typegen.config.ts",
  "env-typegen.config.mts",
  "env-typegen.config.mjs",
  "env-typegen.config.js",
] as const;

/**
 * Type-safe config helper.
 * Returns the config object unchanged — exists purely for IDE autocompletion
 * and compile-time validation of the config shape.
 */
export function defineConfig(config: EnvTypegenConfig): EnvTypegenConfig {
  return config;
}

async function importConfigFile(filePath: string): Promise<EnvTypegenConfig | undefined> {
  const module = await importModule(filePath);
  assertNoRemovedConfigKeys(module.default, filePath);
  return module.default as EnvTypegenConfig | undefined;
}

function findConfigFile(cwd: string): string | undefined {
  return CONFIG_FILE_NAMES.map((name) => path.resolve(cwd, name)).find((filePath) =>
    existsSync(filePath),
  );
}

/**
 * Loads the config file of a directory, by default the current one. Returns `undefined` when
 * there is none.
 */
export async function loadConfig(
  cwd: string = process.cwd(),
): Promise<EnvTypegenConfig | undefined> {
  const filePath = findConfigFile(cwd);
  return filePath === undefined ? undefined : importConfigFile(filePath);
}

/** Makes every path of a config absolute. They are relative to the config file. */
function resolveConfigPaths(config: EnvTypegenConfig, configDir: string): EnvTypegenConfig {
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
): Promise<{ filePath: string; config: EnvTypegenConfig } | undefined> {
  const filePath = configPath === undefined ? findConfigFile(cwd) : path.resolve(cwd, configPath);
  if (filePath === undefined) return undefined;
  if (!existsSync(filePath)) throw new Error(`Config file not found: ${filePath}`);
  const config = await importConfigFile(filePath);
  if (config === undefined) return undefined;
  return { filePath, config: resolveConfigPaths(config, path.dirname(filePath)) };
}
