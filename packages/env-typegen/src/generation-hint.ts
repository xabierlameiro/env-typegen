import path from "node:path";

import { isDeclaredInProcessEnv } from "./generators/variable-model.js";
import type { PlannedOutput } from "./pipeline.js";

/** Code that uses the generated file. Each line compiles as printed. */
export function generationHint(output: PlannedOutput, cwd: string): string[] {
  const relativePath = path.relative(cwd, output.path).replaceAll("\\", "/");
  const specifier = JSON.stringify(`./${relativePath.replace(/\.ts$/, "")}`);

  switch (output.generator) {
    case "typescript":
    case "declaration": {
      const variable = output.variables.find((item) => isDeclaredInProcessEnv(item));
      if (variable === undefined) return [];
      const type = `${variable.processEnvType}${variable.isOptionalInProcessEnv ? " | undefined" : ""}`;
      return [`${variable.processEnvAccess}; // ${type}`];
    }
    case "zod":
      return [
        `import { envSchema } from ${specifier};`,
        "const env = envSchema.parse(process.env);",
      ];
    case "t3":
      return [`import { env } from ${specifier};`];
  }
}
