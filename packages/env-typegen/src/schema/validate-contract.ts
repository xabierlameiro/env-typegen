import type { EnvVarType } from "../parser/types.js";
import { matchesType } from "../value-rules.js";
import type { EnvContract, EnvContractEntry } from "./schema-model.js";

const TYPES: readonly EnvVarType[] = [
  ...(["string", "number", "boolean", "url"] as const),
  ...(["email", "semver", "json", "unknown"] as const),
];
const FIELDS = new Set([
  ...["name", "expectedType", "required", "default", "enumValues"],
  ...["constraints", "runtime", "isSecret", "description"],
]);
const RUNTIMES = ["server", "client", "edge"];

const SECRET_NAME_RE = /(SECRET|TOKEN|PASSWORD|PRIVATE|API_KEY|ACCESS_KEY)/i;

/** What the contract says or, when it says nothing, what the name suggests. */
export function isSecret(entry: Pick<EnvContractEntry, "name" | "isSecret">): boolean {
  return entry.isSecret ?? SECRET_NAME_RE.test(entry.name);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isTextList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string" && item !== "");
}

/** Throws unless `value` has the outer shape of a contract. */
export function assertContractShape(value: unknown, origin: string): asserts value is EnvContract {
  if (isRecord(value) && Array.isArray(value.vars)) return;
  if (isRecord(value) && "variables" in value) {
    throw new Error(
      `${origin} uses the \`variables\` format, which was removed in 0.4.0. Export ` +
        "`defineContract({ vars: [...] })` with one entry per variable: " +
        '`PORT: { expected: { type: "number" }, required: true }` becomes ' +
        '`{ name: "PORT", expectedType: "number", required: true }`.',
    );
  }
  throw new Error(
    `${origin} is not a contract. Its default export has to be \`defineContract({ vars: [...] })\`.`,
  );
}

/** Tells whether a non-empty value follows every rule of its variable. */
export function acceptsValue(entry: EnvContractEntry, value: string): boolean {
  if (entry.enumValues !== undefined) return entry.enumValues.includes(value);
  if (!matchesType(entry.expectedType, value)) return false;
  if (entry.expectedType !== "number") return true;
  const { min = -Infinity, max = Infinity } = entry.constraints ?? {};
  return Number(value) >= min && Number(value) <= max;
}

function unknownKeys(value: Record<string, unknown>, known: ReadonlySet<string>): string[] {
  return Object.keys(value).filter((key) => !known.has(key));
}

function constraintErrors(entry: Record<string, unknown>): string[] {
  const { constraints, expectedType } = entry;
  if (constraints === undefined) return [];
  if (!isRecord(constraints)) return ["constraints: expected an object with min or max"];
  const errors = unknownKeys(constraints, new Set(["min", "max"])).map(
    (key) => `constraints.${key}: is not a known field`,
  );
  if (expectedType !== "number") errors.push('constraints: only apply to expectedType "number"');
  for (const key of ["min", "max"]) {
    if (constraints[key] !== undefined && !Number.isFinite(constraints[key])) {
      errors.push(`constraints.${key}: expected a number`);
    }
  }
  if (Number(constraints.min) > Number(constraints.max)) {
    errors.push("constraints: min is greater than max");
  }
  return errors;
}

function fieldErrors(entry: Record<string, unknown>): string[] {
  const errors = unknownKeys(entry, FIELDS).map((key) => `${key}: is not a known field`);
  const expect = (isValid: boolean, message: string): void => {
    if (!isValid) errors.push(message);
  };
  const isOptionalOf = (field: string, type: string): boolean =>
    entry[field] === undefined || typeof entry[field] === type;

  expect(
    (TYPES as readonly unknown[]).includes(entry.expectedType),
    `expectedType: expected one of ${TYPES.join(", ")}`,
  );
  expect(typeof entry.required === "boolean", "required: expected true or false");
  expect(
    entry.enumValues === undefined || (isTextList(entry.enumValues) && entry.enumValues.length > 0),
    "enumValues: expected a list of non-empty texts",
  );
  expect(
    entry.runtime === undefined || RUNTIMES.includes(entry.runtime as string),
    `runtime: expected one of ${RUNTIMES.join(", ")}`,
  );
  expect(isOptionalOf("isSecret", "boolean"), "isSecret: expected true or false");
  expect(isOptionalOf("description", "string"), "description: expected a text");
  expect(isOptionalOf("default", "string"), "default: expected a text, as in an env file");
  return [...errors, ...constraintErrors(entry)];
}

/** Never includes the value, which can be a secret that should not be there. */
function defaultErrors(entry: EnvContractEntry): string[] {
  if (entry.default === undefined) return [];
  const errors: string[] = [];
  if (entry.isSecret === true) errors.push("default: a secret cannot have one");
  const isText = entry.enumValues === undefined && matchesType(entry.expectedType, "");
  if (!(entry.default === "" ? isText : acceptsValue(entry, entry.default))) {
    errors.push("default: does not follow the rules of the variable");
  }
  return errors;
}

/**
 * Checks a whole contract. Throws one error with every problem, and returns the warnings.
 */
export function validateContract(value: unknown, origin: string): string[] {
  assertContractShape(value, origin);
  const errors: string[] = [];
  const warnings: string[] = [];
  const names = new Set<string>();

  for (const [index, entry] of (value.vars as unknown[]).entries()) {
    if (!isRecord(entry)) {
      errors.push(`vars[${index}]: expected an object`);
      continue;
    }
    const { name } = entry;
    const hasName = typeof name === "string" && name !== "";
    const label = hasName ? name : `vars[${index}]`;
    if (!hasName) errors.push(`${label}: name: expected a text`);
    else if (names.has(name)) errors.push(`${label}: name: is declared more than once`);
    else names.add(name);

    const ofFields = fieldErrors(entry);
    const typed = entry as EnvContractEntry;
    const all = ofFields.length > 0 ? ofFields : defaultErrors(typed);
    errors.push(...all.map((message) => `${label}: ${message}`));
    if (all.length === 0 && hasName && typed.default !== undefined && isSecret(typed)) {
      warnings.push(
        `${label} looks like a secret and has a default. Set \`isSecret: false\` if it is not one.`,
      );
    }
  }

  if (errors.length > 0) {
    throw new Error(
      [`Invalid contract in ${origin}:`, ...errors.map((e) => `  - ${e}`)].join("\n"),
    );
  }
  return warnings;
}
