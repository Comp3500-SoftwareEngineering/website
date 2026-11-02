# Design: Check build

The specification says what Check build must do. This design says how that behaviour is divided. The catalogue remains the source of part facts. The new work is a check in front of that catalogue.

## 1. System context

The customer is outside the system. The customer submits four parts and reads a pass or a conflict. The existing catalogue is inside the system and already holds the socket and the wattage. This increment does not add a second list of parts.

```mermaid
flowchart LR
  customer((Customer))
  subgraph storefront [PC storefront]
    page[Check build page]
    check[Check function]
    rules[Compatibility rules]
    parts[Part data]
  end
  customer --> page
  page --> check
  check --> rules
  check --> parts
```

## 2. Architecture

The increment has four parts. Each one has a single job.

| Part | Job |
| --- | --- |
| Part data | Store the catalogue the site already sells, including kind, socket, and wattage. |
| Compatibility rules | Decide the socket warning and the power warning. Hold the 400 W headroom. |
| Check function | Take four selected parts, read their facts, apply both rules, and return a pass or a conflict. |
| Check build page | Let the customer submit the four parts, call the check function, and show the result. |

The page depends on the check function. The check function depends on the part data and the rules. The rules do not depend on the page. The part data does not depend on the rules. A change to the warning text or the 400 W headroom stays in the rules. A change to a product price or a product name stays in the part data. A change to the layout stays on the page.

## 3. Principal objects

| Object | Responsibility |
| --- | --- |
| Customer | Choose one CPU, one motherboard, one GPU, and one PSU, then read the result. |
| Part | One catalogue item. A CPU or a motherboard carries a socket. A CPU, a GPU, or a PSU carries a wattage. |
| Socket rule | Compare two sockets. Fail when they differ. |
| Power rule | Fail when PSU wattage is below CPU wattage + GPU wattage + 400 W. |
| Check result | A pass, or a conflict that lists the socket warning, the power warning, or both. |

## 4. Object interfaces

These interfaces are the contracts between the parts. They are not program code.

**Part data**

- In: a request for one catalogue part by its identity.
- Out: the part kind, the socket when the part has one, and the wattage when the part has one.

**Compatibility rules**

- In: CPU socket, motherboard socket, CPU wattage, GPU wattage, and PSU wattage.
- Out: socket warning or no socket warning; power warning or no power warning.
- The 400 W headroom is read from here.

**Check function**

- In: the identity of one CPU, one motherboard, one GPU, and one PSU.
- Out: a pass, or a conflict with one or two warnings.
- The function reads part data and calls the rules. It does not format the page.

**Check build page**

- In: the customer's four choices.
- Out: the pass message, or the conflict messages, shown to the customer.
- The page calls the check function once per submission.

## 5. Rule design

Socket rule: the warning is raised only when the two socket names differ. AM5 matches AM5. LGA1700 matches LGA1700.

Power rule: required power = CPU wattage + GPU wattage + 400 W. The warning is raised when the PSU rated wattage is lower than that sum. An equal wattage is a pass for this rule.

The two rules are independent. One may fail while the other passes. The check result is a pass only when both pass. Otherwise it is a conflict, and every failed warning is included.

## 6. What this design leaves alone

The product list, the category list, the home page, and the catalogue page stay in place. Check build is an added page and an added check. It reads the same part data the catalogue already shows.
