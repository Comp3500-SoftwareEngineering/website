# Sequence diagram: Check build

This diagram is the Check build use case, from the moment the customer submits the four parts to the moment the page shows a pass or a conflict. The customer talks only to the Check build page. The page calls the check function. The check function reads part data and applies the rules. The page does not apply the rules itself.

```mermaid
sequenceDiagram
  actor Customer
  participant Page as Check build page
  participant Check as Check function
  participant Parts as Part data
  participant Rules as Compatibility rules

  Customer->>Page: Submit CPU, motherboard, GPU, and PSU
  Page->>Check: Check these four parts
  Check->>Parts: Read socket and wattage
  Parts-->>Check: Socket and wattage for each part
  Check->>Rules: Apply socket rule and power rule
  alt Sockets match and PSU covers CPU plus GPU plus 400 W
    Rules-->>Check: Pass
    Check-->>Page: Pass
    Page-->>Customer: Show pass
  else Socket differs, PSU is short, or both
    Rules-->>Check: Conflict and the failed warnings
    Check-->>Page: Conflict
    Page-->>Customer: Show conflict
  end
```

## Description

The customer submits one CPU, one motherboard, one GPU, and one PSU. The Check build page sends those four choices to the check function and waits for a result. The check function reads the socket and the wattage from the existing part data. It then asks the compatibility rules to judge that data. The socket rule compares the CPU socket with the motherboard socket. The power rule compares the PSU rated wattage with the CPU wattage plus the GPU wattage plus 400 W.

There are two endings. If the sockets match and the PSU covers the required power, the rules return a pass, the check function returns a pass, and the page shows a pass. If the sockets differ, the PSU is short, or both are true, the rules return a conflict that names each failed warning. The check function returns that conflict, and the page shows it. The part data is only read. The sequence does not write a new catalogue.
