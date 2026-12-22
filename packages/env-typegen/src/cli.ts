import { createRequire } from "node:module";
import path from "node:path";
import { inspect } from "node:util";

import {
  assertCompatibleOptions,
  type CommandName,
  COMMANDS,
  formatHelp,
  GENERATE_OPTIONS,
  parseOptions,
  readJsonMode,
} from "./commands.js";
import { CONFIG_FILE_NAMES, loadCommandConfig, type GeneratorName } from "./config.js";
import { CONTRACT_FILE_NAMES, EXAMPLE_FILE_NAMES, locateContract } from "./contract.js";
import { EXIT, ProblemError } from "./errors.js";
import { generationHint } from "./generation-hint.js";
import { readOutputOptions, toJson, toWorkflowCommand } from "./output.js";
import {
  emitOutputs,
  type PlannedOutput,
  planOutputs,
  type RunGenerateOptions,
} from "./pipeline.js";
import { assertCommandNotRemoved } from "./removed.js";
import { checkOutputs } from "./sync-check.js";
import { error, log } from "./utils/logger.js";
import { suggest } from "./utils/suggest.js";
import { runValidationCommand } from "./validation-command.js";
import { startWatch } from "./watch.js";

// Re-export for consumers who import programmatic API via this file
export { runGenerate } from "./pipeline.js";
export type { RunGenerateOptions } from "./pipeline.js";

const _require = createRequire(import.meta.url);
const VERSION = (_require("../package.json") as { version: string }).version;

const FORMAT_TO_GENERATOR: Readonly<Record<string, GeneratorName>> = {
  ts: "typescript",
  typescript: "typescript",
  zod: "zod",
  t3: "t3",
  declaration: "declaration",
};

type Parsed = ReturnType<typeof parseOptions<typeof GENERATE_OPTIONS>>;
type GenerateValues = Parsed["values"];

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
    throw new Error(`Unknown format(s): ${invalid.join(", ")}. Valid: ts, zod, t3, declaration`);
  }

  return [...new Set(normalizedGenerators)];
}

/** Options that only make sense with `--check`. */
const CHECK_ONLY = ["json", "output-file", "reporter"] as const;

/** The command that was run, without the options of `--check`, ready to paste in a shell. */
function toRegenerateCommand(tokens: Parsed["tokens"]): string {
  const excluded = new Set<string>(["check", ...CHECK_ONLY]);
  const args = tokens.flatMap((token) => {
    if (token.kind !== "option" || excluded.has(token.name)) return [];
    if (token.value === undefined) return [token.rawName];
    // `--output -x` is ambiguous.
    if (token.value.startsWith("-")) return [`--${token.name}=${token.value}`];
    return [token.rawName, token.value];
  });
  const quoted = args.map((arg) =>
    /^[\w@%+=:,./-]+$/.test(arg) ? arg : `'${arg.replaceAll("'", String.raw`'\''`)}'`,
  );
  return ["npx @xlameiro/env-typegen", ...quoted].join(" ");
}

/** Prints how to use a file that was just generated. */
function printGenerationHint(cwd: string, output: PlannedOutput): void {
  const lines = generationHint(output, cwd);
  if (lines.length === 0) return;
  log("");
  for (const line of lines) log(`  ${line}`);
}

function assertGenerateValues(values: GenerateValues): void {
  assertCompatibleOptions(COMMANDS.generate, values);
  const orphan = CHECK_ONLY.find((name) => values[name] !== undefined);
  if (orphan !== undefined && values.check !== true) {
    throw new Error(`--${orphan} needs --check.`);
  }
  if (values.mode !== undefined && values.mode !== "augment") {
    throw new Error(`Unknown --mode value: ${values.mode}. Valid: augment`);
  }
}

/** Merges the flags with the configuration. The flags win. */
async function resolveOptions(values: GenerateValues, cwd: string): Promise<RunGenerateOptions> {
  const loadedConfig = await loadCommandConfig(values.config, cwd);
  const fileConfig = loadedConfig?.config;
  if (loadedConfig !== undefined && values.config === undefined && values.silent !== true) {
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

  const format = values["no-format"] === true ? false : fileConfig?.format;
  return {
    ...(contract === undefined ? { input: paths } : { contract }),
    output,
    cwd,
    generators,
    ...(format !== undefined && { format }),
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

async function runGenerateCommand(argv: readonly string[], cwd: string): Promise<number> {
  const { values, tokens } = parseOptions(GENERATE_OPTIONS, argv);
  if (values.version === true || values.help === true) {
    console.log(values.version === true ? VERSION : formatHelp("generate"));
    return EXIT.ok;
  }
  assertGenerateValues(values);

  if (values.check === true) {
    const output = readOutputOptions(values, readJsonMode(argv), cwd);
    const outputs = await planOutputs(await resolveOptions(values, cwd));
    const regenerateCommand = toRegenerateCommand(tokens);
    const isInSync = await checkOutputs(outputs, { cwd, regenerateCommand, output });
    return isInSync ? EXIT.ok : EXIT.problems;
  }

  const options = await resolveOptions(values, cwd);
  if (values.watch === true) {
    const names = values.config === undefined ? CONFIG_FILE_NAMES : [values.config];
    const toPaths = (list: readonly string[]) => list.map((name) => path.resolve(cwd, name));
    const { silent = false } = values;
    const stop = await startWatch({
      runOptions: options,
      configPaths: toPaths(names),
      candidates: toPaths([...CONTRACT_FILE_NAMES, ...EXAMPLE_FILE_NAMES]),
      cwd,
      // Without saying again which configuration it uses.
      reload: async () => ({ ...(await resolveOptions({ ...values, silent: true }, cwd)), silent }),
    });
    process.once("SIGINT", () => {
      void stop().then(() => log("Watcher stopped."));
    });
    return EXIT.ok;
  }

  const outputs = await planOutputs(options);
  await emitOutputs(outputs, options);
  if (!options.dryRun && !options.stdout && !options.silent) {
    for (const output of outputs) printGenerationHint(cwd, output);
  }
  return EXIT.ok;
}

function isCommand(name: string): name is CommandName {
  return Object.hasOwn(COMMANDS, name);
}

/** Runs a command and returns its exit code. Throws when it cannot run. */
export async function runCli(
  argv: readonly string[] = process.argv.slice(2),
  cwd = process.cwd(),
): Promise<number> {
  const [first = ""] = argv;
  // `generate` is the default command.
  if (first === "" || first.startsWith("-")) return runGenerateCommand(argv, cwd);
  assertCommandNotRemoved(first);
  if (!isCommand(first)) {
    const hint = suggest(first, Object.keys(COMMANDS));
    throw new Error(`Unknown command \`${first}\`.${hint} Use --help to see every command.`);
  }
  const rest = argv.slice(1);
  if (first === "generate") return runGenerateCommand(rest, cwd);
  return runValidationCommand({ command: first, argv: rest, cwd });
}

function isGithubReporter(argv: readonly string[]): boolean {
  return argv.some(
    (item, index) =>
      item === "--reporter=github" || (item === "--reporter" && argv[index + 1] === "github"),
  );
}

/** Prints an error in the format that `argv` asks for, and returns the exit code. */
export function reportFailure(err: unknown, argv: readonly string[]): number {
  const message = err instanceof Error ? err.message : inspect(err, { depth: 2 });
  error(argv.includes("--debug") ? inspect(err) : message);
  if (argv.some((item) => item === "--json" || item.startsWith("--json="))) {
    const mode = argv.includes("--json=pretty") ? "pretty" : "compact";
    process.stdout.write(toJson({ schemaVersion: 1, status: "error", error: { message } }, mode));
  } else if (isGithubReporter(argv)) {
    const annotation = { severity: "error", title: "env-typegen", message } as const;
    process.stdout.write(`${toWorkflowCommand(annotation, process.cwd())}\n`);
  }
  return err instanceof ProblemError ? EXIT.problems : EXIT.failure;
}

/** Runs a command and returns its exit code, also when it cannot run. */
export async function main(argv: readonly string[], cwd = process.cwd()): Promise<number> {
  try {
    return await runCli(argv, cwd);
  } catch (err) {
    return reportFailure(err, argv);
  }
}
