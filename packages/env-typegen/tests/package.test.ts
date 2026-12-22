import { execSync, spawnSync } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "..");
const TARBALLS = path.join(ROOT, "node_modules/.package-test");
const INSTALLED = "node_modules/@xlameiro/env-typegen";

/** An empty project with the file that npm would publish. */
let dir: string;

/** Runs a command as a user would. Only takes literals: they go through a shell. */
function run(command: string, cwd = dir): { status: number; stdout: string; stderr: string } {
  try {
    return {
      status: 0,
      stdout: execSync(command, { cwd, encoding: "utf8", stdio: "pipe" }),
      stderr: "",
    };
  } catch (err) {
    const { status, stdout, stderr } = err as { status: number; stdout: string; stderr: string };
    return { status, stdout, stderr };
  }
}

function write(name: string, content: string): void {
  mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
  writeFileSync(path.join(dir, name), content);
}

function sizeOf(folder: string): number {
  return readdirSync(path.join(dir, folder), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .reduce((total, entry) => total + statSync(path.join(entry.parentPath, entry.name)).size, 0);
}

beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), "env-typegen-package-"));
  rmSync(TARBALLS, { recursive: true, force: true });
  mkdirSync(TARBALLS, { recursive: true });
  const packed = run("npm pack --pack-destination node_modules/.package-test", ROOT);
  expect(packed.status, packed.stderr).toBe(0);
  const [tarball = ""] = readdirSync(TARBALLS);
  cpSync(path.join(TARBALLS, tarball), path.join(dir, "package.tgz"));
  write("package.json", '{ "name": "consumer", "private": true }');
  write(".env.example", "PORT=3000\n");
  write(".env", "PORT=3000\n");
  write(".env.bad", "PORT=x\n");
  // Nothing to download: the package has no dependencies.
  const installed = run("npm install ./package.tgz --offline --no-audit --no-fund");
  expect(installed.status, installed.stderr).toBe(0);
}, 120_000);

afterAll(() => {
  rmSync(TARBALLS, { recursive: true, force: true });
  rmSync(dir, { recursive: true, force: true });
});

describe("published package", () => {
  it("should be small", () => {
    expect(sizeOf(INSTALLED), "bytes of the package").toBeLessThan(700_000);
    expect(sizeOf("node_modules"), "bytes of the installation").toBeLessThan(1_000_000);
  });

  it("should have every file that it needs", () => {
    const files = readdirSync(path.join(dir, INSTALLED));
    for (const name of ["LICENSE", "THIRD_PARTY_LICENSES", "MIGRATION.md", "README.md"]) {
      expect(files).toContain(name);
    }
    const schema = run(`node -p "require('@xlameiro/env-typegen/schemas/report.v1.json').title"`);
    expect(schema).toMatchObject({ status: 0, stdout: "env-typegen report\n" });
  });

  it.each([
    [0, "npx --no-install env-typegen --version"],
    [0, "npx --no-install env-typegen -f ts -f zod -f t3 -f declaration"],
    [0, "npx --no-install env-typegen -f ts -f zod -f t3 -f declaration --check"],
    [1, "npx --no-install env-typegen --check -o missing.ts"],
    [0, "npx --no-install env-typegen check"],
    [1, "npx --no-install env-typegen check --env .env.bad"],
    [1, "npx --no-install env-typegen diff --targets .env,.env.bad"],
    [2, "npx --no-install env-typegen doctor"],
  ])("should exit with %i: %s", { timeout: 30_000 }, (status, command) => {
    const result = run(command);
    expect(result.status, result.stderr).toBe(status);
  });

  it("should load with import and with require", () => {
    write("load.mjs", 'import { defineConfig } from "@xlameiro/env-typegen"; defineConfig({});');
    write("load.cjs", 'require("@xlameiro/env-typegen").defineConfig({});');
    expect(run("node load.mjs")).toMatchObject({ status: 0 });
    expect(run("node load.cjs")).toMatchObject({ status: 0 });
  });

  it.each(["commonjs", "module"])(
    "should have types for a %s project",
    { timeout: 60_000 },
    (type) => {
      write(`${type}/package.json`, JSON.stringify({ type }));
      write(
        `${type}/use.ts`,
        'import { defineConfig, type EnvContract } from "@xlameiro/env-typegen";\n' +
          'export const config = defineConfig({ generators: ["zod"] });\n' +
          "export const contract: EnvContract = { vars: [] };\n",
      );
      const tsc = path.join(ROOT, "node_modules/typescript/bin/tsc");
      for (const mode of ["node16", "nodenext"]) {
        const args = [tsc, "--noEmit", "--strict", "--module", mode, "use.ts"];
        const cwd = path.join(dir, type);
        const { status, stdout } = spawnSync(process.execPath, args, { cwd, encoding: "utf8" });
        expect(status, stdout).toBe(0);
      }
    },
  );

  it("should not need anything installed", () => {
    const manifest = readFileSync(path.join(dir, INSTALLED, "package.json"), "utf8");
    expect(JSON.parse(manifest)).not.toHaveProperty("dependencies");
  });
});
