import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

/** The part of Prettier that is used. Versions 2 and 3 have it. */
type Prettier = {
  format: (source: string, options: Record<string, unknown>) => string | Promise<string>;
  resolveConfig: (
    filePath: string,
    options: { editorconfig: boolean; useCache: boolean },
  ) => Promise<Record<string, unknown> | null>;
};

export type FormatOptions = {
  /** Where the output goes. Prettier and its configuration are searched from there. */
  filePath: string;
  cwd: string;
  /** Fail when Prettier is not installed, instead of returning the same content. */
  required: boolean;
};

/**
 * Whether `directory` or one above it has Prettier installed. Node also searches in `NODE_PATH`,
 * which pnpm and npx set, and would find a Prettier that the project does not have.
 */
function hasPrettier(directory: string): boolean {
  // Yarn Plug'n'Play has no node_modules, and only finds what the project declares.
  if (process.versions["pnp"] !== undefined) return true;
  if (existsSync(path.join(directory, "node_modules", "prettier"))) return true;
  const parent = path.dirname(directory);
  return parent !== directory && hasPrettier(parent);
}

/** Finds the Prettier of the project: next to the output first, and then in `cwd`. */
async function loadPrettier(directories: readonly string[]): Promise<Prettier | undefined> {
  for (const directory of directories.filter((item) => hasPrettier(item))) {
    let entry: string;
    try {
      entry = createRequire(path.join(directory, "noop.js")).resolve("prettier");
    } catch {
      continue;
    }
    const loaded = (await import(pathToFileURL(entry).href)) as { default?: Prettier } & Prettier;
    return loaded.default ?? loaded;
  }
  return undefined;
}

/** Formats generated TypeScript with the Prettier of the project and its configuration. */
export async function formatOutput(content: string, options: FormatOptions): Promise<string> {
  const { filePath, cwd, required } = options;
  try {
    const prettier = await loadPrettier([path.dirname(filePath), cwd]);
    if (prettier !== undefined) {
      const config = await prettier.resolveConfig(filePath, {
        editorconfig: true,
        useCache: false,
      });
      return await prettier.format(content, {
        parser: "typescript",
        ...config,
        filepath: filePath,
      });
    }
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    throw new Error(
      `Prettier could not format ${filePath}: ${message}\nFix it, or use --no-format.`,
      { cause },
    );
  }
  if (required) {
    throw new Error(
      "The configuration has `format: true`, but Prettier is not installed. " +
        "Install it, or remove the option to use it only when it is there.",
    );
  }
  return content;
}
