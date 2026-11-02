# Software specification: Check build

## 1. Introduction

The storefront already lists PC parts for a customer to compare. This increment adds one service: Check build. A customer submits a CPU, a motherboard, a GPU, and a PSU from that catalogue. The system warns when the CPU and motherboard sockets differ, and when the PSU cannot cover the CPU plus the GPU with headroom. The catalogue itself is left unchanged.

## 2. Scope

This increment includes the Check build task only.

In this increment the customer can submit one CPU, one motherboard, one GPU, and one PSU, and can read a pass or a conflict. A conflict can carry a socket warning, a power warning, or both.

Case clearance, cooler clearance, memory generation, BIOS versions, prices, and stock stay outside this increment. No catalogue page is replaced.

## 3. Users

The customer is the only actor. The customer selects parts that are already on sale and reads the check result before deciding whether the combination is acceptable.

## 4. Glossary

Socket: the physical CPU interface stored with a processor or a motherboard. In the current catalogue the sockets are AM5 and LGA1700.

CPU wattage: the processor power in watts stored with that part. Example: Ryzen 7 7800X3D is 120 W.

GPU wattage: the graphics-card power in watts stored with that part. Example: Radeon RX 7800 XT is 263 W.

PSU rated wattage: the power-supply capacity in watts stored with that part. Example: MAG A750GL PCIE5 is 750 W.

Headroom: 400 W reserved above the CPU wattage and the GPU wattage. Motherboard, memory, storage, and cooling are not separate loads in this increment, so this fixed reserve stands in for them.

Required power: CPU wattage + GPU wattage + 400 W.

Pass: both rules hold.

Conflict: at least one rule fails. The result names each failed rule.

## 5. User requirements

5.1 A customer shall be able to submit one CPU, one motherboard, one GPU, and one PSU from the existing catalogue.

5.2 A customer shall be warned when the CPU socket and the motherboard socket differ.

5.3 A customer shall be warned when the PSU cannot cover the CPU plus the GPU with headroom.

5.4 A customer shall see a pass when both checks hold, and a conflict when either check fails.

## 6. Functional requirements

6.1 The system shall accept the four parts only when each one is a catalogue part of the matching kind: CPU, motherboard, GPU, and PSU.

6.2 The system shall read the socket from the selected CPU and the selected motherboard. (The catalogue already stores these sockets. This increment does not invent a second parts list.)

6.3 The system shall warn, "處理器與主機板的插槽不相同。", when the two sockets differ.

6.4 The system shall show no socket warning when the two sockets are the same.

6.5 The system shall read the CPU wattage, the GPU wattage, and the PSU rated wattage from the selected parts.

6.6 The system shall treat the required power as CPU wattage + GPU wattage + 400 W.

6.7 The system shall warn, "電源供應器未能覆蓋處理器與顯示卡功耗，並預留 400 W 餘量。", when the PSU rated wattage is below the required power.

6.8 The system shall show no power warning when the PSU rated wattage is greater than or equal to the required power.

6.9 The system shall return a pass, "這組零件通過相容性檢查。", when 6.4 and 6.8 both hold.

6.10 The system shall return a conflict when 6.3 or 6.7 holds. If both hold, the conflict shall contain both warnings.

6.11 The system shall leave every catalogue record unchanged after a check.

## 7. Non-functional requirements

7.1 The system shall show the pass or the conflict on the Check build page after the customer submits the parts.

7.2 The system shall be able to show the socket warning and the power warning at the same time.

7.3 The system shall keep the part catalogue, the compatibility rules, and the Check build page as separate parts. The page shall call the check. It shall not contain the socket rule or the power rule.

7.4 The headroom shall be the single value 400 W, kept with the rules, so a later change of that value has one place to edit.

## 8. Structured specification: Check build

Function: check build.

Description: compare the submitted CPU, motherboard, GPU, and PSU, then return a pass or a conflict.

Inputs: one catalogue CPU, one catalogue motherboard, one catalogue GPU, and one catalogue PSU, submitted by the customer.

Outputs: a pass message, or a conflict with the socket warning, the power warning, or both.

Action: read the socket and the wattage from the existing part data. Apply the socket rule and the power rule. Do not write to the catalogue.

Pre-condition: each submitted part belongs to the existing catalogue and has the required kind. The CPU and the motherboard each have a socket. The CPU, the GPU, and the PSU each have a wattage.

Post-condition: the customer can read a pass or a conflict. The catalogue records are the same as before the check.

Side effects: none. The check does not place an order and does not change a price or a stock count.

## 9. Requirements validation

These cases use parts already in the catalogue. Required power is CPU watts + GPU watts + 400 W.

| Case | Parts | Expected result |
| --- | --- | --- |
| Pass | Ryzen 7 7800X3D (AM5, 120 W), B650 Steel WiFi (AM5), GeForce RTX 4070 SUPER (220 W), RM850e (850 W) | Sockets match. Required power is 740 W, and 850 W covers it. Pass. |
| Socket conflict | Ryzen 7 7800X3D (AM5, 120 W), Z790 AORUS ELITE AX (LGA1700), GeForce RTX 4060 Ti (160 W), RM850e (850 W) | Sockets differ. Required power is 680 W, and 850 W covers it. Conflict with the socket warning only. |
| Power conflict | Core i7-14700K (LGA1700, 125 W), MAG B760 TOMAHAWK WIFI (LGA1700), Radeon RX 7800 XT (263 W), MAG A750GL PCIE5 (750 W) | Sockets match. Required power is 788 W, and 750 W is short. Conflict with the power warning only. |
| Both | Ryzen 7 7800X3D (AM5, 120 W), MAG B760 TOMAHAWK WIFI (LGA1700), Radeon RX 7800 XT (263 W), MAG A750GL PCIE5 (750 W) | Sockets differ. Required power is 783 W, and 750 W is short. Conflict with both warnings. |

The headroom is 400 W because that figure makes the power rule observable on this catalogue. The smallest PSU is 750 W, and the largest CPU-plus-GPU load is 388 W, so a small percentage margin would never warn. The 400 W reserve is therefore the specified headroom for this increment.
