/** What the contract expects, as it appears in a report. */
export type Expected = {
  type: "string" | "number" | "boolean" | "enum" | "url" | "email" | "json" | "semver" | "unknown";
  min?: number;
  max?: number;
  values?: string[];
};

export type IssueType =
  | "missing"
  | "extra"
  | "invalid_type"
  | "invalid_value"
  | "secret_exposed"
  | "unresolved_reference";

export type IssueCode = `ENV_${Uppercase<IssueType>}`;

export type IssueSeverity = "error" | "warning";

export type ValidationIssue = {
  code: IssueCode;
  type: IssueType;
  severity: IssueSeverity;
  key: string;
  environment: string;
  message: string;
  expected?: Expected;
  receivedType?: string;
  /** Env file that sets the variable, relative to the current directory. */
  file?: string;
  /** Line of the variable in `file`, starting at 1. Not set when it is missing. */
  line?: number;
  value: string | null;
};

export type ValidationReport = {
  schemaVersion: 1;
  status: "ok" | "fail";
  summary: { errors: number; warnings: number; total: number };
  issues: ValidationIssue[];
  meta: { env: string; timestamp: string };
  recommendations?: string[];
};
