import type { EnvVarType } from "./parser/types.js";

/**
 * What a non-empty value has to look like for each type. The generators emit these same
 * expressions, so a value that passes here also passes in the generated code.
 *
 * Every quantifier runs over a character class that excludes the separator after it, so
 * none of them can backtrack super-linearly.
 */
export const NUMBER_RE = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
export const URL_RE = /^[a-z][a-z\d+.-]*:\/\/\S+$/i;
export const EMAIL_RE = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/;
export const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/;

/** The texts that `z.stringbool()` accepts, ignoring case. */
const BOOLEAN_TEXTS = new Set([
  ...["true", "1", "yes", "on", "y", "enabled"],
  ...["false", "0", "no", "off", "n", "disabled"],
]);

function isJsonObjectOrArray(value: string): boolean {
  try {
    const parsed: unknown = JSON.parse(value);
    return typeof parsed === "object" && parsed !== null;
  } catch {
    return false;
  }
}

/** Tells whether a non-empty value is valid for `type`. */
export function matchesType(type: EnvVarType, value: string): boolean {
  switch (type) {
    case "number":
      return NUMBER_RE.test(value) && Number.isFinite(Number(value));
    case "boolean":
      return BOOLEAN_TEXTS.has(value.toLowerCase());
    case "url":
      return URL_RE.test(value) && URL.canParse(value);
    case "email":
      return EMAIL_RE.test(value);
    case "semver":
      return SEMVER_RE.test(value);
    case "json":
      return isJsonObjectOrArray(value);
    case "string":
    case "unknown":
      return true;
  }
}
