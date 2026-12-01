# Backend API (v1)

A small Go service that stores each signed-in user's saved builds. MongoDB owns the catalogue: the service loads it at startup, validates saved builds against it and serves it at `GET /v1/products`; the static site is built from a committed snapshot of it (`src/data/catalogue.json`).

## Principles

- **One owner per concern.** Supabase Auth owns identity. The `state` package owns validation. The `store` package owns persistence. `httpapi` owns HTTP.
- **One document per user.** There is no resource id in any URL, so a request can only ever reach the caller's own document. The user id comes from the verified token (`sub`), never from the request.
- **Optimistic concurrency.** `PUT` must carry the version it read (`If-Match`). A stale writer gets `412` and keeps its draft, the same rule `BuildStorage.compareAndSet` already uses in the browser.
- **Bearer token, no cookies.** No CSRF surface. CORS allows only the configured origins.

## Authentication

Every endpoint except `GET /healthz`, `GET /readyz` and `GET /v1/products` needs `Authorization: Bearer <Supabase access token>`. The service verifies the token locally against the project's JWKS (`<issuer>/.well-known/jwks.json`). It accepts a token only when all of these hold:

- signed with `ES256` or `RS256` (no `none`, no `HS*`), key chosen by `kid`;
- `iss` equals the configured issuer; `aud` equals `authenticated`; `exp` is present and in the future (30 s clock skew);
- `role` is `authenticated`, `sub` is a non-empty string, and `is_anonymous` is not true;
- the sign-in completed a second factor: `aal` is `aal2` or `aal3`. The one exception is a sign-in whose `amr` methods are all `oauth` (Google), which may stay at `aal1`. Anything else, including a missing or unknown `amr`, needs `aal2`. `amr` may be a list of `{method, timestamp}` objects or of plain strings. A token that fails any earlier check is `401`; only a token that is otherwise valid gets the `403` below, so an invalid token never learns anything about its second factor.

Authorization uses `sub` only. `user_metadata` is never read (users can edit it).

## Endpoints

### `GET /healthz`
No auth. `200 {"status":"ok"}`. Liveness only: it does not look at MongoDB.

### `GET /readyz`
No auth. `200 {"status":"ready"}` when the storage answers a ping within 2 seconds, otherwise `503 {"error":"not_ready",...}` (the cause goes to the log, not the response). The container health check (`/api -healthcheck`) uses it.

### `GET /v1/products`
No auth. The catalogue as stored in MongoDB: `{"categories":[{"id","name"}],"products":[{"slug",...}]}`. It is loaded once at startup, so restart the API after changing a product. `Cache-Control: public, max-age=60`. Absent (`404`) with `STORE=memory`.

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
Deletes the caller's saved builds. `204`, and a second call does nothing. The user id and the version number stay behind as a tombstone: the version keeps counting up, so a tab that read an earlier version cannot overwrite data saved after the delete. A later `GET /v1/state` returns `state: null` with the next version (for a user who had saved once, `version: 2`), and the next `PUT` must send that version in `If-Match`. A user who never saved still reads `version: 0`.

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
| build `name` | valid UTF-8, 1 to 24 Unicode code points, at least one visible character, no control characters and no direction-changing characters (right-to-left override and isolates, `U+200E/F`, `U+061C`, line and paragraph separators). Zero-width joiners and variation selectors are allowed, so emoji sequences work |
| build `parts` | required, an object (`{}` for an empty build); `null` or a missing key is rejected |
| `parts` keys | only catalogue slot ids |
| part `slug` | must exist in the catalogue for that slot (`internal/catalogue/catalogue.json`) |
| part `quantity` | integer 1 to 9 |
| request body | at most 64 KiB; unknown JSON fields are rejected |

## Errors

All errors are `{"error":"<code>","message":"<text>"}`. Codes: `unauthorized` (401), `mfa_required` (403), `invalid_request` (400, 422), `not_ready` (503), `payload_too_large` (413), `version_conflict` (412), `precondition_required` (428), `not_found` (404), `method_not_allowed` (405), `internal` (500). Messages never echo secrets or the token.

## CORS

Allowed origins come from `ALLOWED_ORIGINS` (exact `scheme://host[:port]`, no wildcard, no path). Methods `GET, PUT, DELETE, OPTIONS`; headers `Authorization, Content-Type, If-Match`; exposed header `ETag`; no credentials. Responses carry `Cache-Control: no-store` and `X-Content-Type-Options: nosniff`. Every response has an `X-Request-Id` (exposed to browsers); a client may send its own `X-Request-Id` of 1 to 64 characters of `A-Z a-z 0-9 . _ -`, anything else is replaced. The same id is on every log line of the request.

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

## Supabase project checklist (do this before using real accounts)

Use a separate project for development.

1. Auth, JWT Signing Keys: create an asymmetric key (ES256 or RS256) and rotate to it. Open `<project>/auth/v1/.well-known/jwks.json`: it must list a key. An empty list means the project still signs with the legacy shared secret and this service cannot verify its tokens.
2. Auth, Sign In / Providers: disable anonymous sign-ins. Keep email (magic link) and Google.
3. Auth, URL Configuration: add `http://localhost:4321/login/` for development. Production: the exact `https://store.4realcomputer.com/login/`, no wildcard.
4. Auth, Multi-Factor: enable TOTP enrolment and verification. Email sign-ins must finish a TOTP step before this service accepts them; Google sign-ins do not. Enable no other OAuth provider, because every `oauth` sign-in skips the second factor.
5. Do not give this service the `service_role` key. It only needs the public JWKS.
