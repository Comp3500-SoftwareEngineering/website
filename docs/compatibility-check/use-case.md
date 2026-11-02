# Use case: Check build

The customer is the only actor. The use case is one task: submit four catalogue parts and receive a pass or a conflict. The system boundary is the PC storefront. The part catalogue is inside that boundary. It is data the check reads. It is not a second actor, and this use case does not rebuild it.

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
| Description | The customer submits one CPU, one motherboard, one GPU, and one PSU from the existing catalogue. The storefront checks the sockets and the power, then shows a pass or a conflict. |
| Data | The selected CPU, motherboard, GPU, and PSU, including socket and wattage already stored with those parts. |
| Stimulus | The customer submits the four parts. |
| Response | A pass when the sockets match and the PSU covers CPU plus GPU plus 400 W. Otherwise a conflict that states the socket warning, the power warning, or both. |
| Comments | The customer must choose parts that are already in the catalogue. Case size, memory generation, and cooler fit are outside this use case. |

## Short description

Check build is the task a customer performs after choosing a processor, a motherboard, a graphics card, and a power supply. The customer wants to know whether that set can be used together. The storefront answers with a pass or a conflict. A socket conflict means the CPU and the motherboard do not use the same socket. A power conflict means the PSU rated wattage is below the CPU wattage, the GPU wattage, and the 400 W headroom. The customer can receive either warning, or both. The catalogue is only the source of the part facts. This use case adds no new part and changes no existing part.
