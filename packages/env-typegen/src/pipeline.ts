import path from "node:path";

import type { GeneratorName, InferenceRule } from "./config.js";
import { type ContractSource, locateContract, readContractSource } from "./contract.js";
import { ProblemError } from "./errors.js";
import { generateDeclaration } from "./generators/declaration-generator.js";
import { generateT3Env } from "./generators/t3-generator.js";
import { generateTypeScriptTypes } from "./generators/typescript-generator.js";
import {
  isDeclaredInProcessEnv,
  toVariableModels,
  type VariableModel,
} from "./generators/variable-model.js";
import { generateZodSchema } from "./generators/zod-generator.js";
import { loadPlugins, type PluginReference } from "./plugins.js";
import type { EnvContract } from "./schema/schema-model.js";
import { writeOutput } from "./utils/file.js";
import { formatOutput } from "./utils/format.js";
import { success } from "./utils/logger.js";
import { relativePath } from "./utils/relative-path.js";

/** Options accepted by the runGenerate pipeline. */
export type RunGenerateOptions = {
  /** Env file, or list of files, to deduce the contract from. */
  input?: string | string[];
  /** Contract file. It wins over `input`. Without either, both are searched as in the CLI. */
  contract?: string;
  output: string;
  generators: GeneratorName[];
  /** `true` needs Prettier, `false` never uses it, and by default it is used when installed. */
  format?: boolean;
  stdout?: boolean;
  dryRun?: boolean;
  silent?: boolean;
  /** Additional inference rules to prepend before built-in rules. */
  inferenceRules?: InferenceRule[];
  /** Plugins whose `transformContract` is applied before generating. */
  plugins?: PluginReference[];
  /** Directory that every path is relative to. Defaults to the current one. */
  cwd?: string;
};

/** Derive the output file path for a generator when multiple generators are in use. */
function deriveOutputPath(base: string, generator: GeneratorName, isSingle: boolean): string {
  if (isSingle) {
    // BUG-03: declaration generator must always produce a .d.ts file so TypeScript
    // and IDEs recognise it as an ambient declaration, even in single-format mode.
    if (generator === "declaration" && !base.endsWith(".d.ts")) {
      const ext = path.extname(base);
      const noExt = ext.length > 0 ? base.slice(0, -ext.length) : base;
      return `${noExt}.d.ts`;
    }
    return base;
  }
  const ext = path.extname(base);
  const noExt = ext.length > 0 ? base.slice(0, -ext.length) : base;
  // The declaration generator produces ambient TypeScript declarations (.d.ts).
  // Use the correct extension so IDEs and tsc pick it up as a declaration file.
  const baseExt = ext.length > 0 ? ext : ".ts";
  const outExt = generator === "declaration" ? ".d.ts" : baseExt;
  return `${noExt}.${generator}${outExt}`;
}

/**
 * When running against multiple input files, derive a per-input output base so
 * each file produces a distinct set of outputs. The input's basename (without
 * extension) is used as the stem; directory and extension come from the
 * user-supplied `output` option.
 *
 * Dotfiles (e.g. `.env.example`, `.env.extra`) share the same stem under
 * `path.basename(x, extname(x))` because both strip to `.env`, causing output
 * collision. When the basename starts with `.`, we use the full name minus the
 * leading dot, with internal dots replaced by dashes, as the stem:
 *   `.env.example` → `env-example`
 *   `.env.extra`   → `env-extra`
 */
function deriveOutputBaseForInput(output: string, inputPath: string): string {
  const dir = path.dirname(output);
  const ext = path.extname(output);
  const rawBasename = path.basename(inputPath);
  const stem = rawBasename.startsWith(".")
    ? rawBasename.slice(1).replaceAll(".", "-")
    : path.basename(inputPath, path.extname(inputPath));
  return path.join(dir, `${stem}${ext}`);
}

/** Invoke the correct generator function for the given name. */
function buildOutput(generator: GeneratorName, contract: EnvContract, source: string): string {
  switch (generator) {
    case "typescript":
      return generateTypeScriptTypes(contract, { source });
    case "zod":
      return generateZodSchema(contract);
    case "t3":
      return generateT3Env(contract);
    case "declaration":
      return generateDeclaration(contract, { source });
  }
}

/** A file that `generate` writes and `--check` compares. */
export type PlannedOutput = {
  generator: GeneratorName;
  path: string;
  content: string;
  variables: VariableModel[];
};

type LocatedContract = { source: ContractSource; contract: EnvContract };

/** Compares enums as sets: the order of a union does not change its type. */
function isSameProcessEnvType(left: VariableModel, right: VariableModel): boolean {
  const toKey = ({ schemaType, enumValues }: VariableModel): string =>
    schemaType === "enum" ? JSON.stringify([...new Set(enumValues)].toSorted()) : "string";
  return toKey(left) === toKey(right);
}

/**
 * Every input that declares a variable augments the same `process.env`, where two different
 * declarations of one property do not compile.
 */
function assertCompatibleInputs(contracts: readonly LocatedContract[]): void {
  const seen = new Map<string, { filePath: string; model: VariableModel }>();
  for (const { source, contract } of contracts) {
    for (const model of toVariableModels(contract)) {
      const other = seen.get(model.key);
      if (other === undefined) {
        seen.set(model.key, { filePath: source.path, model });
      } else if (
        isDeclaredInProcessEnv(model) &&
        (!isSameProcessEnvType(other.model, model) ||
          other.model.isOptionalInProcessEnv !== model.isOptionalInProcessEnv)
      ) {
        throw new ProblemError(
          `${model.key} is declared differently in ${other.filePath} and ${source.path}. ` +
            "Give it the same type and the same @required or @optional in both files.",
        );
      }
    }
  }
}

function assertDistinctPaths(outputs: readonly PlannedOutput[]): void {
  const paths = new Set<string>();
  for (const output of outputs) {
    if (paths.has(output.path)) {
      throw new Error(
        `Two inputs would write the same file, ${output.path}. Generate them separately.`,
      );
    }
    paths.add(output.path);
  }
}

function reportOrigin(
  source: ContractSource,
  { vars }: EnvContract,
  { cwd = process.cwd() }: RunGenerateOptions,
): void {
  const count = `${vars.length} variable${vars.length === 1 ? "" : "s"}`;
  success(`Found ${relativePath(cwd, source.path)} (${count})`);
}

/**
 * Calculates every output without touching the disk. Fails before anything is written when
 * one of the inputs cannot be read or two of them are incompatible.
 */
export async function planOutputs(options: RunGenerateOptions): Promise<PlannedOutput[]> {
  const { generators, inferenceRules, cwd = process.cwd() } = options;
  const output = path.resolve(cwd, options.output);
  const isSingle = generators.length === 1;
  const plugins = await loadPlugins({
    pluginPaths: [],
    configPlugins: options.plugins ?? [],
    cwd,
  });

  const contracts: LocatedContract[] = [];
  for (const source of locateContract({ cwd, contract: options.contract, input: options.input })) {
    const contract = await readContractSource(source, {
      plugins,
      ...(inferenceRules !== undefined && { inferenceRules }),
    });
    contracts.push({ source, contract });
    if (options.silent !== true) reportOrigin(source, contract, options);
  }
  if (generators.includes("typescript") || generators.includes("declaration")) {
    assertCompatibleInputs(contracts);
  }

  const outputs: PlannedOutput[] = [];
  for (const { source, contract } of contracts) {
    const base = contracts.length > 1 ? deriveOutputBaseForInput(output, source.path) : output;
    for (const generator of generators) {
      const filePath = deriveOutputPath(base, generator, isSingle);
      const generated = buildOutput(generator, contract, source.path);
      outputs.push({
        generator,
        path: filePath,
        content:
          options.format === false || options.dryRun === true
            ? generated
            : await formatOutput(generated, { filePath, cwd, required: options.format === true }),
        variables: toVariableModels(contract),
      });
    }
  }
  assertDistinctPaths(outputs);
  return outputs;
}

/** Writes, prints or lists the outputs, depending on the options. */
export async function emitOutputs(
  outputs: readonly PlannedOutput[],
  options: Pick<RunGenerateOptions, "generators" | "stdout" | "dryRun" | "silent">,
): Promise<void> {
  const { stdout = false, dryRun = false, silent = false } = options;
  for (const { generator, path: outputPath, content } of outputs) {
    if (stdout) {
      if (options.generators.length > 1) console.log(`// --- ${generator}:${outputPath} ---`);
      console.log(content);
      continue;
    }
    if (dryRun) {
      // The list is the result of the command, so it goes to stdout even with --silent.
      console.log(`Dry run: would write ${outputPath}`);
      continue;
    }
    const isWritten = await writeOutput(outputPath, content);
    if (!silent) success(isWritten ? `Generated ${outputPath}` : `${outputPath} has no changes`);
  }
}

/**
 * Reads the input file(s), runs the requested generators, optionally formats each
 * output, and writes the results to disk.
 *
 * Exported for unit testing — call this directly rather than spawning a child process.
 */
export async function runGenerate(options: RunGenerateOptions): Promise<void> {
  await emitOutputs(await planOutputs(options), options);
}
