import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

import { loadEnvSource } from "../../src/validation/env-source.js";

describe("loadEnvSource", () => {
  it("should read values like the parser and warn about ignored lines", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "dotenv-codegen-env-source-"));
    const filePath = path.join(dir, ".env");
    await writeFile(
      filePath,
      "# comment\nexport API_URL=\"https://example.com\"\n# @secret\nFLAG='true'\nPORT=3000\nINVALID LINE\n",
    );
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    expect(await loadEnvSource(filePath)).toEqual({
      values: { API_URL: "https://example.com", FLAG: "true", PORT: "3000" },
      secrets: new Set(["FLAG"]),
      lines: new Map([
        ["API_URL", 2],
        ["FLAG", 4],
        ["PORT", 5],
      ]),
    });
    expect(String(warnSpy.mock.calls[0]?.[0])).toContain("ENV_UNPARSED_LINE");
    warnSpy.mockRestore();
  });

  it("should name a file that does not exist", async () => {
    await expect(loadEnvSource("/nowhere/.env.prodution")).rejects.toThrow(
      "File not found: /nowhere/.env.prodution",
    );
  });
});
