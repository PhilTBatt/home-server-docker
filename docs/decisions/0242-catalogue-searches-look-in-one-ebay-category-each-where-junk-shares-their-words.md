# 0242. Catalogue searches look in one eBay category each where junk shares their words

- Date: 2026-12-03
- Status: proposed

## Context
Most catalogue searches had no `categoryId`, so "650w gold" and "750w gold" found a hair styler, motorbike parts and a heater, workstation searches found their own spare parts, SSD searches found hard disks and Apple blades, and the UPS, cooler, case, card and adapter searches found accessories. On 3 Dec eBay's category suggestions for those words (from `/deals/categories`, one call each) named PC Desktops & All-in-Ones (179), Power Supplies (42017), Solid State Drives (175669), Internal Hard Disk Drives (56083), Uninterruptible Power Supplies (99265), Motherboards (1244) and CPU Fans & Heatsinks (131486).

## Options considered
- Exclude words only: kept for what's left, but a list can't name every hair styler.
- A category on every search: not done where eBay's suggestions weren't checked (CPUs, cases, fans, network and expansion cards) or where real items sit in more than one category (the three servers, which are also listed as servers, and the CPU and board bundles).
- A category where eBay's suggestion was checked and the junk sits elsewhere: chosen.

## Decision
Whole-PC and workstation searches look in 179 (not the MicroServer Gen8, Gen10 Plus or PowerEdge T140), ATX and SFX power supplies in 42017, SSD and NVMe searches in 175669, hard drives in 56083, the UPS search in 99265, single-board searches in 1244 and the three CPU coolers in 131486. Exclude words are added for what a category can't keep out: DDR3 and DDR2 written other ways in the server RAM search, fake and multi-size SSD listings, hard-drive lots and failing drives, power supplies named for OEM machines (OptiPlex, ProDesk, EliteDesk, ThinkCentre, ThinkStation, Precision), UPS accessories and listings without batteries, and accessories in the cooler, case, HBA, network card and adapter searches.

## Confidence and the case against
Fairly confident for the categories, which came from eBay's own suggestions for these words. The case against: a seller who lists a real item in another category is now missed, and the changed searches all start fresh with one "now watching" message. "What each filter cuts" shows how many a category leaves out, so a search that loses real items can drop it. Less confident for the words: a fresh review found four that hid real items ("lot" in "lot number on label", "bracket for" and "pci bracket" in network cards sold with a bracket, "sata caddy" in an SSD sold with one). They were narrowed ("job lot", "lot of", "bracket for intel", "bracket for lsi") or dropped where a title check now does the job, and each has a test title it must keep.

## Consequences
Fewer calls are spent on junk and fewer listings are hidden afterwards. Phil's own searches in `deals/searches.json` aren't changed here.
