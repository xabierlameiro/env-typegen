## Configuration

Create `dotenv-codegen.config.mjs`:

```typescript
import { defineConfig } from "dotenv-codegen";

export default defineConfig({
  input: ".env.example",
  output: "env.generated.ts",
  generators: ["typescript", "zod"],
  schemaFile: "env.contract.mjs",
  diffTargets: [".env", ".env.example", ".env.production"],
  plugins: ["./plugins/custom-validator.mjs"],
});
```

CLI flags override config values when both are provided.

When `--contract` is omitted, dotenv-codegen looks for `env.contract.ts`, `.mts`, `.mjs` or `.js`, and then
for `.env.example`. `schemaFile` and `input` go before both.
