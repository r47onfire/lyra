/**
 * The built-in filters. Games and hosts can shadow any of these by putting a
 * function of the same name in their data or catalog.
 */

import { Random_shuffle_inPlace } from "@r47onfire/game-math";
import type { FilterFunction } from "./format";
import { SubstitutionError } from "./parse";

const typeFilter: FilterFunction = (value) => {
    if (value === null) return "null";
    if (Array.isArray(value)) return "array";
    const cons = value?.constructor ?? Math.min;
    // Avoid minifier-renamed names
    if (
        !/native code/.test(cons.toString()) &&
        !/^\p{XID_Continue}{1,3}$/u.test(cons.name)
    )
        return cons.name;
    return typeof value;
};

const joinFilter: FilterFunction = (value, args, helpers) => {
    if (!Array.isArray(value)) return value;
    return value
        .map((element) =>
            typeof element === "string"
                ? helpers.format(element)
                : element === null || element === undefined
                  ? ""
                  : String(element),
        )
        .join(args[0]?.get());
};

/**
 * Maps every element of an array through a key template:
 * `{.availableLanguages|map[lang.{.}.name]}`.
 *
 * The one argument is a key template. It is formatted once per element with the
 * element as the data -- so `{.}` is the element itself and `{.id}` is its `id`
 * field -- and the resulting key is resolved with the usual lookup order, the
 * element counting as the data. A bare dot-path argument (`.id`, `.a.b`, `.`)
 * is the common case: it formats to itself and plucks that path out of each
 * element.
 *
 * The result is a new array of the resolved values, raw -- not stringified --
 * so it composes with whatever filter comes next. A key that does not resolve
 * on an element yields `undefined` in that slot. A non-array input is returned
 * unchanged.
 */
const mapFilter: FilterFunction = (value, args, helpers) => {
    if (!Array.isArray(value)) return value;
    const arg = args[0];
    if (arg === undefined) {
        throw new SubstitutionError(
            "map needs one key-template argument, like [lang.{.}.name]",
        );
    }
    return value.map((element) => {
        const key = helpers.format(arg.source, element);
        return key.startsWith(".")
            ? helpers.lookup(key, element)
            : helpers.lookup(key);
    });
};

/**
 * Selects among inline cases. Arguments alternate key, body, key, body, with an
 * optional trailing body as the default:
 * `{role|switch{admin}{Administrator}{member}{Member}{Unknown role}}`. Keys are
 * formatted and compared against the stringified input; only the winning body
 * is formatted.
 */
const switchFilter: FilterFunction = (value, args) => {
    const target = value === null || value === undefined ? "" : String(value);
    let i;
    for (i = 0; i + 1 < args.length; i += 2) {
        if (args[i]!.get() === target) return args[i + 1]!.get();
    }
    if (i < args.length) return args[i]!.get();
    return "";
};

const chooser = (
    name: string,
    pick: (
        state: Map<string, unknown>,
        key: string,
        count: number,
        rng: () => number,
    ) => number,
): FilterFunction => {
    return (_, args, helpers) => {
        if (args.length === 0) return "";
        const key = `${name}\0${args.map((arg) => arg.source).join("\0")}`;
        const index = pick(
            helpers.context.state,
            key,
            args.length,
            helpers.context.rng,
        );
        return args[index]!.get();
    };
};

/** A random option, every time: `{|random{a}{b}{c}}`. */
const randomFilter = chooser(
    "random",
    (_state, _key, count, rng) => (rng() * count) >>> 0,
);

/** Options in order, wrapping around forever: `{|cycle{a}{b}{c}}`. */
const cycleFilter = chooser("cycle", (state, key, count) => {
    const i = state.getOrInsert(key, 0) as number;
    state.set(key, (i + 1) % count);
    return i;
});

/** Options in order, then the last one forever: `{|stopping{a}{b}{c}}`. */
const stoppingFilter = chooser("stopping", (state, key, count) => {
    const i = state.getOrInsert(key, 0) as number;
    if (i + 1 < count) state.set(key, i + 1);
    return i;
});

/** Each option once before any repeats, in random order: `{|shuffle{a}{b}{c}}`. */
const shuffleFilter = chooser("shuffle", (state, key, count, rng) => {
    const i = state.getOrInsertComputed(key, () =>
        Random_shuffle_inPlace(
            rng,
            Array.from({ length: count }, (_, i) => i),
        ),
    ) as number[];
    if (i.length === 1) state.delete(key);
    return i.pop()!;
});

/** One random option, the same forever after: `{|sticky{a}{b}{c}}`. */
const stickyFilter = chooser(
    "sticky",
    (state, key, count, rng) =>
        state.getOrInsertComputed(key, () => (rng() * count) >>> 0) as number,
);

export const builtinFilters: Record<string, FilterFunction> = {
    type: typeFilter,
    join: joinFilter,
    map: mapFilter,
    switch: switchFilter,
    random: randomFilter,
    cycle: cycleFilter,
    stopping: stoppingFilter,
    shuffle: shuffleFilter,
    sticky: stickyFilter,
};
