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

Rules for unset optional parts are skipped. The check function collects every failed warning and returns the result to the page. Part data is only read.

See the [functional requirements](specification.md#6-functional-requirements) for each rule's conditions.
