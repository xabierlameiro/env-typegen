import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import type { JsonMode } from "./commands.js";
import { relativePath } from "./utils/relative-path.js";

export type Reporter = "text" | "github";

/** How a command prints its report. */
export type OutputOptions = {
  jsonMode: JsonMode;
  reporter?: Reporter;
  outputFile?: string;
  /** Directory that the files of the annotations are relative to. */
  cwd?: string;
};

/** A problem as GitHub Actions shows it next to a line. Never has a value. */
export type Annotation = {
  severity: "error" | "warning";
  title: string;
  message: string;
  file?: string | undefined;
  line?: number | undefined;
};

/** Reads `--reporter`, `--json` and `--output-file`, which every report shares. */
export function readOutputOptions(
  values: { reporter?: string | undefined; "output-file"?: string | undefined },
  jsonMode: JsonMode,
  cwd: string,
): OutputOptions {
  const { reporter = "text", "output-file": outputFile } = values;
  if (reporter !== "text" && reporter !== "github") {
    throw new Error(`Unknown reporter: ${reporter}. Valid: text, github`);
  }
  return {
    jsonMode,
    reporter,
    cwd,
    ...(outputFile !== undefined && { outputFile: path.resolve(cwd, outputFile) }),
  };
}

export function toJson(report: unknown, mode: JsonMode): string {
  return `${mode === "pretty" ? JSON.stringify(report, null, 2) : JSON.stringify(report)}\n`;
}

function escapeData(text: string): string {
  return text.replaceAll("%", "%25").replaceAll("\r", "%0D").replaceAll("\n", "%0A");
}

function escapeProperty(text: string): string {
  return escapeData(text).replaceAll(":", "%3A").replaceAll(",", "%2C");
}

/** One workflow command. GitHub needs the file relative to the root of the repository. */
export function toWorkflowCommand(annotation: Annotation, cwd: string): string {
  const { severity, title, message, file, line } = annotation;
  const root = process.env.GITHUB_WORKSPACE ?? cwd;
  const properties = {
    ...(file !== undefined && {
      file: relativePath(root, path.resolve(cwd, file)),
    }),
    ...(line !== undefined && { line: String(line) }),
    title,
  };
  const list = Object.entries(properties).map(([key, value]) => `${key}=${escapeProperty(value)}`);
  return `::${severity} ${list.join(",")}::${escapeData(message)}`;
}

/** Prints a report to stdout, and writes it as JSON when a file was given. */
export async function emitReport(
  report: unknown,
  formats: { text: () => string; summary: () => string; annotations: () => Annotation[] },
  options: OutputOptions,
): Promise<void> {
  const { jsonMode, reporter, outputFile, cwd = process.cwd() } = options;
  if (outputFile !== undefined) {
    await mkdir(path.dirname(outputFile), { recursive: true });
    await writeFile(outputFile, toJson(report, "pretty"), "utf8");
  }
  if (jsonMode !== "off") {
    process.stdout.write(toJson(report, jsonMode));
  } else if (reporter === "github") {
    const lines = formats.annotations().map((item) => toWorkflowCommand(item, cwd));
    process.stdout.write(`${[...lines, formats.summary()].join("\n")}\n`);
  } else {
    process.stdout.write(formats.text());
  }
}
