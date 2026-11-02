# Compatibility-check increment

This folder records one increment of the PC storefront. The part catalogue stays as it is. The increment adds a Check build compatibility check. The work follows the process activities in the course: specification, then design, then implementation.

| Order | Activity | File |
| --- | --- | --- |
| 1 | Specification | [specification.md](specification.md) |
| 2 | Use case model | [use-case.md](use-case.md) |
| 3 | Sequence diagram | [sequence-diagram.md](sequence-diagram.md) |
| 4 | Design | [design.md](design.md) |
| 5 | Implementation | [implementation.md](implementation.md) |

The check has five rules, each of which applies only when the parts it needs are present.

1. Warn when the CPU socket and the motherboard socket differ.
2. Warn when the PSU rated wattage is below the CPU wattage plus the GPU wattage plus 400 W of headroom.
3. Warn when the memory generation differs from the motherboard's.
4. Warn when the drive is not M.2.
5. Warn when the case size differs from the motherboard size.

The first two rules always apply, because their four parts are required. The last three apply only when the memory kit, the drive, or the case is submitted. The cooler has no rule. A result is a pass when every applicable rule holds, and a conflict otherwise.

The check page offers all 32 catalogue parts across eight groups: four required and four optional. On the current catalogue the memory, storage, and case rules cannot fail, because every kit is DDR5, every drive is M.2, and every case and board is ATX.

Three complete sets sit above the form, classed 高性能, 中性能, and 低性能, so the customer does not have to guess a first combination. An option that fits the parts already chosen is marked `(合適)`.

These documents describe that increment. They do not contain program code.
