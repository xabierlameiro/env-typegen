import path from "node:path";

import { type GeneratorName, type InferenceRule } from "./config.js";
import { generateDeclaration } from "./generators/declaration-generator.js";
import { generateT3Env } from "./generators/t3-generator.js";
import { generateTypeScriptTypes } from "./generators/typescript-generator.js";
import {
  isDeclaredInProcessEnv,
  toVariableModels,
  type VariableModel,
} from "./generators/variable-model.js";
import { generateZodSchema } from "./generators/zod-generator.js";
import { parseEnvFileContent } from "./parser/env-parser.js";
import type { ParsedEnvFile } from "./parser/types.js";
import { readEnvFile, writeOutput } from "./utils/file.js";
import { formatOutput } from "./utils/format.js";
import { success } from "./utils/logger.js";
import { emitParserWarnings } from "./utils/parser-warnings.js";

/** Options accepted by the runGenerate pipeline. */
export type RunGenerateOptions = {
  input: string | string[];
  output: string;
  generators: GeneratorName[];
  format: boolean;
  stdout?: boolean;
  dryRun?: boolean;
  silent?: boolean;
  /** Additional inference rules to prepend before built-in rules. */
  inferenceRules?: InferenceRule[];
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
function buildOutput(generator: GeneratorName, parsed: ParsedEnvFile): string {
  switch (generator) {
    case "typescript":
      return generateTypeScriptTypes(parsed);
    case "zod":
      return generateZodSchema(parsed);
    case "t3":
      return generateT3Env(parsed);
    case "declaration":
      return generateDeclaration(parsed);
  }
}

/** A file that `generate` writes and `--check` compares. */
export type PlannedOutput = {
  generator: GeneratorName;
  path: string;
  content: string;
  variables: VariableModel[];
};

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
function assertCompatibleInputs(files: readonly ParsedEnvFile[]): void {
  const seen = new Map<string, { filePath: string; model: VariableModel }>();
  for (const parsed of files) {
    for (const model of toVariableModels(parsed)) {
      const other = seen.get(model.key);
      if (other === undefined) {
        seen.set(model.key, { filePath: parsed.filePath, model });
      } else if (
        isDeclaredInProcessEnv(model) &&
        (!isSameProcessEnvType(other.model, model) || other.model.isOptional !== model.isOptional)
      ) {
        throw new Error(
          `${model.key} is declared differently in ${other.filePath} and ${parsed.filePath}. ` +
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

/**
 * Calculates every output without touching the disk. Fails before anything is written when
 * one of the inputs cannot be read or two of them are incompatible.
 */
export async function planOutputs(options: RunGenerateOptions): Promise<PlannedOutput[]> {
  const { input, output, generators, inferenceRules } = options;
  const inputs = Array.isArray(input) ? input : [input];
  const isSingle = generators.length === 1;

  const files: ParsedEnvFile[] = [];
  for (const inputPath of inputs) {
    const parsed = parseEnvFileContent(
      await readEnvFile(inputPath),
      inputPath,
      inferenceRules === undefined ? undefined : { inferenceRules },
    );
    emitParserWarnings(parsed);
    files.push(parsed);
  }
  if (generators.includes("typescript") || generators.includes("declaration")) {
    assertCompatibleInputs(files);
  }

  const outputs: PlannedOutput[] = [];
  for (const parsed of files) {
    const base = inputs.length > 1 ? deriveOutputBaseForInput(output, parsed.filePath) : output;
    for (const generator of generators) {
      const generated = buildOutput(generator, parsed);
      outputs.push({
        generator,
        path: deriveOutputPath(base, generator, isSingle),
        content:
          options.format && options.dryRun !== true ? await formatOutput(generated) : generated,
        variables: toVariableModels(parsed),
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
    if (!dryRun) await writeOutput(outputPath, content);
    if (!silent) {
      success(dryRun ? `Dry run: would write ${outputPath}` : `Generated ${outputPath}`);
    }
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
