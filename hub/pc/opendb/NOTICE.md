# Parts data: BuildCores OpenDB, slimmed

Data from BuildCores OpenDB (https://github.com/buildcores/buildcores-open-db), by BuildCores and its contributors, licensed under CC BY-NC-SA 4.0 (https://creativecommons.org/licenses/by-nc-sa/4.0/, full text in LICENCE.txt beside this file).

Source release: commit c87110ede7297dba8e0a394caf4fcc8f94001eda of https://github.com/buildcores/buildcores-open-db, taken on 2026-12-19.

This slimmed copy is an adaptation of that data and is shared under the same licence, CC BY-NC-SA 4.0, for non-commercial use. It carries no warranty: specifications can be wrong or missing.

## Files

| File | Parts | From OpenDB folder |
|---|---|---|
| cpu.json | 416 | CPU |
| cooler.json | 2228 | CPUCooler |
| board.json | 2820 | Motherboard |
| memory.json | 3403 | RAM |
| gpu.json | 3816 | GPU |
| storage.json | 3329 | Storage |
| psu.json | 3268 | PSU |
| case.json | 3462 | PCCase |
| fan.json | 3153 | CaseFan |

## What changed

Made by `slim.mjs` in this folder: `node hub/pc/opendb/slim.mjs <path to open-db folder> hub/pc/opendb`. The same source gives the same bytes.

- Each file is `{ v: 1, kind, fields, parts }`: `fields` names the columns and each part is one row in that order. The columns are `id` (the record's `opendb_id`), `name` (`metadata.name`), `year` (`metadata.releaseYear`), `checked` (1 when `metadata.last_manually_spec_verified_at` is set), then the facts. True and false are written 1 and 0. A GPU's `power` is three columns, `power.six`, `power.eight` and `power.hpwr`, all null when it's null. A board's `m2` is a list of `[sizes, pcie, sata]`, one per slot, with a fourth item only when `turnsOff` is known. Every other OpenDB field, including identifiers, retailer listings, prices, colours, lighting and URLs, is left out.
- `null` means OpenDB doesn't give the fact, or gives one this copy can't trust. Every number has to sit inside the range the studio's build format takes for that fact (for example a fan of 20 to 250 mm, a GPU of 1 to 6 slots, at most 4 of each GPU plug); a number outside it, or a fraction where a whole number is needed, is null.
- Names: trademark signs removed, accents taken off letters, dashes and quotes made plain, an inch mark after a number written `in`, square brackets made round, any other character outside letters, digits, spaces and `. , : + & ( ) ' / _ × -` removed, runs of spaces made one, then cut at a word break to at most 60 characters with dangling punctuation or an unclosed bracket removed. That is what the build format takes as a part's name.
- Sockets written without spaces (`LGA 1700` is `LGA1700`; `LGA 1151v2` is `LGA1151`). Board sizes: `EATX` is `E-ATX`, `Thin Mini-ITX` is `Mini-ITX`; other sizes (SSI, XL ATX, DTX) are left out of a case's list and are null on a board. Memory types DDR4 and DDR5 only. Drive forms `m2`, `2.5`, `3.5`; `SSHD` counts as `hdd`. PSU forms `ATX` (`ATX/EPS` too), `SFX`, `SFX-L`, `TFX`, `Flex ATX`; others null.
- cpu: `socket`; `family` from the name's model number, in the studio's family names (`Ryzen 5000`, `Ryzen 3000 with Radeon` for a G, `Core 12th gen`, `Core Ultra 200S`, `Core Ultra 200S Plus` for a Plus or Arrow Lake Refresh, `Coffee Lake Pentium or Celeron` from `microarchitecture`, `A-series AM4`, `Athlon with Radeon`, `EPYC 4004`, `Xeon`), null when the name doesn't match one or its generation belongs to another socket (so the Athlon X4 900s are null), and `Ryzen 2000` for a Ryzen 5 1600 AF or Ryzen 3 1200 AF, which ASRock's CPU list files under Pinnacle Ridge (https://www.asrock.com/support/cpu.asp?s=AM4); `cores` `cores.total`; `threads` `cores.threads`; `watts` `specifications.ppt`, the CPU's most power (PPT on AMD, Maximum Turbo Power on Intel), which Seasonic says to count rather than the TDP (https://seasonic.com/insights/psu-wattage-for-gaming-pc-2026/), null when it's 0 (not recorded); `graphics` false when `specifications.integratedGraphics.model` is `None`, true for a named model, null when missing; `memory` the DDR4/DDR5 entries of `specifications.memory.types`; `maxMemoryGb` `specifications.memory.maxSupport`; `cooler` `specifications.includesCooler`.
- cooler: `sockets` `cpu_sockets`, keeping only the six sockets above; `heightMm` `height` (for a liquid cooler, the pump block); `liquid` `water_cooled`; `radiatorMm` `radiator_size` (liquid only); `fans` `fan_quantity`, but 0 on a cooler not marked fanless is null.
- board: `chipset` without `Intel `/`AMD ` (null unless it reads like `B550`); `size` `form_factor`; `memory` `memory.ram_type`; `memorySlots` `memory.slots` when it's 2 or 4, and null for 4 on a Mini-ITX board, which has 2 (https://www.msi.com/blog/atx-vs-micro-atx-vs-mini-itx-which-motherboard-size-should-you-choose); `maxMemoryGb` `memory.max`.
- board `m2`: one entry per `m2_slots` item, Wi-Fi sockets left out: key E, a Wi-Fi/CNVi/BT interface, or a slot sized only `2230` whose interface names no PCIe generation, lane count or SATA (ASRock's key E socket is recorded like that, as `2230` `PCIe` with key M: https://www.asrock.com/mb/Intel/B760M%20Pro%20RSD4/index.asp#Specification), ids `m2-1`, `m2-2`... in OpenDB's order. The whole list is null when more than 8 remain; when any slot is sized exactly `2242-2260` (a stock pair, `2242-2260` then `2280`, both PCIe 4.0 x4, filled into 1,161 boards of every age, never one checked by hand); or when 3 or more slots in a row have the same interface and one length each, getting longer (one slot listed once per length it takes). `sizes` the 22 mm wide lengths listed, a range like `2242-2260` meaning every standard length from one to the other, 25 mm wide lengths left out, null when the text isn't lengths. `pcie` true when the interface names PCIe, NVMe or a generation, false when it names only SATA; `sata` true when it names SATA, otherwise null. `turnsOff` is null (not known): this release records no M.2 or SATA ports in `ports.items`, only memory slots, none with `disablesPortIds`.
- board `sata`: `storage_devices.sata_6_gb_s` plus `sata_3_gb_s`, and null when that's 0: OpenDB fills both with 0 when it didn't record them.
- board `pcieX16`: the slots `pcie_slots` lists with 16 lanes. Null when the list is empty, when it has more slots than the size has places for (Micro ATX 4, Mini-ITX 1, ATX 7, from the MSI page above), or when it gives every slot alike as x16 and there are 3 or more (the lanes were never worked out, as on a Micro ATX board listed with four PCIe 4.0 x16 slots). Many records give a slot's length, not its wiring, so read it as slots shaped for a graphics card.
- board `cpuPower`: `power_connectors.cpu_power` as `8-pin`/`4-pin`, one per socket; null when the list is empty, has anything else (a 6-pin is a PCIe plug, not CPU power) or has more than 3.
- board `video`: true when `display_outputs` or `back_panel_ports` name a monitor output, otherwise null (never false: the back panel lists are often just the network port). `cpuFan` and `caseFans` from `fan_headers`; both null when both are 0 (headers not recorded), and a `cpu_fan` of 0 is null. `biosForCpu` always null.
- memory: `type` `ram_type`; `sticks` `modules.quantity`; `gbEach` `modules.capacity_gb`; `mhz` `speed`; `laptop` false for DIMMs (SO-DIMM is dropped), null when no form is given.
- gpu: `lengthMm` `length`; `slots` `total_slot_width` (else `case_expansion_slot_width`); `watts` `tdp`; `power` from `power_connectors` (`hpwr` is 12VHPWR plus 12V-2x6), null when it lists no plug at all for a card rated over 75 W, which is more than the slot gives (https://www.gigabyte.com/Support/FAQ/2773), so the plugs were never filled in; `outputs` the sum of `video_outputs`, null when that's 0.
- storage: `type` `storage_type`; `form` and `m2Size` from `form_factor`; `nvme`; `gb` `capacity`.
- psu: `watts` `wattage`; `form` `form_factor`; `lengthMm` `length`; `eps` `connectors.eps_8_pin`; `pcie` `pcie_6_plus_2_pin`; `hpwr` `pcie_12vhpwr`; `sata` `sata`; `modular` full/semi/no. When EPS, PCIe and Molex are all 0 the connector list was never filled in, and all four counts are null. A board won't start without its CPU power plug, so an EPS count of 0 is null; so is a SATA count of 0.
- case: `boards` `supported_motherboard_form_factors`; `gpuMm` `max_video_card_length`; `coolerMm` `max_cpu_cooler_height`; `psuMm` `max_psu_length`; `psuForms` `supported_power_supply_form_factors`; `bays35` `internal_3_5_bays` and `bays25` `internal_2_5_bays`, both null when both are 0 (not recorded); `slots` `expansion_slots`, null when 0; `fans` null (OpenDB has no count of fitted fans).
- fan: `mm` `size` (a kit's total, like 360, is null); `pwm`; `count` `quantity`.
- Corrected by hand, against the maker's page: the AMD Ryzen 5 7600's box has a cooler, the AMD Wraith Stealth (https://www.amd.com/en/products/processors/desktops/ryzen/7000-series/amd-ryzen-5-7600.html).
- Corrected by hand, against the maker's page: whether the Intel Core Ultra 5 250KF Plus's box has a cooler is null, as Intel's page doesn't say (https://www.intel.com/content/www/us/en/products/sku/245689/intel-core-ultra-5-processor-250kf-plus-30m-cache-up-to-5-30-ghz/specifications.html).
- Corrected by hand, against the maker's page: the MSI B450 GAMING PLUS MAX takes at most 64 GB, and its one M.2 slot takes 2242 to 22110 drives, PCIe or SATA, and turns off SATA ports 5 and 6 when used (https://download-2.msi.com/archive/mnu_exe/mb/B450GAMINGPLUSMAX.pdf).
- Corrected by hand, against the maker's page: the Fractal Design Define 7 (not the Compact, Mini, Nano or XL) takes E-ATX, ATX, Micro ATX and Mini-ITX boards, a graphics card up to 470 mm, a cooler up to 185 mm and an ATX power supply up to 250 mm (https://www.fractal-design.com/products/cases/tower/define-7).
- Each file is sorted by name, then id.

## What was dropped

Kept: parts for a desktop tower from new or second-hand parts, back to the DDR4 era (LGA1151 6th gen and AM4).

- socket: a CPU or board socket other than AM4, AM5, LGA1151, LGA1200, LGA1700 or LGA1851 (older desktop sockets, HEDT, workstation and server sockets, CPUs soldered to the board), or a cooler that lists sockets but none of those six.
- old-memory: DDR3 or older (a CPU that takes only DDR3, a board or kit with DDR3 or DDR2), or a board or kit with no memory type.
- laptop: SO-DIMM memory, mSATA drives.
- server: registered memory, SAS and U.2 drives.
- old-interface: PATA drives.
- no-bay: drives that are neither M.2, 2.5in nor 3.5in (PCIe add-in cards, or no form given).
- variant: a repeat of a kept part, such as the same model in another colour. Two records are repeats when their names match once each record's own colour words (from its `color` and `metadata.manufacturer_color`, but never RGB or ARGB) are taken out, and every fact is exactly the same. The one kept is the hand-checked one, else the one with a year, else the first by name then id.

| File | Read | Kept | Dropped |
|---|---|---|---|
| cpu.json | 791 | 416 | socket 350, variant 25 |
| cooler.json | 2455 | 2228 | socket 35, variant 192 |
| board.json | 3705 | 2820 | old-memory 16, socket 864, variant 5 |
| memory.json | 4893 | 3403 | laptop 143, old-memory 340, server 3, variant 1004 |
| gpu.json | 3907 | 3816 | variant 91 |
| storage.json | 3507 | 3329 | laptop 10, no-bay 47, old-interface 5, server 61, variant 55 |
| psu.json | 3326 | 3268 | variant 58 |
| case.json | 3858 | 3462 | variant 396 |
| fan.json | 3553 | 3153 | variant 400 |

Sockets dropped from cpu.json: AM3+ 21, FM2 18, FM2+ 39, G34 8, LGA 1150 46, LGA 1155 6, LGA 1356 5, LGA 2011 47, LGA 2011-3 75, LGA 2066 50, TR4 1, sTR4 12, sTR5 19, sTRX4 3.
Sockets dropped from board.json: 2 x G34 2, 2 x LGA 1366 1, 2 x LGA 2011 8, 2 x LGA 2011-3 5, 2 x LGA 2011-3 Narrow 4, AM1 8, AM2 1, AM2+ 1, AM3 18, AM3+ 66, FM1 1, FM2 7, FM2+ 32, Integrated AMD 1, Integrated Atom 6, Integrated Pentium 2, Integrated Xeon D 4, LGA 1150 221, LGA 1155 152, LGA 1156 21, LGA 1366 17, LGA 2011 33, LGA 2011-3 73, LGA 2011-3 Narrow 7, LGA 2066 59, LGA 3647 1, LGA 775 63, TR4 23, none given 4, sTR5 3, sTRX4 20.
