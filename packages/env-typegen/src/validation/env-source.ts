import { readFile } from "node:fs/promises";
import path from "node:path";

import { parseEnvFileContent } from "../parser/env-parser.js";
import { warn } from "../utils/logger.js";
import { emitParserWarnings } from "../utils/parser-warnings.js";

type LoadEnvSourceOptions = {
  filePath: string;
  allowMissing?: boolean;
};

export async function loadEnvSource(
  options: LoadEnvSourceOptions,
): Promise<Record<string, string>> {
  const resolvedPath = path.resolve(options.filePath);
  try {
    const content = await readFile(resolvedPath, "utf8");
    const parsed = parseEnvFileContent(content, options.filePath);
    emitParserWarnings(parsed);
    return Object.fromEntries(parsed.vars.map(({ key, rawValue }) => [key, rawValue]));
  } catch (error_) {
    if (
      options.allowMissing === true &&
      error_ instanceof Error &&
      "code" in error_ &&
      error_.code === "ENOENT"
    ) {
      // UX-02: warn explicitly so users know the file is absent instead of silently
      // treating a typo'd path as an empty environment.
      warn(`Target file not found: ${options.filePath} — treating as empty`);
      return {};
    }
    throw error_;
  }
}
