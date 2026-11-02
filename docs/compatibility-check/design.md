# Design: Check build

The specification says what Check build must do. This design says how that behaviour is divided. The catalogue remains the source of part facts. The new work is a check in front of that catalogue.

## 1. System context

The customer is outside the system. The customer submits the parts and reads a pass or a conflict. The existing catalogue is inside the system and already holds every fact the rules compare, so this increment does not add a second list of parts.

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
| Part data | Store the catalogue the site already sells, including kind, socket, wattage, memory generation, drive interface, form factor, and cooler class. |
| Compatibility rules | Decide each warning. Hold the 400 W headroom and every warning string. |
| Check function | Take the selected parts, read their facts, apply each applicable rule, and return a pass or a conflict. |
| Check build page | Let the customer submit the parts, call the check function, and show the result. |

The page depends on the check function. The check function depends on the part data and the rules. The rules do not depend on the page. The part data does not depend on the rules. A change to the warning text or the 400 W headroom stays in the rules. A change to a product price or a product name stays in the part data. A change to the layout stays on the page.

## 3. Principal objects

| Object | Responsibility |
| --- | --- |
| Customer | Choose the four required parts and any of the four optional parts, then read the result. |
| Part | One catalogue item. A CPU or a motherboard carries a socket. A CPU, a GPU, or a PSU carries a wattage. A memory kit and a motherboard carry a memory generation. A drive carries an interface. A motherboard and a case carry a size. A cooler carries its class. |
| Socket rule | Compare two sockets. Fail when they differ. |
| Power rule | Fail when PSU wattage is below CPU wattage + GPU wattage + 400 W. |
| Memory rule | Compare the memory generation with the motherboard generation. Fail when they differ. |
| Storage rule | Fail when the drive interface is not M.2. |
| Case rule | Compare the case size with the motherboard size. Fail when they differ. |
| Check result | A pass, or a conflict that lists every failed warning, plus a note about the cooler when one is submitted. |

A rule is applicable only when the parts it needs were submitted. The four required parts always make the socket rule and the power rule applicable. The memory, storage, and case rules apply only when their optional part is present.

## 4. Object interfaces

These interfaces are the contracts between the parts. They are not program code.

**Part data**

- In: a request for one catalogue part by its identity.
- Out: the part kind, and the facts that part carries: socket, wattage, memory generation, drive interface, form factor, or cooler class.

**Compatibility rules**

- In: the facts each rule compares.
- Out: a warning or no warning, per rule.
- The 400 W headroom and every warning string are read from here.

**Check function**

- In: one CPU, one motherboard, one GPU, and one PSU; optionally one memory kit, one drive, one case, and one cooler.
- Out: a pass, or a conflict with every failed warning. The result also carries the values it compared, for display.
- The function reads part data and calls the rules. It does not format the page.

**Check build page**

- In: the customer's choices for the eight groups.
- Out: the pass message, or the conflict messages, shown to the customer.
- The page calls the check function once per submission.

## 5. Rule design

Socket rule: the warning is raised only when the two socket names differ. AM5 matches AM5. LGA1700 matches LGA1700.

Power rule: required power = CPU wattage + GPU wattage + 400 W. The warning is raised when the PSU rated wattage is lower than that sum. An equal wattage is a pass for this rule.

Memory rule: the warning is raised only when the memory generation differs from the motherboard generation. DDR5 matches DDR5.

Storage rule: the warning is raised only when the drive interface does not begin with M.2.

Case rule: the warning is raised only when the case size differs from the motherboard size. ATX matches ATX.

The rules are independent. Any subset may fail. The check result is a pass only when every applicable rule passes. Otherwise it is a conflict, and every failed warning is included.

The cooler has no rule. Its record holds a class, such as 240 mm or dual tower, but no figure for the space it needs, so the check reports that limit instead of inventing a clearance test.

## 6. What this design leaves alone

The product list, the category list, the home page, and the catalogue page stay in place. Check build is an added page and an added check. It reads the same part data the catalogue already shows.
