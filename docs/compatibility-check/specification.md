# Specification: Check build

## Scope

Customers use `/check` to check parts from the existing catalogue. The check does not change products, prices, or stock.

CPU, motherboard, GPU, and PSU are required. Memory, storage, case, and cooler are optional.

## Functional requirements

1. Accept catalogue parts only in their matching groups.
2. Apply the rules below when their required parts are selected. Skip rules for unset optional parts.
3. Show a pass when every applicable rule holds. Otherwise show every failed warning in Traditional Chinese.
4. Show the compared values and add a clearance-data note when a cooler is selected.
5. Offer three complete suggested builds: 高性能, 中性能, and 低性能. Each must pass the rules and show its catalogue total and part-selection reasons.
6. Apply 高性能 on page load. Let customers apply another build or replace individual parts.
7. Mark suitable options with `(合適)` after selections change, using the rules that can already be decided. Leave options unmarked when none can be decided. Coolers receive no mark.

## Compatibility rules

| Rule | Warning condition |
| --- | --- |
| Socket | CPU and motherboard sockets differ. |
| Power | PSU capacity is below CPU watts + GPU watts + 400 W. Equal capacity passes. |
| Memory | Memory generation differs from the motherboard's. |
| Storage | Drive interface does not start with M.2. |
| Case | Case form factor differs from the motherboard's. |

The 400 W reserve represents other component loads in this course increment. It also makes power conflicts observable with the current catalogue.

## Design constraints

The catalogue is the source of part facts. Keep rule comparisons, warning messages, and the headroom value in the rules module. The page displays results from the check function.

## Validation examples

| Case | Selected parts | Expected result |
| --- | --- | --- |
| Pass | Ryzen 7 7800X3D, B650 Steel WiFi, GeForce RTX 4070 SUPER, RM850e | AM5 matches. Required power is 740 W, covered by 850 W. |
| Socket conflict | Ryzen 7 7800X3D, Z790 AORUS ELITE AX, GeForce RTX 4060 Ti, RM850e | AM5 differs from LGA1700. Power passes. |
| Power conflict | Core i7-14700K, MAG B760 TOMAHAWK WIFI, Radeon RX 7800 XT, MAG A750GL PCIE5 | Sockets match. Required power is 788 W, above 750 W. |
| Both conflicts | Ryzen 7 7800X3D, MAG B760 TOMAHAWK WIFI, Radeon RX 7800 XT, MAG A750GL PCIE5 | Sockets differ. Required power is 783 W, above 750 W. |
| Full build | The pass case plus Flare X5 32 GB, 990 PRO 2 TB, North Mid-Tower, and Liquid Freezer III 240 | Pass, with a cooler note. |

## Limits

The current catalogue uses DDR5 memory, M.2 drives, and ATX boards and cases. Failing memory, storage, and case comparisons are tested directly because the page cannot form those conflicts.

Cooler fit, cooler socket support, graphics-card length, and BIOS support are outside the checks because the catalogue lacks those facts. A pass covers the listed rules only.
