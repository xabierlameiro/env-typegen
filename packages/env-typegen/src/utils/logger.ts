import { styleText } from "node:util";

// Messages go to stderr, so that stdout is only the result of the command.

type Color = "green" | "red" | "yellow";

/** Without colors when stderr is not a terminal or `NO_COLOR` is set. */
function paint(color: Color, text: string): string {
  return styleText(color, text, { stream: process.stderr });
}

/** Prints a plain informational message to stderr. */
export function log(message: string): void {
  console.error(message);
}

/** Prints a yellow ⚠ warning message to stderr. */
export function warn(message: string): void {
  console.warn(paint("yellow", `⚠ ${message}`));
}

/** Prints a red ✖ error message to stderr. */
export function error(message: string): void {
  console.error(paint("red", `✖ ${message}`));
}

/** Prints a green ✔ success message to stderr. */
export function success(message: string): void {
  console.error(paint("green", `✔ ${message}`));
}
