# Implementation: Check build

## Source files

| File | Responsibility |
| --- | --- |
| `src/data/products.ts` | Catalogue metadata used by the checks |
| `src/lib/compatibility-rules.ts` | Comparisons, messages, and headroom |
| `src/lib/check-build.ts` | Apply applicable rules and assemble the result |
| `src/lib/part-advice.ts` | Suggested builds, reasons, and price totals |
| `src/lib/suitable-parts.ts` | Suitable-part decisions |
| `src/pages/check.astro` | Form, presets, selection updates, and result display |
| `tests/compatibility.test.ts` | Automated checks |

The page starts with 高性能 selected. Applying a preset fills all eight groups. Changing a part refreshes suitable marks, and submitting the form runs the check.

## Validation

Run from the project root:

```sh
bun test
bun run check
bun run build
```

Tests cover the [validation examples](specification.md#validation-examples), power boundaries, optional parts, catalogue preservation, preset validity and totals, and suitable marks with complete and incomplete selections.

The test command reports the current pass count. Astro checks the types and builds the static pages into `dist/`.
