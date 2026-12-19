import { randomBytes } from "node:crypto";
import { factNames, factSpecs, placesOf, spotsOf, type Build, type Kind, type Part, type PlugKind } from "./model.js";

export const photoWaitMs = 90_000;
export const photoWorkMs = 150_000;
export const answerKeptMs = 10 * 60_000;
export const mostChecksADay = 20;
export const mostFindings = 20;
export const checkIdPattern = /^[0-9a-f]{16}$/;

export const photoKinds = ["inside", "label"] as const;
export const sureWords = ["high", "medium", "low"] as const;
export const findingKinds = ["missing-part", "extra-part", "wrong-place", "unplugged", "wrong-socket", "fact-differs", "cant-see", "matches"] as const;
export const labelFindings: readonly FindingKind[] = ["fact-differs", "cant-see", "matches"];
export const jarvisFailures = ["claude-failed", "bad-answer", "too-slow", "guest", "locked"] as const;
export const failureWords = [...jarvisFailures, "no-jarvis"] as const;

export type PhotoKind = (typeof photoKinds)[number];
export type Sure = (typeof sureWords)[number];
export type FindingKind = (typeof findingKinds)[number];
export type Failure = (typeof failureWords)[number];
export type Field = "part" | "place" | "plug" | "fact";
export type Finding = { kind: FindingKind; part?: string; place?: string; plug?: string; fact?: string; sure: Sure };
export type PhotoAnswer = { sure: Sure; kind: PhotoKind; findings: Finding[] };
export type ComparedFact = { fact: string; name: string; value: string };
export type ComparedPart = { id: string; kind: Kind; name: string; at: string[]; facts: ComparedFact[] };
export type ComparedPlace = { id: string; holds: Kind };
export type ComparedPlug = { id: string; kind: PlugKind; from: string; to: string };
export type Compared = { kind: PhotoKind; parts: ComparedPart[]; places: ComparedPlace[]; plugs: ComparedPlug[] };
export type PhotoView = { state: "waiting" } | { state: "answered"; answer: PhotoAnswer } | { state: "failed"; why: Failure };
export type Taken = { id: string; bytes: Buffer; width: number; height: number; build: Compared };
export type Added = { check: string } | { refused: "busy" | "day" };
export type Changed = "done" | "unknown" | "wrong state";

export const shapes: Readonly<Record<FindingKind, readonly (readonly Field[])[]>> = {
  "missing-part": [["part"]],
  "extra-part": [[], ["place"]],
  "wrong-place": [["part"], ["part", "place"]],
  unplugged: [["plug"]],
  "wrong-socket": [["plug"]],
  "fact-differs": [["part", "fact"]],
  "cant-see": [[], ["part"], ["place"], ["plug"], ["part", "fact"]],
  matches: [["part"], ["part", "fact"], ["plug"]],
};

const fieldOrder: readonly Field[] = ["part", "place", "plug", "fact"];

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function oneOf<T extends string>(words: readonly T[], value: unknown): value is T {
  return typeof value === "string" && (words as readonly string[]).includes(value);
}

function amount(value: number): string {
  return String(Number(value.toPrecision(4)));
}

export function factValue(fact: string, kind: Kind, value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const spec = factSpecs[kind][fact];
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (typeof value === "number") return spec !== undefined && "unit" in spec && spec.unit !== undefined ? `${amount(value)} ${spec.unit}` : amount(value);
  if (typeof value === "string") return value;
  if (fact === "m2" && Array.isArray(value)) {
    if (value.length === 0) return "none";
    return (value as { id: string; sizes: string | null; pcie: boolean | null; sata: boolean | null; turnsOff: string[] | null }[])
      .map((slot) => {
        const about = [slot.sizes, slot.pcie === true ? "PCIe" : slot.pcie === false ? "no PCIe" : null, slot.sata === true ? "SATA" : slot.sata === false ? "no SATA" : null, slot.turnsOff === null ? null : slot.turnsOff.length === 0 ? "turns nothing off" : `turns off ${slot.turnsOff.join(" and ")}`].filter((one) => one !== null);
        return about.length === 0 ? slot.id : `${slot.id} (${about.join(", ")})`;
      })
      .join("; ");
  }
  if (Array.isArray(value)) return value.length === 0 ? "none" : value.join(", ");
  if (fact === "power" && isObject(value)) {
    const sockets = [value.hpwr ? `${value.hpwr} × 16-pin` : "", value.eight ? `${value.eight} × 8-pin` : "", value.six ? `${value.six} × 6-pin` : ""].filter((one) => one !== "");
    return sockets.length === 0 ? "none" : sockets.join(", ");
  }
  return null;
}

function comparedPart(build: Build, part: Part): ComparedPart {
  const spots = spotsOf(build, part);
  const at = "spots" in spots ? spots.spots : part.at === null ? [] : [part.at];
  const facts: ComparedFact[] = [];
  for (const [fact, value] of Object.entries(part.facts as Record<string, unknown>)) {
    const shown = factValue(fact, part.kind, value);
    if (shown !== null) facts.push({ fact, name: factNames[fact] ?? fact, value: shown });
  }
  return { id: part.id, kind: part.kind, name: part.name, at, facts };
}

export function comparedOf(build: Build, kind: PhotoKind, partId: string | null): Compared | null {
  if (kind === "label") {
    const part = build.parts.find((one) => one.id === partId);
    return part === undefined ? null : { kind, parts: [comparedPart(build, part)], places: [], plugs: [] };
  }
  if (partId !== null || !build.parts.some((part) => part.at !== null)) return null;
  const parts = build.parts.filter((part) => part.at !== null || part.kind === "case").map((part) => comparedPart(build, part));
  const ids = new Set(parts.map((part) => part.id));
  const plugs = build.plugs.filter((plug) => ids.has(plug.from) && ids.has(plug.to.slice(0, plug.to.indexOf(".")))).map((plug) => ({ ...plug }));
  const places = placesOf(build).map((place) => ({ id: place.id, holds: place.holds }));
  return { kind, parts, places, plugs };
}

function readFinding(value: unknown, compared: Compared): Finding | null {
  if (!isObject(value) || !oneOf(findingKinds, value.kind) || !oneOf(sureWords, value.sure)) return null;
  if (compared.kind === "label" && !labelFindings.includes(value.kind)) return null;
  const keys = Object.keys(value);
  if (keys.some((key) => key !== "kind" && key !== "sure" && !(fieldOrder as readonly string[]).includes(key))) return null;
  const present = fieldOrder.filter((field) => Object.hasOwn(value, field));
  if (!shapes[value.kind].some((shape) => shape.length === present.length && shape.every((field) => present.includes(field)))) return null;
  const finding: Finding = { kind: value.kind, sure: value.sure };
  let part: ComparedPart | undefined;
  if (value.part !== undefined) {
    part = typeof value.part === "string" ? compared.parts.find((one) => one.id === value.part) : undefined;
    if (part === undefined) return null;
    if ((value.kind === "missing-part" || value.kind === "wrong-place") && part.at.length === 0) return null;
    finding.part = part.id;
  }
  if (value.place !== undefined) {
    const place = typeof value.place === "string" ? compared.places.find((one) => one.id === value.place) : undefined;
    if (place === undefined) return null;
    if (value.kind === "wrong-place" && (part === undefined || place.holds !== part.kind || part.at.includes(place.id))) return null;
    finding.place = place.id;
  }
  if (value.plug !== undefined) {
    const plug = typeof value.plug === "string" ? compared.plugs.find((one) => one.id === value.plug) : undefined;
    if (plug === undefined) return null;
    finding.plug = plug.id;
  }
  if (value.fact !== undefined) {
    const fact = typeof value.fact === "string" && part !== undefined ? part.facts.find((one) => one.fact === value.fact) : undefined;
    if (fact === undefined) return null;
    finding.fact = fact.fact;
  }
  return finding;
}

export function readPhotoAnswer(value: unknown, compared: Compared): PhotoAnswer | null {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "findings,kind,sure") return null;
  if (!oneOf(sureWords, value.sure) || value.kind !== compared.kind || !Array.isArray(value.findings) || value.findings.length > mostFindings) return null;
  const findings: Finding[] = [];
  for (const one of value.findings as unknown[]) {
    const finding = readFinding(one, compared);
    if (finding === null) return null;
    findings.push(finding);
  }
  return { sure: value.sure, kind: compared.kind, findings };
}

type Entry = { id: string; bytes: Buffer | null; width: number; height: number; build: Compared; at: number; state: "waiting" | "taken" | "answered" | "failed"; answer: PhotoAnswer | null; why: Failure | null };

export type PcPhotoDesk = {
  add(photo: { bytes: Buffer; width: number; height: number }, build: Compared, at: number): Added;
  take(at: number): Taken | null;
  drop(why: "guest" | "locked", at: number): boolean;
  answer(id: string, answer: unknown, at: number): Changed | "bad answer";
  fail(id: string, why: Failure, at: number): Changed;
  view(id: string, at: number): PhotoView | null;
  waitForWork(ms: number, signal: AbortSignal): Promise<void>;
  sweep(at: number): void;
  held(): { checks: number; bytes: number; today: number };
};

function dayOf(at: number): string {
  return new Date(at).toISOString().slice(0, 10);
}

export function createPcPhotoDesk(): PcPhotoDesk {
  let entry: Entry | null = null;
  let day = { date: "", count: 0 };
  const waiters = new Set<() => void>();

  function end(one: Entry, why: Failure, at: number): void {
    one.bytes = null;
    one.state = "failed";
    one.why = why;
    one.at = at;
  }

  function sweep(at: number): void {
    if (entry === null) return;
    const age = at - entry.at;
    if (age < 0) {
      entry.bytes = null;
      entry = null;
      return;
    }
    if (entry.state === "waiting" && age >= photoWaitMs) end(entry, "no-jarvis", at);
    else if (entry.state === "taken" && age >= photoWorkMs) end(entry, "too-slow", at);
    else if ((entry.state === "answered" || entry.state === "failed") && age >= answerKeptMs) entry = null;
  }

  return {
    add(photo, build, at) {
      sweep(at);
      if (entry !== null && (entry.state === "waiting" || entry.state === "taken")) return { refused: "busy" };
      if (day.date !== dayOf(at)) day = { date: dayOf(at), count: 0 };
      if (day.count >= mostChecksADay) return { refused: "day" };
      day.count += 1;
      entry = { id: randomBytes(8).toString("hex"), bytes: photo.bytes, width: photo.width, height: photo.height, build, at, state: "waiting", answer: null, why: null };
      for (const wake of [...waiters]) wake();
      return { check: entry.id };
    },
    take(at) {
      sweep(at);
      if (entry === null || entry.state !== "waiting" || entry.bytes === null) return null;
      const bytes = entry.bytes;
      entry.bytes = null;
      entry.state = "taken";
      entry.at = at;
      return { id: entry.id, bytes, width: entry.width, height: entry.height, build: entry.build };
    },
    drop(why, at) {
      sweep(at);
      if (entry === null || entry.state !== "waiting") return false;
      end(entry, why, at);
      return true;
    },
    answer(id, answer, at) {
      sweep(at);
      if (entry === null || entry.id !== id) return "unknown";
      if (entry.state !== "taken") return "wrong state";
      const read = readPhotoAnswer(answer, entry.build);
      if (read === null) {
        end(entry, "bad-answer", at);
        return "bad answer";
      }
      entry.state = "answered";
      entry.answer = read;
      entry.at = at;
      return "done";
    },
    fail(id, why, at) {
      sweep(at);
      if (entry === null || entry.id !== id) return "unknown";
      if (entry.state !== "taken") return "wrong state";
      end(entry, why, at);
      return "done";
    },
    view(id, at) {
      sweep(at);
      if (entry === null || entry.id !== id) return null;
      if (entry.state === "answered" && entry.answer !== null) {
        const answer = entry.answer;
        entry = null;
        return { state: "answered", answer };
      }
      if (entry.state === "failed" && entry.why !== null) {
        const why = entry.why;
        entry = null;
        return { state: "failed", why };
      }
      return { state: "waiting" };
    },
    waitForWork(ms, signal) {
      return new Promise((resolve) => {
        if (signal.aborted) return resolve();
        const done = () => {
          clearTimeout(timer);
          waiters.delete(done);
          signal.removeEventListener("abort", done);
          resolve();
        };
        const timer = setTimeout(done, ms);
        waiters.add(done);
        signal.addEventListener("abort", done, { once: true });
      });
    },
    sweep,
    held: () => ({ checks: entry === null ? 0 : 1, bytes: entry?.bytes?.length ?? 0, today: day.date === "" ? 0 : day.count }),
  };
}
