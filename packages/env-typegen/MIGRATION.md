# Migration guide

## 0.3 to 0.4

0.4.0 removes everything that connected to a provider, and the policies and rollouts built on top
of it. What stays is generation, `check` and `diff`. If you only use those and none of the options
below, there is nothing to change.

Versions before 0.4.0 can print secrets in plain text with `sync-preview --json` and
`sync-apply --json`, and plan the deletion of every remote variable when the local file is missing.
Stop using those commands even if you do not upgrade yet.

### Commands

| Removed              | Use instead                                              |
| -------------------- | -------------------------------------------------------- |
| `verify`             | `env-typegen check` and `env-typegen diff`               |
| `doctor`             | `env-typegen check` and `env-typegen diff`               |
| `pull`               | The CLI of your provider, for example `vercel env pull`  |
| `plan`               | `env-typegen diff` between two files                     |
| `sync-preview`       | `env-typegen diff` between your file and the pulled one  |
| `sync-apply`         | The CLI of your provider. env-typegen never writes to it |
| `confirmation-token` | Nothing. It only served `sync-apply`                     |

In CI, replace `verify` with both commands:

```bash
npx @xlameiro/env-typegen check --env .env --contract env.contract.mjs
```

```bash
npx @xlameiro/env-typegen diff --targets .env,.env.production --contract env.contract.mjs
```

`verify` also failed on warnings, and `check` and `diff` do not. It makes a difference in two cases:

- With `strict: false` or `--no-strict`, an undeclared variable is a warning and no longer fails.
- `diff` compares a missing file as if it were empty, with a warning. Make sure that every file in
  `--targets` exists.

### Configuration

env-typegen stops with an error that names these keys if your configuration still sets them.

| Removed              | What to do                                                            |
| -------------------- | --------------------------------------------------------------------- |
| `version`            | Delete it. It had no effect                                           |
| `schemaMode`         | Delete it. It had no effect                                           |
| `rules`              | Delete it. It had no effect. `strict` controls undeclared variables   |
| `environments`       | Delete it. It had no effect. `diffTargets` lists the files to compare |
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
[API reference](https://github.com/xabierlameiro/env-typegen/blob/main/content/docs/api.mdx)
documents.

| Removed                                                                                           | Use instead                                                                       |
| ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `runCheck`, `validateContract`, `runValidationCommand`                                            | The `check` and `diff` commands                                                   |
| `buildCiReport`, `formatCiReport`                                                                 | `check --json`                                                                    |
| `loadCloudSource`                                                                                 | `check --cloud-provider <name> --cloud-file <path>`                               |
| `loadPlugins`, `applyContractPlugins`, `applySourcePlugins`, `applyReportPlugins`                 | `plugins` in the configuration, or `--plugin`                                     |
| `inferTypes`                                                                                      | `parsed.vars.map((v) => v.inferredType)`                                          |
| `generateEnvValidation`                                                                           | `generateZodSchema`, and call `envSchema.parse(process.env)` when your app starts |
| `parseCommentBlock`, `inferenceRules`, `CONTRACT_FILE_NAMES`                                      | Nothing. They were internal                                                       |
| `createApplyConfirmationToken` and the other confirmation token, policy and distribution helpers  | Nothing                                                                           |
| The types of those functions, for example `CommentAnnotations`, `CiReport` and `ValidationResult` | Nothing                                                                           |

`ValidationIssue` is still exported, but it is now the type of the issues in the `--json` report. It has
`receivedType` instead of `received`, and adds `type`, `message` and `value`.
