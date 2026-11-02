# Part advice

The Check build page lists 32 parts. Three complete sets sit above the form, so the eight groups do not have to be guessed. The sets are classed 高性能, 中性能, and 低性能. Every part in them already exists in the catalogue, and every set passes the current rules.

[performance-bands.md](performance-bands.md) records how a set is classed, the eight parts in each set, the reason for each part, and the rule for the `(合適)` mark on a fitting option. This note keeps the advice that applies whichever set the customer applies.

Required power in every set is CPU watts + GPU watts + 400 W. A set is usable only when the PSU rated wattage is at least that figure, and the CPU socket matches the motherboard socket.

## How to change one part

The customer may replace one part in a set. The replacement should follow the same reason as the original.

| Change | Keep this |
| --- | --- |
| Processor | The motherboard socket. AM5 processors go with B650 Steel WiFi or TUF GAMING B650-PLUS WIFI. LGA1700 processors go with MAG B760 TOMAHAWK WIFI or Z790 AORUS ELITE AX. |
| Graphics card to Radeon RX 7800 XT | A power supply of 850 W or 1000 W, unless the processor is the Ryzen 5 7600. |
| Memory | Any DDR5 kit. Flare X5 32 GB and Trident Z5 Neo RGB 32 GB are the CL30 kits. Fury Beast 64 GB is the only 64 GB kit. |
| Storage | Any of the four drives. Both 2 TB drives are 990 PRO and WD_BLACK SN850X. Both 1 TB drives are Crucial T500 and Kingston KC3000. |
| Case | Any of the four cases. All four are ATX, so each one matches every motherboard. |
| Cooler | Liquid Freezer III 240 as the usual liquid cooler, Kraken 280 RGB when a larger radiator is wanted, and either dual-tower cooler when a liquid cooler is not wanted. |

## Combinations the advice must not offer

These pairs fail a current rule. A suggested set must not contain one.

| Parts | Why it fails |
| --- | --- |
| Ryzen 7 7800X3D or Ryzen 5 7600 with MAG B760 TOMAHAWK WIFI or Z790 AORUS ELITE AX | AM5 processor on an LGA1700 motherboard. |
| Core i7-14700K or Core i5-14600K with B650 Steel WiFi or TUF GAMING B650-PLUS WIFI | LGA1700 processor on an AM5 motherboard. |
| Ryzen 7 7800X3D, Core i7-14700K, or Core i5-14600K with Radeon RX 7800 XT and MAG A750GL PCIE5 | Required power is 783 W or 788 W, and the supply is 750 W. |

Ryzen 5 7600 with Radeon RX 7800 XT and MAG A750GL PCIE5 does pass: 65 + 263 + 400 = 728 W. The advice can offer that pair with the 750 W supply. It cannot offer the same supply once the processor is any of the 120 W or 125 W models.

The 中性能 set uses Radeon RX 7800 XT, so its supply is RM850e. MAG A750GL PCIE5 would fail there.

## What the page shows

Above the eight selects, three choices, in this order:

- 高性能，HK$ 14,592
- 中性能，HK$ 12,792
- 低性能，HK$ 8,892

The page opens on 高性能. Choosing a set fills every select with the part named in that set, and shows the reason from the table under the select. Each option that fits the parts already chosen carries `(合適)`. The customer then presses 檢查配置. Changing a select leaves the other seven as they were and recomputes the marks. The check result is still produced by the existing rules.

Implemented in `src/lib/part-advice.ts`, `src/lib/suitable-parts.ts`, and the suggested-set section of `src/pages/check.astro`. 自行選擇 clears the four optional groups and leaves the four required ones as they are. The totals are read from the catalogue prices, so a price change moves the total with it. No new rule and no new part was added.
