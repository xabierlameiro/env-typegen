/**
 * dotenv-codegen — programmatic API
 *
 * Every export has a section in the API reference, and `tests/index.test.ts` pins the list.
 *
 * @example
 * ```ts
 * import { generateTypeScriptTypes, parseEnvFile } from "dotenv-codegen";
 *
 * console.log(generateTypeScriptTypes(parseEnvFile(".env.example")));
 * ```
 *
 * @module
 */

export { defineConfig, loadConfig } from "./config.js";
export type { DotenvCodegenConfig, GeneratorName } from "./config.js";

export { generateDeclaration } from "./generators/declaration-generator.js";
export { generateT3Env } from "./generators/t3-generator.js";
export { generateTypeScriptTypes } from "./generators/typescript-generator.js";
export { generateZodSchema } from "./generators/zod-generator.js";

export type { InferenceRule } from "./inferrer/rules.js";
export { inferType } from "./inferrer/type-inferrer.js";

export { parseEnvFile, parseEnvFileContent } from "./parser/env-parser.js";
export type { EnvVarType, ParsedEnvFile, ParsedEnvVar } from "./parser/types.js";

export { runGenerate } from "./pipeline.js";
export type { RunGenerateOptions } from "./pipeline.js";

export type { DotenvCodegenPlugin, PluginReference } from "./plugins.js";
export { validateEnv } from "./validation/engine.js";
export type { ValidateEnvOptions } from "./validation/engine.js";
export type { ValidationIssue, ValidationReport } from "./validation/types.js";

export { defineContract, loadContract } from "./contract.js";
export type { EnvContract, EnvContractEntry, EnvVarRuntime } from "./schema/schema-model.js";
