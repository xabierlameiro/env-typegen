import { parseArgs } from "node:util";

import { suggest } from "./utils/suggest.js";

/** One option of a command. The parser, the help and the reference are built from it. */
export type OptionSpec = {
  type: "boolean" | "string";
  short?: string;
  multiple?: boolean;
  /** Name of the value in the help. */
  value?: string;
  /** What happens without the option. */
  fallback?: string;
  description: string;
};

type OptionSpecs = Readonly<Record<string, OptionSpec>>;

export type CommandSpec = {
  summary: string;
  usage: string;
  options: OptionSpecs;
  /** Pairs of options that cannot be used together. */
  conflicts: readonly (readonly [string, string])[];
  example: string;
};

const CONTRACT_OPTIONS = {
  contract: {
    type: "string",
    value: "<path>",
    fallback: "env.contract.*",
    description: "Contract file",
  },
  input: {
    type: "string",
    short: "i",
    multiple: true,
    value: "<path>",
    fallback: ".env.example",
    description: "Env file to deduce the contract from",
  },
  plugin: {
    type: "string",
    multiple: true,
    value: "<path>",
    description: "Plugin module. Repeatable",
  },
  config: {
    type: "string",
    short: "c",
    value: "<path>",
    fallback: "dotenv-codegen.config.*",
    description: "Configuration file",
  },
} as const satisfies OptionSpecs;

const REPORT_OPTIONS = {
  json: {
    type: "boolean",
    value: "[=pretty]",
    description: "Print the report as JSON",
  },
  "output-file": {
    type: "string",
    value: "<path>",
    description: "Also write the JSON report to a file",
  },
  reporter: {
    type: "string",
    value: "<name>",
    fallback: "text",
    description: "text, or github for annotations in GitHub Actions",
  },
} as const satisfies OptionSpecs;

const GENERAL_OPTIONS = {
  debug: { type: "boolean", description: "Show the stack trace of an error" },
  help: { type: "boolean", short: "h", description: "Show this help" },
} as const satisfies OptionSpecs;

export const GENERATE_OPTIONS = {
  ...CONTRACT_OPTIONS,
  output: {
    type: "string",
    short: "o",
    value: "<path>",
    fallback: "src/env.ts",
    description: "File to write",
  },
  format: {
    type: "string",
    short: "f",
    multiple: true,
    value: "<name>",
    fallback: "ts",
    description: "ts, zod, t3 or declaration. Repeatable",
  },
  generator: {
    type: "string",
    short: "g",
    multiple: true,
    value: "<name>",
    description: "Alias of --format",
  },
  mode: {
    type: "string",
    short: "m",
    value: "<mode>",
    description: "augment writes env.d.ts instead",
  },
  "no-format": { type: "boolean", description: "Do not use the Prettier of the project" },
  stdout: { type: "boolean", description: "Print the code instead of writing it" },
  "dry-run": { type: "boolean", description: "List the files without writing them" },
  watch: { type: "boolean", short: "w", description: "Generate again on every change" },
  silent: { type: "boolean", short: "s", description: "Do not print progress messages" },
  check: {
    type: "boolean",
    description: "Exit with 1 if a file is missing or outdated, without writing",
  },
  json: { ...REPORT_OPTIONS.json, description: "With --check, print the report as JSON" },
  "output-file": {
    ...REPORT_OPTIONS["output-file"],
    description: "With --check, also write the JSON report to a file",
  },
  reporter: {
    ...REPORT_OPTIONS.reporter,
    description: "With --check, text, or github for annotations in GitHub Actions",
  },
  ...GENERAL_OPTIONS,
  version: { type: "boolean", short: "v", description: "Print the version" },
} as const satisfies OptionSpecs;

const VALIDATION_OPTIONS = {
  ...CONTRACT_OPTIONS,
  "cloud-provider": {
    type: "string",
    value: "<name>",
    description: "Validate a cloud snapshot: vercel, cloudflare or aws",
  },
  "cloud-file": {
    type: "string",
    value: "<path>",
    fallback: "<provider>.env.json",
    description: "JSON file with the cloud snapshot",
  },
  "max-warnings": {
    type: "string",
    value: "<n>",
    fallback: "no limit",
    description: "Exit with 1 when there are more than n warnings",
  },
  ...REPORT_OPTIONS,
  "debug-values": {
    type: "boolean",
    description: "Include the values that are not secret. Unsafe for CI logs",
  },
  ...GENERAL_OPTIONS,
} as const satisfies OptionSpecs;

export const CHECK_OPTIONS = {
  env: {
    type: "string",
    multiple: true,
    value: "<path>",
    fallback: ".env",
    description: "Env file to validate. Repeat it to combine several: the last one wins",
  },
  "process-env": {
    type: "boolean",
    description: "Validate the variables of the process instead of a file",
  },
  ...VALIDATION_OPTIONS,
} as const satisfies OptionSpecs;

export const DIFF_OPTIONS = {
  targets: {
    type: "string",
    value: "<list>",
    fallback: ".env,.env.production",
    description: "Env files to compare, separated by commas",
  },
  ...VALIDATION_OPTIONS,
} as const satisfies OptionSpecs;

export type CommandName = "generate" | "check" | "diff";

export const COMMANDS: Readonly<Record<CommandName, CommandSpec>> = {
  generate: {
    summary: "Generate types and schemas. It is the default command",
    usage: "dotenv-codegen [generate] [options]",
    options: GENERATE_OPTIONS,
    conflicts: [
      ["check", "watch"],
      ["check", "stdout"],
      ["check", "dry-run"],
      ["watch", "stdout"],
      ["watch", "dry-run"],
      ["json", "reporter"],
    ],
    example: "dotenv-codegen -f ts -f zod -o src/env.ts",
  },
  check: {
    summary: "Validate one environment against the contract",
    usage: "dotenv-codegen check [options]",
    options: CHECK_OPTIONS,
    conflicts: [
      ["env", "process-env"],
      ["env", "cloud-provider"],
      ["process-env", "cloud-provider"],
      ["json", "reporter"],
    ],
    example: "dotenv-codegen check --env .env --env .env.local",
  },
  diff: {
    summary: "Compare several environments with the contract",
    usage: "dotenv-codegen diff [options]",
    options: DIFF_OPTIONS,
    conflicts: [["json", "reporter"]],
    example: "dotenv-codegen diff --targets .env.staging,.env.production",
  },
};

const EXIT_CODES = [
  "  0  No problems",
  "  1  The variables or the generated files have problems",
  "  2  The command could not run: wrong usage, configuration, contract or file",
];

export type JsonMode = "off" | "compact" | "pretty";

/** Reads `--json=<mode>`, which `parseArgs` cannot read as an optional value. */
export function readJsonMode(argv: readonly string[]): JsonMode {
  const argument = argv.findLast((item) => item === "--json" || item.startsWith("--json="));
  if (argument === undefined) return "off";
  const mode = argument.split("=")[1] ?? "compact";
  if (mode === "compact" || mode === "pretty") return mode;
  throw new Error(`Unknown JSON format: ${mode}. Valid: compact, pretty`);
}

function isParseError(err: unknown): err is Error & { code: string } {
  return err instanceof TypeError && "code" in err && String(err.code).startsWith("ERR_PARSE_ARGS");
}

/** Parses the options of a command. The error of an unknown one suggests the closest. */
export function parseOptions<T extends OptionSpecs>(options: T, argv: readonly string[]) {
  const args = argv.map((item) => (item.startsWith("--json=") ? "--json" : item));
  try {
    return parseArgs({ args, options, tokens: true });
  } catch (err) {
    if (!isParseError(err)) throw err;
    if (err.code !== "ERR_PARSE_ARGS_UNKNOWN_OPTION") throw new Error(err.message, { cause: err });
    const option = /'(-[^']*)'/.exec(err.message)?.[1] ?? "";
    const hint = suggest(option.replace(/^-+/, ""), Object.keys(options), "--");
    throw new Error(`Unknown option \`${option}\`.${hint} Use --help to see every option.`, {
      cause: err,
    });
  }
}

/** Throws when two options that cannot be combined are set. */
export function assertCompatibleOptions(
  { conflicts }: CommandSpec,
  values: Readonly<Record<string, unknown>>,
): void {
  const conflict = conflicts.find((pair) => pair.every((name) => values[name] !== undefined));
  if (conflict === undefined) return;
  throw new Error(`--${conflict[0]} and --${conflict[1]} cannot be used together.`);
}

function optionLabel(name: string, { value = "" }: OptionSpec): string {
  const separator = value === "" || value.startsWith("[") ? "" : " ";
  return `--${name}${separator}${value}`;
}

/** Text of `--help`. */
export function formatHelp(name: CommandName): string {
  const { summary, usage, options, example } = COMMANDS[name];
  const rows = Object.entries(options).map(([option, spec]) => ({
    label: `${spec.short === undefined ? "    " : `-${spec.short}, `}${optionLabel(option, spec)}`,
    text: `${spec.description}${spec.fallback === undefined ? "" : ` (default: ${spec.fallback})`}`,
  }));
  const width = Math.max(...rows.map(({ label }) => label.length));
  const commands = Object.entries(COMMANDS).map(
    ([command, spec]) => `  ${command.padEnd(10)}${spec.summary}`,
  );
  return [
    ...(name === "generate" ? ["dotenv-codegen — Stop using process.env wrong.", ""] : []),
    `Usage: ${usage}`,
    "",
    `${summary}.`,
    ...(name === "generate" ? ["", "Commands:", ...commands] : []),
    "",
    "Options:",
    ...rows.map(({ label, text }) => `  ${label.padEnd(width)}  ${text}`),
    "",
    "Exit codes:",
    ...EXIT_CODES,
    "",
    "Example:",
    `  ${example}`,
  ].join("\n");
}

/** Markdown with every command and option, for the documentation. */
export function formatReference(): string {
  const sections = Object.entries(COMMANDS).map(([name, { summary, usage, options, example }]) => {
    const rows = Object.entries(options).map(([option, spec]) => {
      const short = (spec as OptionSpec).short;
      const label = `\`${optionLabel(option, spec)}\`${short === undefined ? "" : `, \`-${short}\``}`;
      const fallback = spec.fallback === undefined ? "" : `\`${spec.fallback}\``;
      return `| ${label} | ${fallback} | ${spec.description} |`;
    });
    return [
      `### \`${name}\``,
      `${summary}.`,
      `\`\`\`bash\n${usage}\n\n# Example\n${example}\n\`\`\``,
      ["| Option | Default | Description |", "| --- | --- | --- |", ...rows].join("\n"),
    ].join("\n\n");
  });
  return sections.join("\n\n");
}
