import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  defineContract,
  loadContract,
  locateContract,
  readContractSource,
} from "../src/contract.js";
import type { EnvContractEntry } from "../src/schema/schema-model.js";
import { validateContract } from "../src/schema/validate-contract.js";

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "dotenv-codegen-contract-"));
});

afterEach(async () => {
  vi.restoreAllMocks();
  await rm(dir, { recursive: true, force: true });
});

async function write(name: string, content = ""): Promise<string> {
  const filePath = path.join(dir, name);
  await writeFile(filePath, content);
  return filePath;
}

describe("locateContract", () => {
  it("should follow the documented order", async () => {
    const files = [
      ".env",
      ".env.example.local",
      ".env.example",
      "env.contract.js",
      "env.contract.mjs",
      "env.contract.mts",
      "env.contract.ts",
    ];
    for (const name of files) {
      const filePath = await write(name);
      const kind = name.startsWith(".env") ? "example" : "contract";
      expect(locateContract({ cwd: dir })).toEqual([{ kind, path: filePath }]);
    }

    const explicit = {
      configInput: await write("config.env"),
      schemaFile: await write("schema.mjs"),
      input: await write("input.env"),
      contract: await write("contract.mjs"),
    };
    const options: Parameters<typeof locateContract>[0] = { cwd: dir };
    for (const [name, filePath] of Object.entries(explicit)) {
      Object.assign(options, { [name]: filePath });
      expect(locateContract(options)[0]?.path).toBe(filePath);
    }
  });

  it("should give one contract per input", async () => {
    await write("a.env");
    await write("b.env");
    expect(locateContract({ cwd: dir, input: ["a.env", "b.env"] })).toHaveLength(2);
  });

  it.each([
    [{ contract: "missing.mjs" }, "Contract file not found"],
    [{ schemaFile: "missing.mjs" }, "Contract file not found"],
    [{ input: "missing.env" }, "File not found"],
    [{ contract: ".env.example" }, "Use --input"],
  ])("should not fall back to another source with %o", async (options, message) => {
    await write(".env.example", "PORT=1\n");
    expect(() => locateContract({ cwd: dir, ...options })).toThrow(message);
  });

  it("should explain what to do when there is nothing", () => {
    expect(() => locateContract({ cwd: dir })).toThrow(/No input file found[\s\S]*DATABASE_URL/);
  });
});

describe("readContractSource", () => {
  it("should keep everything that the annotations say", async () => {
    const example = [
      "# @description Threads",
      "# @type number",
      "# @min 1",
      "# @max 5",
      "# @runtime server",
      "# @secret",
      "WORKERS=2",
      "# @enum a,b",
      "# @optional",
      "MODE=a",
      "EMPTY=",
    ].join("\n");
    const source = { kind: "example", path: await write(".env.example", example) } as const;
    expect(await readContractSource(source)).toEqual({
      vars: [
        {
          name: "WORKERS",
          expectedType: "number",
          required: true,
          constraints: { min: 1, max: 5 },
          runtime: "server",
          isSecret: true,
          description: "Threads",
        },
        { name: "MODE", expectedType: "string", required: false, enumValues: ["a", "b"] },
        { name: "EMPTY", expectedType: "unknown", required: false },
      ],
    });
  });

  it("should apply the plugins before validating", async () => {
    const source = { kind: "example", path: await write(".env.example", "PORT=1\n") } as const;
    const add = (entry: unknown) => ({
      name: "add",
      transformContract: ({ vars }: { vars: EnvContractEntry[] }) => ({
        vars: [...vars, entry as EnvContractEntry],
      }),
    });
    const region = { name: "REGION", expectedType: "string", required: true };
    const contract = await readContractSource(source, { plugins: [add(region)] });
    expect(contract.vars.map(({ name }) => name)).toEqual(["PORT", "REGION"]);
    await expect(
      readContractSource(source, { plugins: [add({ ...region, name: "PORT" })] }),
    ).rejects.toThrow("PORT: name: is declared more than once");
  });

  it("should say how to convert the removed format", async () => {
    await write(
      "env.contract.mjs",
      'export default { schemaVersion: 1, variables: { PORT: { expected: { type: "number" } } } };',
    );
    await expect(loadContract(dir)).rejects.toThrow(/removed in 0\.4\.0[\s\S]*defineContract/);
  });

  it("should name a file that cannot be loaded", async () => {
    await write("env.contract.mjs", "export default {");
    await expect(loadContract(dir)).rejects.toThrow(/Could not load .*env\.contract\.mjs/);
  });

  it("should reject a module that does not export a contract", async () => {
    await write("env.contract.mjs", "export const other = 1;");
    await expect(loadContract(dir)).rejects.toThrow("is not a contract");
  });
});

describe("loadContract", () => {
  it("should return undefined when there is none", async () => {
    await write(".env.example", "PORT=1\n");
    expect(await loadContract(dir)).toBeUndefined();
    expect(await loadContract(path.join(dir, "missing"))).toBeUndefined();
  });

  it("should read the file again when it changes", async () => {
    const entry = (name: string) =>
      `export default { vars: [{ name: "${name}", expectedType: "string", required: true }] };`;
    await write("env.contract.mjs", entry("FIRST"));
    expect((await loadContract(dir))?.vars[0]?.name).toBe("FIRST");
    await new Promise((resolve) => setTimeout(resolve, 20));
    await write("env.contract.mjs", entry("SECOND"));
    expect((await loadContract(dir))?.vars[0]?.name).toBe("SECOND");
  });
});

describe("validateContract", () => {
  const PORT: EnvContractEntry = { name: "PORT", expectedType: "number", required: true };

  it("should accept what defineContract returns", () => {
    const contract = { vars: [PORT] };
    expect(defineContract(contract)).toBe(contract);
    expect(validateContract(contract, "x")).toEqual([]);
  });

  it("should report every problem in one error", () => {
    const vars = [
      { ...PORT, expectedType: "integer" },
      { ...PORT, name: "A" },
      { ...PORT, name: "A" },
    ];
    const validate = () => validateContract({ vars }, "x");
    expect(validate).toThrow("PORT: expectedType: expected one of string, number");
    expect(validate).toThrow("A: name: is declared more than once");
  });

  it.each([
    [{ name: "" }, "vars[0]: name"],
    [{ required: "yes" }, "PORT: required"],
    [{ required: undefined }, "PORT: required"],
    [{ enumValues: [] }, "PORT: enumValues"],
    [{ enumValues: "a,b" }, "PORT: enumValues"],
    [{ runtime: "browser" }, "PORT: runtime"],
    [{ isSecret: "no" }, "PORT: isSecret"],
    [{ description: 1 }, "PORT: description"],
    [{ default: 3000 }, "PORT: default"],
    [{ constraints: 1 }, "PORT: constraints"],
    [{ constraints: { min: "1" } }, "PORT: constraints.min"],
    [{ constraints: { min: 5, max: 1 } }, "min is greater than max"],
    [{ expectedType: "string", constraints: { min: 1 } }, "only apply to"],
    [{ enum: ["1"] }, "PORT: enum: is not a known field"],
    [{ constraints: { minimum: 1 } }, "PORT: constraints.minimum: is not a known field"],
    [{ default: "abc" }, "PORT: default"],
    [{ default: "" }, "PORT: default"],
    [{ default: "9", constraints: { max: 5 } }, "PORT: default"],
    [{ default: "c", enumValues: ["a", "b"] }, "PORT: default"],
  ])("should reject %o", (change, message) => {
    expect(() => validateContract({ vars: [{ ...PORT, ...change }] }, "x")).toThrow(message);
  });

  it("should reject an entry that is not an object", () => {
    expect(() => validateContract({ vars: ["PORT"] }, "x")).toThrow("vars[0]: expected an object");
  });

  it("should reject the default of a secret without showing it", () => {
    const entry = { name: "KEY", expectedType: "string", required: false, isSecret: true };
    const validate = () => validateContract({ vars: [{ ...entry, default: "hidden-value" }] }, "x");
    expect(validate).toThrow("KEY: default: a secret cannot have one");
    expect(validate).not.toThrow("hidden-value");
  });

  it("should warn about a default when only the name looks like a secret", () => {
    const entry = { name: "TOKEN_TTL", expectedType: "number", required: false, default: "3600" };
    expect(validateContract({ vars: [entry] }, "x")).toEqual([
      expect.stringContaining("isSecret: false"),
    ]);
    expect(validateContract({ vars: [{ ...entry, isSecret: false }] }, "x")).toEqual([]);
  });
});
