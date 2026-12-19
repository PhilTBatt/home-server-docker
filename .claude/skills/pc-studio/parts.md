# The PC studio's parts, places, plugs and edits

Copied from `hub/src/pc/model.ts` and `hub/src/pc/check.ts`. They change together: when the model or the checker changes, change this file, `mcp/src/pc-tools.ts` and `jarvis/src/pc-tools.ts` with it (`api/src/modules/pc/talk.test.ts` and `jarvis/src/pc-tools.test.ts` check the tools' lists).

## Kinds and ids
| Kind | Id | At most |
|---|---|---|
| `cpu` | `cpu1` | 1 |
| `cooler` | `cool1` | 1 |
| `board` | `board1` | 1 |
| `memory` (a kit of sticks) | `mem1`, `mem2`... | |
| `gpu` | `gpu1`... | |
| `storage` | `disk1`... | |
| `psu` | `psu1` | 1 |
| `case` | `case1` | 1 |
| `fan` (a fan or a pack) | `fan1`... | |

A new part's id is its prefix plus the lowest number not in use, so a later edit in the same call can name it (`made` in the answer lists them too). Plugs are `c1` to `c99`. At most 24 parts and 40 plugs.

## Facts
Every fact is there for every part; `null` means not known, and a check that needs it answers `unknown`. Numbers are checked against wide ranges, never against what's likely.

| Kind | Fact: shape |
|---|---|
| cpu | `socket` like `AM4`, `AM5`, `LGA1700`; `family`: one of the 31 below; `cores`, `threads` (whole); `watts` (1 to 1000): its most power, PPT on AMD or Maximum Turbo Power on Intel, never its TDP; `graphics` (true/false); `memory`: a list of `DDR4`, `DDR5`; `maxMemoryGb` (whole); `cooler`: a cooler in the box (true/false) |
| cooler | `sockets`: a list of sockets; `heightMm` (1 to 300); `liquid` (true/false); `radiatorMm` (40 to 560); `fans` (0 to 12) |
| board | `socket`; `chipset` like `B450` (no maker word); `size`: `E-ATX`, `ATX`, `Micro ATX`, `Mini-ITX`; `memory`: `DDR4` or `DDR5`; `memorySlots`: 2 or 4; `maxMemoryGb`; `m2`: a list of slots `{ id: "m2-1", sizes: "2242/2260/2280" or null, pcie, sata, turnsOff: ["sata-5"] or null }`, ids in order; `sata` (0 to 16 ports); `pcieX16` (0 to 8); `cpuPower`: a list of 1 to 3 of `8-pin`, `4-pin`; `video`: has outputs (true/false); `cpuFan` (0 to 4); `caseFans` (0 to 12); `biosForCpu`: its BIOS is new enough for the CPU (true/false) |
| memory | `type`: `DDR4` or `DDR5`; `sticks` (1 to 16; the studio fits kits of 1, 2 or 4); `gbEach` (1 to 512); `mhz` (100 to 20000); `laptop`: SO-DIMM (true/false) |
| gpu | `lengthMm` (30 to 700); `slots` (1 to 6, thickness); `watts` (1 to 2000); `power`: `{ six, eight, hpwr }`, each 0 to 4 (6-pin, 8-pin, 16-pin sockets); `outputs` (0 to 12) |
| storage | `type`: `ssd` or `hdd`; `form`: `m2`, `2.5` or `3.5`; `m2Size` like `2280`; `nvme` (true/false); `gb` (whole) |
| psu | `watts` (100 to 3000); `form`: `ATX`, `SFX`, `SFX-L`, `TFX`, `Flex ATX`; `lengthMm` (50 to 400); `eps`, `pcie`, `hpwr`, `sata`: how many of each cable; `modular`: `full`, `semi` or `no` |
| case | `boards`: a list of board sizes; `gpuMm`, `coolerMm`, `psuMm`: the longest card, tallest cooler, longest supply; `psuForms`: a list of forms; `bays35`, `bays25` (0 to 16); `slots` (expansion slots, 0 to 12); `fans` (0 to 12) |
| fan | `mm` (20 to 250); `pwm` (true/false); `count` (1 to 9, a pack) |

CPU families: A-series AM4, Athlon with Radeon, Ryzen 1000, Ryzen 2000 with Radeon, Ryzen 2000, Ryzen 3000 with Radeon, Ryzen 3000, Ryzen 4000, Ryzen 5000, Ryzen 7000, Ryzen 8000, Ryzen 9000, EPYC 4004, Core 6th gen to Core 14th gen, Core Ultra 200S, Core Ultra 200S Plus, Skylake, Kaby Lake, Coffee Lake, Comet Lake and Alder Lake Pentium or Celeron, Intel Processor 300, Xeon. An Intel Core's generation comes from its model number (i5-14400 is 14th gen); "Plus" in a Core Ultra 2xx name is Core Ultra 200S Plus.

## Places
Worked out from the facts; one from an unknown fact is the usual layout, shown as a guess (`guessedPlace`).

| From | Places |
|---|---|
| the case | `tray` (the board), `psu-bay`, `bay35-1..n`, `bay25-1..n` (2 and 2 when unknown), `fan-front-1..3`, `fan-rear-1`, `fan-top-1..2` |
| the board | `socket` (the CPU), `cooler` (on the CPU), `dimm-a1 dimm-a2 dimm-b1 dimm-b2` (4 slots) or `dimm-a1 dimm-b1` (2; when unknown, 2 on a Mini-ITX board and 4 on any other), `pcie-1..n` (x16 slots, 1 when unknown), `m2-*` (from `m2`, 2 when unknown) |

The case itself is the frame: its place is always null. A kit of 2 sticks is fitted at a DIMM A slot and takes the B slot with the same number; 4 sticks are fitted at `dimm-a1` and take all four. A pack of 3 fans at `fan-front-1` takes the three front mounts. A cooler can't go on before the CPU is in `socket`, and a CPU with its cooler on can't come out until the cooler does.

## Sockets and plugs
| Part | Sockets |
|---|---|
| board | `atx24`, `eps-1..` (one per `cpuPower`, one when unknown), `cpu-fan`, `sys-fan-1..` (`caseFans`, 2 when unknown), `front-panel`, `sata-1..` (`sata`, 4 when unknown), `video` (unless `video` is false) |
| gpu | `power-1..` (16-pin first, then 8-pin, then 6-pin; one when unknown), `video` |
| storage (2.5 or 3.5 inch) | `power`, `data` (an M.2 drive has none) |

| Plug kind | From | Into |
|---|---|---|
| `atx24` | the psu | `board1.atx24` |
| `eps` | the psu | `board1.eps-N` |
| `pcie` | the psu | `gpuN.power-N` |
| `sata-power` | the psu | `diskN.power` |
| `sata-data` | the drive | `board1.sata-N` (never into the drive's own `data`) |
| `cpu-fan` | a cooler or fan | `board1.cpu-fan` |
| `fan` | a fan or cooler | `board1.sys-fan-N` |
| `front-panel` | the case | `board1.front-panel` |
| `monitor` | `"monitor"` | `gpuN.video` or `board1.video` |

One plug per socket, and one data cable per drive.

## Edits (`change_pc_build`)
| Edit | Keys |
|---|---|
| `add` | `kind`, optional `facts` (only the ones known), optional `at`. No name, ref or guess: the hub names it from its facts |
| `remove` | `id`. Its plugs go with it; parts in places it gave come loose |
| `place` | `id`, `at`: a place id, or null to take it out |
| `set` | `id`, `fact`, `value` (one fact; null for not known) |
| `plug` | `kind`, `from`, `to` |
| `unplug` | `id` (a plug's) |
| `have` | `id`, `have`: `need`, `owned` or `bought`, optional `paid` in pence (only with owned or bought) |
| `budget` | `pence`, or null for none |
| `standoffs` | `fitted`: true or false |

1 to 8 a call, in order, all or none. The hub checks the whole build after each edit and gives the first problem as a sentence.

## The checks
Each is `fits`, `no` or `unknown` (a fact it needs is null, or the table has no answer). A rule that doesn't apply (no graphics card) gives no check.

| Rule | Why |
|---|---|
| `socket` | A CPU only goes in a board whose socket has the same name. |
| `chipset` | The same socket isn't enough: the board's chipset has to run the CPU's generation at all. |
| `bios` | A board may need a newer BIOS before a CPU will start, and only the board maker's CPU support list says which. It says fits only where every board on ASRock's list runs that CPU family with any BIOS, and can't tell everywhere else unless `biosForCpu` is set. |
| `memory-type` | DDR4 and DDR5 sticks are notched in different places, and laptop sticks are about half the width, so only the board's own kind fits. |
| `memory-size` | The board and the CPU each have a most memory they'll run, and the smaller one wins. |
| `memory-sticks` | There can't be more sticks than memory slots. |
| `memory-slots` | Memory runs in dual channel only in the slots the board's manual gives: A2 for one stick, A2 and B2 for two, all four for four. |
| `cooler-socket` | A cooler's mounting kit fits only the sockets its maker lists, and a CPU without a box cooler needs one. |
| `cooler-height` | A tower cooler taller than the case allows stops the side panel closing. |
| `gpu-length` | A graphics card longer than the case allows won't go in. |
| `gpu-thickness` | A graphics card covers as many expansion slots as it is thick, and the case needs that many. |
| `board-size` | The case has standoff holes for only the board sizes its maker lists. |
| `psu-size` | The power supply has to be a form the case takes and no longer than its space. |
| `power` | The power supply needs more watts than the parts draw, with some spare (20%). |
| `power-plugs` | The power supply needs a cable for every CPU power socket, graphics card power socket and SATA drive. |
| `m2-sata` | On some boards, using an M.2 slot turns off a SATA port or PCIe slot that shares its lanes. |
| `drive-fit` | An M.2 drive goes only in an M.2 slot that takes its length and its kind (NVMe or SATA), and a 2.5-inch or 3.5-inch drive only in a bay of its size. |
| `bays` | Every drive needs a slot or bay of its own size. |
| `display` | The monitor needs a video output that works: the graphics card's, or the board's when the CPU has graphics. |

Each rule's sources are `ruleSources` in `check.ts`; the chipset table's are on each row.
