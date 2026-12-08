const isPlainObject = (value: unknown): value is Record<string, unknown> => {
    if (typeof value !== "object" || value === null) return false;
    const proto: unknown = Reflect.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
};

/**
 * Well-known keys that platform machinery probes on ordinary objects; see
 * above.
 */
const PROBED_KEYS: ReadonlySet<string> = new Set([
    "then",
    "toJSON",
    "toString",
    "valueOf",
    "constructor",
    "hasOwnProperty",
]);

/**
 * Decides whether a missing key may be turned into a namespace. A key the
 * filter rejects stays an ordinary property: reads find whatever the target (or
 * its prototype) really holds, and existence checks agree. A host can use this
 * to protect its own specially-treated duck-typed members.
 */
export type AutopropertyFilter = (key: string) => boolean;

const makeWrapper = (filter: AutopropertyFilter | undefined) => {
    const wrappers = new WeakMap<object, object>();
    const wrap = <T extends object>(node: T): T =>
        wrappers.getOrInsertComputed(
            node,
            () => new Proxy(node, handler as ProxyHandler<T>),
        ) as T;

    // A key is fabricated only if nothing else claims it: not a probed key,
    // and not rejected by the tree's filter.
    const canFab = (prop: string): boolean =>
        !PROBED_KEYS.has(prop) && (filter === undefined || filter(prop));

    const handler: ProxyHandler<Record<string, unknown>> = {
        get(target, prop, receiver) {
            if (typeof prop === "symbol")
                return Reflect.get(target, prop, receiver);
            if (!{}.hasOwnProperty.call(target, prop)) {
                if (!canFab(prop)) return Reflect.get(target, prop, receiver);
                if (!isPlainObject(target) || !Reflect.isExtensible(target))
                    return;
                const child: Record<string, unknown> = {};
                Reflect.defineProperty(target, prop, {
                    value: child,
                    writable: true,
                    enumerable: true,
                    configurable: true,
                });
                return wrap(child);
            }
            const value = Reflect.get(target, prop, receiver);
            if (!isPlainObject(value)) return value;
            // if rejected, behave normally
            if (!canFab(prop)) return value;
            // nonconfigurable and readonly requires it to be treated normally
            // (otherwise the proxy would scream)
            const desc = Reflect.getOwnPropertyDescriptor(target, prop);
            if (desc !== undefined && !desc.configurable && !desc.writable)
                return value;
            return wrap(value);
        },
        has(target, prop) {
            if (typeof prop === "symbol") return Reflect.has(target, prop);
            // Same logic as get
            if (!canFab(prop)) return Reflect.has(target, prop);
            if (!isPlainObject(target) || !Reflect.isExtensible(target))
                return Reflect.has(target, prop);
            return true;
        },
    };
    return wrap;
};

/** A self-extending namespace tree. */
export interface AutoNamespace {
    [key: string]: any;
}

/**
 * Wraps a plain object (a fresh one by default) so that any missing string key
 * read through it creates a new empty namespace on the spot, at any depth.
 * (Arrays and class instances are ignored; only plain objects are extended, and
 * only if it's not a well-known key like `then` or `valueOf` or `constructor`.)
 * Existence (`in`, `Reflect.has`) uses the same logic, so a key that would be
 * auto-created if gotten counts as present even if it doesn't currently exist.
 *
 * The optional filter can exempt keys from all of this; an exempt key is
 * treated as an ordinary property, so reads and existence checks alike see only
 * what is really there.
 */
export const autopropertyDeep = (
    root: object = {},
    filter?: AutopropertyFilter,
): AutoNamespace => {
    return makeWrapper(filter)(root) as AutoNamespace;
};
