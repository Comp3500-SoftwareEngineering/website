# Product detail

A shopper opens one product and returns to its category.

## Sub-features

- `detail-open` shows the name as `h1`, price, spec and the page title `<name> | Comp3500-SoftwareEngineering`.
- `detail-back` returns to `/products/?category=<id>` with that category selected.

## How to get to it (user POV)

- Any product card on `/` or `/products/`.
- `/products/<slug>/` directly.
- The part link in the custom build summary.

## Driving it with agent-browser

Preconditions: baseline.

- **Open.** Run `B open http://localhost:4399/products/` and `B click 'main .product-link[href="/products/ryzen-5-7600/"]'`. `main h1` reads `Ryzen 5 7600`.
- **Back.** Run `B click 'main a[href="/products/?category=processors"]'`. `Products: 4` and the heading reads `Processors`.

## Gotchas

- Products without a photo show `Product image coming soon` instead of an image. That is expected.
