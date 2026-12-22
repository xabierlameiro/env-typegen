import {
  GENERATED_HEADER,
  type GeneratorInput,
  missingValueSuffix,
  schemaDeclarations,
  toSchemaExpression,
  toVariableModels,
  type VariableModel,
} from "./variable-model.js";

function toProperty(model: VariableModel): string {
  const describe =
    model.description === undefined ? "" : `.describe(${JSON.stringify(model.description)})`;
  return `    ${model.propertyName}: ${toSchemaExpression(model)}${describe}${missingValueSuffix(model)},`;
}

/**
 * Generates a `@t3-oss/env-nextjs` configuration file from a contract or a parsed env file.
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
 * - Optional vars have `.optional()` appended, and vars with a default `.default(value)`
 * - Vars with a description have `.describe("text")` appended (before `.optional()`)
 */
export function generateT3Env(input: GeneratorInput): string {
  const models = toVariableModels(input);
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
