# env-typegen

Generate TypeScript types, Zod schemas and t3-env config from `.env.example`, and fail CI when an
environment drifts from it.

> If this project helps your team prevent config drift, consider starring the repository.

[![npm version](https://img.shields.io/npm/v/@xlameiro/env-typegen)](https://www.npmjs.com/package/@xlameiro/env-typegen)
[![npm downloads](https://img.shields.io/npm/dm/@xlameiro/env-typegen)](https://www.npmjs.com/package/@xlameiro/env-typegen)
[![CI](https://github.com/xabierlameiro/env-typegen/actions/workflows/ci.yml/badge.svg)](https://github.com/xabierlameiro/env-typegen/actions/workflows/ci.yml)
[![GitHub stars](https://img.shields.io/github/stars/xabierlameiro/env-typegen?style=social)](https://github.com/xabierlameiro/env-typegen/stargazers)
[![Maintainer](https://img.shields.io/badge/maintainer-xabierlameiro-0ea5e9)](https://github.com/xabierlameiro)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

## Why env-typegen

Teams often keep `.env.example`, runtime validation, and TypeScript types in separate places.
That creates drift, hidden deploy risk, and repetitive maintenance.

`env-typegen` solves this by:

- generating typed outputs from `.env.example`
- validating real sources against explicit contracts
- detecting drift across local and cloud snapshots
- failing CI with `check` and `diff`

## What it can do

| Capability                    | Outcome                                |
| ----------------------------- | -------------------------------------- |
| Generate TypeScript (`ts`)    | Compile-time env typing                |
| Generate Zod (`zod`)          | Runtime validation schema              |
| Generate `t3` output          | `@t3-oss/env-nextjs` config scaffold   |
| Generate `declaration` output | `NodeJS.ProcessEnv` augmentation       |
| `check` command               | Contract validation of one source      |
| `diff` command                | Drift analysis across multiple sources |
| Cloud snapshot support        | Vercel, Cloudflare, AWS parity checks  |
| Plugin hooks                  | Extend contract/source/report behavior |

## Quick start

```bash
# Install as a dev dependency
pnpm add -D @xlameiro/env-typegen

# Default CLI behavior: auto-detect .env.example and write TypeScript output to src/env.ts
npx @xlameiro/env-typegen

# Custom output path + multiple formats
# (use --format; --generator remains a backward-compatible alias)
npx @xlameiro/env-typegen -i .env.example -o src/env.generated.ts -f ts -f zod -f t3 -f declaration

# Validate one env source against a contract
npx @xlameiro/env-typegen check --env .env --contract env.contract.mjs

# Compare two environments
npx @xlameiro/env-typegen diff --targets .env,.env.production --contract env.contract.mjs
```

## Quick adoption path

1. Generate `ts` + `zod` outputs from `.env.example`.
2. Add `check` in CI as your first contract gate.
3. Add `diff` to compare environments before a release.

Use `--format` as the preferred generator flag in scripts and docs. Keep `--generator` for
backward compatibility with existing automation.

```bash
npx @xlameiro/env-typegen -i .env.example -o src/env.generated.ts -f ts -f zod
npx @xlameiro/env-typegen check --env .env --contract env.contract.mjs --json --output-file reports/env-check.json
```

## Common use cases

- Standardize env contracts across multiple apps in a monorepo.
- Block pull requests when required variables are missing or mistyped.
- Detect deployment drift between staging and production.
- Keep TypeScript, Zod, and runtime env configuration in sync.

## Comparison: manual approach vs env-typegen

| Scenario               | Manual approach              | env-typegen                   |
| ---------------------- | ---------------------------- | ----------------------------- |
| Keep env types updated | Hand-maintained, error-prone | Generated from `.env.example` |
| Runtime checks         | Ad-hoc or inconsistent       | Contract-first commands       |
| Drift detection        | Usually custom scripts       | Built-in `diff`               |
| CI reporting           | Hard to standardize          | JSON output for automation    |

## Documentation map

- Migration guide: [`packages/env-typegen/MIGRATION.md`](packages/env-typegen/MIGRATION.md)
- Website docs: [`/content/docs`](content/docs)
- Package docs: [`packages/env-typegen/README.md`](packages/env-typegen/README.md)
- Website route: `/docs/getting-started`
- Website route: `/docs/validation`
- Website route: `/docs/api`

## LLM and crawler discoverability

- [`llms.txt`](llms.txt): concise capability and navigation index for LLM crawlers
- [`llms-full.txt`](llms-full.txt): expanded, task-oriented map for agentic consumers

## Trust signals

- Maintained by [@xabierlameiro](https://github.com/xabierlameiro)
- CI status is public in [`ci.yml`](https://github.com/xabierlameiro/env-typegen/actions/workflows/ci.yml)
- Security disclosure process in [`SECURITY.md`](SECURITY.md)
- Contribution workflow in [`CONTRIBUTING.md`](CONTRIBUTING.md)

## KPI tracking (stars growth)

Track these weekly and ship one improvement action per metric trend.

| Metric                                           | Why it matters                                                    | Target direction                          | Collection source/tool                                             |
| ------------------------------------------------ | ----------------------------------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------ |
| Repo unique visitors                             | Shows top-of-funnel visibility from posts, shares, and docs links | Increase week over week                   | GitHub Insights → Traffic                                          |
| Star conversion rate (`stars ÷ unique visitors`) | Shows if your README/value proposition turns visits into stars    | Increase (aim 2–5% as an early benchmark) | GitHub Insights traffic + stars count (manual calc or spreadsheet) |
| Organic docs clicks                              | Shows SEO reach for problem-intent queries                        | Increase month over month                 | Google Search Console (queries/pages)                              |
| Core Web Vitals pass rate (LCP/INP/CLS)          | Better performance improves retention and search ranking          | Increase pass rate; decrease LCP/INP/CLS  | Search Console CWV + Lighthouse CI/PageSpeed Insights              |

## Contributing

Contributions are welcome.

```bash
pnpm lint && pnpm type-check && pnpm test && pnpm build
```

Then open a pull request.

## License

MIT © [xabierlameiro](https://github.com/xabierlameiro)
