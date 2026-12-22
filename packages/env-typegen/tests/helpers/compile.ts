import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Folder with the `node_modules` to compile against. CI points it at a project with the
 * oldest and the newest supported versions of TypeScript, Zod and t3-env.
 */
const TOOLCHAIN_DIR =
  process.env["COMPILE_TOOLCHAIN_DIR"] ?? fileURLToPath(new URL("../..", import.meta.url));

const TSCONFIG = {
  compilerOptions: {
    target: "ES2022",
    module: "ESNext",
    moduleResolution: "bundler",
    lib: ["ES2023"],
    types: ["node"],
    strict: true,
    exactOptionalPropertyTypes: true,
    noUnusedLocals: true,
    skipLibCheck: true,
    rootDir: ".",
    outDir: "out",
  },
  include: ["**/*.ts"],
};

export type CompiledProject = {
  /** Lines such as `use.ts(1,7): error TS2322: …`. Empty when it compiles. */
  errors: string[];
  /** Runs a compiled file with only `env` as its environment, and parses what it prints. */
  run: (file: string, env?: Record<string, string>) => unknown;
  remove: () => void;
};

/** Compiles the files with the `tsc` executable, not its API, which TypeScript 7 changes. */
export function compile(files: Record<string, string>): CompiledProject {
  // Inside node_modules so that imports resolve, and git and vitest ignore it.
  const root = path.join(TOOLCHAIN_DIR, "node_modules", ".compile-tests");
  mkdirSync(root, { recursive: true });
  const dir = mkdtempSync(path.join(root, "project-"));

  const allFiles = {
    "package.json": JSON.stringify({ type: "module" }),
    "tsconfig.json": JSON.stringify(TSCONFIG),
    ...files,
  };
  for (const [name, content] of Object.entries(allFiles)) {
    mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    writeFileSync(path.join(dir, name), content);
  }

  const tsc = path.join(TOOLCHAIN_DIR, "node_modules", "typescript", "bin", "tsc");
  const { status, stdout, stderr } = spawnSync(process.execPath, [tsc, "-p", dir], {
    cwd: dir,
    encoding: "utf8",
  });
  const errors = stdout.split("\n").filter((line) => line.includes("error TS"));
  if (status !== 0 && errors.length === 0) throw new Error(`tsc failed: ${stdout}${stderr}`);

  return {
    errors,
    run: (file, env = {}) => {
      const script = path.join(dir, "out", file.replace(/\.ts$/, ".js"));
      const result = spawnSync(process.execPath, [script], {
        env: env as NodeJS.ProcessEnv,
        encoding: "utf8",
      });
      if (result.status !== 0) throw new Error(result.stderr);
      return JSON.parse(result.stdout) as unknown;
    },
    remove: () => rmSync(dir, { recursive: true, force: true }),
  };
}
