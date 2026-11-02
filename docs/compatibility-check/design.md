# Design: Check build

## Structure

```mermaid
flowchart LR
  customer((Customer)) --> page[Check build page]
  page --> check[Check function]
  check --> rules[Compatibility rules]
  check --> parts[Catalogue]
  page --> advice[Suggested builds]
  page --> suitable[Suitable-part marks]
  suitable --> rules
```

## Components and interfaces

| Component | Input | Output or responsibility |
| --- | --- | --- |
| Catalogue | Part identity | Product kind, specifications, and price |
| Compatibility rules | Facts needed by one rule | Pass or fail; shared warning text and headroom |
| Check function | Four required parts and optional parts | Pass or conflict, all warnings, compared values, and cooler note |
| Suggested builds | Preset and catalogue | Parts, selection reasons, and total price |
| Suitable-part marks | Candidate part and current selection | Whether the candidate can be marked suitable |
| Check build page | Customer selections | Form, presets, reasons, suitable marks, and result |

The check function and suitable-part marks use the same compatibility conditions and shared headroom value. The page handles form events and display. Catalogue reads do not change product data.

The [specification](specification.md#compatibility-rules) defines the comparisons. The [sequence diagram](sequence-diagram.md) shows a submission.
