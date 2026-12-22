import { watch } from "chokidar";

import type { RunGenerateOptions } from "./pipeline.js";
import { runGenerate } from "./pipeline.js";
import { error, log } from "./utils/logger.js";

type WatchOptions = {
  runOptions: RunGenerateOptions;
  /** Configuration files that can change the options. */
  configPaths: string[];
  /** Calculates the options again, with the configuration of that moment. */
  reload: () => Promise<RunGenerateOptions>;
};

/** Files to watch: the contract, or the env files it is deduced from. */
function listSources({ contract, input = [] }: RunGenerateOptions): string[] {
  return [contract ?? input].flat();
}

function report(err: unknown): string {
  return err instanceof Error ? err.message : JSON.stringify(err);
}

/** Debounced wrapper: the inner function is called at most once per `delay` ms. */
function debounce<TArgs extends unknown[]>(
  fn: (...args: TArgs) => void,
  delay: number,
): (...args: TArgs) => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return (...args: TArgs) => {
    if (timer !== undefined) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      fn(...args);
    }, delay);
  };
}

export function startWatch({ runOptions, configPaths, reload }: WatchOptions): void {
  let current = runOptions;
  let sources = listSources(current);

  const generate = (): void => {
    void runGenerate(current).catch((err: unknown) => error(report(err)));
  };

  log(`Watching ${sources.join(", ")} for changes...`);
  generate();

  const handleChange = debounce((eventPath: string) => {
    log(`${eventPath} changed, regenerating...`);
    generate();
  }, 200);

  // Fires on create, modify, or delete and recreate.
  const inputWatcher = watch(sources, { persistent: true, ignoreInitial: true });
  for (const event of ["add", "change", "unlink"] as const) {
    inputWatcher.on(event, handleChange);
  }

  const handleConfigChange = debounce(async (eventPath: string) => {
    log(`Config file ${eventPath} changed, reloading...`);
    try {
      current = await reload();
    } catch (err: unknown) {
      error(`Failed to reload config: ${report(err)}`);
      return;
    }
    const next = listSources(current);
    inputWatcher.unwatch(sources.filter((source) => !next.includes(source)));
    inputWatcher.add(next.filter((source) => !sources.includes(source)));
    sources = next;
    generate();
  }, 200);

  const configWatcher = watch(configPaths, { persistent: true, ignoreInitial: true });
  for (const event of ["add", "change"] as const) {
    configWatcher.on(event, (eventPath: string) => void handleConfigChange(eventPath));
  }

  process.on("SIGINT", () => {
    void Promise.all([inputWatcher.close(), configWatcher.close()]).then(() => {
      log("Watcher stopped.");
      process.exit(0);
    });
  });
}
