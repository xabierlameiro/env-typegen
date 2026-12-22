## Configuration

Create `env-typegen.config.mjs`:

```typescript
import { defineConfig } from "@xlameiro/env-typegen";

export default defineConfig({
  input: ".env.example",
  output: "env.generated.ts",
  generators: ["typescript", "zod"],
  format: true,
  schemaFile: "env.contract.mjs",
  diffTargets: [".env", ".env.example", ".env.production"],
  plugins: ["./plugins/custom-validator.mjs"],
});
```

CLI flags override config values when both are provided.

When `--contract` is omitted, env-typegen looks for `env.contract.ts`, `.mts`, `.mjs` or `.js`, and then
for `.env.example`. `schemaFile` and `input` go before both.
