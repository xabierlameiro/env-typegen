import { existsSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

import type { InferenceRule } from "./inferrer/rules.js";
import type { PluginReference } from "./plugins.js";
import { assertNoRemovedConfigKeys } from "./removed.js";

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
   * Path to the contract file that `check` and `diff` validate against.
   * Relative to the config file directory or `process.cwd()`.
   */
  schemaFile?: string;

  /**
   * When `true`, variables absent from the contract emit errors rather than warnings.
   * Defaults to `true`.
   */
  strict?: boolean;

  /** Default target files for `env-typegen diff` when --targets is omitted. */
  diffTargets?: string[];

  /** Plugin references (module paths or plugin objects). */
  plugins?: PluginReference[];
};

/** Config file names searched in order when calling loadConfig(). */
export const CONFIG_FILE_NAMES = ["env-typegen.config.mjs", "env-typegen.config.js"] as const;

/**
 * Type-safe config helper.
 * Returns the config object unchanged — exists purely for IDE autocompletion
 * and compile-time validation of the config shape.
 */
export function defineConfig(config: EnvTypegenConfig): EnvTypegenConfig {
  return config;
}

/** Imports one config file. Throws when it sets options that no longer exist. */
export async function importConfigFile(filePath: string): Promise<EnvTypegenConfig | undefined> {
  const mod = (await import(pathToFileURL(filePath).href)) as { default?: EnvTypegenConfig };
  assertNoRemovedConfigKeys(mod.default, filePath);
  return mod.default;
}

/**
 * Loads env-typegen config by searching for a config file in `cwd`.
 * Searches for env-typegen.config.mjs → .js in order.
 * Returns `undefined` when no config file is found.
 */
export async function loadConfig(
  cwd: string = process.cwd(),
): Promise<EnvTypegenConfig | undefined> {
  for (const name of CONFIG_FILE_NAMES) {
    const filePath = path.resolve(cwd, name);
    if (existsSync(filePath)) return importConfigFile(filePath);
  }
  return undefined;
}
