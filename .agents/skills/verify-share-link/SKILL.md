---
name: verify-share-link
description: Exhaustive check over the whole product catalogue that a custom-build share link (/build/?processors=…) and a saved build both restore exactly the parts, quantities and total that were shared or saved. Use before and after changing encodeShare, decodeShare, restoreShared, serialize, deserialize or clampQuantity in src/lib/custom-build.ts, the share-link code in src/pages/build.astro, or the catalogue in src/data/catalogue.json and src/data/products.ts.
---

# Verify share links and saved builds

## The promise

Property, in one sentence. For every build the picker can make, opening its share link, or reloading after it was saved, gives back the same part in every slot, the same quantities and the same total.

Harm if broken. A friend who opens a shared link, or the shopper after a reload, sees a different build or price than the one that was shared or saved, with no warning.

## Run it

```bash
bun test tests/share-link.exhaustive.test.mjs
```

It takes about 6 seconds and is part of `bun test`.

## What it does

The check calls the real functions with no mocks:

- **Share.** `encodeShare(build)` makes the query string. The check opens it as a URL, runs `decodeShare(link.search)` and `restoreShared(initialState(), decoded)` the way `build.astro` does on page load for a browser with no saved builds, and compares the parts and `buildTotal`.
- **Save.** `deserialize(serialize(state))`, the representation that `BuildSession` commits through its IndexedDB adapter and reads after a reload. The browser adapter's migration and atomicity are verified separately by `bun run test:storage`.

Inputs. The domain is finite, so the check covers all of it:

1. Every part combination at quantity 1. Each of the 8 slots is empty or one of its 4 parts, so there are 5⁸ = 390,625 builds, including the empty build.
2. Every slot, part and quantity from 1 to `MAX_QUANTITY` (9) on top of a full build. That is 8 × 4 × 9 = 288 builds.

A failure stops at the first counterexample and prints it in shop terms, for example `link for cooling=liquid-freezer-iii-240×1 restores nothing`.

## Results at the sync commit

Both tests pass. No combination in the catalogue loses or changes a part, quantity or total, through either a link or a save.

The check was shown to fail on two broken variants of `custom-build.ts`:

- `encodeShare` writing the `*quantity` suffix only above 2. The quantity test failed, because quantity 2 came back as 1.
- `decodeShare` skipping the `cooling` slot. Both tests failed with the message above.

## Reading a failure

- `link for … opens …` or `link for … restores nothing`. A real share-link bug. Reproduce it by opening `/build/?<the encoded query>` in a fresh browser session (see the `verify-storefront` skill).
- `saved … reloads as …`. A real save or reload bug in `serialize` or `deserialize`.
- `only N cases`. The catalogue shrank or the generator broke. Check `src/data/catalogue.json` before you lower the minimum; `bun run sync:catalogue` rewrites it from MongoDB, so a product removed through the admin API arrives that way.
- A test timeout. The catalogue grew, so raise `timeout` and update the counts above. Do not cut the input space.

Do not weaken the property or the input space to make the check pass.

## Coverage and sync

| Covered code | How |
|---|---|
| `src/lib/custom-build.ts` `encodeShare`, `decodeShare`, `restoreShared`, `serialize`, `deserialize`, `clampQuantity`, `buildTotal`, `findPart`, `slotParts` | Called as-is |
| `src/data/catalogue.json`, `src/data/products.ts` `products`, `productSlug` | Every product in every slot |
| `src/pages/build.astro` share-link load and `#build-share` click | Mirrored. The link is `${location.origin}/build/?${encodeShare(build)}`, and on load the page runs `decodeShare(location.search)` then `restoreShared` |

Sync commit: `e6c9170`. Since `5c2c66a`, `products` is read from the committed MongoDB snapshot `src/data/catalogue.json` instead of being written in `products.ts` (still 4 parts in each of the 8 slots, so the 390,625 and 288 counts hold). `custom-build.ts` lost one comment, and `build.astro` changed only outside the share-link steps. Removing one cooler from the snapshot fails both tests with `only … cases`. Historical sync `1a23410` recorded the original mutation checks described above.

To see whether a change touches it:

```bash
git diff e6c9170 -- src/lib/custom-build.ts src/data/catalogue.json src/data/products.ts src/pages/build.astro
```

If the share-link code in `build.astro` changed, update the mirrored steps in `check()`. Move the sync commit forward only after you rerun the check and confirm it still matches the code at the new commit.

## Not covered

- Restoring a link into a browser that already has saved builds. `restoreShared` then reuses a matching build or adds a new one. That is covered by examples in `tests/custom-build.test.mjs`, not exhaustively.
- Hand-edited or malformed links, such as unknown slugs or `*0`. `decodeShare` drops or clamps those by design, and example tests cover them.
- Quantities above 1 in more than one slot at the same time. Each slot encodes on its own, so the per-slot quantity sweep covers the encoding, but the combination is not enumerated.
- The clipboard, the page redirect after a restore, and anything the browser does to the URL.
