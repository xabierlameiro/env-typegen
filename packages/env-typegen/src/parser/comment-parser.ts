import type { EnvVarType } from "./types.js";

/**
 * Structured annotations extracted from a JSDoc-style comment block
 * that precedes an env var declaration.
 *
 * @example
 * ```
 * # @description PostgreSQL connection string
 * # @required
 * # @type string
 * DATABASE_URL=
 * ```
 */
export type CommentAnnotations = {
  /** Type explicitly declared with `@type` in the comment block */
  annotatedType?: EnvVarType;

  /** Description from `@description` or the first free-form comment line */
  description?: string;

  /** true when the `@required` annotation is present in the comment block */
  isRequired: boolean;

  /** true when the `@optional` annotation is present and `@required` is not */
  isOptional?: boolean;

  /** Allowed literal values from a `@enum` annotation (comma-separated list) */
  enumValues?: string[];

  /** Numeric range constraints from `@min` and/or `@max` annotations */
  constraints?: { min?: number; max?: number };

  /** Runtime scope from a `@runtime` annotation (`server` | `client` | `edge`) */
  runtime?: "server" | "client" | "edge";

  /** true when the `@secret` annotation is present — value must never appear in reports */
  isSecret?: boolean;
};

const VALID_ENV_VAR_TYPES = new Set<string>([
  "string",
  "number",
  "boolean",
  "url",
  "email",
  "semver",
  "json",
  "unknown",
]);

function isEnvVarType(value: string): value is EnvVarType {
  return VALID_ENV_VAR_TYPES.has(value);
}

/** A comment line and its position in the env file. */
export type CommentLine = { text: string; line: number };

/** An annotation that was ignored, and why. */
export type AnnotationIssue = { message: string; line: number };

/** Internal mutable accumulator used while processing annotation lines. */
type AnnotationState = {
  isRequired: boolean;
  isOptional?: boolean;
  annotatedType?: EnvVarType;
  description?: string;
  enumValues?: string[];
  minConstraint?: number;
  maxConstraint?: number;
  runtime?: "server" | "client" | "edge";
  isSecret?: boolean;
};

/** Applies one annotation. Returns what was expected when the argument is not valid. */
type AnnotationHandler = (state: AnnotationState, argument: string) => string | undefined;

function parseNumber(argument: string): number | undefined {
  const value = Number(argument);
  return argument.length > 0 && Number.isFinite(value) ? value : undefined;
}

const ANNOTATION_HANDLERS: Readonly<Record<string, AnnotationHandler>> = {
  required: (state, argument) => {
    if (argument.length > 0) return "no argument";
    state.isRequired = true;
    return undefined;
  },
  optional: (state, argument) => {
    if (argument.length > 0) return "no argument";
    state.isOptional = true;
    return undefined;
  },
  secret: (state, argument) => {
    if (argument.length > 0) return "no argument";
    state.isSecret = true;
    return undefined;
  },
  description: (state, argument) => {
    if (argument.length === 0) return "a text";
    state.description = argument;
    return undefined;
  },
  type: (state, argument) => {
    if (!isEnvVarType(argument)) return `one of ${[...VALID_ENV_VAR_TYPES].join(", ")}`;
    state.annotatedType = argument;
    return undefined;
  },
  enum: (state, argument) => {
    const values = argument
      .split(",")
      .map((value) => value.trim())
      .filter((value) => value.length > 0);
    if (values.length === 0) return "a comma-separated list";
    state.enumValues = values;
    return undefined;
  },
  min: (state, argument) => {
    const value = parseNumber(argument);
    if (value === undefined) return "a number";
    state.minConstraint = value;
    return undefined;
  },
  max: (state, argument) => {
    const value = parseNumber(argument);
    if (value === undefined) return "a number";
    state.maxConstraint = value;
    return undefined;
  },
  runtime: (state, argument) => {
    if (argument !== "server" && argument !== "client" && argument !== "edge") {
      return "one of server, client, edge";
    }
    state.runtime = argument;
    return undefined;
  },
};

const ANNOTATION_RE = /^@(\w+)(?!\S)/;

/** Processes one comment without its `#`. Returns a message when an annotation is ignored. */
function processComment(state: AnnotationState, content: string): string | undefined {
  if (!content.startsWith("@")) {
    // The first free-form line is the fallback description.
    if (content.length > 0) state.description ??= content;
    return undefined;
  }
  const match = ANNOTATION_RE.exec(content);
  const name = match?.[1] ?? "";
  const handler = Object.hasOwn(ANNOTATION_HANDLERS, name) ? ANNOTATION_HANDLERS[name] : undefined;
  if (handler === undefined) {
    const known = Object.keys(ANNOTATION_HANDLERS)
      .map((item) => `@${item}`)
      .join(", ");
    return `Unknown annotation${name === "" ? "" : ` @${name}`}. Valid: ${known}.`;
  }
  const expected = handler(state, content.slice(name.length + 1).trim());
  return expected === undefined
    ? undefined
    : `Invalid argument for @${name}: expected ${expected}.`;
}

/**
 * Parse a block of consecutive comment lines (each starting with `#`) and
 * extract JSDoc-style annotations.
 *
 * Recognised annotations:
 * - `@description <text>` — sets the variable description
 * - `@required`           — marks the variable as required regardless of value
 * - `@optional`           — marks the variable as optional even with an example value
 * - `@type <EnvVarType>`  — overrides the inferred type
 * - `@enum val1,val2,...` — declares allowed literal values (comma-separated)
 * - `@min <number>`       — declares a numeric minimum constraint
 * - `@max <number>`       — declares a numeric maximum constraint
 * - `@runtime <scope>`    — declares runtime scope: `server` | `client` | `edge`
 * - `@secret`             — marks the value as sensitive (never logged or reported)
 *
 * Non-annotation comment lines act as a fallback description when no
 * `@description` annotation is present (first non-empty line wins).
 *
 * @param lines - Raw comment lines from the .env file, e.g. `["# @required"]`
 */
export function parseCommentBlock(lines: readonly string[]): CommentAnnotations {
  return parseCommentLines(lines.map((text, index) => ({ text, line: index + 1 }))).annotations;
}

/** Same as {@link parseCommentBlock}, and also reports the annotations that were ignored. */
export function parseCommentLines(lines: readonly CommentLine[]): {
  annotations: CommentAnnotations;
  issues: AnnotationIssue[];
} {
  const state: AnnotationState = { isRequired: false };
  const issues: AnnotationIssue[] = [];

  for (const { text, line } of lines) {
    const message = processComment(state, text.replace(/^#\s*/, "").trim());
    if (message !== undefined) issues.push({ message: `Line ${line}: ${message}`, line });
  }

  if (state.isRequired && state.isOptional === true) {
    delete state.isOptional;
    const line = lines.at(-1)?.line ?? 1;
    issues.push({
      message: `Line ${line}: @required and @optional are both present. @required applies.`,
      line,
    });
  }

  let constraints: { min?: number; max?: number } | undefined;
  if (state.minConstraint !== undefined || state.maxConstraint !== undefined) {
    constraints = {};
    if (state.minConstraint !== undefined) constraints.min = state.minConstraint;
    if (state.maxConstraint !== undefined) constraints.max = state.maxConstraint;
  }

  const result: CommentAnnotations = { isRequired: state.isRequired };
  if (state.isOptional !== undefined) result.isOptional = state.isOptional;
  if (state.annotatedType !== undefined) result.annotatedType = state.annotatedType;
  if (state.description !== undefined) result.description = state.description;
  if (state.enumValues !== undefined) result.enumValues = state.enumValues;
  if (constraints !== undefined) result.constraints = constraints;
  if (state.runtime !== undefined) result.runtime = state.runtime;
  if (state.isSecret !== undefined) result.isSecret = state.isSecret;
  return { annotations: result, issues };
}
