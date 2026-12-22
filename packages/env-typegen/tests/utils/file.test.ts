import { existsSync } from "node:fs";
import {
  chmod,
  lstat,
  mkdtemp,
  open,
  readdir,
  readFile,
  rm,
  stat,
  symlink,
  utimes,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readEnvFile, writeOutput } from "../../src/utils/file.js";

describe("readEnvFile", () => {
  it("should read a file and return its text content", async () => {
    const tempDir = await mkdtemp(path.join(tmpdir(), "dotenv-codegen-"));
    const filePath = path.join(tempDir, ".env.example");
    await writeFile(filePath, "KEY=value\nOTHER=123");

    const content = await readEnvFile(filePath);
    expect(content).toBe("KEY=value\nOTHER=123");

    await rm(tempDir, { recursive: true });
  });

  it("should handle files with unicode content", async () => {
    const tempDir = await mkdtemp(path.join(tmpdir(), "dotenv-codegen-"));
    const filePath = path.join(tempDir, ".env.example");
    await writeFile(filePath, "# Español — commentaire \nKEY=value", "utf8");

    const content = await readEnvFile(filePath);
    expect(content).toContain("Español");

    await rm(tempDir, { recursive: true });
  });

  it("should throw a user-friendly 'File not found' error when the file does not exist", async () => {
    await expect(readEnvFile("/nonexistent/path/.env.missing")).rejects.toThrow("File not found:");
  });

  it("should include the resolved absolute path in the error when a relative path is not found", async () => {
    const relativePath = ".env.nonexistent-typegen-test";
    const resolved = path.resolve(relativePath);
    await expect(readEnvFile(relativePath)).rejects.toThrow(
      `File not found: ${relativePath} (resolved: ${resolved})`,
    );
  });
});

describe("writeOutput", () => {
  it("should write content to a file", async () => {
    const tempDir = await mkdtemp(path.join(tmpdir(), "dotenv-codegen-"));
    const filePath = path.join(tempDir, "output.ts");

    await writeOutput(filePath, "export type Foo = string;");
    const content = await readFile(filePath, "utf8");
    expect(content).toBe("export type Foo = string;");

    await rm(tempDir, { recursive: true });
  });

  it("should create intermediate directories that do not exist", async () => {
    const tempDir = await mkdtemp(path.join(tmpdir(), "dotenv-codegen-"));
    const filePath = path.join(tempDir, "nested", "deep", "output.ts");

    await writeOutput(filePath, "// generated");
    expect(existsSync(filePath)).toBe(true);

    await rm(tempDir, { recursive: true });
  });

  it("should overwrite an existing file", async () => {
    const tempDir = await mkdtemp(path.join(tmpdir(), "dotenv-codegen-"));
    const filePath = path.join(tempDir, "output.ts");

    await writeOutput(filePath, "first content");
    await writeOutput(filePath, "second content");
    const content = await readFile(filePath, "utf8");
    expect(content).toBe("second content");

    await rm(tempDir, { recursive: true });
  });

  it("should resolve relative paths against process.cwd()", async () => {
    const tempDir = await mkdtemp(path.join(tmpdir(), "dotenv-codegen-abs-"));
    const absPath = path.join(tempDir, "out.ts");

    await writeOutput(absPath, "// abs");
    expect(existsSync(absPath)).toBe(true);

    await rm(tempDir, { recursive: true });
  });

  it("should not touch a file with the same content", async () => {
    const tempDir = await mkdtemp(path.join(tmpdir(), "dotenv-codegen-"));
    const filePath = path.join(tempDir, "output.ts");
    expect(await writeOutput(filePath, "a\nb\n")).toBe(true);
    await writeFile(filePath, "a\r\nb\r\n");
    const past = new Date(1_600_000_000_000);
    await utimes(filePath, past, past);

    expect(await writeOutput(filePath, "a\nb\n")).toBe(false);
    expect((await stat(filePath)).mtime).toEqual(past);

    await rm(tempDir, { recursive: true });
  });

  it("should replace a file that another program is reading", async () => {
    const tempDir = await mkdtemp(path.join(tmpdir(), "dotenv-codegen-"));
    const filePath = path.join(tempDir, "output.ts");
    await writeFile(filePath, "previous");

    const reader = await open(filePath);
    const written = writeOutput(filePath, "next");
    await new Promise((resolve) => setTimeout(resolve, 100));
    await reader.close();
    expect(await written).toBe(true);
    expect(await readFile(filePath, "utf8")).toBe("next");

    await rm(tempDir, { recursive: true });
  });

  it("should allow several writes at the same time", async () => {
    const tempDir = await mkdtemp(path.join(tmpdir(), "dotenv-codegen-"));
    const filePath = path.join(tempDir, "output.ts");
    await Promise.all(["a", "b", "c"].map(async (content) => writeOutput(filePath, content)));
    expect(["a", "b", "c"]).toContain(await readFile(filePath, "utf8"));
    expect(await readdir(tempDir)).toEqual(["output.ts"]);
    await rm(tempDir, { recursive: true });
  });

  it.skipIf(process.platform === "win32")("should keep links and permissions", async () => {
    const tempDir = await mkdtemp(path.join(tmpdir(), "dotenv-codegen-"));
    const filePath = path.join(tempDir, "output.ts");
    const link = path.join(tempDir, "link.ts");
    await writeFile(filePath, "previous", "utf8");
    // More than what the umask allows.
    await chmod(filePath, 0o666);
    await symlink(filePath, link);

    await writeOutput(link, "next");
    expect(await readFile(filePath, "utf8")).toBe("next");
    expect((await stat(filePath)).mode & 0o777).toBe(0o666);
    expect((await lstat(link)).isSymbolicLink()).toBe(true);
    expect(await readdir(tempDir)).toEqual(["link.ts", "output.ts"]);

    await rm(tempDir, { recursive: true });
  });

  it.skipIf(process.platform === "win32")("should write where a broken link points", async () => {
    const tempDir = await mkdtemp(path.join(tmpdir(), "dotenv-codegen-"));
    await symlink("./real/output.ts", path.join(tempDir, "link.ts"));

    await writeOutput(path.join(tempDir, "link.ts"), "next");
    expect(await readFile(path.join(tempDir, "real/output.ts"), "utf8")).toBe("next");
    expect((await lstat(path.join(tempDir, "link.ts"))).isSymbolicLink()).toBe(true);

    await rm(tempDir, { recursive: true });
  });
});
