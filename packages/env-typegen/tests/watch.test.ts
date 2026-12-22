import { mkdtemp, readFile, realpath, rename, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
  dir = await realpath(await mkdtemp(path.join(tmpdir(), "env-typegen-watch-")));
  messages = [];
  vi.spyOn(console, "error").mockImplementation((text) => void messages.push(String(text)));
});

afterEach(async () => {
  await stop?.();
  stop = undefined;
  vi.restoreAllMocks();
  await rm(dir, { recursive: true, force: true });
});

function toOptions(source: string): RunGenerateOptions {
  return {
    ...(source.endsWith(".mjs") ? { contract: file(source) } : { input: file(source) }),
    output: file("env.ts"),
    generators: ["typescript"],
    cwd: dir,
  };
}

async function start(
  source: string,
  reload: () => Promise<RunGenerateOptions> = async () => toOptions(source),
): Promise<void> {
  const configPaths = [file("env-typegen.config.mjs")];
  stop = await startWatch({ runOptions: toOptions(source), configPaths, reload });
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
    await start(".env.example");
    await waitForOutput("FIRST");
    expect(messages.at(-1)).toBe("Watching .env.example for changes...");

    await write(".env.example", "SECOND=1\n");
    await waitForOutput("SECOND");
    expect(messages.join("\n")).toContain(".env.example changed.");
  });

  it("should notice every time that an editor replaces the file", async () => {
    await write(".env.example", "FIRST=1\n");
    await start(".env.example");

    await rm(file(".env.example"));
    await write(".env.example", "SECOND=1\n");
    await waitForOutput("SECOND");

    await write("draft", "THIRD=1\n");
    await rename(file("draft"), file(".env.example"));
    await waitForOutput("THIRD");

    await rm(file(".env.example"));
    await waitForMessage("File not found");
    await write(".env.example", "FOURTH=1\n");
    await waitForOutput("FOURTH");
  });

  it("should keep the last valid output while the contract has an error", async () => {
    await write("env.contract.mjs", contract("FIRST"));
    await start("env.contract.mjs");
    await waitForOutput("FIRST");

    await write("env.contract.mjs", "export default {");
    await waitForMessage("Could not load");
    await waitForOutput("FIRST");

    await write("env.contract.mjs", contract("SECOND"));
    await waitForOutput("SECOND");
  });

  it("should start with an error in the content", async () => {
    await write("env.contract.mjs", "export default {");
    await start("env.contract.mjs");
    await waitForMessage("Could not load");
    await write("env.contract.mjs", contract("FIXED"));
    await waitForOutput("FIXED");
  });

  it("should watch what a new configuration says", async () => {
    await write(".env.example", "FIRST=1\n");
    await write("other.env", "OTHER=1\n");
    const reload = vi
      .fn<() => Promise<RunGenerateOptions>>()
      .mockRejectedValueOnce(new Error("bad configuration"))
      .mockResolvedValue(toOptions("other.env"));
    await start(".env.example", reload);

    await write("env-typegen.config.mjs", "1");
    await waitForMessage("bad configuration");
    await write("env-typegen.config.mjs", "2 ");
    await waitForOutput("OTHER");
    await write("other.env", "CHANGED=1\n");
    await waitForOutput("CHANGED");
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it("should ignore other files, and its own output", async () => {
    await write(".env.example", "FIRST=1\n");
    await start(".env.example");
    await write("other.txt", "x");
    await new Promise((resolve) => setTimeout(resolve, 600));
    // macOS can notify late that .env.example was created, so only the names matter.
    const changes = messages.filter((message) => message.endsWith(" changed."));
    expect(changes.join("\n")).not.toMatch(/other\.txt|env\.ts/);
  });

  it("should stop", async () => {
    await write(".env.example", "FIRST=1\n");
    await start(".env.example");
    const { mtimeMs } = await stat(file("env.ts"));
    await stop?.();
    await write(".env.example", "SECOND=1\n");
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect((await stat(file("env.ts"))).mtimeMs).toBe(mtimeMs);
  });
});
