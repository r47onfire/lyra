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
 *
 * The optional type parameter types the tree's shape (see
 * {@link NestedCatalog}), so paths and leaf types are checked. Note the type
 * claims the whole tree exists from the start: it catches typo'd paths, not
 * forgotten assignments. For completeness checking, author the tree as a
 * literal typed with NestedCatalog and merge it with {@link mergeNamespace}.
 */
export const autopropertyDeep = <T extends object = AutoNamespace>(
    root: object = {},
    filter?: AutopropertyFilter,
): T => {
    return makeWrapper(filter)(root) as T;
};

type Nest<K extends string, Leaf> = K extends `${infer Head}.${infer Rest}`
    ? { [P in Head]: Nest<Rest, Leaf> }
    : { [P in K]: Leaf };
type UnionToIntersection<U> = (U extends any ? (x: U) => void : never) extends (
    x: infer I,
) => void
    ? I
    : never;

/**
 * The nested namespace shape for a set of dotted keys: the type of the tree you
 * get by assigning every key's leaf through {@link autopropertyDeep}. Typing a
 * catalog literal with it makes missing and excess leaves type errors, so
 * adding a key without its message does not compile:
 *
 *     const en: NestedCatalog<"msg.hello" | "msg.bye"> = {
 *         msg: { hello: "Hello", bye: "Bye" },
 *     };
 */
export type NestedCatalog<
    Keys extends string,
    Leaf = string,
> = UnionToIntersection<Nest<Keys, Leaf>>;

/**
 * Deep-assigns `source` into `target`, creating intermediate namespaces as
 * needed (via {@link autopropertyDeep}), and returns `target`. This is how
 * separately-authored catalogs merge into one tree: each author type-checks
 * their own literal against their own keys, and the host merges them here
 * without pre-creating the shared prefixes.
 */
export const mergeNamespace = <T extends object>(
    target: T,
    source: object,
): T => {
    const into = autopropertyDeep<Record<string, any>>(target);
    const from = source as Record<string, unknown>;
    const keys = Object.keys(from);
    for (let i = 0; i < keys.length; i++) {
        const key = keys[i]!;
        const value = from[key];
        if (
            typeof value === "object" &&
            value !== null &&
            !Array.isArray(value)
        ) {
            mergeNamespace(into[key], value);
        } else {
            into[key] = value;
        }
    }
    return into as T;
};
