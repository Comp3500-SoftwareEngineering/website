# Backend API (v1)

A small Go service that stores each signed-in user's saved builds. The static site stays the owner of the catalogue (`src/data/products.ts`); the backend only validates against it.

## Principles

- **One owner per concern.** Supabase Auth owns identity. The `state` package owns validation. The `store` package owns persistence. `httpapi` owns HTTP.
- **One document per user.** There is no resource id in any URL, so a request can only ever reach the caller's own document. The user id comes from the verified token (`sub`), never from the request.
- **Optimistic concurrency.** `PUT` must carry the version it read (`If-Match`). A stale writer gets `412` and keeps its draft, the same rule `BuildStorage.compareAndSet` already uses in the browser.
- **Bearer token, no cookies.** No CSRF surface. CORS allows only the configured origins.

## Authentication

Every endpoint except `GET /healthz` needs `Authorization: Bearer <Supabase access token>`. The service verifies the token locally against the project's JWKS (`<issuer>/.well-known/jwks.json`). It accepts a token only when all of these hold:

- signed with `ES256` or `RS256` (no `none`, no `HS*`), key chosen by `kid`;
- `iss` equals the configured issuer; `aud` equals `authenticated`; `exp` is present and in the future (30 s clock skew);
- `role` is `authenticated`, `sub` is a non-empty string, and `is_anonymous` is not true.

Authorization uses `sub` only. `user_metadata` is never read (users can edit it).

## Endpoints

### `GET /healthz`
No auth. `200 {"status":"ok"}`. For container health checks.

### `GET /v1/me`
`200 {"id":"<sub>"}`.

### `GET /v1/state`
`200 {"version":<int>,"state":<State|null>}` with `ETag: "<version>"`. A user with no saved state gets `version: 0` and `state: null`.

### `PUT /v1/state`
Headers: `If-Match: "<version>"` (required; `"0"` creates the first document), `Content-Type: application/json`.
Body: `{"state": <State>}`.
- `200 {"version":<new>}` with the new `ETag`.
- `412 {"error":"version_conflict","message":...,"version":<current>}` when `If-Match` is stale.
- `428` when `If-Match` is missing or malformed.
- `422` when the state is invalid (see limits). `413` when the body is over 64 KiB. `400` for malformed JSON or unknown fields.

### `DELETE /v1/me`
Deletes the caller's document. `204`. The access token stays valid until it expires, so a later `GET /v1/state` returns `version: 0`.

## State

Identical to the client's `serialize` output:

```json
{
  "activeId": "1",
  "builds": [
    { "id": "1", "name": "Build 1", "parts": { "processors": { "slug": "ryzen-5-7600", "quantity": 1 } } }
  ]
}
```

Limits, enforced by `internal/state` (the server rejects, it does not silently repair):

| Rule | Limit |
| --- | --- |
| builds per user | 1 to 20 |
| build `id` | `[A-Za-z0-9_-]`, 1 to 32 characters, unique |
| `activeId` | must match a build id |
| build `name` | valid UTF-8, no control characters, not blank, 1 to 24 Unicode code points |
| `parts` keys | only catalogue slot ids |
| part `slug` | must exist in the catalogue for that slot (`internal/catalogue/catalogue.json`) |
| part `quantity` | integer 1 to 9 |
| request body | at most 64 KiB; unknown JSON fields are rejected |

## Errors

All errors are `{"error":"<code>","message":"<text>"}`. Codes: `unauthorized` (401), `invalid_request` (400, 422), `payload_too_large` (413), `version_conflict` (412), `precondition_required` (428), `not_found` (404), `method_not_allowed` (405), `internal` (500). Messages never echo secrets or the token.

## CORS

Allowed origins come from `ALLOWED_ORIGINS` (exact `scheme://host[:port]`, no wildcard, no path). Methods `GET, PUT, DELETE, OPTIONS`; headers `Authorization, Content-Type, If-Match`; exposed header `ETag`; no credentials. Responses carry `Cache-Control: no-store` and `X-Content-Type-Options: nosniff`.

## Configuration (environment, trusted)

| Variable | Default | Meaning |
| --- | --- | --- |
| `API_ADDR` | `127.0.0.1:8080` | listen address |
| `SUPABASE_ISSUER` | required | e.g. `https://<ref>.supabase.co/auth/v1` |
| `SUPABASE_JWKS_URL` | `<issuer>/.well-known/jwks.json` | where keys are fetched (tests point it at a local fake issuer) |
| `SUPABASE_AUDIENCE` | `authenticated` | expected `aud` |
| `ALLOWED_ORIGINS` | required | comma-separated origins |
| `STORE` | `memory` | `memory` (dev and tests) or `mongo` |
| `MONGO_URI` | required with `STORE=mongo` | `mongodb://` or `mongodb+srv://`; must carry credentials unless every host is localhost |
| `MONGO_DB` | `comp3500` | database name, 1 to 38 characters of `A-Z a-z 0-9 _ -` |

## Supabase project checklist (do this before P1 integration)

Use a separate project for development.

1. Auth, JWT Signing Keys: create an asymmetric key (ES256 or RS256) and rotate to it. Open `<project>/auth/v1/.well-known/jwks.json`: it must list a key. An empty list means the project still signs with the legacy shared secret and this service cannot verify its tokens.
2. Auth, Sign In / Providers: disable anonymous sign-ins. Keep email (magic link) and Google.
3. Auth, URL Configuration: add `http://localhost:4321/login/` for development. Production: the exact `https://store.4realcomputer.com/login/`, no wildcard.
4. Do not give this service the `service_role` key. It only needs the public JWKS.
