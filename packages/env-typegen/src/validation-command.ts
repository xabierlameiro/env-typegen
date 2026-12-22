import { existsSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";

import { loadCloudSource, type CloudProvider } from "./cloud/connectors.js";
import { type EnvTypegenConfig, loadCommandConfig } from "./config.js";
import { type ContractSource, locateContract, readContractSource } from "./contract.js";
import {
  applyReportPlugins,
  applySourcePlugins,
  type EnvTypegenPlugin,
  loadPlugins,
} from "./plugins.js";
import { assertOptionsNotRemoved } from "./removed.js";
import type { EnvContract } from "./schema/schema-model.js";
import { warn } from "./utils/logger.js";
import { type EnvSource, validateSources } from "./validation/engine.js";
import { loadEnvSource } from "./validation/env-source.js";
import { emitValidationReport } from "./validation/output.js";

type ValidationCommand = "check" | "diff";
type JsonMode = "off" | "compact" | "pretty";

const COMMON_OPTIONS = {
  contract: { type: "string" },
  input: { type: "string", short: "i", multiple: true },
  json: { type: "boolean" },
  "output-file": { type: "string" },
  "max-warnings": { type: "string" },
  "debug-values": { type: "boolean" },
  "cloud-provider": { type: "string" },
  "cloud-file": { type: "string" },
  plugin: { type: "string", multiple: true },
  config: { type: "string", short: "c" },
  help: { type: "boolean", short: "h" },
} as const;

const CHECK_OPTIONS = {
  ...COMMON_OPTIONS,
  env: { type: "string", multiple: true },
  "process-env": { type: "boolean" },
} as const;

const DIFF_OPTIONS = { ...COMMON_OPTIONS, targets: { type: "string" } } as const;

type CommonValues = {
  contract?: string;
  input?: string[];
  "output-file"?: string;
  "max-warnings"?: string;
  "debug-values"?: boolean;
  "cloud-provider"?: string;
  "cloud-file"?: string;
  plugin?: string[];
  config?: string;
};
type CheckValues = CommonValues & { env?: string[]; "process-env"?: boolean };
type DiffValues = CommonValues & { targets?: string };

const COMMON_HELP = [
  "  --contract <path>         Contract file (default: auto-detect env.contract.*)",
  "  -i, --input <path>        Env file to deduce the contract from (default: .env.example)",
  "  --max-warnings <n>        Fail when there are more than <n> warnings",
  "  --json                    Emit machine-readable JSON report",
  "  --json=pretty             Emit pretty JSON report",
  "  --output-file <path>      Persist JSON report to a file",
  "  --debug-values            Include the values that are not secret (unsafe for CI logs)",
  "  --cloud-provider <name>   vercel | cloudflare | aws",
  "  --cloud-file <path>       Cloud snapshot JSON file",
  "  --plugin <path>           Plugin module path (repeatable)",
  "  -c, --config <path>       Config file path",
  "  -h, --help                Show this help",
  "",
  "Exit codes:",
  "  0  All checks passed (status: ok)",
  "  1  One or more checks failed (status: fail), too many warnings or invalid usage",
];

const HELP_TEXT: Record<ValidationCommand, string> = {
  check: [
    "Usage: env-typegen check [options]",
    "",
    "Options:",
    "  --env <path>              Env file to validate (default: .env). Repeat it to combine",
    "                            several: the last one wins",
    "  --process-env             Validate the variables of the process, without reading files",
    ...COMMON_HELP,
  ].join("\n"),
  diff: [
    "Usage: env-typegen diff [options]",
    "",
    "Options:",
    "  --targets <list>          Comma-separated env files (default: .env,.env.production)",
    ...COMMON_HELP,
  ].join("\n"),
};

/** Splits `--json=<mode>`, which `parseArgs` cannot read as an optional value. */
function readJsonMode(argv: readonly string[]): { args: string[]; jsonMode: JsonMode } {
  let jsonMode: JsonMode = "off";
  const args = argv.filter((item) => {
    if (item === "--json" || item === "--json=compact") jsonMode = "compact";
    else if (item === "--json=pretty") jsonMode = "pretty";
    else return true;
    return false;
  });
  return { args, jsonMode };
}

function parseCloudProvider(values: CommonValues): CloudProvider | undefined {
  const value = values["cloud-provider"];
  if (value === undefined) {
    if (values["cloud-file"] !== undefined) {
      throw new Error("--cloud-file needs --cloud-provider: vercel, cloudflare or aws.");
    }
    return undefined;
  }
  if (value === "vercel" || value === "cloudflare" || value === "aws") return value;
  throw new Error(`Unknown cloud provider: ${value}. Valid: vercel, cloudflare, aws`);
}

function parseMaxWarnings(value: string | undefined): number {
  if (value === undefined) return Infinity;
  if (!/^\d+$/.test(value)) throw new Error(`--max-warnings expects a number, and got ${value}.`);
  return Number(value);
}

/** `check` and `diff` validate against one contract, so several inputs need a choice. */
function locateSingleContract(
  values: CommonValues,
  config: EnvTypegenConfig | undefined,
  cwd: string,
): ContractSource {
  const sources = locateContract({
    cwd,
    contract: values.contract,
    input: values.input,
    schemaFile: config?.schemaFile,
    configInput: config?.input,
  });
  const [source] = sources;
  if (source === undefined || sources.length > 1) {
    const names = sources.map((item) => path.relative(cwd, item.path));
    throw new Error(
      `There are several inputs, and each one is a contract. Choose one with --input: ${names.join(", ")}`,
    );
  }
  return source;
}

type Context = {
  cwd: string;
  config: EnvTypegenConfig | undefined;
  contractSource: ContractSource;
  contract: EnvContract;
  plugins: EnvTypegenPlugin[];
};

async function prepareContext(values: CommonValues, cwd: string): Promise<Context> {
  const config = (await loadCommandConfig(values.config, cwd))?.config;
  const plugins = await loadPlugins({
    pluginPaths: values.plugin ?? [],
    configPlugins: config?.plugins ?? [],
    cwd,
  });
  const contractSource = locateSingleContract(values, config, cwd);
  const contract = await readContractSource(contractSource, {
    plugins,
    ...(config?.inferenceRules !== undefined && { inferenceRules: config.inferenceRules }),
  });
  // In stderr, so that stdout is only the report.
  console.error(`Contract: ${path.relative(cwd, contractSource.path)}`);
  return { cwd, config, contractSource, contract, plugins };
}

async function readCloudSource(
  values: CommonValues,
  provider: CloudProvider,
  cwd: string,
): Promise<EnvSource> {
  const filePath = path.resolve(cwd, values["cloud-file"] ?? `${provider}.env.json`);
  return {
    environment: `cloud:${provider}`,
    values: await loadCloudSource({ provider, filePath }),
    kind: "cloud",
  };
}

/** Reads and combines env files. The last one wins. */
async function readFiles(files: readonly string[], cwd: string): Promise<EnvSource> {
  const entries: [string, string][] = [];
  const secrets = new Set<string>();
  for (const file of files) {
    const loaded = await loadEnvSource(path.resolve(cwd, file));
    entries.push(...Object.entries(loaded.values));
    for (const name of loaded.secrets) secrets.add(name);
  }
  const values = Object.fromEntries(entries);
  return { environment: files.join(" + "), values, kind: "file", secrets };
}

function warnWhenSelfValidating({ contractSource, cwd }: Context, files: readonly string[]): void {
  if (contractSource.kind !== "example") return;
  if (!files.some((file) => path.resolve(cwd, file) === contractSource.path)) return;
  warn(
    `${path.relative(cwd, contractSource.path)} is both the contract and the environment, so little can fail. ` +
      "Create a .env.example with the variables that your app needs.",
  );
}

/** Rejects combined sources before anything is read. */
function assertSingleSource(values: CheckValues): void {
  const used = (["env", "process-env", "cloud-provider"] as const).filter(
    (name) => values[name] !== undefined,
  );
  if (used.length > 1) {
    throw new Error(`Use only one of ${used.map((name) => `--${name}`).join(" and ")}.`);
  }
}

async function readCheckSource(values: CheckValues, context: Context): Promise<EnvSource> {
  const { cwd } = context;
  const provider = parseCloudProvider(values);
  if (provider !== undefined) return readCloudSource(values, provider, cwd);
  if (values["process-env"] === true) {
    return { environment: "process.env", values: process.env, kind: "process" };
  }
  if (values.env === undefined && !existsSync(path.resolve(cwd, ".env"))) {
    throw new Error(
      "There is no .env to validate. Use --env <path> for another file, or --process-env for " +
        "the variables of the process.",
    );
  }
  const files = values.env ?? [".env"];
  warnWhenSelfValidating(context, files);
  return readFiles(files, cwd);
}

function listTargets(values: DiffValues, { config, cwd }: Context): string[] {
  if (values.targets !== undefined) {
    const targets = values.targets.split(",").map((item) => item.trim());
    return [...new Set(targets.filter((item) => item !== ""))];
  }
  if (config?.diffTargets !== undefined) {
    return [...new Set(config.diffTargets.map((item) => path.relative(cwd, item)))];
  }
  return [".env", ".env.production"].filter((item) => existsSync(path.resolve(cwd, item)));
}

async function readDiffSources(values: DiffValues, context: Context): Promise<EnvSource[]> {
  const sources: EnvSource[] = [];
  for (const target of listTargets(values, context)) {
    sources.push(await readFiles([target], context.cwd));
  }
  const provider = parseCloudProvider(values);
  if (provider !== undefined) sources.push(await readCloudSource(values, provider, context.cwd));
  if (sources.length < 2) {
    const found = sources.map(({ environment }) => environment).join(", ") || "none";
    throw new Error(
      `diff needs at least two environments, and found ${found}. ` +
        "Use --targets .env,.env.production, or --cloud-provider with --cloud-file.",
    );
  }
  return sources;
}

function applySourceTransforms(source: EnvSource, plugins: readonly EnvTypegenPlugin[]): EnvSource {
  const defined = Object.entries(source.values).filter(
    (entry): entry is [string, string] => entry[1] !== undefined,
  );
  const values = applySourcePlugins(
    { environment: source.environment, values: Object.fromEntries(defined) },
    plugins,
  );
  return { ...source, values };
}

export async function runValidationCommand(params: {
  command: ValidationCommand;
  argv: string[];
  cwd?: string;
}): Promise<number> {
  const { command, cwd = process.cwd() } = params;
  assertOptionsNotRemoved(params.argv);
  const { args, jsonMode } = readJsonMode(params.argv);
  const isCheck = command === "check";
  const parsed = isCheck
    ? parseArgs({ args, options: CHECK_OPTIONS })
    : parseArgs({ args, options: DIFF_OPTIONS });
  if (parsed.values.help === true) {
    console.log(HELP_TEXT[command]);
    return 0;
  }

  const values: CheckValues & DiffValues = parsed.values;
  const maxWarnings = parseMaxWarnings(values["max-warnings"]);
  parseCloudProvider(values);
  if (isCheck) assertSingleSource(values);

  const context = await prepareContext(values, cwd);
  const sources = isCheck
    ? [await readCheckSource(values, context)]
    : await readDiffSources(values, context);
  const report = applyReportPlugins(
    validateSources(
      context.contract,
      sources.map((source) => applySourceTransforms(source, context.plugins)),
      {
        name: isCheck ? (sources[0]?.environment ?? "") : "diff",
        debugValues: values["debug-values"] ?? false,
      },
    ),
    context.plugins,
  );

  const outputFile = values["output-file"];
  await emitValidationReport({
    report,
    jsonMode,
    ...(outputFile !== undefined && { outputFile: path.resolve(cwd, outputFile) }),
  });
  if (report.status === "fail") return 1;
  if (report.summary.warnings <= maxWarnings) return 0;
  console.error(`There are ${report.summary.warnings} warnings, more than ${maxWarnings}.`);
  return 1;
}
