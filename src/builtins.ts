/**
 * The built-in filters. Games and hosts can shadow any of these by putting a
 * function of the same name in their data or catalog.
 */

import { Random_shuffle_inPlace } from "@r47onfire/game-math";
import { resolveKey } from "./catalog";
import { SubstitutionError } from "./parse";
import type { FilterFunction } from "./format";

const typeFilter: FilterFunction = (value) => {
    if (value === null) return "null";
    if (Array.isArray(value)) return "array";
    const cons = value?.constructor ?? Math.min;
    // Avoid minifier-renamed names
    if (
        !/native code/.test(cons.toString()) &&
        !/^\p{XID_Start}\p{XID_Continue}{0,2}$/u.test(cons.name)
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
 * Plucks a path out of every element of an array: `{items|map{.id}}`.
 *
 * The one argument is a dotted path anchored at the element, jq-style:
 * `.id`, `.a.b`, `.0` (an array index), or `.` alone for the element itself.
 * The result is a new array of the resolved values, raw -- not stringified --
 * so it composes with whatever filter comes next. A path that does not
 * resolve on an element yields `undefined` in that slot. A non-array input
 * is returned unchanged.
 */
const mapFilter: FilterFunction = (value, args, helpers) => {
    if (!Array.isArray(value)) return value;
    const source = args[0]?.source;
    if (source === undefined || !source.startsWith(".")) {
        throw new SubstitutionError(
            'map needs one path argument starting with ".", like {.id}',
        );
    }
    const path = source.slice(1);
    return value.map((element) =>
        path === ""
            ? element
            : resolveKey(element, path, helpers.context.values),
    );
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

/**
 * Builds one of the Inform-style chooser filters. A chooser ignores its input
 * value (which is what lets it head a headless pipeline), picks one of its
 * argument templates, and formats only that one. Its state lives in the format
 * context, keyed by the filter name and the encoded argument sources, so two
 * textually different substitutions never share state.
 */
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
