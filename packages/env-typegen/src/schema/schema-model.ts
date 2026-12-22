import type { EnvVarType } from "../parser/types.js";

/**
 * Runtime scope for an environment variable.
 * Controls which part of the application has access to the variable.
 *
 * - `"server"` — accessible only in server-side code (Node.js process)
 * - `"client"` — accessible in browser code (must be safe to expose publicly)
 * - `"edge"`   — accessible in Edge runtime (limited Node.js API surface)
 *
 * @public
 */
export type EnvVarRuntime = "server" | "client" | "edge";

/**
 * A single entry in the env contract: the canonical, authoritative declaration
 * for one environment variable.
 *
 * @public
 */
export type EnvContractEntry = {
  /** The environment variable name as it appears in the env file (e.g. `DATABASE_URL`). */
  name: string;
  /** The expected TypeScript type for this variable's runtime value. */
  expectedType: EnvVarType;
  /** Whether this variable must be present. Overrides inference-based required detection. */
  required: boolean;
  /**
   * Value used when the variable is missing or empty, as text. It wins over `required`, has to
   * follow the rules of the variable, and a secret cannot have one.
   */
  default?: string;
  /** Allowed literal values for `enum`-typed variables (e.g. `["development", "staging", "production"]`). */
  enumValues?: string[];
  /** Numeric range constraints for `number`-typed variables. */
  constraints?: { min?: number; max?: number };
  /** Where the variable is available. A secret with `client` is an error. */
  runtime?: EnvVarRuntime;
  /**
   * When true, no report includes the value, not even with `--debug-values`. When omitted, it
   * depends on the name: `STRIPE_SECRET_KEY` counts as a secret.
   */
  isSecret?: boolean;
  /** Human-readable description used in documentation generation and error messages. */
  description?: string;
};

/**
 * The full environment contract — a collection of all declared variables
 * and their expected shape.
 *
 * Create a contract file at `env.contract.mjs` and define this with `defineContract`.
 *
 * @public
 */
export type EnvContract = {
  /** All declared environment variable contracts, in declaration order. */
  vars: EnvContractEntry[];
};
