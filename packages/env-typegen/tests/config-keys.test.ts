import { readFileSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { runCli } from "../src/cli.js";

const CONFIG_SOURCE = readFileSync(path.resolve(import.meta.dirname, "../src/config.ts"), "utf8");

type Probe = {
  command: "generate" | "check" | "diff";
  /** The value of the key, as source code. */
  value: string;
  /** Other arguments, when the key only shows with them. */
  args?: string[];
};

/** One entry per key of `DotenvCodegenConfig`: setting it must change what the command does. */
const PROBES: Record<string, Probe> = {
  input: { command: "generate", value: '"other.env"' },
  output: { command: "generate", value: '"custom.ts"' },
  generators: { command: "generate", value: '["zod"]' },
  format: { command: "generate", value: "false", args: ["-f", "zod"] },
  inferenceRules: {
    command: "generate",
    value: '[{ id: "x", priority: 0, match: (key) => key === "PORT", type: "boolean" }]',
  },
  schemaFile: { command: "generate", value: '"other.contract.mjs"' },
  diffTargets: { command: "diff", value: '["other.env", ".env"]' },
  plugins: {
    command: "check",
    value: '[{ name: "x", transformSource: () => ({ PORT: "invalid" }) }]',
  },
};

describe("configuration keys", () => {
  let dir: string;
  const originalCwd = process.cwd();

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "dotenv-codegen-config-keys-"));
    const contract = (name: string) =>
      `export default { vars: [{ name: "${name}", expectedType: "string", required: true }] };\n`;
    await Promise.all([
      writeFile(path.join(dir, ".env.example"), "# @description First.\nPORT=3000\nNAME='a'\n"),
      writeFile(path.join(dir, ".env"), "PORT=3000\nEXTRA=1\n"),
      writeFile(path.join(dir, ".env.production"), "PORT=3000\n"),
      writeFile(path.join(dir, "other.env"), "OTHER=1\n"),
      writeFile(path.join(dir, "other.contract.mjs"), contract("OTHER")),
    ]);
    process.chdir(dir);
  });

  afterEach(async () => {
    process.chdir(originalCwd);
    vi.restoreAllMocks();
    await rm(dir, { recursive: true, force: true });
  });

  /** Runs the command with one config and returns everything a user could observe. */
  async function observe(argv: string[], config: string, name: string): Promise<string> {
    const [command, ...args] = argv;
    const seen: string[] = [];
    const record = (chunk: unknown): boolean => {
      seen.push(String(chunk));
      return true;
    };
    vi.spyOn(process.stdout, "write").mockImplementation(record);
    for (const method of ["log", "warn", "error"] as const) {
      vi.spyOn(console, method).mockImplementation(record);
    }
    const configPath = path.join(dir, name);
    await writeFile(configPath, `export default ${config};\n`);
    const code = await runCli([command ?? "", "--config", configPath, ...args], dir);
    if (command === "generate") {
      const read = async (file: string) => readFile(path.join(dir, file), "utf8").catch(() => "-");
      seen.push(await read("src/env.ts"), await read("custom.ts"));
    }
    return [String(code), ...seen].join("\n");
  }

  it("should have a probe for every key", () => {
    const body =
      /export type DotenvCodegenConfig = \{([\s\S]*?)\n\};/.exec(CONFIG_SOURCE)?.[1] ?? "";
    const keys = [...body.matchAll(/^ {2}(\w+)\??:/gm)].map(([, key]) => key);
    expect(keys.toSorted()).toEqual(Object.keys(PROBES).toSorted());
  });

  it.each(Object.entries(PROBES))("should change the result when %s is set", async (key, probe) => {
    const { command, value, args = [] } = probe;
    const without = await observe([command, ...args], "{}", "without.mjs");
    const set = await observe([command, ...args], `{ ${key}: ${value} }`, "with.mjs");
    expect(set).not.toBe(without);
  });

  it.each(["generate", "check", "diff"])("should be deterministic in %s", async (command) => {
    const first = await observe([command], "{}", "first.mjs");
    await rm(path.join(dir, "src"), { recursive: true, force: true });
    expect(await observe([command], "{}", "second.mjs")).toBe(first);
  });
});
