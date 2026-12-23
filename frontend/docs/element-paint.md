# Element paint (optional presentation overrides)

Paint directives customize the existing component and dependency symbols without changing a map's strategic meaning, node coordinates, links, evolution or sourcing decisions. Existing maps without paint directives render exactly as before, and the original and Presentation themes remain selectable independently.

## Syntax

Place each directive on its own line. Quote names using double quotes, match the rendered component name exactly (including case), and for links match the source and destination in their declared direction.

```text
title Colour and ownership review
style presentation
component Checkout [0.80,0.25]
component Storage [0.35,0.70]
Checkout->Storage
paint component "Checkout" fill #dbeafe stroke #1e40af
paint component "Storage" stroke #166534
paint link "Checkout" "Storage" stroke #7c3aed
note Checkout is operated in-house [0.70,0.10]
note Storage is operated by a partner [0.25,0.45]
```

Supported forms:

| Target | Syntax |
| --- | --- |
| Component fill | `paint component "Name" fill #RGB` |
| Component stroke | `paint component "Name" stroke #RRGGBB` |
| Both component fields | `paint component "Name" fill #RGB stroke #RRGGBB` (either field order) |
| Directed link stroke | `paint link "Start" "End" stroke #RRGGBB` |

Each colour is a three- or six-digit hexadecimal RGB literal. Named colours, alpha/opacity, CSS expressions, `url(...)`, link fill, and arbitrary symbol or line-width changes are not part of this grammar. Component fields can each appear once per directive; use separate directives for later overrides. The paint name grammar accepts ordinary characters and the escaped sequences `\"` (literal quote), `\\` (literal backslash), and `\n` (line break). Use literal square brackets inside the quoted paint name, for example `paint component "Service [A]" fill #abc`.

Malformed explicit directives report a parse diagnostic instead of silently creating dependencies, including unquoted names with a paint-like field, such as `paint link A->B stroke #123`. Legacy dependency names beginning with `paint link` or `paint component` are unchanged unless the unquoted line also expresses a paint field followed by a colour-like value (`#...` or `url(...)`). Quote an entire dependency endpoint if its literal name includes such a field/value suffix. Quoted endpoint names, named flow labels and semicolon dependency contexts are not interpreted as paint fields.

## Precedence and scope

- The selected theme supplies defaults. Explicit component fill and stroke override their matching theme fields **independently**; the last directive for the same exact name and field wins. A later stroke does not reset a previous fill.
- For a link from `Start` to `End`, the last matching stroke wins. The reverse direction is independent. Parallel declarations with the same source/destination names share this paint override; paint does not create or remove links.
- Paint is applied to the supported component symbols rendered through the component renderer (ordinary components and its supported variants) and projected dependency link strokes. Anchor-specific rendering and other independently styled symbols are not recoloured by these directives. Unmatched target names do not create elements. Flow-specific strokes, evolved-link styles, interactive hover/selection/highlighting, and other theme semantics can still determine the displayed appearance.
- `paint` configures presentation only. A colour is not automatically interpreted as risk, ownership, technical debt, or a decision.

## Readable and accessible maps

If colours carry important meaning, **also put that meaning in words**: a component name, a regular map note, annotation, or link context. The example explicitly names ownership using notes, so it still works for a reader who cannot distinguish the colours. Do not rely on colour alone.

Maps with configured paint fields include a named, non-drawing SVG textual legend, **Custom element paint**. It describes the effective configured component names, fill and stroke values, and directed link names/strokes. Repeated overrides are summarized using their effective last-field values; unmatched targets are described as configured rather than claimed to be visible. The legend is part of the SVG accessibility representation and exported SVG description, not a visual panel or geometrical overlay. Maps without paint directives have no additional legend. SVG-to-PNG conversion preserves pixels but cannot preserve the SVG accessibility structure; include the textual explanation alongside raster exports if readers need it.

To review a map, compare the original theme and Presentation theme and check that named notes/contexts, contrast and geometry are readable. Different colours do not change the underlying dependencies or positions.
