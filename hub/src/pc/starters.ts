import { emptyBuild, type Build, type FactsOf, type Kind, type Part, type PartOf, type Plug, type PlugKind } from "./model.js";

export type Unknown = { rule: "bios" | "m2-sata" | "psu-size"; why: string };
export type Starter = { id: string; name: string; about: string; build: Build; unknowns: readonly Unknown[] };

function part<K extends Kind>(id: string, kind: K, ref: string, name: string, facts: FactsOf[K], at: string | null): PartOf<K> {
  return { id, kind, name, ref, guess: false, have: "need", paid: null, at, facts };
}

function plugs(list: readonly [PlugKind, string, string][]): Plug[] {
  return list.map(([kind, from, to], index) => ({ id: `c${index + 1}`, kind, from, to }));
}

const ryzen5600g = (at: string) => part("cpu1", "cpu", "7564da71-725e-4a56-9d79-d80377b7a92f", "AMD Ryzen 5 5600G", { socket: "AM4", family: "Ryzen 5000", cores: 6, threads: 12, watts: 88, graphics: true, memory: ["DDR4"], maxMemoryGb: 128, cooler: true }, at);
const ryzen5600 = (at: string) => part("cpu1", "cpu", "04984638-674b-4384-8866-a7b20d55f8b4", "AMD Ryzen 5 5600", { socket: "AM4", family: "Ryzen 5000", cores: 6, threads: 12, watts: 88, graphics: false, memory: ["DDR4"], maxMemoryGb: 128, cooler: true }, at);
const core12400 = (at: string) => part("cpu1", "cpu", "ff4b4766-4f58-4c17-915e-9881c50ed032", "Intel Core i5 12400", { socket: "LGA1700", family: "Core 12th gen", cores: 6, threads: 12, watts: 117, graphics: true, memory: ["DDR4", "DDR5"], maxMemoryGb: 128, cooler: true }, at);

const msiB550 = (at: string) =>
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

const gigabyteB760 = (at: string) =>
  part("board1", "board", "c70a83c9-7178-4af5-902f-27ac9d695fb4", "GIGABYTE B760 UD DS3H AC LGA1700 DDR4 ATX", {
    socket: "LGA1700",
    chipset: "B760",
    size: "ATX",
    memory: "DDR4",
    memorySlots: 4,
    maxMemoryGb: 128,
    m2: [
      { id: "m2-1", sizes: "2280/22110", pcie: true, sata: null, turnsOff: null },
      { id: "m2-2", sizes: "2280", pcie: true, sata: null, turnsOff: null },
    ],
    sata: 4,
    pcieX16: 1,
    cpuPower: ["8-pin"],
    video: true,
    cpuFan: 1,
    caseFans: 3,
    biosForCpu: null,
  }, at);

const asusB550 = (at: string) =>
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

const vengeance = (at: string) => part("mem1", "memory", "c6ddc5ed-8846-4bf5-bc53-606f85216f77", "Corsair Vengeance LPX 32GB (2x16GB) DDR4 3200 CL16 Black", { type: "DDR4", sticks: 2, gbEach: 16, mhz: 3200, laptop: false }, at);
const sn770 = (at: string) => part("disk1", "storage", "eebdf290-b1af-4432-ab43-e66b6afbe752", "Western Digital Black SN770 1TB SSD M.2-2280 PCIe 4.0 X4", { type: "ssd", form: "m2", m2Size: "2280", nvme: true, gb: 1000 }, at);
const evo970 = (at: string) => part("disk1", "storage", "0c9f0982-b9f0-48cd-8c3f-b33865cfe2ad", "SAMSUNG 970 EVO PLUS M.2 2280 1TB PCIe Gen 3.0 x4, NVMe 1.3", { type: "ssd", form: "m2", m2Size: "2280", nvme: true, gb: 1000 }, at);
const ironWolf = (id: string, at: string) => part(id, "storage", "ee69b71e-bfbf-4492-a11e-945388b8f2e9", "Seagate IronWolf NAS 4TB Internal Hard Drive", { type: "hdd", form: "3.5", m2Size: null, nvme: false, gb: 4000 }, at);
const hyper212 = (at: string) => part("cool1", "cooler", "2fa45cbb-7dce-433f-981f-2f46b1f5d61d", "Cooler Master Hyper 212 Black Air 152mm 42 CFM Black", { sockets: ["AM4", "AM5", "LGA1151", "LGA1200", "LGA1700", "LGA1851"], heightMm: 152, liquid: false, radiatorMm: null, fans: 1 }, at);
const pureRock = (at: string) => part("cool1", "cooler", "b909bf75-2e60-4211-943a-1ceafa78a223", "be quiet Pure Rock Slim 2 Air 135mm Black / Silver", { sockets: ["AM4", "AM5", "LGA1151", "LGA1200", "LGA1700", "LGA1851"], heightMm: 135, liquid: false, radiatorMm: null, fans: 1 }, at);
const ak400 = (at: string) => part("cool1", "cooler", "0ad3cfde-3bd7-4e45-9bff-cfce0f5512dd", "Deepcool AK400 AirCooler ZERO DARK PLUS Black", { sockets: ["AM4", "AM5", "LGA1151", "LGA1200", "LGA1700", "LGA1851"], heightMm: 155, liquid: false, radiatorMm: null, fans: 2 }, at);
const a550 = (at: string) => part("psu1", "psu", "5a1668b7-4339-4473-b693-560801373594", "MSI MAG A550BN Black 550W Non-Modular 80+ Bronze Certified", { watts: 550, form: "ATX", lengthMm: 140, eps: 1, pcie: 2, hpwr: 0, sata: 5, modular: "no" }, at);
const a650 = (at: string) => part("psu1", "psu", "c567736b-49b3-47c5-b355-22d7d11e5783", "MSI MAG A650BN Black ATX 650W Non-Modular 80+ Bronze", { watts: 650, form: "ATX", lengthMm: 140, eps: 1, pcie: 2, hpwr: 0, sata: 5, modular: "no" }, at);
const corsair4000d = () => part("case1", "case", "090334a6-3c7c-42e6-9b7c-901b9781f7cd", "Corsair 4000D Airflow ATX Mid Tower Black Tempered Glass", { boards: ["E-ATX", "ATX", "Micro ATX", "Mini-ITX"], gpuMm: 360, coolerMm: 170, psuMm: 220, psuForms: ["ATX"], bays35: 2, bays25: 4, slots: 7, fans: null }, null);
const defineR5 = () => part("case1", "case", "b0c7c617-5cd4-45ba-9e42-5cac92a0462e", "Fractal Design Define R5 ATX Mid Tower Black", { boards: ["ATX", "Micro ATX", "Mini-ITX"], gpuMm: 440, coolerMm: 180, psuMm: null, psuForms: null, bays35: 8, bays25: 2, slots: 7, fans: null }, null);
const rx6600 = (at: string) => part("gpu1", "gpu", "2e251feb-b38f-46f3-9cff-1c7adb286e7c", "Sapphire PULSE Radeon RX 6600 8GB GDDR6", { lengthMm: 193, slots: 2, watts: 140, power: { six: 0, eight: 1, hpwr: 0 }, outputs: 4 }, at);
const p12 = (at: string) => part("fan1", "fan", "58b2a6c2-949f-4b6a-ae17-be43bf9e7e4e", "ARCTIC P12 Pro 120mm Black PWM", { mm: 120, pwm: true, count: 1 }, at);

function built(parts: Part[], list: readonly [PlugKind, string, string][]): Build {
  return { v: 1, parts, plugs: plugs(list), standoffs: true, budget: null };
}

const looks: Readonly<Record<"bios" | "m2" | "psu", Unknown>> = {
  bios: { rule: "bios", why: "Whether the board's BIOS already runs the CPU: ask the seller which BIOS it has, and check it against the board maker's CPU support list." },
  m2: { rule: "m2-sata", why: "Whether the M.2 drive turns off a SATA port or slot in use: the parts list doesn't say, so look in the board's manual." },
  psu: { rule: "psu-size", why: "Whether the power supply fits: the parts list doesn't give the case's longest power supply, so check the case maker's page." },
};

export const starters: readonly Starter[] = [
  {
    id: "coding",
    name: "Coding PC",
    about: "Ryzen 5 5600G with its own graphics, 32 GB of DDR4 in two of four slots, so 64 GB is two more sticks.",
    build: built(
      [corsair4000d(), msiB550("tray"), ryzen5600g("socket"), hyper212("cooler"), vengeance("dimm-a2"), sn770("m2-1"), a550("psu-bay"), p12("fan-rear-1")],
      [
        ["atx24", "psu1", "board1.atx24"],
        ["eps", "psu1", "board1.eps-1"],
        ["cpu-fan", "cool1", "board1.cpu-fan"],
        ["fan", "fan1", "board1.sys-fan-1"],
        ["front-panel", "case1", "board1.front-panel"],
        ["monitor", "monitor", "board1.video"],
      ],
    ),
    unknowns: [looks.bios],
  },
  {
    id: "server",
    name: "Quiet home server",
    about: "Core i5-12400 with its own graphics, two 4 TB hard drives in a quiet case with eight 3.5-inch bays.",
    build: built(
      [defineR5(), gigabyteB760("tray"), core12400("socket"), pureRock("cooler"), vengeance("dimm-a2"), evo970("m2-1"), ironWolf("disk2", "bay35-1"), ironWolf("disk3", "bay35-2"), a550("psu-bay"), p12("fan-front-1")],
      [
        ["atx24", "psu1", "board1.atx24"],
        ["eps", "psu1", "board1.eps-1"],
        ["cpu-fan", "cool1", "board1.cpu-fan"],
        ["fan", "fan1", "board1.sys-fan-1"],
        ["front-panel", "case1", "board1.front-panel"],
        ["sata-data", "disk2", "board1.sata-1"],
        ["sata-data", "disk3", "board1.sata-2"],
        ["sata-power", "psu1", "disk2.power"],
        ["sata-power", "psu1", "disk3.power"],
        ["monitor", "monitor", "board1.video"],
      ],
    ),
    unknowns: [looks.bios, looks.m2, looks.psu],
  },
  {
    id: "graphics",
    name: "PC with a graphics card",
    about: "Ryzen 5 5600 and a Radeon RX 6600 on a 650 W power supply, 32 GB of DDR4.",
    build: built(
      [corsair4000d(), asusB550("tray"), ryzen5600("socket"), ak400("cooler"), vengeance("dimm-a2"), sn770("m2-1"), rx6600("pcie-1"), a650("psu-bay"), p12("fan-rear-1")],
      [
        ["atx24", "psu1", "board1.atx24"],
        ["eps", "psu1", "board1.eps-1"],
        ["pcie", "psu1", "gpu1.power-1"],
        ["cpu-fan", "cool1", "board1.cpu-fan"],
        ["fan", "fan1", "board1.sys-fan-1"],
        ["front-panel", "case1", "board1.front-panel"],
        ["monitor", "monitor", "gpu1.video"],
      ],
    ),
    unknowns: [looks.bios, looks.m2],
  },
];

export const emptyCase: Starter = { id: "empty", name: "Empty case", about: "Nothing fitted: pick a case first, then the parts.", build: emptyBuild(), unknowns: [] };
