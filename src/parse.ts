/** An error in a template or while formatting one. */
export class SubstitutionError extends Error {}

/** A literal run of text in a template. */
export interface TextNode {
    kind: "text";
    text: string;
}

/**
 * A delimited template used as a filter argument. The delimiters may be `{}`,
 * `[]` or `()` (and must match), so an argument can use whichever pair its own
 * text does not contain: `[]` suits arguments that contain placeholders, like
 * `map[lang.{.}.name]`.
 */
export interface TemplateArg {
    nodes: TemplateNode[];
    /** The raw source text between the delimiters. */
    source: string;
}

/** One filter invocation in a pipeline: a name plus its arguments. */
export interface FilterCall {
    name: string;
    args: TemplateArg[];
}

/** A `{...}` substitution. */
export interface PlaceholderNode {
    kind: "placeholder";
    /**
     * The key, as a template: it may itself contain placeholders (nested keys),
     * which are formatted first to produce the dotted key string. Null for a
     * headless pipeline.
     */
    key: TemplateNode[] | undefined;
    filters: FilterCall[];
    /** The raw source text of this placeholder, braces included. */
    source: string;
}

export type TemplateNode = TextNode | PlaceholderNode;

const FILTER_NAME_CHAR = /\p{XID_Continue}/u;

const OPEN_TO_CLOSE: Record<string, string> = { "{": "}", "[": "]", "(": ")" };

/**
 * Parses a template string into a node list. Throws a {@link SubstitutionError}
 * on malformed templates.
 */
export const parseTemplate = (src: string): TemplateNode[] => {
    let pos = 0;

    /**
     * Parses a sequence of text and placeholders. When `stop` is a character,
     * stops before its first unmatched occurrence (leaving it unconsumed) so
     * the caller can consume it as the end of an argument.
     */
    const parseNodes = (stop: string | null): TemplateNode[] => {
        const nodes: TemplateNode[] = [];
        let text = "";
        const flush = () => {
            if (text) {
                nodes.push({ kind: "text", text });
                text = "";
            }
        };
        while (pos < src.length) {
            const ch = src[pos]!;
            if (ch === "\\") {
                const next = src[pos + 1];
                if (next === undefined) {
                    text += "\\";
                    pos++;
                } else {
                    text += next;
                    pos += 2;
                }
            } else if (ch === "{") {
                flush();
                nodes.push(parsePlaceholder());
            } else if (stop !== null && ch === stop) {
                flush();
                return nodes;
            } else {
                text += ch;
                pos++;
            }
        }
        flush();
        return nodes;
    };

    /** Parses one placeholder; the current character must be `{`. */
    const parsePlaceholder = (): PlaceholderNode => {
        const start = pos;
        pos++; // consume "{"
        const key = parseKey();
        const filters: FilterCall[] = [];
        while (src[pos] === "|") {
            pos++; // consume "|"
            filters.push(parseFilterCall());
        }
        if (src[pos] !== "}") {
            throw new SubstitutionError(
                `unterminated placeholder at index ${start} in template ${JSON.stringify(src)}`,
            );
        }
        pos++; // consume "}"
        return {
            kind: "placeholder",
            key,
            filters,
            source: src.slice(start, pos),
        };
    };

    /**
     * Parses a placeholder's key: literal key text (dots included) mixed with
     * nested placeholders, stopping at the first `|` or `}` of this level.
     * Returns undefined when the key is empty (a headless pipeline).
     */
    const parseKey = (): TemplateNode[] | undefined => {
        const nodes: TemplateNode[] = [];
        let text = "";
        const flush = () => {
            if (text) {
                nodes.push({ kind: "text", text });
                text = "";
            }
        };
        while (pos < src.length) {
            const ch = src[pos]!;
            if (ch === "|" || ch === "}") {
                break;
            } else if (ch === "\\") {
                const next = src[pos + 1];
                if (next === undefined) {
                    text += "\\";
                    pos++;
                } else {
                    text += next;
                    pos += 2;
                }
            } else if (ch === "{") {
                flush();
                nodes.push(parsePlaceholder());
            } else {
                text += ch;
                pos++;
            }
        }
        flush();
        return nodes.length ? nodes : undefined;
    };

    /** Parses one filter call; the leading `|` is already consumed. */
    const parseFilterCall = (): FilterCall => {
        let name = "";
        while (pos < src.length && FILTER_NAME_CHAR.test(src[pos]!)) {
            name += src[pos];
            pos++;
        }
        if (!name) {
            throw new SubstitutionError(
                `expected a filter name at index ${pos} in template ${JSON.stringify(src)}`,
            );
        }
        const args: TemplateArg[] = [];
        for (;;) {
            const closer = OPEN_TO_CLOSE[src[pos] ?? ""];
            if (closer === undefined) break;
            pos++; // consume the opening delimiter
            const argStart = pos;
            const nodes = parseNodes(closer);
            if (src[pos] !== closer) {
                throw new SubstitutionError(
                    `unterminated filter argument at index ${argStart - 1} in template ${JSON.stringify(src)}`,
                );
            }
            args.push({ nodes, source: src.slice(argStart, pos) });
            pos++; // consume the closing delimiter
        }
        return { name, args };
    };

    return parseNodes(null);
};
