---
description: "A game-oriented string substitution library: dotted-key catalogs with redirects, pipe filters with template arguments, and Inform-style random text. Also: strings, templates, substitution, i18n, localization, games."
license: AGPL-3.0-only
name: r47onfire-lyra
---

# @r47onfire/lyra

A game-oriented string substitution library: dotted-key catalogs with redirects, pipe filters with template arguments, and Inform-style random text.

## Quick Start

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

## Configuration

**FormatterOptions** (4 options — see references/config.md)

## Quick Reference

**autoproperty:** `autopropertyDeep` (Wraps a plain object (a fresh one by default) so that any missing string key
read through it creates a new empty namespace on the spot, at any depth), `mergeNamespace` (Deep-assigns `source` into `target`, creating intermediate namespaces as
needed (via autopropertyDeep), and returns `target`), `AutopropertyFilter` (Decides whether a missing key may be turned into a namespace), `AutoNamespace` (A self-extending namespace tree), `NestedCatalog` (The nested namespace shape for a set of dotted keys: the type of the tree you
get by assigning every key's leaf through autopropertyDeep)
**catalog:** `redirect` (Creates a Redirect node for a catalog tree), `resolveKey` (Resolves a dotted key against a tree, following redirects), `Redirect` (A catalog node that redirects a key prefix to another key)
**format:** `stringifyValue` (Turns a pipeline's final value into output text), `format` (One-shot formatting with a throwaway formatter: no catalog, empty context), `Formatter` (A formatter bound to a catalog and a context), `OnMissing` (What a missing key does when it has no filters to consume it), `LazyArg`, `FormatContext` (The ambient state shared by every format operation of one formatter), `FilterHelpers` (What a filter is given to work with besides its input value and arguments), `FilterFunction` (A filter receives the pipeline's current value (raw, not stringified) plus
its arguments, and returns the next value)
**locale:** `pickLanguage` (Picks the best match for `preferred` out of `available`, or `undefined` when
nothing scores at all)
**parse:** `parseTemplate` (Parses a template string into a node list), `SubstitutionError` (An error in a template or while formatting one), `TextNode` (A literal run of text in a template), `TemplateArg` (A delimited template used as a filter argument), `FilterCall` (One filter invocation in a pipeline: a name plus its arguments), `PlaceholderNode` (A `{), `TemplateNode`
**builtins:** `builtinFilters`

## References

Load these on demand — do NOT read all at once:

- When calling any function → read `references/functions.md` for full signatures, parameters, and return types
- When using a class → read `references/classes.md` for properties, methods, and inheritance
- When defining typed variables or function parameters → read `references/types.md`
- When using exported constants → read `references/variables.md`
- When configuring options → read `references/config.md` for all settings and defaults

## Links

- [Repository](https://github.com/r47onfire/lyra)