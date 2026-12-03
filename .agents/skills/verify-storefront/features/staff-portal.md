# Staff portal

`/staff/` is where staff work through sample orders and stock. A preview build has no sign-in and no API, so what can be proven here is that it stays closed.

## Sub-features

- `staff-refused` shows `Staff sign-in required` with a link to `/login/`, and no portal navigation.

## How to get to it (user POV)

- Type `/staff/`. There is no link to it until a `staff` or `admin` account has signed in.

## Driving it with agent-browser

Preconditions: baseline.

- **Refused.** Run `B open http://localhost:4399/staff/`. `#staff-content h2` reads `Staff sign-in required`, `.staff-nav` has `hidden === true`, `#staff-content a` points to `/login/`, the title is `Staff Portal | Comp3500-SoftwareEngineering` and `meta[name=robots]` reads `noindex, nofollow`.

## Not reachable here

- Orders, inventory, saving and conflicts need the API, an account with the role and a build with `PUBLIC_API_URL`. `bun run test:staff` drives them with the local issuer (`DEV_ADMIN_EMAILS`).
