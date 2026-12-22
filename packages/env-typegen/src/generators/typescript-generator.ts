import type { ParsedEnvFile } from "../parser/types.js";
import {
  GENERATED_HEADER,
  processEnvInterface,
  sourceComment,
  toVariableModels,
} from "./variable-model.js";

/**
 * Generates a TypeScript source file from a parsed .env.example file.
 *
 * Output structure:
 * 1. Header comments — generated-by notice and source file name
 * 2. `declare global { namespace NodeJS { interface ProcessEnv { ... } } }` — the exports
 *    make the file a module, so the augmentation needs `declare global` to apply.
 *    Every property is text, and `@enum` variables are the union of their literals.
 * 3. `export type EnvVars = { ... }` — the variables once converted (number, boolean, string).
 * 4. `ServerEnvVars` / `ClientEnvVars` — emitted only when `NEXT_PUBLIC_` vars exist.
 *
 * `NODE_ENV` and `TZ` only appear in `EnvVars`: `@types/node` and Next.js already declare
 * them in `ProcessEnv`.
 *
 * For an ambient-only `.d.ts` (without `export type` statements), use
 * `generateDeclaration` instead.
 *
 * `annotatedType` takes precedence over `inferredType` when both are set.
 */
export function generateTypeScriptTypes(parsed: ParsedEnvFile): string {
  const models = toVariableModels(parsed);
  const clientKeys = models
    .filter(({ isClientSide }) => isClientSide)
    .map(({ key }) => JSON.stringify(key));

  const lines = [
    GENERATED_HEADER,
    sourceComment(parsed),
    "",
    "declare global {",
    "  namespace NodeJS {",
    ...processEnvInterface(models).map((line) => `    ${line}`),
    "  }",
    "}",
    "",
    "export type EnvVars = {",
    ...models.map(({ propertyName, isOptional, valueType }) =>
      isOptional
        ? `  ${propertyName}?: ${valueType} | undefined;`
        : `  ${propertyName}: ${valueType};`,
    ),
    "};",
  ];

  if (clientKeys.length > 0) {
    const clientKeyUnion = clientKeys.join(" | ");
    lines.push(
      "",
      `export type ServerEnvVars = Omit<EnvVars, ${clientKeyUnion}>;`,
      `export type ClientEnvVars = Pick<EnvVars, ${clientKeyUnion}>;`,
    );
  }

  return lines.join("\n") + "\n";
}

/**
 * Generates a runtime `validateEnv()` function that throws when any required
 * environment variable is absent from `process.env`.
 */
export function generateEnvValidation(parsed: ParsedEnvFile): string {
  const required = parsed.vars.filter((v) => v.isRequired).map((v) => v.key);
  const lines: string[] = [];

  lines.push(GENERATED_HEADER, "", "export function validateEnv(): void {");

  if (required.length === 0) {
    lines.push("  // No required environment variables defined");
  } else {
    const keyList = required.map((key) => JSON.stringify(key)).join(", ");
    lines.push(
      `  const required = [${keyList}];`,
      "  for (const key of required) {",
      "    if (!process.env[key]) {",
      "      throw new Error(`Missing required environment variable: ${key}`);",
      "    }",
      "  }",
    );
  }

  lines.push("}");

  return lines.join("\n") + "\n";
}
