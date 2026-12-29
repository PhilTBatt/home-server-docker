import { checkBuild, type Check, type Result } from "./check.js";
import { applyOps, boardSizes, emptyBuild, families, factSpecs, memTypes, nextId, nullFacts, onlyOne, psuForms, readName, socketOf, type Build, type Facts, type FactsOf, type Kind, type Part } from "./model.js";

export type Mark = { result: Result; say: string; checked: boolean };
export type Field = { fact: string; label: string; input: "number" | "text" | "choice" | "choices" | "yes"; from?: readonly string[]; unit?: string; hint?: string };

const listed = (items: readonly string[]): string => (items.length <= 3 ? items.join(", ") : `${items.slice(0, 3).join(", ")} +${items.length - 3}`);

function amount(value: number): string {
  return String(Number(value.toPrecision(4)));
}

function size(gb: number): string {
  return gb >= 1000 && gb % 1000 === 0 ? `${gb / 1000} TB` : `${gb} GB`;
}

export function factsLine(kind: Kind, facts: Facts): string[] {
  const out: (string | null)[] = [];
  if (kind === "cpu") {
    const f = facts as FactsOf["cpu"];
    out.push(f.socket, f.cores === null ? null : `${f.cores} cores${f.threads === null ? "" : `, ${f.threads} threads`}`, f.graphics === null ? null : f.graphics ? "own graphics" : "needs a graphics card");
  } else if (kind === "cooler") {
    const f = facts as FactsOf["cooler"];
    out.push(f.sockets === null ? null : listed(f.sockets), f.liquid === true ? (f.radiatorMm === null ? "liquid" : `${f.radiatorMm} mm radiator`) : f.heightMm === null ? null : `${amount(f.heightMm)} mm tall`);
  } else if (kind === "board") {
    const f = facts as FactsOf["board"];
    out.push([f.socket, f.chipset].filter((one) => one !== null).join(" ") || null, f.size, f.memory === null ? null : `${f.memorySlots ?? "?"} × ${f.memory}`);
  } else if (kind === "memory") {
    const f = facts as FactsOf["memory"];
    out.push(f.sticks === null || f.gbEach === null ? null : `${f.sticks} × ${f.gbEach} GB`, f.type, f.mhz === null ? null : `${f.mhz} MHz`, f.laptop === true ? "laptop size" : null);
  } else if (kind === "gpu") {
    const f = facts as FactsOf["gpu"];
    out.push(f.lengthMm === null ? null : `${amount(f.lengthMm)} mm long`, f.slots === null ? null : `${amount(f.slots)} slot${f.slots === 1 ? "" : "s"}`, f.watts === null ? null : `${amount(f.watts)} W`);
  } else if (kind === "storage") {
    const f = facts as FactsOf["storage"];
    out.push(f.gb === null ? null : size(f.gb), f.form === "m2" ? `M.2${f.m2Size === null ? "" : ` ${f.m2Size}`}${f.nvme === true ? " NVMe" : ""}` : f.form === null ? null : `${f.form}-inch ${f.type === "hdd" ? "hard drive" : "SSD"}`);
  } else if (kind === "psu") {
    const f = facts as FactsOf["psu"];
    out.push(f.watts === null ? null : `${f.watts} W`, f.form, f.lengthMm === null ? null : `${amount(f.lengthMm)} mm long`);
  } else if (kind === "case") {
    const f = facts as FactsOf["case"];
    out.push(f.boards === null ? null : (boardSizes.find((one) => (f.boards as string[]).includes(one)) ?? null), f.gpuMm === null ? null : `cards to ${amount(f.gpuMm)} mm`, f.bays35 === null ? null : `${f.bays35} × 3.5-inch bays`);
  } else {
    const f = facts as FactsOf["fan"];
    out.push(f.mm === null ? null : `${f.mm} mm`, f.count === null || f.count === 1 ? null : `pack of ${f.count}`, f.pwm === null ? null : f.pwm ? "PWM" : "3-pin");
  }
  return out.filter((one): one is string => one !== null && one !== "").slice(0, 3);
}

const firstCardSlot = "pcie-1";

export type Trial = { build: Build; id: string; baseline: Check[] };

export function trialOf(build: Build, kind: Kind): { base: Build; id: string; at: string | null; baseline: Check[] } {
  const old = onlyOne.includes(kind) ? build.parts.find((part) => part.kind === kind) : undefined;
  const kept = build.plugs.filter((plug) => plug.kind !== "monitor");
  const base: Build = old === undefined ? { ...build, plugs: kept } : { ...build, parts: build.parts.filter((part) => part.id !== old.id), plugs: kept.filter((plug) => plug.from !== old.id && !plug.to.startsWith(`${old.id}.`)) };
  return { base, id: old?.id ?? nextId(build, kind), at: old?.at ?? null, baseline: checkBuild(base) };
}

const rank: Readonly<Record<Result, number>> = { fits: 0, unknown: 1, no: 2 };

export function markFor(trial: { base: Build; id: string; at: string | null; baseline: Check[] }, kind: Kind, facts: Facts): Mark {
  const part = { id: trial.id, kind, name: "Candidate", ref: null, guess: false, have: "need", paid: null, at: trial.at, facts } as Part;
  const blank = kind === "gpu" && (facts as FactsOf["gpu"]).outputs === 0;
  let checks: Check[];
  try {
    checks = checkBuild({ ...trial.base, parts: [...trial.base.parts, blank ? ({ ...part, at: trial.at ?? firstCardSlot } as Part) : part] }).filter((check) => blank || check.rule !== "display");
  } catch {
    return { result: "unknown", say: "The studio couldn't check this one.", checked: true };
  }
  const already = new Set(trial.baseline.filter((check) => check.result !== "fits").map((check) => check.rule));
  const mine = checks.filter((check) => check.ids.includes(trial.id) && !(check.result === "unknown" && already.has(check.rule)));
  const worst = mine.reduce<Check | null>((was, check) => (was === null || rank[check.result] > rank[was.result] ? check : was), null);
  if (worst === null || (worst.result === "fits" && mine.every((check) => check.ids.length === 1))) return { result: "fits", say: trial.base.parts.length === 0 ? "Nothing to check it against yet." : "Nothing in the build checks this one.", checked: false };
  if (worst.result === "fits") return { result: "fits", say: worst.say, checked: true };
  return { result: worst.result, checked: true, say: worst.result === "unknown" && worst.lookUp !== null ? `${worst.say} Look up ${worst.lookUp}.` : worst.say };
}

export function marksFor<T extends { facts: Facts }>(trial: { base: Build; id: string; at: string | null; baseline: Check[] }, kind: Kind, rows: readonly T[]): Map<T, Mark> {
  const seen = new Map<string, Mark>();
  const marks = new Map<T, Mark>();
  for (const row of rows) {
    const key = JSON.stringify(row.facts);
    let mark = seen.get(key);
    if (mark === undefined) {
      mark = markFor(trial, kind, row.facts);
      seen.set(key, mark);
    }
    marks.set(row, mark);
  }
  return marks;
}

export function matches(name: string, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter((one) => one !== "");
  const text = name.toLowerCase();
  return words.every((word) => text.includes(word));
}

export function ordered<T>(rows: readonly T[], markOf: (row: T) => Mark): T[] {
  return rows
    .map((row, at) => ({ row, at, rank: rank[markOf(row).result] }))
    .sort((a, b) => a.rank - b.rank || a.at - b.at)
    .map((one) => one.row);
}

export const addFields: Readonly<Record<Kind, readonly Field[]>> = {
  cpu: [
    { fact: "socket", label: "Socket", input: "text", hint: "like AM4 or LGA1700" },
    { fact: "family", label: "Family", input: "choice", from: families },
    { fact: "memory", label: "Memory it takes", input: "choices", from: memTypes },
    { fact: "graphics", label: "Its own graphics", input: "yes" },
    { fact: "cooler", label: "Comes with a cooler", input: "yes" },
    { fact: "watts", label: "Most power (PPT or Max Turbo Power, not TDP)", input: "number", unit: "W" },
  ],
  cooler: [
    { fact: "sockets", label: "Sockets it fits", input: "text", hint: "like AM4, LGA1700" },
    { fact: "liquid", label: "Liquid cooler", input: "yes" },
    { fact: "heightMm", label: "Height", input: "number", unit: "mm" },
  ],
  board: [
    { fact: "socket", label: "Socket", input: "text", hint: "like AM4 or LGA1700" },
    { fact: "chipset", label: "Chipset", input: "text", hint: "like B550" },
    { fact: "size", label: "Size", input: "choice", from: boardSizes },
    { fact: "memory", label: "Memory", input: "choice", from: memTypes },
    { fact: "memorySlots", label: "Memory slots", input: "choice", from: ["2", "4"] },
    { fact: "maxMemoryGb", label: "Most memory", input: "number", unit: "GB" },
    { fact: "sata", label: "SATA ports", input: "number" },
    { fact: "pcieX16", label: "PCIe x16 slots", input: "number" },
    { fact: "video", label: "Video outputs on the back", input: "yes" },
  ],
  memory: [
    { fact: "type", label: "Type", input: "choice", from: memTypes },
    { fact: "sticks", label: "Sticks", input: "choice", from: ["1", "2", "4"] },
    { fact: "gbEach", label: "Each stick", input: "number", unit: "GB" },
    { fact: "laptop", label: "Laptop size (SO-DIMM)", input: "yes" },
  ],
  gpu: [
    { fact: "lengthMm", label: "Length", input: "number", unit: "mm" },
    { fact: "slots", label: "Thickness", input: "number", unit: "slots" },
    { fact: "watts", label: "Power", input: "number", unit: "W" },
  ],
  storage: [
    { fact: "form", label: "Shape", input: "choice", from: ["m2", "2.5", "3.5"] },
    { fact: "type", label: "Kind", input: "choice", from: ["ssd", "hdd"] },
    { fact: "nvme", label: "NVMe", input: "yes" },
  ],
  psu: [
    { fact: "watts", label: "Power", input: "number", unit: "W" },
    { fact: "form", label: "Form", input: "choice", from: psuForms },
    { fact: "lengthMm", label: "Length", input: "number", unit: "mm" },
    { fact: "eps", label: "CPU (EPS) cables", input: "number" },
    { fact: "pcie", label: "PCIe cables", input: "number" },
    { fact: "sata", label: "SATA power plugs", input: "number" },
  ],
  case: [
    { fact: "boards", label: "Board sizes", input: "choices", from: boardSizes },
    { fact: "gpuMm", label: "Longest graphics card", input: "number", unit: "mm" },
    { fact: "coolerMm", label: "Tallest CPU cooler", input: "number", unit: "mm" },
    { fact: "psuMm", label: "Longest power supply", input: "number", unit: "mm" },
    { fact: "bays35", label: "3.5-inch bays", input: "number" },
    { fact: "bays25", label: "2.5-inch bays", input: "number" },
    { fact: "slots", label: "Expansion slots", input: "number" },
  ],
  fan: [
    { fact: "mm", label: "Size", input: "choice", from: ["80", "92", "120", "140", "200"] },
    { fact: "count", label: "Fans in the pack", input: "number" },
    { fact: "pwm", label: "PWM (4-pin)", input: "yes" },
  ],
};

export const choiceWords: Readonly<Record<string, string>> = { m2: "M.2", "2.5": "2.5-inch", "3.5": "3.5-inch", ssd: "SSD", hdd: "Hard drive" };

export type Answers = Readonly<Record<string, string | readonly string[]>>;

function valueOf(field: Field, kind: Kind, answer: string | readonly string[] | undefined): unknown {
  if (answer === undefined) return null;
  if (field.input === "choices") return typeof answer === "string" || answer.length === 0 ? null : [...answer];
  const text = (typeof answer === "string" ? answer : answer.join(",")).trim();
  if (text === "") return null;
  if (field.input === "yes") return text === "yes" ? true : text === "no" ? false : null;
  const spec = factSpecs[kind][field.fact];
  if (spec?.type === "sockets") return text.replace(/\bLGA\s+(?=\d)/gi, "LGA").split(/[,\s]+/).filter((one) => one !== "").map((one) => socketOf(one) ?? one);
  if (spec?.type === "socket") return socketOf(text) ?? text;
  if (spec?.type === "chipset") return text.toUpperCase().replace(/\s+/g, "");
  if (field.input === "number" || (spec !== undefined && (spec.type === "whole" || spec.type === "number"))) {
    const number = Number(text);
    return Number.isFinite(number) ? number : text;
  }
  return text;
}

export function draftFacts(kind: Kind, answers: Answers, name: string): { facts: Facts; name: string } | { problem: string } {
  const facts: Record<string, unknown> = { ...nullFacts(kind) };
  for (const field of addFields[kind]) facts[field.fact] = valueOf(field, kind, answers[field.fact]);
  const typed = name.trim();
  const named = typed === "" ? undefined : readName(typed);
  if (named === null) return { problem: "A name is 1 to 60 letters, digits, spaces or . , : + & ( ) ' / _ - and starts with a letter or digit." };
  const tried = applyOps(emptyBuild(), [{ op: "add", kind, ...(named === undefined ? {} : { name: named }), facts }]);
  if ("problem" in tried) {
    const said = tried.problem.replace(/^Part [a-z]+1's /, "").replace(/ \(part [a-z]+1\)/, "");
    const field = addFields[kind].find((one) => said.startsWith(one.fact));
    return { problem: field === undefined ? said : `${field.label}: ${said.slice(field.fact.length).trim()}` };
  }
  const part = tried.build.parts[0] as Part;
  return { facts: part.facts, name: part.name };
}
