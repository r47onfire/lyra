import { SubstitutionError } from "./parse";

/**
 * A catalog node that redirects a key prefix to another key.
 *
 * When a lookup reaches a redirect, the rest of the key continues at the
 * redirect's target. The target is a key template: `{name}` placeholders in it
 * are filled from the format context (and only the context -- the catalog's
 * structure never depends on the data of an individual call), so
 * `redirect("{lang}")` at the key `msg` sends `msg.welcome` to `en.welcome`
 * when the context's `lang` is `en`.
 *
 * Redirects may appear at any depth and may chain, up to a hop limit.
 */
export class Redirect {
    constructor(public readonly target: string) {}
}

/** Creates a {@link Redirect} node for a catalog tree. */
export const redirect = (target: string): Redirect => {
    return new Redirect(target);
};

const isWalkable = (
    value: unknown,
): value is Record<string, unknown> | unknown[] => {
    return typeof value === "object" && value !== null;
};

const getOwnSafe = (
    node: Record<string, unknown> | unknown[],
    segment: string,
): unknown => {
    if (Array.isArray(node)) {
        if (segment === "length") return node.length;
        const index = Number(segment);
        return Number.isInteger(index) && String(index) === segment
            ? node[index]
            : undefined;
    }
    return {}.hasOwnProperty.call(node, segment) ? node[segment] : undefined;
};

/**
 * Expands the `{name}` placeholders of a redirect target from the context
 * alone. Only simple placeholders are supported here -- no pipes, no nesting: a
 * redirect target is a key, not a template.
 */
const expandKeyTemplate = (
    target: string,
    context: Record<string, unknown>,
): string => {
    let out = "";
    let i = 0;
    while (i < target.length) {
        const open = target.indexOf("{", i);
        if (open === -1) {
            out += target.slice(i);
            break;
        }
        const close = target.indexOf("}", open);
        if (close === -1)
            throw new SubstitutionError(
                `unterminated placeholder in redirect target ${JSON.stringify(target)}`,
            );
        out += target.slice(i, open);
        const name = target.slice(open + 1, close);
        const value = resolveKey(context, name, context);
        if (value === undefined)
            throw new SubstitutionError(
                `redirect target ${JSON.stringify(target)} needs context key "${name}", which is missing`,
            );
        out += String(value);
        i = close + 1;
    }
    return out;
};

/**
 * Resolves a dotted key against a tree, following redirects.
 *
 * @returns `undefined` when the key does not resolve (a missing segment, a
 *   segment applied to a leaf value, or an empty tree)
 * @throws {@link SubstitutionError} - For a redirect whose target needs a
 *   missing context key, and redirect cycles
 */
export const resolveKey = (
    root: unknown,
    key: string,
    context: Record<string, unknown>,
): unknown => {
    if (key === ".") return context;
    let segments = key.split(".");
    const hops: string[] = [];
    for (;;) {
        let node = root;
        let i = 0;
        let hit: Redirect | null = null;
        // Find the next redirect node
        while (i < segments.length) {
            if (node instanceof Redirect) {
                hit = node;
                break;
            }
            if (!isWalkable(node)) return undefined;
            const next = getOwnSafe(node, segments[i]!);
            if (next === undefined) return undefined;
            node = next;
            i++;
        }
        if (hit === null && node instanceof Redirect) hit = node;
        if (hit === null) return node;
        if (hops.includes(hit.target)) {
            throw new SubstitutionError(
                `redirect cycle ${[hit.target, ...hops].map((h) => JSON.stringify(h)).join("<")}`,
            );
        }
        hops.unshift(hit.target);
        const target = expandKeyTemplate(hit.target, context);
        const rest = segments.slice(i);
        segments = ((e) => (rest.length ? e.concat(rest) : e))(
            target.split("."),
        );
    }
};
