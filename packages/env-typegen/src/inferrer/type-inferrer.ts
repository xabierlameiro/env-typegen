import type { EnvVarType } from "../parser/types.js";
import type { InferenceRule } from "./rules.js";
import { matchesType } from "../value-rules.js";
import { inferenceRules } from "./rules.js";

type InferTypeOptions = {
  fallbackType?: EnvVarType;
  /**
   * Additional rules to check before the built-in rules.
   * Within extraRules, lower priority number = higher precedence.
   */
  extraRules?: InferenceRule[];
};

/** `0034600` and integers beyond 2^53 lose information as numbers: they are identifiers. */
function isLossyNumber(value: string): boolean {
  if (/^[+-]?0\d/.test(value)) return true;
  return /^[+-]?\d+$/.test(value) && !Number.isSafeInteger(Number(value));
}

/** A name such as `DEBUG` only suggests a type. The example value has to agree with it. */
function contradictsExample(type: EnvVarType, value: string): boolean {
  if (value.length === 0) return false;
  return !matchesType(type, value) || (type === "number" && isLossyNumber(value));
}

const sortedRules = [...inferenceRules].sort((left, right) => left.priority - right.priority);

export function inferType(key: string, value: string, options?: InferTypeOptions): EnvVarType {
  const extra = options?.extraRules;
  const customRule = [...(extra ?? [])]
    .sort((left, right) => left.priority - right.priority)
    .find((rule) => rule.match(key, value));
  if (customRule !== undefined) return customRule.type;

  for (const rule of sortedRules) {
    if (rule.match(key, value) && !contradictsExample(rule.type, value)) {
      return rule.type;
    }
  }

  return options?.fallbackType ?? "string";
}

export function inferTypesFromParsedVars(
  parsed: { vars: Array<{ key: string; rawValue: string }> },
  options?: InferTypeOptions,
): EnvVarType[] {
  return parsed.vars.map((item) => inferType(item.key, item.rawValue, options));
}
