# Functions

## autoproperty

### `autopropertyDeep`
Wraps a plain object (a fresh one by default) so that any missing string key
read through it creates a new empty namespace on the spot, at any depth.
(Arrays and class instances are ignored; only plain objects are extended, and
only if it's not a well-known key like `then` or `valueOf` or `constructor`.)
Existence (`in`, `Reflect.has`) uses the same logic, so a key that would be
auto-created if gotten counts as present even if it doesn't currently exist.

The optional filter can exempt keys from all of this; an exempt key is
treated as an ordinary property, so reads and existence checks alike see only
what is really there.

The optional type parameter types the tree's shape (see
NestedCatalog), so paths and leaf types are checked. Note the type
claims the whole tree exists from the start: it catches typo'd paths, not
forgotten assignments. For completeness checking, author the tree as a
literal typed with NestedCatalog and merge it with mergeNamespace.
```ts
autopropertyDeep<T>(root: object, filter?: AutopropertyFilter): T
```
**Parameters:**
- `root: object` — default: `{}`
- `filter: AutopropertyFilter` (optional)
**Returns:** `T`

### `mergeNamespace`
Deep-assigns `source` into `target`, creating intermediate namespaces as
needed (via autopropertyDeep), and returns `target`. This is how
separately-authored catalogs merge into one tree: each author type-checks
their own literal against their own keys, and the host merges them here
without pre-creating the shared prefixes.
```ts
mergeNamespace<T>(target: T, source: object): T
```
**Parameters:**
- `target: T`
- `source: object`
**Returns:** `T`

## catalog

### `redirect`
Creates a Redirect node for a catalog tree.
```ts
redirect(target: string): Redirect
```
**Parameters:**
- `target: string`
**Returns:** `Redirect`

### `resolveKey`
Resolves a dotted key against a tree, following redirects.
```ts
resolveKey(root: unknown, key: string, context: Record<string, unknown>): unknown
```
**Parameters:**
- `root: unknown`
- `key: string`
- `context: Record<string, unknown>`
**Returns:** `unknown` — `undefined` when the key does not resolve (a missing segment, a
  segment applied to a leaf value, or an empty tree)
**Throws:** SubstitutionError - For a redirect whose target needs a
  missing context key, and redirect cycles

## format

### `stringifyValue`
Turns a pipeline's final value into output text.
```ts
stringifyValue(value: unknown): string
```
**Parameters:**
- `value: unknown`
**Returns:** `string`

### `format`
One-shot formatting with a throwaway formatter: no catalog, empty context.
```ts
format(template: string, data?: unknown, options?: FormatterOptions): string
```
**Parameters:**
- `template: string`
- `data: unknown` (optional)
- `options: FormatterOptions` (optional)
**Returns:** `string`

## locale

### `pickLanguage`
Picks the best match for `preferred` out of `available`, or `undefined` when
nothing scores at all. Ties go to the earliest available language.
```ts
pickLanguage(available: string[], preferred: string[]): string | undefined
```
**Parameters:**
- `available: string[]`
- `preferred: string[]`
**Returns:** `string | undefined`

## parse

### `parseTemplate`
Parses a template string into a node list. Throws a SubstitutionError
on malformed templates.
```ts
parseTemplate(src: string): TemplateNode[]
```
**Parameters:**
- `src: string`
**Returns:** `TemplateNode[]`
