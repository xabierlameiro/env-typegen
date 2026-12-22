import type * as fsPromises from "node:fs/promises";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { writeOutput } from "../../src/utils/file.js";

const { accessMock, renameMock } = vi.hoisted(() => ({
  accessMock: vi.fn<() => Promise<void>>(),
  renameMock: vi.fn<() => Promise<void>>(),
}));

vi.mock("node:fs/promises", async (importOriginal) => ({
  ...(await importOriginal<typeof fsPromises>()),
  access: accessMock,
  rename: renameMock,
}));

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "dotenv-codegen-failure-"));
  await writeFile(path.join(dir, "output.ts"), "previous");
  accessMock.mockResolvedValue(undefined);
  renameMock.mockResolvedValue(undefined);
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe("writeOutput when it fails", () => {
  it.each([
    ["the disk", renameMock],
    ["the permissions of the file", accessMock],
  ])("should keep the previous file and leave nothing else: %s", async (_name, mock) => {
    mock.mockRejectedValue(new Error("no way"));
    await expect(writeOutput(path.join(dir, "output.ts"), "next")).rejects.toThrow("no way");
    expect(await readFile(path.join(dir, "output.ts"), "utf8")).toBe("previous");
    expect(await readdir(dir)).toEqual(["output.ts"]);
  });
});
