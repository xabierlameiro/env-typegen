import path from "node:path";

/** Path of `file` from `cwd`, as it is shown and reported: with `/` in every system. */
export function relativePath(cwd: string, file: string): string {
  return path.relative(cwd, path.resolve(cwd, file)).replaceAll(path.sep, "/");
}
