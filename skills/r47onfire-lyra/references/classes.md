# Classes

## catalog

### `Redirect`
A catalog node that redirects a key prefix to another key.

When a lookup reaches a redirect, the rest of the key continues at the
redirect's target. The target is a key template: `{name}` placeholders in it
are filled from the format context (and only the context -- the catalog's
structure never depends on the data of an individual call), so
`redirect("{lang}")` at the key `msg` sends `msg.welcome` to `en.welcome`
when the context's `lang` is `en`.

Redirects may appear at any depth and may chain, up to a hop limit.
```ts
constructor(target: string): Redirect
```
**Properties:**
- `target: string`

## format

### `Formatter`
A formatter bound to a catalog and a context.

Key lookup order is: the data passed to the call, then the catalog, then the
context values. A key may start with a dot, which changes nothing, except
that a lone dot is the data itself. Filter names use the same order, then the
built-in filters.
```ts
constructor(options: FormatterOptions): Formatter
```
**Properties:**
- `context: FormatContext`
**Methods:**
- `format(template: string, data?: unknown): string` — Formats a template against per-call data.
- `lookup(key: string, data?: unknown): string` — Resolves a catalog key (following redirects) and formats the string found
there against per-call data. A missing key returns the key itself,
Minecraft `.lang` style; a non-string value is stringified.

## parse

### `SubstitutionError`
An error in a template or while formatting one.
*extends `Error`*
```ts
constructor(message?: string): SubstitutionError
```
