/** Letters to add, remove, change or swap with the next one. */
function editDistance(left: string, right: string): number {
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  let beforePrevious: number[] = [];
  for (const [row, letter] of [...left].entries()) {
    const current = [row + 1];
    for (const [column, other] of [...right].entries()) {
      const isSwap = letter === right[column - 1] && left[row - 1] === other;
      current.push(
        Math.min(
          isSwap ? (beforePrevious[column - 1] ?? Infinity) + 1 : Infinity,
          (previous[column + 1] ?? 0) + 1,
          (current[column] ?? 0) + 1,
          (previous[column] ?? 0) + (letter === other ? 0 : 1),
        ),
      );
    }
    beforePrevious = previous;
    previous = current;
  }
  return previous.at(-1) ?? 0;
}

/** ` Did you mean …?` with the most similar candidate, or an empty text when none is close. */
export function suggest(name: string, candidates: readonly string[], prefix = ""): string {
  const [closest] = candidates
    .map((candidate) => ({ candidate, distance: editDistance(name.toLowerCase(), candidate) }))
    .filter(({ distance }) => distance <= 2 && distance < name.length / 2)
    .toSorted((left, right) => left.distance - right.distance);
  return closest === undefined ? "" : ` Did you mean \`${prefix}${closest.candidate}\`?`;
}
