import { cpuPowerPins, factSpecs, kindNames, readName, socketOf, type FactsOf, type Kind, type M2Slot } from "./model.js";

export type CatalogueItem<K extends Kind> = { id: string; name: string; facts: FactsOf[K]; year: number | null; checked: boolean };
export type Catalogue<K extends Kind> = { kind: K; parts: CatalogueItem<K>[] };

type Spec = (typeof factSpecs)[Kind][string];

export const catalogueVersion = 1;
export const catalogueMost = 20000;

const head = ["id", "name", "year", "checked"] as const;

export const catalogueFields: Readonly<Record<Kind, readonly string[]>> = {
  cpu: [...head, "socket", "family", "cores", "threads", "watts", "graphics", "memory", "maxMemoryGb", "cooler"],
  cooler: [...head, "sockets", "heightMm", "liquid", "radiatorMm", "fans"],
  board: [...head, "socket", "chipset", "size", "memory", "memorySlots", "maxMemoryGb", "m2", "sata", "pcieX16", "cpuPower", "video", "cpuFan", "caseFans", "biosForCpu"],
  memory: [...head, "type", "sticks", "gbEach", "mhz", "laptop"],
  gpu: [...head, "lengthMm", "slots", "watts", "power.six", "power.eight", "power.hpwr", "outputs"],
  storage: [...head, "type", "form", "m2Size", "nvme", "gb"],
  psu: [...head, "watts", "form", "lengthMm", "eps", "pcie", "hpwr", "sata", "modular"],
  case: [...head, "boards", "gpuMm", "coolerMm", "psuMm", "psuForms", "bays35", "bays25", "slots", "fans"],
  fan: [...head, "mm", "pwm", "count"],
};

const idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const chipsetPattern = /^[A-Z]{1,3}[0-9]{2,3}[A-Z]?$/;
const m2SizePattern = /^22(30|42|60|80|110)$/;
const m2SizesPattern = /^22(30|42|60|80|110)(\/22(30|42|60|80|110)){0,4}$/;
const turnsOffPattern = /^(sata-[1-9][0-9]?|pcie-[1-8])$/;

export function catalogueUrl(kind: Kind): string {
  return `/pc/opendb/${kind}.json`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function sameList(a: unknown, b: readonly string[]): boolean {
  return Array.isArray(a) && a.length === b.length && a.every((one, at) => one === b[at]);
}

function isWhole(value: unknown, least: number, most: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= least && value <= most;
}

function flag(value: unknown): boolean | null | undefined {
  if (value === null) return null;
  if (value === 1) return true;
  if (value === 0) return false;
  return undefined;
}

function distinct(value: unknown, most: number, check: (one: unknown) => boolean): value is unknown[] {
  return Array.isArray(value) && value.length >= 1 && value.length <= most && new Set(value).size === value.length && value.every(check);
}

function m2Of(value: unknown): M2Slot[] | null | undefined {
  if (value === null) return null;
  if (!Array.isArray(value) || value.length > 8) return undefined;
  const slots: M2Slot[] = [];
  for (const [at, raw] of value.entries()) {
    if (!Array.isArray(raw) || (raw.length !== 3 && raw.length !== 4)) return undefined;
    const [sizes, pcieRaw, sataRaw, turnsOff] = raw as unknown[];
    const pcie = flag(pcieRaw);
    const sata = flag(sataRaw);
    if (sizes !== null && (typeof sizes !== "string" || !m2SizesPattern.test(sizes))) return undefined;
    if (pcie === undefined || sata === undefined) return undefined;
    if (raw.length === 4 && !(Array.isArray(turnsOff) && turnsOff.length <= 8 && new Set(turnsOff).size === turnsOff.length && turnsOff.every((one) => typeof one === "string" && turnsOffPattern.test(one)))) return undefined;
    slots.push({ id: `m2-${at + 1}`, sizes, pcie, sata, turnsOff: raw.length === 4 ? [...(turnsOff as string[])] : null });
  }
  return slots;
}

function factOf(spec: Spec, value: unknown): unknown {
  if (spec.type === "yes") return flag(value);
  if (spec.type === "m2") return m2Of(value);
  if (value === null) return null;
  if (spec.type === "whole") return isWhole(value, spec.least, spec.most) && (spec.only === undefined || spec.only.includes(value)) ? value : undefined;
  if (spec.type === "number") return typeof value === "number" && Number.isFinite(value) && value >= spec.least && value <= spec.most ? value : undefined;
  if (spec.type === "socket") return typeof value === "string" && socketOf(value) === value ? value : undefined;
  if (spec.type === "sockets") return distinct(value, 24, (one) => typeof one === "string" && socketOf(one) === one) ? [...value] : undefined;
  if (spec.type === "chipset") return typeof value === "string" && chipsetPattern.test(value) ? value : undefined;
  if (spec.type === "choice") return typeof value === "string" && spec.from.includes(value) ? value : undefined;
  if (spec.type === "choices") return distinct(value, spec.from.length, (one) => typeof one === "string" && spec.from.includes(one)) ? [...value] : undefined;
  if (spec.type === "m2Size") return typeof value === "string" && m2SizePattern.test(value) ? value : undefined;
  if (spec.type === "cpuPower") return Array.isArray(value) && value.length >= 1 && value.length <= 3 && value.every((one) => typeof one === "string" && cpuPowerPins.includes(one)) ? [...value] : undefined;
  return undefined;
}

function powerOf(six: unknown, eight: unknown, hpwr: unknown): { six: number; eight: number; hpwr: number } | null | undefined {
  if (six === null && eight === null && hpwr === null) return null;
  return isWhole(six, 0, 4) && isWhole(eight, 0, 4) && isWhole(hpwr, 0, 4) ? { six, eight, hpwr } : undefined;
}

function show(value: unknown): string {
  const text = JSON.stringify(value) ?? String(value);
  return text.length > 40 ? `${text.slice(0, 37)}...` : text;
}

function rowOf<K extends Kind>(kind: K, row: unknown, at: number, seen: Set<string>): { item: CatalogueItem<K> } | { problem: string } {
  const fields = catalogueFields[kind];
  const where = `Row ${at + 1} of the ${kindNames[kind]} list`;
  if (!Array.isArray(row) || row.length !== fields.length) return { problem: `${where} has to be a list of ${fields.length} values.` };
  const [id, name, year, checked] = row as unknown[];
  if (typeof id !== "string" || !idPattern.test(id)) return { problem: `${where} has an id that isn't an OpenDB id.` };
  if (seen.has(id)) return { problem: `${where} repeats the id ${id}.` };
  if (typeof name !== "string" || readName(name) !== name) return { problem: `${where} has a name that isn't 1 to 60 plain characters.` };
  if (year !== null && !isWhole(year, 1990, 2100)) return { problem: `${where} has a year that isn't from 1990 to 2100, or null.` };
  const sure = flag(checked);
  if (sure === undefined || sure === null) return { problem: `${where} has "checked" that isn't 1 or 0.` };
  const specs = factSpecs[kind];
  const facts: Record<string, unknown> = {};
  for (let column = 4; column < fields.length; column += 1) {
    const field = fields[column] as string;
    if (field === "power.six") {
      const power = powerOf(row[column], row[column + 1], row[column + 2]);
      if (power === undefined) return { problem: `${where} has GPU plugs that aren't three whole numbers from 0 to 4, or three nulls.` };
      facts.power = power;
      column += 2;
      continue;
    }
    const spec = specs[field];
    const fact = spec === undefined ? undefined : factOf(spec, row[column]);
    if (fact === undefined) return { problem: `${where} has ${field} ${show(row[column])}, which the studio can't take.` };
    facts[field] = fact;
  }
  seen.add(id);
  return { item: { id, name, facts: facts as FactsOf[K], year: year as number | null, checked: sure } };
}

export function readCatalogue<K extends Kind>(value: unknown, kind: K): { catalogue: Catalogue<K> } | { problem: string } {
  const list = `The ${kindNames[kind]} list`;
  if (!isRecord(value)) return { problem: `${list} has to be an object.` };
  if (!sameList(Object.keys(value), ["v", "kind", "fields", "parts"])) return { problem: `${list} has to have exactly v, kind, fields and parts.` };
  if (value.v !== catalogueVersion) return { problem: `${list} is version ${show(value.v)}, and the studio reads version ${catalogueVersion}.` };
  if (value.kind !== kind) return { problem: `${list} says it holds ${show(value.kind)}.` };
  if (!sameList(value.fields, catalogueFields[kind])) return { problem: `${list}'s fields aren't the ones the studio reads, in its order.` };
  if (!Array.isArray(value.parts) || value.parts.length > catalogueMost) return { problem: `${list}'s parts have to be a list of at most ${catalogueMost}.` };
  const seen = new Set<string>();
  const parts: CatalogueItem<K>[] = [];
  for (const [at, row] of value.parts.entries()) {
    const read = rowOf(kind, row, at, seen);
    if ("problem" in read) return read;
    parts.push(read.item);
  }
  return { catalogue: { kind, parts } };
}
