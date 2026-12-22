import { spawnSync } from "node:child_process";
import path from "node:path";

/** Builds once, before the tests that run what is published. */
export default function setup(): void {
  const root = path.resolve(import.meta.dirname, "../..");
  const tsup = path.join(root, "node_modules/tsup/dist/cli-default.js");
  const { status, stdout, stderr } = spawnSync(process.execPath, [tsup], {
    cwd: root,
    encoding: "utf8",
  });
  if (status !== 0) throw new Error(`The build failed:\n${stdout}${stderr}`);
}
