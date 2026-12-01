---
name: verify-build-session
description: Check that transactional BuildSession saves reject unseen changes and preserve refused drafts. Use before and after changing build-session.ts, build-storage.ts, or the builder's save and refresh handlers.
---

# Verify saved builds across tabs

The promise: a tab never saves over a stored value it has not read, and a refused or failed save keeps its edit as an unsaved draft.

## Run

```sh
bun test tests/build-session.test.mjs tests/build-session.interleavings.test.mjs
bun test tests/build-page.interleavings.test.mjs
bun test tests/build-server-storage.test.mjs
INTERLEAVING_DEPTH=9 bun test tests/build-session.interleavings.test.mjs
TEST_URL=http://localhost:4399 bun run test:storage
TEST_URL=http://localhost:4399 bun run test:rename
```

The browser command requires a built preview and `agent-browser`. It bundles the real adapter and session into a temporary test module, uses a separate randomly named database, and deletes only that test database. It does not seed or edit the application's database.

## Models and properties

The interleaving check runs the real `BuildSession` against every order of two actions up to the selected depth:

- A tab renames and saves its draft, awaiting completion.
- A tab receives a change notification, awaits `refresh()`, then adopts the session state.

The two snapshot modes are shared reads and reads that remain cached until notification. Both must reject unseen writes. The adapter's compare-and-set always compares the authoritative record atomically. The model deliberately permits stale reads even though IndexedDB transactions themselves provide consistent reads.

The legacy control compares against the cached value instead. It must reproduce the shortest original counterexample: tab 0 saves, then tab 1 saves before receiving its notification and overwrites tab 0. This is a control for the harness, not an unresolved production finding.

The browser check exercises actual IndexedDB transactions: multi-build migration, idempotency, rollback when the legacy source cannot be read, rejection of a stale session, retention of its draft, successful commit despite a failed localStorage mirror, a transaction aborted after its put request succeeds, and 100 concurrent three-writer batches with rotating submission order. Each batch must commit exactly one distinct draft.

The account-sync layers (`build-server-storage.ts`, `build-synced-storage.ts`) implement the same compare-and-set contract over `PUT /v1/state` with `If-Match`. `tests/build-server-storage.test.mjs` runs them against a fake API: two clients with one version land one save, a stale tab keeps its draft, two tabs racing the first import produce one server copy, and a failed server save never touches the local mirror. Breaking them on purpose fails the checks: dropping the `If-Match` header fails 6 tests, removing the baseline guard in `compareAndSet` fails 1, and treating `412` as success fails 3.

The session tests also cover failed saves and retry, unreadable storage, queued rapid edits, and refreshes that complete after a newer read or edit.

The page interleaving tests execute the actual refresh/write/unload callbacks extracted from `build.astro`. The original rename-refresh counterexample must fail without the guard and pass with it. Check unfinished input/focus, the saved comparison baseline, deferred refresh after cancellation/accepted saves, rejected drafts, delete confirmation and concurrent save/switch/delete/reload. `test:rename` uses controlled storage delivery against a real focused editor; it is an integration test, not a claim that a person can deterministically time a browser's storage propagation delay.

## Results

Depth 7: 1,343 schedules per mode. Depth 9: 9,449 schedules per mode. No unseen overwrite or dropped draft with the atomic adapter contract. The legacy control still finds the original two-save failure. The real-browser transaction checks pass.

## Reading failures

- `tab X overwrote ... which it never read`: inspect the transaction boundary. A read followed by a separate write is insufficient, including under a Web Lock when reads may be cached.
- `dropped its unsaved edit`: inspect dirty-state and refresh handling.
- More than one browser batch winner: the real adapter lost atomicity.
- No legacy counterexample: confirm that the control still models the old cached comparison.
- Browser startup failure: preserve the command output and distinguish tooling failure from an application assertion.

Do not weaken the property, remove a snapshot mode or reduce the input space to make a check pass.

## Coverage and sync

`build-session.ts` runs as-is. The interleaving harness injects an atomic storage contract; `tests/storage.browser.mjs` checks that `build-storage.ts` implements it using IndexedDB. The UI's write/refresh steps are mirrored by the harness, while `test:builder` covers user interactions and reload.

Sync commit: `5c2c66a`, the last commit that changed covered code (`d245e4d` changed only skill files). Changes since `d904a38`: `build.astro` now builds the session with `signedInOrLocal(local, synced, …)` and runs setup inside `init()`; the extracted `refresh` handler is unchanged, so the page tests still bind to real code. The transactional session, page callback interleavings, server-storage contract tests and real-browser adapter/editor checks were verified together at this snapshot. Historical sync `5f4dc85` recorded the original localStorage comparison and its cached-read counterexample.

## Limits

- Interleavings are bounded to two tabs and completed save actions; the browser batches add three concurrent connections, not exhaustive browser schedules.
- The cached-read mode is a model, not a measurement of a browser's localStorage propagation delay.
- Browser quota exhaustion and abrupt OS/disk failure are not generated; rejected storage operations are covered with injected session failures.
- Older application versions still use localStorage and cannot participate in the transaction protocol. Their later edits are not reimported after migration.
- `signedInOrLocal` switches storage when the sign-in state changes. Two different people in one browser (sign out, sign in as another account) are not modelled, and a local copy can be uploaded to the second account. This is a known defect, not a passing property.
- The Go API's own `If-Match` handling is covered by `backend/` tests, not here; `bun run test:sync` covers two real browsers against it.
- Clipboard behavior, unload prompts and navigation during a pending save are not exhaustively verified.
