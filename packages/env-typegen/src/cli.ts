// CLI entry point — shebang (#!/usr/bin/env node) is injected by tsup banner config.
import { realpathSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { inspect, parseArgs } from "node:util";

import { CONFIG_FILE_NAMES, loadCommandConfig, type GeneratorName } from "./config.js";
import { locateContract } from "./contract.js";
import { generationHint } from "./generation-hint.js";
import {
  emitOutputs,
  type PlannedOutput,
  planOutputs,
  type RunGenerateOptions,
} from "./pipeline.js";
import { assertCommandNotRemoved } from "./removed.js";
import { checkOutputs } from "./sync-check.js";
import { error, log } from "./utils/logger.js";
import { runValidationCommand } from "./validation-command.js";
import { startWatch } from "./watch.js";

// Re-export for consumers who import programmatic API via this file
export { runGenerate } from "./pipeline.js";
export type { RunGenerateOptions } from "./pipeline.js";

const _require = createRequire(import.meta.url);
const VERSION = (_require("../package.json") as { version: string }).version;

const HELP_TEXT = [
  "env-typegen — Stop using process.env wrong.",
  "",
  "Usage:",
  "  env-typegen                     Auto-detect .env.example, write src/env.ts",
  "  env-typegen generate [options]  Generate types from env files",
  "  env-typegen <subcommand> [options]",
  "",
  "Subcommands:",
  "  generate      Generate types from env files (default)",
  "  check         Validate one environment against the contract",
  "  diff          Compare multiple environments for drift",
  "",
  "Options:",
  "      --contract <path>   Contract file (default: auto-detect env.contract.*)",
  "  -i, --input <path>      Env file to deduce the contract from (default: .env.example)",
  "  -o, --output <path>     Output file (default: src/env.ts)",
  "  -f, --format <name>     Output format: ts|zod|t3|declaration (default: ts)",
  "  -g, --generator <name>  Alias for --format (backward compatible)",
  "      --no-format         Skip Prettier formatting",
  "  -m, --mode augment      Write env.d.ts augmentation instead (no migration needed)",
  "      --check             Exit 1 if an output is missing or out of sync, without writing",
  "      --plugin <path>     Plugin module path (repeatable)",
  "  -c, --config <path>     Config file path",
  "  -w, --watch             Watch for changes and regenerate",
  "  -v, --version           Print version",
  "  -h, --help              Show this help",
].join("\n");

const VALIDATION_SUBCOMMANDS = new Set(["check", "diff"]);

const FORMAT_TO_GENERATOR: Readonly<Record<string, GeneratorName>> = {
  ts: "typescript",
  typescript: "typescript",
  zod: "zod",
  t3: "t3",
  declaration: "declaration",
};

const GENERATE_OPTIONS = {
  input: { type: "string", short: "i", multiple: true },
  contract: { type: "string" },
  plugin: { type: "string", multiple: true },
  output: { type: "string", short: "o" },
  generator: { type: "string", short: "g", multiple: true },
  format: { type: "string", short: "f", multiple: true },
  "no-format": { type: "boolean" },
  stdout: { type: "boolean" },
  "dry-run": { type: "boolean" },
  silent: { type: "boolean", short: "s" },
  watch: { type: "boolean", short: "w" },
  config: { type: "string", short: "c" },
  check: { type: "boolean" },
  mode: { type: "string", short: "m" },
  version: { type: "boolean", short: "v" },
  help: { type: "boolean", short: "h" },
} as const;

type GenerateValues = ReturnType<typeof parseArgs<{ options: typeof GENERATE_OPTIONS }>>["values"];

/** Default output path for the zero-arg generate case. */
const DEFAULT_OUTPUT = "src/env.ts";

/** Default output path when --mode augment is used. */
const DEFAULT_AUGMENT_OUTPUT = "env.d.ts";

function normalizeGenerator(input: string): GeneratorName | undefined {
  return FORMAT_TO_GENERATOR[input] ?? FORMAT_TO_GENERATOR[input.toLowerCase()];
}

function resolveGenerators(
  rawFormats: readonly string[] | undefined,
  rawGenerators: readonly string[] | undefined,
  fallback: GeneratorName[] | undefined,
): GeneratorName[] {
  const requested = [...(rawFormats ?? []), ...(rawGenerators ?? [])].map(String);
  if (requested.length === 0) {
    return fallback ?? (["typescript"] as GeneratorName[]);
  }

  const normalizedGenerators = requested
    .map((item) => normalizeGenerator(item))
    .filter((item): item is GeneratorName => item !== undefined);

  const invalid = requested.filter((item) => normalizeGenerator(item) === undefined);
  if (invalid.length > 0) {
    error(`Unknown format(s): ${invalid.join(", ")}. Valid: ts, zod, t3, declaration`);
    process.exit(1);
  }

  return [...new Set(normalizedGenerators)];
}

function getErrorMessage(errorValue: unknown): string {
  if (errorValue instanceof Error) {
    return errorValue.message;
  }

  return inspect(errorValue, { depth: 2 });
}

/** The command that was run, without `--check`, ready to paste in a shell. */
function toRegenerateCommand(argv: readonly string[]): string {
  const args = argv
    .filter((arg) => arg !== "--check")
    .map((arg) =>
      /^[\w@%+=:,./-]+$/.test(arg) ? arg : `'${arg.replaceAll("'", String.raw`'\''`)}'`,
    );
  return ["npx @xlameiro/env-typegen", ...args].join(" ");
}

/** Drives the final generate/check/watch dispatch and the usage hint. */
async function dispatchGenerate(
  params: { values: GenerateValues; cwd: string },
  options: RunGenerateOptions,
  argv: readonly string[],
): Promise<void> {
  const { values, cwd } = params;
  const isCheck = values.check === true;

  // --check never writes, so it wins over --watch.
  if (values.watch === true && !isCheck) {
    const names = values.config === undefined ? CONFIG_FILE_NAMES : [values.config];
    startWatch({
      runOptions: options,
      configPaths: names.map((name) => path.resolve(cwd, name)),
      reload: () => resolveOptions(values, cwd),
    });
    return;
  }

  const outputs = await planOutputs(isCheck ? { ...options, dryRun: false } : options);
  if (isCheck) {
    const regenerateCommand = toRegenerateCommand(argv);
    if (!(await checkOutputs(outputs, { cwd, regenerateCommand }))) process.exit(1);
    return;
  }

  await emitOutputs(outputs, options);
  if (!options.dryRun && !options.stdout && !options.silent) {
    for (const output of outputs) printGenerationHint(cwd, output);
  }
}

/** Prints how to use a file that was just generated. */
function printGenerationHint(cwd: string, output: PlannedOutput): void {
  const lines = generationHint(output, cwd);
  if (lines.length === 0) return;
  log("");
  for (const line of lines) log(`  ${line}`);
}

type ValidationSubcommand = "check" | "diff";

async function runValidationSubcommand(
  subcommand: ValidationSubcommand,
  argv: string[],
  cwd: string,
): Promise<void> {
  const exitCode = await runValidationCommand({ command: subcommand, argv, cwd });
  if (exitCode !== 0) {
    process.exitCode = exitCode;
  }
}

function parseGenerateAlias(argv: string[]): string[] {
  if (argv[0] === "generate") {
    return argv.slice(1);
  }
  return argv;
}

async function maybeRunValidationSubcommand(argv: string[], cwd: string): Promise<boolean> {
  const maybeSubcommand = argv[0];
  if (maybeSubcommand === undefined || !VALIDATION_SUBCOMMANDS.has(maybeSubcommand)) {
    return false;
  }

  await runValidationSubcommand(maybeSubcommand as ValidationSubcommand, argv.slice(1), cwd);
  return true;
}

/** Merges the flags with the configuration. The flags win. */
async function resolveOptions(values: GenerateValues, cwd: string): Promise<RunGenerateOptions> {
  const loadedConfig = await loadCommandConfig(values.config, cwd);
  const fileConfig = loadedConfig?.config;
  if (loadedConfig !== undefined && values.config === undefined) {
    log(`Using config: ${loadedConfig.filePath}`);
  }

  const isAugmentMode = values.mode === "augment";

  // Merge: CLI flags take precedence over config file values
  const sources = locateContract({
    cwd,
    contract: values.contract,
    input: values.input,
    schemaFile: fileConfig?.schemaFile,
    configInput: fileConfig?.input,
  });
  const paths = sources.map((source) => source.path);
  const contract = sources[0]?.kind === "contract" ? sources[0].path : undefined;

  // Resolve output path (always absolute, anchored to cwd for testability)
  const defaultOutput = isAugmentMode ? DEFAULT_AUGMENT_OUTPUT : DEFAULT_OUTPUT;
  const rawOutput = values.output ?? fileConfig?.output ?? defaultOutput;
  const output = path.resolve(cwd, rawOutput);

  // Collect and validate generators from --format (spec) and --generator (compat)
  let generators = resolveGenerators(values.format, values.generator, fileConfig?.generators);
  if (isAugmentMode) {
    generators = ["declaration"];
  }

  const shouldFormat = values["no-format"] === true ? false : (fileConfig?.format ?? true);
  return {
    ...(contract === undefined ? { input: paths } : { contract }),
    output,
    cwd,
    generators,
    format: shouldFormat,
    stdout: values.stdout ?? false,
    dryRun: values["dry-run"] ?? false,
    silent: values.silent ?? false,
    plugins: [
      ...(fileConfig?.plugins ?? []),
      ...(values.plugin ?? []).map((item) => path.resolve(cwd, item)),
    ],
    ...(fileConfig?.inferenceRules !== undefined && { inferenceRules: fileConfig.inferenceRules }),
  };
}

export async function runCli(
  argv: string[] = process.argv.slice(2),
  cwd = process.cwd(),
): Promise<void> {
  // "generate" is the implicit default subcommand — accept it explicitly as an alias
  // so `env-typegen generate -i ...` behaves the same as `env-typegen -i ...`.
  const normalizedArgv = parseGenerateAlias(argv);
  assertCommandNotRemoved(normalizedArgv[0]);
  if (await maybeRunValidationSubcommand(normalizedArgv, cwd)) return;

  const { values } = parseArgs({
    args: normalizedArgv,
    options: GENERATE_OPTIONS,
  });

  if (values.version === true) {
    console.log(VERSION);
    return;
  }

  if (values.help === true) {
    console.log(HELP_TEXT);
    return;
  }

  // Validate --mode flag
  if (values.mode !== undefined && values.mode !== "augment") {
    error(`Unknown --mode value: ${values.mode}. Valid: augment`);
    process.exit(1);
  }

  const options = await resolveOptions(values, cwd);
  await dispatchGenerate({ values, cwd }, options, normalizedArgv);
}

// Only auto-execute when this file is the CLI entry point, not when imported.
// realpathSync resolves both sides so the comparison works when invoked via an
// npm .bin/ symlink (where process.argv[1] is the symlink, not the real file).
if (
  process.argv[1] !== undefined &&
  (() => {
    try {
      return (
        realpathSync(path.resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url))
      );
    } catch {
      return false;
    }
  })()
) {
  await runCli().catch((err: unknown) => {
    error(getErrorMessage(err));
    process.exit(1);
  });
}
