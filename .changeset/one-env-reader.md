---
"@xlameiro/env-typegen": patch
---

Read env files the way Node does, with one reader for every command: inline comments, quotes, multiline values, `export` and lowercase names. `@optional` now takes effect, the inferred type no longer contradicts the example value, and ignored lines and annotations give a warning.
