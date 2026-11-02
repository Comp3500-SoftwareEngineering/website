# Implementation: Check build

Implementation realises the design. The catalogue pages stay as they are. The new behaviour is a check function plus a Check build page that calls it. This note describes that realisation. It does not include source code.

## 1. What was added

| Piece | Realisation |
| --- | --- |
| Part data | The existing catalogue in `src/data/products.ts`. Each CPU and motherboard now carries a `socket` field, and each CPU, GPU, and PSU a `wattage` field. A memory kit and a motherboard carry `memoryType`, a drive carries `storageForm`, a motherboard and a case carry `formFactor`, and a cooler carries `coolerType`. Names, prices, specs, and categories are unchanged, and no product was added or removed. |
| Compatibility rules | `src/lib/compatibility-rules.ts`. It holds the socket, power, memory, storage, and case comparisons, every warning string, and the 400 W headroom. |
| Check function | `src/lib/check-build.ts`. Its input is the selected parts and its output is a pass or a conflict. It reads part data, then calls the rules for each submitted part. |
| Check build page | `src/pages/check.astro`. The customer submits four required parts and up to four optional ones, across the eight catalogue categories. The page calls the check function and displays the returned pass or conflict. |
| Part advice | `src/lib/part-advice.ts`. It holds the three sets, classed 高性能, 中性能, and 低性能, the reason for each part, and the total read from catalogue prices. The page shows them above the form. |
| Suitable mark | `src/lib/suitable-parts.ts`. It decides, for each option, whether that part fits the parts already chosen. A fitting option gains `(合適)`. It reuses the same rules and the same headroom; it adds no rule. |

## 2. How a submission runs

1. The customer opens the Check build page and chooses four parts from the catalogue.
2. The page opens with 高性能 already applied, so no group starts empty.
3. The customer may apply another set, or replace any single part. A set fills all eight groups and shows why each part was chosen.
4. The customer may also choose a memory kit, a drive, a case, and a cooler, or leave any of them unset.
5. The page sends the selected identities to the check function.
6. The check function loads the facts it needs from the part data.
7. The check function applies every applicable rule: socket and power always, and memory, storage, and case when their part is present.
8. The function returns a pass, or a conflict with the warnings that failed.
9. The page shows "這組零件通過相容性檢查。" or the warning text for each failed rule.

Every option whose rules already pass carries `(合適)`. The mark is recomputed after a set is applied and after any select changes, and it never replaces the check: a part without the mark can still be submitted.

The page does not compare sockets and does not add wattages. Those steps stay in the rules, behind the check function.

## 3. Requirement trace

| Requirement | Where it is realised |
| --- | --- |
| Suggest a workable set instead of asking the customer to guess | Part advice, three sets above the form, each applied in one action. |
| Class the sets by performance rather than by resolution or brand | The three labels are 高性能, 中性能, and 低性能, in that order. The class comes from the stored price. |
| Show why each suggested part was chosen | A reason under each select, taken from the advice data. |
| Mark a part that fits the parts already chosen | Suitable mark, `(合適)` on the option, recomputed after every change. |
| Claim nothing while a rule is still undecidable | An option stays unmarked until the part the rule needs is selected. |
| Keep a suggestion from breaking a rule | Advice tests assert that every set passes, matches sockets, and never pairs the Radeon RX 7800 XT with a 750 W supply. |
| Apply the [specified compatibility checks](specification.md#6-functional-requirements) | Compatibility rules, called by the check function for each submitted part. The cooler adds a note. |
| Show a pass or a conflict | Check function returns one of those two results. The page renders it. |
| Keep part data, rules, and the page separate | Three separate units. The page calls the function. The function calls the rules and reads the part data. |
| Leave the catalogue in place | No catalogue record is created, deleted, or rewritten by a check. |

## 4. Observed results on the current catalogue

The tests cover the [worked examples and catalogue limits](specification.md#9-requirements-validation). They test failing memory, storage, and case comparisons directly because the current catalogue has no conflicting pair for those rules.

## 5. Tests

Run `bun test` to check `tests/compatibility.test.ts` and see the current results. Coverage includes:

- Compatibility: worked examples, equal PSU capacity, headroom, optional-part rules, cooler notes, catalogue coverage, and unchanged catalogue data.
- Suggested builds: performance order, part kinds, compatible combinations, and totals calculated from catalogue prices.
- Suitable-part marks: matching and conflicting choices, incomplete selections, and every part in each suggested build except the cooler.

## 6. Increment boundary

The home page and the catalogue page still only list parts. Check build is the added path. Graphics-card length, cooler clearance, cooler socket support, and BIOS support stay outside this increment, because the catalogue stores no figure for them. A later increment can add those by adding the fields and a rule, and calling it from the same check function.
