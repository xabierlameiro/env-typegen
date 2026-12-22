import { parseEnvFileContent } from "../parser/env-parser.js";
import { readEnvFile } from "../utils/file.js";
import { emitParserWarnings } from "../utils/parser-warnings.js";

export type EnvFile = {
  values: Record<string, string>;
  /** Variables that the file itself marks with `@secret`. */
  secrets: ReadonlySet<string>;
  /** Line of each variable. */
  lines: ReadonlyMap<string, number>;
};

/** Reads an env file. Throws when it does not exist. */
export async function loadEnvSource(filePath: string): Promise<EnvFile> {
  const parsed = parseEnvFileContent(await readEnvFile(filePath), filePath);
  emitParserWarnings(parsed);
  const secrets = parsed.vars.filter(({ isSecret }) => isSecret === true);
  return {
    values: Object.fromEntries(parsed.vars.map(({ key, rawValue }) => [key, rawValue])),
    secrets: new Set(secrets.map(({ key }) => key)),
    lines: new Map(parsed.vars.map(({ key, lineNumber }) => [key, lineNumber])),
  };
}
