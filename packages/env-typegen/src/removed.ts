import { existsSync } from "node:fs";
import path from "node:path";

const MIGRATION_GUIDE_URL =
  "https://github.com/xabierlameiro/dotenv-codegen/blob/main/packages/env-typegen/MIGRATION.md";

type Removal = {
  /** Version that stopped supporting it. */
  since: string;
  /** What to do instead. */
  instead: string;
};

const NO_PROVIDER_SYNC =
  "dotenv-codegen no longer connects to providers or writes to them. Use the CLI of your provider.";
const NO_GOVERNANCE = "Policies and rollouts were removed. Delete it.";
const NEVER_READ = "It had no effect. Delete it.";
const UNDECLARED_ARE_WARNINGS =
  "Undeclared variables are always warnings. Use `--max-warnings 0` to fail on them.";

/** Commands that existed in an earlier version. Kept until 2.0. */
export const REMOVED_COMMANDS: Readonly<Record<string, Removal>> = {
  doctor: {
    since: "0.4.0",
    instead: "Run `dotenv-codegen check` and `dotenv-codegen diff` instead.",
  },
  verify: {
    since: "0.4.0",
    instead: "Run `dotenv-codegen check` and `dotenv-codegen diff` instead.",
  },
  pull: { since: "0.4.0", instead: NO_PROVIDER_SYNC },
  plan: { since: "0.4.0", instead: NO_PROVIDER_SYNC },
  "sync-preview": { since: "0.4.0", instead: NO_PROVIDER_SYNC },
  "sync-apply": { since: "0.4.0", instead: NO_PROVIDER_SYNC },
  "confirmation-token": { since: "0.4.0", instead: NO_PROVIDER_SYNC },
};

/** Configuration keys that existed in an earlier version. Kept until 2.0. */
export const REMOVED_CONFIG_KEYS: Readonly<Record<string, Removal>> = {
  version: { since: "0.4.0", instead: NEVER_READ },
  schemaMode: { since: "0.4.0", instead: NEVER_READ },
  rules: { since: "0.4.0", instead: "It had no effect. Delete it." },
  environments: { since: "0.4.0", instead: "It had no effect. Use `diffTargets`." },
  providers: { since: "0.4.0", instead: NO_PROVIDER_SYNC },
  writePolicy: { since: "0.4.0", instead: NO_PROVIDER_SYNC },
  policy: { since: "0.4.0", instead: NO_GOVERNANCE },
  policyPackLock: { since: "0.4.0", instead: NO_GOVERNANCE },
  policyPackFetch: { since: "0.4.0", instead: NO_GOVERNANCE },
  policyPackTrust: { since: "0.4.0", instead: NO_GOVERNANCE },
  policyDistribution: { since: "0.4.0", instead: NO_GOVERNANCE },
  templates: { since: "0.4.0", instead: NO_GOVERNANCE },
  strict: { since: "0.4.0", instead: UNDECLARED_ARE_WARNINGS },
};

/** Options of `check` and `diff` that existed in an earlier version. Kept until 2.0. */
export const REMOVED_OPTIONS: Readonly<Record<string, Removal>> = {
  "--strict": { since: "0.4.0", instead: UNDECLARED_ARE_WARNINGS },
  "--no-strict": { since: "0.4.0", instead: UNDECLARED_ARE_WARNINGS },
  "--example": { since: "0.4.0", instead: "Use `--input`." },
};

/** Throws when `command` is one that an earlier version had. */
export function assertCommandNotRemoved(command: string | undefined): void {
  if (command === undefined || !Object.hasOwn(REMOVED_COMMANDS, command)) return;
  const removal = REMOVED_COMMANDS[command];
  if (removal === undefined) return;
  throw new Error(
    `The \`${command}\` command was removed in ${removal.since}. ${removal.instead}\n` +
      `Migration guide: ${MIGRATION_GUIDE_URL}`,
  );
}

/** Throws when `argv` has an option that an earlier version had. */
export function assertOptionsNotRemoved(argv: readonly string[]): void {
  for (const argument of argv) {
    const name = argument.split("=")[0] ?? "";
    const removal = Object.hasOwn(REMOVED_OPTIONS, name) ? REMOVED_OPTIONS[name] : undefined;
    if (removal === undefined) continue;
    throw new Error(
      `The \`${name}\` option was removed in ${removal.since}. ${removal.instead}\n` +
        `Migration guide: ${MIGRATION_GUIDE_URL}`,
    );
  }
}

/** Throws one error that names every removed key that `config` still sets. */
export function assertNoRemovedConfigKeys(config: unknown, filePath: string): void {
  if (typeof config !== "object" || config === null) return;
  const present = Object.entries(REMOVED_CONFIG_KEYS).filter(([key]) => Object.hasOwn(config, key));
  if (present.length === 0) return;
  const lines = present.map(
    ([key, { since, instead }]) => `  - ${key} (removed in ${since}): ${instead}`,
  );
  throw new Error(
    [
      `${filePath} sets options that no longer exist:`,
      ...lines,
      `Migration guide: ${MIGRATION_GUIDE_URL}`,
    ].join("\n"),
  );
}

/** Throws when `cwd` has a configuration file with the name that it had before 0.4.0. */
export function assertNoRenamedConfigFile(cwd: string): void {
  for (const extension of ["ts", "mts", "mjs", "js"]) {
    const name = `env-typegen.config.${extension}`;
    if (!existsSync(path.resolve(cwd, name))) continue;
    throw new Error(
      `${name} is no longer read. Rename it to dotenv-codegen.config.${extension}.\n` +
        `Migration guide: ${MIGRATION_GUIDE_URL}`,
    );
  }
}
