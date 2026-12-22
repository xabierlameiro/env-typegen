import { vi } from "vitest";

import { main } from "../../src/cli.js";

export type CliResult = { code: number; stdout: string; stderr: string };

/** Runs the CLI in this process and returns its exit code and what it prints in each stream. */
export async function runInProcess(argv: string[], cwd: string): Promise<CliResult> {
  const stdout: string[] = [];
  const stderr: string[] = [];
  const spies = [
    vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
      stdout.push(String(chunk));
      return true;
    }),
    vi.spyOn(console, "log").mockImplementation((text) => void stdout.push(`${String(text)}\n`)),
    ...(["warn", "error"] as const).map((method) =>
      vi.spyOn(console, method).mockImplementation((text) => void stderr.push(`${String(text)}\n`)),
    ),
  ];
  try {
    const code = await main(argv, cwd);
    return { code, stdout: stdout.join(""), stderr: stderr.join("") };
  } finally {
    for (const spy of spies) spy.mockRestore();
  }
}
