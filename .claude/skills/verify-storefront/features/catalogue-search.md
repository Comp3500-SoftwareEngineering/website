# Catalogue search

A shopper types in the header search box and sees only matching products on `/products/`, with a live count and a way to clear the search.

## Sub-features

- `search-match` shows only matching products and updates `Products: N`.
- `search-empty` shows the empty state when nothing matches.
- `search-clear` removes the query and restores the full list.

## How to get to it (user POV)

- Type in `Search components` in the header on any page, then press Enter or choose `Search products`.
- Open `/products/?q=<query>` directly.

## Driving it with agent-browser

Preconditions: baseline.

- **Search.** Run `B open http://localhost:4399/`, `B fill '#site-search' 'ryzen'`, `B find role button click --name 'Search products'`, then `B wait --fn "document.querySelector('#result-count')?.textContent === 'Products: 2'"`. The URL has `q=ryzen` and two `[data-product]` items are visible.
- **Empty.** Search `zzzz`. `#result-count` reads `Products: 0` and `#empty-results` is visible.
- **Clear.** Run `B click '#empty-results a'`. The result is `Products: 32` and the URL has no `q`.

## Gotchas

- Search ignores case, spaces and punctuation, and full-width digits match too. `990pro` finds `990 PRO`.
- Hidden products stay in the DOM. Count visible ones with `[data-product]` items that have no `[hidden]` ancestor.
