# Product detail

A shopper opens one product, reads its photo, details and full specifications, and returns to where they came from.

## Sub-features

- `detail-open` shows the category, the name as `h1`, spec, price, code, the photo and a `Full specifications` table, with the page title `<name> | Comp3500-SoftwareEngineering`.
- `detail-back` returns to the category, or to the search results when the shopper arrived from a search.
- `detail-all` is a second link, `← Back to All Components`, to the unfiltered catalogue.

## How to get to it (user POV)

- Any product card on `/` or `/products/`, with or without a search or category active.
- `/products/<slug>/` directly.
- The part link in the custom build summary.

## Driving it with agent-browser

Preconditions: baseline.

- **Open.** Run `B open http://localhost:4399/products/` and `B click 'main .product-link[href^="/products/ryzen-5-7600/"]'`. `main h1` reads `Ryzen 5 7600`, `main img` ends in `/images/products/ryzen-5-7600.webp`, `#product-specifications` reads `Full specifications`, and the table has 5 `th[scope=row]` rows.
- **Back, no search.** The link `[data-catalogue-return]` reads `← Back to Processors` with href `/products/?category=processors`. Click it. `Products: 4` and the heading reads `Processors`.
- **Back, from a search.** Open `/products/?q=ryzen&category=processors`, then click `main .product-link[href^="/products/ryzen-5-7600/"]`. `[data-catalogue-return]` reads `← Back to search results` with href `/products/?q=ryzen&category=processors`. Click it. `#site-search` holds `ryzen` and `#search-summary` reads `Results for “ryzen”`.

- **All components.** The link after `[data-catalogue-return]` reads `← Back to All Components` with href `/products/`.

## Gotchas

- Card links carry `?q=` (and `?category=`) only while a non-blank query is active. The back link is rewritten by a script after the page loads, so wait for `[data-catalogue-return]` to say what you expect.
- Products without a photo show `Product image coming soon` instead of an image. In the current catalogue every product has a photo, so that state cannot be reached.
