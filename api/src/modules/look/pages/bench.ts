import { listed, partName } from "../../bench/names.js";
import type { WallBuild } from "../../bench/on-wall.js";
import { theName } from "../../pieces/guide.js";
import { ofModel, type Bench, type BenchStep, type Fact } from "../../bench/types.js";
import type { FaultKind, Frame } from "../../circuits/live.js";
import { catalogue, stripOf, type Circuit } from "../../circuits/model.js";
import { pinAt } from "../../bench/from-walk.js";
import { drawnNames } from "../../guides/guides.js";
import { isLesson } from "../../guides/lessons.js";
import { onTheBed } from "../../modellibrary/bed.js";
import { bodyOf, clockOf, cut, emptyBody, failedBody, pageOf, subMost, within } from "../parts.js";
import type { LookBody, LookReader, LookRow, LookTab, LookTone } from "../types.js";

export type BenchParts = { read?: (guest: boolean) => Promise<Bench>; phoneTurns?: () => boolean; walks?: () => readonly { title: string; steps: number }[]; shown?: (bench: Bench) => void; build?: (guest: boolean, shows: boolean) => WallBuild | null };

export const benchTitle = "The workbench";
export const staleMs = 5_000;
export const labelsMost = 8;
export const tabsMost = 41;
export const footMost = 3;
const letters = "abcdefghijklmnopqrstuvwxyz";
const tones: Readonly<Record<string, LookTone>> = { red: "bad", yellow: "next", green: "watch", blue: "field", orange: "media", purple: "civic", white: "soft", black: "stone" };
const faultSays: Readonly<Record<FaultKind, string>> = {
  "led-burnt": "burnt out: too much current went through it",
  "resistor-hot": "is smoking: more power than it’s rated for",
  short: "has a short circuit through it",
  "pin-over": "has a pin giving more current than it safely can",
  "supply-limited": "can’t give that much current",
  "reversed-cap": "is in backwards",
  "transistor-over": "is carrying more than it’s rated for",
  "wired-wrong": "is wired in a way that won’t work",
};

export function stepTab(index: number, at: number): string {
  if (index === at) return "bench";
  return `step${letters[Math.floor(index / 26)] ?? "z"}${letters[index % 26]}`;
}

function curly(text: string): string {
  return text.replace(/(\w)'(\w)/g, "$1’$2").replace(/s' /g, "s’ ").replace(/Wi-Fi/g, "Wi\u2011Fi");
}

function lowerThe(title: string): string {
  return title.replace(/^The /, "the ").replace(/^More /, "more ").replace(/^A /, "a ");
}

function bareName(title: string): string {
  const name = title.replace(/^The /, "");
  return `${name.charAt(0).toUpperCase()}${name.slice(1)}`;
}

function pictureKick(bench: Bench): string {
  return bench.draw.by === "picture" && bench.draw.film ? "A Blender film" : "A Blender picture";
}

export function underLine(bench: Bench, turned: boolean): string {
  const what = bench.what === "none" ? "What you’re building" : bench.what === "circuit" ? `Your circuit, ${bench.title}.` : bench.what === "walk" && isLesson(bench.id) ? `${bench.title}.` : ofModel(bench) ? `Putting ${theName(bench.title)} together.` : bench.what === "picture" ? `${pictureKick(bench)} of ${bench.title}.` : bench.what === "model" ? `${bench.title}.` : bench.what === "pc" && !bench.guest ? `Building ${bench.title}.` : `Building ${lowerThe(bench.title)}.`;
  return turned && bench.what !== "none" && bench.what !== "picture" ? `${cut(curly(what), 62)} Your phone turns it.` : curly(what);
}

export function sentencesOf(text: string): string[] {
  return text.split(/(?<=[.?]) /);
}

export function fitted(say: string): { sub: string; over: string } {
  if (say.length <= subMost) return { sub: say, over: "" };
  const all = sentencesOf(say);
  let sub = "";
  let used = 0;
  for (const one of all) {
    const next = sub === "" ? one : `${sub} ${one}`;
    if (next.length > subMost) break;
    sub = next;
    used += 1;
  }
  const space = used === 0 ? say.lastIndexOf(" ", subMost - 1) : -1;
  if (space > 0) return { sub: `${say.slice(0, space)}…`, over: `…${say.slice(space + 1)}` };
  return used === 0 ? { sub: cut(say, subMost), over: "" } : { sub, over: all.slice(used).join(" ") };
}

export function endLabel(circuit: Circuit, hole: string, flat = false): string {
  const pin = pinAt(circuit, hole);
  if (pin !== null) return `Pin ${pin}`;
  const strip = stripOf(hole);
  if (strip === "tp" || strip === "bp") return flat ? "supply +" : "+ rail";
  if (strip === "tn" || strip === "bn") return flat ? "supply −" : "− rail";
  for (const part of circuit.parts) {
    const leg = part.at.findIndex((at) => stripOf(at) === strip);
    const name = leg < 0 ? undefined : catalogue[part.kind].legs[leg];
    if (name !== undefined) return name.length > 1 ? name.toUpperCase() : flat ? (drawnNames(circuit)[part.id] ?? `the ${partName(part, true).toLowerCase()}`) : partName(part, true);
  }
  return hole;
}

type Lit = { parts: string[]; joins: string[] };

export function litOf(bench: Bench): Lit {
  if (bench.flash !== null) return bench.flash.what === "part" ? { parts: [bench.flash.id], joins: [] } : { parts: [], joins: [bench.flash.id] };
  if (bench.stops.length > 0) return { parts: bench.at >= 2 ? [bench.stops[bench.at]?.id ?? ""] : [], joins: [] };
  const step = bench.steps[bench.at - 1];
  return { parts: step?.parts ?? [], joins: step?.joins ?? [] };
}

export function placedOf(bench: Bench): Lit {
  const named = { parts: new Set(bench.steps.flatMap((step) => step.parts)), joins: new Set(bench.steps.flatMap((step) => step.joins)) };
  const done = { parts: new Set(bench.steps.slice(0, bench.at).flatMap((step) => step.parts)), joins: new Set(bench.steps.slice(0, bench.at).flatMap((step) => step.joins)) };
  const all = bench.steps.length === 0 || bench.at === 0;
  const lit = litOf(bench);
  const there = (id: string, kind: keyof Lit) => all || !named[kind].has(id) || done[kind].has(id) || lit[kind].includes(id);
  return { parts: bench.parts.map((part) => part.id).filter((id) => there(id, "parts")), joins: bench.joins.map((join) => join.id).filter((id) => there(id, "joins")) };
}

export function faultLines(frame: Frame | null, bench: Pick<Bench, "parts">): string[] {
  const lines = (frame?.faults ?? []).map((fault) => `The ${lowerFirst(bench.parts.find((part) => part.id === fault.part)?.name ?? fault.part)} ${faultSays[fault.kind]}.`);
  return [...new Set(lines)];
}

function lowerFirst(name: string): string {
  return /^[A-Z][a-z]/.test(name) && !name.startsWith("Pico") ? `${name.charAt(0).toLowerCase()}${name.slice(1)}` : name;
}

function heardRows(bench: Bench): Fact[] {
  return bench.can.heardAt !== null ? [["Heard from it", `at ${clockOf(bench.can.heardAt)}`]] : bench.can.listening ? [["Heard from it", "not yet"]] : [];
}

function toneOf(bench: Bench): LookTone {
  const lit = litOf(bench);
  const join = bench.joins.find((one) => one.id === lit.joins[0]);
  if (bench.can.heardAt !== null) return "watch";
  if (ofModel(bench) || bench.what === "picture") return "media";
  if (join !== undefined && lit.parts.length === 0 && bench.what === "walk") return tones[join.colour] ?? "jarvis";
  return bench.at > 0 && bench.at === bench.steps.length ? "watch" : "jarvis";
}

export function benchDraw(bench: Bench, foot: readonly string[]): Record<string, unknown> {
  const { draw } = bench;
  const lit = litOf(bench);
  const apart = bench.at === 0 ? bench.steps.length > 0 && bench.what !== "circuit" : bench.stops.length > 0 && bench.at === 1;
  const join = draw.by === "circuit" || draw.by === "diagram" ? draw.circuit.wires.find((wire) => wire.id === lit.joins[0]) : undefined;
  const step = bench.steps[bench.at - 1];
  return {
    thing: draw.by,
    id: `${bench.what} ${bench.id ?? ""}`,
    key: bench.key,
    ...(draw.by === "circuit" ? { circuit: draw.circuit, frame: draw.frame, stale: bench.heard !== null && bench.heard >= staleMs } : draw.by === "diagram" ? { circuit: draw.circuit } : draw.by === "pc" ? { build: draw.build } : draw.by === "outline" ? { outline: draw.outline } : draw.by === "picture" ? { film: draw.film } : {}),
    ...(draw.by === "words" ? { say: curly(bench.problem !== undefined ? "It’s under Your models on your phone." : step?.say ?? listed(bench.parts.map((part) => part.name))) || curly(`${bench.steps.length} steps. Say “next step” to start.`) } : {}),
    apart,
    lit,
    placed: placedOf(bench),
    names: Object.fromEntries((draw.by === "diagram" ? bench.parts : apart ? bench.parts.slice(0, labelsMost) : bench.parts.filter((part) => lit.parts.includes(part.id)).slice(0, 2)).map((part) => [part.id, curly(part.name)])),
    ends: join === undefined || (draw.by !== "circuit" && draw.by !== "diagram") ? null : [endLabel(draw.circuit, join.from, draw.by === "diagram"), endLabel(draw.circuit, join.to, draw.by === "diagram")],
    foot: foot.slice(0, footMost).map(curly),
    listening: bench.can.listening,
    heard: bench.can.heardAt === null ? null : clockOf(bench.can.heardAt),
    steps: bench.steps.length === 0 ? bench.stops.map((stop) => stop.name) : ["The parts", ...bench.steps.map((one) => one.short)],
    at: bench.at,
  };
}

function partsBody(bench: Bench): LookBody {
  const count = bench.parts.length;
  const names = listed(bench.parts.map((part) => part.name));
  const big = count === 0 ? `${bench.steps.length} steps` : `${count} ${ofModel(bench) ? "piece" : "part"}${count === 1 ? "" : "s"}`;
  const start = bench.what === "none" ? "" : "Say “next step” to start.";
  return bodyOf({ kick: curly(bareName(bench.title)), big, sub: curly(names === "" ? start : cut(`${names}. ${start}`, subMost)), rows: [...bench.notes, ...(count === 0 ? [] : [["Steps", String(bench.steps.length)] as LookRow])], tone: ofModel(bench) ? "media" : "jarvis", draw: benchDraw(bench, []) });
}

function stepBody(bench: Bench, step: BenchStep): LookBody {
  const words = bench.draw.by === "words";
  const { sub, over } = fitted(step.say);
  const done = step.done === "" ? "" : `Done when: ${step.done}`;
  const foot = [...(over === "" || words ? [] : [over]), ...(words || done === "" ? [] : [done])];
  return bodyOf({ kick: `Step ${bench.at} of ${bench.steps.length}`, big: curly(step.short), sub: curly(words ? done : sub), rows: [...heardRows(bench), ...step.facts.map(([name, value]): Fact => [name, curly(value)])], tone: toneOf(bench), draw: benchDraw(bench, foot) });
}

function circuitBody(bench: Bench): LookBody {
  const frame = bench.draw.by === "circuit" ? bench.draw.frame : null;
  const faults = faultLines(frame, bench);
  const part = bench.at >= 2 ? bench.parts.find((one) => one.id === bench.stops[bench.at]?.id) : undefined;
  const stale = bench.heard !== null && bench.heard >= staleMs;
  const state = frame === null ? "" : !frame.running ? "Paused." : stale ? `Last heard from your phone ${Math.round((bench.heard ?? 0) / 1000)} s ago.` : "Running, as on your phone.";
  const kick = frame?.running === true && !stale ? "Running" : bareName(bench.title);
  const what = listed(bench.parts.map((one) => one.name));
  const sub = faults.length > 0 ? faults.join(" ") : part !== undefined ? [state, partLine(bench, part.id)].filter((one) => one !== "").join(" ") : [state, what === "" ? "" : `${what}.`].filter((one) => one !== "").join(" ");
  const big = part !== undefined ? part.name : faults.length > 0 ? "Needs a look" : bench.at === 1 && bench.stops.length > 0 ? "Taken apart" : `${bench.parts.length} part${bench.parts.length === 1 ? "" : "s"}`;
  return bodyOf({ kick, big: curly(big), sub: curly(cut(sub, subMost)), rows: part?.facts ?? bench.notes, tone: faults.length > 0 ? "bad" : frame?.running === true && !stale ? "watch" : "jarvis", draw: benchDraw(bench, []) });
}

function partLine(bench: Bench, id: string): string {
  if (bench.draw.by !== "circuit") return "";
  const { circuit } = bench.draw;
  const part = circuit.parts.find((one) => one.id === id);
  const strips = new Set((part?.at ?? []).map((hole) => stripOf(hole)));
  const joined = circuit.wires.filter((wire) => strips.has(stripOf(wire.from)) || strips.has(stripOf(wire.to))).length;
  return joined === 0 ? "No wire touches it." : `${joined} wire${joined === 1 ? "" : "s"} go${joined === 1 ? "es" : ""} to it.`;
}

function modelBody(bench: Bench): LookBody {
  const pieces = bench.parts.length;
  const part = bench.at >= 2 ? bench.parts.find((one) => one.id === bench.stops[bench.at]?.id) : undefined;
  const sub = bench.problem !== undefined ? bench.problem : pieces === 1 ? "One piece." : part !== undefined ? `One of ${pieces} pieces, where it sits on the plate.` : bench.parts.every((one) => /^(?:Piece \d+|\d+ small ones)$/.test(one.name)) ? (bench.at === 0 ? `${pieces} pieces. Say “take it apart”.` : `${pieces} pieces, lifted off the plate.`) : cut(`${pieces} pieces: ${listed(bench.parts.map((one) => one.name))}.`, subMost);
  const bed = part === undefined ? bench.notes.find(([name]) => name === onTheBed) : undefined;
  return bodyOf({ kick: "A model", big: part?.name ?? bench.title, sub: cut(bed === undefined ? sub : `${bed[1]}. ${sub}`, subMost), rows: bench.notes, tone: "media", draw: benchDraw(bench, []) });
}

function pictureBody(bench: Bench): LookBody {
  return bodyOf({ kick: pictureKick(bench), big: bench.title, rows: bench.notes, tone: toneOf(bench), draw: benchDraw(bench, []) });
}

export function benchBody(bench: Bench, walks: readonly { title: string; steps: number }[]): LookBody {
  if (bench.what === "none") {
    return emptyBody({
      kick: benchTitle,
      big: "Nothing on it",
      sub: bench.guest ? "While guests are here, a walk-through starts from your phone." : "Say “walk me through the door board”, or open a circuit on your phone.",
      rows: [["Things to build", String(walks.length)], ...(bench.guest ? [] : [["Your PC", "“walk me through my PC”"] as LookRow])],
      draw: { thing: "none", walks: walks.map((one) => ({ name: bareName(one.title), steps: one.steps })) },
    });
  }
  const step = bench.steps[bench.at - 1];
  if (step !== undefined) return stepBody(bench, step);
  if (bench.steps.length > 0) return partsBody(bench);
  if (bench.what === "picture") return pictureBody(bench);
  return bench.what === "model" ? modelBody(bench) : circuitBody(bench);
}

export function benchTabs(bench: Bench, body: LookBody): LookTab[] {
  const names = bench.steps.length > 0 ? ["The parts", ...bench.steps.map((step) => step.short)] : bench.stops.map((stop) => stop.name);
  if (names.length < 2) return [{ id: "bench", name: benchTitle, body }];
  const from = Math.max(0, Math.min(names.length - tabsMost, bench.at - Math.floor(tabsMost / 2)));
  return names.map((name, index): LookTab => ({ id: stepTab(index, bench.at), name: curly(cut(name, 18)), ...(bench.steps.length > 0 ? { chip: index === 0 ? "•" : String(index) } : {}), body: index === bench.at ? body : null })).slice(from, from + tabsMost);
}

export function benchLook(parts: BenchParts): LookReader | undefined {
  const { read } = parts;
  if (read === undefined) return undefined;
  return async ({ guest, now }) => {
    const bench = await within(read(guest));
    const page = { id: "bench", title: benchTitle, bar: "steps" as const, now, opens: "bench", guest };
    if (bench === null) return pageOf({ ...page, under: "", tabs: [{ id: "bench", name: benchTitle, body: failedBody("the workbench") }] });
    parts.shown?.(bench);
    const plain = benchBody(bench, parts.walks?.() ?? []);
    const build = bench.what === "walk" ? (parts.build?.(guest, plain.draw?.thing === "circuit" && plain.draw.apart !== true) ?? null) : null;
    const body = build === null || plain.draw === null ? plain : { ...plain, draw: { ...plain.draw, build } };
    return pageOf({ ...page, under: underLine(bench, parts.phoneTurns?.() === true), tabs: benchTabs(bench, body) });
  };
}
