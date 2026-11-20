---
name: verify-build-session
description: Bounded exhaustive check that the custom builder's saved builds (BuildSession in src/lib/build-session.ts, used by src/pages/build.astro) are never silently overwritten by another browser tab, and that a refused save keeps the user's edit. Use before and after any change to build-session.ts, the save or storage-event code in build.astro, or STORAGE_KEY / serialize in custom-build.ts.
---

# Verify saved builds across tabs

## The promise

Property, in one sentence. A tab never saves over a stored build it has not read, and a save that is refused or fails keeps the edit as an unsaved draft.

Harm if broken. A shopper with the builder open in two tabs loses a build they saved in one tab, with no warning.

## Run it

```bash
bun test tests/build-session.interleavings.test.mjs
```

It runs in well under a second and is part of `bun test`. `INTERLEAVING_DEPTH=9 bun test tests/build-session.interleavings.test.mjs` explores deeper (default 7).

## What it does

The check runs the real `BuildSession` class, not a model of it. It builds two tabs that share one fake `localStorage`, then replays every sequence of up to `DEPTH` actions:

- `tab N edits and saves`. The tab renames its active build (a stand-in for any edit), then awaits `session.save(draft)`. This mirrors `write()` in `build.astro`.
- `tab N receives the storage event`. Offered only when the tab's view is behind the store. It mirrors `onStorage` in `build.astro`, which calls `session.refresh()` and adopts `session.state`.

Two storage modes:

- `shared`. Every `getItem` sees the latest write. This is what the Web Storage spec promises. Checked with Web Locks (granted one holder at a time) and without them (the plain-HTTP fallback).
- `cached`. A tab's reads lag until its storage event arrives. Multi-process browsers can behave like this for a short window.

The fake `setItem` records a violation when the value it replaces is not the last value that tab read or wrote. A failed save that leaves `dirty` false or swaps the draft fails the second half of the property.

## Results at the sync commit

- `shared`, with and without Web Locks. No violation in any order up to depth 7.
- `cached`. **Known finding.** The shortest order is: tab 0 edits and saves, then tab 1 edits and saves before its storage event arrives. Tab 1's `getItem` still returns the old value, so its stale check passes and it overwrites tab 0's build. Web Locks do not prevent this, because the lock orders the writes but does not refresh the stale read. The third test pins this counterexample. In practice the window is the browser's cross-tab propagation delay, usually milliseconds.

## Reading a failure

- A shared-mode test fails with `tab X overwrote tab Y edit N, which it never read`. That is a real lost update in the current code. The message lists the shortest action order. Reproduce it by hand in two tabs on `/build/`, following the order.
- `tab X dropped its unsaved edit`. A refused or failed save cleared `dirty` or replaced the draft.
- The cached-mode test fails because no counterexample is found or a different shortest path is found. The design changed, perhaps for the better. Confirm the new behavior is intended, then update the expected string and the Results section.
- A crash inside the harness (for example `actions(w)[index]` is undefined) is a modeling error, not a product bug. Fix the harness.

Do not weaken the property or skip a mode to make the check pass.

## Coverage and sync

| Covered code | What the check relies on |
|---|---|
| `src/lib/build-session.ts` `BuildSession.refresh`, `BuildSession.save` | Whole class, run as-is |
| `src/pages/build.astro` `write`, `onStorage` | Mirrored by hand in the two actions above |
| `src/lib/custom-build.ts` `STORAGE_KEY`, `serialize`, `deserialize`, `renameBuild` | Imported and used as-is |

Sync commit: `5f4dc85`. At that commit the harness was confirmed to describe the covered code, and it caught two broken variants: removing the stale check in `save`, and clearing `dirty` on a refused save.

To see whether a change touches the covered code:

```bash
git diff 5f4dc85 -- src/lib/build-session.ts src/pages/build.astro src/lib/custom-build.ts
```

If `write` or `onStorage` in `build.astro` changed, update the two mirrored actions to match. Move the sync commit forward only after you have rerun the check and confirmed that the actions still match the code at the new commit.

## Not covered

- More than two tabs, and edits other than a rename. A rename and a part pick go through the same `save`.
- `beforeunload`, the share-link restore path in `astro:page-load`, and the rename input that suppresses `onStorage` while a tab is renaming.
- Real browser timing. The `cached` mode is an assumption about browsers, not a measurement.
- Storage quota errors are covered by `tests/build-session.test.mjs`, not here.
