import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { runCli } from "../src/cli.js";
import { validateEnv } from "../src/validation/engine.js";
import type { ValidationReport } from "../src/validation/types.js";
import { runValidationCommand } from "../src/validation-command.js";

const PORT = '{ name: "PORT", expectedType: "number", required: true }';
const contractSource = (...vars: string[]) => `export default { vars: [${vars.join(", ")}] };\n`;

describe("check and diff", () => {
  let dir: string;
  let stdout: string[];
  let stderr: string[];

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "dotenv-codegen-validation-"));
    stdout = [];
    stderr = [];
    vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
      stdout.push(String(chunk));
      return true;
    });
    vi.spyOn(console, "log").mockImplementation((text) => void stdout.push(String(text)));
    for (const method of ["warn", "error"] as const) {
      vi.spyOn(console, method).mockImplementation((text) => void stderr.push(String(text)));
    }
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    await rm(dir, { recursive: true, force: true });
  });

  async function write(files: Record<string, string>): Promise<void> {
    for (const [name, content] of Object.entries(files)) {
      await mkdir(path.dirname(path.join(dir, name)), { recursive: true });
      await writeFile(path.join(dir, name), content);
    }
  }

  async function run(command: "check" | "diff", ...argv: string[]): Promise<number> {
    stdout = [];
    stderr = [];
    return runValidationCommand({ command, argv, cwd: dir });
  }

  async function report(command: "check" | "diff", ...argv: string[]): Promise<ValidationReport> {
    await run(command, ...argv, "--json");
    return JSON.parse(stdout.join("")) as ValidationReport;
  }

  const codes = ({ issues }: ValidationReport) =>
    issues.map(({ code, environment, key }) => `${code} ${environment}:${key}`);

  describe("contract", () => {
    it("should use the same origin in every command and say which", async () => {
      await write({
        ".env.example": "OTHER=1\n",
        "env.contract.mjs": contractSource(PORT),
        ".env": "PORT=1\n",
        ".env.production": "PORT=1\n",
      });
      expect(await run("check")).toBe(0);
      expect(stderr).toContain("Contract: env.contract.mjs");
      expect(await run("diff")).toBe(0);
      expect(stderr).toContain("Contract: env.contract.mjs");

      const generated = path.join(dir, "env.ts");
      await runCli(["-o", generated], dir);
      expect(await readFile(generated, "utf8")).toContain("PORT: number");
      expect(stderr.join("\n")).toMatch(/Found .*env\.contract\.mjs \(1 variable\)/);

      await runCli(["-o", generated, "--input", path.join(dir, ".env.example")], dir);
      expect(await readFile(generated, "utf8")).toContain("OTHER: number");
      expect(codes(await report("check", "--input", ".env.example"))).toContain(
        "ENV_MISSING .env:OTHER",
      );
    });

    it("should apply the annotations of the example", async () => {
      await write({
        ".env.example": "# @min 1\n# @max 5\nWORKERS=2\n# @secret\n# @type number\nPIN=1\n",
        ".env": "WORKERS=9\nPIN=hidden\n",
      });
      const result = await report("check", "--debug-values");
      expect(codes(result)).toEqual([
        "ENV_INVALID_VALUE .env:WORKERS",
        "ENV_INVALID_TYPE .env:PIN",
      ]);
      expect(result.issues.map(({ value }) => value)).toEqual(["9", null]);
    });

    it("should hide what the validated file marks as secret", async () => {
      await write({
        "env.contract.mjs": contractSource(PORT),
        ".env": "PORT=1\n# @secret\nPIN_CODE=424242\n",
      });
      const [issue] = (await report("check", "--debug-values")).issues;
      expect(issue).toMatchObject({ key: "PIN_CODE", value: null });
    });

    it.each([
      ["transformSource: async ({ values }) => values", "transformSource"],
      ["transformSource: () => ({ PORT: 1 })", "transformSource"],
      ["transformSource: () => null", "transformSource"],
      ["transformContract: async (contract) => contract", "transformContract"],
      ["transformReport: () => undefined", "transformReport"],
      ["transformReport: () => ({})", "transformReport"],
      ['transformReport: () => ({ status: "ok", summary: {}, issues: [] })', "transformReport"],
    ])("should reject a plugin with %s", async (hook, name) => {
      await write({
        "env.contract.mjs": contractSource(PORT),
        ".env": "PORT=bad\n",
        "plugin.mjs": `export default { name: "faulty", ${hook} };`,
      });
      await expect(run("check", "--plugin", "plugin.mjs")).rejects.toThrow(
        `The plugin faulty is not valid: ${name}`,
      );
    });

    it("should warn when a file is validated against itself", async () => {
      await write({ ".env": "PORT=1\n" });
      expect(await run("check")).toBe(0);
      expect(stderr.join("\n")).toMatch(/both the contract and the environment.*\.env\.example/);
    });

    it("should apply contract plugins in generate, check and diff", async () => {
      await write({
        ".env.example": "PORT=1\n",
        ".env": "PORT=1\n",
        ".env.production": "PORT=1\n",
        "plugin.mjs": `export default { name: "p", transformContract: ({ vars }) => ({
          vars: [...vars, { name: "REGION", expectedType: "string", required: true }] }) };`,
        "dotenv-codegen.config.mjs": 'export default { plugins: ["./plugin.mjs"] };',
      });
      expect(codes(await report("check"))).toEqual(["ENV_MISSING .env:REGION"]);
      expect(codes(await report("diff"))).toHaveLength(2);
      const generated = path.join(dir, "env.ts");
      await runCli(["-o", generated], dir);
      expect(await readFile(generated, "utf8")).toContain("REGION: string");
    });

    it("should ask which input to use when there are several", async () => {
      await write({
        "a.env": "PORT=1\n",
        "b.env": "PORT=1\n",
        ".env": "PORT=1\n",
        "dotenv-codegen.config.mjs": 'export default { input: ["a.env", "b.env"] };',
      });
      await expect(run("check")).rejects.toThrow("--input: a.env, b.env");
      await expect(run("diff")).rejects.toThrow("--input: a.env, b.env");
      expect(await run("check", "--input", "a.env")).toBe(0);
    });
  });

  describe("check", () => {
    beforeEach(async () => write({ "env.contract.mjs": contractSource(PORT) }));

    it("should warn about undeclared variables, and fail with --max-warnings", async () => {
      await write({ ".env": "PORT=1\nOLD_KEY=1\n" });
      expect(await run("check")).toBe(0);
      expect(stdout.join("")).toContain("ENV_EXTRA");
      expect(await run("check", "--max-warnings", "1")).toBe(0);
      expect(await run("check", "--max-warnings", "0")).toBe(1);
      expect(stderr.join("\n")).toContain("1 warnings, more than 0");
      await expect(run("check", "--max-warnings", "many")).rejects.toThrow("expects a number");
    });

    it("should not treat a missing file as an empty environment", async () => {
      await expect(run("check", "--env", ".env.prodution")).rejects.toThrow(
        /File not found: .*\.env\.prodution/,
      );
      await expect(run("check")).rejects.toThrow(/--env <path>[\s\S]*--process-env/);
      expect(stdout).toEqual([]);
    });

    it("should validate the process without files or undeclared variables", async () => {
      vi.stubEnv("PORT", undefined);
      expect(await run("check", "--process-env")).toBe(1);
      expect(codes(await report("check", "--process-env"))).toEqual([
        "ENV_MISSING process.env:PORT",
      ]);
      vi.stubEnv("PORT", "3000");
      expect(await run("check", "--process-env")).toBe(0);
    });

    it("should combine files, and the last one wins", async () => {
      await write({ ".env": "PORT=bad\n", ".env.local": "PORT=1\n" });
      expect(await run("check", "--env", ".env", "--env", ".env.local")).toBe(0);
      expect(await run("check", "--env", ".env.local", "--env", ".env")).toBe(1);
    });

    it.each([
      [["--env", ".env", "--process-env"], "--env and --process-env"],
      [["--process-env", "--cloud-provider", "aws"], "--process-env and --cloud-provider"],
      [["--cloud-file", "x.json"], "needs --cloud-provider"],
      [["--cloud-provider", "invalid"], "Unknown cloud provider"],
      [["--contract", "missing.mjs"], "Contract file not found"],
      [["--targets", ".env"], "--targets"],
      [["--config", "missing.mjs"], "Config file not found"],
    ])("should reject %j without validating", async (argv, message) => {
      await write({ ".env": "PORT=bad\n" });
      await expect(run("check", ...argv)).rejects.toThrow(message);
      expect(stdout).toEqual([]);
    });

    it("should never print a value", async () => {
      await write({ ".env": "PORT=abcSECRET\nOTHER=xyzSECRET\n" });
      await run("check", "--output-file", "reports/check.json");
      await run("check", "--json=pretty");
      const persisted = await readFile(path.join(dir, "reports/check.json"), "utf8");
      const everything = [...stdout, ...stderr, persisted].join("\n");
      expect(everything).toContain("ENV_INVALID_TYPE");
      expect(everything).not.toMatch(/abcSECRET|xyzSECRET/);
    });

    it("should give the same issues as validateEnv", async () => {
      const values = { PORT: "bad", OTHER: "1" };
      await write({ ".env": "PORT=bad\nOTHER=1\n" });
      const contract = {
        vars: [{ name: "PORT", expectedType: "number", required: true } as const],
      };
      const fromCode = validateEnv(contract, values, { source: "file", environment: ".env" });
      const issues = (await report("check")).issues.map(({ file, line, ...issue }) => {
        expect([file, typeof line]).toEqual([".env", "number"]);
        return issue;
      });
      expect(issues).toEqual(fromCode.issues);
    });

    it("should not show the content of a malformed cloud snapshot", async () => {
      await write({ "aws.json": "sk_live_zzz" });
      const error = await run("check", "--cloud-provider", "aws", "--cloud-file", "aws.json").catch(
        String,
      );
      expect(error).toMatch(/aws\.json is not valid JSON/);
      expect(error).not.toContain("sk_live");
    });

    it("should validate a cloud snapshot", async () => {
      await write({ "vercel.json": JSON.stringify([{ key: "PORT", value: "3000" }]) });
      const argv = ["--cloud-provider", "vercel", "--cloud-file", "vercel.json"];
      expect(await report("check", ...argv)).toMatchObject({
        status: "ok",
        meta: { env: "cloud:vercel" },
      });
    });
  });

  describe("diff", () => {
    beforeEach(async () => write({ "env.contract.mjs": contractSource(PORT) }));

    it("should compare the targets of the configuration", async () => {
      await write({
        "config/custom.mjs": `export default {
          schemaFile: "../env.contract.mjs",
          diffTargets: ["../.env.a", "../.env.b"],
          plugins: [{ name: "r", transformReport: (r) => ({ ...r, recommendations: ["x"] }) }],
        };`,
        ".env.a": "PORT=1\n",
        ".env.b": "PORT=bad\n",
      });
      const result = await report("diff", "--config", "config/custom.mjs");
      expect(codes(result)).toEqual(["ENV_INVALID_TYPE .env.b:PORT"]);
      expect(result.recommendations).toEqual(["x"]);
    });

    it("should need two environments that exist", async () => {
      await write({ ".env": "PORT=1\n" });
      await expect(run("diff")).rejects.toThrow("at least two environments, and found .env.");
      await expect(run("diff", "--targets", ".env,.env")).rejects.toThrow("at least two");
      await expect(run("diff", "--targets", ".env,.env.x")).rejects.toThrow("File not found");
    });

    it("should count a cloud snapshot as an environment", async () => {
      await write({
        ".env": "PORT=1\n",
        "aws.json": JSON.stringify({ Parameters: [{ Name: "/prod/PORT", Value: "x" }] }),
      });
      const argv = ["--cloud-provider", "aws", "--cloud-file", "aws.json"];
      expect(codes(await report("diff", ...argv))).toEqual(["ENV_INVALID_TYPE cloud:aws:PORT"]);
    });
  });

  it.each(["check", "diff"] as const)("should document %s in its help", async (command) => {
    expect(await run(command, "--help")).toBe(0);
    const help = stdout.join("\n");
    expect(help).toContain(`Usage: dotenv-codegen ${command}`);
    expect(help).toContain("Exit codes:");
    expect(help).toContain("--max-warnings");
  });
});
