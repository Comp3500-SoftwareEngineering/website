# Information pages

Five pages a shopper reaches from the footer to learn who runs the site, what it stores and what the prices mean.

## Sub-features

- `info-pages` opens `/about/`, `/privacy/`, `/terms/`, `/cookie-storage/` and `/licenses/`, each marking its footer link as current.
- `info-footer` lists the five pages and `Contact Us` in the `Project information` footer navigation.
- `info-prices` links from the catalogue to the Terms of Use beside the note that prices are indicative.
- `info-notices` serves the third-party notices and the product image sources.

## How to get to it (user POV)

- The footer on any page.
- `Privacy Policy` on `/login/` when sign-in is configured, and `Terms of Use` under the heading on `/products/`.

## Driving it with agent-browser

Preconditions: baseline.

- **Pages.** On `/`, run `B click 'footer a[href="/about/"]'` (then the other four). `main h1` reads `About the Project`, `Privacy Policy`, `Terms of Use`, `Cookie and Storage Policy` or `Third-party Licenses`, the title is `<heading> | COMP/3500`, that footer link has `aria-current="page"`, and the navigation does not reload.
- **Footer.** `footer nav[aria-label="Project information"]` lists the five pages and `Contact Us`, whose href is a `mailto:` link.
- **Prices.** `/products/` has `main a[href="/terms/"]`.
- **Notices.** `/third-party-notices.txt` and `/images/products/SOURCES.md` answer 200.

## Gotchas

- These titles end `| COMP/3500`. Other pages end `| Comp3500-SoftwareEngineering`.
- The `/login/` privacy line is inside the sign-in options, which a plain preview build hides.
- Whether the contact address receives mail cannot be checked from the browser.
- `tests/website-compliance.browser.mjs` covers these pages at three widths; it has no `package.json` script.
