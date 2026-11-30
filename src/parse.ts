/** An error in a template or while formatting one. */
export class SubstitutionError extends Error {}

/** A literal run of text in a template. */
export interface TextNode {
    kind: "text";
    text: string;
}

/** A brace-delimited template used as a filter argument. */
export interface TemplateArg {
    nodes: TemplateNode[];
    /** The raw source text between the braces. */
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
    key: TemplateNode[] | null;
    filters: FilterCall[];
    /** The raw source text of this placeholder, braces included. */
    source: string;
}

export type TemplateNode = TextNode | PlaceholderNode;

const FILTER_NAME_CHAR = /\p{XID_Continue}/u;

class Parser {
    private pos = 0;

    constructor(private readonly src: string) {}

    /**
     * Parses a sequence of text and placeholders. When `stopAtCloseBrace` is
     * set, stops before the first unmatched `}` (leaving it unconsumed) so the
     * caller can consume it as the end of an argument.
     */
    parseNodes(stopAtCloseBrace: boolean): TemplateNode[] {
        const nodes: TemplateNode[] = [];
        let text = "";
        const flush = () => {
            if (text) {
                nodes.push({ kind: "text", text });
                text = "";
            }
        };
        while (this.pos < this.src.length) {
            const ch = this.src[this.pos]!;
            if (ch === "\\") {
                const next = this.src[this.pos + 1];
                if (next === undefined) {
                    text += "\\";
                    this.pos++;
                } else {
                    text += next;
                    this.pos += 2;
                }
            } else if (ch === "{") {
                flush();
                nodes.push(this.#parsePlaceholder());
            } else if (ch === "}" && stopAtCloseBrace) {
                flush();
                return nodes;
            } else {
                text += ch;
                this.pos++;
            }
        }
        flush();
        return nodes;
    }

    /** Parses one placeholder; the current character must be `{`. */
    #parsePlaceholder(): PlaceholderNode {
        const start = this.pos;
        this.pos++; // consume "{"
        const key = this.#parseKey();
        const filters: FilterCall[] = [];
        while (this.src[this.pos] === "|") {
            this.pos++; // consume "|"
            filters.push(this.#parseFilterCall());
        }
        if (this.src[this.pos] !== "}") {
            throw new SubstitutionError(
                `unterminated placeholder at index ${start} in template ${JSON.stringify(this.src)}`,
            );
        }
        this.pos++; // consume "}"
        return {
            kind: "placeholder",
            key,
            filters,
            source: this.src.slice(start, this.pos),
        };
    }

    /**
     * Parses a placeholder's key: literal key text (dots included) mixed with
     * nested placeholders, stopping at the first `|` or `}` of this level.
     * Returns null when the key is empty (a headless pipeline).
     */
    #parseKey(): TemplateNode[] | null {
        const nodes: TemplateNode[] = [];
        let text = "";
        const flush = () => {
            if (text) {
                nodes.push({ kind: "text", text });
                text = "";
            }
        };
        while (this.pos < this.src.length) {
            const ch = this.src[this.pos]!;
            if (ch === "|" || ch === "}") {
                break;
            } else if (ch === "\\") {
                const next = this.src[this.pos + 1];
                if (next === undefined) {
                    text += "\\";
                    this.pos++;
                } else {
                    text += next;
                    this.pos += 2;
                }
            } else if (ch === "{") {
                flush();
                nodes.push(this.#parsePlaceholder());
            } else {
                text += ch;
                this.pos++;
            }
        }
        flush();
        return nodes.length ? nodes : null;
    }

    /** Parses one filter call; the leading `|` is already consumed. */
    #parseFilterCall(): FilterCall {
        let name = "";
        while (
            this.pos < this.src.length &&
            FILTER_NAME_CHAR.test(this.src[this.pos]!)
        ) {
            name += this.src[this.pos];
            this.pos++;
        }
        if (!name) {
            throw new SubstitutionError(
                `expected a filter name at index ${this.pos} in template ${JSON.stringify(this.src)}`,
            );
        }
        const args: TemplateArg[] = [];
        while (this.src[this.pos] === "{") {
            this.pos++; // consume "{"
            const argStart = this.pos;
            const nodes = this.parseNodes(true);
            if (this.src[this.pos] !== "}") {
                throw new SubstitutionError(
                    `unterminated filter argument at index ${argStart - 1} in template ${JSON.stringify(this.src)}`,
                );
            }
            args.push({ nodes, source: this.src.slice(argStart, this.pos) });
            this.pos++; // consume "}"
        }
        return { name, args };
    }
}

/**
 * Parses a template string into a node list. Throws a {@link SubstitutionError}
 * on malformed templates.
 */
export const parseTemplate = (src: string): TemplateNode[] => {
    return new Parser(src).parseNodes(false);
};
