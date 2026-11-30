import { describe, expect, test } from "bun:test";
import { Formatter, Redirect, autopropertyDeep, redirect } from "../src/index";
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

test("inherited names autovivify instead of returning the member", () => {
    const x = autopropertyDeep();
    x.constructor.label = "b";
    x.hasOwnProperty.label = "c";
    expect(x.constructor).toEqual({ label: "b" });
    expect(x.hasOwnProperty).toEqual({ label: "c" });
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

test("the built tree works directly as a Formatter catalog", () => {
    const strings = autopropertyDeep();
    strings.msg = redirect("{lang}");
    strings.en.welcome = "Hello, {name}";
    strings.es.welcome = "Hola, {name}";
    const f = new Formatter({ catalog: strings, context: { lang: "es" } });
    expect(f.lookup("msg.welcome", { name: "Ada" })).toBe("Hola, Ada");
});
