# Catalogue search

A shopper searches from the header. A search window lists matching parts as they type, Enter shows them on `/products/` with a live count, and there are two ways to clear the search.

## Sub-features

- `search-window` opens when the header search field is clicked. It lists matches as links, shows `No components found` with `Clear search` for none, and closes with Escape or the arrow.
- `search-match` shows only matching products and updates `Products: N`.
- `search-empty` shows the empty state when nothing matches.
- `search-clear` removes the query and restores the full list, from the empty state or from the `Clear search ×` link in `#search-state`.

## How to get to it (user POV)

- Click or tap `Search components` in the header on any page. The search window opens and typing happens there.
- Tab to the header field, type, and press Enter (focus alone does not open the window).
- The `Search products` button beside the header field.
- Open `/products/?q=<query>` directly.

## Driving it with agent-browser

Preconditions: baseline.

- **Window.** Run `B open http://localhost:4399/` and `B click '#site-search'`. `#search-modal` has `open === true` and `#search-modal-input` has focus. `B fill '#search-modal-input' 'ryzen'` shows `Search results (2)` in `#search-result-summary` and `.search-item` links such as `/products/amd-ryzen-7-7800x3d/`. Clicking a result opens that product and closes the window. `zzzz` shows `#search-empty`, and `.search-modal__header [data-search-clear]` empties the field and the list. `B press Escape` or `B click '.search-modal__back'` closes it, and Escape returns focus to `#site-search`.
- **Enter from the window.** Type `ryzen`, `B press Enter`. The URL is `/products/?q=ryzen`, `#result-count` reads `Products: 2`, and `performance.timeOrigin` is unchanged (client navigation). On `/products/?q=ryzen` the window opens with `ryzen` already filled in.
- **Header button.** Run `B open http://localhost:4399/`, `B fill '#site-search' 'ryzen'`, `B find role button click --name 'Search products'`, then `B wait --fn "document.querySelector('#result-count')?.textContent === 'Products: 2'"`. The URL has `q=ryzen`, `#search-summary` reads `Results for “ryzen”`, and two `[data-product]` items are visible. This is a client navigation too.
- **Empty.** Search `zzzz`. `#result-count` reads `Products: 0` and `#empty-results` is visible.
- **Clear.** Run `B click '#empty-results a'`. The result is `Products: 32`, the URL has no `q`, and `#site-search` is empty. `#search-state` is visible while any query is active and its link clears too.

## Gotchas

- `B fill '#site-search'` types into the header field without clicking it, so the window stays closed. That is the keyboard path, not what a mouse or touch user gets.
- Search ignores case, spaces and punctuation, and full-width digits match too. `990pro` finds `990 PRO` (`Products: 1`).
- Clearing keeps an active category: the link points to `/products/?category=<id>`, not `/products/`.
- Hidden products stay in the DOM. Count visible ones with `[data-product]` items that have no `[hidden]` ancestor.
