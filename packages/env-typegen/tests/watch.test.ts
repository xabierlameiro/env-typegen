import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type * as pipelineModule from "../src/pipeline.js";
import type * as loggerModule from "../src/utils/logger.js";
import { startWatch } from "../src/watch.js";

const { watchMock, runGenerateMock, reloadMock, logMock, errorMock } = vi.hoisted(() => ({
  watchMock: vi.fn(),
  runGenerateMock: vi.fn<(...args: unknown[]) => Promise<void>>(),
  reloadMock: vi.fn<() => Promise<pipelineModule.RunGenerateOptions>>(),
  logMock: vi.fn<(message: string) => void>(),
  errorMock: vi.fn<(message: string) => void>(),
}));

vi.mock("chokidar", () => ({
  watch: watchMock,
}));

vi.mock("../src/pipeline.js", async (importOriginal) => {
  const actualModule = await importOriginal<typeof pipelineModule>();
  return {
    ...actualModule,
    runGenerate: runGenerateMock,
  };
});

vi.mock("../src/utils/logger.js", async (importOriginal) => {
  const actualModule = await importOriginal<typeof loggerModule>();
  return {
    ...actualModule,
    log: logMock,
    error: errorMock,
  };
});

type WatchCallback = (eventPath: string) => void;

type WatcherHarness = {
  onMock: ReturnType<typeof vi.fn>;
  closeMock: ReturnType<typeof vi.fn>;
  addMock: ReturnType<typeof vi.fn>;
  unwatchMock: ReturnType<typeof vi.fn>;
  on: (eventName: string, callback: WatchCallback) => WatcherHarness;
  close: () => Promise<void>;
  emit: (eventName: string, eventPath: string) => void;
};

const watcherHarnesses: WatcherHarness[] = [];
let sigintHandler: (() => void) | undefined;

async function waitForDebounceWindow(): Promise<void> {
  await new Promise<void>((resolve) => {
    setTimeout(resolve, 250);
  });
}

async function waitForPendingPromises(): Promise<void> {
  await new Promise<void>((resolve) => {
    setImmediate(resolve);
  });
}

function createRunOptions(): pipelineModule.RunGenerateOptions {
  return {
    input: ".env.example",
    output: "env.generated.ts",
    generators: ["typescript"],
    format: true,
  };
}

function createWatcherHarness(): WatcherHarness {
  const callbacksByEvent = new Map<string, WatchCallback[]>();
  const closeMock = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
  const watcherHarness = {} as WatcherHarness;
  const onMock = vi.fn((eventName: string, callback: WatchCallback) => {
    const callbacks = callbacksByEvent.get(eventName) ?? [];
    callbacks.push(callback);
    callbacksByEvent.set(eventName, callbacks);
    return watcherHarness;
  });

  Object.assign(watcherHarness, {
    onMock,
    closeMock,
    addMock: vi.fn(),
    unwatchMock: vi.fn(),
    on: onMock as unknown as WatcherHarness["on"],
    close: closeMock,
    emit: (eventName: string, eventPath: string) => {
      const callbacks = callbacksByEvent.get(eventName) ?? [];
      for (const callback of callbacks) {
        callback(eventPath);
      }
    },
  });

  return watcherHarness;
}

function getWatcherHarness(index: number): WatcherHarness {
  const watcherHarness = watcherHarnesses[index];
  if (watcherHarness === undefined) {
    throw new Error(`Watcher at index ${String(index)} was not created`);
  }
  return watcherHarness;
}

const CONFIG_PATH = "/workspace/env-typegen.config.ts";

function start(runOptions = createRunOptions()): void {
  startWatch({ runOptions, configPaths: [CONFIG_PATH], reload: reloadMock });
}

describe("startWatch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    watcherHarnesses.length = 0;
    sigintHandler = undefined;

    watchMock.mockImplementation(() => {
      const watcherHarness = createWatcherHarness();
      watcherHarnesses.push(watcherHarness);
      return {
        on: watcherHarness.on,
        close: watcherHarness.close,
        add: watcherHarness.addMock,
        unwatch: watcherHarness.unwatchMock,
      };
    });

    runGenerateMock.mockResolvedValue(undefined);
    reloadMock.mockResolvedValue(createRunOptions());

    vi.spyOn(process, "on").mockImplementation(((
      eventName: string,
      listener: (..._args: never[]) => void,
    ) => {
      if (eventName === "SIGINT") {
        sigintHandler = listener as () => void;
      }
      return process;
    }) as unknown as typeof process.on);

    vi.spyOn(process, "exit").mockImplementation(
      ((_code?: string | number | null | undefined) => undefined as never) as typeof process.exit,
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should run once immediately and register input/config watchers", () => {
    const inputPaths = [".env.example", ".env.local.example"];
    const runOptions = { ...createRunOptions(), input: inputPaths };

    start(runOptions);

    expect(logMock).toHaveBeenCalledWith(
      "Watching .env.example, .env.local.example for changes...",
    );
    expect(runGenerateMock).toHaveBeenCalledTimes(1);
    expect(runGenerateMock).toHaveBeenCalledWith(runOptions);

    expect(watchMock).toHaveBeenCalledTimes(2);
    expect(watchMock).toHaveBeenNthCalledWith(1, inputPaths, {
      persistent: true,
      ignoreInitial: true,
    });

    expect(watchMock).toHaveBeenNthCalledWith(2, [CONFIG_PATH], {
      persistent: true,
      ignoreInitial: true,
    });

    const inputWatcher = getWatcherHarness(0);
    expect(inputWatcher.onMock).toHaveBeenCalledWith("add", expect.any(Function));
    expect(inputWatcher.onMock).toHaveBeenCalledWith("change", expect.any(Function));
    expect(inputWatcher.onMock).toHaveBeenCalledWith("unlink", expect.any(Function));

    const configWatcher = getWatcherHarness(1);
    expect(configWatcher.onMock).toHaveBeenCalledWith("add", expect.any(Function));
    expect(configWatcher.onMock).toHaveBeenCalledWith("change", expect.any(Function));
  });

  it("should debounce input changes and report generation errors", async () => {
    runGenerateMock
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("input failed"));

    start();

    const inputWatcher = getWatcherHarness(0);
    inputWatcher.emit("change", "/tmp/.env.example");
    inputWatcher.emit("change", "/tmp/.env.local.example");

    expect(runGenerateMock).toHaveBeenCalledTimes(1);
    await waitForDebounceWindow();

    expect(logMock).toHaveBeenCalledWith("/tmp/.env.local.example changed, regenerating...");
    expect(runGenerateMock).toHaveBeenCalledTimes(2);
    expect(errorMock).toHaveBeenCalledWith("input failed");
  });

  it("should stringify non-Error values from the initial run", async () => {
    runGenerateMock.mockRejectedValueOnce({ reason: "initial failure" });

    start();
    await Promise.resolve();

    expect(errorMock).toHaveBeenCalledWith('{"reason":"initial failure"}');
  });

  it("should generate and watch what the new configuration says", async () => {
    const reloaded = { ...createRunOptions(), input: undefined, contract: "env.contract.mjs" };
    reloadMock.mockResolvedValue(reloaded as unknown as pipelineModule.RunGenerateOptions);
    runGenerateMock
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce({ reason: "regen failed" });
    start();

    getWatcherHarness(1).emit("change", CONFIG_PATH);
    await waitForDebounceWindow();

    expect(logMock).toHaveBeenCalledWith(`Config file ${CONFIG_PATH} changed, reloading...`);
    expect(runGenerateMock).toHaveBeenLastCalledWith(reloaded);
    expect(runGenerateMock).toHaveBeenCalledTimes(2);
    expect(errorMock).toHaveBeenCalledWith('{"reason":"regen failed"}');
    expect(getWatcherHarness(0).unwatchMock).toHaveBeenCalledWith([".env.example"]);
    expect(getWatcherHarness(0).addMock).toHaveBeenCalledWith(["env.contract.mjs"]);
  });

  it("should report config reload failures", async () => {
    reloadMock.mockRejectedValueOnce(new Error("reload failed"));

    start();

    const configWatcher = getWatcherHarness(1);
    configWatcher.emit("add", "/workspace/env-typegen.config.ts");
    await waitForDebounceWindow();

    expect(errorMock).toHaveBeenCalledWith("Failed to reload config: reload failed");
  });

  it("should close both watchers and exit on SIGINT", async () => {
    start();

    expect(sigintHandler).toBeTypeOf("function");
    sigintHandler?.();
    await waitForPendingPromises();

    expect(getWatcherHarness(0).closeMock).toHaveBeenCalledTimes(1);
    expect(getWatcherHarness(1).closeMock).toHaveBeenCalledTimes(1);
    expect(logMock).toHaveBeenCalledWith("Watcher stopped.");
    expect(vi.mocked(process.exit)).toHaveBeenCalledWith(0);
  });
});
