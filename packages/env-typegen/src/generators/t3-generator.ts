import type { ParsedEnvFile } from "../parser/types.js";
import {
  GENERATED_HEADER,
  schemaDeclarations,
  toSchemaExpression,
  toVariableModels,
  type VariableModel,
} from "./variable-model.js";

function toProperty(model: VariableModel): string {
  const describe =
    model.description === undefined ? "" : `.describe(${JSON.stringify(model.description)})`;
  const optional = model.isOptional ? ".optional()" : "";
  return `    ${model.propertyName}: ${toSchemaExpression(model)}${describe}${optional},`;
}

/**
 * Generates a `@t3-oss/env-nextjs` configuration file from a parsed .env.example.
 *
 * Output structure:
 * ```
 * import { createEnv } from "@t3-oss/env-nextjs";
 * import { z } from "zod";
 *
 * export const env = createEnv({
 *   server: { /* non-NEXT_PUBLIC_ vars *\/ },
 *   client: { /* NEXT_PUBLIC_ vars *\/ },
 *   runtimeEnv: { /* all vars mapped to process.env *\/ },
 *   emptyStringAsUndefined: true,
 * });
 * ```
 *
 * - `server:` is omitted when there are no server-side vars
 * - `client:` is omitted when there are no client-side vars (NEXT_PUBLIC_ prefix)
 * - `runtimeEnv:` always includes all vars
 * - `annotatedType` takes precedence over `inferredType`
 * - Optional vars have `.optional()` appended
 * - Vars with a description have `.describe("text")` appended (before `.optional()`)
 */
export function generateT3Env(parsed: ParsedEnvFile): string {
  const models = toVariableModels(parsed);
  const serverVars = models.filter(({ isClientSide }) => !isClientSide);
  const clientVars = models.filter(({ isClientSide }) => isClientSide);
  const helpers = schemaDeclarations(models);

  const lines = [
    GENERATED_HEADER,
    'import { createEnv } from "@t3-oss/env-nextjs";',
    'import { z } from "zod";',
    "",
    ...(helpers.length > 0 ? [...helpers, ""] : []),
    "export const env = createEnv({",
    ...(serverVars.length > 0
      ? ["  server: {", ...serverVars.map((model) => toProperty(model)), "  },"]
      : []),
    ...(clientVars.length > 0
      ? ["  client: {", ...clientVars.map((model) => toProperty(model)), "  },"]
      : []),
    "  runtimeEnv: {",
    ...models.map(
      ({ propertyName, processEnvAccess }) => `    ${propertyName}: ${processEnvAccess},`,
    ),
    "  },",
    "  emptyStringAsUndefined: true,",
    "});",
  ];

  return lines.join("\n") + "\n";
}
