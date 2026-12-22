import { emitReport, type OutputOptions } from "../output.js";
import type { ValidationIssue, ValidationReport } from "./types.js";

function formatIssue(issue: ValidationIssue): string {
  const expected = issue.expected === undefined ? "" : ` expected=${issue.expected.type}`;
  const received = issue.receivedType === undefined ? "" : ` received=${issue.receivedType}`;
  return `${issue.severity.toUpperCase()} [${issue.code}] ${issue.environment}:${issue.key} ${issue.message}${expected}${received}`;
}

function formatStatus({ status, summary }: ValidationReport): string {
  return `Status: ${status.toUpperCase()} (errors=${summary.errors}, warnings=${summary.warnings}, total=${summary.total})`;
}

function formatHumanReport(report: ValidationReport): string {
  const lines = [formatStatus(report)];
  if (report.issues.length > 0) {
    lines.push("", "Issues:", ...report.issues.map((issue) => `- ${formatIssue(issue)}`));
  }
  if (report.recommendations !== undefined && report.recommendations.length > 0) {
    lines.push("", "Recommendations:", ...report.recommendations.map((item) => `- ${item}`));
  }
  return `${lines.join("\n")}\n`;
}

export async function emitValidationReport({
  report,
  ...options
}: OutputOptions & { report: ValidationReport }): Promise<void> {
  await emitReport(
    report,
    {
      text: () => formatHumanReport(report),
      summary: () => formatStatus(report),
      annotations: () =>
        report.issues.map(({ severity, code, message, environment, file, line }) => ({
          severity,
          title: code,
          message: file === undefined ? `${environment}: ${message}` : message,
          file,
          line,
        })),
    },
    options,
  );
}
