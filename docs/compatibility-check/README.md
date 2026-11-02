# Compatibility-check increment

This folder records one increment of the PC storefront. The part catalogue stays as it is. The increment adds a Check build compatibility check. The work follows the process activities in the course: specification, then design, then implementation.

| Order | Activity | File |
| --- | --- | --- |
| 1 | Specification | [specification.md](specification.md) |
| 2 | Use case model | [use-case.md](use-case.md) |
| 3 | Sequence diagram | [sequence-diagram.md](sequence-diagram.md) |
| 4 | Design | [design.md](design.md) |
| 5 | Implementation | [implementation.md](implementation.md) |
| — | Catalogue coverage | [catalogue-coverage.md](catalogue-coverage.md) |
| — | Part advice | [part-advice.md](part-advice.md) |

The check has five rules, each of which applies only when the parts it needs are present.

1. Warn when the CPU socket and the motherboard socket differ.
2. Warn when the PSU rated wattage is below the CPU wattage plus the GPU wattage plus 400 W of headroom.
3. Warn when the memory generation differs from the motherboard's.
4. Warn when the drive is not M.2.
5. Warn when the case size differs from the motherboard size.

The first two rules always apply, because their four parts are required. The last three apply only when the memory kit, the drive, or the case is submitted. The cooler has no rule. A result is a pass when every applicable rule holds, and a conflict otherwise.

The check page offers all 32 catalogue parts across eight groups: four required and four optional. [catalogue-coverage.md](catalogue-coverage.md) records how each group is used and which rules can fail on the current catalogue.

Three named sets sit above the form, so the customer does not have to guess a first combination. [part-advice.md](part-advice.md) records the sets, the reason for each part, and the combinations the advice must not offer.

These documents describe that increment. They do not contain program code.
