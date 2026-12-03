# Sign-in page

`/login/` is where a shopper signs in so saved builds follow them to other browsers. A preview build has no sign-in backend, so the page says so.

## Sub-features

- `signin-unavailable` shows `Sign-in is unavailable on this site.` when the build has no Supabase settings and no local sign-in issuer.

## How to get to it (user POV)

- `Login` in the header.
- `/login/` directly.

## Driving it with agent-browser

Preconditions: baseline, an instance from `verify.sh launch` (a plain build).

- **Unavailable.** Run `B open http://localhost:4399/login/`, then read the page. `h1` reads `Sign In / Create Account`, `#auth-status` reads `Sign-in is unavailable on this site.`, `#auth-options` and `#dev-form` are absent or hidden, no `Staff Portal` link is visible, the title is `Sign in | Comp3500-SoftwareEngineering`, and the `Login` header link has `aria-current`.

## Not reachable here

- Email-link and Google sign-in need a Supabase project (`PUBLIC_SUPABASE_URL`, `PUBLIC_SUPABASE_PUBLISHABLE_KEY` at build time). The local sign-in form (`#dev-form`) needs `PUBLIC_DEV_ISSUER_URL`, and syncing needs `PUBLIC_API_URL` plus the backend from `deploy/README.md`. A plain `verify.sh launch` has none of these. `bun run test:sync` drives the sign-in and two-device sync journey instead, `test:mfa` the code screen and `test:supabase` the Supabase path against a fake server.
