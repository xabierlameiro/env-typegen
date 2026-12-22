import { realpathSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

const TYPESCRIPT_EXTENSIONS = new Set([".ts", ".mts"]);

/**
 * Imports a contract, configuration or plugin file. TypeScript files rely on the type
 * stripping of Node, so nothing has to be installed.
 */
export async function importModule(filePath: string): Promise<Record<string, unknown>> {
  if (TYPESCRIPT_EXTENSIONS.has(path.extname(filePath)) && !process.features.typescript) {
    throw new Error(
      `${filePath} cannot be loaded because TypeScript support is disabled in this Node.js ` +
        `(${process.version}). Remove --no-strip-types or --no-experimental-strip-types, use ` +
        "Node.js 22.18 or later, or rename the file to .mjs.",
    );
  }
  const url = pathToFileURL(filePath);
  // Node caches modules by URL, and --watch has to read the file again when it changes.
  url.searchParams.set("mtime", String(statSync(filePath).mtimeMs));
  // It also caches CommonJS modules by path.
  delete createRequire(import.meta.url).cache[realpathSync(filePath)];
  try {
    return (await import(url.href)) as Record<string, unknown>;
  } catch (cause) {
    // A syntax error does not say which file has it.
    const message = cause instanceof Error ? cause.message : String(cause);
    const isCommonJs =
      path.extname(filePath) === ".ts" && /Unexpected token 'export'/.test(message);
    const hint = isCommonJs
      ? '. Rename it to .mts, because package.json has "type": "commonjs"'
      : "";
    throw new Error(`Could not load ${filePath}: ${message}${hint}`, { cause });
  }
}
