import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { runCli } from "../src/cli.js";
import { loadConfig } from "../src/config.js";
import { REMOVED_COMMANDS, REMOVED_CONFIG_KEYS, REMOVED_OPTIONS } from "../src/removed.js";

const MIGRATION_GUIDE = path.resolve(import.meta.dirname, "../MIGRATION.md");

describe("removed features", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "dotenv-codegen-removed-"));
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    await rm(dir, { recursive: true, force: true });
  });

  it.each(["ts", "mts", "mjs", "js"])(
    "should reject env-typegen.config.%s, the name before 0.4.0",
    async (extension) => {
      const oldName = `env-typegen.config.${extension}`;
      await writeFile(path.join(dir, oldName), "export default {};\n");
      await expect(loadConfig(dir)).rejects.toThrow(
        `${oldName} is no longer read. Rename it to dotenv-codegen.config.${extension}.`,
      );
      await writeFile(path.join(dir, "dotenv-codegen.config.mjs"), "export default {};\n");
      await expect(loadConfig(dir)).resolves.toEqual({});
    },
  );

  it.each([
    ["doctor", "dotenv-codegen check"],
    ["verify", "dotenv-codegen diff"],
    ["pull", "no longer connects to providers or writes to them"],
    ["plan", "no longer connects to providers or writes to them"],
    ["sync-preview", "no longer connects to providers or writes to them"],
    ["sync-apply", "no longer connects to providers or writes to them"],
    ["confirmation-token", "no longer connects to providers or writes to them"],
  ])("should reject %s with an alternative and do nothing", async (command, alternative) => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await writeFile(path.join(dir, ".env.example"), "PORT=3000\n");

    const run = runCli([command, "vercel", "--apply", "--env", ".env"], dir);

    await expect(run).rejects.toThrow(`\`${command}\` command was removed in 0.4.0`);
    await expect(run).rejects.toThrow(alternative);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(existsSync(path.join(dir, "src"))).toBe(false);
  });

  it("should cover every removed command above", () => {
    expect(Object.keys(REMOVED_COMMANDS)).toHaveLength(7);
  });

  it("should not list removed commands in the help", async () => {
    const logged = vi.spyOn(console, "log").mockImplementation(() => undefined);
    await runCli(["--help"], dir);
    const help = String(logged.mock.calls[0]?.[0]);
    for (const command of ["generate", "check", "diff"]) expect(help).toContain(command);
    for (const command of Object.keys(REMOVED_COMMANDS)) {
      expect(help).not.toMatch(new RegExp(String.raw`^\s+${command}\s`, "m"));
    }
  });

  it.each([
    ["check", ["--strict"], "--max-warnings 0"],
    ["diff", ["--no-strict"], "--max-warnings 0"],
    ["check", ["--example", ".env.example"], "--input"],
    ["check", ["--example=.env.example"], "--input"],
  ])("should reject %s %j with an alternative", async (command, args, alternative) => {
    const run = runCli([command, ...args], dir);
    await expect(run).rejects.toThrow("option was removed in 0.4.0");
    await expect(run).rejects.toThrow(alternative);
  });

  describe("configuration keys", () => {
    const CONFIG =
      'export default { input: ".env.example", writePolicy: {}, policyPackTrust: {} };\n';

    it("should name every removed key in one error", async () => {
      await writeFile(path.join(dir, "dotenv-codegen.config.mjs"), CONFIG);
      const load = loadConfig(dir);
      await expect(load).rejects.toThrow("writePolicy");
      await expect(load).rejects.toThrow("policyPackTrust");
    });

    it.each([
      ["generate", ["--config"]],
      ["check", ["check", "--config"]],
      ["diff", ["diff", "--config"]],
    ])("should reject them in %s with --config", async (_name, args) => {
      const configPath = path.join(dir, "custom.mjs");
      await writeFile(configPath, CONFIG);
      await expect(runCli([...args, configPath], dir)).rejects.toThrow(
        /writePolicy[\s\S]*policyPackTrust/,
      );
    });
  });

  it("should document every removed command and key in the migration guide", () => {
    const guide = readFileSync(MIGRATION_GUIDE, "utf8");
    for (const name of [
      ...Object.keys(REMOVED_COMMANDS),
      ...Object.keys(REMOVED_CONFIG_KEYS),
      ...Object.keys(REMOVED_OPTIONS),
    ]) {
      expect(guide).toContain(`\`${name}\``);
    }
  });
});
