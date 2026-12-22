import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { formatOutput } from "../../src/utils/format.js";
import { installPrettier } from "../helpers/prettier.js";

const CONTENT = 'export type Foo={a:string;b:"x"}';
let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "dotenv-codegen-format-"));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const run = (options: { file?: string; cwd?: string; required?: boolean } = {}) => {
  const { file = "src/env.ts", cwd = dir, required = false } = options;
  return formatOutput(CONTENT, { filePath: path.join(dir, file), cwd, required });
};

describe("formatOutput", () => {
  it("should return the same content when Prettier is not installed", async () => {
    expect(await run()).toBe(CONTENT);
  });

  it("should fail when Prettier is required and not installed", async () => {
    await expect(run({ required: true })).rejects.toThrow(/`format: true`.*not installed/);
  });

  it("should use the Prettier of the project and its configuration", async () => {
    await installPrettier(dir);
    expect(await run({ required: true })).toBe('export type Foo = { a: string; b: "x" };\n');
    await writeFile(path.join(dir, ".prettierrc"), '{ "singleQuote": true, "semi": false }');
    expect(await run()).toBe("export type Foo = { a: string; b: 'x' }\n");
  });

  it("should read .editorconfig, as the command of Prettier does", async () => {
    await installPrettier(dir);
    await writeFile(path.join(dir, ".editorconfig"), "root = true\n[*]\nmax_line_length = 20\n");
    expect(await run()).toBe('export type Foo = {\n  a: string;\n  b: "x";\n};\n');
  });

  it("should prefer the project of the output, and then the current directory", async () => {
    await mkdir(path.join(dir, "app"));
    await installPrettier(path.join(dir, "app"));
    const formatted = 'export type Foo = { a: string; b: "x" };\n';
    expect(await run({ file: "app/env.ts" })).toBe(formatted);
    expect(await run({ file: "env.ts", cwd: path.join(dir, "app") })).toBe(formatted);
    expect(await run({ file: "env.ts" })).toBe(CONTENT);
  });

  it("should fail when the configuration of Prettier is broken", async () => {
    await installPrettier(dir);
    await writeFile(path.join(dir, ".prettierrc"), '{ "plugins": ["not-installed"] }');
    await expect(run()).rejects.toThrow(/could not format.*not-installed[\s\S]*--no-format/);
  });
});
