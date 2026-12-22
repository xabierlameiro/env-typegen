# Migration guide

## 0.3 to 0.4

0.4.0 removes everything that connected to a provider, and the policies and rollouts built on top
of it. What stays is generation, `check` and `diff`, which now share one contract.

Versions before 0.4.0 can print secrets in plain text with `sync-preview --json` and
`sync-apply --json`, and plan the deletion of every remote variable when the local file is missing.
Stop using those commands, even with a copy that is already installed.

### Package name

The package, its command and its configuration file are now called `dotenv-codegen`.
`@xlameiro/env-typegen` is removed from npm once 0.4.0 is out, so installing it fails.

```bash
npm uninstall @xlameiro/env-typegen
```

```bash
npm install -D dotenv-codegen
```

| Before                      | Now                       |
| --------------------------- | ------------------------- |
| `@xlameiro/env-typegen`     | `dotenv-codegen`          |
| The command `env-typegen`   | `dotenv-codegen`          |
| `env-typegen.config.*`      | `dotenv-codegen.config.*` |
| The type `EnvTypegenConfig` | `DotenvCodegenConfig`     |
| The type `EnvTypegenPlugin` | `DotenvCodegenPlugin`     |

Change it in the scripts of your `package.json` and in CI too. `npx env-typegen` without the scope
runs a package of someone else.

`env.contract.*` keeps its name. A configuration file with the old name is an error, so it is never
ignored without notice.

### Commands

| Removed              | Use instead                                                 |
| -------------------- | ----------------------------------------------------------- |
| `verify`             | `dotenv-codegen check` and `dotenv-codegen diff`            |
| `doctor`             | `dotenv-codegen check` and `dotenv-codegen diff`            |
| `pull`               | The CLI of your provider, for example `vercel env pull`     |
| `plan`               | `dotenv-codegen diff` between two files                     |
| `sync-preview`       | `dotenv-codegen diff` between your file and the pulled one  |
| `sync-apply`         | The CLI of your provider. dotenv-codegen never writes to it |
| `confirmation-token` | Nothing. It only served `sync-apply`                        |

In CI, replace `verify` with both commands:

```bash
npx dotenv-codegen check --env .env --contract env.contract.mjs
```

```bash
npx dotenv-codegen diff --targets .env,.env.production --contract env.contract.mjs
```

`verify` also failed on warnings. Add `--max-warnings 0` to both for the same result.

### Contract

`generate`, `check` and `diff` now find the contract in the same way, and print which one they use. Look
at these cases:

- `generate` uses `env.contract.mjs` when it exists. It used to ignore it. Pass
  `--input .env.example` to keep generating from the example.
- `check` applies `@enum`, `@min`, `@max` and `@secret` from `.env.example`. It used to ignore them.
- `check` and the generated schemas accept the same values, so values with spaces around them or an
  empty required variable now fail in both.
- A missing file is an error. It used to be an empty environment with a warning.
- `diff` no longer reports `ENV_CONFLICT` when values look different, or a missing optional variable.
- `default` has an effect: the variable can be missing, and the generated schemas return the default.

The `variables` format is an error. Convert it to `defineContract`:

```js
// Before
export default {
  schemaVersion: 1,
  variables: {
    PORT: { expected: { type: "number", min: 1 }, required: true, clientSide: false },
    MODE: { expected: { type: "enum", values: ["a", "b"] }, required: false, clientSide: false },
  },
};
```

```js
// After
import { defineContract } from "dotenv-codegen";

export default defineContract({
  vars: [
    { name: "PORT", expectedType: "number", required: true, constraints: { min: 1 } },
    { name: "MODE", expectedType: "string", required: false, enumValues: ["a", "b"] },
  ],
});
```

`secret` is now `isSecret`, and `clientSide: true` is `runtime: "client"`. Variables that start with
`NEXT_PUBLIC_` do not need it.

A plugin with `transformContract` receives and returns the new format.

### Options of `check` and `diff`

| Removed       | Use instead                                                  |
| ------------- | ------------------------------------------------------------ |
| `--strict`    | `--max-warnings 0`. Undeclared variables are always warnings |
| `--no-strict` | Delete it. It is now the default                             |
| `--example`   | `--input`                                                    |

### Exit codes and output

- An error of usage, configuration, contract or a missing file exits with `2`. It used to be `1`, which now
  only means that the variables or the generated files have problems. If your pipeline checks `== 1`, look at
  both. `!= 0` still works.
- Progress messages go to stderr, also those of `runGenerate`. Stdout only has the result.
- `--check` cannot be combined with `--watch`, `--stdout` or `--dry-run`, nor `--watch` with the last two.
- Node.js 22.18 or later is needed, or 24 or later.
- An unknown option in the configuration, or one with a wrong type, is an error. It used to be ignored.

### Formatting

Prettier is no longer installed with this package. The output is formatted with the Prettier of your
project and its configuration, or not at all if there is none, so generate once after upgrading.
`format: true` in the configuration is now an error without Prettier. Remove it to use Prettier only when
it is installed.

If another formatter changes the generated file, `--check` fails: exclude the file from it.

### Configuration

dotenv-codegen stops with an error that names these keys if your configuration still sets them.

| Removed              | What to do                                                            |
| -------------------- | --------------------------------------------------------------------- |
| `version`            | Delete it. It had no effect                                           |
| `schemaMode`         | Delete it. It had no effect                                           |
| `rules`              | Delete it. It had no effect                                           |
| `environments`       | Delete it. It had no effect. `diffTargets` lists the files to compare |
| `strict`             | Delete it. Use `--max-warnings 0` to fail on undeclared variables     |
| `providers`          | Delete it. Export your variables with the CLI of your provider        |
| `writePolicy`        | Delete it                                                             |
| `policy`             | Delete it                                                             |
| `policyPackLock`     | Delete it                                                             |
| `policyPackFetch`    | Delete it                                                             |
| `policyPackTrust`    | Delete it                                                             |
| `policyDistribution` | Delete it                                                             |
| `templates`          | Delete it                                                             |

### API

The package exports only what the
[API reference](https://github.com/xabierlameiro/dotenv-codegen/blob/main/content/docs/api.mdx)
documents.

| Removed                                                                                           | Use instead                                                                       |
| ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `runCheck`, `validateContract`, `runValidationCommand`                                            | `validateEnv`, or the `check` and `diff` commands                                 |
| `buildCiReport`, `formatCiReport`                                                                 | `validateEnv`, or `check --json`                                                  |
| `loadCloudSource`                                                                                 | `check --cloud-provider <name> --cloud-file <path>`                               |
| `loadPlugins`, `applyContractPlugins`, `applySourcePlugins`, `applyReportPlugins`                 | `plugins` in the configuration, or `--plugin`                                     |
| `inferTypes`                                                                                      | `parsed.vars.map((v) => v.inferredType)`                                          |
| `generateEnvValidation`                                                                           | `generateZodSchema`, and call `envSchema.parse(process.env)` when your app starts |
| `parseCommentBlock`, `inferenceRules`, `CONTRACT_FILE_NAMES`                                      | Nothing. They were internal                                                       |
| `createApplyConfirmationToken` and the other confirmation token, policy and distribution helpers  | Nothing                                                                           |
| The types of those functions, for example `CommentAnnotations`, `CiReport` and `ValidationResult` | Nothing                                                                           |

`ValidationIssue` is still exported, but it is now the type of the issues in the `--json` report. It has
`receivedType` instead of `received`, and adds `type`, `message` and `value`. An issue of type `semver` is now
`ENV_INVALID_TYPE` instead of `ENV_INVALID_VALUE`.
