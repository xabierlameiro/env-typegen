## Getting Started

### Installation

```bash
pnpm add -D dotenv-codegen
```

### Basic usage

```bash
# Default CLI behavior
dotenv-codegen

# Equivalent explicit form
dotenv-codegen --input .env.example --output src/env.ts --format ts
```

### Generate multiple outputs

```bash
dotenv-codegen -i .env.example -o env.generated.ts -f ts -f zod -f t3 -f declaration
```

When multiple formats are specified, each generator writes a separate file:
`env.generated.typescript.ts`, `env.generated.zod.ts`, `env.generated.t3.ts`, `env.generated.declaration.d.ts`.

Use `--format` as the preferred generator flag. `--generator` is still accepted as a
backward-compatible alias.

### Watch mode

```bash
dotenv-codegen -i .env.example -o env.generated.ts -f ts --watch
```

### Validate envs against contract

```bash
# Validate one environment file
dotenv-codegen check --env .env --contract env.contract.mjs

# Compare drift across environments
dotenv-codegen diff --targets .env,.env.example,.env.production --contract env.contract.mjs
```

### JSON output for CI

```bash
dotenv-codegen check --env .env --json=pretty --output-file reports/env-check.json
```

All command paths are resolved from the current working directory where you run `dotenv-codegen`.
