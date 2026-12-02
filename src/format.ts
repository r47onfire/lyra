/**
 * The formatting engine: substitutes the placeholders of a template with values
 * looked up from data, a catalog and a context, piped through filters.
 */

import { RandomSource } from "@r47onfire/game-math";
import { builtinFilters } from "./builtins";
import { resolveKey } from "./catalog";
import {
    SubstitutionError,
    parseTemplate,
    type PlaceholderNode,
    type TemplateNode,
} from "./parse";

/** What a missing key does when it has no filters to consume it. */
export type OnMissing = "keep" | "empty" | "throw";

export interface LazyArg {
    /** The raw source text between the argument's delimiters. */
    readonly source: string;
    /** Formats the argument's template in the current data and context. */
    get(): string;
}

/** The ambient state shared by every format operation of one formatter. */
export interface FormatContext {
    /**
     * Ambient values (`lang`, `inputType`, ...) that keys and redirect targets
     * can see.
     */
    values: Record<string, unknown>;
    /** The randomness source for the chooser filters. Defaults to `Math.random`. */
    rng: () => number;
    /**
     * Per-instance state for stateful filters, keyed by the filter's encoded
     * arguments.
     */
    state: Map<string, unknown>;
}

/** What a filter is given to work with besides its input value and arguments. */
export interface FilterHelpers {
    readonly context: FormatContext;
    /**
     * Formats a template string in the current data and context
     *
     * @param {unknown} data2 - If given, it replaces the data.
     */
    format(template: string, data2?: unknown): string;
    /**
     * Resolves a key with the same lookup order as a placeholder.
     *
     * @param {unknown} data2 - If given, it replaces the data.
     * @returns Undefined when the key does not resolve.
     */
    lookup(key: string, data2?: unknown): unknown;
}

/**
 * A filter receives the pipeline's current value (raw, not stringified) plus
 * its arguments, and returns the next value. The final value of a pipeline is
 * stringified.
 */
export type FilterFunction = (
    value: unknown,
    args: LazyArg[],
    helpers: FilterHelpers,
) => unknown;

export interface FormatterOptions {
    /**
     * The global string catalog: a nested tree of templates, functions and
     * redirects.
     */
    catalog?: unknown;
    /** Ambient context values, such as `lang` and `inputType`. */
    context?: Record<string, unknown>;
    /**
     * The randomness source for the chooser filters.
     *
     * @default Math.random
     */
    rng?: RandomSource;
    /**
     * What a missing key does.
     *
     * @default "keep"
     */
    onMissing?: OnMissing;
}

/** Turns a pipeline's final value into output text. */
export function stringifyValue(value: unknown): string {
    if (value === null || value === undefined) return "";
    if (typeof value === "string") return value;
    if (
        typeof value === "number" ||
        typeof value === "boolean" ||
        typeof value === "bigint"
    )
        return String(value);
    if (Array.isArray(value)) return value.map(stringifyValue).join();
    if (typeof value === "function") return "";
    try {
        return JSON.stringify(value) ?? String(value);
    } catch {
        return String(value);
    }
}

/**
 * A formatter bound to a catalog and a context.
 *
 * Key lookup order is: the data passed to the call, then the catalog, then the
 * context values. A key may start with a dot, which changes nothing, except
 * that a lone dot is the data itself. Filter names use the same order, then the
 * built-in filters.
 */
export class Formatter {
    readonly context: FormatContext;
    readonly #catalog: unknown;
    readonly #onMissing: OnMissing;
    readonly #parseCache = new Map<string, TemplateNode[]>();

    constructor(options: FormatterOptions = {}) {
        this.#catalog = options.catalog;
        this.context = {
            values: options.context ?? {},
            rng: options.rng ?? Math.random,
            state: new Map(),
        };
        this.#onMissing = options.onMissing ?? "keep";
    }

    /** Formats a template against per-call data. */
    format(template: string, data?: unknown): string {
        return this.#formatNodes(this.#parse(template), data, []);
    }

    /**
     * Resolves a catalog key (following redirects) and formats the string found
     * there against per-call data. A missing key returns the key itself,
     * Minecraft `.lang` style; a non-string value is stringified.
     */
    lookup(key: string, data?: unknown): string {
        const value = resolveKey(this.#catalog, key, this.context.values);
        if (value === undefined) return key;
        if (typeof value !== "string") return stringifyValue(value);
        return this.#formatNodes(this.#parse(value), data, [key]);
    }

    #parse(template: string): TemplateNode[] {
        let nodes = this.#parseCache.get(template);
        if (nodes === undefined) {
            nodes = parseTemplate(template);
            this.#parseCache.set(template, nodes);
        }
        return nodes;
    }

    #formatNodes(
        nodes: TemplateNode[],
        data: unknown,
        chain: string[],
    ): string {
        let out = "";
        for (const node of nodes) {
            out +=
                node.kind === "text"
                    ? node.text
                    : this.#evalPlaceholder(node, data, chain);
        }
        return out;
    }

    #lookupValue(key: string, data: unknown): unknown {
        if (key === ".") return data;
        const path = key.startsWith(".") ? key.slice(1) : key;
        for (const tree of [data, this.#catalog, this.context.values]) {
            if (tree === undefined || tree === null) continue;
            const value = resolveKey(tree, path, this.context.values);
            if (value !== undefined) return value;
        }
        return undefined;
    }

    #lookupFilter(name: string, data: unknown): FilterFunction {
        const found = this.#lookupValue(name, data);
        if (typeof found === "function") return found as FilterFunction;
        const builtin = builtinFilters[name];
        if (builtin !== undefined) return builtin;
        throw new SubstitutionError(`unknown filter "${name}"`);
    }

    #evalPlaceholder(
        node: PlaceholderNode,
        data: unknown,
        chain: string[],
    ): string {
        if (chain.includes(node.source)) {
            throw new SubstitutionError(
                `self-referential key detected (${[node.source, ...chain].map((c) => JSON.stringify(c)).join("<")})`,
            );
        }
        let value: unknown;
        if (node.key === undefined) {
            value = undefined;
        } else {
            const key = this.#formatNodes(node.key, data, [
                node.source,
                ...chain,
            ]);
            value = this.#lookupValue(key, data);
            if (value === undefined && node.filters.length === 0) {
                if (this.#onMissing === "keep") return node.source;
                if (this.#onMissing === "empty") return "";
                throw new SubstitutionError(`unknown key "${key}"`);
            }
            // A string stored in a tree is itself a template: compose it. A
            // string that does not parse is data, not a template, and is
            // used raw -- but errors from formatting it (a self-reference
            // past the depth cap, an unknown filter) still propagate.
            if (typeof value === "string" && value.includes("{")) {
                let nodes: TemplateNode[] | null = null;
                try {
                    nodes = this.#parse(value);
                } catch (err) {
                    if (!(err instanceof SubstitutionError)) throw err;
                }
                if (nodes !== null)
                    value = this.#formatNodes(nodes, data, [
                        node.source,
                        ...chain,
                    ]);
            }
        }
        const helpers: FilterHelpers = {
            context: this.context,
            format: (template, data2: unknown = data) =>
                this.#formatNodes(this.#parse(template), data2, [
                    node.source,
                    ...chain,
                ]),
            lookup: (key, data2: unknown = data) =>
                this.#lookupValue(key, data2),
        };
        for (const call of node.filters) {
            const fn = this.#lookupFilter(call.name, data);
            value = fn(
                value,
                call.args.map((arg) => ({
                    source: arg.source,
                    get: () =>
                        this.#formatNodes(arg.nodes, data, [
                            node.source,
                            ...chain,
                        ]),
                })),
                helpers,
            );
        }
        return stringifyValue(value);
    }
}

/** One-shot formatting with a throwaway formatter: no catalog, empty context. */
export const format = (
    template: string,
    data?: unknown,
    options?: FormatterOptions,
): string => {
    return new Formatter(options).format(template, data);
};
