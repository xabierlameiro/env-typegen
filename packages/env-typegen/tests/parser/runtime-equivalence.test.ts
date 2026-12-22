import { parseEnv } from "node:util";

import { parse as dotenvParse } from "dotenv";
import { describe, expect, it } from "vitest";

import { parseEnvFileContent } from "../../src/parser/env-parser.js";

function read(content: string): Record<string, string> {
  const { vars } = parseEnvFileContent(content, ".env");
  return Object.fromEntries(vars.map(({ key, rawValue }) => [key, rawValue]));
}

function fromNode(content: string): Record<string, string> {
  return { ...(parseEnv(content) as Record<string, string>) };
}

const CORPUS: ReadonlyArray<[name: string, content: string]> = [
  ["plain value", "A=1"],
  ["inline comment", "PORT=3000 # web"],
  ["hash without spaces", "A=a#b"],
  ["hash inside quotes", 'LABEL="a # b" # note'],
  ["single quotes", "A='x $Y'"],
  ["backticks", "A=`x`"],
  ["escaped newline in double quotes", String.raw`A="x\ny"`],
  ["escaped newline in single quotes", String.raw`A='x\ny'`],
  ["multiline value", 'A="one\nB=two"\nC=3'],
  ["export prefix", "export API_KEY=abc"],
  ["lower case, dot and dash", "lower_case=x\nm.dot=1\nn-dash=1"],
  ["spaces around the key and value", "  I = spaced  \nJ=2"],
  ["empty value", "A=\nB=1"],
  ["reference", "A=${HOST}/api"],
  ["unterminated quote", 'A="open\nB=2'],
  ["quote inside a value", "A=it's\nB=1"],
  ["windows line endings", 'A=1\r\nB="2"\r\n'],
  ["duplicate key", "A=1\nA=2"],
  ["comments and lines without equals", "# A=1\nnot a variable\nB=2"],
];

describe("reading env files like the runtime", () => {
  it.each(CORPUS)("should match util.parseEnv and dotenv: %s", (_name, content) => {
    expect(read(content)).toEqual(fromNode(content));
    expect(read(content)).toEqual(dotenvParse(content));
  });

  // util.parseEnv loses data in these cases and dotenv does not.
  it.each([
    ["byte order mark", "\uFEFFA=1\nB=2"],
    ["space after an empty value", "A= \nB=1"],
    ["exported empty value", "export A=\nB=1"],
  ])("should follow dotenv where util.parseEnv loses data: %s", (_name, content) => {
    expect(read(content)).toEqual(dotenvParse(content));
    expect(read(content)).not.toEqual(fromNode(content));
  });

  it("should match util.parseEnv for generated content", () => {
    const atoms = [
      "A",
      "B_C",
      "=",
      "=",
      " ",
      "\n",
      "\n",
      "\r\n",
      "#",
      '"',
      "'",
      "`",
      "\\n",
      "1",
      "$",
    ];
    let state = 7;
    const next = (limit: number): number => {
      state = (Math.imul(state, 48_271) >>> 0) % 2_147_483_647;
      return state % limit;
    };
    // The cases covered above, and `=A=1`, which only Node takes as a declaration.
    const isKnownDifference = (content: string): boolean =>
      /^\s*=/m.test(content) || /=[ \t]+(?:\r?\n|$)/.test(content);

    let compared = 0;
    for (let round = 0; round < 20_000; round++) {
      const content = Array.from({ length: 1 + next(12) }, () => atoms[next(atoms.length)]).join(
        "",
      );
      const { vars, warnings } = parseEnvFileContent(content, ".env");
      const hasOpenQuote = warnings?.some(({ message }) => message.includes("never closed"));
      const expected = Object.entries(fromNode(content));
      // Node also takes names such as `$A` or `A B`, which no other tool reads.
      const hasOddName = expected.some(([key]) => !/^[\w.-]+$/.test(key));
      if (isKnownDifference(content) || hasOpenQuote === true || hasOddName) continue;
      compared++;
      const actual = vars.map(({ key, rawValue }) => [key, rawValue]);
      expect(new Map(actual as Array<[string, string]>), JSON.stringify(content)).toEqual(
        new Map(expected),
      );
    }
    expect(compared).toBeGreaterThan(10_000);
  });
});
