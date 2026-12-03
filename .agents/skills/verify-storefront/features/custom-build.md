# Custom build

On `/build/` a shopper picks one part per slot, sets quantities, sees the running total and a compatibility status, keeps several named builds in the browser, and shares a build by link.

## Sub-features

- `build-pick` selects a part for the active slot. The slot row, `#build-selected` (`2 of 8 selected`) and `#build-total` update.
- `build-quantity` uses `+` and `−` within 1–9. Both buttons are disabled at the limits. The line total is quantity × unit price.
- `build-compat` shows `Compatible`, `Incomplete` or `Needs attention` in `#build-match-status`, with notes in `#build-match-notes`. `Compatible only` (on by default) hides parts that would clash.
- `build-saved` keeps builds after a reload. `#build-add` makes a new build, `#build-rename` turns the tab into an input, and `#build-delete` removes the build (an empty one at once, a non-empty one after the `#build-confirm` bar).
- `build-share` copies `/build/?<slot>=<slug>[*qty]…`. Opening that link restores the parts. `#build-share` is disabled while the build is empty.
- `build-summary` at `/build/?view=summary` lists each line and the total, and the bar link reads `Back to parts`.

## How to get to it (user POV)

- `Build` in the header or footer.
- A share link.

## Driving it with agent-browser

Preconditions: baseline. Use a fresh `agent-browser` session, because saved builds live in IndexedDB and clearing only `localStorage` does not reset them. The page is ready when `#custom-build` has no `inert` attribute: `B wait --fn "!document.querySelector('#custom-build').hasAttribute('inert')"`.

- **Pick.** Run `B open http://localhost:4399/build/` and `B click '[data-results="processors"] [data-part="ryzen-5-7600"]'`. `#build-total` reads `HK$ 1,399` and `#build-match-status` reads `Incomplete`.
- **Quantity.** Pick `graphics` → `geforce-rtx-4060-ti` (`B click '[data-slot="graphics"] [data-select-slot]'`, then the part). Wait for the total to read `HK$ 4,798` (CPU plus graphics card), then `B click '[data-slot="graphics"] [data-increase]'`. `[data-slot=graphics] [data-qty]` reads `2`, the line reads `HK$ 6,798` and the total is `HK$ 8,197`. `[data-decrease]` goes back to `1` and is then disabled. The ceiling is `9`.
- **Compatibility.** With the AM5 processor picked, open `motherboards`. `mag-b760-tomahawk-wifi` is hidden. Run `B click '[data-compat="off"]'` and pick it. `#build-match-status` reads `Needs attention` and `#build-match-notes` names `AM5` and `LGA1700`.
- **Persistence.** Wait until `#build-save-status` is empty (the save has committed), then run `B open http://localhost:4399/build/` again. The same parts and total come back.
- **Summary.** `B click '#build-next'`. The URL is `?view=summary`, `#build-summary-total` reads the current total (`HK$ 9,996` after the steps above, which added the motherboard), `[data-summary-slot=graphics] [data-summary-line]` reads `HK$ 6,798`, `#build-next-label` reads `Back to parts` and `#build-columns` is hidden. Click `#build-next` again to return to `/build/`.
- **Manage builds.** `B click '#build-delete'` on a non-empty build shows `#build-confirm` with `Delete “<name>”?`. `B click '#build-confirm-cancel'` keeps it. `B click '#build-add'` adds a second tab with total `HK$ 0`. `B click '#build-rename'`, `B fill '#build-tabs input' 'Gaming rig'` and `B press Enter` rename it (24 characters at most, blank is ignored, Escape cancels). Deleting that empty build removes it with no confirmation.
- **Share.** Open `/build/?processors=ryzen-5-7600&graphics=geforce-rtx-4060-ti*2` in a new session. The URL becomes `/build/` once the build is saved and the total is `HK$ 8,197`. An identical existing build is reused, not duplicated.

## Gotchas

- Wait for each action's result before the next click. `B click` on `[data-increase]` straight after picking a part can be lost while the page re-renders, so wait for the total first.
- `B dblclick` sends the page one click, so it raises the quantity by 1. Use two `B click` calls for two steps.
- Picking with `Compatible only` on hides clashing parts. Turn it off to reach a clash on purpose.
- Headless Chromium grants the clipboard, so `Share` shows `Link copied` in `#build-status` and the `Copy this link` field (`#build-share-fallback`, `#build-share-link`) stays hidden. The field appears only when the clipboard write fails. The headless page cannot read the clipboard back, so check the link through the share-import step.
- Two tabs on the same build: the second save reports `Saved builds changed in another tab. Your edits are unsaved…` in `#build-save-status`. That is intended.
