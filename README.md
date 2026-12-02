# Lyra

A game-oriented string substitution library.

- **Templates** with `{key|filter{arg}}` placeholders -- Python
  `str.format`-flavored keys, Jinja-flavored pipes, and filter arguments that
  are delimited templates themselves (`{}`, `[]` or `()`), almost like `jq`
  filters but with strings.
- **Catalogs**: nested trees of templates addressed by dotted keys, Minecraft
  `.lang` style -- keys are abstract and nothing is looked up until a string is
  needed. A **redirect** node sends a key prefix into another namespace, which
  is how a `msg.` prefix resolves to the the current language without string
  hacks.
- **Context**: ambient values (`lang`, `inputType`, ...) supplied by the host,
  visible to dot keys and to redirect targets.
- **Choosers**: Inform-style substitutions that vary from call to call --
  random, cycling, stopping, shuffle-bag, sticky -- with their state kept in the
  format context.

## Quick start

```ts
import { Formatter, redirect, pickLanguage } from "@r47onfire/lyra";

const catalog = {
    msg: redirect("{lang}"),
    en: { welcome: "Hello, {.name}! You have {.items.length} items." },
    es: { welcome: "Hola, {.name}! Tienes {.items.length} cosas." },
    ja: {
        welcome:
            "こんにちは、{.name}さん！{.items.length}個のアイテムをお持ちです。",
    },
};

const lang = pickLanguage(Object.keys(catalog), navigator.languages);
const fmt = new Formatter({ catalog, context: { lang } });

fmt.lookup("msg.welcome", { name: "Ada", items: ["rope", "lamp"] });
// -> "Hello, Ada! You have 2 items." (with lang === "en")
// -> "Hola, Ada! Tienes 2 cosas." (with lang === "es")
// -> "こんにちは、Adaさん！2個のアイテムをお持ちです。" (with lang === "ja")
```

One-shot formatting without a catalog is just `format(template, data)`.

## Template syntax

A placeholder is a pipeline: an optional key, then any number of filters.

```text
{.player.name}
{.0|type}
{msg.welcome}
{.items|join{, }}
{.role|switch{admin}{Administrator}{member}{Member}{Unknown role}}
{|cycle{Hello}{Hi}{Hey}}
{{.lang}.msg}
{.availableLanguages|map[lang.{.}.name]|join[{msg.comma}]}
```

- **Keys** are dotted paths looked up in order: the call's data, then the
  catalog, then the context values (`{.player.name}`, `{msg.welcome}` -- a
  leading dot is optional and changes nothing). A lone dot (`{.}`) is the data
  itself. Arrays expose their indices and a `length` key (`{.items.length}`).
- **Nested keys**: a key may itself contain placeholders, which are formatted
  first to produce the key: `{{.lang}.msg}`.
- **Headless pipelines**: with no key, the initial value is null and the first
  filter acts as a source. This is how the choosers are used.
- **Filters** are functions found by name in the data, the catalog, the context,
  or the built-ins (in that order). A filter receives the pipeline's current
  value _raw_ (so `join` sees the actual array) plus its arguments, and returns
  the next value; the final value is stringified.
- **Filter arguments are templates**, formatted in the same data and context --
  but _lazily_: an argument is only formatted when the filter asks for it, so an
  unselected `switch` case or an unchosen `cycle` option is never evaluated. A
  placeholder used inside an argument needs its own braces:
  `{.x|switch{b}{{|cycle{p}{q}}}}`. An argument's delimiters may be `{}`, `[]`
  or `()` -- pick the pair its own text does not contain; `[]` suits arguments
  that contain placeholders, like `map`'s key templates.
- **Composition**: a string stored in a tree is itself a template. If `greeting`
  is `"Hello, {.name}"`, then `{.greeting}` expands it. Composition recurses up
  to a depth cap; a self-referential value is an error, not a hang. (A stored
  string that does not parse as a template is used raw.)
- **Escapes**: a backslash escapes the next character anywhere, so `\{`, `\}`
  and `\|` are literals.
- **Missing keys**: by default a missing key with no filters is left in the
  output as-is (`onMissing: "keep"`); `"empty"` substitutes nothing and
  `"throw"` raises a `SubstitutionError`. A missing key _with_ filters runs the
  pipeline starting from `undefined`.

## Built-in filters

| Filter               | Meaning                                                                                                                                                                                                                                                                             |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `type`               | The value's type name: `null`, `array`, its `.constructor.name`, or its `typeof`.                                                                                                                                                                                                   |
| `join{sep}`          | Joins an array, formatting each element. The separator is its first argument (default `,`); `join{}` joins with nothing.                                                                                                                                                            |
| `map[key template]`  | Formats its argument as a key template once per element of an array, with the element as the data, and resolves each resulting key: a bare dot-path like `.id` plucks that field, and `lang.{.}.name` builds a catalog key from the element. Returns the raw values as a new array. |
| `switch{k}{body}...` | Alternating key/body argument pairs; the first key whose formatted text equals the stringified input wins, and its body is the result. A trailing lone argument is the default body.                                                                                                |
| `random{...}`        | A random option, every time.                                                                                                                                                                                                                                                        |
| `cycle{...}`         | Options in order, wrapping around forever.                                                                                                                                                                                                                                          |
| `stopping{...}`      | Options in order, then the last one forever.                                                                                                                                                                                                                                        |
| `shuffle{...}`       | Each option once before any repeats, in random order.                                                                                                                                                                                                                               |
| `sticky{...}`        | One random option, the same forever after.                                                                                                                                                                                                                                          |

The choosers ignore their input value. Their state is keyed by the filter name
and the encoded argument sources -- two textually different substitutions never
share state -- and is stored in the format context, so it lives exactly as long
as the context does: a fresh `Formatter` resets every cycle and re-rolls every
sticky. The randomness source is the context's `rng` (default `Math.random`),
which a host can seed for deterministic tests and replays.

## Catalogs and redirects

A catalog is a plain nested tree: records, arrays, strings, functions, and
redirects. `lookup(key, data)` resolves a key and formats what it finds; a
missing key returns itself

A redirect is created with `redirect(target)`, where the target is a _key
template_ whose `{name}` placeholders are filled from the context only:

```ts
const catalog = {
    msg: redirect("{lang}"), // msg.welcome -> en.welcome when lang is "en"
    ctl: redirect("c.{inputType}"), // ctl.move -> c.gamepad.move on a gamepad
    en: { welcome: "Welcome!" },
    es: { welcome: "¡Bienvenidos!", }
    c: {
        gamepad: { move: "Left stick" },
        keyboard: { move: "WASD" },
    },
};
```

Redirects resolve during key lookup, never during string substitution; they may
sit at any depth and may chain (up to a hop limit -- a cycle is an error). Note
that a redirect lives at the _alias_ key (`msg`, `ctl`): a target that routes
back through the redirect's own key is a cycle, by the same rule as symlinks.

`pickLanguage(available, preferred)` picks the best available language tag for a
list of preferred tags, scoring exact matches above language-only matches via
`Intl.Locale`.

## Development

- `bun test` -- the test suite
- `bun run build` -- bundle `src/` into `dist/`
- Source files go in `src/`, test files in `test/`
