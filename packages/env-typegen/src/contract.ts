import { existsSync } from "node:fs";
import path from "node:path";

import type { InferenceRule } from "./inferrer/rules.js";
import { MissingFileError } from "./errors.js";
import { parseEnvFileContent } from "./parser/env-parser.js";
import type { ParsedEnvFile } from "./parser/types.js";
import { applyContractPlugins, type EnvTypegenPlugin } from "./plugins.js";
import type { EnvContract, EnvContractEntry } from "./schema/schema-model.js";
import { assertContractShape, validateContract } from "./schema/validate-contract.js";
import { readEnvFile } from "./utils/file.js";
import { importModule } from "./utils/import-module.js";
import { warn } from "./utils/logger.js";
import { emitParserWarnings } from "./utils/parser-warnings.js";

/** Contract files, in the order in which they are searched. */
export const CONTRACT_FILE_NAMES = [
  "env.contract.ts",
  "env.contract.mts",
  "env.contract.mjs",
  "env.contract.js",
] as const;

/** Env files that a contract can be deduced from, in the order in which they are searched. */
export const EXAMPLE_FILE_NAMES = [".env.example", ".env.example.local", ".env"] as const;

const MODULE_EXTENSIONS = new Set([".ts", ".mts", ".mjs", ".js", ".cjs"]);

/** Where a contract comes from: a contract file, or an env file to deduce it from. */
export type ContractSource = { kind: "contract" | "example"; path: string };

type LocateOptions = {
  cwd: string;
  /** `--contract` */
  contract?: string | undefined;
  /** `--input` */
  input?: string | string[] | undefined;
  /** `schemaFile` in the configuration. */
  schemaFile?: string | undefined;
  /** `input` in the configuration. */
  configInput?: string | string[] | undefined;
};

/**
 * Returns the contract object unchanged. Gives types and completion in the contract file.
 *
 * @example
 * ```ts
 * // env.contract.mjs
 * import { defineContract } from "@xlameiro/env-typegen";
 *
 * export default defineContract({
 *   vars: [
 *     { name: "DATABASE_URL", expectedType: "url", required: true, isSecret: true },
 *     { name: "PORT", expectedType: "number", required: false, default: "3000" },
 *   ],
 * });
 * ```
 */
export function defineContract(contract: EnvContract): EnvContract {
  return contract;
}

function findFirst(cwd: string, names: readonly string[]): string | undefined {
  return names.map((name) => path.resolve(cwd, name)).find((candidate) => existsSync(candidate));
}

function contractFile(filePath: string, cwd: string, option: string): ContractSource[] {
  const resolved = path.resolve(cwd, filePath);
  if (!existsSync(resolved)) throw new MissingFileError("Contract file", resolved);
  if (!MODULE_EXTENSIONS.has(path.extname(resolved))) {
    throw new Error(
      `${option} expects a contract file such as env.contract.mjs, and got ${filePath}. ` +
        "Use --input to deduce the contract from an env file.",
    );
  }
  return [{ kind: "contract", path: resolved }];
}

function exampleFiles(input: string | string[], cwd: string): ContractSource[] {
  return [input].flat().map((item) => {
    const resolved = path.resolve(cwd, item);
    if (!existsSync(resolved)) throw new MissingFileError("File", resolved);
    return { kind: "example", path: resolved };
  });
}

/**
 * Finds the contract that every command uses. Only several inputs give more than one result:
 * each one is a contract of its own.
 */
export function locateContract(options: LocateOptions): ContractSource[] {
  const { cwd, contract, input, schemaFile, configInput } = options;
  if (contract !== undefined) return contractFile(contract, cwd, "--contract");
  if (input !== undefined) return exampleFiles(input, cwd);
  if (schemaFile !== undefined) return contractFile(schemaFile, cwd, "schemaFile");
  if (configInput !== undefined) return exampleFiles(configInput, cwd);

  const contractPath = findFirst(cwd, CONTRACT_FILE_NAMES);
  if (contractPath !== undefined) return [{ kind: "contract", path: contractPath }];
  const examplePath = findFirst(cwd, EXAMPLE_FILE_NAMES);
  if (examplePath !== undefined) return [{ kind: "example", path: examplePath }];

  throw new Error(
    [
      "No input file found.",
      "",
      `  Tried: ${[...CONTRACT_FILE_NAMES, ...EXAMPLE_FILE_NAMES].join(", ")}`,
      "",
      "  Create a .env.example with your required environment variables:",
      "    DATABASE_URL=postgres://localhost/myapp",
      "    NEXTAUTH_SECRET=changeme",
      "",
      "  Or specify a file: npx @xlameiro/env-typegen --input .env.local",
    ].join("\n"),
  );
}

/** Turns an env file into a contract without losing what its annotations say. */
export function contractFromParsed(parsed: ParsedEnvFile): EnvContract {
  const vars = parsed.vars.map((variable): EnvContractEntry => {
    const { description, runtime, isSecret } = variable;
    const enumValues = variable.enumValues?.length ? variable.enumValues : undefined;
    const expectedType = variable.annotatedType ?? variable.inferredType;
    // The parser already warned about limits on a variable that is not a number.
    const constraints = expectedType === "number" ? variable.constraints : undefined;
    return {
      name: variable.key,
      expectedType,
      required: variable.isRequired,
      ...(enumValues !== undefined && { enumValues }),
      ...(constraints !== undefined && { constraints }),
      ...(runtime !== undefined && { runtime }),
      ...(isSecret !== undefined && { isSecret }),
      ...(description !== undefined && { description }),
    };
  });
  return { vars };
}

async function readContract(
  source: ContractSource,
  inferenceRules: InferenceRule[] | undefined,
): Promise<EnvContract> {
  if (source.kind === "contract") {
    const module = await importModule(source.path);
    const contract = module.default ?? module.contract;
    assertContractShape(contract, source.path);
    return contract;
  }
  const parsed = parseEnvFileContent(
    await readEnvFile(source.path),
    source.path,
    inferenceRules === undefined ? undefined : { inferenceRules },
  );
  emitParserWarnings(parsed);
  return contractFromParsed(parsed);
}

/** Reads a contract, applies the plugins and checks the result. */
export async function readContractSource(
  source: ContractSource,
  options: { plugins?: readonly EnvTypegenPlugin[]; inferenceRules?: InferenceRule[] } = {},
): Promise<EnvContract> {
  const contract = applyContractPlugins(
    await readContract(source, options.inferenceRules),
    options.plugins ?? [],
  );
  for (const warning of validateContract(contract, source.path)) warn(warning);
  return contract;
}

/**
 * Loads the contract file of a directory, by default the current one. Returns `undefined`
 * when there is none, and throws when it is not valid.
 */
export async function loadContract(cwd: string = process.cwd()): Promise<EnvContract | undefined> {
  const filePath = findFirst(cwd, CONTRACT_FILE_NAMES);
  return filePath === undefined
    ? undefined
    : readContractSource({ kind: "contract", path: filePath });
}
