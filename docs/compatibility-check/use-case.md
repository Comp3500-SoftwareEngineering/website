# Use case: Check build

```mermaid
flowchart LR
  customer((Customer))
  subgraph storefront [PC storefront]
    checkBuild([Check build])
  end
  customer --- checkBuild
```

| Item | Description |
| --- | --- |
| Actor | Customer |
| Goal | Check a combination before choosing a build. |
| Preconditions | Selected parts belong to the catalogue and match their groups. |
| Input | Required CPU, motherboard, GPU, and PSU, plus any optional parts. |
| Trigger | Customer submits the form. |
| Response | Show a pass or every failed compatibility warning. |
| Alternative flow | Customer applies a suggested build or changes parts, then checks again. |
| Postconditions | Display the result. Catalogue data remains unchanged. |

The catalogue is data inside the storefront boundary. The [specification](specification.md) defines the rules and limits.
