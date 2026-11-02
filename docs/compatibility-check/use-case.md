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

## Short description

Check build is the task a customer performs after choosing a processor, a motherboard, a graphics card, and a power supply, and sometimes a memory kit, a drive, a case, and a cooler as well. The customer wants to know whether that set can be used together. The storefront answers with a pass or a conflict.

A socket conflict means the CPU and the motherboard do not use the same socket. A power conflict means the PSU rated wattage is below the CPU wattage, the GPU wattage, and the 400 W headroom. A memory conflict means the kit's generation differs from the board's. A storage conflict means the drive is not M.2. A case conflict means the case size differs from the board size. The customer can receive any combination of these warnings.

Only the four required parts decide the socket and power rules, so the check still answers when the optional four are left unset. The cooler adds a note instead of a warning, because the catalogue records its class but not the space it needs. The catalogue is only the source of the part facts. This use case adds no new part, changes no existing part, and covers all eight catalogue categories.
