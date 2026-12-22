---
"@xlameiro/env-typegen": patch
---

Fix the generated code:

- **`DEBUG=false` is now `false` in `zod` and `t3`. It was `true`.** Texts such as `maybe` are rejected.
- `ts` types `process.env` in the whole project. Before, the types did not leave the file.
- An empty value counts as missing. A required number no longer accepts it as `0`.
- `url` needs a scheme and `number` has to be decimal. `@enum`, `@min` and `@max` are applied.
- The same input always gives the same file, without a date.
- If one input fails, nothing is written.

`t3` needs `@t3-oss/env-nextjs` 0.13 or later, the first one that supports Zod 4.
