# Backend API (v1)

A small Go service that stores signed-in users’ saved builds and orders. MongoDB owns the catalogue: the service loads it at startup, validates saved builds against it and serves it at `GET /v1/products`; the static site is built from a committed snapshot of it (`src/data/catalogue.json`). Administrators can change products through the API (see Admin endpoints); the snapshot is then refreshed by hand.

## Principles

- **One owner per concern.** Supabase Auth owns identity. The `state` package owns validation. The `store` package owns persistence. `httpapi` owns HTTP.
- **Ownership.** The verified token’s `sub` identifies the caller. Saved builds use one document per user, and customer order lookups filter by both order ID and owner in MongoDB.
- **Optimistic concurrency.** `PUT /v1/state` must carry the version it read (`If-Match`). A stale writer gets `412` and keeps its draft, the same rule `BuildStorage.compareAndSet` already uses in the browser.
- **Bearer token, no cookies.** No CSRF surface. CORS allows only the configured origins.

## Authentication

Every endpoint except `GET /healthz`, `GET /readyz` and `GET /v1/products` needs `Authorization: Bearer <Supabase access token>`. The service verifies the token locally against the project's JWKS (`<issuer>/.well-known/jwks.json`). It accepts a token only when all of these hold:

- signed with `ES256` or `RS256` (no `none`, no `HS*`), key chosen by `kid`;
- `iss` equals the configured issuer; `aud` equals `authenticated`; `exp` is present and in the future (30 s clock skew);
- `role` is `authenticated`, `sub` is a non-empty string, and `is_anonymous` is not true;
- the sign-in completed a second factor: `aal` is `aal2` or `aal3`. The one exception is a sign-in whose `amr` methods are all `oauth` (Google), which may stay at `aal1`. Anything else, including a missing or unknown `amr`, needs `aal2`. `amr` may be a list of `{method, timestamp}` objects or of plain strings. A token that fails any earlier check is `401`; only a token that is otherwise valid gets the `403` below, so an invalid token never learns anything about its second factor.

Authorization uses `sub` only, except for the admin endpoints. `user_metadata` is never read (users can edit it).

A user is an administrator only when `app_metadata.role` is the exact string `admin`. Any other shape of `app_metadata` means not an administrator. The default is deny. The product admin endpoints also need `aal2` or `aal3`: a Google sign-in that stayed at `aal1` is refused there, so it has to enrol TOTP first (`/login/?mfa=admin`). The customer order admin endpoints accept every sign-in this service accepts, so a Google-only administrator needs no code.

## Endpoints

### `GET /healthz`
No auth. `200 {"status":"ok"}`. Liveness only: it does not look at MongoDB.

### `GET /readyz`
No auth. `200 {"status":"ready"}` when the storage answers a ping within 2 seconds, otherwise `503 {"error":"not_ready",...}` (the cause goes to the log, not the response). The container health check (`/api -healthcheck`) uses it.

### `GET /v1/products`
No auth. The catalogue as stored in MongoDB: `{"categories":[{"id","name"}],"products":[{"slug",...}]}`. It is loaded at startup and again after every successful admin write, so a product edited through the admin API shows up at once. A change made directly in MongoDB needs an API restart. `Cache-Control: public, max-age=60`. Absent (`404`) with `STORE=memory`.

### `GET /v1/me`
`200 {"id":"<sub>"}`.

### `GET /v1/state`
`200 {"version":<int>,"state":<State|null>}` with `ETag: "<version>"`. A user who has never saved or cleared builds gets `version: 0` and `state: null`. A cleared account returns `state: null` with a positive version.

### `PUT /v1/state`
Headers: `If-Match: "<version>"` (required; `"0"` creates the first document), `Content-Type: application/json`.
Body: `{"state": <State>}`.
- `200 {"version":<new>}` with the new `ETag`.
- `412 {"error":"version_conflict","message":...,"version":<current>}` when `If-Match` is stale.
- `428` when `If-Match` is missing or malformed.
- `422` when the state is invalid (see limits). `413` when the body is over 64 KiB. `400` for malformed JSON or unknown fields.

### `DELETE /v1/me`
Deletes the caller's saved builds. `204`, and a second call does nothing. The user id and the version number stay behind as a tombstone: the version keeps counting up, so a tab that read an earlier version cannot overwrite data saved after the delete. A later `GET /v1/state` returns `state: null` with the next version (for a user who had saved once, `version: 2`), and the next `PUT` must send that version in `If-Match`. Clearing before the first save records `version: 1`, so a pending first save with `If-Match: "0"` is refused. The storefront only imports a browser copy when the account is at version 0.

### Orders

Order endpoints require `STORE=mongo`. The API stores orders in the `orders` collection. Order details include the catalogue name and price at the time of purchase. Prices and totals are integers in whole HKD. Clearing saved builds through `DELETE /v1/me` leaves the order history available.

The staff portal manages sample orders and stock through `/v1/staff/data`. Placing a customer order reserves stock for each product that has a stock record there, and cancelling the order releases what it reserved, once. Products without a stock record can be ordered and are not counted. Accepted orders keep their reservation. Resetting the sample data preserves customer orders, puts the stock counts back to the sample and forgets what existing orders had reserved, so cancelling one of them afterwards releases nothing.

#### `POST /v1/orders`

Administrators cannot place orders and get `403 forbidden`.

Headers `Content-Type: application/json` and `Idempotency-Key` (16–80 ASCII letters, digits, hyphens or underscores). Send 1–32 distinct catalogue slugs, each with an integer quantity from 1 to 9. The server reads the owner from the verified token and prices the items from its current catalogue. The body accepts only slugs and quantities.

```json
{"items":[{"slug":"ryzen-5-7600","quantity":2}]}
```

- `201` returns the new order and a `Location` header pointing to its owner detail endpoint. A new order starts as `pending`.
- `200` returns the stored order for a retry with the same account, key and selections. The order of the submitted items can differ. Use a fresh key for each intentional new order.
- `409` means the key was used by the same account with different selections, or, with code `order_limit`, that the account already has 50 orders, or, with code `insufficient_stock`, that a product with a stock record has too few available. A retry of an accepted order still returns it.
- `422 invalid_items` covers unavailable products, duplicate slugs and quantities outside the allowed range. Malformed JSON, unknown fields and invalid keys return `400`. The body limit is 8 KiB.

Example response:

```json
{
  "orderId": "ORD-0123456789abcdef0123456789abcdef",
  "userId": "verified-user-id",
  "items": [{"slug":"ryzen-5-7600","name":"Ryzen 5 7600","quantity":2,"unitPrice":1399}],
  "total": 2798,
  "status": "pending",
  "createdAt": "2026-12-03T09:00:00Z"
}
```

#### `GET /v1/orders`

Returns `200 {"orders":[...]}` with the caller’s own orders, newest first.

#### `GET /v1/orders/{id}`

Returns `200` with one order. A missing order or one owned by another account returns `404`.

#### `GET /v1/admin/orders`

Returns `200 {"orders":[...]}` with the newest 200 customer orders, newest first. The verified token must carry `app_metadata.role = "admin"`. A Google-only sign-in is enough.

#### `PATCH /v1/admin/orders/{id}/status`

Requires the same administrator role. Send `Content-Type: application/json` with `{"status":"accepted"}` or `{"status":"cancelled"}`. The API atomically changes a pending order to that status and returns the order. Repeating the same change returns the same order. An unknown order returns `404`, an unsupported status returns `422 invalid_status`, and an incompatible current state returns `409`. Cancelling releases the order's reserved stock; if that release fails the response is `500`, and sending the cancellation again retries it.

#### `DELETE /v1/admin/orders/{id}`

Requires the same administrator role. Permanently removes a cancelled order and returns `204`. A pending or accepted order returns `409`, and an unknown order returns `404`.

### Admin endpoints

Product admin endpoints need `Authorization: Bearer <token>` of an administrator (see Authentication) and exist only with `STORE=mongo`; with `STORE=memory` they answer `404 not_found`.

#### `PUT /v1/admin/products/{slug}`
Creates or replaces one product. Headers: `Content-Type: application/json`. Body: one product object. `{slug}` must be the product name lower-cased, with every run of characters other than `a-z` and `0-9` replaced by one `-` and leading and trailing `-` removed (the rule of `productSlug` in `src/data/products.ts`). A `slug` field in the body is optional and must equal the path.
- Send `If-None-Match: *` to create only or `If-Match: *` to replace only. An unmet precondition returns `412 product_precondition`. Omitting both keeps the create-or-replace behavior.
- `201 {"slug":"...","created":true}` for a new product.
- `200 {"slug":"...","created":false}` when it replaced one. A replace drops fields that are no longer sent and keeps the product's place in the list.
- `422 invalid_request` for a rule violation (the message names the field). `413` when the body is over 64 KiB. `415 unsupported_media_type` for unsupported content types. `400 invalid_request` for malformed JSON or unknown fields. The multipart contract below has separate limits.

#### Product images

`PUT /v1/admin/products/{slug}` also accepts `multipart/form-data` with two parts in order: `product` (the existing product JSON object) and `image` (one file). The endpoint uses the existing product-admin gate for both Google and email sessions, with `app_metadata.role = admin` and `aal2` or `aal3`. Bearer tokens authorize writes. No cookies are used for these mutations.

- Use `If-None-Match: *` to create or `If-Match: *` to replace. For a multipart replacement, also send `If-Product-Image` with the previous catalogue image path, or `-` for no previous image. JSON callers can opt into the same image precondition. A changed image returns `412`, and an omitted multipart replacement precondition returns `428`.
- A JSON edit that retains the current image path retains its bytes. To remove it, save an empty `image` and `imageAlt` with the same preconditions. A reserved uploaded-image path cannot be reassigned to a different product through JSON. Existing bundled image paths remain supported.
- If MongoDB saves an image operation but the live catalogue cannot refresh, the API returns `202` with the usual result and `"cataloguePending":true`. Reload the list to retry the refresh. While it is pending, `GET /v1/products` returns `503 catalogue_pending` if the refresh is still unavailable. An acknowledged write does not need to be sent again.
- JPEG, PNG and WebP are accepted up to 5 MiB, 4096 pixels per side, and 8 million pixels total. The stored copy also has a 5 MiB limit. An upload has 90 seconds to arrive. Invalid files return `422`, excessive bytes return `413`, and concurrent image processing may return `429`. The single deployed API limits the catalogue to 128 uploaded product images.
- The API checks the suffix, detected format, declared type when supplied, and decoded content. It encodes the decoded pixels into a fresh file: JPEG (quality 90) for JPEG and opaque WebP input, PNG otherwise. JPEG EXIF orientation is applied to the pixels first. The SHA-256 of that output determines its immutable filename. New bytes and product metadata are written in one MongoDB document operation. Replacement and deletion release that product’s embedded bytes. No separate uploaded file is shared with another product.
- `GET /v1/products` reports `imageUploaded: true` for images held by the API. `GET /v1/products/{slug}/image/{name}` serves only that product’s current normalized image. It returns `404` for a mismatched name or a removed image. It sends the matching `Content-Type` (`image/png` or `image/jpeg`), `X-Content-Type-Options: nosniff`, and a five-minute public cache lifetime.
- The design implements file limits and validation (ASVS 5.0 V5.1–V5.2), generated identifiers and non-executable storage (V5.3), and conditional operations behind the trusted API’s authorization checks (V8.2–V8.3). Normalization discards source metadata and other non-pixel data. The project does not run a separate malware scanner, so it does not claim ASVS V5.4.3 or full OWASP compliance. Content approval and photo rights remain operational responsibilities. [OWASP File Upload](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html) · [ASVS V5](https://github.com/OWASP/ASVS/blob/master/5.0/en/0x14-V5-File-Handling.md) · [ASVS V8](https://github.com/OWASP/ASVS/blob/master/5.0/en/0x17-V8-Authorization.md)

#### `DELETE /v1/admin/products/{slug}`
`204`, and a second call also answers `204`. `400 invalid_request` for a malformed slug. `409 conflict` when it would delete the last product, because the API refuses to start with an empty catalogue.

After every successful write the API reloads the catalogue from MongoDB, so `GET /v1/products` and the validation of saved builds change at once, with no restart. The static site does not change: run `bun run sync:catalogue`, review the diff and commit it. Deleting a product that users already have in a saved build does not change their stored builds, but the next save of such a build is refused with `422` until the part is removed.

Every successful write logs `product saved` or `product deleted` with `slug`, `admin` (the user id from the token) and `request_id`.

Product limits, enforced by `internal/product`:

| Field | Limit |
| --- | --- |
| `category` | a catalogue category id (`processors`, `graphics`, `motherboards`, `memory`, `storage`, `power`, `cases`, `cooling`) |
| `kind` | must belong to the category: `cpu`, `gpu`, `board`, `ram`, `storage`, `psu`, `case`, `cooler` in that order |
| `name` | 1 to 80 printable ASCII characters |
| `code` | 1 to 40 characters |
| `price` | like `HK$ 1,399`: whole dollars, 1 to 999,999, comma groups of three |
| `spec` | 1 to 200 characters |
| `specifications` | 1 to 30 rows, each a `[label, value]` pair of 1 to 100 characters |
| `image` | optional; a `.webp`, `.png` or `.jpg` path under `/images/products/` |
| `imageAlt` | up to 120 characters |
| `searchBrands` | up to 10 entries of 1 to 40 characters |
| `latest`, `featured` | optional |
| `match` | optional: `socket`, `wattage` (0 to 5000), `memoryGeneration`, `formFactor`, `supportedFormFactors` (up to 6), `m2Slots` (0 to 10), `storageInterface` (`M.2` or `SATA`) |
| text fields | no control characters and no direction-changing characters |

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

All errors are `{"error":"<code>","message":"<text>"}`. Codes: `unauthorized` (401), `mfa_required` (403), `forbidden` (403), `invalid_request` (400, 422), `invalid_items` and `invalid_status` (422), `conflict`, `order_limit` and `insufficient_stock` (409), `unsupported_media_type` (415), `not_ready` (503), `payload_too_large` (413), `version_conflict` (412), `precondition_required` (428), `not_found` (404), `method_not_allowed` (405), `internal` (500). Messages never echo secrets or the token.

## CORS

Allowed origins come from `ALLOWED_ORIGINS` (exact `scheme://host[:port]`, no wildcard, no path). Methods `GET, POST, PUT, PATCH, DELETE, OPTIONS`; headers `Authorization, Content-Type, If-Match, Idempotency-Key`; exposed header `ETag`; no credentials. Responses carry `Cache-Control: no-store` and `X-Content-Type-Options: nosniff`. Every response has an `X-Request-Id` (exposed to browsers); a client may send its own `X-Request-Id` of 1 to 64 characters of `A-Z a-z 0-9 . _ -`, anything else is replaced. The same id is on every log line of the request.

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
5. To make someone an administrator, set `app_metadata.role` to `admin` on their user (dashboard, or SQL on `auth.users.raw_app_meta_data`), never `user_metadata`. The product admin endpoints also need a verified TOTP factor, even for a Google sign-in; the customer order endpoints do not.
6. Do not give this service the `service_role` key. It only needs the public JWKS.

## Staff portal data

`GET`, `PUT` and `DELETE /v1/staff/data` need a staff account (`app_metadata.role` `staff` or `admin`); anyone else gets `403 forbidden`. `GET` returns `{ version, data: { orders, stock } }`. `PUT` takes `{ data }` with `If-Match: "<version>"` and answers `412 version_conflict` when someone saved first. `DELETE` restores the sample in `internal/staff/seed.json`. The API checks shape and limits (512 KiB), not the order workflow, which the staff page applies. The API loads the sample by itself when the `staff` collection is empty.
