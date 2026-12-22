/** The command ran and found a problem in the variables: exit code 1. Any other error is 2. */
export class ProblemError extends Error {}

/** Exit codes of every command. */
export const EXIT = { ok: 0, problems: 1, failure: 2 } as const;

/** A file that the options name does not exist. */
export class MissingFileError extends Error {
  readonly filePath: string;

  constructor(label: string, filePath: string) {
    super(`${label} not found: ${filePath}`);
    this.filePath = filePath;
  }
}
