import path from "node:path";

import { type FSWatcher, watch } from "chokidar";

import type { RunGenerateOptions } from "./pipeline.js";
import { runGenerate } from "./pipeline.js";
import { error, log } from "./utils/logger.js";
import { relativePath } from "./utils/relative-path.js";

type WatchOptions = {
  runOptions: RunGenerateOptions;
  /** Configuration files that can change the options. */
  configPaths: string[];
  /** Calculates the options again, with the configuration of that moment. */
  reload: () => Promise<RunGenerateOptions>;
};

/** Editors write a file in several steps. This is how long to wait for the last one. */
const SETTLE_MS = 200;

/** Files to watch: the contract, or the env files it is deduced from. */
function listSources({ contract, input = [], cwd = process.cwd() }: RunGenerateOptions): string[] {
  return [contract ?? input].flat().map((source) => path.resolve(cwd, source));
}

function report(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * Watches the directories and not the files, which would lose a file that an editor replaces
 * with another one. Resolves when it is ready to notice changes.
 */
async function watchFiles(
  files: readonly string[],
  onChange: (filePath: string) => void,
): Promise<FSWatcher> {
  const directories = [...new Set(files.map((file) => path.dirname(file)))];
  const watched = new Set([...files, ...directories]);
  const watcher = watch(directories, {
    ignoreInitial: true,
    ignored: (item) => !watched.has(path.resolve(item)),
  });
  for (const event of ["add", "change", "unlink"] as const) {
    watcher.on(event, (item) => onChange(path.resolve(item)));
  }
  watcher.on("error", (err) => error(report(err)));
  await new Promise<void>((resolve) => watcher.once("ready", resolve));
  return watcher;
}

/** Generates now and after every change. Returns how to stop, once it is watching. */
export async function startWatch(options: WatchOptions): Promise<() => Promise<void>> {
  const configPaths = options.configPaths.map((file) => path.resolve(file));
  let current = options.runOptions;
  let timer: NodeJS.Timeout | undefined;
  let work = Promise.resolve();
  const changed = new Set<string>();

  const generate = async (): Promise<void> => {
    try {
      await runGenerate(current);
    } catch (err) {
      error(report(err));
    }
  };

  const handleChanges = async (): Promise<void> => {
    const files = [...changed];
    changed.clear();
    log(`${files.map((file) => relativePath(current.cwd ?? "", file)).join(", ")} changed.`);
    if (files.some((file) => configPaths.includes(file))) {
      try {
        current = await options.reload();
      } catch (err) {
        error(report(err));
        return;
      }
      await watcher.close();
      watcher = await watchFiles([...listSources(current), ...configPaths], schedule);
    }
    await generate();
  };

  // One at a time, so that the last change is also the last one written.
  function schedule(filePath: string): void {
    changed.add(filePath);
    clearTimeout(timer);
    timer = setTimeout(() => {
      work = work.then(() => handleChanges());
    }, SETTLE_MS);
  }

  let watcher = await watchFiles([...listSources(current), ...configPaths], schedule);
  await generate();
  const names = listSources(current).map((file) => relativePath(current.cwd ?? "", file));
  log(`Watching ${names.join(", ")} for changes...`);

  return async () => {
    clearTimeout(timer);
    await work;
    await watcher.close();
  };
}
