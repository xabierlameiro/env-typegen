import { mkdir, mkdtemp, readFile, realpath, rename, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CONFIG_FILE_NAMES, loadCommandConfig } from "../src/config.js";
import { CONTRACT_FILE_NAMES, EXAMPLE_FILE_NAMES, locateContract } from "../src/contract.js";
import { MissingFileError } from "../src/errors.js";
import type { RunGenerateOptions } from "../src/pipeline.js";
import { startWatch } from "../src/watch.js";

/** Runs with real files, because what matters is what each system notifies. */
let dir: string;
let messages: string[];
let stop: (() => Promise<void>) | undefined;

const file = (name: string) => path.join(dir, name);
const write = (name: string, content: string) => writeFile(file(name), content);
const contract = (name: string) =>
  `export default { vars: [{ name: "${name}", expectedType: "string", required: true }] };`;

beforeEach(async () => {
  dir = await realpath(await mkdtemp(path.join(tmpdir(), "dotenv-codegen-watch-")));
  messages = [];
  vi.spyOn(console, "error").mockImplementation((text) => void messages.push(String(text)));
});

afterEach(async () => {
  await stop?.();
  stop = undefined;
  vi.restoreAllMocks();
  await rm(dir, { recursive: true, force: true });
});

/** Starts like the CLI does, without its command line. */
async function start(): Promise<void> {
  const resolve = async (): Promise<RunGenerateOptions> => {
    const config = (await loadCommandConfig(undefined, dir))?.config;
    const [source] = locateContract({
      cwd: dir,
      schemaFile: config?.schemaFile,
      configInput: config?.input,
    });
    return {
      ...(source?.kind === "contract" ? { contract: source.path } : { input: source?.path ?? "" }),
      output: file("env.ts"),
      generators: ["typescript"],
      cwd: dir,
    };
  };
  stop = await startWatch({
    runOptions: await resolve(),
    configPaths: CONFIG_FILE_NAMES.map((name) => file(name)),
    candidates: [...CONTRACT_FILE_NAMES, ...EXAMPLE_FILE_NAMES].map((name) => file(name)),
    cwd: dir,
    reload: resolve,
  });
}

const waitForOutput = (text: string) =>
  vi.waitFor(
    async () => expect(await readFile(file("env.ts"), "utf8"), messages.join("\n")).toContain(text),
    5000,
  );

const waitForMessage = (text: string) =>
  vi.waitFor(() => expect(messages.join("\n")).toContain(text), 5000);

describe("startWatch", () => {
  it("should generate when it starts and after a change", async () => {
    await write(".env.example", "FIRST=1\n");
    await start();
    await waitForOutput("FIRST");
    expect(messages.at(-1)).toBe("Watching .env.example for changes...");

    await write(".env.example", "SECOND=1\n");
    await waitForOutput("SECOND");
    expect(messages.join("\n")).toContain(".env.example changed.");
  });

  it("should notice every time that an editor replaces the file", async () => {
    await write(".env.example", "FIRST=1\n");
    await start();

    await rm(file(".env.example"));
    await write(".env.example", "SECOND=1\n");
    await waitForOutput("SECOND");

    await write("draft", "THIRD=1\n");
    await rename(file("draft"), file(".env.example"));
    await waitForOutput("THIRD");

    await rm(file(".env.example"));
    await waitForMessage("No input file found");
    await write(".env.example", "FOURTH=1\n");
    await waitForOutput("FOURTH");
  });

  it("should keep the last valid output while the contract has an error", async () => {
    await write("env.contract.mjs", contract("FIRST"));
    await start();
    await waitForOutput("FIRST");

    await write("env.contract.mjs", "export default {");
    await waitForMessage("Could not load");
    await waitForOutput("FIRST");

    await write("env.contract.mjs", contract("SECOND"));
    await waitForOutput("SECOND");
  });

  it("should start with an error in the content", async () => {
    await write("env.contract.mjs", "export default {");
    await start();
    await waitForMessage("Could not load");
    await write("env.contract.mjs", contract("FIXED"));
    await waitForOutput("FIXED");
  });

  it("should watch what a new configuration says", async () => {
    await write(".env.example", "FIRST=1\n");
    await start();

    await write("dotenv-codegen.config.mjs", "export default { inputs: 1 };");
    await waitForMessage("Did you mean `input`?");
    // The directory does not exist yet.
    await write("dotenv-codegen.config.mjs", 'export default { input: "later/other.env" };');
    await waitForMessage("File not found");
    await mkdir(file("later"));
    await write("later/other.env", "OTHER=1\n");
    await waitForOutput("OTHER");
    await write("later/other.env", "CHANGED=1\n");
    await waitForOutput("CHANGED");

    await rm(file("dotenv-codegen.config.mjs"));
    await waitForOutput("FIRST");
  });

  it("should notice a file that appears just after it was missing", async () => {
    await write("first.env", "FIRST=1\n");
    const toOptions = (name: string): RunGenerateOptions => ({
      input: file(name),
      output: file("env.ts"),
      generators: ["typescript"],
      cwd: dir,
    });
    let isMissing = true;
    stop = await startWatch({
      runOptions: toOptions("first.env"),
      configPaths: [file("config")],
      candidates: [],
      cwd: dir,
      reload: async () => {
        if (!isMissing) return toOptions("second.env");
        isMissing = false;
        await write("second.env", "SECOND=1\n");
        throw new MissingFileError("File", file("second.env"));
      },
    });
    await write("config", "");
    await waitForOutput("SECOND");
  });

  it("should use a contract from when it is created until it is removed", async () => {
    await write(".env.example", "EXAMPLE=1\n");
    await start();
    await write("env.contract.mjs", contract("CONTRACT"));
    await waitForOutput("CONTRACT");
    await rm(file("env.contract.mjs"));
    await waitForOutput("EXAMPLE");
  });

  it("should notice a directory that is replaced", async () => {
    await write("dotenv-codegen.config.mjs", 'export default { input: "conf/a.env" };');
    await mkdir(file("conf"));
    await write("conf/a.env", "FIRST=1\n");
    await start();

    for (const name of ["SECOND", "THIRD"]) {
      await rm(file("conf"), { recursive: true });
      await mkdir(file("conf"));
      await write("conf/a.env", `${name}=1\n`);
      await waitForOutput(name);
      await write("conf/a.env", `${name}_AGAIN=1\n`);
      await waitForOutput(`${name}_AGAIN`);
    }
  });

  it("should load a CommonJS contract again", async () => {
    const commonJs = (name: string) => contract(name).replace("export default", "module.exports =");
    await write("package.json", '{ "type": "commonjs" }');
    await write("env.contract.js", commonJs("FIRST"));
    await start();
    await waitForOutput("FIRST");
    await write("env.contract.js", commonJs("SECOND"));
    await waitForOutput("SECOND");
  });

  it("should ignore other files, and its own output", async () => {
    await write(".env.example", "FIRST=1\n");
    await start();
    await write("other.txt", "x");
    await new Promise((resolve) => setTimeout(resolve, 600));
    // macOS can notify late that .env.example was created, so only the names matter.
    const changes = messages.filter((message) => message.endsWith(" changed."));
    expect(changes.join("\n")).not.toMatch(/other\.txt|env\.ts/);
  });

  it("should stop", async () => {
    await write(".env.example", "FIRST=1\n");
    await start();
    const { mtimeMs } = await stat(file("env.ts"));
    await stop?.();
    await write(".env.example", "SECOND=1\n");
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect((await stat(file("env.ts"))).mtimeMs).toBe(mtimeMs);
  });
});
