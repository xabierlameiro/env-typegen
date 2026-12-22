import path from "node:path";

import type { ParsedEnvFile } from "../parser/types.js";
import { warn } from "./logger.js";

/** Prints what the parser ignored or resolved on its own, without any value. */
export function emitParserWarnings(parsed: ParsedEnvFile): void {
  for (const { code, message } of parsed.warnings ?? []) {
    warn(`[${code}] ${path.basename(parsed.filePath)}: ${message}`);
  }
}
