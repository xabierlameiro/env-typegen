import { readFileSync } from "node:fs";

import type { InferenceRule } from "../inferrer/rules.js";
import { inferType } from "../inferrer/type-inferrer.js";
import { type CommentAnnotations, type CommentLine, parseCommentLines } from "./comment-parser.js";
import { type DeclarationToken, tokenizeEnv } from "./env-tokenizer.js";
import type { ParsedEnvFile, ParsedEnvVar, ParsedEnvWarning } from "./types.js";

export { inferType } from "../inferrer/type-inferrer.js";

/** Options forwarded to the type-inference step during parsing. */
type ParseOptions = {
  /** Additional inference rules to evaluate before the built-in rules. */
  inferenceRules?: InferenceRule[];
};

/**
 * Matches a section header comment of the form:
 * `# --- SectionName ---` or `# === SectionName ===`
 *
 * `\S+(?:\s+\S+)*` replaces `.+?` so that the non-whitespace word tokens
 * cannot overlap with the surrounding `\s+` groups, eliminating the
 * super-linear backtracking that `.+?` combined with `\s+` can trigger.
 */
const SECTION_HEADER_RE = /^#\s+[-=]{3,}\s+(\S+(?:\s+\S+)*)\s+[-=]{3,}\s*$/;

/**
 * Builds a {@link ParsedEnvVar} from a matched env-var line.
 * Extracted from `parseEnvFileContent` to reduce cognitive complexity.
 */
function buildParsedVar(
  token: DeclarationToken,
  context: {
    annotations: CommentAnnotations;
    currentGroup: string | undefined;
    options: ParseOptions | undefined;
  },
): ParsedEnvVar {
  const { annotations, currentGroup, options } = context;
  // Capture once so TypeScript can narrow the type in the spread below.
  const extraRules = options?.inferenceRules;
  // The final value of a reference is unknown here, so its text says nothing about the type.
  const inferredType = token.hasReference
    ? "string"
    : inferType(token.key, token.value, ...(extraRules === undefined ? [] : [{ extraRules }]));
  const isRequired =
    annotations.isRequired || (annotations.isOptional !== true && token.value.length > 0);
  const isClientSide = token.key.startsWith("NEXT_PUBLIC_");

  const parsedVar: ParsedEnvVar = {
    key: token.key,
    rawValue: token.value,
    inferredType,
    isRequired,
    isOptional: !isRequired,
    isClientSide,
    lineNumber: token.line,
  };

  // Only set optional fields when they have a value (exactOptionalPropertyTypes)
  if (annotations.annotatedType !== undefined) {
    parsedVar.annotatedType = annotations.annotatedType;
  }
  if (annotations.description !== undefined) {
    parsedVar.description = annotations.description;
  }
  if (currentGroup !== undefined) {
    parsedVar.group = currentGroup;
  }
  if (annotations.enumValues !== undefined) {
    parsedVar.enumValues = annotations.enumValues;
  }
  if (annotations.constraints !== undefined) {
    parsedVar.constraints = annotations.constraints;
  }
  if (annotations.runtime !== undefined) {
    parsedVar.runtime = annotations.runtime;
  }
  if (annotations.isSecret !== undefined) {
    parsedVar.isSecret = annotations.isSecret;
  }

  return parsedVar;
}

/**
 * Deduplicate parsed variables with last-wins semantics (mirrors dotenv
 * behaviour). Returns both the deduplicated list and any
 * `ENV_DUPLICATE_KEY` warnings for callers to surface to the user.
 *
 * Extracted from `parseEnvFileContent` to reduce its cognitive complexity.
 */
function deduplicateVars(vars: ParsedEnvVar[]): {
  deduped: ParsedEnvVar[];
  warnings: ParsedEnvWarning[];
} {
  const seenKeys = new Set<string>();
  const deduped: ParsedEnvVar[] = [];
  const warnings: ParsedEnvWarning[] = [];
  for (let i = vars.length - 1; i >= 0; i--) {
    const variable = vars[i];
    if (variable === undefined) continue;
    if (seenKeys.has(variable.key)) {
      // This earlier occurrence is discarded (last-wins) — emit a warning.
      warnings.push({
        code: "ENV_DUPLICATE_KEY",
        message: `Duplicate key "${variable.key}" at line ${variable.lineNumber} — last occurrence wins.`,
        line: variable.lineNumber,
        key: variable.key,
      });
    } else {
      seenKeys.add(variable.key);
      deduped.unshift(variable);
    }
  }
  return { deduped, warnings };
}

/**
 * Parse the string content of a `.env.example` file into a `ParsedEnvFile`.
 *
 * Exposed separately from `parseEnvFile` to enable unit testing without
 * filesystem access.
 *
 * @param content  - Raw file content as a UTF-8 string
 * @param filePath - Used to populate `ParsedEnvFile.filePath` only
 * @param options  - Optional parse configuration (custom inference rules)
 */
export function parseEnvFileContent(
  content: string,
  filePath: string,
  options?: ParseOptions,
): ParsedEnvFile {
  const vars: ParsedEnvVar[] = [];
  const groups: string[] = [];
  const warnings: ParsedEnvWarning[] = [];

  let currentGroup: string | undefined;
  let commentBlock: CommentLine[] = [];

  for (const token of tokenizeEnv(content)) {
    if (token.kind === "comment") {
      const groupName = SECTION_HEADER_RE.exec(token.text)?.[1];
      if (groupName === undefined) {
        commentBlock.push(token);
        continue;
      }
      currentGroup = groupName;
      if (!groups.includes(groupName)) groups.push(groupName);
    } else if (token.kind === "unparsed") {
      // The line is not quoted in the message: it can hold a secret.
      warnings.push({
        code: "ENV_UNPARSED_LINE",
        message: `Line ${token.line} is not a comment or a KEY=VALUE declaration and was ignored.`,
        line: token.line,
      });
    } else if (token.kind === "declaration") {
      const { key, line } = token;
      if (token.isUnterminated) {
        warnings.push({
          code: "ENV_UNPARSED_LINE",
          message: `The value of "${key}" at line ${line} opens a quote that is never closed.`,
          line,
          key,
        });
      }
      if (token.hasTrailingText) {
        warnings.push({
          code: "ENV_UNPARSED_LINE",
          message: `The value of "${key}" at line ${line} has text after its closing quote, which was ignored. Use another type of quote if the value contains quotes.`,
          line,
          key,
        });
      }
      const { annotations, issues } = parseCommentLines(commentBlock);
      warnings.push(
        ...issues.map((issue) => ({ code: "ENV_INVALID_ANNOTATION" as const, ...issue, key })),
      );
      const parsedVar = buildParsedVar(token, { annotations, currentGroup, options });
      if (
        parsedVar.constraints !== undefined &&
        (parsedVar.annotatedType ?? parsedVar.inferredType) !== "number"
      ) {
        warnings.push({
          code: "ENV_INVALID_ANNOTATION",
          message: `@min and @max of "${key}" at line ${line} are ignored because its type is not number. Add @type number.`,
          line,
          key,
        });
      }
      vars.push(parsedVar);
    }
    // A blank line, a section header or a declaration ends the comment block.
    commentBlock = [];
  }

  // BUG-06: deduplicate keys — last-wins mirrors dotenv behaviour and prevents
  // "Duplicate identifier" TypeScript errors in generated output.
  // See deduplicateVars() for ENV_DUPLICATE_KEY warning collection.
  const { deduped, warnings: duplicates } = deduplicateVars(vars);
  warnings.push(...duplicates);
  warnings.sort((left, right) => left.line - right.line);

  return {
    filePath,
    vars: deduped,
    groups,
    ...(warnings.length > 0 && { warnings }),
  };
}

/**
 * Read and parse a `.env.example` file from disk.
 *
 * @param filePath - Absolute or relative path to the file
 */
export function parseEnvFile(filePath: string): ParsedEnvFile {
  const content = readFileSync(filePath, "utf8");
  return parseEnvFileContent(content, filePath);
}
