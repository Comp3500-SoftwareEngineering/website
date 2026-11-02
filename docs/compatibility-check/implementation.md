# Implementation: Check build

Implementation realises the design. The catalogue pages stay as they are. The new behaviour is a check function plus a Check build page that calls it. This note describes that realisation. It does not include source code.

## 1. What was added

| Piece | Realisation |
| --- | --- |
| Part data | The existing catalogue in `src/data/products.ts`. Each CPU and motherboard now carries a `socket` field, and each CPU, GPU, and PSU a `wattage` field. A memory kit and a motherboard carry `memoryType`, a drive carries `storageForm`, a motherboard and a case carry `formFactor`, and a cooler carries `coolerType`. Names, prices, specs, and categories are unchanged, and no product was added or removed. |
| Compatibility rules | `src/lib/compatibility-rules.ts`. It holds the socket, power, memory, storage, and case comparisons, every warning string, and the 400 W headroom. |
| Check function | `src/lib/check-build.ts`. Its input is the selected parts and its output is a pass or a conflict. It reads part data, then calls the rules for each submitted part. |
| Check build page | `src/pages/check.astro`. The customer submits four required parts and up to four optional ones, across the eight catalogue categories. The page calls the check function and displays the returned pass or conflict. |

## 2. How a submission runs

1. The customer opens the Check build page and chooses four parts from the catalogue.
2. The customer may also choose a memory kit, a drive, a case, and a cooler, or leave any of them unset.
3. The page sends the selected identities to the check function.
4. The check function loads the facts it needs from the part data.
5. The check function applies every applicable rule: socket and power always, and memory, storage, and case when their part is present.
6. The function returns a pass, or a conflict with the warnings that failed.
7. The page shows "這組零件通過相容性檢查。" or the warning text for each failed rule.

The page does not compare sockets and does not add wattages. Those steps stay in the rules, behind the check function.

## 3. Requirement trace

| Requirement | Where it is realised |
| --- | --- |
| Warn when the CPU and motherboard sockets differ | Socket rule, called by the check function, shown by the page. |
| Warn when the PSU cannot cover CPU plus GPU with headroom | Power rule, using CPU watts + GPU watts + 400 W. |
| Warn when the memory generation differs | Memory rule, comparing the kit with the motherboard. |
| Warn when the drive is not M.2 | Storage rule, reading the drive interface. |
| Warn when the case and board sizes differ | Case rule, comparing the two sizes. |
| Raise no warning for an unset optional part | The check calls a rule only when its part is present. |
| Claim no rule for the cooler | The cooler adds a note, not a warning. |
| Show a pass or a conflict | Check function returns one of those two results. The page renders it. |
| Keep part data, rules, and the page separate | Three separate units. The page calls the function. The function calls the rules and reads the part data. |
| Leave the catalogue in place | No catalogue record is created, deleted, or rewritten by a check. |

## 4. Observed results on the current catalogue

| Submission | Result the check function returns |
| --- | --- |
| Ryzen 7 7800X3D, B650 Steel WiFi, GeForce RTX 4070 SUPER, RM850e | Pass. AM5 matches AM5. 120 + 220 + 400 = 740, and the PSU is 850 W. |
| Ryzen 7 7800X3D, Z790 AORUS ELITE AX, GeForce RTX 4060 Ti, RM850e | Conflict: socket warning only. AM5 differs from LGA1700. 120 + 160 + 400 = 680, and the PSU is 850 W. |
| Core i7-14700K, MAG B760 TOMAHAWK WIFI, Radeon RX 7800 XT, MAG A750GL PCIE5 | Conflict: power warning only. LGA1700 matches LGA1700. 125 + 263 + 400 = 788, and the PSU is 750 W. |
| Ryzen 7 7800X3D, MAG B760 TOMAHAWK WIFI, Radeon RX 7800 XT, MAG A750GL PCIE5 | Conflict: both warnings. AM5 differs from LGA1700. 120 + 263 + 400 = 783, and the PSU is 750 W. |
| The first row plus Flare X5 32 GB, 990 PRO 2 TB, North Mid-Tower, Liquid Freezer III 240 | Pass. DDR5 matches DDR5, M.2 2280 is M.2, ATX matches ATX. The cooler adds one note and no warning. |

The memory, storage, and case rules cannot be made to fail through the page, because every current part satisfies them. Section 9 of the specification records that limit, and the tests call each rule directly.

## 5. Tests

`tests/compatibility.test.ts` runs with `bun test`. It covers the submissions in section 4, the boundary where the PSU equals the required power, the 400 W headroom, each of the three new comparisons with both a passing and a failing pair, the note that stands in for the cooler rule, that every one of the 32 catalogue parts appears in one of the eight groups, and that a check leaves the catalogue unchanged. All 15 tests pass.

## 6. Increment boundary

The home page and the catalogue page still only list parts. Check build is the added path. Graphics-card length, cooler clearance, cooler socket support, and BIOS support stay outside this increment, because the catalogue stores no figure for them. A later increment can add those by adding the fields and a rule, and calling it from the same check function.
