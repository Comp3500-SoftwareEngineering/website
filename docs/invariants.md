# Performance and invariant audit

Verified on 2026-11-29 against base `6434622`, with 32 products, on `experiment/codebase-optimization`. This audit covers the current source and reachable fix history; it does not claim discovery of every invariant or complete formal verification.

## Changes and counterexamples

| Before | After | Evidence |
| --- | --- | --- |
| Two cached snapshots can both pass the localStorage comparison; the second save overwrites an unseen edit | Comparison and write share one IndexedDB read/write transaction. A stale draft is refused and retained in memory | Legacy control reproduces the original two-save failure; both atomic snapshot models pass; actual IndexedDB concurrent-writer and stale-session checks |
| A notification read starts, then the user opens Rename; when the read finishes, rendering clears the unfinished editor | A guard runs before and after the read, before adopting either state or the saved comparison baseline. Notifications are deferred during rename/delete confirmation | Preserved deterministic reproduction failed before the fix and passes afterward in `tests/build-page.interleavings.test.mjs`; controlled browser delivery preserves real input and focus |
| Malformed saved quantity `{ "toString": null }` throws during number conversion | Only primitive numbers and strings are converted; other JSON values default to one | Failing regression test before the fix; hostile-quantity property now passes |
| Restored ID `"Infinity"` or an unsafe integer can generate duplicate build IDs | Unsafe candidates fall back to a free integer | Extreme-ID regression property |
| Truncating `" 🎮".repeat(30)` leaves whitespace that disappears after reload | Names are trimmed after truncation | Generated state sequences and Unicode examples |
| At 1024×600, filter controls consume the result scrollport and the total bar blocks selection; a separate case occurs at 1440×900 before scrolling | Short windows use document scrolling. Tall desktop pickers scroll filters and results together. Scroll clearance follows the measured total-bar height | Before screenshots and blocked-click output; all seven viewport selection journeys now pass |
| At 320 px, “Motherboards” extends beyond its category card | Category labels can wrap inside their cards | Original navigation assertion and geometry showed 130 px of content in a 126 px target; navigation and a new Bombadil property guard it |

IndexedDB is authoritative after migration. Its database and record key are `comp3500.custom-build.v1`; the object store is `builds`. The first transaction imports the existing localStorage value. Later saves update a best-effort localStorage mirror and notify clean tabs through storage events and BroadcastChannel. Notifications do not decide whether a save is safe. Failed initialization cannot authorize an empty fallback save.

Saves are queued per session. Refreshes use a revision check so a delayed read cannot replace a newer read or edit. A caller guard is checked before and after reading, before updating the session's state or comparison baseline. The page records deferred notifications and applies them after an editor/confirmation is cancelled or a save succeeds. Failed/conflicting saves retain the draft and keep the notification deferred; automatically adopting remote data would discard that draft. Unfinished rename input also guards reload requests, and client-navigation cleanup commits the editor through the normal guarded save path. The builder remains inert until its initial read completes, then enables editing even if reading failed, showing the existing warning and retaining unsaved edits.

## Benchmarks

Windows, Bun 1.4.5. Same script, catalogue and workloads, one warm-up followed by five measured batches. The baseline is copied from `6434622` into a temporary directory; no branch checkout is needed.

| Workload | Baseline median (range) | Updated median (range) |
| --- | ---: | ---: |
| 320,000 successful part lookups | 198.84 ms (194.92–224.24) | 6.91 ms (5.75–8.82) |
| 50,000 empty-query filters over four CPUs | 182.22 ms (176.59–204.31) | 5.42 ms (4.15–6.70) |

The observed improvements are 28.8× for lookup and 33.6× for empty-query filtering. These are function benchmarks, not website load or interaction latency measurements. Nonempty search is also measured as a control, but its samples were noisy; no typed-search speedup is claimed. Earlier lookup measurements were 160.29 → 7.71 ms; the previous “21×” figure referred only to that workload.

Lookup now uses a bounded slug index followed by a category check. This assumes the catalogue is immutable during the module's lifetime and its slugs are globally unique; catalogue tests check uniqueness. Empty-query filtering skips search text construction and Unicode normalization. Sorting reuses the fresh array returned by `filter()`, removing one copy without mutating the caller's list. No dependency was added, and no arbitrary deletion target was pursued.

The original share/save sweep exceeded its unchanged 60-second timeout. All 48 original tests still pass, alongside seven new editor/refresh tests: 55 tests total, including the unchanged 390,625 quantity-one combinations and 288 per-slot quantity cases. The post-fix suite took 13.41 seconds while browser tests were active; TypeScript reported zero errors, warnings or hints, and all 35 static routes built successfully. This is not a controlled whole-suite speedup measurement. The post-fix benchmark rerun confirmed medians of 6.20 ms for lookup and 2.97 ms for empty-query filtering; the table above records the paired comparison.

## Property coverage

| Invariant | Verification and boundary |
| --- | --- |
| Slugs are unique, route-safe and in known categories | Existing tests exhaust the catalogue |
| Lookup accepts exactly the products belonging to a slot | Every slot × product, plus missing and prototype-like keys |
| Prices parse and format without changing value | Entire catalogue; prices are whole HKD |
| Quantity is an integer in [1, 9] and clamping is idempotent | 10,001 fractional values plus non-finite and extreme boundaries; proof argument below |
| Valid states remain nonempty, have an existing active ID and unique IDs | 5,000 deterministic operation steps and extreme restored IDs |
| Operations preserve their input and inactive builds | Serialization snapshots and inactive-build comparisons at every generated step |
| Names remain nonempty, at most 24 code points and stable across reload | Generated renames, Unicode examples and serialization equality |
| Total equals the sum of catalogue unit price × quantity | Independent sum for every build at every generated step |
| Share/save round trips preserve slots and quantities | 390,625 exhaustive quantity-one builds, 288 per-slot quantity cases, plus mixed quantities in generated multi-build states |
| Restoring existing parts does not duplicate a saved build | Every build is restored and compared at every generated step |
| Search tolerates case, term order and fullwidth ASCII | Every product name; existing punctuation and Traditional Chinese examples |
| CPU/GPU draw and M.2 demand obey capacity bounds | Every catalogue CPU/GPU/PSU combination × quantities 1–9; every board/drive combination × quantities 1–9 |
| Remaining compatibility rules and warning severity/status behave as specified | Existing focused R1–R7 examples; arbitrary fact combinations are not exhaustive |
| Clearing filters preserves every category's products | All categories × both match modes × three sorts × three empty/whitespace queries; eight actual recovery-button journeys |
| A save cannot overwrite an unseen value | 1,343 schedules per snapshot mode to depth 7, and 9,449 per mode to depth 9; actual IndexedDB transaction checks |
| Refused/failed saves retain their draft | Bounded interleavings, injected failures/retry and real browser stale-session saves |
| Rapid saves and delayed refreshes preserve the newest edit | Queued-save test, refresh-during-edit test and reversed read-completion test |
| Unfinished editors and delete confirmations survive notification reads | Actual page callbacks under controlled read interleavings; input/focus, baseline, cancellation and deferred drain checks, plus real-editor integration tests |
| Migration and notification failures cannot erase a committed save | Real IndexedDB tests: multiple builds with all slots and varied quantities, failed import, repeat/reopen idempotency, old-tab edits ignored after import, failed mirror after commit and abort after put success |
| Browser state matches the visible interface | Bombadil checks totals, counts, current titles/navigation, one heading, target sizes, alt text, horizontal overflow, picker recovery, scrollport size and category-label overflow |

The operation generator uses seed 3500 and a 32-bit LCG for 5,000 steps: choose, quantity, remove, add, rename, switch, delete and restore. It is reproducible sampling, not exhaustive enumeration or automatic shrinking.

The real-browser storage fixture runs 100 batches with three independent sessions/connections and rotating submission order. Each batch must commit exactly one distinct draft and retain both rejected drafts. It uses a random test database, separate from the application's saved builds.

## Historical fixes and remaining coverage gaps

| Fix | Coverage |
| --- | --- |
| `588bf89`: save without Web Locks | The new protocol does not require Web Locks. Every product × quantity round-trips through sessions; browser checks exercise IndexedDB directly |
| `f758d33`: recover from an empty picker | Pure filter properties, rendered-state Bombadil property and actual recovery-button journeys for all eight slots |
| `493d7cb`: avoid native view-transition freezes | Existing navigation journey checks document identity and time origin across all 32 product routes; Bombadil checks current title/navigation within three seconds |
| Newly found parsing, ID and name bugs | Explicit regressions plus generated state/input properties |
| `185d8f8`: alignment on `origin/fixed-somebug` | Not part of this branch's base; its styling is not imported or claimed verified |

The native-transition fix is still guarded by browser journeys and liveness properties, not an exhaustive property over navigation schedules. Historical fixes on unmerged branches and undocumented bugs cannot be claimed covered. Quota errors are injected at the storage boundary, not produced by exhausting a browser's disk quota. Clipboard failure paths, unload dialogs, navigation during in-flight saves and all possible concurrent editing operations are not exhaustively generated.

## Proof arguments and assumptions

These are manual arguments about the implementation, supported by tests; they are not machine-checked proofs of JavaScript, the browser or the entire application.

**Atomic save.** The adapter reads the stored value, compares it with the session's last observed raw string, and conditionally puts the new raw string in one read/write transaction over the same object store. Overlapping transactions are serialized, so two distinct writes with the same expected value cannot both succeed. Success is reported only on transaction completion. A mismatch does not update the stored record or clear the session's draft. This relies on a conforming [IndexedDB transaction scheduler](https://www.w3.org/TR/IndexedDB/#transaction-scheduling), completed initialization and all participating writers using this protocol. It excludes application versions that write localStorage directly, external storage tampering and OS/disk failure.

**Quantity.** Non-finite numbers return one. Finite values are truncated to an integer and bounded by the nested maximum/minimum to [1, 9]. Integers already inside that interval are unchanged, establishing idempotence.

**IDs.** For a finite list of unique string IDs, the candidate starts at the maximum plus one when safe, otherwise at one. The loop returns only an unoccupied ID. In the fallback case n existing IDs cannot occupy all n+1 positive candidates. This assumes a collection representable within the runtime's memory and safe integer bounds.

**State.** `initialState` has one build and a matching active ID. Part edits and rename preserve IDs and membership; switch accepts only existing IDs; add/restore allocate fresh IDs or reuse an existing build; delete selects a remaining member or returns `initialState`. Induction establishes nonempty membership, active-ID membership and unique IDs for valid input states and typed restore parts. Deserialization separately removes duplicate IDs and chooses an existing active ID.

**Slot-local round trips.** Catalogue slugs contain neither `*` nor query separators. Each slot has its own query key. Encoding a valid slug and quantity 1–9, then validating and decoding it, restores both values; clamping leaves those quantities unchanged. The argument composes across slots, including simultaneous quantities above one. It assumes stable catalogue names/slugs between encoding and decoding. Unknown old slugs are intentionally dropped.

## Browser evidence and environment

Visible agent-browser journeys use the Windows Astro preview at `http://localhost:4399`; browsers remain open. Evidence is outside the repository:

- `%TEMP%/comp3500-optimization/picker-1024-before.png`: original blocked click.
- `%TEMP%/comp3500-optimization/navigation-target-failure.png`: original narrow category overflow.
- `%TEMP%/storefront-builder-evidence-*/`: seven viewport screenshots, recovery before/after, reload/summary and clean-tab refresh evidence. The successful runner prints its exact directory.
- The final successful builder run used `%TEMP%/storefront-builder-evidence-FkHDqH/`. A fresh share-link journey restored a CPU and two GPUs to HK$ 8,197; its screenshot is `%TEMP%/comp3500-optimization/share-restored.png`.
- `%TEMP%/comp3500-optimization/final-fuzz-*.log` and `1024-600.bin`, `390-844.bin`, `1440-900.bin`: final fuzz logs and replay traces.

The earlier reviewed Bombadil matrix passed 3,065 actions: 1,027 at 1024×600, 1,077 at 390×844 and 961 at 1440×900. After the editor fix, another three two-minute runs passed 2,434 actions: 811, 874 and 749 respectively, with no property violation. They used Linux Bombadil 0.8.0 and Chromium 159 in WSL. WSL could not reach the Windows loopback preview, so temporary loopback-only Python servers served isolated copies of the same Windows-built static `dist/` at ports 4499–4501. This checks the built artifact; it does not verify a production host's routing or headers. Post-fix logs are `submission-fuzz-*.log`, with replay traces `submission-1024-600.bin`, `submission-390-844.bin` and `submission-1440-900.bin` in the same evidence directory.

The post-fix builder evidence is `%TEMP%/storefront-builder-evidence-A1m79f/`; editor screenshots are `%TEMP%/storefront-rename-evidence-Ucg6PP/`. The latter is a controlled integration test: a fixture delivers committed storage changes without blurring the real editor, and checks focus, cancellation, stale commit rejection and the saved value independently.

The existing runner's history-rate-limit flag was retained. Browser sandboxing was not disabled. Missing `libasound2t64` was installed in WSL after refreshing its stale package index. No application dependency or lockfile changed. Windows command handling now preserves selectors and query separators, captures output outside the repo and avoids daemon-inherited pipe hangs. A navigation attempt and an intermediate fuzz matrix encountered transient 404s while `dist/` was rebuilt; these invalidated attempts are not treated as successful tests. Final fuzz runs use immutable copies of the output, and final journeys use a stable build. Switching tabs commits a rename on blur, so the editor integration test delivers controlled storage notifications while the input stays focused rather than claiming a manually timed stale-tab rename.

## Reproduce

```sh
bun install --frozen-lockfile
bun run check
bun test
INTERLEAVING_DEPTH=9 bun test tests/build-session.interleavings.test.mjs
bun tests/lookup.bench.mjs
bun run build
bun run astro preview --background --port 4399
TEST_URL=http://localhost:4399 bun run test:navigation
TEST_URL=http://localhost:4399 bun run test:builder
TEST_URL=http://localhost:4399 bun run test:storage
TEST_URL=http://localhost:4399 bun run test:rename
TEST_URL=http://localhost:4399 TIME_LIMIT=2m bun run test:ui -- --width 1024 --height 600
TEST_URL=http://localhost:4399 TIME_LIMIT=2m bun run test:ui -- --width 390 --height 844
TEST_URL=http://localhost:4399 TIME_LIMIT=2m bun run test:ui -- --width 1440 --height 900
```

Use Bash for the inline environment assignments and Bombadil. In PowerShell set `$env:TEST_URL='http://localhost:4399'` first. `BROWSER_SESSION` optionally selects a dedicated session for rerunning a failed journey. Use a fresh session for a clean-state run. Do not rebuild `dist/` while browser tests are running. Set `ASTRO_TELEMETRY_DISABLED=1` if the host disallows Astro's per-user telemetry config directory.

To reproduce the benchmark baseline in PowerShell, with Bun on PATH:

```powershell
$baseline = Join-Path $env:TEMP 'comp3500-optimization-baseline'
New-Item -ItemType Directory -Force -Path "$baseline/src/lib","$baseline/src/data","$baseline/tests" | Out-Null
foreach ($file in @('custom-build.ts','catalogue.ts','part-filter.ts')) {
  git show "6434622:src/lib/$file" | Set-Content "$baseline/src/lib/$file" -Encoding UTF8
}
Copy-Item src/data/products.ts "$baseline/src/data/products.ts"
Copy-Item tests/lookup.bench.mjs "$baseline/tests/lookup.bench.mjs"
bun "$baseline/tests/lookup.bench.mjs"
bun tests/lookup.bench.mjs
```

The current catalogue is unchanged from the baseline. Each benchmark asserts its result counts; timing is diagnostic and is not a flaky CI threshold. To replay a fuzz trace, start Chromium with a remote debugger and use the `--reproduce` command printed in its saved log, replacing the transient trace path with the saved `.bin` path.

## Git review

Fetched `origin/main`: still `6434622`, equal to this branch's base, with no upstream changes or current merge conflict. Fetched `origin/fixed-somebug`: `45c69ce`, with four unmerged commits. It overlaps this patch in `src/pages/build.astro` and `src/styles/global.css`, including scoped builder styles and summary alignment. These require integration review and another browser run if both branches are later merged. Its login/header changes were not imported. Neither `main` nor `fixed-somebug` was checked out or modified.

## Remaining limitations

After migration, edits made by an older storefront version to localStorage are not reimported. Reload all older storefront tabs before continuing to edit after upgrading; those tabs cannot participate in the new save protocol until reloaded. If IndexedDB cannot be read or written, automatic saving is refused; the draft and sharing path remain available. localStorage and BroadcastChannel notifications are best effort; missed notifications can leave a clean tab stale until refresh, but its attempted save still performs the atomic comparison. Deferred notifications cannot replace a conflicting unsaved draft; they remain deferred until that draft is resolved or explicitly discarded.

Fuzzing is finite, the concurrency models are bounded, and the proof arguments rely on stated platform and input assumptions. Field performance, other browser engines, abrupt process/disk failure and production deployment configuration were not measured. Screenshots and traces remain local and must be attached separately when the approved PR is created.
