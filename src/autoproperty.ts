const isPlainObject = (value: unknown): value is Record<string, unknown> => {
    if (typeof value !== "object" || value === null) return false;
    const proto: unknown = Reflect.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
};

/** Keys that platform machinery probes on ordinary objects; see above. */
const PROBED_KEYS: ReadonlySet<string> = new Set([
    "then",
    "toJSON",
    "toString",
    "valueOf",
]);

const handler: ProxyHandler<Record<string, unknown>> = {
    get(target, prop, receiver) {
        if (typeof prop === "symbol")
            return Reflect.get(target, prop, receiver);
        if (!{}.hasOwnProperty.call(target, prop)) {
            if (PROBED_KEYS.has(prop))
                return Reflect.get(target, prop, receiver);
            if (!isPlainObject(target) || !Reflect.isExtensible(target)) {
                return undefined;
            }
            const child: Record<string, unknown> = {};
            Reflect.defineProperty(target, prop, {
                value: child,
                writable: true,
                enumerable: true,
                configurable: true,
            });
            return wrap(child);
        }
        const value = target[prop];
        if (!isPlainObject(value)) return value;
        // A non-configurable, non-writable property must be reported exactly
        // as stored (the proxy invariants require it), so a frozen child is
        // returned raw rather than wrapped.
        const desc = Reflect.getOwnPropertyDescriptor(target, prop);
        if (desc !== undefined && !desc.configurable && !desc.writable)
            return value;
        return wrap(value);
    },
};

const wrappers = new WeakMap<object, object>();
const wrap = <T extends object>(node: T): T =>
    wrappers.getOrInsertComputed(
        node,
        () => new Proxy(node, handler as ProxyHandler<T>),
    ) as T;

/**
 * A self-extending namespace tree: every string key is readable and writable.
 * `constructor` and `hasOwnProperty` are declared explicitly because they
 * autovivify like any other key at runtime, but TypeScript would otherwise type
 * them as the inherited `Object` members. (`toString` and `valueOf` keep their
 * inherited types on purpose: they are probed keys and do not autovivify.)
 */
export interface AutoNamespace {
    [key: string]: any;
    constructor: any;
    hasOwnProperty: any;
}

/**
 * Wraps a plain object (a fresh one by default) so that any missing string key
 * read through it creates a new empty namespace on the spot, at any depth.
 * (Arrays and class instances are ignored; only plain objects are extended, and
 * only if it's not a well-known key like `then` or `valueOf`.)
 */
export const autopropertyDeep = (root: object = {}): AutoNamespace => {
    return wrap(root) as AutoNamespace;
};
