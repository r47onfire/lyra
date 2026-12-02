# Configuration

## FormatterOptions

### Properties

#### catalog

The global string catalog: a nested tree of templates, functions and
redirects.

**Type:** `unknown`

#### context

Ambient context values, such as `lang` and `inputType`.

**Type:** `Record<string, unknown>`

#### rng

The randomness source for the chooser filters.

**Type:** `RandomSource`

#### onMissing

What a missing key does.

**Type:** `OnMissing`