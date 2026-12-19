import { circuitAskingWhy, createCircuitGate, isCircuitTool, type CircuitGate } from "./circuit-tools.js";

export const pcReadTools = ["get_pc_build"];
export const pcNoYesTools = ["change_pc_build"];
export const pcKinds = ["cpu", "cooler", "board", "memory", "gpu", "storage", "psu", "case", "fan"];
export const pcOps = ["add", "remove", "place", "set", "plug", "unplug", "have", "budget", "standoffs"];
export const pcPlugKinds = ["atx24", "eps", "pcie", "sata-power", "sata-data", "cpu-fan", "fan", "front-panel", "monitor"];
export const pcHaves = ["need", "owned", "bought"];
export const pcMemTypes = ["DDR4", "DDR5"];
export const pcBoardSizes = ["E-ATX", "ATX", "Micro ATX", "Mini-ITX"];
export const pcPsuForms = ["ATX", "SFX", "SFX-L", "TFX", "Flex ATX"];
export const pcCpuPowerPins = ["4-pin", "8-pin"];
export const pcFamilies = ["A-series AM4", "Athlon with Radeon", "Ryzen 1000", "Ryzen 2000 with Radeon", "Ryzen 2000", "Ryzen 3000 with Radeon", "Ryzen 3000", "Ryzen 4000", "Ryzen 5000", "Ryzen 7000", "Ryzen 8000", "Ryzen 9000", "EPYC 4004", "Core 6th gen", "Core 7th gen", "Core 8th gen", "Core 9th gen", "Core 10th gen", "Core 11th gen", "Core 12th gen", "Core 13th gen", "Core 14th gen", "Core Ultra 200S", "Core Ultra 200S Plus", "Skylake Pentium or Celeron", "Kaby Lake Pentium or Celeron", "Coffee Lake Pentium or Celeron", "Comet Lake Pentium or Celeron", "Alder Lake Pentium or Celeron", "Intel Processor 300", "Xeon"];
export const mostPcOps = 8;
export const mostPence = 10000000;
export const pcAskingWhy = circuitAskingWhy;
export const pcOddChange = "change the open PC build in a way the hub won't accept";

export type PcGate = CircuitGate;

type Shape = "amount" | "yes" | "socket" | "sockets" | "chipset" | "family" | "memType" | "memTypes" | "boardSize" | "boardSizes" | "psuForm" | "psuForms" | "diskType" | "diskForm" | "modular" | "m2Size" | "cpuPower" | "gpuPower" | "m2Slots";

export const pcFacts: Readonly<Record<string, Readonly<Record<string, Shape>>>> = {
  cpu: { socket: "socket", family: "family", cores: "amount", threads: "amount", watts: "amount", graphics: "yes", memory: "memTypes", maxMemoryGb: "amount", cooler: "yes" },
  cooler: { sockets: "sockets", heightMm: "amount", liquid: "yes", radiatorMm: "amount", fans: "amount" },
  board: { socket: "socket", chipset: "chipset", size: "boardSize", memory: "memType", memorySlots: "amount", maxMemoryGb: "amount", m2: "m2Slots", sata: "amount", pcieX16: "amount", cpuPower: "cpuPower", video: "yes", cpuFan: "amount", caseFans: "amount", biosForCpu: "yes" },
  memory: { type: "memType", sticks: "amount", gbEach: "amount", mhz: "amount", laptop: "yes" },
  gpu: { lengthMm: "amount", slots: "amount", watts: "amount", power: "gpuPower", outputs: "amount" },
  storage: { type: "diskType", form: "diskForm", m2Size: "m2Size", nvme: "yes", gb: "amount" },
  psu: { watts: "amount", form: "psuForm", lengthMm: "amount", eps: "amount", pcie: "amount", hpwr: "amount", sata: "amount", modular: "modular" },
  case: { boards: "boardSizes", gpuMm: "amount", coolerMm: "amount", psuMm: "amount", psuForms: "psuForms", bays35: "amount", bays25: "amount", slots: "amount", fans: "amount" },
  fan: { mm: "amount", pwm: "yes", count: "amount" },
};

const prefixes: Record<string, string> = { cpu: "cpu", cool: "cooler", board: "board", mem: "memory", gpu: "gpu", disk: "storage", psu: "psu", case: "case", fan: "fan" };
const kindWords: Record<string, string> = { cpu: "a CPU", cooler: "a CPU cooler", board: "a motherboard", memory: "memory", gpu: "a graphics card", storage: "a drive", psu: "a power supply", case: "a case", fan: "a case fan" };
const partPattern = /^(cpu|cool|board|mem|gpu|disk|psu|case|fan)[1-9][0-9]?$/;
const placePattern = /^(tray|socket|cooler|psu-bay|dimm-[ab][12]|pcie-[1-8]|m2-[1-8]|bay(35|25)-([1-9]|1[0-6])|fan-front-[1-3]|fan-rear-1|fan-top-[12])$/;
const plugToPattern = /^(cpu|cool|board|mem|gpu|disk|psu|case|fan)[1-9][0-9]?\.(atx24|eps-[1-3]|cpu-fan|sys-fan-([1-9]|1[0-2])|front-panel|sata-([1-9]|1[0-6])|video|power-([1-9]|1[0-2])|power|data)$/;
const plugPattern = /^c[1-9][0-9]?$/;
const socketPattern = /^[A-Za-z0-9+-]{2,12}$/;
const chipsetPattern = /^[A-Z]{1,3}[0-9]{2,3}[A-Z]?$/;
const m2SizePattern = /^22(30|42|60|80|110)$/;
const m2SizesPattern = /^22(30|42|60|80|110)(\/22(30|42|60|80|110)){0,4}$/;
const turnsOffPattern = /^(sata-[1-9][0-9]?|pcie-[1-8])$/;

export function isPcTool(name: string): boolean {
  return pcReadTools.includes(name) || pcNoYesTools.includes(name);
}

export function createPcGate(): PcGate {
  const gate = createCircuitGate();
  return {
    spoke: (own) => gate.spoke(own),
    saw: (tool) => gate.saw(tool !== undefined && isPcTool(tool) ? "get_circuit" : tool !== undefined && isCircuitTool(tool) ? undefined : tool),
    asks: () => gate.asks(),
    fresh: (startOutside) => gate.fresh(startOutside),
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function only(op: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(op).every((key) => key === "op" || keys.includes(key));
}

function whole(value: unknown, least: number, most: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= least && value <= most;
}

function amount(value: number): string {
  return String(Number(value.toPrecision(6)));
}

function pounds(pence: number): string {
  return pence % 100 === 0 ? `£${pence / 100}` : `£${(pence / 100).toFixed(2)}`;
}

function listOf(value: unknown, most: number, one: (item: unknown) => boolean, least = 0): string | null {
  if (!Array.isArray(value) || value.length < least || value.length > most || !value.every(one)) return null;
  return value.length === 0 ? "none" : (value as string[]).join(", ");
}

function m2Words(value: unknown): string | null {
  if (!Array.isArray(value) || value.length > 8) return null;
  const good = value.every((slot, index) => isObject(slot) && Object.keys(slot).sort().join(",") === "id,pcie,sata,sizes,turnsOff" && slot.id === `m2-${index + 1}` && (slot.sizes === null || (typeof slot.sizes === "string" && m2SizesPattern.test(slot.sizes))) && (slot.pcie === null || typeof slot.pcie === "boolean") && (slot.sata === null || typeof slot.sata === "boolean") && (slot.turnsOff === null || listOf(slot.turnsOff, 8, (one) => typeof one === "string" && turnsOffPattern.test(one)) !== null));
  return good ? `${value.length} M.2 slot${value.length === 1 ? "" : "s"}` : null;
}

export function factWords(shape: Shape, value: unknown): string | null {
  if (value === null) return "not known";
  const word = (pattern: RegExp) => (typeof value === "string" && pattern.test(value) ? value : null);
  const pick = (from: readonly string[]) => (typeof value === "string" && from.includes(value) ? value : null);
  const picks = (from: readonly string[], most: number, least = 0) => listOf(value, most, (one) => typeof one === "string" && from.includes(one), least);
  switch (shape) {
    case "amount":
      return typeof value === "number" && Number.isFinite(value) ? amount(value) : null;
    case "yes":
      return typeof value === "boolean" ? (value ? "yes" : "no") : null;
    case "socket":
      return word(socketPattern);
    case "sockets":
      return listOf(value, 24, (one) => typeof one === "string" && socketPattern.test(one));
    case "chipset":
      return word(chipsetPattern);
    case "family":
      return pick(pcFamilies);
    case "memType":
      return pick(pcMemTypes);
    case "memTypes":
      return picks(pcMemTypes, 2);
    case "boardSize":
      return pick(pcBoardSizes);
    case "boardSizes":
      return picks(pcBoardSizes, 4);
    case "psuForm":
      return pick(pcPsuForms);
    case "psuForms":
      return picks(pcPsuForms, 5);
    case "diskType":
      return pick(["ssd", "hdd"]);
    case "diskForm":
      return pick(["m2", "2.5", "3.5"]);
    case "modular":
      return pick(["full", "semi", "no"]);
    case "m2Size":
      return word(m2SizePattern);
    case "cpuPower":
      return picks(pcCpuPowerPins, 3, 1);
    case "gpuPower":
      return isObject(value) && Object.keys(value).sort().join(",") === "eight,hpwr,six" && whole(value.six, 0, 4) && whole(value.eight, 0, 4) && whole(value.hpwr, 0, 4) ? `${value.hpwr} × 16-pin, ${value.eight} × 8-pin, ${value.six} × 6-pin` : null;
    case "m2Slots":
      return m2Words(value);
  }
}

function kindOf(id: unknown): string | null {
  return typeof id === "string" && partPattern.test(id) ? (prefixes[id.replace(/[0-9]+$/, "")] ?? null) : null;
}

function opWords(op: unknown): string | null {
  if (!isObject(op) || typeof op.op !== "string" || !pcOps.includes(op.op)) return null;
  if (op.op === "add") {
    if (!only(op, ["kind", "facts", "at"]) || typeof op.kind !== "string" || !pcKinds.includes(op.kind)) return null;
    const shapes = pcFacts[op.kind] as Readonly<Record<string, Shape>>;
    const facts: string[] = [];
    if (op.facts !== undefined) {
      if (!isObject(op.facts)) return null;
      for (const [fact, value] of Object.entries(op.facts)) {
        const words = Object.hasOwn(shapes, fact) ? factWords(shapes[fact] as Shape, value) : null;
        if (words === null) return null;
        facts.push(`${fact} ${words}`);
      }
    }
    if (op.at !== undefined && op.at !== null && (typeof op.at !== "string" || !placePattern.test(op.at))) return null;
    return `add ${kindWords[op.kind]}${facts.length === 0 ? "" : ` (${facts.join(", ")})`}${typeof op.at === "string" ? ` at ${op.at}` : ""}`;
  }
  if (op.op === "remove") return only(op, ["id"]) && kindOf(op.id) !== null ? `remove ${String(op.id)}` : null;
  if (op.op === "place") {
    if (!only(op, ["id", "at"]) || kindOf(op.id) === null || (op.at !== null && (typeof op.at !== "string" || !placePattern.test(op.at)))) return null;
    return op.at === null ? `take ${String(op.id)} out` : `fit ${String(op.id)} at ${op.at}`;
  }
  if (op.op === "set") {
    const kind = kindOf(op.id);
    const shapes = kind === null ? null : (pcFacts[kind] as Readonly<Record<string, Shape>>);
    if (!only(op, ["id", "fact", "value"]) || shapes === null || typeof op.fact !== "string" || !Object.hasOwn(shapes, op.fact)) return null;
    const words = factWords(shapes[op.fact] as Shape, op.value);
    return words === null ? null : `set ${String(op.id)}'s ${op.fact} to ${words}`;
  }
  if (op.op === "plug") {
    if (!only(op, ["kind", "from", "to"]) || typeof op.kind !== "string" || !pcPlugKinds.includes(op.kind) || (op.from !== "monitor" && kindOf(op.from) === null) || typeof op.to !== "string" || !plugToPattern.test(op.to)) return null;
    return `plug ${op.kind} from ${String(op.from)} into ${op.to}`;
  }
  if (op.op === "unplug") return only(op, ["id"]) && typeof op.id === "string" && plugPattern.test(op.id) ? `unplug ${op.id}` : null;
  if (op.op === "have") {
    if (!only(op, ["id", "have", "paid"]) || kindOf(op.id) === null || typeof op.have !== "string" || !pcHaves.includes(op.have)) return null;
    if (op.paid !== undefined && op.paid !== null && !whole(op.paid, 0, mostPence)) return null;
    return `mark ${String(op.id)} as ${op.have === "need" ? "still needed" : op.have}${typeof op.paid === "number" ? ` (paid ${pounds(op.paid)})` : ""}`;
  }
  if (op.op === "budget") {
    if (!only(op, ["pence"]) || (op.pence !== null && !whole(op.pence, 0, mostPence))) return null;
    return op.pence === null ? "clear the budget" : `set the budget to ${pounds(op.pence as number)}`;
  }
  return only(op, ["fitted"]) && typeof op.fitted === "boolean" ? `mark the standoffs as ${op.fitted ? "fitted" : "not fitted"}` : null;
}

export function changePcBuildText(input: unknown): string {
  const ops = isObject(input) && Object.keys(input).join(",") === "ops" ? input.ops : null;
  if (!Array.isArray(ops) || ops.length < 1 || ops.length > mostPcOps) return `${pcOddChange}. ${pcAskingWhy}`;
  const words = ops.map(opWords);
  if (words.some((one) => one === null)) return `${pcOddChange}. ${pcAskingWhy}`;
  return `change the open PC build: ${words.join("; ")}. Undo on the phone takes it back. ${pcAskingWhy}`;
}
