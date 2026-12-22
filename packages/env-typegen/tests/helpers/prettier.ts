import { mkdir, symlink } from "node:fs/promises";
import path from "node:path";

/** Installs Prettier in a test project. */
export async function installPrettier(dir: string): Promise<void> {
  await mkdir(path.join(dir, "node_modules"), { recursive: true });
  const source = path.resolve(import.meta.dirname, "../../node_modules/prettier");
  await symlink(source, path.join(dir, "node_modules/prettier"), "junction");
}
