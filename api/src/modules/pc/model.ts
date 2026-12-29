export const buildVersion = 1;

export const limits: { parts: 24; plugs: 40; jsonBytes: 32768; name: 60; buildName: 40; pence: 10000000; ops: 20 } = {
  parts: 24,
  plugs: 40,
  jsonBytes: 32768,
  name: 60,
  buildName: 40,
  pence: 10000000,
  ops: 20,
};

export type Kind = "cpu" | "cooler" | "board" | "memory" | "gpu" | "storage" | "psu" | "case" | "fan";
export type Socket = string;
export type BoardSize = "E-ATX" | "ATX" | "Micro ATX" | "Mini-ITX";
export type MemType = "DDR4" | "DDR5";
export type Have = "need" | "owned" | "bought";

export type CpuFacts = { socket: Socket | null; family: string | null; cores: number | null; threads: number | null; watts: number | null; graphics: boolean | null; memory: MemType[] | null; maxMemoryGb: number | null; cooler: boolean | null };
export type CoolerFacts = { sockets: Socket[] | null; heightMm: number | null; liquid: boolean | null; radiatorMm: number | null; fans: number | null };
export type M2Slot = { id: string; sizes: string | null; pcie: boolean | null; sata: boolean | null; turnsOff: string[] | null };
export type BoardFacts = { socket: Socket | null; chipset: string | null; size: BoardSize | null; memory: MemType | null; memorySlots: number | null; maxMemoryGb: number | null; m2: M2Slot[] | null; sata: number | null; pcieX16: number | null; cpuPower: string[] | null; video: boolean | null; cpuFan: number | null; caseFans: number | null; biosForCpu: boolean | null };
export type MemoryFacts = { type: MemType | null; sticks: number | null; gbEach: number | null; mhz: number | null; laptop: boolean | null };
export type GpuPower = { six: number; eight: number; hpwr: number };
export type GpuFacts = { lengthMm: number | null; slots: number | null; watts: number | null; power: GpuPower | null; outputs: number | null };
export type StorageFacts = { type: "ssd" | "hdd" | null; form: "m2" | "2.5" | "3.5" | null; m2Size: string | null; nvme: boolean | null; gb: number | null };
export type PsuFacts = { watts: number | null; form: string | null; lengthMm: number | null; eps: number | null; pcie: number | null; hpwr: number | null; sata: number | null; modular: "full" | "semi" | "no" | null };
export type CaseFacts = { boards: BoardSize[] | null; gpuMm: number | null; coolerMm: number | null; psuMm: number | null; psuForms: string[] | null; bays35: number | null; bays25: number | null; slots: number | null; fans: number | null };
export type FanFacts = { mm: number | null; pwm: boolean | null; count: number | null };

export type FactsOf = { cpu: CpuFacts; cooler: CoolerFacts; board: BoardFacts; memory: MemoryFacts; gpu: GpuFacts; storage: StorageFacts; psu: PsuFacts; case: CaseFacts; fan: FanFacts };
export type Facts = FactsOf[Kind];

export type PartOf<K extends Kind> = { id: string; kind: K; name: string; ref: string | null; guess: boolean; have: Have; paid: number | null; at: string | null; facts: FactsOf[K] };
export type Part = { [K in Kind]: PartOf<K> }[Kind];

export type PlugKind = "atx24" | "eps" | "pcie" | "sata-power" | "sata-data" | "cpu-fan" | "fan" | "front-panel" | "monitor";
export type Plug = { id: string; kind: PlugKind; from: string; to: string };
export type Build = { v: 1; parts: Part[]; plugs: Plug[]; standoffs: boolean; budget: number | null };

export type PlaceKind = "tray" | "socket" | "cooler" | "dimm" | "pcie" | "m2" | "psu-bay" | "bay35" | "bay25" | "fan";
export type Place = { id: string; kind: PlaceKind; holds: Kind; assumed: boolean };
export type SocketSpot = { id: string; part: string; socket: string; wants: PlugKind; pin: string | null; assumed: boolean };

export const kinds: readonly Kind[] = ["cpu", "cooler", "board", "memory", "gpu", "storage", "psu", "case", "fan"];
export const prefixes: Readonly<Record<Kind, string>> = { cpu: "cpu", cooler: "cool", board: "board", memory: "mem", gpu: "gpu", storage: "disk", psu: "psu", case: "case", fan: "fan" };
export const onlyOne: readonly Kind[] = ["cpu", "cooler", "board", "psu", "case"];
export const boardSizes: readonly BoardSize[] = ["E-ATX", "ATX", "Micro ATX", "Mini-ITX"];
export const memTypes: readonly MemType[] = ["DDR4", "DDR5"];
export const haves: readonly Have[] = ["need", "owned", "bought"];
export const psuForms: readonly string[] = ["ATX", "SFX", "SFX-L", "TFX", "Flex ATX"];
export const plugKinds: readonly PlugKind[] = ["atx24", "eps", "pcie", "sata-power", "sata-data", "cpu-fan", "fan", "front-panel", "monitor"];
export const cpuPowerPins: readonly string[] = ["4-pin", "8-pin"];
export const families: readonly string[] = [
  "A-series AM4",
  "Athlon with Radeon",
  "Ryzen 1000",
  "Ryzen 2000 with Radeon",
  "Ryzen 2000",
  "Ryzen 3000 with Radeon",
  "Ryzen 3000",
  "Ryzen 4000",
  "Ryzen 5000",
  "Ryzen 7000",
  "Ryzen 8000",
  "Ryzen 9000",
  "EPYC 4004",
  "Core 6th gen",
  "Core 7th gen",
  "Core 8th gen",
  "Core 9th gen",
  "Core 10th gen",
  "Core 11th gen",
  "Core 12th gen",
  "Core 13th gen",
  "Core 14th gen",
  "Core Ultra 200S",
  "Core Ultra 200S Plus",
  "Skylake Pentium or Celeron",
  "Kaby Lake Pentium or Celeron",
  "Coffee Lake Pentium or Celeron",
  "Comet Lake Pentium or Celeron",
  "Alder Lake Pentium or Celeron",
  "Intel Processor 300",
  "Xeon",
];
export const usual = { dimmBig: 4, dimmSmall: 2, pcieX16: 1, m2: 2, sata: 4, caseFans: 2, bays35: 2, bays25: 2, eps: 1, gpuPower: 1 } as const;

export const kindNames: Readonly<Record<Kind, string>> = { cpu: "CPU", cooler: "CPU cooler", board: "motherboard", memory: "memory", gpu: "graphics card", storage: "drive", psu: "power supply", case: "case", fan: "case fan" };

export const factNames: Readonly<Record<string, string>> = {
  socket: "socket",
  family: "family",
  cores: "cores",
  threads: "threads",
  watts: "power",
  graphics: "built-in graphics",
  memory: "memory type",
  maxMemoryGb: "most memory",
  cooler: "box cooler",
  sockets: "sockets",
  heightMm: "height",
  liquid: "liquid cooling",
  radiatorMm: "radiator size",
  fans: "fans",
  chipset: "chipset",
  size: "size",
  memorySlots: "memory slots",
  m2: "M.2 slots",
  sata: "SATA ports",
  pcieX16: "PCIe x16 slots",
  cpuPower: "CPU power sockets",
  video: "video outputs",
  cpuFan: "CPU fan headers",
  caseFans: "system fan headers",
  biosForCpu: "BIOS ready for the CPU",
  type: "type",
  sticks: "sticks",
  gbEach: "size of each stick",
  mhz: "speed",
  laptop: "laptop memory",
  lengthMm: "length",
  slots: "slots",
  power: "power sockets",
  outputs: "outputs",
  form: "form",
  m2Size: "M.2 size",
  nvme: "NVMe",
  gb: "capacity",
  eps: "EPS cables",
  pcie: "PCIe cables",
  hpwr: "16-pin cables",
  modular: "modular cables",
  boards: "board sizes",
  gpuMm: "longest graphics card",
  coolerMm: "tallest CPU cooler",
  psuMm: "longest power supply",
  psuForms: "power supply forms",
  bays35: "3.5-inch bays",
  bays25: "2.5-inch bays",
  mm: "size",
  pwm: "PWM",
  count: "count",
};

type Spec =
  | { type: "whole"; least: number; most: number; only?: readonly number[]; unit?: string }
  | { type: "number"; least: number; most: number; unit?: string }
  | { type: "yes" }
  | { type: "socket" }
  | { type: "sockets" }
  | { type: "chipset" }
  | { type: "choice"; from: readonly string[] }
  | { type: "choices"; from: readonly string[] }
  | { type: "m2" }
  | { type: "m2Size" }
  | { type: "gpuPower" }
  | { type: "cpuPower" };

export const factSpecs: Readonly<Record<Kind, Readonly<Record<string, Spec>>>> = {
  cpu: {
    socket: { type: "socket" },
    family: { type: "choice", from: families },
    cores: { type: "whole", least: 1, most: 256 },
    threads: { type: "whole", least: 1, most: 512 },
    watts: { type: "number", least: 1, most: 1000, unit: "W" },
    graphics: { type: "yes" },
    memory: { type: "choices", from: memTypes },
    maxMemoryGb: { type: "whole", least: 1, most: 16384, unit: "GB" },
    cooler: { type: "yes" },
  },
  cooler: {
    sockets: { type: "sockets" },
    heightMm: { type: "number", least: 1, most: 300, unit: "mm" },
    liquid: { type: "yes" },
    radiatorMm: { type: "whole", least: 40, most: 560, unit: "mm" },
    fans: { type: "whole", least: 0, most: 12 },
  },
  board: {
    socket: { type: "socket" },
    chipset: { type: "chipset" },
    size: { type: "choice", from: boardSizes },
    memory: { type: "choice", from: memTypes },
    memorySlots: { type: "whole", least: 2, most: 4, only: [2, 4] },
    maxMemoryGb: { type: "whole", least: 1, most: 16384, unit: "GB" },
    m2: { type: "m2" },
    sata: { type: "whole", least: 0, most: 16 },
    pcieX16: { type: "whole", least: 0, most: 8 },
    cpuPower: { type: "cpuPower" },
    video: { type: "yes" },
    cpuFan: { type: "whole", least: 0, most: 4 },
    caseFans: { type: "whole", least: 0, most: 12 },
    biosForCpu: { type: "yes" },
  },
  memory: {
    type: { type: "choice", from: memTypes },
    sticks: { type: "whole", least: 1, most: 16 },
    gbEach: { type: "whole", least: 1, most: 512, unit: "GB" },
    mhz: { type: "whole", least: 100, most: 20000, unit: "MHz" },
    laptop: { type: "yes" },
  },
  gpu: {
    lengthMm: { type: "number", least: 30, most: 700, unit: "mm" },
    slots: { type: "number", least: 1, most: 6 },
    watts: { type: "number", least: 1, most: 2000, unit: "W" },
    power: { type: "gpuPower" },
    outputs: { type: "whole", least: 0, most: 12 },
  },
  storage: {
    type: { type: "choice", from: ["ssd", "hdd"] },
    form: { type: "choice", from: ["m2", "2.5", "3.5"] },
    m2Size: { type: "m2Size" },
    nvme: { type: "yes" },
    gb: { type: "whole", least: 1, most: 1000000, unit: "GB" },
  },
  psu: {
    watts: { type: "whole", least: 100, most: 3000, unit: "W" },
    form: { type: "choice", from: psuForms },
    lengthMm: { type: "number", least: 50, most: 400, unit: "mm" },
    eps: { type: "whole", least: 0, most: 4 },
    pcie: { type: "whole", least: 0, most: 16 },
    hpwr: { type: "whole", least: 0, most: 4 },
    sata: { type: "whole", least: 0, most: 24 },
    modular: { type: "choice", from: ["full", "semi", "no"] },
  },
  case: {
    boards: { type: "choices", from: boardSizes },
    gpuMm: { type: "number", least: 30, most: 800, unit: "mm" },
    coolerMm: { type: "number", least: 20, most: 300, unit: "mm" },
    psuMm: { type: "number", least: 50, most: 500, unit: "mm" },
    psuForms: { type: "choices", from: psuForms },
    bays35: { type: "whole", least: 0, most: 16 },
    bays25: { type: "whole", least: 0, most: 16 },
    slots: { type: "whole", least: 0, most: 12 },
    fans: { type: "whole", least: 0, most: 12 },
  },
  fan: {
    mm: { type: "whole", least: 20, most: 250, unit: "mm" },
    pwm: { type: "yes" },
    count: { type: "whole", least: 1, most: 9 },
  },
};

const socketPattern = /^(AM[1-9]\+?|FM[12]\+?|LGA[0-9]{3,4}(-[0-9])?|sTRX4|sTR5|sWRX8|TR4|SP[3-6])$/;
const chipsetPattern = /^[A-Z]{1,3}[0-9]{2,3}[A-Z]?$/;
const m2SizePattern = /^22(30|42|60|80|110)$/;
const m2SizesPattern = /^22(30|42|60|80|110)(\/22(30|42|60|80|110)){0,4}$/;
const m2IdPattern = /^m2-[1-8]$/;
const turnsOffPattern = /^(sata-[1-9][0-9]?|pcie-[1-8])$/;
const refPattern = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,95}$/;
const partIdPattern = /^([a-z]{3,5})([1-9][0-9]?)$/;
const plugIdPattern = /^c[1-9][0-9]?$/;
export const namePattern = /^[A-Za-z0-9][A-Za-z0-9 .,:+&()'/_×-]*$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function oddKey(value: Record<string, unknown>, allowed: readonly string[]): string | null {
  for (const key of Object.keys(value)) if (!allowed.includes(key)) return key;
  return null;
}

function missingKey(value: Record<string, unknown>, wanted: readonly string[]): string | null {
  for (const key of wanted) if (!Object.hasOwn(value, key)) return key;
  return null;
}

function jsonBytes(text: string): number {
  let bytes = 0;
  for (const character of text) {
    const point = character.codePointAt(0) as number;
    bytes += point < 0x80 ? 1 : point < 0x800 ? 2 : point < 0x10000 ? 3 : 4;
  }
  return bytes;
}

function isWhole(value: unknown, least: number, most: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= least && value <= most;
}

export function readName(value: unknown, most: number = limits.name): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim().replace(/ {2,}/g, " ");
  return text.length >= 1 && text.length <= most && namePattern.test(text) ? text : null;
}

export function socketOf(text: unknown): Socket | null {
  if (typeof text !== "string") return null;
  const squeezed = text.replace(/^\s*socket\s*/i, "").replace(/\s+/g, "");
  const named = ["sTRX4", "sTR5", "sWRX8", "TR4"].find((one) => one.toLowerCase() === squeezed.toLowerCase()) ?? squeezed.toUpperCase();
  return socketPattern.test(named) ? named : null;
}

export function nullFacts<K extends Kind>(kind: K): FactsOf[K] {
  const facts: Record<string, null> = {};
  for (const key of Object.keys(factSpecs[kind])) facts[key] = null;
  return facts as FactsOf[K];
}

function listProblem(value: unknown, most: number, check: (one: unknown) => boolean): boolean {
  if (!Array.isArray(value) || value.length > most) return true;
  if (new Set(value as unknown[]).size !== value.length) return true;
  return !(value as unknown[]).every(check);
}

function m2Problem(value: unknown): string | null {
  if (!Array.isArray(value) || value.length > 8) return "has to be a list of at most 8 slots";
  const slots = value as unknown[];
  for (const [index, raw] of slots.entries()) {
    if (!isRecord(raw)) return "has to be a list of slots";
    const odd = oddKey(raw, ["id", "sizes", "pcie", "sata", "turnsOff"]) ?? missingKey(raw, ["id", "sizes", "pcie", "sata", "turnsOff"]);
    if (odd !== null) return `has a slot that can't have "${odd}" in it, or is missing it`;
    if (raw.id !== `m2-${index + 1}` || !m2IdPattern.test(raw.id)) return "has to name its slots m2-1, m2-2 and on, in order";
    if (raw.sizes !== null && (typeof raw.sizes !== "string" || !m2SizesPattern.test(raw.sizes))) return `has a slot whose sizes aren't like "2242/2260/2280"`;
    if (raw.pcie !== null && typeof raw.pcie !== "boolean") return "has a slot whose pcie isn't true, false or null";
    if (raw.sata !== null && typeof raw.sata !== "boolean") return "has a slot whose sata isn't true, false or null";
    if (raw.turnsOff !== null && listProblem(raw.turnsOff, 8, (one) => typeof one === "string" && turnsOffPattern.test(one))) return "has a slot whose turnsOff isn't null or a list of different ports like sata-5 or pcie-2";
  }
  return null;
}

function factProblem(spec: Spec, value: unknown): string | null {
  if (value === null) return null;
  if (spec.type === "whole") {
    if (!isWhole(value, spec.least, spec.most)) return `has to be a whole number from ${spec.least} to ${spec.most}, or null`;
    if (spec.only !== undefined && !spec.only.includes(value)) return `has to be ${spec.only.join(" or ")}, or null`;
    return null;
  }
  if (spec.type === "number") return typeof value === "number" && Number.isFinite(value) && value >= spec.least && value <= spec.most ? null : `has to be a number from ${spec.least} to ${spec.most}, or null`;
  if (spec.type === "yes") return typeof value === "boolean" ? null : "has to be true, false or null";
  if (spec.type === "socket") return typeof value === "string" && socketPattern.test(value) ? null : `has to be a socket like "AM4" or "LGA1700", or null`;
  if (spec.type === "sockets") return listProblem(value, 24, (one) => typeof one === "string" && socketPattern.test(one)) ? `has to be a list of different sockets like "AM4", or null` : null;
  if (spec.type === "chipset") return typeof value === "string" && chipsetPattern.test(value) ? null : `has to be a chipset like "B450", or null`;
  if (spec.type === "choice") return typeof value === "string" && spec.from.includes(value) ? null : spec.from.length > 6 ? `has to be one of the ${spec.from.length} the studio knows, like "${spec.from[9] ?? spec.from[0]}", or null` : `has to be one of ${spec.from.map((one) => `"${one}"`).join(", ")}, or null`;
  if (spec.type === "choices") return listProblem(value, spec.from.length, (one) => typeof one === "string" && spec.from.includes(one)) ? `has to be a list of different ones from ${spec.from.map((one) => `"${one}"`).join(", ")}, or null` : null;
  if (spec.type === "m2Size") return typeof value === "string" && m2SizePattern.test(value) ? null : `has to be an M.2 size like "2280", or null`;
  if (spec.type === "m2") return m2Problem(value);
  if (spec.type === "cpuPower") return Array.isArray(value) && value.length >= 1 && value.length <= 3 && value.every((one) => typeof one === "string" && cpuPowerPins.includes(one)) ? null : `has to be a list of 1 to 3 of "8-pin" and "4-pin", or null`;
  if (!isRecord(value) || Object.keys(value).sort().join(",") !== "eight,hpwr,six") return "has to be { six, eight, hpwr }, or null";
  for (const key of ["six", "eight", "hpwr"]) if (!isWhole(value[key], 0, 4)) return `has to have ${key} as a whole number from 0 to 4`;
  return null;
}

function readFacts(kind: Kind, id: string, value: unknown): { facts: Facts } | { problem: string } {
  if (!isRecord(value)) return { problem: `Part ${id}'s facts have to be an object.` };
  const specs = factSpecs[kind];
  const wanted = Object.keys(specs);
  const odd = oddKey(value, wanted);
  if (odd !== null) return { problem: `${capital(kindNames[kind])} facts can't have "${odd.slice(0, 20)}" in them (part ${id}).` };
  const missing = missingKey(value, wanted);
  if (missing !== null) return { problem: `Part ${id}'s facts need "${missing}" (null if it isn't known).` };
  const facts: Record<string, unknown> = {};
  for (const key of wanted) {
    const problem = factProblem(specs[key] as Spec, value[key]);
    if (problem !== null) return { problem: `Part ${id}'s ${key} ${problem}.` };
    const fact = value[key];
    facts[key] = Array.isArray(fact) ? (fact as unknown[]).map((one) => (isRecord(one) ? { ...one, turnsOff: Array.isArray(one.turnsOff) ? [...(one.turnsOff as string[])] : null } : one)) : isRecord(fact) ? { ...fact } : fact;
  }
  return { facts: facts as Facts };
}

function capital(text: string): string {
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
}

function firstOf<K extends Kind>(build: { parts: readonly Part[] }, kind: K): PartOf<K> | null {
  return (build.parts.find((part) => part.kind === kind) as PartOf<K> | undefined) ?? null;
}

export function dimmsOf(slots: number): string[] {
  return slots === 2 ? ["dimm-a1", "dimm-b1"] : ["dimm-a1", "dimm-a2", "dimm-b1", "dimm-b2"];
}

export function placesOf(build: { parts: readonly Part[] }): Place[] {
  const places: Place[] = [];
  const board = firstOf(build, "board");
  const box = firstOf(build, "case");
  if (box !== null) places.push({ id: "tray", kind: "tray", holds: "board", assumed: false });
  if (board !== null) {
    const facts = board.facts;
    places.push({ id: "socket", kind: "socket", holds: "cpu", assumed: false });
    places.push({ id: "cooler", kind: "cooler", holds: "cooler", assumed: false });
    const slots = facts.memorySlots ?? (facts.size === "Mini-ITX" ? usual.dimmSmall : usual.dimmBig);
    for (const id of dimmsOf(slots)) places.push({ id, kind: "dimm", holds: "memory", assumed: facts.memorySlots === null });
    const x16 = facts.pcieX16 ?? usual.pcieX16;
    for (let n = 1; n <= x16; n += 1) places.push({ id: `pcie-${n}`, kind: "pcie", holds: "gpu", assumed: facts.pcieX16 === null });
    const m2 = facts.m2 === null ? Array.from({ length: usual.m2 }, (_, index) => `m2-${index + 1}`) : facts.m2.map((slot) => slot.id);
    for (const id of m2) places.push({ id, kind: "m2", holds: "storage", assumed: facts.m2 === null });
  }
  if (box !== null) {
    const facts = box.facts;
    places.push({ id: "psu-bay", kind: "psu-bay", holds: "psu", assumed: false });
    for (let n = 1; n <= (facts.bays35 ?? usual.bays35); n += 1) places.push({ id: `bay35-${n}`, kind: "bay35", holds: "storage", assumed: facts.bays35 === null });
    for (let n = 1; n <= (facts.bays25 ?? usual.bays25); n += 1) places.push({ id: `bay25-${n}`, kind: "bay25", holds: "storage", assumed: facts.bays25 === null });
    for (const id of ["fan-front-1", "fan-front-2", "fan-front-3", "fan-rear-1", "fan-top-1", "fan-top-2"]) places.push({ id, kind: "fan", holds: "fan", assumed: true });
  }
  return places;
}

export function spotsOf(build: { parts: readonly Part[] }, part: Part): { spots: string[] } | { problem: string } {
  if (part.at === null) return { spots: [] };
  const at = part.at;
  if (part.kind === "memory") {
    const sticks = part.facts.sticks ?? 1;
    if (sticks === 1) return { spots: [at] };
    const dimms = placesOf(build).filter((place) => place.kind === "dimm").map((place) => place.id);
    if (sticks === 2) {
      const match = /^dimm-a([12])$/.exec(at);
      if (match === null) return { problem: `${part.id} holds 2 sticks, so fit it at a DIMM A slot: the second stick goes in the B slot with the same number.` };
      return { spots: [at, `dimm-b${match[1]}`] };
    }
    if (sticks === 4) {
      if (dimms.length < 4) return { problem: `${part.id} holds 4 sticks and the board has only ${dimms.length} memory slots.` };
      if (at !== "dimm-a1") return { problem: `${part.id} holds 4 sticks, so fit it at DIMM A1: they fill all four slots.` };
      return { spots: ["dimm-a1", "dimm-b1", "dimm-a2", "dimm-b2"] };
    }
    return { problem: `${part.id} holds ${sticks} sticks: the studio fits kits of 1, 2 or 4.` };
  }
  if (part.kind === "fan") {
    const count = part.facts.count ?? 1;
    const match = /^(fan-[a-z]+-)([1-9])$/.exec(at);
    if (count === 1 || match === null) return { spots: [at] };
    const spots = Array.from({ length: count }, (_, index) => `${match[1]}${Number(match[2]) + index}`);
    const ids = new Set(placesOf(build).map((place) => place.id));
    if (!spots.every((spot) => ids.has(spot))) return { problem: `${part.id} is a pack of ${count} fans and there aren't ${count} mounts in a row from ${placeWords(at)}.` };
    return { spots };
  }
  return { spots: [at] };
}

function storageSockets(facts: StorageFacts): { sockets: boolean; assumed: boolean } {
  if (facts.form === "m2") return { sockets: false, assumed: false };
  if (facts.form === "2.5" || facts.form === "3.5") return { sockets: true, assumed: false };
  if (facts.m2Size !== null || facts.nvme === true) return { sockets: false, assumed: true };
  return { sockets: true, assumed: true };
}

export function socketsOf(build: { parts: readonly Part[] }): SocketSpot[] {
  const spots: SocketSpot[] = [];
  const add = (part: string, socket: string, wants: PlugKind, pin: string | null, assumed: boolean) => void spots.push({ id: `${part}.${socket}`, part, socket, wants, pin, assumed });
  for (const part of build.parts) {
    if (part.kind === "board") {
      const facts = part.facts;
      add(part.id, "atx24", "atx24", "24-pin", false);
      const eps = facts.cpuPower ?? Array.from({ length: usual.eps }, () => null);
      eps.forEach((pin, index) => add(part.id, `eps-${index + 1}`, "eps", pin, facts.cpuPower === null));
      add(part.id, "cpu-fan", "cpu-fan", null, false);
      for (let n = 1; n <= (facts.caseFans ?? usual.caseFans); n += 1) add(part.id, `sys-fan-${n}`, "fan", null, facts.caseFans === null);
      add(part.id, "front-panel", "front-panel", null, false);
      for (let n = 1; n <= (facts.sata ?? usual.sata); n += 1) add(part.id, `sata-${n}`, "sata-data", null, facts.sata === null);
      if (facts.video !== false) add(part.id, "video", "monitor", null, facts.video === null);
    } else if (part.kind === "gpu") {
      const power = part.facts.power;
      const pins = power === null ? [null] : [...Array.from({ length: power.hpwr }, () => "16-pin"), ...Array.from({ length: power.eight }, () => "8-pin"), ...Array.from({ length: power.six }, () => "6-pin")];
      pins.forEach((pin, index) => add(part.id, `power-${index + 1}`, "pcie", pin, power === null));
      add(part.id, "video", "monitor", null, false);
    } else if (part.kind === "storage") {
      const sata = storageSockets(part.facts);
      if (sata.sockets) {
        add(part.id, "power", "sata-power", null, sata.assumed);
        add(part.id, "data", "sata-data", null, sata.assumed);
      }
    }
  }
  return spots;
}

const plugFrom: Readonly<Record<PlugKind, readonly (Kind | "monitor")[]>> = {
  atx24: ["psu"],
  eps: ["psu"],
  pcie: ["psu"],
  "sata-power": ["psu"],
  "sata-data": ["storage"],
  "cpu-fan": ["cooler", "fan"],
  fan: ["fan", "cooler"],
  "front-panel": ["case"],
  monitor: ["monitor"],
};

function plugProblem(build: { parts: readonly Part[] }, plug: Plug, sockets: ReadonlyMap<string, SocketSpot>): string | null {
  const socket = sockets.get(plug.to);
  if (socket === undefined) return `Plug ${plug.id} goes to ${plug.to.slice(0, 30)}, which this build doesn't have.`;
  if (socket.socket === "data") return `Plug ${plug.id} goes to ${plug.to}: a SATA data cable goes from the drive to one of the board's SATA ports.`;
  if (socket.wants !== plug.kind) return `Plug ${plug.id} is ${plugNames[plug.kind]} and ${plug.to} takes ${plugNames[socket.wants]}.`;
  const allowed = plugFrom[plug.kind];
  if (plug.from === "monitor") return allowed.includes("monitor") ? null : `Plug ${plug.id} can't come from the monitor.`;
  const from = build.parts.find((part) => part.id === plug.from);
  if (from === undefined) return `Plug ${plug.id} comes from ${plug.from.slice(0, 20)}, which isn't in this build.`;
  if (!allowed.includes(from.kind)) return `Plug ${plug.id} is ${plugNames[plug.kind]}, which doesn't come from ${an(kindNames[from.kind])}.`;
  if (plug.kind === "sata-data" && !sockets.has(`${from.id}.data`)) return `Plug ${plug.id} comes from ${from.id}, which has no SATA data socket.`;
  if (socket.part === from.id) return `Plug ${plug.id} goes from ${from.id} back into itself.`;
  return null;
}

export function emptyBuild(): Build {
  return { v: 1, parts: [], plugs: [], standoffs: false, budget: null };
}

export function readBuild(value: unknown): { build: Build } | { problem: string } {
  if (!isRecord(value)) return { problem: "A build has to be an object." };
  const odd = oddKey(value, ["v", "parts", "plugs", "standoffs", "budget"]);
  if (odd !== null) return { problem: `A build can't have "${odd.slice(0, 20)}" in it.` };
  if (value.v !== buildVersion) return { problem: "Only version 1 builds can be read." };
  if (!Array.isArray(value.parts)) return { problem: "The parts have to be a list." };
  if (!Array.isArray(value.plugs)) return { problem: "The plugs have to be a list." };
  if (typeof value.standoffs !== "boolean") return { problem: "Standoffs has to be true or false." };
  if (value.budget !== null && !isWhole(value.budget, 0, limits.pence)) return { problem: `The budget has to be a whole number of pence from 0 to ${limits.pence}, or null.` };
  if (value.parts.length > limits.parts) return { problem: `A build can hold at most ${limits.parts} parts.` };
  if (value.plugs.length > limits.plugs) return { problem: `A build can hold at most ${limits.plugs} plugs.` };

  const ids = new Set<string>();
  const parts: Part[] = [];
  for (const raw of value.parts as unknown[]) {
    if (!isRecord(raw)) return { problem: "Every part has to be an object." };
    const id = raw.id;
    if (typeof id !== "string") return { problem: "Every part needs an id." };
    const match = partIdPattern.exec(id);
    if (match === null) return { problem: `"${id.slice(0, 20)}" isn't a part id.` };
    const kind = raw.kind;
    if (typeof kind !== "string" || !(kinds as readonly string[]).includes(kind)) return { problem: `Part ${id} isn't a kind of part the studio knows.` };
    const known = kind as Kind;
    if (match[1] !== prefixes[known]) return { problem: `Part ${id} needs an id starting with "${prefixes[known]}".` };
    const oddPart = oddKey(raw, ["id", "kind", "name", "ref", "guess", "have", "paid", "at", "facts"]);
    if (oddPart !== null) return { problem: `Part ${id} can't have "${oddPart.slice(0, 20)}" in it.` };
    const missing = missingKey(raw, ["name", "ref", "guess", "have", "paid", "at", "facts"]);
    if (missing !== null) return { problem: `Part ${id} needs "${missing}".` };
    if (ids.has(id)) return { problem: `Two parts are called ${id}.` };
    ids.add(id);
    if (onlyOne.includes(known) && parts.some((part) => part.kind === known)) return { problem: `A build can hold only one ${kindNames[known]}.` };
    const name = readName(raw.name);
    if (name === null || name !== raw.name) return { problem: `Part ${id}'s name has to be 1 to ${limits.name} plain letters, digits, spaces or . , : + & ( ) ' / _ × - and start with a letter or digit.` };
    if (raw.ref !== null && (typeof raw.ref !== "string" || !refPattern.test(raw.ref))) return { problem: `Part ${id}'s ref has to be a parts-list id or null.` };
    if (typeof raw.guess !== "boolean") return { problem: `Part ${id}'s guess has to be true or false.` };
    if (typeof raw.have !== "string" || !(haves as readonly string[]).includes(raw.have)) return { problem: `Part ${id}'s have has to be "need", "owned" or "bought".` };
    if (raw.paid !== null && !isWhole(raw.paid, 0, limits.pence)) return { problem: `Part ${id}'s paid has to be a whole number of pence from 0 to ${limits.pence}, or null.` };
    if (raw.paid !== null && raw.have === "need") return { problem: `Part ${id} can only have a price paid once it's owned or bought.` };
    if (raw.at !== null && typeof raw.at !== "string") return { problem: `Part ${id}'s place has to be a place id or null.` };
    if (known === "case" && raw.at !== null) return { problem: `The case is the frame everything sits in, so its place is always null.` };
    const facts = readFacts(known, id, raw.facts);
    if ("problem" in facts) return facts;
    parts.push({ id, kind: known, name, ref: raw.ref as string | null, guess: raw.guess, have: raw.have as Have, paid: raw.paid as number | null, at: raw.at as string | null, facts: facts.facts } as Part);
  }

  const board = parts.find((part) => part.kind === "board");
  if (board !== undefined && board.kind === "board" && board.facts.m2 !== null) {
    for (const slot of board.facts.m2) {
      for (const off of slot.turnsOff ?? []) {
        const [what, count] = off.split("-") as [string, string];
        const most = what === "sata" ? board.facts.sata : board.facts.pcieX16;
        if (most !== null && Number(count) > most) return { problem: `M.2 slot ${slot.id.slice(3)} turns off ${off}, which the board doesn't have.` };
      }
    }
  }

  const draft = { parts };
  const places = new Map(placesOf(draft).map((place) => [place.id, place]));
  const used = new Map<string, string>();
  for (const part of parts) {
    if (part.at === null) continue;
    const place = places.get(part.at);
    if (place === undefined) return { problem: `Part ${part.id} is at ${part.at.slice(0, 20)}, which isn't a place in this build.` };
    if (place.holds !== part.kind) return { problem: `${capital(placeWords(place.id))} holds ${an(kindNames[place.holds])}, not ${an(kindNames[part.kind])} (${part.id}).` };
    if (place.kind === "cooler" && !parts.some((one) => one.kind === "cpu" && one.at === "socket")) return { problem: `The cooler (${part.id}) sits on the CPU, so fit the CPU in its socket first.` };
    const spots = spotsOf(draft, part);
    if ("problem" in spots) return spots;
    for (const spot of spots.spots) {
      if (used.has(spot)) return { problem: `Two parts are in ${placeWords(spot)}.` };
      used.set(spot, part.id);
    }
  }

  const sockets = new Map(socketsOf(draft).map((socket) => [socket.id, socket]));
  const plugs: Plug[] = [];
  const pluggedTo = new Set<string>();
  const dataFrom = new Set<string>();
  for (const raw of value.plugs as unknown[]) {
    if (!isRecord(raw)) return { problem: "Every plug has to be an object." };
    const id = raw.id;
    if (typeof id !== "string") return { problem: "Every plug needs an id." };
    if (!plugIdPattern.test(id)) return { problem: `"${id.slice(0, 20)}" isn't a plug id.` };
    const oddPlug = oddKey(raw, ["id", "kind", "from", "to"]);
    if (oddPlug !== null) return { problem: `Plug ${id} can't have "${oddPlug.slice(0, 20)}" in it.` };
    if (ids.has(id)) return { problem: `Two things are called ${id}.` };
    ids.add(id);
    if (typeof raw.kind !== "string" || !(plugKinds as readonly string[]).includes(raw.kind)) return { problem: `Plug ${id} isn't a kind of plug the studio knows.` };
    if (typeof raw.from !== "string" || typeof raw.to !== "string") return { problem: `Plug ${id} needs "from" and "to".` };
    const plug: Plug = { id, kind: raw.kind as PlugKind, from: raw.from, to: raw.to };
    const problem = plugProblem(draft, plug, sockets);
    if (problem !== null) return { problem };
    if (pluggedTo.has(plug.to)) return { problem: `Two plugs go into ${plug.to}.` };
    pluggedTo.add(plug.to);
    if (plug.kind === "sata-data") {
      if (dataFrom.has(plug.from)) return { problem: `${plug.from} has two SATA data cables.` };
      dataFrom.add(plug.from);
    }
    plugs.push(plug);
  }

  const build: Build = { v: 1, parts, plugs, standoffs: value.standoffs, budget: value.budget as number | null };
  if (jsonBytes(JSON.stringify(build)) > limits.jsonBytes) return { problem: "The build is bigger than 32 KB." };
  return { build };
}

export function nextId(build: { parts: readonly Part[]; plugs: readonly Plug[] }, kind: Kind | "plug"): string {
  const prefix = kind === "plug" ? "c" : prefixes[kind];
  const ids = new Set<string>(kind === "plug" ? build.plugs.map((plug) => plug.id) : build.parts.map((part) => part.id));
  let number = 1;
  while (ids.has(`${prefix}${number}`)) number += 1;
  return `${prefix}${number}`;
}

export type Op =
  | { op: "add"; kind: Kind; name?: string; ref?: string | null; facts?: Record<string, unknown>; at?: string | null; guess?: boolean }
  | { op: "remove"; id: string }
  | { op: "place"; id: string; at: string | null }
  | { op: "set"; id: string; fact: string; value: unknown }
  | { op: "plug"; kind: PlugKind; from: string; to: string }
  | { op: "unplug"; id: string }
  | { op: "have"; id: string; have: Have; paid?: number | null }
  | { op: "budget"; pence: number | null }
  | { op: "standoffs"; fitted: boolean };

export const opNames: readonly Op["op"][] = ["add", "remove", "place", "set", "plug", "unplug", "have", "budget", "standoffs"];

const opKeys: Readonly<Record<Op["op"], { allowed: readonly string[]; needed: readonly string[] }>> = {
  add: { allowed: ["op", "kind", "name", "ref", "facts", "at", "guess"], needed: ["kind"] },
  remove: { allowed: ["op", "id"], needed: ["id"] },
  place: { allowed: ["op", "id", "at"], needed: ["id", "at"] },
  set: { allowed: ["op", "id", "fact", "value"], needed: ["id", "fact", "value"] },
  plug: { allowed: ["op", "kind", "from", "to"], needed: ["kind", "from", "to"] },
  unplug: { allowed: ["op", "id"], needed: ["id"] },
  have: { allowed: ["op", "id", "have", "paid"], needed: ["id", "have"] },
  budget: { allowed: ["op", "pence"], needed: ["pence"] },
  standoffs: { allowed: ["op", "fitted"], needed: ["fitted"] },
};

function readOp(raw: unknown): { op: Op } | { problem: string } {
  if (!isRecord(raw) || typeof raw.op !== "string" || !Object.hasOwn(opKeys, raw.op)) return { problem: "One of the changes isn't a change the studio knows." };
  const keys = opKeys[raw.op as Op["op"]];
  const odd = oddKey(raw, keys.allowed);
  if (odd !== null) return { problem: `A "${raw.op}" change can't have "${odd.slice(0, 20)}" in it.` };
  const missing = missingKey(raw, keys.needed);
  if (missing !== null) return { problem: `A "${raw.op}" change needs "${missing}".` };
  return { op: raw as Op };
}

export function readOps(value: unknown): { ops: Op[] } | { problem: string } {
  if (!Array.isArray(value) || value.length < 1 || value.length > limits.ops) return { problem: `The changes have to be a list of 1 to ${limits.ops}.` };
  const ops: Op[] = [];
  for (const raw of value as unknown[]) {
    const read = readOp(raw);
    if ("problem" in read) return read;
    ops.push(read.op);
  }
  return { ops };
}

function amount(value: number): string {
  return String(Number(value.toPrecision(4)));
}

export function pounds(pence: number): string {
  return pence % 100 === 0 ? `£${pence / 100}` : `£${(pence / 100).toFixed(2)}`;
}

export function nameFrom(kind: Kind, facts: Facts): string {
  const f = facts as Record<string, unknown>;
  const words: string[] = [];
  if (kind === "cpu") {
    const cpu = facts as CpuFacts;
    words.push(`${cpu.family ?? cpu.socket ?? ""} CPU`.trim());
    if (cpu.cores !== null) words.push(`(${cpu.cores} cores)`);
  } else if (kind === "cooler") {
    const cooler = facts as CoolerFacts;
    words.push(cooler.liquid === true ? "Liquid CPU cooler" : "CPU cooler");
    if (cooler.liquid !== true && cooler.heightMm !== null) words.push(`(${amount(cooler.heightMm)} mm tall)`);
    if (cooler.liquid === true && cooler.radiatorMm !== null) words.push(`(${cooler.radiatorMm} mm radiator)`);
  } else if (kind === "board") {
    const board = facts as BoardFacts;
    words.push([board.chipset, board.size, "motherboard"].filter((one) => one !== null).join(" "));
  } else if (kind === "memory") {
    const memory = facts as MemoryFacts;
    const total = memory.sticks !== null && memory.gbEach !== null ? `${memory.sticks * memory.gbEach} GB ` : "";
    words.push(`${total}${memory.type === null ? "" : `${memory.type} `}memory`);
    if (memory.sticks !== null && memory.gbEach !== null) words.push(`(${memory.sticks} × ${memory.gbEach} GB)`);
  } else if (kind === "gpu") {
    words.push("Graphics card");
    if (f.lengthMm !== null) words.push(`(${amount(f.lengthMm as number)} mm)`);
  } else if (kind === "storage") {
    const disk = facts as StorageFacts;
    const size = disk.gb === null ? "" : disk.gb >= 1000 && disk.gb % 1000 === 0 ? `${disk.gb / 1000} TB ` : `${disk.gb} GB `;
    const form = disk.form === "2.5" ? "2.5-inch " : disk.form === "3.5" ? "3.5-inch " : disk.form === "m2" ? "M.2 " : "";
    const what = disk.type === "hdd" ? "hard drive" : disk.nvme === true ? "NVMe SSD" : disk.type === "ssd" ? "SSD" : "drive";
    words.push(`${size}${form}${what}`);
  } else if (kind === "psu") {
    const psu = facts as PsuFacts;
    words.push([psu.watts === null ? null : `${psu.watts} W`, psu.form === null || psu.form === "ATX" ? null : psu.form, "power supply"].filter((one) => one !== null).join(" "));
  } else if (kind === "case") {
    const box = facts as CaseFacts;
    const biggest = box.boards === null ? null : (boardSizes.find((size) => (box.boards as BoardSize[]).includes(size)) ?? null);
    words.push(biggest === null ? "Case" : `${biggest} case`);
  } else {
    const fan = facts as FanFacts;
    const size = fan.mm === null ? "" : `${fan.mm} mm `;
    words.push(fan.count !== null && fan.count > 1 ? `${fan.count} × ${size}fans` : `${size}fan`);
  }
  const name = capital(words.join(" ").replace(/ {2,}/g, " ").trim());
  return name.length > limits.name ? name.slice(0, limits.name).trimEnd() : name;
}

export function applyOps(build: Build, ops: readonly Op[]): { build: Build; made: string[] } | { problem: string } {
  const start = readBuild(build);
  if ("problem" in start) return start;
  if (!Array.isArray(ops)) return { problem: "The changes have to be a list." };
  let current = start.build;
  const made: string[] = [];
  for (const raw of ops as readonly unknown[]) {
    const read = readOp(raw);
    if ("problem" in read) return read;
    const op = read.op;
    const draft: Record<string, unknown> = { ...current, parts: [...current.parts], plugs: [...current.plugs] };
    let parts = draft.parts as Record<string, unknown>[];
    let plugs = draft.plugs as Plug[];
    const index = "id" in op ? current.parts.findIndex((part) => part.id === op.id) : -1;
    const named = (): string => String((op as { id?: unknown }).id).slice(0, 20);
    if (op.op === "add") {
      if (typeof op.kind !== "string" || !(kinds as readonly string[]).includes(op.kind)) return { problem: "That isn't a kind of part the studio knows." };
      if (op.facts !== undefined && !isRecord(op.facts)) return { problem: "A new part's facts have to be an object." };
      const id = nextId(current, op.kind);
      const checked = readFacts(op.kind, id, { ...nullFacts(op.kind), ...(op.facts ?? {}) });
      if ("problem" in checked) return checked;
      const name = op.name === undefined ? nameFrom(op.kind, checked.facts) : (readName(op.name) ?? op.name);
      parts.push({ id, kind: op.kind, name, ref: op.ref ?? null, guess: op.guess ?? false, have: "need", paid: null, at: op.at ?? null, facts: checked.facts });
      made.push(id);
    } else if (op.op === "plug") {
      const id = nextId(current, "plug");
      plugs.push({ id, kind: op.kind, from: op.from, to: op.to });
      made.push(id);
    } else if (op.op === "unplug") {
      const at = current.plugs.findIndex((plug) => plug.id === op.id);
      if (at < 0) return { problem: `There's no plug called ${named()}.` };
      plugs.splice(at, 1);
    } else if (op.op === "budget") {
      draft.budget = op.pence;
    } else if (op.op === "standoffs") {
      draft.standoffs = op.fitted;
    } else {
      if (index < 0) return { problem: `There's no part called ${named()}.` };
      const old = current.parts[index] as Part;
      const part: Record<string, unknown> = { ...old };
      if (op.op === "remove") {
        const before = new Set(placesOf(current).map((place) => place.id));
        const left = current.parts.filter((one) => one.id !== old.id);
        const after = new Set(placesOf({ parts: left }).map((place) => place.id));
        const cpuGone = old.kind === "cpu" && old.at === "socket";
        parts = left.map((one) => ((one.at !== null && before.has(one.at) && !after.has(one.at)) || (cpuGone && one.at === "cooler") ? { ...one, at: null } : { ...one }));
        plugs = current.plugs.filter((plug) => plug.from !== old.id && !plug.to.startsWith(`${old.id}.`));
        draft.parts = parts;
        draft.plugs = plugs;
      } else if (op.op === "place") {
        if (old.kind === "cpu" && op.at !== "socket" && old.at === "socket") {
          const cooler = current.parts.find((one) => one.at === "cooler");
          if (cooler !== undefined) return { problem: `Take the cooler (${cooler.id}) off first: it sits on the CPU.` };
        }
        part.at = op.at;
        parts[index] = part;
      } else if (op.op === "set") {
        if (typeof op.fact !== "string" || !Object.hasOwn(factSpecs[old.kind], op.fact)) return { problem: `${capital(an(kindNames[old.kind]))} has no fact called "${String(op.fact).slice(0, 20)}".` };
        part.facts = { ...old.facts, [op.fact]: op.value };
        parts[index] = part;
      } else {
        part.have = op.have;
        part.paid = op.paid !== undefined ? op.paid : op.have === "need" ? null : old.paid;
        parts[index] = part;
      }
    }
    const checked = readBuild(draft);
    if ("problem" in checked) return checked;
    current = checked.build;
  }
  return { build: current, made };
}

export function an(words: string): string {
  if (words === "memory") return "memory";
  return `${/^([aeio]|M\.2|NVMe|SSD|SATA|8-|EPS|HDD)/i.test(words) ? "an" : "a"} ${words}`;
}

export function fittedWords(id: string, at: string): string {
  if (at === "cooler") return `fitted ${id} on the CPU`;
  if (at.startsWith("fan-")) return `fitted ${id} on ${placeWords(at)}`;
  return `fitted ${id} in ${placeWords(at)}`;
}

export function placeWords(id: string): string {
  const numbered = /^([a-z0-9]+(?:-[a-z]+)?)-([0-9]+)$/.exec(id);
  if (id === "tray") return "the case's motherboard tray";
  if (id === "socket") return "the CPU socket";
  if (id === "cooler") return "the cooler mount on the CPU";
  if (id === "psu-bay") return "the PSU bay";
  if (id === "fan-rear-1") return "the rear fan mount";
  const dimm = /^dimm-([ab])([12])$/.exec(id);
  if (dimm !== null) return `DIMM ${(dimm[1] as string).toUpperCase()}${dimm[2]}`;
  if (numbered !== null) {
    const [, what, n] = numbered;
    if (what === "pcie") return n === "1" ? "the top PCIe x16 slot" : `PCIe x16 slot ${n}`;
    if (what === "m2") return `M.2 slot ${n}`;
    if (what === "bay35") return `3.5-inch bay ${n}`;
    if (what === "bay25") return `2.5-inch bay ${n}`;
    if (what === "fan-front") return `front fan mount ${n}`;
    if (what === "fan-top") return `top fan mount ${n}`;
  }
  return id;
}

export const plugNames: Readonly<Record<PlugKind, string>> = {
  atx24: "the 24-pin power cable",
  eps: "an EPS cable",
  pcie: "a PCIe power cable",
  "sata-power": "a SATA power cable",
  "sata-data": "a SATA data cable",
  "cpu-fan": "a CPU fan cable",
  fan: "a fan cable",
  "front-panel": "the front panel wires",
  monitor: "the monitor's cable",
};

export function socketWords(build: { parts: readonly Part[] }, to: string): string {
  const dot = to.indexOf(".");
  const owner = to.slice(0, dot);
  const socket = to.slice(dot + 1);
  const part = build.parts.find((one) => one.id === owner);
  const whose = part?.kind === "board" ? "the board's" : `${owner}'s`;
  const number = /-([0-9]+)$/.exec(socket)?.[1] ?? "";
  const many = (kind: string) => build.parts.length > 0 && socketsOf(build).filter((one) => one.part === owner && one.socket.startsWith(kind)).length > 1;
  if (socket === "atx24") return `${whose} 24-pin power socket`;
  if (socket.startsWith("eps-")) return `${whose} CPU power socket${many("eps-") ? ` ${number}` : ""}`;
  if (socket === "cpu-fan") return `${whose} CPU fan header`;
  if (socket.startsWith("sys-fan-")) return `${whose} system fan header ${number}`;
  if (socket === "front-panel") return `${whose} front panel header`;
  if (socket.startsWith("sata-")) return `${whose} SATA port ${number}`;
  if (socket === "video") return part?.kind === "board" ? "the board's video output" : `${owner}'s video output`;
  if (socket.startsWith("power-")) return `${whose} power socket${many("power-") ? ` ${number}` : ""}`;
  if (socket === "power") return `${owner}'s power socket`;
  return to;
}

function plugWords(build: { parts: readonly Part[] }, plug: Plug, into: "into" | "from"): string {
  const where = socketWords(build, plug.to);
  if (plug.kind === "atx24") return `the PSU's 24-pin cable ${into} ${where}`;
  if (plug.kind === "eps") return `the PSU's EPS cable ${into} ${where}`;
  if (plug.kind === "pcie") return `a PSU PCIe cable ${into} ${where}`;
  if (plug.kind === "sata-power") return `a PSU SATA power cable ${into} ${where}`;
  if (plug.kind === "sata-data") return `${plug.from}'s SATA data cable ${into} ${where}`;
  if (plug.kind === "front-panel") return `the case's front panel wires ${into} ${where}`;
  if (plug.kind === "monitor") return `the monitor ${into} ${where}`;
  return `${plug.from}'s fan ${into} ${where}`;
}

function valueWords(fact: string, spec: Spec | undefined, value: unknown): string {
  if (value === null) return "not known";
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (typeof value === "number") return spec !== undefined && "unit" in spec && spec.unit !== undefined ? `${amount(value)} ${spec.unit}` : amount(value);
  if (typeof value === "string") return value;
  if (fact === "power" && isRecord(value)) {
    const sockets = [value.hpwr ? `${value.hpwr} × 16-pin` : "", value.eight ? `${value.eight} × 8-pin` : "", value.six ? `${value.six} × 6-pin` : ""].filter((one) => one !== "");
    return sockets.length === 0 ? "none" : sockets.join(", ");
  }
  if (fact === "m2" && Array.isArray(value)) return `${value.length} slot${value.length === 1 ? "" : "s"}`;
  if (Array.isArray(value)) return value.length === 0 ? "none" : value.join(", ");
  return "set";
}

export function opWords(before: Build, op: Op): string[] {
  const done = applyOps(before, [op]);
  if ("problem" in done) return [];
  const after = done.build;
  const made = done.made[0];
  if (op.op === "add") {
    const part = after.parts.find((one) => one.id === made) as Part;
    const words = [`added ${an(kindNames[part.kind])} (${part.id}): ${part.name}`];
    if (part.at !== null) words.push(fittedWords(part.id, part.at));
    return words;
  }
  if (op.op === "remove") {
    const part = before.parts.find((one) => one.id === op.id) as Part;
    const loose = before.plugs.length - after.plugs.length;
    return [`removed ${part.id} (${part.name})${loose > 0 ? `, and ${loose} plug${loose === 1 ? "" : "s"} with it` : ""}`];
  }
  if (op.op === "place") {
    const part = before.parts.find((one) => one.id === op.id) as Part;
    if (op.at === null) return part.at === null ? [] : [`took ${part.id} out of ${placeWords(part.at)}`];
    return [fittedWords(part.id, op.at)];
  }
  if (op.op === "set") {
    const part = after.parts.find((one) => one.id === op.id) as Part;
    const value = (part.facts as Record<string, unknown>)[op.fact];
    return [`set ${part.id}'s ${factNames[op.fact] ?? op.fact} to ${valueWords(op.fact, factSpecs[part.kind][op.fact], value)}`];
  }
  if (op.op === "plug") return [`plugged ${plugWords(after, after.plugs.find((one) => one.id === made) as Plug, "into")}`];
  if (op.op === "unplug") return [`unplugged ${plugWords(before, before.plugs.find((one) => one.id === op.id) as Plug, "from")}`];
  if (op.op === "have") {
    const part = after.parts.find((one) => one.id === op.id) as Part;
    const state = part.have === "need" ? "still needed" : part.have;
    return [`marked ${part.id} as ${state}${part.paid === null ? "" : ` (paid ${pounds(part.paid)})`}`];
  }
  if (op.op === "budget") return [after.budget === null ? "cleared the budget" : `set the budget to ${pounds(after.budget)}`];
  return [after.standoffs ? "marked the standoffs as fitted" : "marked the standoffs as not fitted"];
}

export function changeWords(before: Build, ops: readonly Op[]): string[] {
  const words: string[] = [];
  let current = before;
  for (const op of ops) {
    const done = applyOps(current, [op]);
    if ("problem" in done) return words;
    words.push(...opWords(current, op));
    current = done.build;
  }
  return words;
}
