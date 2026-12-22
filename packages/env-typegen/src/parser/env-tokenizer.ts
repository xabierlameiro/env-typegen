/** A `KEY=VALUE` declaration, read the way the runtime reads it. */
export type DeclarationToken = {
  kind: "declaration";
  key: string;
  value: string;
  /** 1-based line where the declaration starts. */
  line: number;
  /** true when the value opens with a quote that is never closed. */
  isUnterminated: boolean;
  /** true when there is text after the closing quote, which is not part of the value. */
  hasTrailingText: boolean;
  /** true when a tool that expands variables would replace a `${NAME}` in the value. */
  hasReference: boolean;
};

export type EnvToken =
  | DeclarationToken
  | { kind: "comment"; text: string; line: number }
  | { kind: "blank"; line: number }
  | { kind: "unparsed"; line: number };

const KEY_RE = /^[\w.-]+$/;
const EXPORT_PREFIX_RE = /^export\s+/;
/** A `${NAME}` that a tool can replace with the value of another variable. */
export const REFERENCE_RE = /\$\{[\w.-]+\}/;
const QUOTES = new Set(['"', "'", "`"]);

type ReadValue = Pick<
  DeclarationToken,
  "value" | "isUnterminated" | "hasTrailingText" | "hasReference"
> & {
  /** Offset of the newline that closes the declaration. */
  end: number;
};

function endOfLine(content: string, from: number): number {
  const newline = content.indexOf("\n", from);
  return newline === -1 ? content.length : newline;
}

/**
 * Reads the value that starts at `start`, just after `=`. A quoted value can end several
 * lines below.
 */
function readValue(content: string, start: number): ReadValue {
  const lineEnd = endOfLine(content, start);
  const line = content.slice(start, lineEnd);
  const value = line.trim();
  const quote = value.charAt(0);

  if (!QUOTES.has(quote)) {
    const hash = value.indexOf("#");
    const withoutComment = hash === -1 ? value : value.slice(0, hash).trim();
    return {
      value: withoutComment,
      end: lineEnd,
      isUnterminated: false,
      hasTrailingText: false,
      hasReference: REFERENCE_RE.test(withoutComment),
    };
  }

  const open = start + line.indexOf(quote);
  const close = content.indexOf(quote, open + 1);
  if (close === -1) {
    return {
      value,
      end: lineEnd,
      isUnterminated: true,
      hasTrailingText: false,
      hasReference: false,
    };
  }

  const quoted = content.slice(open + 1, close);
  const end = endOfLine(content, close);
  const trailing = content.slice(close + 1, end).trim();
  return {
    value: quote === '"' ? quoted.replaceAll(String.raw`\n`, "\n") : quoted,
    end,
    isUnterminated: false,
    hasTrailingText: trailing !== "" && !trailing.startsWith("#"),
    hasReference: quote !== "'" && REFERENCE_RE.test(quoted),
  };
}

/**
 * Splits the content of an env file into tokens.
 *
 * Values match `util.parseEnv`, which gives neither line numbers nor comments. Where
 * `parseEnv` differs from `dotenv` because of a defect, such as reading the next line as
 * the value of `KEY= `, this follows `dotenv`.
 */
export function tokenizeEnv(source: string): EnvToken[] {
  const content = source.replace(/^\uFEFF/, "").replaceAll("\r", "");
  const tokens: EnvToken[] = [];
  let offset = 0;
  let line = 1;

  while (offset < content.length) {
    const lineEnd = endOfLine(content, offset);
    const text = content.slice(offset, lineEnd).trim();
    let end = lineEnd;

    if (text === "") {
      tokens.push({ kind: "blank", line });
    } else if (text.startsWith("#")) {
      tokens.push({ kind: "comment", text, line });
    } else {
      const equals = content.indexOf("=", offset);
      const hasEquals = equals !== -1 && equals < lineEnd;
      const key = hasEquals
        ? content.slice(offset, equals).trim().replace(EXPORT_PREFIX_RE, "")
        : "";
      if (KEY_RE.test(key)) {
        const { end: valueEnd, ...value } = readValue(content, equals + 1);
        tokens.push({ kind: "declaration", key, line, ...value });
        end = valueEnd;
      } else {
        tokens.push({ kind: "unparsed", line });
      }
    }

    for (let i = offset; i < end; i++) if (content.charAt(i) === "\n") line++;
    offset = end + 1;
    line++;
  }

  return tokens;
}
