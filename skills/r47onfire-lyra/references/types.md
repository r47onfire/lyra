# Types & Enums

## autoproperty

### `AutoNamespace`
A self-extending namespace tree: every string key is readable and writable.
`constructor` and `hasOwnProperty` are declared explicitly because they
autovivify like any other key at runtime, but TypeScript would otherwise type
them as the inherited `Object` members. (`toString` and `valueOf` keep their
inherited types on purpose: they are probed keys and do not autovivify.)
**Properties:**
- `constructor: any`
- `hasOwnProperty: any`

## format

### `OnMissing`
What a missing key does when it has no filters to consume it.
```ts
"keep" | "empty" | "throw"
```

### `LazyArg`
**Properties:**
- `source: string` — The raw source text between the argument's delimiters.

### `FormatContext`
The ambient state shared by every format operation of one formatter.
**Properties:**
- `values: Record<string, unknown>` — Ambient values (`lang`, `inputType`, ...) that keys and redirect targets
can see.
- `rng: () => number` — The randomness source for the chooser filters. Defaults to `Math.random`.
- `state: Map<string, unknown>` — Per-instance state for stateful filters, keyed by the filter's encoded
arguments.

### `FilterHelpers`
What a filter is given to work with besides its input value and arguments.
**Properties:**
- `context: FormatContext`

### `FilterFunction`
A filter receives the pipeline's current value (raw, not stringified) plus
its arguments, and returns the next value. The final value of a pipeline is
stringified.
```ts
(value: unknown, args: LazyArg[], helpers: FilterHelpers) => unknown
```

## parse

### `TextNode`
A literal run of text in a template.
**Properties:**
- `kind: "text"`
- `text: string`

### `TemplateArg`
A delimited template used as a filter argument. The delimiters may be `{}`,
`[]` or `()` (and must match), so an argument can use whichever pair its own
text does not contain: `[]` suits arguments that contain placeholders, like
`map[lang.{.}.name]`.
**Properties:**
- `nodes: TemplateNode[]`
- `source: string` — The raw source text between the delimiters.

### `FilterCall`
One filter invocation in a pipeline: a name plus its arguments.
**Properties:**
- `name: string`
- `args: TemplateArg[]`

### `PlaceholderNode`
A `{...}` substitution.
**Properties:**
- `kind: "placeholder"`
- `key: TemplateNode[] | undefined` — The key, as a template: it may itself contain placeholders (nested keys),
which are formatted first to produce the dotted key string. Null for a
headless pipeline.
- `filters: FilterCall[]`
- `source: string` — The raw source text of this placeholder, braces included.

### `TemplateNode`
```ts
TextNode | PlaceholderNode
```
