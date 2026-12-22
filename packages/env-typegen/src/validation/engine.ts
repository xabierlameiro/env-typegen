import { REFERENCE_RE } from "../parser/env-tokenizer.js";
import type { EnvVarType } from "../parser/types.js";
import type { EnvContract, EnvContractEntry } from "../schema/schema-model.js";
import { acceptsValue, isSecret, validateContract } from "../schema/validate-contract.js";
import { matchesType } from "../value-rules.js";
import type {
  Expected,
  IssueCode,
  IssueSeverity,
  IssueType,
  ValidationIssue,
  ValidationReport,
} from "./types.js";

/** An environment to validate. */
export type EnvSource = {
  /** Name shown in the report. */
  environment: string;
  values: Readonly<Record<string, string | undefined>>;
  /**
   * - `file`: the framework may still expand its `${NAME}` references.
   * - `cloud`: final values that somebody declared.
   * - `process`: final values, mixed with others that the contract does not have to know.
   */
  kind: "file" | "cloud" | "process";
  /** Variables that are secret whatever the contract says. */
  secrets?: ReadonlySet<string>;
  /** The env file, when there is only one. */
  file?: string;
  /** Where each variable is set. */
  locations?: ReadonlyMap<string, { file: string; line: number }>;
};

type ReportOptions = { debugValues: boolean };

/** Types to try, from the most to the least specific. */
const DETECTABLE_TYPES: readonly EnvVarType[] = [
  ...(["boolean", "number", "semver", "url", "email", "json"] as const),
];

function detectType(value: string): EnvVarType {
  return DETECTABLE_TYPES.find((type) => matchesType(type, value)) ?? "string";
}

function toExpected({ expectedType, enumValues, constraints }: EnvContractEntry): Expected {
  if (enumValues !== undefined) return { type: "enum", values: enumValues };
  return { type: expectedType, ...(expectedType === "number" && constraints) };
}

function readValue({ values }: EnvSource, name: string): string | undefined {
  // An empty value counts as missing, as in the generated schemas.
  const value = Object.hasOwn(values, name) ? values[name] : undefined;
  return value === "" ? undefined : value;
}

type Finding = {
  type: IssueType;
  severity?: IssueSeverity;
  message: string;
  receivedType?: string;
};

function checkValue(entry: EnvContractEntry, value: string, source: EnvSource): Finding[] {
  const { name, expectedType, enumValues } = entry;
  const findings: Finding[] = [];
  const isPlainText =
    enumValues === undefined && (expectedType === "string" || expectedType === "unknown");

  if (source.kind === "file" && !isPlainText && REFERENCE_RE.test(value)) {
    findings.push({
      type: "unresolved_reference",
      severity: "warning",
      message: `Variable ${name} contains a reference. Its final value was not checked.`,
    });
  } else if (!acceptsValue(entry, value)) {
    const isWrongType = enumValues === undefined && !matchesType(expectedType, value);
    findings.push({
      type: isWrongType ? "invalid_type" : "invalid_value",
      message: `Variable ${name} has an invalid ${isWrongType ? "type" : "value"}.`,
      receivedType: detectType(value),
    });
  }
  if (isSecret(entry) && (entry.runtime === "client" || name.startsWith("NEXT_PUBLIC_"))) {
    findings.push({
      type: "secret_exposed",
      message: `Secret variable ${name} is marked as client-side.`,
    });
  }
  return findings;
}

function checkEntry(entry: EnvContractEntry, source: EnvSource): Finding[] {
  const value = readValue(source, entry.name);
  if (value !== undefined) return checkValue(entry, value, source);
  if (!entry.required || entry.default !== undefined) return [];
  return [{ type: "missing", message: `Required variable ${entry.name} is missing.` }];
}

function toIssue(
  finding: Finding,
  entry: Pick<EnvContractEntry, "name" | "isSecret">,
  context: { source: EnvSource; options: ReportOptions; expected?: Expected },
): ValidationIssue {
  const { source, options, expected } = context;
  const canShow =
    options.debugValues && !isSecret(entry) && source.secrets?.has(entry.name) !== true;
  return {
    code: `ENV_${finding.type.toUpperCase()}` as IssueCode,
    type: finding.type,
    severity: finding.severity ?? "error",
    key: entry.name,
    environment: source.environment,
    message: finding.message,
    value: canShow ? (readValue(source, entry.name) ?? null) : null,
    ...(expected !== undefined && { expected }),
    ...(finding.receivedType !== undefined && { receivedType: finding.receivedType }),
    ...(source.file !== undefined && { file: source.file }),
    ...source.locations?.get(entry.name),
  };
}

function validateSource(
  contract: EnvContract,
  source: EnvSource,
  options: ReportOptions,
): ValidationIssue[] {
  const issues = contract.vars.flatMap((entry) =>
    checkEntry(entry, source).map((finding) =>
      toIssue(finding, entry, { source, options, expected: toExpected(entry) }),
    ),
  );
  if (source.kind === "process") return issues;

  const declared = new Set(contract.vars.map(({ name }) => name));
  const extras = Object.keys(source.values).filter((name) => !declared.has(name));
  return [
    ...issues,
    ...extras.map((name) =>
      toIssue(
        {
          type: "extra",
          severity: "warning",
          message: `Variable ${name} is not defined in the contract.`,
        },
        { name },
        { source, options },
      ),
    ),
  ];
}

/** Validates every environment against the same contract, which has to be valid. */
export function validateSources(
  contract: EnvContract,
  sources: readonly EnvSource[],
  options: ReportOptions & { name: string },
): ValidationReport {
  const issues = sources.flatMap((source) => validateSource(contract, source, options));
  const errors = issues.filter(({ severity }) => severity === "error").length;
  return {
    schemaVersion: 1,
    status: errors > 0 ? "fail" : "ok",
    summary: { errors, warnings: issues.length - errors, total: issues.length },
    issues,
    meta: { env: options.name, timestamp: new Date().toISOString() },
  };
}

export type ValidateEnvOptions = {
  /**
   * `process` (default) when the values are final, such as `process.env`. `file` when they
   * come from an env file: undeclared variables and `${NAME}` references are warnings.
   */
  source?: "process" | "file";
  /** Name of the environment in the report. Defaults to `source`. */
  environment?: string;
  /** Include the values that are not secret in the issues. */
  debugValues?: boolean;
};

/**
 * Validates values against a contract, with the same result as `check --json`. Throws only
 * when the contract is not valid.
 */
export function validateEnv(
  contract: EnvContract,
  values: Readonly<Record<string, string | undefined>>,
  options: ValidateEnvOptions = {},
): ValidationReport {
  const { source: kind = "process", debugValues = false } = options;
  const environment = options.environment ?? kind;
  validateContract(contract, "the contract");
  return validateSources(contract, [{ environment, values, kind }], {
    name: environment,
    debugValues,
  });
}
