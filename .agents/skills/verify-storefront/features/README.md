# Storefront verification map

Read this index, then follow the matching feature file.

## Baseline preconditions

- An instance launched by `verify.sh launch` passes `verify.sh doctor`.
- A fresh `agent-browser` session, so IndexedDB and `localStorage` are empty.
- Viewport 1280×900 unless the recipe sets one.

## Proof and skip reporting

- Save artifacts under `/tmp/verify-storefront-evidence/<feature-id>/`.
- Report an entry point you could not reach with the command you tried and the unmet precondition. Do not report it as verified through another path.

## Features

- [Catalogue search](./catalogue-search.md): header search window, results on `/products/`, empty state, clear search.
- [Category browsing](./category-browsing.md): desktop row and mobile drawer, category filter, counts, stuck row, combining with search.
- [Product detail](./product-detail.md): open a product page and go back to its category.
- [Custom build](./custom-build.md): pick parts, change quantities, total, compatibility status, saved builds, share link, summary.
- [Sign-in page](./sign-in.md): what `/login/` shows in a preview build (sign-in itself needs a backend and is covered by `bun run test:sync`).
- [Staff portal](./staff-portal.md): `/staff/` stays closed without a staff sign-in (the portal itself needs a backend and is covered by `bun run test:staff`).
- [Page chrome](./page-chrome.md): brand, footer, tab icon, skip link and the loading bar.
- [Information pages](./information-pages.md): About, Privacy, Terms, Cookie and Storage, Licenses and the footer links to them.
