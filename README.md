# Comp3500-SoftwareEngineering

[![Astro](https://img.shields.io/badge/Astro-BC52EE?style=flat-square&logo=astro&logoColor=white)](https://astro.build)
[![UnoCSS](https://img.shields.io/badge/UnoCSS-333333?style=flat-square&logo=unocss&logoColor=white)](https://unocss.dev)
[![Bun](https://img.shields.io/badge/Bun-F9F1E1?style=flat-square&logo=bun&logoColor=black)](https://bun.sh)

A static PC hardware storefront in Traditional Chinese, with product browsing, search, and detail pages. Custom build at `/build/` lets a customer assemble one part per category and read the total.

## Development

```sh
bun install
bun run astro dev --background
```

Use `bun run astro dev status` to find the local URL and `bun run astro dev stop` to stop the server.

## Checks and build

```sh
bun run check
bun test
bun run build
```

The production site is generated in `dist/`.
