import { bootRun, type BootRun, type StageId } from "./boot.js";
import { checkBuild, type Check, type RuleId } from "./check.js";
import type { Build, FactsOf, Have, Kind, Part, PartOf, Plug, PlugKind } from "./model.js";

export type Source = { title: string; url: string };
export type Seen = { build: Build; checks: readonly Check[]; run: BootRun };
export type LessonPoint = { part?: string; place?: string };
export type LessonStep = { id: string; say: string; hint?: string; points?: readonly LessonPoint[]; done: (seen: Seen) => boolean };
export type GuidePart = { what: string; why: string };
export type BuildGuide = { title: string; intro: string; parts: GuidePart[]; order: string[]; checks: string[]; nothing: string[]; notCovered: string[]; safety: string[]; unconfirmed: string[]; sources: Source[] };
export type Lesson = { id: string; number: number; title: string; about: string; start: Build; steps: LessonStep[]; after: string; sources: Source[]; guide?: BuildGuide };

const source = (title: string, url: string): Source => ({ title, url });

export const lessonSources = {
  anatomy: source("Corsair: the anatomy of a PC", "https://corsair.com/explorer/diy-builder/blogs/the-anatomy-of-a-pc"),
  asusCpu: source("ASUS: how to install a CPU", "https://www.asus.com/uk/support/faq/1047659/"),
  am5Pins: source("AMD: Computex 2022, the AM5 socket", "https://ir.amd.com/news-events/press-releases/detail/1069/amdshowcases-industry-leading-gaming-commercial-and-mainstream-pc-technologies-at-computex-2022"),
  amdHandling: source("AMD: processor handling", "https://www.amd.com/en/resources/support-articles/faqs/CPU-100.html"),
  amdBios: source("AMD: BIOS updates for Ryzen", "https://www.amd.com/en/resources/support-articles/faqs/CPU-99.html"),
  am4: source("AMD: Socket AM4 platform", "https://www.amd.com/en/products/processors/chipsets/am4.html"),
  asrock2600: source("ASRock: CPU support list, Ryzen 5 2600", "https://www.asrock.com/support/cpu.asp?s=AM4&u=572"),
  asrock5600: source("ASRock: CPU support list, Ryzen 5 5600", "https://www.asrock.com/support/cpu.asp?s=AM4&u=695"),
  asrockG: source("ASRock: BIOS updates for Ryzen 5000 G-Series", "https://pg.asrock.com/general/news.asp?id=4723"),
  asusFlashback: source("ASUS: USB BIOS FlashBack", "https://www.asus.com/uk/support/FAQ/1038568"),
  msiFlash: source("MSI: Flash BIOS Button", "https://www.msi.com/support/technical_details/MB_Flash_BIOS_Button"),
  intel1700: source("Intel: 12th, 13th and 14th gen compatibility", "https://www.intel.com/content/www/us/en/support/articles/000092149.html"),
  intel1700Bios: source("Intel: BIOS updates for 600 and 700 series boards", "https://www.intel.com/content/www/us/en/support/articles/000092294/processors.html"),
  amd5600g: source("AMD: Ryzen 5 5600G", "https://www.amd.com/en/support/downloads/drivers.html/processors/ryzen/ryzen-5000-series/amd-ryzen-5-5600g.html"),
  amd5600: source("AMD: Ryzen 5 5600", "https://www.amd.com/en/support/downloads/drivers.html/processors/ryzen/ryzen-5000-series/amd-ryzen-5-5600.html"),
  amd5600f: source("AMD: Ryzen 5 5600F", "https://www.amd.com/en/products/processors/desktops/ryzen/5000-series/amd-ryzen-5-5600f.html"),
  intel12400: source("Intel: Core i5-12400", "https://www.intel.com/content/www/us/en/products/sku/134586/specifications.html"),
  intel12400f: source("Intel: Core i5-12400F", "https://www.intel.com/content/www/us/en/products/sku/134587/specifications.html"),
  intelF: source("Intel: F processors need a graphics card", "https://www.intel.com/content/www/us/en/support/articles/000058487/processors.html"),
  asrockB760: source("ASRock B760M Pro RS/D4", "https://www.asrock.com/mb/Intel/B760M%20Pro%20RSD4/index.asp#Specification"),
  corsairDdr5: source("Corsair: is DDR5 backwards compatible?", "https://www.corsair.com/us/en/explorer/diy-builder/memory/is-ddr5-backwards-compatible/"),
  corsairSlots: source("Corsair: which RAM slots should I use?", "https://www.corsair.com/ca/en/explorer/diy-builder/memory/which-ram-slots-should-i-use/"),
  corsairSodimm: source("Corsair: DIMM, UDIMM, RDIMM, SODIMM", "https://www.corsair.com/us/en/explorer/diy-builder/memory/dimm-vs-udimm-vs-rdimm-vs-sodimm-vs-cudimm-whats-the-difference/"),
  asusMemory: source("ASUS: how to install memory", "https://www.asus.com/us/support/FAQ/1047257"),
  rogSlots: source("ASUS ROG: which memory slots", "https://rog.asus.com/us/support/faq/1049387/"),
  gigabyteB550m: source("Gigabyte B550M DS3H manual", "https://download.gigabyte.com/FileList/Manual/mb_manual_b550m-ds3h_e_1503.pdf"),
  asrockB550m: source("ASRock B550M Pro4 manual", "https://download.asrock.com/Manual/B550M%20Pro4.pdf"),
  kingstonFaq: source("Kingston: memory support FAQ", "https://www.kingston.com/en/support/technical/category/hyperxsupport"),
  kingstonRules: source("Kingston: memory population rules", "https://www.kingston.com/en/memory/memory-population-rules"),
  kingstonDdr5: source("Kingston: DDR5 overview", "https://www.kingston.com/unitedkingdom/en/blog/pc-performance/ddr5-overview"),
  kingstonEcc: source("Kingston: how ECC works", "https://kingston.com/en/blog/servers-and-data-centers/what-is-ecc-memory-ssd-enterprise"),
  corsairPick: source("Corsair: how to pick a power supply", "https://www.corsair.com/ca/en/explorer/diy-builder/power-supply-units/how-to-pick-a-power-supply/"),
  seasonicWatts: source("Seasonic: PSU wattage for a gaming PC", "https://seasonic.com/insights/psu-wattage-for-gaming-pc-2026/"),
  msiWatts: source("MSI: how many watts a PC power supply needs", "https://www.msi.com/blog/how-many-watts-does-a-pc-power-supply-need"),
  seasonicCables: source("Seasonic: which PSU cables go where", "https://seasonic.com/insights/seasonic-psu-cables/"),
  corsairPigtail: source("Corsair: 8-pin and pigtail cables for graphics cards", "https://www.corsair.com/explorer/diy-builder/power-supply-units/individual-8-pin-vs-pigtail-connectors-for-gpus/"),
  nvidiaPower: source("NVIDIA: power guidelines for workstation cards", "https://images.nvidia.com/aem-dam/en-zz/Solutions/design-visualization/quadro-product-literature/DA-07261-001_v15.pdf"),
  intelTdp: source("Intel: what TDP means", "https://www.intel.com/content/www/us/en/support/articles/000055611/processors.html"),
  intel14400f: source("Intel: Core i5-14400F", "https://www.intel.com/content/www/us/en/products/sku/236777/intel-core-i5-processor-14400f-20m-cache-up-to-4-70-ghz/specifications.html"),
  seasonicProtect: source("Seasonic: when a power supply's protection kicks in", "https://knowledge.seasonic.com/article/26-what-happens-when-the-power-supplys-protection-feature-kicks-in"),
  corsairPsu: source("Corsair power supply manual", "https://www.corsair.com/explorer/diy-builder/power-supply-units/power-supply-manual/"),
  seasonicPsu: source("Seasonic power supply quick guide", "https://seasonic.com/wp-content/uploads/2024/09/QIG-PSU.pdf"),
  fractalPsu: source("Fractal Ion 3 Gold manual", "https://www.fractal-design.com/app/uploads/2025/10/Ion-3-Gold-Manual-V1.1.pdf"),
  corsairCycle: source("Corsair: how to power cycle a PC", "https://www.corsair.com/explorer/diy-builder/power-supply-units/how-to-power-cycle-a-pc/"),
  kingstonSsd: source("Kingston: SATA and M.2 SSD FAQ", "https://kingston.com/en/ssd/ssd-faq"),
  dellM2: source("Dell: M.2 keys, sizes and types", "https://www.dell.com/support/kbdoc/000144170"),
  asusTuf: source("ASUS TUF GAMING B550-PLUS spec", "https://www.asus.com/motherboards-components/motherboards/tuf-gaming/tuf-gaming-b550-plus/techspec/"),
  msiB450: source("MSI B450 GAMING PLUS MAX manual", "https://download-2.msi.com/archive/mnu_exe/mb/B450GAMINGPLUSMAX.pdf"),
  ironWolf: source("Seagate IronWolf data sheet", "https://www.seagate.com/content/dam/seagate/en/content-fragments/products/datasheets/ironwolf-12tb/ironwolf-DS1904-22-2404US-en_US.pdf"),
  asusFan: source("ASUS: CPU Fan Error", "https://www.asus.com/us/support/FAQ/1006064/"),
  corsairFan: source("Corsair: how to fix a CPU_FAN error", "https://www.corsair.com/ww/bp/explorer/diy-builder/how-tos/how-to-fix-a-cpu_fan-error/"),
  noctuaClearance: source("Noctua: why cooler clearance figures differ", "https://www.noctua.at/en/expertise/blog/cpu-cooler-clearance-why-our-data-sometimes-deviates-from-the-case-manufacturers-specs"),
  node804: source("Fractal Design Node 804", "https://www.fractal-design.com/products/cases/node/node-804/black/"),
  nhd15: source("Noctua NH-D15 G2 specifications", "https://www.noctua.at/en/products/nh-d15-g2/specifications"),
  airflow1: source("Noctua: airflow guide, the fundamentals", "https://www.noctua.at/en/support/faqs/airflow-guide-fundamentals"),
  airflow2: source("Noctua: airflow guide, next steps", "https://www.noctua.at/en/support/faqs/airflow-guide-next-steps"),
  paste: source("Noctua: applying thermal paste", "https://www.noctua.at/en/support/faqs/how-should-i-apply-the-nt-h1-or-nt-h2-thermal-paste-on-the-cpu-and-how-can-i-remove-it"),
  intelBuild: source("Intel: how to build a gaming PC", "https://www.intel.co.uk/content/www/uk/en/gaming/resources/how-to-build-a-gaming-pc.html"),
  gigabyte: source("Gigabyte B850 AORUS STEALTH ICE manual", "https://download.gigabyte.com/FileList/Manual/mb_manual_b850-aorus-stealth-ice_1003_e.pdf"),
  gigabyteAm4: source("Gigabyte GA-AX370-Gaming 5 manual", "https://download.gigabyte.com/FileList/Manual/mb_manual_ga-ax370-gaming5_e.pdf"),
  asrockB550: source("ASRock B550 Pro4 manual", "https://download.asrock.com/Manual/B550%20Pro4.pdf"),
  standoffs: source("Notice on fitting a board's standoffs (ASRock's download server)", "https://download.asrock.com/Manual/InstallEATXMB/Install%20EATX%20Motherboard.pdf"),
  amdCooler: source("AMD: fitting an AM4 cooler", "https://www.amd.com/en/resources/support-articles/faqs/cpu-7.html"),
  intelLga1700: source("Intel: fitting an LGA1700 processor", "https://www.intel.com/content/www/us/en/support/articles/000088402/processors.html"),
  ebayGuarantee: source("eBay: Money Back Guarantee", "https://www.ebay.co.uk/help/policies/ebay-money-back-guarantee-policy/ebay-money-back-guarantee-policy?id=4210"),
  ebayPayments: source("eBay: payment policies", "https://eBay.co.uk/help/policies/payment-policies/payment-policies?id=4219"),
  ebayOutside: source("eBay: offers to buy or sell outside eBay", "https://www.ebay.co.uk/help/policies/payment-policies/offers-buy-sell-outside-ebay-policy?id=4272"),
  ebayReturns: source("eBay: returns, missing items and refunds", "https://www.ebay.co.uk/help/default/default/returns-missing-items-refunds-buyers?id=4008"),
  ebayConditions: source("eBay: item conditions", "https://www.ebay.co.uk/help/selling/listings/creating-managing-listings/item-conditions-category?id=4765"),
  ebayContact: source("eBay: contacting a seller", "https://www.ebay.co.uk/help/buying/resolving-issues-sellers/contacting-seller?id=4021"),
  seasonicWarranty: source("Seasonic: warranty policy", "https://seasonic.com/warranty-policy/"),
  corsairWarranty: source("Corsair: warranty guide", "https://www.corsair.com/explorer/general/general/warranty-guide/"),
  memtest: source("PassMark: MemTest86", "https://www.memtest86.com/memtest86.html"),
  corsairRam: source("Corsair: how to test RAM", "https://www.corsair.com/uk/en/explorer/diy-builder/memory/how-to-test-ram/"),
  smartctl: source("smartctl manual (smartmontools 7.4)", "https://man.archlinux.org/man/smartctl.8.en"),
  crystal: source("CrystalDiskInfo: health status", "https://crystalmark.info/en/software/crystaldiskinfo/crystaldiskinfo-health-status/"),
  prime95: source("GIMPS: Prime95", "https://www.mersenne.org/download/"),
  occt: source("OCBASE: OCCT", "https://ocbase.com/occt"),
  seatools: source("Seagate: SeaTools", "https://www.seagate.com/support/downloads/seatools/"),
  asusNoBoot: source("ASUS: no power, no boot, no display", "https://www.asus.com/uk/support/FAQ/1042632"),
  msiNoBoot: source("MSI: no power or no display", "https://us.msi.com/support/technical_details/MB_Boot_No_Display"),
  msiDram: source("MSI: debug light stuck at DRAM", "https://us.msi.com/faq/faq-11230"),
  asusLeds: source("ASUS: troubleshooting with Q-LED lights", "https://www.asus.com/au/support/FAQ/1042678"),
  asusBeeps: source("ASUS: beep codes", "https://www.asus.com/uk/support/FAQ/1029959/"),
  msiDisplay: source("MSI: no display from the board's outputs", "https://us.msi.com/support/technical_details/MB_Display_External"),
  define7: source("Fractal Design Define 7", "https://www.fractal-design.com/products/cases/tower/define-7"),
  corsairCase: source("Corsair 3500X case manual", "https://www.corsair.com/ww/en/explorer/diy-builder/cases/3500x-mid-tower-case/"),
  asusGpu: source("ASUS: how to install a graphics card", "https://www.asus.com/uk/support/faq/1047391/"),
  rtx4060: source("NVIDIA: GeForce RTX 4060 family", "https://www.nvidia.com/en-gb/geforce/graphics-cards/40-series/rtx-4060/"),
  asus4060: source("ASUS DUAL RTX 4060 V2 spec", "https://www.asus.com/motherboards-components/graphics-cards/dual/dual-rtx4060-o8g-v2/techspec/"),
  corsairCv550: source("Corsair CV550", "https://www.corsair.com/us/en/p/psu/cp-9020210-na/cv-series-cv550-550-watt-80-plus-bronze-certified-psu-cp-9020210-na"),
  msiTomahawk: source("MSI MAG B550 TOMAHAWK spec", "https://www.msi.com/Motherboard/MAG-B550-TOMAHAWK/Specification"),
  asusEdge: source("ASUS: BIOS updates for Ryzen 5000", "https://edgeup.asus.com/2020/guide-update-your-asus-motherboards-bios-for-amd-ryzen-5000-series-processors/"),
} as const;

const s = lessonSources;

function part<K extends Kind>(id: string, kind: K, ref: string | null, name: string, facts: FactsOf[K], at: string | null, have: Have = "need"): PartOf<K> {
  return { id, kind, name, ref, guess: false, have, paid: null, at, facts } as PartOf<K>;
}

type At = string | null;

const ryzen5600g = (at: At, have?: Have) => part("cpu1", "cpu", "7564da71-725e-4a56-9d79-d80377b7a92f", "AMD Ryzen 5 5600G", { socket: "AM4", family: "Ryzen 5000", cores: 6, threads: 12, watts: 88, graphics: true, memory: ["DDR4"], maxMemoryGb: 128, cooler: true }, at, have);
const ryzen5600 = (at: At, have?: Have) => part("cpu1", "cpu", "04984638-674b-4384-8866-a7b20d55f8b4", "AMD Ryzen 5 5600", { socket: "AM4", family: "Ryzen 5000", cores: 6, threads: 12, watts: 88, graphics: false, memory: ["DDR4"], maxMemoryGb: 128, cooler: true }, at, have);
const ryzen7600 = (at: At) => part("cpu1", "cpu", "6b03b443-7b22-491c-b301-7e2a285359df", "AMD Ryzen 5 7600", { socket: "AM5", family: "Ryzen 7000", cores: 6, threads: 12, watts: 88, graphics: true, memory: ["DDR5"], maxMemoryGb: 128, cooler: true }, at);
const core12400f = (at: At) => part("cpu1", "cpu", "19fbd8f2-a226-4b83-9e5d-683db638d337", "Intel Core i5 12400F", { socket: "LGA1700", family: "Core 12th gen", cores: 6, threads: 12, watts: 117, graphics: false, memory: ["DDR4", "DDR5"], maxMemoryGb: 128, cooler: true }, at);
const core12400 = (at: At) => part("cpu1", "cpu", "ff4b4766-4f58-4c17-915e-9881c50ed032", "Intel Core i5 12400", { socket: "LGA1700", family: "Core 12th gen", cores: 6, threads: 12, watts: 117, graphics: true, memory: ["DDR4", "DDR5"], maxMemoryGb: 128, cooler: true }, at);

const msiB550 = (at: At) =>
  part("board1", "board", "68afe421-6f36-47f0-93d5-b94f19e2916f", "MSI MPG B550 GAMING PLUS AM4 ATX", {
    socket: "AM4",
    chipset: "B550",
    size: "ATX",
    memory: "DDR4",
    memorySlots: 4,
    maxMemoryGb: 128,
    m2: [
      { id: "m2-1", sizes: "2242/2260/2280/22110", pcie: true, sata: null, turnsOff: null },
      { id: "m2-2", sizes: "2242/2260/2280", pcie: true, sata: null, turnsOff: null },
    ],
    sata: 6,
    pcieX16: 1,
    cpuPower: ["8-pin"],
    video: true,
    cpuFan: 1,
    caseFans: 6,
    biosForCpu: null,
  }, at);

const asusTuf = (at: At) =>
  part("board1", "board", "ac6ac4f8-f2e0-4615-8ad7-13d5763e5f34", "ASUS TUF GAMING B550-PLUS", {
    socket: "AM4",
    chipset: "B550",
    size: "ATX",
    memory: "DDR4",
    memorySlots: 4,
    maxMemoryGb: 128,
    m2: [
      { id: "m2-1", sizes: "2242/2260/2280/22110", pcie: true, sata: true, turnsOff: null },
      { id: "m2-2", sizes: "2242/2260/2280/22110", pcie: true, sata: true, turnsOff: ["sata-5", "sata-6"] },
    ],
    sata: 6,
    pcieX16: 1,
    cpuPower: ["8-pin"],
    video: true,
    cpuFan: 1,
    caseFans: 3,
    biosForCpu: null,
  }, at);

const asusTufWifi = (at: At) =>
  part("board1", "board", "762b328c-a41f-4ac2-805a-6e01e77410b4", "ASUS TUF GAMING B550-PLUS WIFI II AM4 DDR4 ATX", {
    socket: "AM4",
    chipset: "B550",
    size: "ATX",
    memory: "DDR4",
    memorySlots: 4,
    maxMemoryGb: 128,
    m2: [
      { id: "m2-1", sizes: "2242/2260/2280/22110", pcie: true, sata: true, turnsOff: null },
      { id: "m2-2", sizes: "2242/2260/2280/22110", pcie: true, sata: true, turnsOff: null },
    ],
    sata: 6,
    pcieX16: 1,
    cpuPower: ["8-pin"],
    video: true,
    cpuFan: 1,
    caseFans: 3,
    biosForCpu: null,
  }, at);

const asrockB760 = (at: At) =>
  part("board1", "board", "33a8da01-cff3-46ec-8ca7-9435c85cc200", "ASRock B760M Pro RS/D4 LGA1700 DDR4 Micro-ATX", {
    socket: "LGA1700",
    chipset: "B760",
    size: "Micro ATX",
    memory: "DDR4",
    memorySlots: 4,
    maxMemoryGb: 128,
    m2: [
      { id: "m2-1", sizes: "2242/2260/2280", pcie: true, sata: null, turnsOff: null },
      { id: "m2-2", sizes: "2280", pcie: true, sata: null, turnsOff: null },
    ],
    sata: 4,
    pcieX16: 1,
    cpuPower: ["8-pin"],
    video: true,
    cpuFan: 1,
    caseFans: 4,
    biosForCpu: null,
  }, at);

const msiB450 = (at: At, have?: Have) =>
  part("board1", "board", "66c48fb0-be18-464d-9363-34eb569f019f", "MSI B450 GAMING PLUS MAX", {
    socket: "AM4",
    chipset: "B450",
    size: "ATX",
    memory: "DDR4",
    memorySlots: 4,
    maxMemoryGb: 64,
    m2: [{ id: "m2-1", sizes: "2242/2260/2280/22110", pcie: true, sata: true, turnsOff: ["sata-5", "sata-6"] }],
    sata: 6,
    pcieX16: 2,
    cpuPower: null,
    video: true,
    cpuFan: null,
    caseFans: null,
    biosForCpu: null,
  }, at, have);

const vengeance = (id: string, at: At) => part(id, "memory", "c6ddc5ed-8846-4bf5-bc53-606f85216f77", "Corsair Vengeance LPX 32GB (2x16GB) DDR4 3200 CL16 Black", { type: "DDR4", sticks: 2, gbEach: 16, mhz: 3200, laptop: false }, at);
const furyDdr5 = (at: At) => part("mem1", "memory", "bd0d827c-52eb-4435-8a3d-44984a738fb3", "Kingston FURY Beast Black / Silver DDR5-4800 CL38 32GB", { type: "DDR5", sticks: 2, gbEach: 16, mhz: 4800, laptop: false }, at);
const furyStick = (id: string, at: At, have: Have) => part(id, "memory", "79896f92-3c07-4dee-ab2c-064575f6657e", "Kingston FURY Beast Black DDR4-3200 CL16 16GB (1x16GB)", { type: "DDR4", sticks: 1, gbEach: 16, mhz: 3200, laptop: false }, at, have);
const laptopSticks = (at: At) => part("mem1", "memory", null, "16 GB DDR4 laptop memory (SO-DIMM, 2 × 8 GB)", { type: "DDR4", sticks: 2, gbEach: 8, mhz: null, laptop: true }, at);

const sn770 = (at: At, have?: Have) => part("disk1", "storage", "eebdf290-b1af-4432-ab43-e66b6afbe752", "Western Digital Black SN770 1TB SSD M.2-2280 PCIe 4.0 X4", { type: "ssd", form: "m2", m2Size: "2280", nvme: true, gb: 1000 }, at, have);
const ironWolf = (id: string, at: At) => part(id, "storage", "ee69b71e-bfbf-4492-a11e-945388b8f2e9", "Seagate IronWolf NAS 4TB Internal Hard Drive", { type: "hdd", form: "3.5", m2Size: null, nvme: false, gb: 4000 }, at);

const hyper212 = (at: At, have?: Have) => part("cool1", "cooler", "2fa45cbb-7dce-433f-981f-2f46b1f5d61d", "Cooler Master Hyper 212 Black Air 152mm 42 CFM Black", { sockets: ["AM4", "AM5", "LGA1151", "LGA1200", "LGA1700", "LGA1851"], heightMm: 152, liquid: false, radiatorMm: null, fans: 1 }, at, have);
const nhd15 = (at: At) => part("cool1", "cooler", "95f33860-0a64-4d74-82e0-5bfabefea62a", "Noctua NH-D15 G2 Air 168mm Brown / Silver", { sockets: ["AM4", "AM5", "LGA1151", "LGA1200", "LGA1700", "LGA1851"], heightMm: 168, liquid: false, radiatorMm: null, fans: 2 }, at);
const pureRock = (at: At) => part("cool1", "cooler", "b909bf75-2e60-4211-943a-1ceafa78a223", "be quiet Pure Rock Slim 2 Air 135mm Black / Silver", { sockets: ["AM4", "AM5", "LGA1151", "LGA1200", "LGA1700", "LGA1851"], heightMm: 135, liquid: false, radiatorMm: null, fans: 1 }, at);
const ak400 = (at: At) => part("cool1", "cooler", "0ad3cfde-3bd7-4e45-9bff-cfce0f5512dd", "Deepcool AK400 AirCooler ZERO DARK PLUS Black", { sockets: ["AM4", "AM5", "LGA1151", "LGA1200", "LGA1700", "LGA1851"], heightMm: 155, liquid: false, radiatorMm: null, fans: 2 }, at);

const a550 = (at: At, have?: Have) => part("psu1", "psu", "5a1668b7-4339-4473-b693-560801373594", "MSI MAG A550BN Black 550W Non-Modular 80+ Bronze Certified", { watts: 550, form: "ATX", lengthMm: 140, eps: 1, pcie: 2, hpwr: 0, sata: 5, modular: "no" }, at, have);
const cx430 = (at: At) => part("psu1", "psu", "784ecba7-8915-4224-9152-e4bff851e9c7", "Corsair CX430 430W Non-Modular 80+ Bronze", { watts: 430, form: "ATX", lengthMm: 139, eps: 1, pcie: 1, hpwr: 0, sata: 4, modular: "no" }, at);

const corsair4000d = (have?: Have) => part("case1", "case", "090334a6-3c7c-42e6-9b7c-901b9781f7cd", "Corsair 4000D Airflow ATX Mid Tower Black Tempered Glass", { boards: ["E-ATX", "ATX", "Micro ATX", "Mini-ITX"], gpuMm: 360, coolerMm: 170, psuMm: 220, psuForms: ["ATX"], bays35: 2, bays25: 4, slots: 7, fans: null }, null, have);
const node804 = () => part("case1", "case", "dd5f5d0c-bd19-4658-a85c-5384baa8c888", "Fractal Design Node 804 Micro ATX Mid Tower Black with", { boards: ["Micro ATX", "Mini-ITX"], gpuMm: 320, coolerMm: 160, psuMm: null, psuForms: null, bays35: 10, bays25: 2, slots: 5, fans: null }, null);
const define7 = () => part("case1", "case", "d96d2c9f-43d1-4108-b306-acbf5d62d94d", "Fractal Design Define 7 ATX Mid Tower", { boards: ["E-ATX", "ATX", "Micro ATX", "Mini-ITX"], gpuMm: 470, coolerMm: 185, psuMm: 250, psuForms: ["ATX"], bays35: 6, bays25: 2, slots: 7, fans: null }, null);

const rx6600 = (at: At) => part("gpu1", "gpu", "2e251feb-b38f-46f3-9cff-1c7adb286e7c", "Sapphire PULSE Radeon RX 6600 8GB GDDR6", { lengthMm: 193, slots: 2, watts: 140, power: { six: 0, eight: 1, hpwr: 0 }, outputs: 4 }, at);
const rtx4060 = (at: At) => part("gpu1", "gpu", "7bb7bbe8-4b33-4fa9-8948-46f42c9cbb57", "ASUS Dual GeForce RTX 4060 V2 OC Edition 8GB GDDR6", { lengthMm: 202, slots: 2, watts: 115, power: { six: 0, eight: 1, hpwr: 0 }, outputs: 4 }, at);
const p12 = (id: string, at: At, have?: Have) => part(id, "fan", "5517bfc2-363c-42e1-b964-441a9afda2ec", "ARCTIC P12 120mm Black PWM", { mm: 120, pwm: true, count: 1 }, at, have);

function built(parts: Part[], list: readonly [PlugKind, string, string][], standoffs = true): Build {
  const plugs: Plug[] = list.map(([kind, from, to], index) => ({ id: `c${index + 1}`, kind, from, to }));
  return { v: 1, parts, plugs, standoffs, budget: null };
}

const corePlugs: readonly [PlugKind, string, string][] = [
  ["atx24", "psu1", "board1.atx24"],
  ["eps", "psu1", "board1.eps-1"],
  ["front-panel", "case1", "board1.front-panel"],
];

function codingPc(): Build {
  return built(
    [corsair4000d(), msiB550("tray"), ryzen5600g("socket"), hyper212("cooler"), vengeance("mem1", "dimm-a2"), sn770("m2-1"), a550("psu-bay"), p12("fan1", "fan-rear-1")],
    [...corePlugs, ["cpu-fan", "cool1", "board1.cpu-fan"], ["fan", "fan1", "board1.sys-fan-1"], ["monitor", "monitor", "board1.video"]],
  );
}

function ofKind<K extends Kind>(seen: Seen, kind: K): PartOf<K>[] {
  return seen.build.parts.filter((one) => one.kind === kind) as PartOf<K>[];
}

function first<K extends Kind>(seen: Seen, kind: K): PartOf<K> | null {
  return ofKind(seen, kind)[0] ?? null;
}

function fits(seen: Seen, rule: RuleId): boolean {
  return seen.checks.some((one) => one.rule === rule && one.result === "fits");
}

function stageOk(seen: Seen, id: StageId): boolean {
  return seen.run.stages.some((stage) => stage.id === id && stage.state !== "stops");
}

function plugged(seen: Seen, to: string): boolean {
  return seen.build.plugs.some((plug) => plug.to === to);
}

function boardId(seen: Seen): string {
  return first(seen, "board")?.id ?? "board1";
}

function at(seen: Seen, kind: Kind, place: string): boolean {
  return seen.build.parts.some((one) => one.kind === kind && one.at === place);
}

function memoryAtA2(seen: Seen): boolean {
  const sticks = ofKind(seen, "memory");
  return sticks.some((kit) => kit.at === "dimm-a2") && fits(seen, "memory-slots");
}

function totalGb(seen: Seen): number {
  return ofKind(seen, "memory").reduce((sum, kit) => sum + (kit.facts.sticks ?? 0) * (kit.facts.gbEach ?? 0), 0);
}

function sataReady(seen: Seen, drive: Part): boolean {
  return plugged(seen, `${drive.id}.power`) && seen.build.plugs.some((plug) => plug.kind === "sata-data" && plug.from === drive.id);
}

function hardDrives(seen: Seen): PartOf<"storage">[] {
  return ofKind(seen, "storage").filter((drive) => drive.facts.form === "3.5");
}

function gpuPowered(seen: Seen): boolean {
  const cards = ofKind(seen, "gpu");
  if (cards.length === 0) return false;
  return cards.every((card) => {
    const power = card.facts.power;
    const count = power === null ? 0 : power.six + power.eight + power.hpwr;
    return Array.from({ length: count }, (_, index) => `${card.id}.power-${index + 1}`).every((to) => plugged(seen, to));
  });
}

function paidFor(part: Part | null): boolean {
  return part !== null && part.have !== "need" && part.paid !== null;
}

export const unplugWords = "Before touching anything inside: switch off at the wall, set the power supply's switch to O, pull the cord, press the power button to drain what's left, and wait for the board's lights to go out (Corsair, Intel).";
export const staticWords = "Static can damage parts: touch bare metal first or wear a wrist strap clipped to unpainted metal, and work off the carpet (AMD, ASRock, Gigabyte); hold parts by their edges (Gigabyte, ASRock).";
export const psuWords = "Never open a power supply: there's high voltage inside, and it can stay charged for a while after it's switched off (Corsair, Seasonic, Fractal).";

const sharedSafety: readonly string[] = [
  unplugWords,
  psuWords,
  staticWords,
  "Use only the cables that came with this power supply: modular cables differ between makers and models even when the plug fits, and Corsair, Seasonic and Fractal all say others can cause serious damage.",
  "Hold the CPU by its edges, don't touch its pins or contacts, and never force it: turned the right way it drops in, and forcing bends pins (AMD, Intel).",
  "Never switch on without the cooler fitted (Gigabyte).",
];

const sharedNothing: readonly string[] = [
  "Nothing at all, no lights and no fans: check the wall socket, the cord, and the switch on the back of the power supply (ASUS).",
  "Still nothing: check the case's power switch lead is on the pins the board's manual gives. To test without the button, MSI says briefly touch the two Power Switch pins together with a screwdriver: only those two pins, as the board's manual marks them, never the ones beside them.",
  "Fans spin but no picture: check the 24-pin and the 8-pin CPU cable are both fully in. Gigabyte's manual says the PC won't start without the CPU cable.",
  "A debug light stays on (CPU, DRAM, VGA or BOOT, usually near the 24-pin socket): it marks the part at fault (ASUS, MSI). For DRAM, reseat the memory, then try one stick in A2 and add the rest one at a time (MSI, ASUS).",
  "CPU light, or no picture with everything plugged in: the BIOS may be too old for the CPU. AMD lists the ways out: the shop updates it, a borrowed older CPU, or the board's BIOS flashback button, which updates from a USB stick.",
  "Still stuck: go down to the least that runs, CPU, cooler, one stick, power supply and monitor, and clear the CMOS with its jumper, or with the battery out for about 5 minutes and the power off (ASUS, MSI).",
];

const codingGuide: BuildGuide = {
  title: "A coding PC with room for 64 GB",
  intro: "An AMD Ryzen 5 5600G on a B550 board with four DDR4 slots: 32 GB in two now, two slots left for 64 GB. The 5600G has graphics of its own, so the monitor goes into the board and no graphics card is needed to start. Lesson 9's bench is this build.",
  parts: [
    { what: "AMD Ryzen 5 5600G", why: "6 cores and 12 threads at 65 W, AM4, DDR4 in two channels, and Radeon graphics built in (AMD)." },
    { what: "A B550 board with four DDR4 slots and video outputs", why: "AM4, like the CPU. ASRock's B550 Pro4 manual, for one: four DDR4 slots, up to 128 GB, two sticks in A2 and B2 first, and its video outputs work only with a CPU that has graphics." },
    { what: "One 2 × 16 GB DDR4 kit", why: "One stick per channel, in A2 and B2. Kingston's speed tables assume identical sticks, and ASRock's manual asks for identical pairs." },
    { what: "An M.2 NVMe SSD, 2280 size", why: "Needs no cables. Kingston: a PCIe Gen 3 x4 drive runs to about 4000 MB/s against SATA's 600, and many boards take 2280." },
    { what: "A tower cooler that lists AM4 and fits under the case's side panel", why: "Compare its height with the case's tallest cooler, and leave a few mm: Noctua found case makers' figures can be out." },
    { what: "A 550 W ATX power supply with an 8-pin (4+4) CPU cable", why: "Plenty for this build, and NVIDIA asks 550 W for a PC with an RTX 4060, so a graphics card can come later." },
    { what: "An ATX case with a front and a rear fan", why: "Front fans pull cool air in, the rear one pushes warm air out (Noctua)." },
  ],
  order: [
    "Before buying: the CPU's socket matches the board's (ASUS); the board's CPU support list names the 5600G and the first BIOS that runs it (AMD); the memory is DDR4, like the board, since DDR4 and DDR5 are notched differently (Kingston).",
    "Clear a table, off the carpet. Put the board on its box, and touch bare metal or wear a wrist strap (Gigabyte, AMD, ASRock).",
    "CPU: lift the socket's lever, line up the CPU's triangle with the socket's mark, lower it straight in without pushing, and close the lever (ASUS, AMD).",
    "Cooler: add paste only if it has none (Intel). Noctua's pattern for AM4 is four small dots with a bigger one in the middle. Tighten its screws a little at a time in a cross pattern (Intel), and plug its fan into CPU_FAN (ASUS).",
    "Memory: open the clips, line up the notch, and press each stick straight down in A2 and B2 until the clips close by themselves. Check the manual's table first (ASUS).",
    "M.2 drive into the first M.2 slot, then its screw. Note any SATA ports the manual says that slot turns off (ASRock).",
    "Case: the standoffs go only where the board has holes; take out any that don't line up (ASRock notice). Fit the I/O shield first, minding its sharp edges, lower the board in without dragging it across the standoffs, and screw it down (Intel).",
    "Power supply in, its fan towards a vent (Intel). Plug in the 24-pin and the 8-pin CPU cable, only this power supply's own cables (Corsair, Seasonic, Fractal).",
    "Front panel: the case's power switch lead onto the board's power switch pins, as the manual shows (Gigabyte calls them PW+ and PW-, MSI's header is JFP1).",
    "Fans: front in, rear out (Noctua). Plug them into the system fan headers, and the monitor into the board's HDMI or DisplayPort.",
    "Run through the checks below, then switch on. In the BIOS, check the memory shows all 32 GB (ASUS). Install the operating system from a USB stick of 8 GB or more (Intel).",
  ],
  checks: [
    "The 24-pin and the 8-pin CPU cable are both clicked fully in (ASUS, Gigabyte).",
    "The cooler's fan is on CPU_FAN, not a system fan header (ASUS).",
    "The memory is in the slots the manual gives, clips closed (ASUS).",
    "The monitor is in the board's output: right for the 5600G, which has graphics. A CPU without graphics shows nothing there (ASUS, MSI).",
    "No loose screws under the board, and standoffs only under its holes (Gigabyte, ASRock notice).",
    "The power supply's switch is at I and the cord is in (ASUS, Seasonic).",
  ],
  nothing: [
    ...sharedNothing,
    "Blank screen on the very first start: memory training can keep it blank for minutes. Kingston's figures, 3 to 5 minutes on some PCs, are for DDR5; no maker figure for DDR4 was found. If no error light shows, wait for it.",
  ],
  notCovered: [
    "Whether this board's BIOS already runs the 5600G: the checker says can't tell. Ask the seller or read the sticker on the box, against the board's CPU support list.",
    "Whether each plug has clicked fully in, a pin is bent, or a stick is half in. The studio takes a plug as in once it's drawn.",
    "Static, loose screws under the board, and thermal paste.",
    "Which SATA ports or slots this board's M.2 slots turn off: the parts list doesn't say, so it answers can't tell.",
    "Memory speeds, overclocking and XMP, Wi-Fi cards, RGB and liquid coolers.",
    "Installing Windows or Linux.",
  ],
  safety: [...sharedSafety],
  unconfirmed: [
    "How long DDR4 memory training takes: no maker figure was found.",
    "DDR4 speeds with four sticks on most boards: Kingston's table gives one stick per channel only. AMD's Ryzen 5 5600F page is the one figure found: DDR4-2667 for four dual-rank sticks.",
    "That the board waits for Power Good before starting the CPU: no maker page opened says so.",
    "What a half-seated 24-pin looks like exactly: check it clicks.",
  ],
  sources: [s.amd5600g, s.amd5600, s.asrockB550, s.asusCpu, s.amdBios, s.kingstonFaq, s.kingstonDdr5, s.kingstonRules, s.amd5600f, s.kingstonSsd, s.noctuaClearance, s.rtx4060, s.airflow1, s.airflow2, s.gigabyte, s.amdHandling, s.paste, s.intelBuild, s.asusFan, s.asusMemory, s.standoffs, s.gigabyteAm4, s.msiNoBoot, s.asusNoBoot, s.asusLeds, s.msiDram, s.asusFlashback, s.msiFlash, s.corsairPsu, s.seasonicPsu, s.fractalPsu, s.corsairCycle, s.msiDisplay, s.amdCooler],
};

const serverGuide: BuildGuide = {
  title: "A quiet home server or NAS",
  intro: "An Intel Core i5-12400 on a Micro ATX B760 board in a sound-damped case with 3.5-inch bays, and no graphics card: the CPU's own graphics drive the monitor while it's set up. Lesson 10's bench is this build.",
  parts: [
    { what: "Intel Core i5-12400, not the 12400F", why: "6 cores and 12 threads, 65 W base and 117 W most turbo power, and UHD 730 graphics (Intel). Intel's F models have none, and won't start with the monitor on the board." },
    { what: "ASRock B760M Pro RS/D4", why: "LGA1700, Micro ATX, four DDR4 slots up to 128 GB, four SATA ports, one 8-pin CPU socket, and HDMI and DisplayPort that need a CPU with graphics (ASRock)." },
    { what: "One 2 × 16 GB DDR4 kit", why: "Ordinary desktop memory. ECC corrects single-bit errors but needs the CPU and the board both to support it (Kingston), and Intel's page for the 12400 doesn't list it." },
    { what: "An M.2 NVMe SSD for the system", why: "Leaves every SATA port for the hard drives." },
    { what: "3.5-inch NAS hard drives, such as Seagate IronWolf 4 TB", why: "Seagate's sheet gives 4.8 W running for the 4 TB, and a typical 1.8 A at 12 V as each starts." },
    { what: "Fractal Design Define 7", why: "Sound-damped, six mounts that take 3.5- or 2.5-inch drives, up to 185 mm of cooler, and three 140 mm fans in the box (Fractal)." },
    { what: "A tower cooler that lists LGA1700", why: "Well under the case's 185 mm." },
    { what: "A 550 W ATX power supply with a SATA power plug per drive", why: "Count the plugs on its page: Corsair's CV550 lists 7." },
  ],
  order: [
    "Before buying: the CPU and board are both LGA1700 (Intel), and the board's CPU support list names the 12400 and the first BIOS that runs it.",
    "Clear a table, off the carpet. Put the board on its box, and touch bare metal or wear a wrist strap (Gigabyte, AMD).",
    "CPU: lift the lever, match the pin-1 marks and notches, lower it in, and check all four corners sit flat before closing the lever (Intel).",
    "Cooler: paste only if it has none (Intel); Noctua's pattern for LGA1700 is four small dots and a bigger one in the middle. Screws in a cross pattern, fan to CPU_FAN (Intel, ASUS).",
    "Memory in A2 and B2 until the clips close (ASUS); the M.2 drive in the first M.2 slot, with its screw.",
    "Case: standoffs only under the board's holes (ASRock notice), the I/O shield, then the board, without dragging it (Intel).",
    "Power supply in, fan towards a vent. The 24-pin and the 8-pin CPU cable, only this power supply's own cables (Intel, Corsair, Seasonic).",
    "Hard drives into the bays, with the screws or trays the case's manual gives (Corsair's 3500X, for one, uses M3 screws for SSDs and 6-32 for hard drives).",
    "Each hard drive: a SATA data cable to a board SATA port and a SATA power plug from the power supply. Check the manual for any port an M.2 slot turns off.",
    "Front panel power switch lead on its pins; fans front in, rear out (Noctua); the monitor into the board's HDMI or DisplayPort.",
    "Switch on. Before trusting a drive with data, check it with smartctl, and run MemTest86's default four passes (smartmontools, Corsair).",
  ],
  checks: [
    "The 24-pin and the 8-pin CPU cable are both clicked fully in; the cooler's fan is on CPU_FAN; the memory is in A2 and B2 (ASUS, Gigabyte).",
    "Every hard drive has both a SATA data cable and a SATA power cable, and none is on a port an M.2 slot turns off: ASRock's B550 Pro4 is one board that does this.",
    "The monitor is in the board's output: the 12400 has graphics. A 12400F would show nothing there (Intel).",
    "No loose screws under the board, and standoffs only under its holes.",
    "The power supply's switch is at I and the cord is in.",
  ],
  nothing: [
    ...sharedNothing,
    "A hard drive doesn't show up: reseat its SATA cables at both ends, then try another cable or port (ASUS).",
    "The BOOT light stays on with no operating system yet: expected on a fresh build. Gigabyte's BOOT light stays on until an operating system starts.",
  ],
  notCovered: [
    "Spin-up: all the drives start together at power on, about 1.8 A at 12 V each by Seagate's figure. The checker counts each hard drive at 10.1 W running, the figure Seagate gives for its 8 TB 7200 rpm drive.",
    "ECC: the studio has no fact for it, so it doesn't check it.",
    "Whether this board's BIOS runs the CPU, and whether its M.2 slots share SATA ports: it answers can't tell.",
    "Noise, idle power, RAID or ZFS, backups, the network, a UPS, and spinning drives down.",
    "Whether each plug has clicked fully in, and whether a drive is healthy.",
  ],
  safety: [...sharedSafety],
  unconfirmed: [
    "ECC on the i5-12400: Intel's page doesn't list it.",
    "How much a whole server draws at idle: no maker figure was found.",
    "Whether the B760M Pro RS/D4's M.2 slots share SATA ports: ASRock's page doesn't mention any, and no table for this model was found.",
    "Which screws and trays the Define 7 uses for each drive size: check its manual.",
  ],
  sources: [s.intel12400, s.intel12400f, s.intelF, s.asrockB760, s.kingstonEcc, s.ironWolf, s.define7, s.corsairCv550, s.intelLga1700, s.intelBuild, s.paste, s.asusFan, s.asusMemory, s.standoffs, s.corsairPsu, s.seasonicPsu, s.fractalPsu, s.corsairCase, s.asrockB550, s.airflow1, s.airflow2, s.smartctl, s.memtest, s.corsairRam, s.gigabyte, s.asusNoBoot, s.msiNoBoot, s.asusLeds, s.msiDram, s.amdBios, s.amdHandling, s.corsairCycle],
};

const graphicsGuide: BuildGuide = {
  title: "Adding a graphics card later",
  intro: "An ASUS Dual GeForce RTX 4060 V2 into the coding PC: check power, length and thickness before buying, fit it in the top PCIe x16 slot, give it its power cable, and move the monitor to it. Lesson 11's bench is this build.",
  parts: [
    { what: "ASUS Dual GeForce RTX 4060 V2", why: "202.2 mm long, 2 slots thick, one 8-pin power socket, and a 550 W power supply recommended (ASUS)." },
    { what: "A free PCIe 8-pin (6+2) cable on the power supply", why: "From this power supply only. Seasonic suggests a separate cable per socket for high-power cards; ASUS says don't use both ends of a splitter." },
    { what: "Two free slot covers at the back of the case", why: "A 2-slot card covers two." },
  ],
  order: [
    "Power: the card maker's figure for the whole PC against the power supply. NVIDIA asks 550 W for an RTX 4060 system; some makers' versions take a 6-pin or 8-pin, so check the exact model.",
    "Length and thickness: the exact model's length against the case's longest card. NVIDIA says the length varies by maker.",
    "Switch off at the wall, set the power supply's switch to O, pull the cord, press the power button, and wait for the board's lights to go out (Corsair, Intel).",
    "Touch bare metal. Take out the slot covers for the card's width (ASUS).",
    "Line the card's notch up with the top PCIe x16 slot and push straight down until it clicks and the latch locks. Screw it to the case (ASUS, Intel).",
    "Plug the PCIe cable into the card, every pin seated (ASUS).",
    "Move the monitor to the card's output (ASUS, MSI).",
    "Switch on, then install the graphics driver: Intel says to update graphics drivers after setting up. NVIDIA's driver page wasn't opened here.",
  ],
  checks: [
    "The PCIe power cable is fully in (ASUS).",
    "The card is screwed down and the slot's latch is locked (ASUS).",
    "The monitor is in the card, not the board (ASUS, MSI).",
    "The power supply has the watts the card's maker asks for (NVIDIA, ASUS).",
  ],
  nothing: [
    "No picture, VGA light on: reseat the card, clean its contacts, check its power cable, and that the power supply has the watts (ASUS). An ASUS board with a buzzer gives 1 long and 3 short beeps for a graphics card problem.",
    "Still no picture: test without the card. MSI says take it out and use the board's output; that works here because the 5600G has graphics.",
    "A picture, but from the board: the monitor is still on the board's output. Move it to the card.",
    "It turns off in games: Seasonic says a power supply turns itself off when a protection trips, for one when the draw goes over its rating.",
    "Nothing at all after fitting: the same order as any build. Wall, cord and switch, then the front panel lead, then the 24-pin and CPU cable (ASUS, MSI).",
  ],
  notCovered: [
    "Short power spikes: the checker adds the card's listed watts to the rest, with 150 W for the board, memory, drives and fans (Corsair) and 20% spare (Seasonic, MSI).",
    "Whether this board's M.2 slots share lanes with the graphics card's slot: the parts list doesn't say. MSI's B550 TOMAHAWK, for one, shares an M.2 slot with a PCIe slot.",
    "Whether the card sags, and risers or vertical mounts.",
    "Drivers, two cards and undervolting.",
  ],
  safety: [...sharedSafety],
  unconfirmed: [
    "NVIDIA's driver page: not opened.",
    "Signs of a graphics card used for mining, and a test its maker endorses: none found.",
    "75 W for a PCIe slot or 6-pin and 150 W for an 8-pin rest on Seasonic, with NVIDIA giving the slot's and the 8-pin's; PCI-SIG's own site couldn't be opened.",
    "Whether a card with a 16-pin socket has an adapter in its box: it differs by card.",
  ],
  sources: [s.asus4060, s.rtx4060, s.seasonicPsu, s.asusGpu, s.corsairCycle, s.intelBuild, s.asusNoBoot, s.msiNoBoot, s.asusLeds, s.asusBeeps, s.seasonicProtect, s.corsairPick, s.seasonicWatts, s.msiWatts, s.corsairPsu, s.fractalPsu, s.nvidiaPower, s.corsairPigtail, s.seasonicCables, s.amdHandling, s.gigabyte, s.msiTomahawk],
};

export const lessons: readonly Lesson[] = [
  {
    id: "parts",
    number: 1,
    title: "What each part does",
    about: "A half-built PC on the bench: fit the four parts it's missing.",
    start: built(
      [corsair4000d(), msiB550("tray"), ryzen5600g(null), hyper212(null), vengeance("mem1", null), sn770(null), a550("psu-bay"), p12("fan1", "fan-rear-1")],
      [...corePlugs, ["fan", "fan1", "board1.sys-fan-1"], ["monitor", "monitor", "board1.video"]],
    ),
    steps: [
      {
        id: "cpu",
        say: "The CPU runs the instructions; everything else feeds it (Corsair). It goes only in a socket of its own name, and ASUS says to confirm the two match. This one is AM4, like the board. Fit it in the socket.",
        hint: "Move the CPU from the bench onto the board's socket.",
        points: [{ part: "cpu1" }, { place: "socket" }],
        done: (seen) => at(seen, "cpu", "socket"),
      },
      {
        id: "cooler",
        say: "The cooler carries the CPU's heat away. Gigabyte's manual says never to switch on without one, and the board watches the CPU_FAN header as it starts (ASUS). Fit the cooler on the CPU and plug its fan into CPU_FAN.",
        hint: "Then, in the cables, a CPU fan cable from the cooler to the board's CPU fan header.",
        points: [{ part: "cool1" }, { place: "cooler" }],
        done: (seen) => at(seen, "cooler", "cooler") && stageOk(seen, "fans"),
      },
      {
        id: "memory",
        say: "Memory is fast, temporary working space (Corsair). Desktop boards run it in two channels, A and B, and two sticks go one in each: A2 and B2 on most boards (ASUS, Kingston). Fit the kit at DIMM A2.",
        hint: "A two-stick kit fitted at DIMM A2 fills A2 and B2.",
        points: [{ part: "mem1" }, { place: "dimm-a2" }],
        done: memoryAtA2,
      },
      {
        id: "drive",
        say: "Storage keeps files and programs while the power is off (Corsair). An M.2 drive needs no cables: it sits in an M.2 slot on the board, held by a screw (Kingston, ASUS). Fit it, and the PC turns on.",
        hint: "Fit the drive in M.2 slot 1.",
        points: [{ part: "disk1" }, { place: "m2-1" }],
        done: (seen) => seen.run.through,
      },
    ],
    after: "That's the core. The board joins everything, the power supply turns the wall's AC into steady DC, and the case holds it all (Corsair). The fans pull cool air in at the front and push warm air out at the back (Noctua). A graphics card does heavy visual work; the 5600G has Radeon graphics of its own (AMD), so the monitor goes into the board.",
    sources: [s.anatomy, s.asusCpu, s.gigabyte, s.asusFan, s.asusMemory, s.kingstonRules, s.kingstonSsd, s.asusLeds, s.airflow1, s.amd5600g],
  },
  {
    id: "sockets",
    number: 2,
    title: "Sockets, chipsets and the BIOS",
    about: "A CPU that won't go in, then one that goes in but won't run.",
    start: built(
      [corsair4000d(), msiB550("tray"), ryzen7600(null), hyper212(null), vengeance("mem1", "dimm-a2"), sn770("m2-1"), a550("psu-bay"), p12("fan1", "fan-rear-1")],
      [...corePlugs, ["fan", "fan1", "board1.sys-fan-1"], ["monitor", "monitor", "board1.video"]],
    ),
    steps: [
      {
        id: "socket",
        say: "This Ryzen 5 7600 is AM5, a socket with 1718 pins in the board (AMD). The board is AM4, so it won't go in, and forcing a CPU bends pins (AMD). Swap it for an AM4 CPU and fit it in the socket.",
        hint: "Remove the 7600, then pick an AM4 CPU: search the list for Ryzen 5.",
        points: [{ part: "cpu1" }, { place: "socket" }],
        done: (seen) => at(seen, "cpu", "socket") && fits(seen, "socket"),
      },
      {
        id: "chipset",
        say: "The same socket isn't always enough: the board's chipset has to run the CPU's generation. AMD's AM4 table says B550 boards don't run Ryzen 1000 or 2000. If the checks say no, swap again.",
        hint: "A Ryzen 5 5600G is on B550's list, and has graphics of its own.",
        points: [{ part: "cpu1" }, { part: "board1" }],
        done: (seen) => at(seen, "cpu", "socket") && fits(seen, "socket") && fits(seen, "chipset"),
      },
      {
        id: "start",
        say: "ASRock lists its B550 Pro4 for the Ryzen 5 5600 only from BIOS P2.20, so an older B550 may need an update before a 5000 starts. The checker can't tell which BIOS this board has. Fit the cooler, its fan in CPU_FAN, and turn it on.",
        hint: "Cooler onto the CPU, then a CPU fan cable from the cooler to the board.",
        points: [{ part: "cool1" }, { place: "cooler" }],
        done: (seen) => seen.run.through,
      },
    ],
    after: "To find out, ask the seller or read the sticker on the box, and compare it with the first BIOS on the board maker's CPU support list. AMD lists the ways to update without a CPU the board runs: the shop, a borrowed older CPU, or a flashback button that updates from a USB stick (ASUS FlashBack, MSI's Flash BIOS Button). Intel is the same: 600 and 700 series boards run 12th to 14th gen, and need an update for 13th and 14th (Intel).",
    sources: [s.am5Pins, s.amdHandling, s.am4, s.asrock2600, s.asrock5600, s.amdBios, s.asusFlashback, s.msiFlash, s.intel1700, s.intel1700Bios, s.asusCpu],
  },
  {
    id: "memory",
    number: 3,
    title: "Memory: kinds, channels and 64 GB",
    about: "The wrong kind of stick, the right slots, and room to grow.",
    start: built(
      [corsair4000d(), msiB550("tray"), ryzen5600g("socket"), hyper212("cooler"), furyDdr5(null), sn770("m2-1"), a550("psu-bay"), p12("fan1", "fan-rear-1")],
      [...corePlugs, ["cpu-fan", "cool1", "board1.cpu-fan"], ["fan", "fan1", "board1.sys-fan-1"], ["monitor", "monitor", "board1.video"]],
    ),
    steps: [
      {
        id: "kind",
        say: "This kit is DDR5 and the board takes DDR4. The notch sits in a different place on each, there to stop a stick going in the wrong slot (Corsair), so it won't go in. Swap it for a DDR4 kit.",
        hint: "Remove the DDR5 kit and pick a DDR4 one: 2 × 16 GB, like the start.",
        points: [{ part: "mem1" }],
        done: (seen) => ofKind(seen, "memory").length > 0 && fits(seen, "memory-type"),
      },
      {
        id: "slots",
        say: "A1 and A2 are channel A, B1 and B2 channel B. Dual channel needs a stick in each, and the manuals put two sticks in A2 and B2 (ASUS, Gigabyte, ASRock). Fit the kit there.",
        hint: "A two-stick kit fitted at DIMM A2 takes A2 and B2.",
        points: [{ place: "dimm-a2" }, { place: "dimm-b2" }],
        done: (seen) => fits(seen, "memory-type") && memoryAtA2(seen),
      },
      {
        id: "grow",
        say: "Now 64 GB. The board and the CPU each have a most, and the smaller wins; here both are above 64. AMD rates four sticks slower than two, and Kingston says a second kit, two sticks a channel, often costs speed. Get to 64 GB.",
        hint: "One 2 × 32 GB kit at A2 leaves A1 and B1 free. A second 2 × 16 GB kit at A1 works too.",
        points: [{ part: "mem1" }],
        done: (seen) => totalGb(seen) === 64 && fits(seen, "memory-type") && fits(seen, "memory-size") && fits(seen, "memory-slots"),
      },
    ],
    after: "AMD's Ryzen 5 5600F page rates two sticks at DDR4-3200 and four dual-rank sticks at DDR4-2667: four load the CPU's memory controller more. DDR5 runs at 1.1 V to DDR4's 1.2 V, and its built-in error correction isn't ECC memory, which needs the CPU and the board both to support it (Kingston). Laptop sticks (SO-DIMM) are about half the width of desktop ones (Corsair).",
    sources: [s.corsairDdr5, s.corsairSlots, s.rogSlots, s.asusMemory, s.gigabyteB550m, s.asrockB550m, s.amd5600f, s.kingstonRules, s.kingstonFaq, s.kingstonDdr5, s.kingstonEcc, s.corsairSodimm],
  },
  {
    id: "power",
    number: 4,
    title: "Power: watts and cables",
    about: "A graphics card on too small a power supply, and the two cables it's missing.",
    start: built(
      [corsair4000d(), asusTufWifi("tray"), ryzen5600("socket"), ak400("cooler"), vengeance("mem1", "dimm-a2"), sn770("m2-1"), rx6600("pcie-1"), cx430("psu-bay"), p12("fan1", "fan-rear-1")],
      [
        ["atx24", "psu1", "board1.atx24"],
        ["front-panel", "case1", "board1.front-panel"],
        ["cpu-fan", "cool1", "board1.cpu-fan"],
        ["fan", "fan1", "board1.sys-fan-1"],
        ["monitor", "monitor", "gpu1.video"],
      ],
    ),
    steps: [
      {
        id: "watts",
        say: "The checker adds the CPU's most power (PPT on AMD, Maximum Turbo Power on Intel) and the card's to 150 W for the board, memory, drives and fans (Corsair's allowance), then wants 20% spare, as Seasonic and MSI suggest. This power supply leaves less. Swap it for a bigger one.",
        hint: "Remove it, pick one of 550 W or more, and fit it in the PSU bay.",
        points: [{ part: "psu1" }, { place: "psu-bay" }],
        done: (seen) => fits(seen, "power"),
      },
      {
        id: "cpu-cable",
        say: "The CPU has its own cable, the 8-pin EPS marked CPU, apart from the 24-pin. Gigabyte's manual says the PC won't start without it, and the 4-pin piece on the 24-pin cable isn't one (Corsair). Plug in the 24-pin and the EPS.",
        hint: "Two cables from the power supply: the 24-pin to the board's 24-pin socket, an EPS cable to the CPU power socket.",
        points: [{ part: "board1" }],
        done: (seen) => fits(seen, "power") && stageOk(seen, "cpu-power"),
      },
      {
        id: "card",
        say: "The graphics card takes some power from its slot and the rest through a PCIe cable. Use only this power supply's own cables: Corsair, Seasonic and Fractal say others can do serious damage, even when they fit. Plug the card in and turn it on.",
        hint: "A PCIe power cable from the power supply to the graphics card's power socket.",
        points: [{ part: "gpu1" }],
        done: (seen) => fits(seen, "power") && seen.run.through,
      },
    ],
    after: "Seasonic gives 75 W through the slot or a 6-pin and 150 W through an 8-pin, and NVIDIA the same for the slot and 8-pin; PCI-SIG's own site couldn't be opened. A CPU's TDP isn't its peak: Intel says it goes above it while boosting, and lists 148 W of turbo power for the i5-14400F against 65 W base, so the checker counts a CPU's PPT or Maximum Turbo Power, as Seasonic says. Over its rating a power supply turns itself off (Seasonic). Never open one: there's high voltage inside (Corsair, Seasonic, Fractal).",
    sources: [s.corsairPick, s.seasonicWatts, s.msiWatts, s.gigabyte, s.corsairPsu, s.seasonicPsu, s.fractalPsu, s.seasonicCables, s.corsairPigtail, s.nvidiaPower, s.intelTdp, s.intel14400f, s.seasonicProtect, s.corsairCv550],
  },
  {
    id: "storage",
    number: 5,
    title: "Storage: M.2, SATA and shared lanes",
    about: "A hard drive to fit and cable, on a board where an M.2 slot borrows two SATA ports.",
    start: built(
      [corsair4000d(), asusTuf("tray"), ryzen5600g("socket"), hyper212("cooler"), vengeance("mem1", "dimm-a2"), sn770("m2-2"), ironWolf("disk2", null), a550("psu-bay"), p12("fan1", "fan-rear-1")],
      [...corePlugs, ["cpu-fan", "cool1", "board1.cpu-fan"], ["fan", "fan1", "board1.sys-fan-1"], ["monitor", "monitor", "board1.video"], ["sata-data", "disk2", "board1.sata-5"]],
    ),
    steps: [
      {
        id: "bay",
        say: "A 3.5-inch hard drive goes in a 3.5-inch bay in the case. An M.2 drive sits on the board and needs no cables (Kingston), like the NVMe drive already in. Fit the hard drive in a bay.",
        hint: "Move the hard drive onto 3.5-inch bay 1.",
        points: [{ part: "disk2" }, { place: "bay35-1" }],
        done: (seen) => hardDrives(seen).some((drive) => drive.at !== null && drive.at.startsWith("bay35-")),
      },
      {
        id: "cables",
        say: "A SATA drive needs two cables: data to a SATA port on the board, and power from the power supply (Kingston, Corsair). Its data cable is in already. Plug in its power.",
        hint: "A SATA power cable from the power supply to the hard drive.",
        points: [{ part: "disk2" }],
        done: (seen) => hardDrives(seen).some((drive) => drive.at !== null && drive.at.startsWith("bay35-") && sataReady(seen, drive)),
      },
      {
        id: "shared",
        say: "On this board, ASUS says that with a drive in M.2_2, SATA ports 5 and 6 are turned off. The NVMe drive is in M.2_2 and the hard drive's data cable is in port 5. Move the data cable to a port that stays on.",
        hint: "Unplug the SATA data cable and plug it into SATA port 1.",
        points: [{ part: "disk1" }, { part: "disk2" }],
        done: (seen) => fits(seen, "m2-sata") && hardDrives(seen).some((drive) => sataReady(seen, drive)),
      },
    ],
    after: "Kingston: SATA tops out around 600 MB/s, a PCIe Gen 3 x4 NVMe drive around 4000. An M.2 drive speaks SATA or PCIe, not both, and a PCIe one in a SATA-only slot most likely won't be seen. 2280 means 22 mm wide and 80 mm long (Dell). Which ports a slot borrows is in each board's manual or spec footnotes: MSI's B450 GAMING PLUS MAX and ASRock's B550M Pro4 do it too.",
    sources: [s.kingstonSsd, s.dellM2, s.asusTuf, s.corsairPsu, s.msiB450, s.asrockB550m, s.ironWolf],
  },
  {
    id: "cooling",
    number: 6,
    title: "Cooling and airflow",
    about: "A cooler on the wrong header and too tall for the case, and a fan to place.",
    start: built(
      [node804(), asrockB760("tray"), core12400("socket"), nhd15("cooler"), vengeance("mem1", "dimm-a2"), sn770("m2-1"), a550("psu-bay"), p12("fan1", "fan-rear-1"), p12("fan2", null)],
      [...corePlugs, ["fan", "cool1", "board1.sys-fan-1"], ["fan", "fan1", "board1.sys-fan-2"], ["monitor", "monitor", "board1.video"]],
    ),
    steps: [
      {
        id: "header",
        say: "The cooler's fan is on a system fan header. The board watches CPU_FAN as it starts and stops at a CPU Fan Error when nothing is there (ASUS); Corsair says the error can mean the cooler isn't running. Move its fan to CPU_FAN.",
        hint: "Unplug the cooler's fan cable, then plug a CPU fan cable from the cooler to the board's CPU fan header.",
        points: [{ part: "cool1" }],
        done: (seen) => stageOk(seen, "fans") && at(seen, "cooler", "cooler"),
      },
      {
        id: "height",
        say: "This cooler is taller than the case allows, so the side panel won't close. Noctua found case makers' own figures can be a few mm out, so leave room. Swap it for a shorter one, its fan in CPU_FAN again.",
        hint: "Remove the cooler, pick one that lists LGA1700 and is well under the case's limit, fit it, and plug its fan in.",
        points: [{ part: "cool1" }],
        done: (seen) => fits(seen, "cooler-height") && stageOk(seen, "fans") && at(seen, "cooler", "cooler"),
      },
      {
        id: "airflow",
        say: "Air should go one way through the case: front fans pull cool air in, the rear fan pushes warm air out, and a tower cooler blows front to back to match (Noctua). Fit the spare fan at the front and plug it into a system fan header.",
        hint: "The spare fan onto front fan mount 1, then a fan cable to a free system fan header.",
        points: [{ part: "fan2" }, { place: "fan-front-1" }],
        done: (seen) => ofKind(seen, "fan").some((fan) => fan.at !== null && fan.at.startsWith("fan-front-") && seen.build.plugs.some((plug) => plug.from === fan.id && plug.to.startsWith(`${boardId(seen)}.sys-fan-`))) && at(seen, "fan", "fan-rear-1"),
      },
    ],
    after: "With three fans Noctua suggests two in at the front and one out at the back. More air in than out keeps dust from being pulled through gaps (Noctua). Paste only if the cooler has none: Noctua suggests four small dots and a bigger one in the middle for CPUs like AM4 and LGA1700, Intel a dot no bigger than a grain of rice, and screws tightened in a cross pattern (Intel).",
    sources: [s.asusFan, s.corsairFan, s.noctuaClearance, s.node804, s.nhd15, s.airflow1, s.airflow2, s.paste, s.intelBuild, s.gigabyte],
  },
  {
    id: "second-hand",
    number: 7,
    title: "Buying second-hand",
    about: "A bundle from a listing: what its photos give away, and paying the safe way.",
    start: built(
      [corsair4000d("owned"), msiB450("tray"), ryzen5600("socket"), hyper212("cooler", "owned"), laptopSticks(null), sn770("m2-1", "owned"), a550("psu-bay", "owned"), p12("fan1", "fan-rear-1", "owned")],
      [...corePlugs, ["cpu-fan", "cool1", "board1.cpu-fan"], ["fan", "fan1", "board1.sys-fan-1"], ["monitor", "monitor", "board1.video"]],
    ),
    steps: [
      {
        id: "photos",
        say: "A listing's bundle: a Ryzen 5 5600, a B450 board and 16 GB. The photos show short sticks: laptop memory (SO-DIMM), about half the width of a desktop stick (Corsair). Swap them for a desktop DDR4 kit and fit it.",
        hint: "Remove the laptop memory, pick a DDR4 kit, and fit it at DIMM A2.",
        points: [{ part: "mem1" }],
        done: (seen) => fits(seen, "memory-type") && memoryAtA2(seen),
      },
      {
        id: "graphics",
        say: "The photo of it working has a graphics card in it, not in the sale, and AMD's page says the 5600 needs one. Ask through Contact Seller, not off eBay. Or swap the CPU for a Ryzen 5 5600G, which has graphics, and refit the cooler.",
        hint: "Remove the CPU, pick the 5600G, fit it in the socket, then the cooler back on it.",
        points: [{ part: "cpu1" }],
        done: (seen) => fits(seen, "display") && stageOk(seen, "fans"),
      },
      {
        id: "paid",
        say: "Pay at eBay's checkout only: its Money Back Guarantee covers nothing paid by bank transfer or cash, and eBay says to report a seller who asks for that. Mark the CPU, the board and the memory bought, with what you paid.",
        hint: "Select each part and choose Bought, with the price.",
        points: [{ part: "cpu1" }, { part: "board1" }, { part: "mem1" }],
        done: (seen) => paidFor(first(seen, "cpu")) && paidFor(first(seen, "board")) && ofKind(seen, "memory").length > 0 && ofKind(seen, "memory").every(paidFor),
      },
    ],
    after: "eBay: Used may show wear but works; For parts or not working doesn't. Report a missing item within 30 days of its estimated delivery, and ask to return a faulty or not-as-described one within 30 days, even if the seller says no returns. Ask which BIOS the board has: ASRock's B450 boards needed updates for Ryzen 5000, and ASUS says without one it might not start. Corsair's warranty covers only the first buyer; Seasonic's passes on with the first buyer's receipt and the labels intact (bought since September 2012).",
    sources: [s.corsairSodimm, s.amd5600, s.amd5600g, s.ebayGuarantee, s.ebayPayments, s.ebayOutside, s.ebayReturns, s.ebayConditions, s.ebayContact, s.asrockG, s.asusEdge, s.msiB450, s.seasonicWarranty, s.corsairWarranty],
  },
  {
    id: "arrival",
    number: 8,
    title: "Testing on arrival",
    about: "The least that runs first, then each part tested and marked as yours.",
    start: built(
      [corsair4000d("owned"), msiB450("tray", "bought"), ryzen5600g("socket", "bought"), hyper212("cooler", "owned"), furyStick("mem1", "dimm-a2", "bought"), furyStick("mem2", "dimm-b2", "bought"), sn770("m2-1", "bought"), a550("psu-bay", "owned"), p12("fan1", "fan-rear-1", "owned")],
      [...corePlugs, ["cpu-fan", "cool1", "board1.cpu-fan"], ["fan", "fan1", "board1.sys-fan-1"], ["monitor", "monitor", "board1.video"]],
    ),
    steps: [
      {
        id: "least",
        say: "Start with the least that runs: CPU, cooler, one stick in A2, power supply, and the monitor on the board (ASUS, MSI). Take out the second stick and the drive. It should then get as far as looking for a boot drive.",
        hint: "Move the stick in B2 and the M.2 drive back onto the bench.",
        points: [{ part: "mem2" }, { part: "disk1" }],
        done: (seen) => seen.run.stopped?.id === "drive" && ofKind(seen, "memory").filter((kit) => kit.at !== null).map((kit) => kit.at).join(",") === "dimm-a2",
      },
      {
        id: "memory",
        say: "MemTest86 runs from its own USB stick with no operating system; making the stick wipes it, and its default run is 4 passes (PassMark, Corsair). Test one stick at a time. When both pass, fit the second in B2 and mark both sticks owned.",
        hint: "The stick back in DIMM B2, then select each stick and choose Own it.",
        points: [{ part: "mem2" }, { place: "dimm-b2" }],
        done: (seen) => {
          const sticks = ofKind(seen, "memory");
          return sticks.reduce((sum, kit) => sum + (kit.at === null ? 0 : (kit.facts.sticks ?? 1)), 0) >= 2 && fits(seen, "memory-slots") && sticks.every((kit) => kit.have === "owned");
        },
      },
      {
        id: "rest",
        say: "Drive: smartctl -H gives its own health verdict, and on Windows CrystalDiskInfo shows Good, Caution or Bad. CPU: Prime95's stress test with its defaults. Fit the drive back, turn it on, and mark every part that passed owned.",
        hint: "The M.2 drive back in M.2 slot 1, then Own it for the CPU, the board and the drive.",
        points: [{ part: "disk1" }, { part: "cpu1" }, { part: "board1" }],
        done: (seen) => seen.run.through && seen.build.parts.every((one) => one.have === "owned"),
      },
    ],
    after: "Do it all inside eBay's 30 days, and write down what each test showed, with photos, in case you need a return. At home a power supply can only be checked coarsely, by the PC starting and running these tests: nothing here measures how steady its output is, and the studio doesn't suggest testing a loose one by bridging its 24-pin plug. OCCT has graphics card tests, but no test a card maker endorses was found.",
    sources: [s.asusNoBoot, s.msiNoBoot, s.msiDram, s.kingstonFaq, s.msiB450, s.memtest, s.corsairRam, s.smartctl, s.crystal, s.prime95, s.occt, s.seatools, s.ebayGuarantee, s.ebayReturns, s.seasonicProtect],
  },
  {
    id: "coding-pc",
    number: 9,
    title: "Build a coding PC",
    about: "Every part on the bench: build it in the guide's order, with room for 64 GB.",
    start: built([corsair4000d(), msiB550(null), ryzen5600g(null), hyper212(null), vengeance("mem1", null), sn770(null), a550(null), p12("fan1", null)], [], false),
    steps: [
      {
        id: "core",
        say: "Build the core on the board's box, off the carpet, after touching bare metal (Gigabyte, AMD): the CPU in the socket, the cooler on it with its fan in CPU_FAN, the memory kit at A2, and the M.2 drive in its slot.",
        hint: "Fitting parts to the board works with the board still on the bench.",
        points: [{ place: "socket" }, { place: "dimm-a2" }, { place: "m2-1" }],
        done: (seen) => at(seen, "cpu", "socket") && at(seen, "cooler", "cooler") && seen.build.plugs.some((plug) => plug.kind === "cpu-fan" && plug.to === `${boardId(seen)}.cpu-fan`) && memoryAtA2(seen) && ofKind(seen, "storage").some((drive) => drive.at !== null && drive.at.startsWith("m2-")),
      },
      {
        id: "case",
        say: "Into the case: standoffs only under the board's holes (an ASRock notice warns a stray one can short it), the board on them, then the power supply. Plug in the 24-pin and the 8-pin CPU cable.",
        hint: "Tap the case's tray for the standoffs, move the board onto it, the power supply into its bay, then the two cables.",
        points: [{ part: "board1" }, { part: "psu1" }],
        done: (seen) => seen.build.standoffs && at(seen, "board", "tray") && at(seen, "psu", "psu-bay") && plugged(seen, `${boardId(seen)}.atx24`) && plugged(seen, `${boardId(seen)}.eps-1`),
      },
      {
        id: "on",
        say: "Last the small leads: the case's front panel wires on the pins the manual gives, the rear fan, and the monitor into the board, since the 5600G has graphics. Check the list in the build guide, then turn it on.",
        hint: "The fan onto the rear mount; cables for the front panel, the fan and the monitor.",
        points: [{ part: "fan1" }, { place: "fan-rear-1" }],
        done: (seen) => seen.run.through,
      },
    ],
    after: "Two of the four slots are free. For 64 GB, one 2 × 32 GB kit in A2 and B2 leaves them free; filling all four works, but AMD's Ryzen 5 5600F page rates four sticks slower than two, and Kingston says a second kit, two sticks a channel, often costs speed. The build guide has the order, the checks before switching on, and what to do when nothing happens.",
    sources: codingGuide.sources,
    guide: codingGuide,
  },
  {
    id: "home-server",
    number: 10,
    title: "Build a quiet home server",
    about: "A quiet case full of drives, no graphics card, and a CPU that needs graphics of its own.",
    start: built(
      [define7(), asrockB760("tray"), core12400f("socket"), pureRock("cooler"), vengeance("mem1", "dimm-a2"), sn770("m2-1"), ironWolf("disk2", null), ironWolf("disk3", null), a550("psu-bay"), p12("fan1", "fan-front-1")],
      [...corePlugs, ["cpu-fan", "cool1", "board1.cpu-fan"], ["fan", "fan1", "board1.sys-fan-1"]],
    ),
    steps: [
      {
        id: "graphics",
        say: "A server runs without a graphics card, so its CPU needs graphics of its own to set it up. Intel's F models have none, and won't start with the monitor on the board (Intel). Swap the i5-12400F for the i5-12400 and refit the cooler.",
        hint: "Remove the CPU, pick the 12400, fit it, then the cooler back on with its fan in CPU_FAN.",
        points: [{ part: "cpu1" }],
        done: (seen) => fits(seen, "display") && stageOk(seen, "fans") && at(seen, "cooler", "cooler"),
      },
      {
        id: "drives",
        say: "Fit both hard drives in 3.5-inch bays, each with a SATA data cable to the board and a SATA power cable from the power supply. Seagate's sheet gives a typical 1.8 A at 12 V for each one as it starts.",
        hint: "Bays 1 and 2, SATA ports 1 and 2, and two SATA power cables.",
        points: [{ part: "disk2" }, { part: "disk3" }],
        done: (seen) => hardDrives(seen).length >= 2 && hardDrives(seen).every((drive) => drive.at !== null && drive.at.startsWith("bay35-") && sataReady(seen, drive)),
      },
      {
        id: "on",
        say: "Plug the monitor into the board and turn it on. On a fresh build the BOOT light stays on until an operating system starts (Gigabyte). Then check each drive with smartctl before trusting it with data.",
        hint: "The monitor's cable into the board's video output.",
        points: [{ part: "board1" }],
        done: (seen) => seen.run.through,
      },
    ],
    after: "ECC memory corrects single-bit errors, but only when the CPU and the board both support it (Kingston); Intel's page for the 12400 doesn't list it, so this build uses ordinary DDR4. What a whole server draws at idle: no maker figure was found. The build guide covers the order, the checks and what to do when nothing happens.",
    sources: serverGuide.sources,
    guide: serverGuide,
  },
  {
    id: "graphics-card",
    number: 11,
    title: "Add a graphics card later",
    about: "The coding PC gets a graphics card: check it, fit it, power it, and move the monitor.",
    start: built(
      [...codingPc().parts, rtx4060(null)],
      [...corePlugs, ["cpu-fan", "cool1", "board1.cpu-fan"], ["fan", "fan1", "board1.sys-fan-1"], ["monitor", "monitor", "board1.video"]],
    ),
    steps: [
      {
        id: "fit",
        say: "Check before buying: length and thickness against the case, and power: ASUS recommends 550 W for this RTX 4060. Then, switched off and unplugged, fit it in the top PCIe x16 slot (Intel, ASUS).",
        hint: "Move the card onto the top PCIe x16 slot.",
        points: [{ part: "gpu1" }, { place: "pcie-1" }],
        done: (seen) => at(seen, "gpu", "pcie-1") && fits(seen, "gpu-length") && fits(seen, "gpu-thickness") && fits(seen, "power"),
      },
      {
        id: "power",
        say: "Push it in until the latch clicks and screw it to the case. Then plug a PCIe 8-pin cable from the power supply into the card, every pin seated (ASUS).",
        hint: "A PCIe power cable from the power supply to the card's power socket.",
        points: [{ part: "gpu1" }],
        done: (seen) => at(seen, "gpu", "pcie-1") && gpuPowered(seen),
      },
      {
        id: "monitor",
        say: "With a card fitted, the board's own outputs usually go unused: ASUS and MSI say plug the monitor into the card. Move it there and turn it on.",
        hint: "Unplug the monitor from the board and plug it into the card.",
        points: [{ part: "gpu1" }],
        done: (seen) => fits(seen, "display") && seen.run.through,
      },
    ],
    after: "Then install the graphics driver. NVIDIA gives the RTX 4060 115 W of graphics power and asks for a 550 W system. If it turns off in games, a protection in the power supply may have tripped (Seasonic). The build guide has the checks and what to do when nothing happens.",
    sources: graphicsGuide.sources,
    guide: graphicsGuide,
  },
];

export function seenOf(build: Build): Seen {
  return { build, checks: checkBuild(build), run: bootRun(build) };
}

export function lessonById(id: string): Lesson | null {
  return lessons.find((lesson) => lesson.id === id) ?? null;
}

export function stepNow(lesson: Lesson, seen: Seen, reached: number): number {
  const count = lesson.steps.length;
  const from = Number.isInteger(reached) ? Math.min(count, Math.max(0, reached)) : 0;
  const step = lesson.steps[from];
  if (step === undefined) return count;
  let passed = false;
  try {
    passed = step.done(seen);
  } catch {
    passed = false;
  }
  return passed ? from + 1 : from;
}
