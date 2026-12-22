import { defineConfig } from "dotenv-codegen";

export default defineConfig({
  input: ".env.example",
  output: "outputs/env.generated.ts",
  generators: ["typescript", "zod"],
  format: true,
  schemaFile: "env.contract.mjs",
  diffTargets: [".env.valid", ".env.staging", ".env.example"],
});
