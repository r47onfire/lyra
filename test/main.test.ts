import { describe, expect, test } from "bun:test";
import {
    Formatter,
    SubstitutionError,
    format,
    pickLanguage,
    redirect,
} from "../src/index";

/**
 * A deterministic rng: returns the given values in order, then repeats the
 * last.
 */
function rngSequence(values: number[]): () => number {
    let i = 0;
    return () => values[Math.min(i++, values.length - 1)]!;
}

describe("keys and values", () => {
    test("no format codes", () => {
        expect(format("hello, world")).toBe("hello, world");
    });

    test("escapes", () => {
        expect(format("\\{name\\} \\| \\{")).toBe("{name} | {");
    });

    test("simple and dotted keys", () => {
        const data = { player: { name: "Ada", hp: 7 } };
        expect(format("{player.name} has {player.hp} HP", data)).toBe(
            "Ada has 7 HP",
        );
    });

    test("reading array data", () => {
        expect(format("{0} beats {1}", ["rock", "scissors"])).toBe(
            "rock beats scissors",
        );
    });

    test("array data length and indices", () => {
        expect(
            format("{items.length}: {items.1}", { items: ["a", "b", "c"] }),
        ).toBe("3: b");
    });

    test("nested placeholder", () => {
        const data = { lang: "en", en: { msg: "Hello" }, es: { msg: "Hola" } };
        expect(format("{{lang}.msg}", data)).toBe("Hello");
    });

    test("string value is itself a template", () => {
        const data = { name: "World", greeting: "Hello, {name}" };
        expect(format("{greeting}!", data)).toBe("Hello, World!");
    });

    test("string that does not parse is used raw", () => {
        expect(format("{raw}", { raw: "{oops" })).toBe("{oops");
    });

    test("self-referential value throws an error", () => {
        expect(() => format("{a}", { a: "{a}" })).toThrow(SubstitutionError);
    });

    test("context is the fallback layer, data shadows it", () => {
        const f = new Formatter({ context: { lang: "en" } });
        expect(f.format("{lang}")).toBe("en");
        expect(f.format("{lang}", { lang: "fr" })).toBe("fr");
    });

    test("bare and dotted keys alike fall back through every tree", () => {
        const f = new Formatter({
            catalog: { y: "catalog" },
            context: { z: "context" },
        });
        expect(f.format("{x}", { x: "data" })).toBe("data");
        expect(f.format("{.x}", { x: "data" })).toBe("data");
        expect(f.format("{.y}")).toBe("catalog");
        expect(f.format("{z}")).toBe("context");
    });

    test("a lone dot is the whole data object", () => {
        expect(format("{.|type}", [1, 2])).toBe("array");
        expect(format("{.}", "hello")).toBe("hello");
    });
});

describe("missing keys", () => {
    test("keep leaves the placeholder as-is", () => {
        expect(format("a {nonexistent} b")).toBe("a {nonexistent} b");
    });

    test("empty substitutes nothing", () => {
        expect(
            format("a {nonexistent} b", undefined, { onMissing: "empty" }),
        ).toBe("a  b");
    });

    test("throw raises a SubstitutionError", () => {
        expect(() =>
            format("{nonexistent}", undefined, { onMissing: "throw" }),
        ).toThrow(SubstitutionError);
    });

    test("missing key with filters still runs the pipeline from undefined", () => {
        expect(format("{nonexistent|type}")).toBe("undefined");
    });
});

describe("filters", () => {
    test("type", () => {
        expect(format("{0|type}", [42])).toBe("number");
        expect(format("{0|type}", ["x"])).toBe("string");
        expect(format("{0|type}", [null])).toBe("null");
        expect(format("{0|type}", [[1]])).toBe("array");
        expect(format("{0|type}", [{ a: 1 }])).toBe("object");
        class FooBar {}
        expect(format("{0|type}", [new FooBar()])).toBe("FooBar");
    });

    test("join", () => {
        const data = { items: ["a", "b", "c"] };
        expect(format("{items|join{}}", data)).toBe("abc");
        expect(format("{items|join{, }}", data)).toBe("a, b, c");
        expect(format("{items|join}", data)).toBe("a,b,c");
    });

    test("filter argument is a template", () => {
        expect(
            format("{items|join[{sep}]}", { items: [1, 2, 3], sep: "-" }),
        ).toBe("1-2-3");
    });

    test("delimiters only match their own pair", () => {
        // the } of the inner placeholder does not close the [] argument
        expect(
            format("{.items|join[{.sep}]}", { items: [1, 2, 3], sep: "-" }),
        ).toBe("1-2-3");
        // a ] inside a {} argument is literal text
        expect(format("{.items|join{]}}", { items: [1, 2, 3] })).toBe("1]2]3");
        // a } inside a () argument is literal text
        expect(format("{.items|join(})}", { items: [1, 2, 3] })).toBe("1}2}3");
    });

    test("map redirect", () => {
        expect(
            format("{order|map{items.{.}}}", {
                order: [0, 2, 1, 2, 0, 1],
                items: ["a", "b", "c"],
            }),
        ).toBe("a,c,b,c,a,b");
    });

    test("arguments may be delimited with [] or () too", () => {
        const data = { items: ["a", "b", "c"] };
        expect(format("{items|join[+]}", data)).toBe("a+b+c");
        expect(format("{items|join(, )}", data)).toBe("a, b, c");
        expect(
            format("{role|switch[admin]{Administrator}}", { role: "admin" }),
        ).toBe("Administrator");
    });

    test("bare array stringifies", () => {
        expect(format("{items}", { items: [1, "two", 3] })).toBe("1,two,3");
    });

    describe("switch", () => {
        test("switch", () => {
            const template =
                "{role|switch[admin]{Administrator}[member]{Member}(Unknown role)}";
            expect(format(template, { role: "admin" })).toBe("Administrator");
            expect(format(template, { role: "member" })).toBe("Member");
            expect(format(template, { role: "guest" })).toBe("Unknown role");
        });

        test("no default", () => {
            expect(
                format("{role|switch[admin]{Administrator}}", {
                    role: "guest",
                }),
            ).toBe("");
        });
        test("unselected case is never evaluated", () => {
            const f = new Formatter();
            const template = "{x|switch[a](A)[b]({|cycle[p][q]})}";
            expect(f.format(template, { x: "a" })).toBe("A");
            // The cycle in the unselected case must not have advanced.
            expect(f.format("{|cycle(p)(q)}")).toBe("p");
            expect(f.format(template, { x: "b" })).toBe("q");
        });
    });

    test("filter from data", () => {
        const data = {
            name: "hello",
            shout: (value: unknown) => String(value).toUpperCase(),
        };
        expect(format("{name|shout}", data)).toBe("HELLO");
        expect(format("{|shout}", data)).toBe("UNDEFINED");
    });

    describe("map", () => {
        test("map", () => {
            const data = { items: [{ id: "a" }, { id: "b" }, { id: "c" }] };
            expect(format("{items|map[.id]|join[..]}", data)).toBe("a..b..c");
        });

        test("with .", () => {
            expect(format("{items|map[.]|join[-]}", { items: [1, 2, 3] })).toBe(
                "1-2-3",
            );
        });

        test("walks paths", () => {
            const data = { items: [{ a: { b: "x" } }, { a: { b: "y" } }] };
            expect(format("{items|map[.a.b]|join}", data)).toBe("x,y");
            expect(
                format("{rows|map[.1]|join}", {
                    rows: [
                        [1, 2],
                        [3, 4],
                    ],
                }),
            ).toBe("2,4");
        });

        test("leaves an unresolvable key empty", () => {
            const data = { items: [{ id: "a" }, {}] };
            expect(format("{items|map[.id]|join[..]}", data)).toBe("a..");
        });

        test("returns raw values, not strings", () => {
            const data = {
                items: [{ n: 1 }, { n: 2 }],
                check: (value: unknown) =>
                    Array.isArray(value) &&
                    value.every((v) => typeof v === "number")
                        ? "raw"
                        : "cooked",
            };
            expect(format("{items|map[.n]|check}", data)).toBe("raw");
        });

        test("on a non-array is a no-op", () => {
            expect(format("{x|map[.id]}", { x: "hello" })).toBe("hello");
        });

        test("without an argument is an error", () => {
            expect(() => format("{items|map}", { items: [] })).toThrow(
                SubstitutionError,
            );
        });

        test("a bare key template reads the catalog for every element", () => {
            const f = new Formatter({ catalog: { unit: "pts" } });
            expect(f.format("{items|map[unit]|join}", { items: [1, 2] })).toBe(
                "pts,pts",
            );
        });

        test("a key template can build a catalog key from the element", () => {
            const catalog = {
                msg: redirect("{lang}"),
                en: { languages: "Available languages:", comma: ", " },
                ja: { languages: "利用可能な言語:", comma: "、" },
                lang: {
                    en: { name: "English" },
                    es: { name: "Español" },
                    ja: { name: "日本語" },
                },
            };
            const f = new Formatter({
                catalog,
                context: {
                    lang: "en",
                    availableLanguages: ["en", "es", "ja"],
                },
            });
            const s =
                "{msg.languages} {availableLanguages|map[lang.{.}.name]|join[{msg.comma}]}";
            expect(f.format(s)).toBe(
                "Available languages: English, Español, 日本語",
            );
            f.context.values.lang = "ja";
            expect(f.format(s)).toBe(
                "利用可能な言語: English、Español、日本語",
            );
        });
    });

    test("unknown filter error", () => {
        expect(() => format("{x|nope}", { x: 1 })).toThrow(SubstitutionError);
    });
});

describe("choosers", () => {
    test("cycle", () => {
        const f = new Formatter();
        const seen = [0, 0, 0, 0].map(() => f.format("{|cycle{a}{b}{c}}"));
        expect(seen).toEqual(["a", "b", "c", "a"]);
    });

    test("stopping", () => {
        const f = new Formatter();
        const seen = [0, 0, 0, 0, 0].map(() =>
            f.format("{|stopping{a}{b}{c}}"),
        );
        expect(seen).toEqual(["a", "b", "c", "c", "c"]);
    });

    test("random", () => {
        const f = new Formatter({ rng: rngSequence([0, 0.5, 0.999]) });
        expect(f.format("{|random{a}{b}{c}}")).toBe("a");
        expect(f.format("{|random{a}{b}{c}}")).toBe("b");
        expect(f.format("{|random{a}{b}{c}}")).toBe("c");
    });

    test("sticky", () => {
        const f = new Formatter({ rng: rngSequence([0.99, 0, 0]) });
        expect(f.format("{|sticky{a}{b}{c}}")).toBe("c");
        expect(f.format("{|sticky{a}{b}{c}}")).toBe("c");
    });

    test("shuffle", () => {
        const f = new Formatter({
            rng: rngSequence([0.3, 0.7, 0.1, 0.9, 0.2, 0.6]),
        });
        const first = new Set(
            [0, 0, 0].map(() => f.format("{|shuffle{a}{b}{c}}")),
        );
        const second = new Set(
            [0, 0, 0].map(() => f.format("{|shuffle{a}{b}{c}}")),
        );
        expect(first).toEqual(new Set(["a", "b", "c"]));
        expect(second).toEqual(new Set(["a", "b", "c"]));
    });

    test("textually different substitutions keep separate state", () => {
        const f = new Formatter();
        expect(f.format("{|cycle{a}{b}}")).toBe("a");
        expect(f.format("{|cycle{x}{y}}")).toBe("x");
        expect(f.format("{|cycle{a}{b}}")).toBe("b");
        expect(f.format("{|cycle{x}{y}}")).toBe("y");
    });

    test("chooser also works mid-pipeline, ignoring its input", () => {
        const f = new Formatter({ rng: rngSequence([0]) });
        expect(f.format("{anything|random{a}{b}}", { anything: 1 })).toBe("a");
    });

    test("fresh formatter resets chooser state", () => {
        const template = "{|cycle{a}{b}}";
        const f = new Formatter();
        expect(f.format(template)).toBe("a");
        expect(new Formatter().format(template)).toBe("a");
    });
});

describe("catalogs and redirects", () => {
    const catalog = {
        msg: redirect("{lang}"),
        ctl: redirect("c.{inputType}"),
        en: { welcome: "Hello, {name}", bye: "Bye" },
        es: { welcome: "Hola, {name}", bye: "Adios" },
        c: {
            gamepad: { move: "Left stick" },
            keyboard: { move: "WASD" },
        },
    };

    test("resolves through a language redirect", () => {
        const f = new Formatter({
            catalog,
            context: { lang: "es", inputType: "keyboard" },
        });
        expect(f.lookup("msg.welcome", { name: "Ada" })).toBe("Hola, Ada");
        expect(f.lookup("msg.bye")).toBe("Adios");
    });

    test("resolves catalog keys through redirects too", () => {
        const f = new Formatter({
            catalog,
            context: { lang: "en", inputType: "gamepad" },
        });
        expect(f.format("{msg.welcome}", { name: "Ada" })).toBe("Hello, Ada");
        expect(f.format("{ctl.move}")).toBe("Left stick");
    });

    test("missing redirected key is itself", () => {
        const f = new Formatter({ catalog, context: { lang: "en" } });
        expect(f.lookup("msg.nope")).toBe("msg.nope");
    });

    test("redirects chain", () => {
        const chained = {
            a: redirect("b"),
            b: redirect("en"),
            en: { x: "hi" },
        };
        expect(new Formatter({ catalog: chained }).lookup("a.x")).toBe("hi");
    });

    test("redirect cycle is an error", () => {
        const cyclic = { a: redirect("b"), b: redirect("a") };
        expect(() => new Formatter({ catalog: cyclic }).lookup("a.x")).toThrow(
            SubstitutionError,
        );
    });

    test("redirect needing a missing context key is an error", () => {
        const f = new Formatter({
            catalog: { msg: redirect("{lang}"), en: { x: "hi" } },
        });
        expect(() => f.lookup("msg.x")).toThrow(SubstitutionError);
    });
});

describe("pickLanguage", () => {
    test("exact tag match", () => {
        expect(pickLanguage(["en-US", "en-GB"], ["en-GB"])).toBe("en-GB");
    });

    test("language-only match", () => {
        expect(pickLanguage(["en", "es"], ["es-ES"])).toBe("es");
    });

    test("no match", () => {
        expect(pickLanguage(["fr"], ["de"])).toBeUndefined();
    });
});
