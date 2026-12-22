import { defineConfig } from "tsup";

export default defineConfig([
  // Library, for `import` and `require`.
  {
    entry: { index: "src/index.ts" },
    format: ["cjs", "esm"],
    // tsup sets `baseUrl` for the declaration build and TypeScript 6 reports it as
    // deprecated (TS5101). The option stops working in TypeScript 7.
    dts: { compilerOptions: { ignoreDeprecations: "6.0" } },
    clean: true,
    treeshake: true,
    splitting: false,
    target: "node22",
  },
  // CLI. The package has no dependencies, so chokidar is bundled: see THIRD_PARTY_LICENSES.
  {
    entry: { cli: "src/bin.ts" },
    format: ["esm"],
    dts: false,
    banner: {
      js: "#!/usr/bin/env node",
    },
    target: "node22",
  },
]);
