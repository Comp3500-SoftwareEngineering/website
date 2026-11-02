# Use case: Check build

The customer is the only actor. The use case is one task: submit catalogue parts and receive a pass or a conflict. Four parts are required and four are optional. The system boundary is the PC storefront. The part catalogue is inside that boundary. It is data the check reads. It is not a second actor, and this use case does not rebuild it.

```mermaid
flowchart LR
  customer((Customer))
  subgraph storefront [PC storefront]
    checkBuild([Check build])
  end
  customer --- checkBuild
```

## Tabular description

| | |
| --- | --- |
| Use case | Check build |
| Actors | Customer |
| Description | The customer submits one CPU, one motherboard, one GPU, and one PSU from the existing catalogue, and may add a memory kit, a drive, a case, and a cooler. The storefront checks the sockets, the power, the memory generation, the drive interface, and the case size, then shows a pass or a conflict. |
| Data | The selected parts, including the socket, wattage, memory generation, drive interface, form factor, and cooler class already stored with those parts. |
| Stimulus | The customer submits the parts. |
| Response | A pass when every applicable rule holds. Otherwise a conflict that states each failed warning. |
| Comments | The four required parts decide the socket and power rules. An optional part that is not submitted raises no warning. The cooler has no rule. Graphics-card length, cooler clearance, and BIOS support are outside this use case. |

See the [functional requirements](specification.md#6-functional-requirements) for the warning conditions and optional-part behaviour.
