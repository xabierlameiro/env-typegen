/** The command ran and found a problem in the variables: exit code 1. Any other error is 2. */
export class ProblemError extends Error {}

/** Exit codes of every command. */
export const EXIT = { ok: 0, problems: 1, failure: 2 } as const;
