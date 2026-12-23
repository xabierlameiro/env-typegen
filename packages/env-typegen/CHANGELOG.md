# Changelog

## [0.4.1](https://github.com/xabierlameiro/dotenv-codegen/compare/dotenv-codegen@0.4.0...dotenv-codegen@0.4.1) (2026-12-23)


### Bug Fixes

* link the npm package to its page ([#166](https://github.com/xabierlameiro/dotenv-codegen/issues/166)) ([db53884](https://github.com/xabierlameiro/dotenv-codegen/commit/db53884094f209f78646a565eb02b818cb4ff154))

## [0.4.0](https://github.com/xabierlameiro/dotenv-codegen/compare/dotenv-codegen@0.3.1...dotenv-codegen@0.4.0) (2026-12-22)


### ⚠ BREAKING CHANGES

* rename the command and the configuration to dotenv-codegen ([#165](https://github.com/xabierlameiro/dotenv-codegen/issues/165))
* rename the package to dotenv-codegen ([#163](https://github.com/xabierlameiro/dotenv-codegen/issues/163))
* format with the Prettier of the project instead of installing it
* print messages to stderr and only results to stdout
* reject unknown options in the configuration and options that contradict each other
* require Node.js 22.18 or later, or 24 or later
* exit with 2 when a command cannot run, and with 1 only for problems in the variables
* remove the strict options, and treat a missing file as an error
* use one contract in generate, check and diff
* remove the provider, policy and template options from the configuration
* export only the documented API
* remove the commands verify, doctor, pull, plan, sync-preview, sync-apply and confirmation-token

### Features

* add a JSON schema for the reports and annotations for GitHub Actions ([04b063b](https://github.com/xabierlameiro/dotenv-codegen/commit/04b063bd55a8e09b21b262879b07459331aa708c))
* add validateEnv, default values and TypeScript contracts ([2262747](https://github.com/xabierlameiro/dotenv-codegen/commit/22627478d05abae606a3b12874fc4959c0f760bd))
* exit with 2 when a command cannot run, and with 1 only for problems in the variables ([04b063b](https://github.com/xabierlameiro/dotenv-codegen/commit/04b063bd55a8e09b21b262879b07459331aa708c))
* export only the documented API ([77106c3](https://github.com/xabierlameiro/dotenv-codegen/commit/77106c3c5110da4841fddc09706cf54c3093e469))
* format with the Prettier of the project instead of installing it ([b97f339](https://github.com/xabierlameiro/dotenv-codegen/commit/b97f339ddb20892276b59bf5cf722ae9ab4ef324))
* install no dependencies ([b97f339](https://github.com/xabierlameiro/dotenv-codegen/commit/b97f339ddb20892276b59bf5cf722ae9ab4ef324))
* print messages to stderr and only results to stdout ([04b063b](https://github.com/xabierlameiro/dotenv-codegen/commit/04b063bd55a8e09b21b262879b07459331aa708c))
* reject unknown options in the configuration and options that contradict each other ([04b063b](https://github.com/xabierlameiro/dotenv-codegen/commit/04b063bd55a8e09b21b262879b07459331aa708c))
* remove the commands verify, doctor, pull, plan, sync-preview, sync-apply and confirmation-token ([77106c3](https://github.com/xabierlameiro/dotenv-codegen/commit/77106c3c5110da4841fddc09706cf54c3093e469))
* remove the provider, policy and template options from the configuration ([77106c3](https://github.com/xabierlameiro/dotenv-codegen/commit/77106c3c5110da4841fddc09706cf54c3093e469))
* remove the strict options, and treat a missing file as an error ([2262747](https://github.com/xabierlameiro/dotenv-codegen/commit/22627478d05abae606a3b12874fc4959c0f760bd))
* rename the command and the configuration to dotenv-codegen ([#165](https://github.com/xabierlameiro/dotenv-codegen/issues/165)) ([bbcd289](https://github.com/xabierlameiro/dotenv-codegen/commit/bbcd289d9df06c409e7151d2bb1265be3bcef44d))
* rename the package to dotenv-codegen ([#163](https://github.com/xabierlameiro/dotenv-codegen/issues/163)) ([2445bd9](https://github.com/xabierlameiro/dotenv-codegen/commit/2445bd9a9630e2a0b238a81cc2d668572332e42e))
* require Node.js 22.18 or later, or 24 or later ([04b063b](https://github.com/xabierlameiro/dotenv-codegen/commit/04b063bd55a8e09b21b262879b07459331aa708c))
* use one contract in generate, check and diff ([2262747](https://github.com/xabierlameiro/dotenv-codegen/commit/22627478d05abae606a3b12874fc4959c0f760bd))
* validate process.env and several env files with check ([2262747](https://github.com/xabierlameiro/dotenv-codegen/commit/22627478d05abae606a3b12874fc4959c0f760bd))


### Bug Fixes

* give CommonJS projects their own types ([b97f339](https://github.com/xabierlameiro/dotenv-codegen/commit/b97f339ddb20892276b59bf5cf722ae9ab4ef324))
* never show secrets with --debug-values or in cloud snapshot errors ([2262747](https://github.com/xabierlameiro/dotenv-codegen/commit/22627478d05abae606a3b12874fc4959c0f760bd))
* notice in watch mode the files that an editor replaces ([b97f339](https://github.com/xabierlameiro/dotenv-codegen/commit/b97f339ddb20892276b59bf5cf722ae9ab4ef324))
* replace files in one step and leave the ones that do not change ([b97f339](https://github.com/xabierlameiro/dotenv-codegen/commit/b97f339ddb20892276b59bf5cf722ae9ab4ef324))

## [0.3.1](https://github.com/xabierlameiro/env-typegen/compare/@xlameiro/env-typegen@0.3.0...@xlameiro/env-typegen@0.3.1) (2026-12-22)


### Bug Fixes

* **generator:** escape comment terminators in JSDoc descriptions ([#135](https://github.com/xabierlameiro/env-typegen/issues/135)) ([98daed2](https://github.com/xabierlameiro/env-typegen/commit/98daed29462d615dc306945c90cb7cce0deaebb5))
* make `--check` work with several formats, several inputs and `--mode augment`, without writing files ([eda914b](https://github.com/xabierlameiro/env-typegen/commit/eda914bec0c147d5ea4106a4c3f0599707e6e58b))
* read `DEBUG=false` as `false` in the zod and t3 output, where it was `true`, and reject texts that are not booleans ([eda914b](https://github.com/xabierlameiro/env-typegen/commit/eda914bec0c147d5ea4106a4c3f0599707e6e58b))
* read env files the way Node does in every command, and warn about ignored lines and annotations ([eda914b](https://github.com/xabierlameiro/env-typegen/commit/eda914bec0c147d5ea4106a4c3f0599707e6e58b))
* require `@t3-oss/env-nextjs` 0.13 or later for the t3 output, the first version that supports Zod 4 ([eda914b](https://github.com/xabierlameiro/env-typegen/commit/eda914bec0c147d5ea4106a4c3f0599707e6e58b))
* treat an empty value as missing and apply the declared enum, range and type of each variable in zod and t3 ([eda914b](https://github.com/xabierlameiro/env-typegen/commit/eda914bec0c147d5ea4106a4c3f0599707e6e58b))
* type `process.env` in the whole project with the `ts` output ([eda914b](https://github.com/xabierlameiro/env-typegen/commit/eda914bec0c147d5ea4106a4c3f0599707e6e58b))
* use the scoped package name with npx ([#153](https://github.com/xabierlameiro/env-typegen/issues/153)) ([5c1453b](https://github.com/xabierlameiro/env-typegen/commit/5c1453b46a74c694004e0d40c13df35a18b5f5dc))
* write nothing when one of the inputs fails, and give the same output for the same input ([eda914b](https://github.com/xabierlameiro/env-typegen/commit/eda914bec0c147d5ea4106a4c3f0599707e6e58b))

## 0.3.0

### Minor Changes

- 6c1bb6a: Drop Node.js 20 support. The package now requires Node.js 22 or later and is built for the `node22` target.

  Node.js 20 reached end of life in April 2026. On Node.js 20.0 to 20.11 the `--env-file` option of the CLI did not work, because Node.js took the option for itself.

  `chokidar` is updated from 4 to 5. Only the `--watch` mode of the CLI uses it.

## 0.2.0

### Minor Changes

- ad34f3e: Drop Node.js 18 support. The package now requires Node.js 20 or later and is built for the `node20` target.
- 4a2fafd: `env-typegen` now runs with no arguments. This changes the defaults of the `generate` command.

  Breaking changes for users of 0.1.x who rely on defaults:
  - The default output is `src/env.ts`. It was `env.generated.ts`.
  - The default generator is `typescript` only. It was all four generators. Pass `--format` once per generator to get the others.
  - When `--input` is omitted, the input is the first existing file among `.env.example`, `.env.example.local` and `.env`.

  Added:
  - `--check` exits with code 1 when the output file is out of sync with the input.
  - `--mode augment` writes an `env.d.ts` augmentation instead of a module.
  - `--help` lists the subcommands.

  Explicit `--input`, `--output` and `--generator` values behave as before.

- a85e1ed: `sync-apply --apply` now requires a signed confirmation token instead of a free-form string.
  - The token is an HMAC-SHA256 signed value bound to the provider, the environment and the change-set hash, with an expiry of 15 minutes at most.
  - `ENV_TYPEGEN_CONFIRMATION_SIGNING_KEY` is required wherever a token is created or validated. It must be at least 32 characters long.
  - A token is single use. Used tokens are recorded in `.env-typegen/confirmation-nonces`, or in the directory set with `writePolicy.confirmationNonceStorePath`.
  - New exports: `createApplyConfirmationToken`, `validateApplyConfirmationToken` and `buildSyncApplyCorrelationId`.
  - New command: `env-typegen confirmation-token <provider>` creates the token for the current change set. It takes the same `--env`, `--env-file` and `--config` as `sync-apply`, plus `--ttl` and `--json`.
  - Evidence signatures are compared in constant time.

  Evidence is no longer signed with a key generated at runtime.
  - `sync-apply --apply` now requires `ENV_TYPEGEN_EVIDENCE_SIGNING_KEY`. Without it the apply is blocked before any write, and the confirmation token is not spent.
  - Outside production, evidence produced without the key is marked `algorithm: "none"` and `keyId: "unsigned"`, with an empty signature. Production still fails without the key.
  - `verifyEvidenceSignature` returns `false` for unsigned evidence and when the verifier has no key.
  - The `algorithm` field of an evidence signature is now `"hmac-sha256" | "none"`.

## 0.1.10

### Patch Changes

- 52e5149: New docs
- 9cc3d1f: ## Fuzzy Dancers Find — env-typegen QA deficiency fixes (D1-D12)

### Added since 0.1.9

- New commands: `pull`, `plan`, `sync-preview`, `sync-apply` and `verify`.
- Provider adapters for Vercel, AWS SSM, AWS Secrets Manager and Docker.
- `sync-apply` options `--strategy` (`fail-fast` or `fail-late`) and `--max-concurrency`.
- Governance modules: policy packs, audit events, trust and evidence reporting.

The `generate`, `check`, `diff` and `doctor` commands keep their flags and defaults.

## 0.1.9

### Patch Changes

- ddf2ea1: ## Fuzzy Dancers Find — env-typegen QA deficiency fixes (D1-D12)

## 0.1.8

### Patch Changes

- c339449: ## Fuzzy Dancers Find — env-typegen QA deficiency fixes (D1-D12)

## 0.1.7

### Patch Changes

- 97738bd: ## Fuzzy Dancers Find — env-typegen QA deficiency fixes (D1-D12)

## 0.1.6

### Patch Changes

- 38a33eb: ## Fuzzy Dancers Find — env-typegen QA deficiency fixes (D1-D12)

## 0.1.5

### Patch Changes

- 4ad0d2a: ## Fuzzy Dancers Find — env-typegen QA deficiency fixes (D1-D12)

## 0.1.4

### Patch Changes

- ad8f00d: Fix six QA-identified deficiencies in CLI behaviour and documentation
  - **D1 (critical)**: Fix crash when `.ts` config file is present — `loadConfig()` now throws an actionable error with a code snippet instead of silently failing. `CONFIG_FILE_NAMES` load order changed to `.mjs → .js → .ts` to prefer simpler formats first.
  - **D2**: Document multi-generator output suffix convention in `--output` / `-o` help text (e.g. `env.generated.typescript.ts`, `env.generated.zod.ts`).
  - **D3**: Add "Config file:" section to `--help` describing auto-discovery order (`.mjs → .js → .ts`), CLI flag override, and `defineConfig()` tip.
  - **D4**: Expand plugin load error to include the full expected interface shape (`name`, `transformSource?`, `transformReport?`, `transformContract?`) so users know exactly what to export.
  - **D5**: Add "Exit codes:" section to all four help texts (`generate`, `check`, `diff`, `doctor`).
  - **D6**: Fix `--watch` mode not propagating `output` path changes when config is reloaded — `handleConfigChange` now updates `runOptions.output` alongside `generators`, `format`, and `inferenceRules`.

## 0.1.3

### Patch Changes

- Refresh package and site documentation for the validation suite (`check`, `diff`, `doctor`), cloud snapshot sources, and plugin-based extension points. Expand public API examples to include `runValidationCommand`, `loadCloudSource`, and plugin loading helpers.

## 0.1.2

### Patch Changes

- Refresh the published npm package metadata and README to match the current repository documentation.

All notable changes to this project will be documented in this file.

This project adheres to [Semantic Versioning](https://semver.org/) and uses
[Changesets](https://github.com/changesets/changesets) for release management.

<!-- Releases are added automatically by `changeset version` -->

## [0.1.1] — 2026-03-17

### Fixed

- **A1** — VERSION was hardcoded as `"0.1.0"` in `cli.ts`; now read dynamically from `package.json` via `createRequire` so it stays in sync without manual edits.
- **A2** — Double-quotes in `@description` annotations were not escaped in the t3-generator output, corrupting the generated `createEnv(...)` call. Fixed with `.replace(/"/g, '\\"')`.
- **A3** — Prettier parse errors in `formatOutput` were silently swallowed; a `console.warn` is now emitted before the raw-content fallback.
- **A4** — Watch mode only listened for `"change"` events; it now also handles `"add"` and `"unlink"` so editor save-with-delete patterns are covered.
- **A5** — Config file changes during `--watch` were silently ignored; a second chokidar watcher now monitors the config file and reloads it on change.
- **C1** — `formatOutput` (Prettier) was called unnecessarily in dry-run mode; formatting now runs only when actually writing to disk.
- **C3** — Removed duplicate alias exports (`generateTypeScript`, `generateZod`); the canonical names `generateTypeScriptTypes` and `generateZodSchema` are the only public exports.
- **E1–E3** — README badge URLs had `YOUR_USERNAME` placeholders; replaced with the real GitHub/npm identifiers. Package name aligned to `@xlameiro/env-typegen` throughout all docs.
- **E4** — README `--format` example was misleading; corrected to use `--generator`/`-f` for generator selection and document `--no-format` for disabling Prettier.
- **E5** — `parseEnvFile` was documented as `async`/awaitable but is synchronous; removed erroneous `await` from all examples.
- **DRY** — `CONFIG_FILE_NAMES` was duplicated between `config.ts` and `watch.ts`; exported from `config.ts` and imported in `watch.ts`.

### Added

- **B1** — `EnvTypegenConfig.input` now accepts `string | string[]`; CLI `--input`/`-i` can be repeated to process multiple `.env` files in one run.
- **B2** — `inferenceRules?: InferenceRule[]` added to `EnvTypegenConfig` and `RunGenerateOptions`; custom rules are prepended before the built-in ruleset.
- **B3** — Default generators changed from `["typescript"]` to all four: `["typescript", "zod", "t3", "declaration"]`, matching the spec.
- **B4** — Dry-run mode now prints each generated output block to stdout so users can preview content without touching the filesystem.
- **B5** — Watch mode debounces rapid file-change events (200 ms) to prevent multiple simultaneous pipeline runs on editor autosave.

### Tests

- Regression test for double-quotes in t3-generator descriptions (A2).
- CLI version tests read expected version from `package.json` (A1).
- Four `loadConfig()` unit tests with temp-dir fixtures (no stale state).
- Dry-run stdout spy test verifying preview content appears (B4).
- Integration tests expanded to five end-to-end scenarios via `execSync` against the built `dist/cli.js`.

[0.1.1]: https://github.com/xabierlameiro/env-typegen/compare/packages/env-typegen@0.1.0...packages/env-typegen@0.1.1

### Added

#### Foundation (Phase 1)

- TypeScript 5 strict mode with `exactOptionalPropertyTypes` and `noUncheckedIndexedAccess`
- Dual CJS + ESM build via tsup with full type declarations (`dist/index.d.ts`)
- Vitest test infrastructure with v8 coverage (thresholds: 85% lines, 80% branches)
- ESLint v9 flat config with `@typescript-eslint/recommended`

#### Parser (Phase 2)

- `parseEnvFile(path)` — reads a `.env.example` file from disk and returns a structured `ParsedEnvFile`
- `parseEnvFileContent(content)` — parses raw string content; useful in tests or pipelines
- `parseCommentBlock(block)` — extracts JSDoc-style annotations (`@type`, `@description`, `@example`, `@optional`) from comment lines above env var assignments
- `inferType(value)` — infers `EnvVarType` (`string` | `number` | `boolean` | `url` | `email`) from a raw env value

#### Generators (Phases 3 & 4)

- `generateTypeScriptTypes(parsed)` — produces a `type Env = { ... }` TypeScript declaration with inferred types
- `generateEnvValidation(parsed)` — produces a runtime validation helper alongside the type
- `generateZodSchema(parsed)` — produces a Zod v4 `z.object({ ... })` schema; numbers use `z.coerce.number()`, booleans `z.coerce.boolean()`
- `generateT3Env(parsed)` — produces a `@t3-oss/env-nextjs` `createEnv(...)` call; splits vars into `server` and `client` (`NEXT_PUBLIC_*`) buckets automatically
- `generateDeclaration(parsed)` — produces a `.d.ts` file that augments `NodeJS.ProcessEnv` with the parsed var names and types

#### Config & Utils (Phase 5)

- `defineConfig(config)` — type-safe config factory (identity function for editor inference)
- `loadConfig(cwd)` — discovers and loads `env-typegen.config.ts` / `env-typegen.config.js` / `env-typegen.config.mjs` starting from a given directory
- `readEnvFile(path)` / `writeOutput(path, content)` — file I/O utilities
- `formatOutput(content)` — formats generated source with Prettier
- `log()`, `error()`, `success()`, `warn()` — colourised logger helpers

#### CLI (Phase 6)

- `env-typegen` binary via `dist/cli.js`
- Flags: `--input` / `-i`, `--output` / `-o`, `--generator` / `-g` (repeatable), `--format` / `-f`, `--watch` / `-w`, `--config` / `-c`, `--version` / `-v`, `--help` / `-h`
- Multiple generators produce separate output files with the generator name inserted before the extension (e.g. `env.generated.typescript.ts`, `env.generated.zod.ts`)
- Watch mode via chokidar v4 — regenerates on every file change; SIGINT-safe
- `runGenerate(options)` — programmatic pipeline API; runs without a CLI process

#### Quality & Docs (Phase 7)

- Full TSDoc on every public export in `src/index.ts`
- README with Quick Start (CLI examples), Programmatic API, and Configuration sections

[0.1.0]: https://github.com/xabierlameiro/env-typegen/releases/tag/v0.1.0
