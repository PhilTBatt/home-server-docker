import type { StepKind, StepMark } from "../benchcam/types.js";
import { flatHeights, flatTall } from "../benchcam/flat.js";
import { askHub, loginWords, type Ask } from "./api.js";
import { holePoint, pitch, resistorBands, rowNames, wireBend } from "./geometry.js";
import { columnsOf, isHole, taken, wireColours, type Board, type Circuit, type Hole, type LedColour, type Part, type Wire, type WireColour } from "./model.js";
import { cleaned } from "./owned.js";
import { practiceStarter, starters } from "./starters.js";

export type Slip = "hole" | "colour" | "place" | "rail";
export type Fit = { step: string; how: "right" | "out" | Slip };
export type PracticeStep = { id: string; kind: StepKind; mark: StepMark | null };
export type Practice = { steps: readonly PracticeStep[]; at: number };
export type Piece = { what: "part"; part: Part } | { what: "wire"; wire: Wire } | { what: "lead" };
export type OnBoard = { circuit: Circuit; lead: boolean };
export type OpenWalk = { guide: string; title: string; id: string; step: number; of: number; key: number; kind: StepKind; apart: boolean };
export type Spot = { x: number; y: number };
export type Shape = { what: "area"; points: readonly Spot[]; fill: string } | { what: "disc"; x: number; y: number; r: number; fill: string } | { what: "line"; points: readonly Spot[]; wide: number; fill: string };
export type Lettering = { x: number; y: number; text: string; size: number; fill: string };

export const practiceGuide = `starter-${practiceStarter}`;
export const practiceHash = "#practice";
export const slips: readonly Slip[] = ["hole", "colour", "place", "rail"];
export const around = 3.2;

const stepKinds: readonly StepKind[] = ["part", "wire", "check", "look", "power", "words", "piece", "solder"];
const oneOut: readonly number[] = [1, -1];
const farOut: readonly number[] = [4, 5, -4, -5, 3, 2];
const otherWire: Readonly<Record<WireColour, WireColour>> = { red: "blue", black: "yellow", blue: "red", green: "red", yellow: "blue", orange: "blue", white: "red", purple: "yellow" };
const otherLed: Readonly<Record<LedColour, LedColour>> = { red: "green", yellow: "blue", green: "red", blue: "red", white: "red" };
const otherOhms = 10_000;
const otherRail: Readonly<Record<string, string>> = { tp: "tn", tn: "tp", bp: "bn", bn: "bp" };

export function practiceCircuit(): Circuit {
  return (starters.find((one) => one.id === practiceStarter) as (typeof starters)[number]).circuit;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isShort(value: unknown, most: number): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= most;
}

function whole(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export const carryOnThere = "The Carry on button is on your phone.";

export function readOpenWalk(value: unknown): { open: OpenWalk | null } | null {
  if (!isObject(value)) return null;
  const open = value.open;
  if (open === null) return { open: null };
  if (!isObject(open) || !isShort(open.guide, 60) || !isShort(open.title, 120) || !isShort(open.id, 80) || !whole(open.step) || !whole(open.of) || !whole(open.key) || open.step < 1 || open.step > open.of) return null;
  const kind = stepKinds.find((one) => one === open.kind) ?? "words";
  return { open: { guide: open.guide, title: open.title, id: open.id, step: open.step, of: open.of, key: open.key, kind, apart: open.apart === true } };
}

export function practiceFrom(steps: readonly PracticeStep[], walk: OpenWalk): Practice {
  const found = steps.findIndex((step) => step.id === walk.id);
  return { steps, at: walk.apart ? -1 : found === -1 ? walk.step - 1 : found };
}

export function readMoved(value: unknown): { open: OpenWalk | null; held: string | null } | null {
  const walk = readOpenWalk(value);
  if (walk === null) return null;
  const { held, say } = value as { held?: unknown; say?: unknown };
  return { ...walk, held: held === true && isShort(say, 1000) ? `${say} ${carryOnThere}` : null };
}

function readMark(value: unknown): StepMark | null {
  if (!isObject(value) || !Array.isArray(value.holes) || !value.holes.every((hole) => isShort(hole, 4))) return null;
  const wire = isObject(value.wire) && isShort(value.wire.from, 4) && isShort(value.wire.to, 4) && wireColours.some((colour) => colour === (value.wire as Record<string, unknown>).colour) ? { from: value.wire.from, to: value.wire.to, colour: value.wire.colour as WireColour } : null;
  return { holes: value.holes as Hole[], wire, part: isShort(value.part, 12) ? value.part : null };
}

export function readSteps(value: unknown): PracticeStep[] | null {
  if (!isObject(value) || !Array.isArray(value.steps) || value.steps.length === 0 || value.steps.length > 240) return null;
  const steps: PracticeStep[] = [];
  for (const one of value.steps as unknown[]) {
    if (!isObject(one) || !isShort(one.id, 80)) return null;
    const kind = stepKinds.find((known) => known === one.kind);
    if (kind === undefined) return null;
    steps.push({ id: one.id, kind, mark: readMark(one.mark) });
  }
  return steps;
}

export function readFits(value: unknown): Fit[] {
  if (!Array.isArray(value)) return [];
  const known: readonly string[] = ["right", "out", ...slips];
  return (value as unknown[]).slice(0, 240).filter((one): one is Fit => isObject(one) && isShort(one.step, 80) && typeof one.how === "string" && known.includes(one.how)).map((one) => ({ step: one.step, how: one.how }));
}

function split(hole: Hole): { row: string; column: number } {
  const found = /^([a-z]+)(\d+)$/.exec(hole) as RegExpExecArray;
  return { row: found[1] as string, column: Number(found[2]) };
}

const isRail = (hole: Hole): boolean => otherRail[split(hole).row] !== undefined;

const inGap = (hole: Hole): boolean => isRail(hole) && split(hole).column % 6 === 0;

function along(hole: Hole, by: number): Hole {
  const { row, column } = split(hole);
  return `${row}${column + by}`;
}

function free(circuit: Circuit, holes: readonly Hole[], own: readonly Hole[]): boolean {
  const used = own.length > 4 ? new Map() : taken(circuit);
  return holes.every((hole) => isHole(circuit.board, hole) && !inGap(hole) && (own.includes(hole) || !used.has(hole)));
}

function moved(circuit: Circuit, holes: readonly Hole[], moves: readonly number[], rails: boolean): Hole[] | null {
  for (const by of moves) {
    const next = holes.map((hole) => (!rails && isRail(hole) ? hole : along(hole, by)));
    if (free(circuit, next, holes)) return next;
  }
  return null;
}

export function pieceOf(circuit: Circuit, step: PracticeStep, how: "right" | Slip = "right"): Piece | null {
  if (step.kind === "power") return how === "right" ? { what: "lead" } : null;
  if (step.kind === "part") {
    const part = circuit.parts.find((one) => one.id === step.mark?.part);
    if (part === undefined) return null;
    if (how === "right") return { what: "part", part };
    if (how === "rail") return null;
    if (how === "colour") {
      if (part.kind === "led") return { what: "part", part: { ...part, colour: otherLed[part.colour ?? "red"] } };
      return part.kind === "resistor" ? { what: "part", part: { ...part, value: part.value === otherOhms ? 330 : otherOhms } } : null;
    }
    const at = moved(circuit, part.at, how === "hole" ? oneOut : farOut, true);
    return at === null ? null : { what: "part", part: { ...part, at } };
  }
  if (step.kind !== "wire") return null;
  const mark = step.mark?.wire ?? null;
  const wire = mark === null ? undefined : circuit.wires.find((one) => one.from === mark.from && one.to === mark.to);
  if (wire === undefined) return null;
  if (how === "right") return { what: "wire", wire };
  if (how === "colour") return { what: "wire", wire: { ...wire, colour: otherWire[wire.colour] } };
  if (how === "rail") {
    if (!isRail(wire.from) && !isRail(wire.to)) return null;
    const ends = [wire.from, wire.to].map((hole) => (isRail(hole) ? `${otherRail[split(hole).row]}${split(hole).column}` : hole)) as [Hole, Hole];
    return free(circuit, ends, [wire.from, wire.to]) ? { what: "wire", wire: { ...wire, from: ends[0], to: ends[1] } } : null;
  }
  const ends = moved(circuit, [wire.from, wire.to], how === "hole" ? oneOut : farOut, how === "place");
  return ends === null ? null : { what: "wire", wire: { ...wire, from: ends[0] as Hole, to: ends[1] as Hole } };
}

const hasPiece = (step: PracticeStep): boolean => step.kind === "part" || step.kind === "wire" || step.kind === "power";
const fitOf = (fits: readonly Fit[], step: string): Fit | undefined => fits.find((one) => one.step === step);
const isIn = (fit: Fit | undefined): boolean => fit !== undefined && fit.how !== "out";
const withFit = (fits: readonly Fit[], next: Fit): Fit[] => [...fits.filter((one) => one.step !== next.step), next];

export function followed({ steps, at }: Practice, fits: readonly Fit[]): Fit[] {
  const known = fits.filter((fit) => steps.some((step) => step.id === fit.step));
  const passed = steps.slice(0, Math.max(0, at)).filter((step) => hasPiece(step) && fitOf(known, step.id) === undefined);
  return [...known, ...passed.map((step): Fit => ({ step: step.id, how: "right" }))];
}

export function targetOf({ steps, at }: Practice, fits: readonly Fit[]): PracticeStep | null {
  const reached = steps.slice(0, at + 1).filter(hasPiece);
  const missing = reached.find((step) => !isIn(fitOf(fits, step.id)));
  if (missing !== undefined) return missing;
  return [...reached].reverse().find((step) => fitOf(fits, step.id)?.how !== "right") ?? null;
}

export function fitted(practice: Practice, fits: readonly Fit[], how: "right" | Slip, circuit: Circuit = practiceCircuit()): Fit[] {
  const step = targetOf(practice, fits);
  return step === null || pieceOf(circuit, step, how) === null ? [...fits] : withFit(fits, { step: step.id, how });
}

export function takenOut(fits: readonly Fit[]): Fit[] {
  const last = [...fits].reverse().find(isIn);
  return last === undefined ? [...fits] : withFit(fits, { step: last.step, how: "out" });
}

export function waysWrong(practice: Practice, fits: readonly Fit[], circuit: Circuit = practiceCircuit()): Slip[] {
  const step = targetOf(practice, fits);
  return step === null ? [] : slips.filter((how) => pieceOf(circuit, step, how) !== null);
}

export function boardNow(steps: readonly PracticeStep[], fits: readonly Fit[], circuit: Circuit = practiceCircuit()): OnBoard {
  const parts: Part[] = [];
  const wires: Wire[] = [];
  let lead = false;
  for (const fit of fits) {
    const step = steps.find((one) => one.id === fit.step);
    const piece = step === undefined || fit.how === "out" ? null : pieceOf(circuit, step, fit.how);
    if (piece?.what === "part") parts.push(piece.part);
    if (piece?.what === "wire") wires.push(piece.wire);
    if (piece?.what === "lead") lead = true;
  }
  return { circuit: { ...circuit, parts, wires }, lead };
}

export function isLit({ circuit, lead }: OnBoard, whole: Circuit = practiceCircuit()): boolean {
  const same = (part: Part): boolean => circuit.parts.some((one) => one.id === part.id && one.at.join() === part.at.join());
  const joined = (wire: Wire): boolean => circuit.wires.some((one) => one.from === wire.from && one.to === wire.to);
  return lead && whole.parts.every(same) && whole.wires.every(joined);
}

export type News = "nothing-to-fit" | "waiting" | "lit" | "dark" | Exclude<Fit["how"], "out">;

export function newsOf(practice: Practice, fits: readonly Fit[]): News {
  const step = practice.steps[practice.at];
  if (step === undefined || !hasPiece(step)) return "nothing-to-fit";
  const how = fitOf(fits, step.id)?.how;
  if (how === undefined || how === "out") return "waiting";
  return step.kind !== "power" ? how : isLit(boardNow(practice.steps, fits)) ? "lit" : "dark";
}

const plastic = "#ece8dc";
const dark = "#17181a";
const metal = "#aab1b8";
const pitchMm = 2.54;
const boardMm: Readonly<Record<Board, number>> = { half: 83, full: 165 };

const unit = (hole: Hole): Spot => {
  const at = holePoint(hole);
  return { x: at.x / pitch - 1, y: at.y / pitch };
};

function box(x: number, y: number, width: number, height: number, fill: string): Shape {
  return { what: "area", points: [{ x, y }, { x: x + width, y }, { x: x + width, y: y + height }, { x, y: y + height }], fill };
}

export function plasticOf(board: Board): { x: number; y: number; width: number; height: number } {
  const width = boardMm[board] / pitchMm;
  const height = 55 / pitchMm;
  return { x: (columnsOf(board) - 1 - width) / 2, y: (flatTall - height) / 2, width, height };
}

export function boardShapes(board: Board): Shape[] {
  const { x, y, width, height } = plasticOf(board);
  const last = columnsOf(board) - 1;
  const shapes: Shape[] = [box(x, y, width, height, plastic), box(x, 7.9, width, 1.2, "#d3cdbd")];
  for (const [at, hue] of [[-0.62, "#2458c0"], [1.62, "#d02f26"], [15.38, "#2458c0"], [17.62, "#d02f26"]] as const) shapes.push(box(-0.4, at - 0.05, last + 0.8, 0.1, hue));
  for (let row = 0; row < rowNames.length; row += 1) {
    for (let column = 0; column <= last; column += 1) if (!inGap(`${rowNames[row]}${column + 1}`)) shapes.push(box(column - 0.21, (flatHeights[row] as number) - 0.21, 0.42, 0.42, dark));
  }
  return shapes;
}

export function lettering(board: Board): Lettering[] {
  const { x, width } = plasticOf(board);
  const words: Lettering[] = [];
  const fill = "#8d8673";
  for (let column = 1; column <= columnsOf(board); column += column === 1 ? 4 : 5) for (const y of [2.12, 15]) words.push({ x: column - 1, y, text: String(column), size: 0.4, fill });
  rowNames.forEach((row, index) => {
    if (row.length > 1) return;
    for (const side of [x + 0.6, x + width - 0.6]) words.push({ x: side, y: flatHeights[index] as number, text: row, size: 0.42, fill });
  });
  return words;
}

function darker(hex: string): string {
  return `#${[1, 3, 5].map((at) => Math.round(Number.parseInt(hex.slice(at, at + 2), 16) * 0.62).toString(16).padStart(2, "0")).join("")}`;
}

function picoShapes(part: Part): Shape[] {
  const pins = part.at.map(unit);
  const left = Math.min(...pins.map((pin) => pin.x)) - 0.54;
  const top = Math.min(...pins.map((pin) => pin.y)) - 0.63;
  return [
    box(left, top, 20.08, 8.26, "#14603d"),
    ...pins.map((pin): Shape => ({ what: "disc", x: pin.x, y: pin.y, r: 0.32, fill: "#a9832f" })),
    box(left - 0.5, top + 2.65, 2.2, 2.96, "#868c93"),
    box(left + 7.6, top + 2.75, 2.75, 2.75, "#1f2124"),
    box(left + 13.6, top + 1.95, 4.4, 4.4, "#969ca3"),
    { what: "disc", x: left + 4.2, y: top + 2.9, r: 0.6, fill: "#eef0f2" },
  ];
}

function resistorShapes(part: Part, bands: Readonly<Record<string, string>>): Shape[] {
  const [from, to] = part.at.map(unit) as [Spot, Spot];
  const span = Math.hypot(to.x - from.x, to.y - from.y);
  const on = (share: number, off = 0): Spot => ({ x: (from.x + to.x) / 2 + ((to.x - from.x) * share - (to.y - from.y) * off) / span, y: (from.y + to.y) / 2 + ((to.y - from.y) * share + (to.x - from.x) * off) / span });
  const places = [-0.9, -0.38, 0.14, 0.92];
  return [
    { what: "line", points: [from, to], wide: 0.24, fill: metal },
    { what: "line", points: [on(-0.87), on(0.87)], wide: 0.92, fill: "#d6bb88" },
    ...resistorBands(part.value ?? 0).map((band, index): Shape => {
      const at = places[index] as number;
      return { what: "area", points: [on(at - 0.1, -0.46), on(at + 0.1, -0.46), on(at + 0.1, 0.46), on(at - 0.1, 0.46)], fill: bands[band] ?? dark };
    }),
  ];
}

function ledShapes(part: Part, hues: Readonly<Record<LedColour, { fill: string; rim: string; lens: string }>>, lit: boolean): Shape[] {
  const [long, short] = part.at.map(unit) as [Spot, Spot];
  const middle = { x: (long.x + short.x) / 2, y: (long.y + short.y) / 2 };
  const turn = Math.atan2(short.y - long.y, short.x - long.x);
  const flat = 0.42;
  const rim = Array.from({ length: 33 }, (_, index) => turn + flat + ((2 * Math.PI - 2 * flat) * index) / 32).map((angle) => ({ x: middle.x + 1.14 * Math.cos(angle), y: middle.y + 1.14 * Math.sin(angle) }));
  const hue = hues[part.colour ?? "red"];
  return [
    { what: "line", points: [long, short], wide: 0.24, fill: metal },
    { what: "area", points: rim, fill: hue.rim },
    { what: "disc", x: middle.x, y: middle.y, r: 0.96, fill: lit ? hue.lens : hue.fill },
    { what: "disc", x: middle.x - 0.25, y: middle.y - 0.28, r: lit ? 0.5 : 0.2, fill: lit ? "#fff4f0" : hue.lens },
  ];
}

function wireShapes(wire: Wire, hues: Readonly<Record<WireColour, string>>): Shape[] {
  const from = unit(wire.from);
  const to = unit(wire.to);
  const at = wireBend(wire);
  const bend = { x: at.x / pitch - 1, y: at.y / pitch };
  const points = Array.from({ length: 17 }, (_, index) => {
    const t = index / 16;
    return { x: (1 - t) * (1 - t) * from.x + 2 * (1 - t) * t * bend.x + t * t * to.x, y: (1 - t) * (1 - t) * from.y + 2 * (1 - t) * t * bend.y + t * t * to.y };
  });
  const hue = hues[wire.colour];
  return [
    { what: "line", points, wide: 0.58, fill: darker(hue) },
    { what: "line", points, wide: 0.48, fill: hue },
    ...[from, to].map((end): Shape => ({ what: "disc", x: end.x, y: end.y, r: 0.13, fill: metal })),
  ];
}

export type Hues = { wires: Readonly<Record<WireColour, string>>; leds: Readonly<Record<LedColour, { fill: string; rim: string; lens: string }>>; bands: Readonly<Record<string, string>> };

export function pieceShapes(now: OnBoard, hues: Hues, lit = isLit(now)): Shape[] {
  const pico = now.circuit.parts.find((part) => part.kind === "pico");
  const lead: Shape[] = [];
  if (now.lead) {
    const pins = pico?.at.map(unit) ?? [{ x: 0, y: 8.5 }];
    const left = Math.min(...pins.map((pin) => pin.x)) - 1;
    lead.push({ what: "line", points: [{ x: -around - 4, y: 8.5 }, { x: left - 2, y: 8.5 }], wide: 1.4, fill: "#2a2c30" }, box(left - 2.4, 6.6, 2.4, 3.8, "#2a2c30"));
  }
  const rest = now.circuit.parts.filter((part) => part.kind !== "pico");
  return [...(pico === undefined ? [] : picoShapes(pico)), ...lead, ...rest.flatMap((part) => (part.kind === "resistor" ? resistorShapes(part, hues.bands) : part.kind === "led" ? ledShapes(part, hues.leds, lit) : [])), ...now.circuit.wires.flatMap((wire) => wireShapes(wire, hues.wires))];
}

export type Eye = "off" | "finding" | "on" | "lost" | "switched-off";
export type Refusal = { words: string; login: boolean; away: boolean };
export type Answer<T> = { ok: true; value: T } | ({ ok: false } & Refusal);

const eyes: readonly Eye[] = ["off", "finding", "on", "lost"];
export const awayWords = "The hub isn't answering. Still trying.";

function refusal(status: number | null, json: unknown): Refusal {
  if (status === null || status >= 500) return { words: awayWords, login: false, away: true };
  if (status === 401) return { words: loginWords, login: true, away: false };
  const said = isObject(json) && isShort(json.error, 200) ? cleaned(json.error) : "The hub said no";
  return { words: /[.!?]$/.test(said) ? said : `${said}.`, login: false, away: false };
}

const isOff = (value: unknown): boolean => isObject(value) && value.off === true;

export function createPracticeHub(ask: Ask = askHub) {
  const asked = async <T>(method: string, path: string, body: unknown, read: (json: unknown) => T | null, off?: T): Promise<Answer<T>> => {
    const reply = await ask(method, path, body);
    if (off !== undefined && reply?.status === 404 && isOff(reply.json)) return { ok: true, value: off };
    if (reply === null || reply.status < 200 || reply.status > 299) return { ok: false, ...refusal(reply?.status ?? null, reply?.json) };
    const value = read(reply.json);
    return value === null ? { ok: false, words: "The hub's answer wasn't what this page expects. Reload the page.", login: false, away: false } : { ok: true, value };
  };
  return {
    open: () => asked("GET", "/api/guides/open", undefined, readOpenWalk),
    start: () => asked("POST", "/api/guides/open", { starter: practiceStarter }, readOpenWalk),
    steps: () => asked("GET", `/api/guides/${practiceGuide}`, undefined, readSteps),
    next: () => asked("POST", "/api/guides/open/move", { to: "next" }, readMoved),
    close: () => asked("DELETE", "/api/guides/open", undefined, readOpenWalk),
    eye: () => asked("GET", "/api/benchcam/", undefined, (json): Eye | null => (isObject(json) ? (eyes.find((one) => one === json.camera) ?? "off") : null), "switched-off"),
  };
}

export type PracticeHub = ReturnType<typeof createPracticeHub>;
export type Looked = { what: "refused"; why: Refusal } | { what: "still-refused" } | { what: "open"; walk: OpenWalk | null; eye: Eye | null };

const eyeEvery = 4;

export function createLooker(hub: Pick<PracticeHub, "eye" | "open">): () => Promise<Looked> {
  let turn = 0;
  let barred = false;
  let eye: Eye | null = null;
  return async () => {
    const asks = turn % eyeEvery === 0;
    turn += 1;
    if (asks) {
      const seen = await hub.eye();
      barred = !seen.ok;
      if (!seen.ok) return { what: "refused", why: seen };
      eye = seen.value;
    }
    if (barred) return { what: "still-refused" };
    const open = await hub.open();
    return open.ok ? { what: "open", walk: open.value.open, eye } : { what: "refused", why: open };
  };
}
