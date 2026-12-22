import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import {
  access,
  chmod,
  mkdir,
  readFile,
  readlink,
  realpath,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { setTimeout } from "node:timers/promises";

/**
 * Reads a .env file from `filePath` and returns its full text content.
 * Throws a user-friendly error when the file does not exist (instead of exposing
 * the raw `ENOENT: no such file or directory, open '/internal/path'` Node message).
 */
export async function readEnvFile(filePath: string): Promise<string> {
  const resolved = path.resolve(filePath);
  try {
    return await readFile(resolved, "utf8");
  } catch (err) {
    if (err instanceof Error && (err as NodeJS.ErrnoException).code === "ENOENT") {
      const displayPath = path.isAbsolute(filePath)
        ? filePath
        : `${filePath} (resolved: ${resolved})`;
      throw new Error(`File not found: ${displayPath}`);
    }
    throw err;
  }
}

export async function readIfExists(filePath: string): Promise<string | undefined> {
  try {
    return await readFile(filePath, "utf8");
  } catch (err) {
    if (err instanceof Error && (err as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw err;
  }
}

/** Git can check out a file with other line endings, which is not a change. */
export function hasSameContent(left: string, right: string): boolean {
  return left.replaceAll("\r\n", "\n") === right.replaceAll("\r\n", "\n");
}

/** The file that a link points to, even if it does not exist yet. */
async function followLinks(filePath: string): Promise<string> {
  try {
    return await realpath(filePath);
  } catch {
    const link = await readlink(filePath).catch(() => undefined);
    return link === undefined ? filePath : followLinks(path.resolve(path.dirname(filePath), link));
  }
}

const IN_USE_CODES = new Set(["EACCES", "EBUSY", "EPERM"]);

/**
 * Windows does not replace a file while another program reads it, such as an editor or a
 * development server. They take milliseconds, so it is tried again for about a second.
 */
async function replaceFile(source: string, target: string): Promise<void> {
  for (let delay = 10; ; delay *= 2) {
    try {
      await rename(source, target);
      return;
    } catch (err) {
      const isInUse = IN_USE_CODES.has((err as NodeJS.ErrnoException).code ?? "");
      if (process.platform !== "win32" || !isInUse || delay > 640) throw err;
      await setTimeout(delay);
    }
  }
}

/**
 * Writes `content` to `filePath`, creating its directories, and returns whether it had to. A file
 * with the same content is left as it is. The file is replaced in one step, so a failure never
 * leaves half of it.
 */
export async function writeOutput(filePath: string, content: string): Promise<boolean> {
  const current = await readIfExists(filePath);
  if (current !== undefined && hasSameContent(current, content)) return false;

  // Replacing a link would leave the file it points to outdated.
  const target = await followLinks(path.resolve(filePath));
  await mkdir(path.dirname(target), { recursive: true });
  // Replacing a file does not need permission to write it, so it is asked first.
  if (current !== undefined) await access(target, constants.W_OK);
  const temporary = `${target}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, content, "utf8");
    if (current !== undefined) await chmod(temporary, (await stat(target)).mode);
    await replaceFile(temporary, target);
  } catch (err) {
    await rm(temporary, { force: true });
    throw err;
  }
  return true;
}
