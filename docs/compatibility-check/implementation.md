# Implementation: Check build

Implementation realises the design. The catalogue pages stay as they are. The new behaviour is a check function plus a Check build page that calls it. This note describes that realisation. It does not include source code.

## 1. What was added

| Piece | Realisation |
| --- | --- |
| Part data | The existing catalogue in `src/data/products.ts`. Each CPU and motherboard now carries a `socket` field, and each CPU, GPU, and PSU a `wattage` field. Names, prices, specs, and categories are unchanged, and no product was added or removed. |
| Compatibility rules | `src/lib/compatibility-rules.ts`. It holds the socket comparison, the power comparison, the warning text, and the 400 W headroom. |
| Check function | `src/lib/check-build.ts`. Its input is the four selected parts and its output is a pass or a conflict. It reads part data, then calls the rules. |
| Check build page | `src/pages/check.astro`. The customer submits one CPU, one motherboard, one GPU, and one PSU. The page calls the check function and displays the returned pass or conflict. |

## 2. How a submission runs

1. The customer opens the Check build page and chooses four parts from the catalogue.
2. The page sends those four identities to the check function.
3. The check function loads the socket and the wattage from the part data.
4. The check function applies the socket rule and the power rule.
5. The function returns a pass, or a conflict with the warnings that failed.
6. The page shows "這組零件通過相容性檢查。" or the warning text for each failed rule.

The page does not compare sockets and does not add wattages. Those steps stay in the rules, behind the check function.

## 3. Requirement trace

| Requirement | Where it is realised |
| --- | --- |
| Warn when the CPU and motherboard sockets differ | Socket rule, called by the check function, shown by the page. |
| Warn when the PSU cannot cover CPU plus GPU with headroom | Power rule, using CPU watts + GPU watts + 400 W. |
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

## 5. Tests

`tests/compatibility.test.ts` runs with `bun test`. It covers the four submissions in section 4, the boundary where the PSU equals the required power, the 400 W headroom, and that a check leaves the catalogue unchanged.

## 6. Increment boundary

The home page and the catalogue page still only list parts. Check build is the added path. A later increment can add case size or memory generation by adding a rule and calling it from the same check function. That later work is outside this increment.
