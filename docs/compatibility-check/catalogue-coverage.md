# Catalogue coverage

The Check build page covers all 32 parts on 全部零件.

| Page | Parts | Categories |
| --- | --- | --- |
| 全部零件, `/products/` | 32 | 處理器, 顯示卡, 主機板, 記憶體, 儲存裝置, 電源供應器, 機箱, 散熱 |
| 砌機檢查, `/check/` | 32 | 處理器, 主機板, 顯示卡, 電源供應器, 記憶體, 儲存裝置, 機箱, 散熱 |

The check groups the same catalogue records. The first four groups are required, because the socket rule and the power rule need them. The last four are optional, because a customer may not have chosen them yet. Both pages read `src/data/products.ts`, so no part can appear on one page and be missing from the other.

## How each group is used

| Group | Count | Required | Rule |
| --- | --- | --- | --- |
| 處理器 | 4 | Yes | Socket, and its wattage feeds the power rule. |
| 主機板 | 4 | Yes | Socket, memory generation, and size. |
| 顯示卡 | 4 | Yes | Its wattage feeds the power rule. |
| 電源供應器 | 4 | Yes | Rated wattage. |
| 記憶體 | 4 | No | Generation must match the motherboard. |
| 儲存裝置 | 4 | No | Interface must be M.2. |
| 機箱 | 4 | No | Size must match the motherboard. |
| 散熱 | 4 | No | No rule. The class is shown, with a note. |

## Which rules can fail on the current catalogue

| Rule | Current catalogue |
| --- | --- |
| Socket | Fails for an AM5 CPU with an LGA1700 board, or the reverse. |
| Power | Fails when the PSU is below CPU watts + GPU watts + 400 W. |
| Memory | Cannot fail. Every kit is DDR5 and every board states DDR5. |
| Storage | Cannot fail. Every drive is M.2 2280. |
| Case | Cannot fail. Every case is ATX and every board is ATX. |

The three that cannot fail are still implemented and tested, because a later catalogue entry can trigger them. Each rule is called directly in `tests/compatibility.test.ts` with a failing pair, so the rule is proven even though no current product pair triggers it.

## Still outside the check

Four comparisons need a figure the catalogue does not store:

- Graphics-card length against case clearance.
- Cooler height, or radiator size, against the case.
- Cooler socket support against the CPU socket.
- BIOS support for a CPU on a given board.

Adding a 33rd product would not help. Those four need new fields on the existing parts, and then one rule each, called from the same check function.
