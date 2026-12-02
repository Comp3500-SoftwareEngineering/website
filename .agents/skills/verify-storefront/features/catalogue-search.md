# Catalogue search

A shopper types in the header search box and sees only matching products on `/products/`, with a live count and two ways to clear the search.

## Sub-features

- `search-match` shows only matching products and updates `Products: N`.
- `search-empty` shows the empty state when nothing matches.
- `search-clear` removes the query and restores the full list, from the empty state or from the `Clear search ×` link in `#search-state`.

## How to get to it (user POV)

- Type in `Search components` in the header on any page, then press Enter or choose `Search products`.
- Open `/products/?q=<query>` directly.

## Driving it with agent-browser

Preconditions: baseline.

- **Search.** Run `B open http://localhost:4399/`, `B fill '#site-search' 'ryzen'`, `B find role button click --name 'Search products'`, then `B wait --fn "document.querySelector('#result-count')?.textContent === 'Products: 2'"`. The URL has `q=ryzen`, `#search-summary` reads `Results for “ryzen”`, and two `[data-product]` items are visible. The header form does a full page load, not a client navigation.
- **Empty.** Search `zzzz`. `#result-count` reads `Products: 0` and `#empty-results` is visible.
- **Clear.** Run `B click '#empty-results a'`. The result is `Products: 32`, the URL has no `q`, and `#site-search` is empty. `#search-state` is visible while any query is active and its link clears too.

## Gotchas

- Search ignores case, spaces and punctuation, and full-width digits match too. `990pro` finds `990 PRO` (`Products: 1`).
- Clearing keeps an active category: the link points to `/products/?category=<id>`, not `/products/`.
- Hidden products stay in the DOM. Count visible ones with `[data-product]` items that have no `[hidden]` ancestor.
