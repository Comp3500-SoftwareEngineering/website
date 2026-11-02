# Compatibility-check increment

This folder records one increment of the PC storefront. The part catalogue stays as it is. The increment adds a Check build compatibility check. The work follows the process activities in the course: specification, then design, then implementation.

| Order | Activity | File |
| --- | --- | --- |
| 1 | Specification | [specification.md](specification.md) |
| 2 | Use case model | [use-case.md](use-case.md) |
| 3 | Sequence diagram | [sequence-diagram.md](sequence-diagram.md) |
| 4 | Design | [design.md](design.md) |
| 5 | Implementation | [implementation.md](implementation.md) |

The check has two rules.

1. Warn when the CPU socket and the motherboard socket differ.
2. Warn when the PSU rated wattage is below the CPU wattage plus the GPU wattage plus 400 W of headroom.

A result is a pass when both rules hold. A result is a conflict when one or both rules fail. These documents describe that increment. They do not contain program code.
