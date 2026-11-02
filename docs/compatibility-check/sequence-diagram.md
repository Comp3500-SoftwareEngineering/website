# Sequence diagram: Check build

This diagram is the Check build use case, from the moment the customer submits the parts to the moment the page shows a pass or a conflict. The customer talks only to the Check build page. The page calls the check function. The check function reads part data and applies the rules. The page does not apply the rules itself.

```mermaid
sequenceDiagram
  actor Customer
  participant Page as Check build page
  participant Check as Check function
  participant Parts as Part data
  participant Rules as Compatibility rules

  Customer->>Page: Submit CPU, motherboard, GPU, PSU and any optional parts
  Page->>Check: Check these parts
  Check->>Parts: Read socket, wattage, generation, interface, and size
  Parts-->>Check: The facts each submitted part carries
  Check->>Rules: Apply socket and power rules
  Check->>Rules: Apply memory, storage, and case rules where a part is present
  alt Every applicable rule holds
    Rules-->>Check: Pass
    Check-->>Page: Pass, plus a cooler note when a cooler is submitted
    Page-->>Customer: Show pass
  else Any applicable rule fails
    Rules-->>Check: Conflict and the failed warnings
    Check-->>Page: Conflict
    Page-->>Customer: Show conflict
  end
```

## Description

The customer submits one CPU, one motherboard, one GPU, and one PSU, and may also submit a memory kit, a drive, a case, and a cooler. The Check build page sends those choices to the check function and waits for a result. The check function reads the socket, the wattage, the memory generation, the drive interface, and the size from the existing part data. It then asks the compatibility rules to judge those facts.

The socket rule compares the CPU socket with the motherboard socket. The power rule compares the PSU rated wattage with the CPU wattage plus the GPU wattage plus 400 W. The memory rule compares the kit's generation with the board's. The storage rule checks that the drive is M.2. The case rule compares the case size with the board size.

A rule whose optional part was not submitted is skipped, so leaving the last four groups unset still gives a complete answer.

There are two endings. If every applicable rule holds, the rules return a pass, the check function returns a pass with a note when a cooler was submitted, and the page shows a pass. If any rule fails, the rules return a conflict that names each failed warning. The check function returns that conflict, and the page shows it. The part data is only read. The sequence does not write a new catalogue.
