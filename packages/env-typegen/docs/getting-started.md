## Getting Started

### Installation

```bash
pnpm add -D @xlameiro/env-typegen
```

### Basic usage

```bash
# Default CLI behavior
env-typegen

# Equivalent explicit form
env-typegen --input .env.example --output src/env.ts --format ts
```

### Generate multiple outputs

```bash
env-typegen -i .env.example -o env.generated.ts -f ts -f zod -f t3 -f declaration
```

When multiple formats are specified, each generator writes a separate file:
`env.generated.typescript.ts`, `env.generated.zod.ts`, `env.generated.t3.ts`, `env.generated.declaration.d.ts`.

Use `--format` as the preferred generator flag. `--generator` is still accepted as a
backward-compatible alias.

### Watch mode

```bash
env-typegen -i .env.example -o env.generated.ts -f ts --watch
```

### Validate envs against contract

```bash
# Validate one environment file
env-typegen check --env .env --contract env.contract.mjs

# Compare drift across environments
env-typegen diff --targets .env,.env.example,.env.production --contract env.contract.mjs
```

### JSON output for CI

```bash
env-typegen check --env .env --json=pretty --output-file reports/env-check.json
```

All command paths are resolved from the current working directory where you run `env-typegen`.
