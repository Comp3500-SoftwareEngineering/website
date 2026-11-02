# Sequence diagram: Check build

```mermaid
sequenceDiagram
  actor Customer
  participant Page as Check build page
  participant Check as Check function
  participant Rules as Compatibility rules

  Customer->>Page: Submit selected catalogue parts
  Page->>Check: Check selected parts and their facts
  Check->>Rules: Apply rules for the selected parts
  Rules-->>Check: Rule outcomes
  alt All applicable rules pass
    Check-->>Page: Pass and compared values
  else Any applicable rule fails
    Check-->>Page: Conflict, all warnings, and compared values
  end
  opt Cooler selected
    Check-->>Page: Include clearance-data note
  end
  Page-->>Customer: Show result
```

Unset optional parts skip their rules. Catalogue data is only read. See the [specification](specification.md) for the conditions.
