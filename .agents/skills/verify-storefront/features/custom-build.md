# Custom build

On `/build/` a shopper picks one part per slot, sets quantities, sees the running total and a compatibility status, keeps several named builds in the browser, and shares a build by link.

## Sub-features

- `build-pick` selects a part for the active slot. The slot row and `#build-total` update.
- `build-quantity` uses `+` and `−` within 1–9. The line total is quantity × unit price.
- `build-compat` shows `Compatible`, `Incomplete` or `Needs attention` in `#build-match-status`, with notes. `Compatible only` hides parts that would clash.
- `build-saved` keeps builds after a reload. `New build`, `Rename` and `Delete` manage them.
- `build-share` copies `/build/?<slot>=<slug>[*qty]…`. Opening that link restores the parts.
- `build-summary` at `/build/?view=summary` lists each line and the total.

## How to get to it (user POV)

- `Build` in the header or footer.
- A share link.

## Driving it with agent-browser

Preconditions: baseline, with an empty `localStorage`.

- **Pick.** Run `B open http://localhost:4399/build/` and `B click '[data-results="processors"] [data-part="ryzen-5-7600"]'`. `#build-total` reads `HK$ 1,399`.
- **Quantity.** Pick `graphics` → `geforce-rtx-4060-ti` (`B click '[data-slot="graphics"] [data-select-slot]'`, then the part), then `B click '[data-slot="graphics"] [data-increase]'`. The line reads `HK$ 6,798` and the total is `HK$ 8,197`.
- **Compatibility.** Pick an LGA1700 board (`mag-b760-tomahawk-wifi`) with `Show all parts` pressed (`B click '[data-compat="off"]'`). `#build-match-status` reads `Needs attention` and the note names both sockets.
- **Persistence.** Run `B open http://localhost:4399/build/` again. The same parts and total come back.
- **Share.** Open `/build/?processors=ryzen-5-7600&graphics=geforce-rtx-4060-ti*2` in a new session. The URL becomes `/build/` and the total is `HK$ 8,197`.

## Gotchas

- Picking with `Compatible only` on hides clashing parts. Turn it off to reach a clash on purpose.
- The clipboard is unavailable in headless sessions, so `Share` shows a `Copy this link` field instead. Read the link from `#build-share-link`.
- Two tabs on the same build: the second save reports `changed in another tab`. That is intended.
