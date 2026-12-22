import { readFileSync } from "node:fs";
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Ajv } from "ajv";
import { check, format, resolveConfig } from "prettier";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { COMMANDS, formatHelp, formatReference, type OptionSpec } from "../src/commands.js";
import { unsupportedNodeMessage } from "../src/node-version.js";
import { toWorkflowCommand } from "../src/output.js";
import { suggest } from "../src/utils/suggest.js";
import { type CliResult, runInProcess } from "./helpers/cli.js";
import { installPrettier } from "./helpers/prettier.js";

const SCHEMA = JSON.parse(
  readFileSync(path.resolve(import.meta.dirname, "../schemas/report.v1.json"), "utf8"),
) as object;
const validate = new Ajv().compile(SCHEMA);

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "dotenv-codegen-behaviour-"));
  await write({
    ".env.example": "PORT=3000\nNAME=app\n",
    ".env": "PORT=3000\nNAME=app\n",
    ".env.bad": "NAME=app\n\nPORT=hidden-value\nEXTRA=1\n",
  });
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(dir, { recursive: true, force: true });
});

async function write(files: Record<string, string>): Promise<void> {
  for (const [name, content] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(dir, name)), { recursive: true });
    await writeFile(path.join(dir, name), content);
  }
}

const run = (...argv: string[]): Promise<CliResult> => runInProcess(argv, dir);

describe("exit codes", () => {
  it.each<[number, string[]]>([
    [0, []],
    [0, ["check"]],
    [0, ["--help"]],
    [1, ["check", "--env", ".env.bad"]],
    [1, ["diff", "--targets", ".env,.env.bad"]],
    [1, ["--check"]],
    [2, ["check", "--env", "missing.env"]],
    [2, ["check", "--contract", "missing.mjs"]],
    [2, ["check", "--bogus"]],
    [2, ["check", "extra"]],
    [2, ["check", "--reporter", "xml"]],
    [2, ["check", "--json=xml"]],
    [2, ["-f", "yaml"]],
    [2, ["--mode", "other"]],
    [2, ["doctor"]],
    [2, ["check", "--config", "missing.mjs"]],
    [2, ["--json"]],
    [2, ["--output-file", "x.json"]],
  ])("should be %i for %j", async (code, argv) => {
    const result = await run(...argv);
    expect(result.code, result.stderr).toBe(code);
  });

  it("should be 1 when two inputs are incompatible, without writing", async () => {
    await write({ "a.env": "# @enum x\nMODE=x\n", "b.env": "MODE=y\n" });
    const { code } = await run("-i", "a.env", "-i", "b.env");
    expect(code).toBe(1);
    expect(await readdir(dir)).not.toContain("src");
  });

  it("should be 2 for an error that nobody expected", async () => {
    await write({ "env.contract.mjs": "throw new RangeError('boom');" });
    const { code, stderr } = await run("check");
    expect(code).toBe(2);
    expect(stderr).toContain("boom");
    expect(stderr).not.toMatch(/^\s+at /m);
    expect((await run("check", "--debug")).stderr).toMatch(/^\s+at /m);
  });
});

describe("options that cannot be combined", () => {
  const conflicts = Object.entries(COMMANDS).flatMap(([name, { options, conflicts: pairs }]) =>
    pairs.map(([left, right]) => {
      const toArgs = (option: string) =>
        (options[option] as OptionSpec).type === "string" && option !== "json"
          ? [`--${option}`, "github"]
          : [`--${option}`];
      return [name, `--${left}`, `--${right}`, [...toArgs(left), ...toArgs(right)]] as const;
    }),
  );

  it.each(conflicts)("should reject %s %s %s", async (...conflict) => {
    const [name, left, right, args] = conflict;
    const { code, stderr } = await run(name, ...args);
    expect(code).toBe(2);
    expect(stderr).toContain(`${left} and ${right} cannot be used together`);
    expect(await readdir(dir)).not.toContain("src");
  });
});

describe("streams", () => {
  it("should only print the report to stdout", async () => {
    await write({ ".env": "PORT=1\nPORT=2\nNAME=a\nBROKEN LINE\n" });
    const { stdout, stderr } = await run("check", "--json");
    expect(JSON.parse(stdout)).toMatchObject({ status: "ok" });
    expect(stderr).toContain("ENV_UNPARSED_LINE");
    expect(stderr).toContain("Contract: .env.example");
  });

  it("should only print the code to stdout", async () => {
    await write({ "dotenv-codegen.config.mjs": "export default {};" });
    const { stdout, stderr } = await run("--stdout");
    expect(stdout).toMatch(/^\/\/ /);
    expect(stdout).not.toMatch(/Found|Using config/);
    expect(stderr).toMatch(/Using config[\s\S]*Found/);
  });

  it("should print nothing to stdout when it writes files", async () => {
    expect((await run()).stdout).toBe("");
    expect(await run("--silent")).toEqual({ code: 0, stdout: "", stderr: "" });
  });
});

describe("JSON reports", () => {
  it.each([
    ["check"],
    ["check", "--env", ".env.bad"],
    ["check", "--env", ".env.bad", "--debug-values"],
    ["diff", "--targets", ".env,.env.bad"],
    ["generate", "--check"],
    ["check", "--env", "missing.env"],
    ["check", "--bogus"],
    ["--check", "--input", "missing.env"],
  ])("should follow the schema: %j %j %j %j", async (...argv) => {
    const args = argv.filter((item) => item !== undefined);
    for (const flag of ["--json", "--json=pretty"]) {
      const { code, stdout } = await run(...args, flag);
      const report = JSON.parse(stdout) as { status: string };
      expect(validate(report), JSON.stringify(validate.errors)).toBe(true);
      expect(report.status).toBe(["ok", "fail", "error"][code]);
      if (!args.includes("--debug-values")) expect(stdout).not.toContain("hidden-value");
    }
  });

  it("should name the outdated files and the command that fixes them", async () => {
    await run("-f", "ts", "-f", "zod");
    await rm(path.join(dir, "src/env.zod.ts"));
    await write({ ".env.example": "PORT=3000\nADDED=1\n" });
    const argv = ["-f", "ts", "-fzod", "--check", "--json", "--output-file", "out/sync.json"];
    const { code, stdout } = await run(...argv);
    const report = JSON.parse(stdout) as unknown;
    expect(code).toBe(1);
    expect(report).toEqual({
      schemaVersion: 1,
      status: "fail",
      files: [
        {
          path: "src/env.typescript.ts",
          status: "outdated",
          added: ["ADDED"],
          removed: ["NAME"],
          changed: [],
        },
        { path: "src/env.zod.ts", status: "missing", added: [], removed: [], changed: [] },
      ],
      fix: "npx dotenv-codegen -f ts -f zod",
    });
    expect(JSON.parse(await readFile(path.join(dir, "out/sync.json"), "utf8"))).toEqual(report);
  });

  it("should give a command that can be run when a value starts with a dash", async () => {
    const { stdout } = await run("--check", "--output=-env.ts");
    expect(stdout).toContain("Fix: npx dotenv-codegen --output=-env.ts");
  });

  it("should say where a variable is set", async () => {
    const { stdout } = await run("check", "--env", ".env", "--env", ".env.bad", "--json");
    expect(JSON.parse(stdout)).toMatchObject({
      issues: [
        { key: "PORT", file: ".env.bad", line: 3 },
        { key: "EXTRA", file: ".env.bad", line: 4 },
      ],
    });
  });
});

describe("--reporter github", () => {
  it("should annotate the line without the value", async () => {
    vi.stubEnv("GITHUB_WORKSPACE", path.dirname(dir));
    const { stdout } = await run("check", "--env", ".env.bad", "--reporter", "github");
    const file = `${path.basename(dir)}/.env.bad`;
    expect(stdout).toContain(`::error file=${file},line=3,title=ENV_INVALID_TYPE::`);
    expect(stdout).toContain(`::warning file=${file},line=4,title=ENV_EXTRA::`);
    expect(stdout).toContain("Status: FAIL");
    expect(stdout).not.toContain("hidden-value");
  });

  it("should annotate the file of a missing variable, and an outdated file", async () => {
    vi.stubEnv("GITHUB_WORKSPACE", undefined);
    await write({ ".env": "PORT=1\n" });
    const check = await run("check", "--reporter=github");
    expect(check.stdout).toContain("::error file=.env,title=ENV_MISSING::");
    const sync = await run("--check", "--reporter=github");
    expect(sync.stdout).toContain("::error file=src/env.ts,title=Generated file out of date::");
    await run();
    expect((await run("--check", "--reporter=github")).stdout).toBe("Status: OK\n");
  });

  it("should annotate an error", async () => {
    const { code, stdout } = await run("check", "--env", "no.env", "--reporter", "github");
    expect(code).toBe(2);
    expect(stdout).toMatch(/^::error title=dotenv-codegen::File not found/);
  });

  it("should escape what GitHub would read as syntax", () => {
    const annotation = {
      severity: "error",
      title: "a:b,c",
      message: "50%\r\n::set-output",
      file: "x,y.env",
    } as const;
    vi.stubEnv("GITHUB_WORKSPACE", undefined);
    expect(toWorkflowCommand(annotation, dir)).toBe(
      "::error file=x%2Cy.env,title=a%3Ab%2Cc::50%25%0D%0A::set-output",
    );
  });
});

describe("help", () => {
  it.each(["generate", "check", "diff"] as const)("should describe %s", async (name) => {
    const { stdout } = await run(name, "--help");
    expect(stdout).toBe(`${formatHelp(name)}\n`);
    expect(stdout).toContain("Exit codes:");
    expect(stdout).toContain(COMMANDS[name].example);
    for (const [option, { description, type, value }] of Object.entries(COMMANDS[name].options)) {
      expect(stdout).toContain(`--${option}`);
      expect(description, option).not.toBe("");
      if (type === "string") expect(value, option).toMatch(/^<.+>$/);
    }
  });

  it("should list the commands", async () => {
    const { stdout } = await run("--help");
    for (const name of Object.keys(COMMANDS))
      expect(stdout).toMatch(new RegExp(`^  ${name} `, "m"));
  });
});

describe("CLI reference", () => {
  /** After changing an option, run `vitest run tests/cli-behaviour.test.ts -u`. */
  it("should be up to date", async () => {
    const page = path.resolve(import.meta.dirname, "../../../content/docs/cli.mdx");
    const current = readFileSync(page, "utf8").replaceAll("\r\n", "\n");
    const updated = current.replace(
      /(\{\/\* cli-reference:start \*\/\})[\s\S]*(\{\/\* cli-reference:end \*\/\})/,
      (_match, start: string, end: string) => `${start}\n\n${formatReference()}\n\n${end}`,
    );
    const formatted = await format(updated, { ...(await resolveConfig(page)), filepath: page });
    await expect(formatted).toMatchFileSnapshot(page);
  });
});

describe("suggestions", () => {
  it.each([
    [["chek"], "Unknown command `chek`. Did you mean `check`?"],
    [["check", "--jsn"], "Unknown option `--jsn`. Did you mean `--json`?"],
    [["--ouput=x"], "Unknown option `--ouput`. Did you mean `--output`?"],
    [["dfif"], "Did you mean `diff`?"],
    [["check", "--hlep"], "Did you mean `--help`?"],
    [["deploy"], "Unknown command `deploy`. Use --help"],
    [["check", "-z"], "Unknown option `-z`. Use --help"],
  ])("should answer %j", async (argv, message) => {
    const { code, stderr } = await run(...argv);
    expect(code).toBe(2);
    expect(stderr).toContain(message);
  });

  it("should choose the closest", () => {
    expect(suggest("inputs", ["output", "input"])).toBe(" Did you mean `input`?");
    expect(suggest("x", ["y"])).toBe("");
  });
});

describe("configuration", () => {
  it("should report every problem with its path", async () => {
    await write({
      "dotenv-codegen.config.mjs": `export default {
        generator: ["zod"], generators: ["zod", "yaml"], format: "yes", output: 1, input: [2],
        diffTargets: ".env", plugins: [{}], inferenceRules: [{ id: "x", type: "text" }, 3],
      };`,
    });
    const { code, stderr } = await run("check");
    expect(code).toBe(2);
    for (const problem of [
      "generator: unknown option. Did you mean `generators`?",
      "generators[1]: expected one of typescript",
      "format: expected true or false",
      "output: expected a path",
      "input[0]: expected a path",
      "diffTargets: expected a list",
      "plugins[0]: expected a path or an object",
      "inferenceRules[0].priority: expected a number",
      "inferenceRules[0].match: expected a function",
      "inferenceRules[0].type: expected one of string",
      "inferenceRules[1]: expected an object",
    ]) {
      expect(stderr).toContain(problem);
    }
  });

  it.each(["input", "generators"])("should reject an empty list in %s", async (key) => {
    await write({ "dotenv-codegen.config.mjs": `export default { ${key}: [] };` });
    const { code, stderr } = await run();
    expect(code).toBe(2);
    expect(stderr).toContain(`${key}: expected at least one`);
  });

  it("should reject a file without configuration", async () => {
    await write({ "dotenv-codegen.config.mjs": "export const config = {};" });
    expect((await run()).stderr).toContain("has to export the configuration object by default");
  });

  it("should find the input when the configuration has none", async () => {
    await write({ "dotenv-codegen.config.mjs": 'export default { generators: ["zod"] };' });
    expect((await run()).code).toBe(0);
    expect(await readFile(path.join(dir, "src/env.ts"), "utf8")).toContain("envSchema");
  });

  it("should resolve its paths from its own directory in every command", async () => {
    await write({
      "apps/web/dotenv-codegen.config.mjs": `export default {
        input: ".env.example", output: "env.ts", diffTargets: [".env", ".env.b"] };`,
      "apps/web/.env.example": "WEB=1\n",
      "apps/web/.env": "WEB=1\n",
      "apps/web/.env.b": "WEB=x\n",
    });
    const config = ["--config", "apps/web/dotenv-codegen.config.mjs"];
    expect((await run(...config)).code).toBe(0);
    expect(await readFile(path.join(dir, "apps/web/env.ts"), "utf8")).toContain("WEB");
    const check = await run("check", ...config, "--env", "apps/web/.env");
    expect(check).toMatchObject({ code: 0 });
    expect(check.stderr).toContain("Contract: apps/web/.env.example");
    expect((await run("diff", ...config)).stdout).toContain("apps/web/.env.b:WEB");
  });
});

describe("formatting", () => {
  const CONFIG = { ".prettierrc": '{ "singleQuote": true, "trailingComma": "none" }' };
  const formats = ["-f", "ts", "-f", "zod", "-f", "t3", "-f", "declaration"];

  it("should pass the check of the Prettier of the project", async () => {
    await write({ ...CONFIG, ".env.example": 'PORT=3000\n# @enum a,b\nMODE=a\nmy-key="x"\n' });
    await installPrettier(dir);
    expect((await run(...formats)).code).toBe(0);
    for (const name of await readdir(path.join(dir, "src"))) {
      const filepath = path.join(dir, "src", name);
      const content = await readFile(filepath, "utf8");
      expect(await check(content, { ...(await resolveConfig(filepath)), filepath }), name).toBe(
        true,
      );
    }
    expect((await run(...formats, "--check")).code).toBe(0);

    await write({ ".env.example": 'PORT=3000\n# @enum a,b\nMODE=a\nmy-key="x"\nLAST=1\n' });
    const { stdout } = await run("-f", "t3", "-f", "zod", "--check", "--json");
    const difference = { added: ["LAST"], removed: [], changed: [] };
    expect(JSON.parse(stdout)).toMatchObject({ files: [difference, difference] });
  });

  it("should be readable without Prettier, and say nothing about it", async () => {
    const { stdout, stderr } = await run("--stdout", "-f", "zod");
    expect(stderr).not.toMatch(/prettier/i);
    expect(Math.max(...stdout.split("\n").map((line) => line.length))).toBeLessThan(100);
  });

  it("should need Prettier only when the configuration says so", async () => {
    await write({ "dotenv-codegen.config.mjs": "export default { format: true };" });
    const { code, stderr } = await run();
    expect(code).toBe(2);
    expect(stderr).toContain("Prettier is not installed");
    expect((await run("--no-format")).code).toBe(0);
  });

  it("should not write a file that does not change", async () => {
    await run();
    const { mtimeMs } = await stat(path.join(dir, "src/env.ts"));
    const { stderr } = await run();
    expect(stderr).toContain("env.ts has no changes");
    expect((await stat(path.join(dir, "src/env.ts"))).mtimeMs).toBe(mtimeMs);
  });
});

describe("systems", () => {
  it("should generate the same with the paths and line endings of each one", async () => {
    await write({ "config/.env.example": "# Port to listen on\r\nPORT=3000\r\nNAME=app\r\n" });
    const output = path.join("src", "nested", "env.ts");
    const argv = ["-i", path.join("config", ".env.example"), "-o", output];
    expect((await run(...argv)).code).toBe(0);
    const content = await readFile(path.join(dir, output), "utf8");
    expect(content).toMatchInlineSnapshot(`
      "// Generated by dotenv-codegen — do not edit manually
      // Source: .env.example

      declare global {
        namespace NodeJS {
          interface ProcessEnv {
            /** Port to listen on */
            readonly PORT: string; // coerce to number: Number(process.env.PORT)
            readonly NAME: string;
          }
        }
      }

      export type EnvVars = {
        PORT: number;
        NAME: string;
      };
      "
    `);

    // What Git does on Windows.
    await write({ [output]: content.replaceAll("\n", "\r\n") });
    expect(await run(...argv, "--check")).toMatchObject({
      code: 0,
      stdout: "✔ src/nested/env.ts is up to date.\n",
    });
  });
});

describe("Node.js version", () => {
  it.each(["22.18.0", "22.99.1", "24.0.0", "26.1.0"])("should accept %s", (version) => {
    expect(unsupportedNodeMessage(version)).toBeUndefined();
  });

  it.each(["18.20.0", "20.19.0", "22.13.0", "22.17.1", "23.11.0"])(
    "should reject %s",
    (version) => {
      expect(unsupportedNodeMessage(version)).toMatch(/22\.18.*This is/);
    },
  );
});
