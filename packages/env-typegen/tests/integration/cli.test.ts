import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = path.resolve(CURRENT_DIR, "../..");
const DIST_CLI = path.resolve(PACKAGE_ROOT, "dist/cli.js");

/** Run the built CLI synchronously and return stdout as a string. */
function runBuiltCli(args: string[], cwd: string): string {
  const result = spawnSync("node", [DIST_CLI, ...args], {
    cwd,
    encoding: "utf8",
  });
  if (result.status !== 0) {
    throw new Error(
      `CLI exited with non-zero status.\nstdout: ${result.stdout ?? ""}\nstderr: ${result.stderr ?? ""}`,
    );
  }
  return result.stdout;
}

async function exists(filePath: string): Promise<boolean> {
  try {
    await stat(filePath);
    return true;
  } catch {
    return false;
  }
}

describe("cli integration", () => {
  let dir: string;

  afterEach(async () => {
    if (dir) await rm(dir, { recursive: true, force: true });
  });

  it("should generate typescript output using built dist/cli.js", async () => {
    dir = await mkdtemp(path.join(tmpdir(), "dotenv-codegen-int-test-"));
    const inputPath = path.join(dir, ".env.example");
    const outputPath = path.join(dir, "env.generated.ts");

    await writeFile(inputPath, "DATABASE_URL=postgres://localhost/db\n", "utf8");

    runBuiltCli(
      ["--input", inputPath, "--output", outputPath, "--generator", "typescript"],
      PACKAGE_ROOT,
    );

    const content = await readFile(outputPath, "utf8");
    expect(content).toContain("DATABASE_URL");
  });

  it("should default to typescript generator and write a single file when no --format flag is given", async () => {
    dir = await mkdtemp(path.join(tmpdir(), "dotenv-codegen-int-test-"));
    const inputPath = path.join(dir, ".env.example");
    const outputPath = path.join(dir, "env.ts");

    await writeFile(inputPath, "API_KEY=secret\n", "utf8");

    runBuiltCli(["--input", inputPath, "--output", outputPath], PACKAGE_ROOT);

    // Single generator (typescript): output uses the provided path directly, no suffix
    const content = await readFile(outputPath, "utf8");
    expect(content).toContain("API_KEY");
    expect(content).toContain("ProcessEnv");
  });

  it("should not write any files in --dry-run mode", async () => {
    dir = await mkdtemp(path.join(tmpdir(), "dotenv-codegen-int-test-"));
    const inputPath = path.join(dir, ".env.example");
    const outputPath = path.join(dir, "env.generated.ts");

    await writeFile(inputPath, "SECRET=abc\n", "utf8");

    runBuiltCli(
      ["--input", inputPath, "--output", outputPath, "--generator", "typescript", "--dry-run"],
      PACKAGE_ROOT,
    );

    expect(await exists(outputPath)).toBe(false);
  });

  it("should run without error when --no-format flag is given", async () => {
    dir = await mkdtemp(path.join(tmpdir(), "dotenv-codegen-int-test-"));
    const inputPath = path.join(dir, ".env.example");
    const outputPath = path.join(dir, "env.generated.ts");

    await writeFile(inputPath, "PORT=3000\n", "utf8");

    runBuiltCli(
      ["--input", inputPath, "--output", outputPath, "--generator", "typescript", "--no-format"],
      PACKAGE_ROOT,
    );

    const content = await readFile(outputPath, "utf8");
    expect(content).toContain("PORT");
  });

  it("should handle multiple --input files and produce one output per input", async () => {
    dir = await mkdtemp(path.join(tmpdir(), "dotenv-codegen-int-test-"));
    // Use non-dotfile names so derived outputs are clearly visible (not hidden files)
    const input1 = path.join(dir, "app.env.example");
    const input2 = path.join(dir, "local.env.example");
    const outputPath = path.join(dir, "out.ts");

    await writeFile(input1, "DATABASE_URL=postgres://localhost/db\n", "utf8");
    await writeFile(input2, "REDIS_URL=redis://localhost\n", "utf8");

    runBuiltCli(
      ["--input", input1, "--input", input2, "--output", outputPath, "--generator", "typescript"],
      PACKAGE_ROOT,
    );

    // Multi-input + 1 generator (isSingle=true): each output is named after the
    // input's basename-without-ext + the output extension.
    // app.env.example → app.env.ts ; local.env.example → local.env.ts
    const content1 = await readFile(path.join(dir, "app.env.ts"), "utf8");
    const content2 = await readFile(path.join(dir, "local.env.ts"), "utf8");

    expect(content1).toContain("DATABASE_URL");
    expect(content2).toContain("REDIS_URL");
  });

  // F2: dotfile collision regression test
  it("should produce distinct output files for dotfile inputs with the same .env prefix", async () => {
    dir = await mkdtemp(path.join(tmpdir(), "dotenv-codegen-int-test-"));
    // Both inputs are dotfiles sharing the ".env" stem — the old code would
    // derive the same stem (".env") for both, causing the second to overwrite first.
    const input1 = path.join(dir, ".env.example");
    const input2 = path.join(dir, ".env.extra");
    const outputPath = path.join(dir, "out.ts");

    await writeFile(input1, "DATABASE_URL=postgres://localhost/db\n", "utf8");
    await writeFile(input2, "REDIS_URL=redis://localhost\n", "utf8");

    runBuiltCli(
      ["--input", input1, "--input", input2, "--output", outputPath, "--generator", "typescript"],
      PACKAGE_ROOT,
    );

    // .env.example → env-example.ts ; .env.extra → env-extra.ts
    const content1 = await readFile(path.join(dir, "env-example.ts"), "utf8");
    const content2 = await readFile(path.join(dir, "env-extra.ts"), "utf8");

    expect(content1).toContain("DATABASE_URL");
    expect(content2).toContain("REDIS_URL");
    // Ensure neither file contains the other's content (no overwrite)
    expect(content1).not.toContain("REDIS_URL");
    expect(content2).not.toContain("DATABASE_URL");
  });
});

describe("TypeScript contract and configuration", () => {
  let dir: string;

  beforeAll(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "dotenv-codegen-int-ts-"));
    await writeFile(
      path.join(dir, "env.contract.ts"),
      [
        'type Entry = { name: string; expectedType: "number"; required: boolean };',
        'const vars: Entry[] = [{ name: "PORT", expectedType: "number", required: true }];',
        "export default { vars };",
      ].join("\n"),
    );
    await writeFile(
      path.join(dir, "dotenv-codegen.config.ts"),
      'export default { output: "custom.ts" as string };\n',
    );
    await writeFile(path.join(dir, ".env"), "PORT=3000\n");
  });

  afterAll(async () => rm(dir, { recursive: true, force: true }));

  const run = (nodeArgs: string[], ...args: string[]) =>
    spawnSync("node", [...nodeArgs, DIST_CLI, ...args], { cwd: dir, encoding: "utf8" });

  it("should load both with the type stripping of Node", async () => {
    expect(run([], "check").status).toBe(0);
    expect(run([]).status).toBe(0);
    expect(await readFile(path.join(dir, "custom.ts"), "utf8")).toContain("PORT: number");
  });

  it("should explain what to do when it is disabled", () => {
    const { status, stderr } = run(["--no-experimental-strip-types"], "check");
    expect(status).toBe(2);
    expect(stderr).toContain("TypeScript support is disabled");
    expect(stderr).toContain(".mjs");
  });
});

describe("a package.json with commonjs", () => {
  it("should say how to load a TypeScript contract", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "dotenv-codegen-int-cjs-"));
    await writeFile(path.join(dir, "package.json"), '{ "type": "commonjs" }');
    await writeFile(path.join(dir, "env.contract.ts"), "export default { vars: [] };\n");
    const { stderr } = spawnSync("node", [DIST_CLI], { cwd: dir, encoding: "utf8" });
    expect(stderr).toContain("Rename it to .mts");
    await rm(dir, { recursive: true, force: true });
  });
});

describe("process of the built CLI", () => {
  let dir: string;

  beforeAll(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "dotenv-codegen-int-exit-"));
    await writeFile(path.join(dir, ".env.example"), "PORT=3000\n");
    await writeFile(path.join(dir, ".env"), "PORT=x\nPORT=y\n");
    await writeFile(
      path.join(dir, "late.mjs"),
      "setTimeout(() => { throw new Error('late'); });\n" +
        "await new Promise((resolve) => setTimeout(resolve, 200));\nexport default { vars: [] };\n",
    );
    await writeFile(path.join(dir, "hang.mjs"), "await new Promise(() => {});\n");
    const extras = Array.from({ length: 5000 }, (_, index) => `VARIABLE_${index}=abc`);
    await writeFile(path.join(dir, "large.env"), ["PORT=1", ...extras].join("\n"));
  });

  afterAll(async () => rm(dir, { recursive: true, force: true }));

  const run = (...args: string[]) =>
    spawnSync("node", [DIST_CLI, ...args], { cwd: dir, encoding: "utf8" });

  it.each([
    [0, ["--stdout"]],
    [1, ["check"]],
    [2, ["check", "--bogus"]],
    [2, ["check", "--contract", "late.mjs"]],
    [2, ["--check", "--watch"]],
    [2, ["check", "--contract", "hang.mjs"]],
  ])("should exit with %i for %j", (status, args) => {
    expect(run(...args).status).toBe(status);
  });

  it("should not fail when the reader closes the pipe", async () => {
    const child = spawn("node", [DIST_CLI, "check", "--env", "large.env"], { cwd: dir });
    let stderr = "";
    child.stderr.on("data", (chunk) => (stderr += String(chunk)));
    child.stdout.once("data", () => child.stdout.destroy());
    const [status] = (await once(child, "close")) as [number];
    expect(status).toBe(0);
    expect(stderr).not.toContain("EPIPE");
  });

  it("should keep the warnings out of the JSON", () => {
    const { stdout, stderr } = run("check", "--json");
    expect(JSON.parse(stdout)).toMatchObject({ status: "fail" });
    expect(stderr).toContain("ENV_DUPLICATE");
  });

  it("should refuse an old Node.js before loading anything", () => {
    const setup =
      'data:text/javascript,Object.defineProperty(process.versions,"node",{value:"22.13.0"})';
    const old = spawnSync("node", ["--import", setup, DIST_CLI], { cwd: dir, encoding: "utf8" });
    expect(old.status).toBe(2);
    expect(old.stderr.trim().split("\n")).toHaveLength(1);
    expect(old.stderr).toContain("22.18");
  });
});
