import { stat } from "node:fs/promises";
import path from "node:path";

import { type FSWatcher, watch } from "chokidar";

import { MissingFileError } from "./errors.js";
import type { RunGenerateOptions } from "./pipeline.js";
import { runGenerate } from "./pipeline.js";
import { error, log } from "./utils/logger.js";
import { relativePath } from "./utils/relative-path.js";

type WatchOptions = {
  runOptions: RunGenerateOptions;
  configPaths: string[];
  /** Files that are used instead of the current ones when they appear. */
  candidates: string[];
  cwd: string;
  /** Calculates the options again, with the files of that moment. */
  reload: () => Promise<RunGenerateOptions>;
};

/** Editors write a file in several steps. This is how long to wait for the last one. */
const SETTLE_MS = 200;

/** The contract, or the env files it is deduced from. */
function listSources({ contract, input = [] }: RunGenerateOptions): string[] {
  return [contract ?? input].flat();
}

function report(err: unknown): void {
  error(err instanceof Error ? err.message : String(err));
}

const MISSING = "missing";

/** Changes when the file is written, replaced, created or removed. */
async function readVersion(file: string): Promise<string> {
  try {
    const { mtimeMs, size, ino } = await stat(file);
    return [mtimeMs, size, ino].join(":");
  } catch {
    return MISSING;
  }
}

async function readVersions(files: readonly string[]): Promise<Map<string, string>> {
  return new Map(
    await Promise.all(files.map(async (file) => [file, await readVersion(file)] as const)),
  );
}

/** The directory to start from, and every one down to the file. Any of them can be replaced. */
function listDirectories(file: string, cwd: string): string[] {
  const directory = path.dirname(file);
  const isInside = file.startsWith(cwd.endsWith(path.sep) ? cwd : cwd + path.sep);
  const root = isInside ? cwd : path.dirname(directory);
  const directories = [directory];
  for (let item = directory; item !== root; item = path.dirname(item)) {
    directories.unshift(path.dirname(item));
  }
  return directories;
}

/**
 * Watches the directories and not the files, which would lose a file that an editor replaces
 * with another one. Resolves when it is ready to notice changes.
 */
async function watchFiles(
  files: readonly string[],
  cwd: string,
  onEvent: () => void,
): Promise<FSWatcher> {
  const branches = files.map((file) => listDirectories(file, cwd));
  const watched = new Set([...files, ...branches.flat()]);
  const roots = new Set(branches.flatMap(([root = cwd]) => root));
  const watcher = watch([...roots], {
    ignoreInitial: true,
    ignored: (item) => !watched.has(path.resolve(item)),
  });
  watcher.on("all", onEvent);
  // The only one when a directory is replaced so fast that chokidar does not see it missing.
  watcher.on("raw", onEvent);
  watcher.on("error", report);
  await new Promise<void>((resolve) => watcher.once("ready", resolve));
  return watcher;
}

/** Generates now and after every change. Returns how to stop, once it is watching. */
export async function startWatch(options: WatchOptions): Promise<() => Promise<void>> {
  const { cwd, configPaths, candidates, reload } = options;
  const listFiles = (sources: readonly string[]): string[] => [
    ...new Set([...configPaths, ...candidates, ...sources].map((file) => path.resolve(cwd, file))),
  ];
  let current = options.runOptions;
  let files = listFiles(listSources(current));
  let timer: NodeJS.Timeout | undefined;
  let work = Promise.resolve();

  // One at a time, so that the last change is also the last one written.
  const schedule = (): void => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      work = work.then(() => handleEvents()).catch(report);
    }, SETTLE_MS);
  };

  let watcher = await watchFiles(files, cwd, schedule);
  let versions = await readVersions(files);

  /** Returns whether there is something to generate. Adds to `known` the file that is missing. */
  const update = async (known: Map<string, string>): Promise<boolean> => {
    try {
      current = await reload();
      files = listFiles(listSources(current));
      return true;
    } catch (err) {
      report(err);
      // It can be created later.
      const missing = err instanceof MissingFileError ? [err.filePath] : [];
      files = listFiles([...listSources(current), ...missing]);
      // It counts as missing even if it appears before the new watcher is ready.
      for (const file of missing) known.set(file, MISSING);
      return false;
    }
  };

  const generate = async (): Promise<void> => {
    try {
      await runGenerate(current);
    } catch (err) {
      report(err);
    }
  };

  const handleEvents = async (): Promise<void> => {
    // The system also notifies late, or about a directory, when no file has changed.
    const latest = await readVersions(files);
    const used = new Set([...configPaths, ...listSources(current)]);
    const changed = files.filter((file) => {
      const [before, now] = [versions.get(file), latest.get(file)];
      return used.has(file) ? before !== now : (before === MISSING) !== (now === MISSING);
    });
    if (changed.length === 0) return;
    log(`${changed.map((file) => relativePath(cwd, file)).join(", ")} changed.`);

    const isReady = await update(latest);
    // A new one, because the old one can be watching a directory that no longer exists.
    await watcher.close();
    watcher = await watchFiles(files, cwd, schedule);
    // What changed before the new one was ready is noticed by comparing again.
    versions = new Map([...(await readVersions(files)), ...latest]);
    if (isReady) await generate();
    schedule();
  };

  await generate();
  const names = listSources(current).map((file) => relativePath(cwd, file));
  log(`Watching ${names.join(", ")} for changes...`);

  return async () => {
    clearTimeout(timer);
    await work;
    clearTimeout(timer);
    await watcher.close();
  };
}
