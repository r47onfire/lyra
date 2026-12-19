import { expect, test } from "bun:test";
import {
    Formatter,
    NestedCatalog,
    Redirect,
    autopropertyDeep,
    mergeNamespace,
    redirect,
} from "../src/index";
test("builds a nested tree by assignment alone", () => {
    const x = autopropertyDeep();
    x.foo.bar.baz = 1;
    expect(x).toEqual({ foo: { bar: { baz: 1 } } });
});

test("underlying tree is plain objects", () => {
    const raw: Record<string, any> = {};
    const x = autopropertyDeep(raw);
    x.en.msg.welcome = "Hello";
    expect(raw).toEqual({ en: { msg: { welcome: "Hello" } } });
    expect(JSON.stringify(raw)).toBe('{"en":{"msg":{"welcome":"Hello"}}}');
});

test("identity is stable across reads", () => {
    const x = autopropertyDeep();
    expect(x.foo).toBe(x.foo);
    expect(x.foo.bar).toBe(x.foo.bar);
});

test("intrinsic behavior is not changed", () => {
    const x = autopropertyDeep();
    x.a.b = 1;
    expect(String(x.a)).toBe("[object Object]");
    expect(`${x.a}`).toBe("[object Object]");
    expect(Object.keys(x.a)).toEqual(["b"]);
});

test("probed name becomes a namespace after one explicit assignment", () => {
    const x = autopropertyDeep();
    const loose = x as any;
    loose.toString = {};
    loose.toString.label = "a";
    expect(loose.toString).toEqual({ label: "a" });
});

test("__proto__ is just a normal key now", () => {
    const x = autopropertyDeep();
    x.__proto__.polluted = 1;
    expect(x.__proto__).toEqual({ polluted: 1 });
    expect(({} as any).polluted).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(x, "__proto__")).toBeTrue();
});

test("symbol probes create nothing", () => {
    const x = autopropertyDeep();
    x.a.b = 1;
    void (x as any)[Symbol.toPrimitive];
    void (x as any)[Symbol.iterator];
    String(x.a);
    expect(Object.keys(x)).toEqual(["a"]);
});

test("then and toJSON probes create nothing", () => {
    const x = autopropertyDeep();
    x.a.b = 1;
    void (x as any).then;
    JSON.stringify(x);
    expect(x).toEqual({ a: { b: 1 } });
    expect(Object.keys(x.a)).toEqual(["b"]);
});

test("awaiting the tree does not break it", async () => {
    const x = autopropertyDeep();
    x.a = 1;
    const resolved = await x;
    expect(resolved).toBe(x);
    expect(Object.keys(x)).toEqual(["a"]);
});

test("assigned plain objects extend lazily; arrays and instances do not", () => {
    const x = autopropertyDeep();
    x.cfg = { deep: {} };
    x.cfg.deep.leaf = 5;
    expect(x.cfg).toEqual({ deep: { leaf: 5 } });

    x.list = [1, 2];
    expect(x.list.length).toBe(2);
    expect(x.list[5]).toBeUndefined();
    expect(x.list).toEqual([1, 2]);

    const r = redirect("{lang}");
    x.msg = r;
    expect(x.msg).toBe(r);
    expect(x.msg).toBeInstanceOf(Redirect);
});

test("frozen node reads missing keys as undefined instead of throwing", () => {
    const x = autopropertyDeep();
    x.a.b = 1;
    Object.freeze(x.a);
    expect((x.a as any).missing).toBeUndefined();
    expect(x.a.b).toBe(1);
});

test("a child of a frozen node is returned raw, not wrapped", () => {
    const raw: Record<string, any> = { child: { leaf: 1 } };
    Object.freeze(raw);
    const x = autopropertyDeep(raw);
    expect(x.child).toBe(raw.child);
    expect(x.child.leaf).toBe(1);
});

test("the in operator agrees with reads, and creates nothing", () => {
    const x = autopropertyDeep();
    expect("anything" in x).toBeTrue();
    expect(Reflect.has(x, "anything")).toBeTrue();
    expect(Object.keys(x)).toEqual([]);
    expect("toString" in x).toBeTrue();
    expect("then" in x).toBeFalse();
    expect("toJSON" in x).toBeFalse();
    x.a = 1;
    expect("a" in x).toBeTrue();
});

test("in on a frozen node reports only what is really there", () => {
    const x = autopropertyDeep();
    x.a.b = 1;
    Object.freeze(x.a);
    expect("b" in x.a).toBeTrue();
    expect("missing" in x.a).toBeFalse();
});

test("a filter keeps rejected keys ordinary", () => {
    const noDunders = (key: string) => !key.startsWith("__");
    const x = autopropertyDeep({}, noDunders);
    expect((x as any).__getattr__).toBeUndefined();
    expect("__getattr__" in x).toBeFalse();
    expect(Object.keys(x)).toEqual([]);
    x.en.welcome = "Hello";
    expect(x.en.welcome).toBe("Hello");
    expect("en" in x).toBeTrue();
    // the filter applies at any depth
    expect((x.en as any).__getattr__).toBeUndefined();
    expect("__getattr__" in x.en).toBeFalse();
});

test("a filtered key that is really there reads back, unextended", () => {
    const noDunders = (key: string) => !key.startsWith("__");
    const x = autopropertyDeep({}, noDunders);
    (x as any).__meta__ = { leaf: 1 };
    expect("__meta__" in x).toBeTrue();
    expect((x as any).__meta__).toEqual({ leaf: 1 });
    expect((x as any).__meta__.missing).toBeUndefined();
});

test("the built tree works directly as a Formatter catalog", () => {
    const strings = autopropertyDeep();
    strings.msg = redirect("{lang}");
    strings.en.welcome = "Hello, {name}";
    strings.es.welcome = "Hola, {name}";
    const f = new Formatter({ catalog: strings, context: { lang: "es" } });
    expect(f.lookup("msg.welcome", { name: "Ada" })).toBe("Hola, Ada");
});

test("mergeNamespace deep-assigns into shared prefixes", () => {
    const catalog: Record<string, any> = { en: { msg: { hello: "Hello" } } };
    mergeNamespace(catalog, { en: { msg: { bye: "Bye" }, other: "x" } });
    expect(catalog).toEqual({
        en: { msg: { hello: "Hello", bye: "Bye" }, other: "x" },
    });
});

test("NestedCatalog literal is completeness-checked", () => {
    const en: NestedCatalog<"msg.hello" | "msg.bye"> = {
        msg: { hello: "Hello", bye: "Bye" },
    };
    expect(en.msg.hello).toBe("Hello");
});
