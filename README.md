# COMP3500 PC storefront

A Traditional Chinese PC-parts catalogue built with Astro, TypeScript, and UnoCSS.
The build checker offers three suggested configurations, marks suitable parts, and checks compatibility across eight part groups.

## Run locally

Use Node.js 22.23.4 or later and Bun.

```sh
bun install
bun astro dev --background
```

Open the local URL printed by Astro. Manage the background server with:

```sh
bun astro dev status
bun astro dev logs
bun astro dev stop
```

## Validate changes

```sh
bun test
bun run check
bun run build
```

The tests cover compatibility rules, suggested configurations, prices, and suitable-part marks.
Astro checks the TypeScript and components, then builds the static site into `dist/`.

## Project files

- `src/pages/`: home page, product catalogue, and build checker.
- `src/components/` and `src/layouts/`: shared page markup.
- `src/data/products.ts`: catalogue specifications and prices.
- `src/lib/`: compatibility rules, build checks, presets, and suitable-part marks.
- `src/styles/global.css` and `tokens.css`: shared styles and theme values.
- `tests/compatibility.test.ts`: automated tests.

See [the compatibility-check documentation](docs/compatibility-check/README.md) for the feature specification, design, and current limits.
