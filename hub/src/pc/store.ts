import { applyOps, changeWords, emptyBuild, kindNames, limits, nextId, onlyOne, placesOf, placeWords, plugNames, readBuild, readName as readModelName, socketsOf, socketWords, an, type Build, type Facts, type Have, type Kind, type Op, type Part, type PartOf, type PlugKind, type StorageFacts } from "./model.js";
import { checkBuild, driveFit, type Check, type RuleId } from "./check.js";
import { againWords, binnedWords, readTrying, retryAfter, retryDelay, trying, wasSent, type Trying } from "../studio/autosave.js";
import { merges, mostSteps, redone, remembered, undone, undoWords, you } from "../studio/history.js";

export { mostSteps, retryAfter, retryDelay, you };

export type Draft = { kind: Kind; name: string; ref: string | null; guess: boolean; facts: Facts; have: Have };
export type Hand = { what: "new"; draft: Draft } | { what: "move"; id: string };
export type Cable = { kind: PlugKind; from: string | null };
export type Selection = { what: "part" | "plug"; id: string };
export type Step = { build: Build; by: string; label?: string; target?: Selection };
export type Doc = { id: string | null; name: string; rev: number } & Trying;
export type StudioState = {
  build: Build;
  past: Step[];
  future: Step[];
  hand: Hand | null;
  cables: boolean;
  cable: Cable | null;
  selected: Selection | null;
  say: string | null;
  edits: number;
  savedEdits: number;
  doc: Doc;
  merge: string | null;
  opened: number;
};
export type HubCopy = { id?: string; rev: number; name: string; build: Build; by: string };
export type Kept = { v: 1; doc: Doc; build: Build; dirty: boolean };
export type Tried = { ops: Op[]; build: Build; id: string; problem: null } | { problem: string };
export type Lit = { id: string; ok: true; best: boolean } | { id: string; ok: false; why: string };

export const benchId = "bench";
export const blocking: readonly RuleId[] = ["socket", "memory-type", "memory-sticks", "cooler-socket", "cooler-height", "gpu-length", "gpu-thickness", "board-size", "psu-size"];
export const plugOrder: readonly PlugKind[] = ["atx24", "eps", "pcie", "sata-power", "sata-data", "cpu-fan", "fan", "front-panel", "monitor"];
export const plugFor: Readonly<Record<PlugKind, string>> = {
  atx24: "it's the board's main power",
  eps: "it powers the CPU, at the board's top edge",
  pcie: "it gives the graphics card its extra power",
  "sata-power": "it powers a SATA drive",
  "sata-data": "it carries a SATA drive's data to a port on the board",
  "cpu-fan": "the cooler's fan goes on the CPU fan header, so the board can watch it and speed it up",
  fan: "a case fan goes on a system fan header",
  "front-panel": "it's the case's power button and lights",
  monitor: "it carries the picture: into the graphics card if there is one, else the board",
};
export const plugShort: Readonly<Record<PlugKind, string>> = { atx24: "24-pin", eps: "CPU power", pcie: "PCIe power", "sata-power": "SATA power", "sata-data": "SATA data", "cpu-fan": "CPU fan", fan: "Case fan", "front-panel": "Front panel", monitor: "Monitor" };

export function initialState(build: Build = emptyBuild(), doc: Doc = { id: null, name: "PC 1", rev: 0 }): StudioState {
  return { build, past: [], future: [], hand: null, cables: false, cable: null, selected: null, say: null, edits: 0, savedEdits: 0, doc, merge: null, opened: 0 };
}

export function isDirty(state: StudioState): boolean {
  return state.edits !== state.savedEdits;
}

export function canUndo(state: StudioState): boolean {
  return state.past.length > 0;
}

export function canRedo(state: StudioState): boolean {
  return state.future.length > 0;
}

function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function stillThere(build: Build, selected: Selection | null): Selection | null {
  if (selected === null) return null;
  const found = selected.what === "part" ? build.parts.some((part) => part.id === selected.id) : build.plugs.some((plug) => plug.id === selected.id);
  return found ? selected : null;
}

type Change = { label: string; target?: Selection };

function commit(state: StudioState, build: Build, more: Partial<StudioState> = {}, merge: string | null = null, change?: Change): StudioState {
  const step: Step = change === undefined ? { build: state.build, by: you } : { build: state.build, by: you, ...change };
  const past = merges(state.merge, merge, state.past) ? state.past : remembered(state.past, step);
  return { ...state, build, past, future: [], edits: state.edits + 1, say: null, merge, ...more };
}

function refuse(state: StudioState, say: string): StudioState {
  return { ...state, say };
}

export function labelOf(before: Build, ops: readonly Op[]): string {
  const words = changeWords(before, ops);
  return words.length === 0 ? "a change" : words.join(", ");
}

export function applied(state: StudioState, ops: readonly Op[], more: Partial<StudioState> = {}, target?: (made: string[], build: Build) => Selection | undefined): StudioState {
  const done = applyOps(state.build, ops);
  if ("problem" in done) return refuse(state, done.problem);
  const aim = target?.(done.made, done.build);
  const change: Change = aim === undefined ? { label: labelOf(state.build, ops) } : { label: labelOf(state.build, ops), target: aim };
  return commit(state, done.build, { selected: stillThere(done.build, more.selected === undefined ? state.selected : more.selected), ...more }, null, change);
}

function addOp(draft: Draft, at: string | null): Op {
  return { op: "add", kind: draft.kind, name: draft.name, ref: draft.ref, facts: draft.facts as Record<string, unknown>, at, guess: draft.guess };
}

function haveOp(id: string, have: Have): Op[] {
  return have === "need" ? [] : [{ op: "have", id, have, paid: null }];
}

export function swapOps(build: Build, oldId: string, draft: Draft, at: string | null): { ops: Op[]; id: string; left: string[] } | { problem: string } {
  const old = build.parts.find((part) => part.id === oldId);
  if (old === undefined) return { problem: "That part isn't in the build any more." };
  const ops: Op[] = [{ op: "remove", id: oldId }, addOp(draft, at)];
  const start = applyOps(build, ops);
  if ("problem" in start) return start;
  const id = start.made[0] as string;
  ops.push(...haveOp(id, draft.have));
  let current = applyOps(build, ops);
  if ("problem" in current) return current;
  const left: string[] = [];
  for (const part of build.parts) {
    if (part.id === oldId || part.at === null) continue;
    const now = current.build.parts.find((one) => one.id === part.id);
    if (now === undefined || now.at === part.at) continue;
    const next = applyOps(build, [...ops, { op: "place", id: part.id, at: part.at }]);
    if ("problem" in next) left.push(part.id);
    else {
      ops.push({ op: "place", id: part.id, at: part.at });
      current = next;
    }
  }
  const rename = (text: string) => (text === oldId ? id : text.startsWith(`${oldId}.`) ? `${id}${text.slice(oldId.length)}` : text);
  for (const plug of build.plugs) {
    if (current.build.plugs.some((one) => one.kind === plug.kind && one.from === rename(plug.from) && one.to === rename(plug.to))) continue;
    const op: Op = { op: "plug", kind: plug.kind, from: rename(plug.from), to: rename(plug.to) };
    const next = applyOps(build, [...ops, op]);
    if ("problem" in next) continue;
    ops.push(op);
    current = next;
  }
  return { ops, id, left };
}

function sticksIn(build: Build, id: string): string[] {
  return checkBuild(build)
    .filter((check) => check.result === "no" && blocking.includes(check.rule) && check.ids.includes(id))
    .map((check) => check.say);
}

export function driveWhyNot(build: Build, drive: { id: string; facts: StorageFacts }, at: string): string | null {
  const part: PartOf<"storage"> = { id: drive.id, kind: "storage", name: "Drive", ref: null, guess: false, have: "need", paid: null, at, facts: drive.facts };
  const fit = driveFit(build, part, at);
  return fit !== null && fit.result === "no" ? fit.say : null;
}

export function tryPlace(build: Build, hand: Hand, at: string): Tried {
  const where = at === benchId ? null : at;
  const moving = hand.what === "move" ? build.parts.find((one) => one.id === hand.id) : undefined;
  const drive = hand.what === "new" ? (hand.draft.kind === "storage" ? { id: nextId(build, "storage"), facts: hand.draft.facts as StorageFacts } : null) : moving?.kind === "storage" ? { id: moving.id, facts: moving.facts } : null;
  if (drive !== null && where !== null) {
    const why = driveWhyNot(build, drive, where);
    if (why !== null) return { problem: why };
  }
  let ops: Op[];
  let id: string;
  if (hand.what === "move") {
    const part = build.parts.find((one) => one.id === hand.id);
    if (part === undefined) return { problem: "That part isn't in the build any more." };
    if (part.at === where) return { problem: where === null ? "It's on the bench already." : `It's in ${placeWords(where)} already.` };
    ops = [{ op: "place", id: hand.id, at: where }];
    id = hand.id;
  } else {
    const kind = hand.draft.kind;
    const old = onlyOne.includes(kind) ? build.parts.find((part) => part.kind === kind) : undefined;
    if (old !== undefined) {
      const swapped = swapOps(build, old.id, hand.draft, where);
      if ("problem" in swapped) return { problem: plain(swapped.problem, build, hand, at) };
      ops = swapped.ops;
      id = swapped.id;
    } else {
      if (build.parts.length >= limits.parts) return { problem: `The build's full: ${limits.parts} parts is the most.` };
      id = nextId(build, kind);
      ops = [addOp(hand.draft, where), ...haveOp(id, hand.draft.have)];
    }
  }
  const done = applyOps(build, ops);
  if ("problem" in done) return { problem: plain(done.problem, build, hand, at) };
  if (where !== null) {
    const stuck = sticksIn(done.build, id);
    if (stuck.length > 0) return { problem: stuck[0] as string };
  }
  return { ops, build: done.build, id, problem: null };
}

function handKind(build: Build, hand: Hand): Kind | null {
  if (hand.what === "new") return hand.draft.kind;
  return build.parts.find((part) => part.id === hand.id)?.kind ?? null;
}

function plain(problem: string, build: Build, hand: Hand, at: string): string {
  const kind = handKind(build, hand);
  const place = placesOf(build).find((one) => one.id === at);
  if (kind !== null && place !== undefined && place.holds !== kind) return `${capital(placeWords(at))} takes ${an(kindNames[place.holds])}, not ${an(kindNames[kind])}.`;
  const holder = build.parts.find((part) => part.at === at && (hand.what === "new" || part.id !== hand.id));
  if (holder !== undefined && /Two parts are in/.test(problem)) return `${capital(placeWords(at))} already has ${holder.name} in it.`;
  if (/Two parts are in/.test(problem)) return `That would put two parts in one place: ${problem.replace(/^Two parts are in /, "").replace(/\.$/, "")} is taken.`;
  return problem;
}

export function litPlaces(build: Build, hand: Hand, ids: readonly string[]): Lit[] {
  const found = ids.map((id): Lit => {
    const tried = tryPlace(build, hand, id);
    return tried.problem === null ? { id, ok: true, best: false } : { id, ok: false, why: tried.problem };
  });
  const kind = handKind(build, hand);
  if (kind === "memory") {
    const prefer = ["dimm-a2", "dimm-b2", "dimm-a1", "dimm-b1"];
    const order = (id: string) => (prefer.includes(id) ? prefer.indexOf(id) : prefer.length);
    const fine = found.filter((one) => one.ok).sort((a, b) => order(a.id) - order(b.id)).find((one) => {
      const tried = tryPlace(build, hand, one.id);
      return tried.problem === null && !checkBuild(tried.build).some((check) => check.rule === "memory-slots" && check.result === "no" && check.ids.includes(tried.id));
    });
    if (fine !== undefined) return found.map((one) => (one.ok && one.id === fine.id ? { ...one, best: true } : one));
  }
  const firstOk = found.find((one) => one.ok && one.id !== benchId);
  return found.map((one) => (one.ok && firstOk !== undefined && one.id === firstOk.id ? { ...one, best: true } : one));
}

export function hold(state: StudioState, draft: Draft): StudioState {
  return { ...state, hand: { what: "new", draft }, cables: false, cable: null, selected: null, say: null, merge: null };
}

export function holdOrFit(state: StudioState, draft: Draft): StudioState {
  const held = hold(state, draft);
  if (held.hand === null) return held;
  const ok = litPlaces(state.build, held.hand, placesOf(state.build).map((one) => one.id)).filter((one) => one.ok && one.id !== benchId);
  if (ok.length !== 1) return held;
  const at = (ok[0] as Lit).id;
  const after = place(held, at);
  if (after.edits === held.edits) return held;
  return { ...after, say: `${draft.name} is in ${placeWords(at)}, the only place it goes: Undo takes it back` };
}

function psuRoom(build: Build, psu: PartOf<"psu">, kind: PlugKind, pin: string | null, planned: readonly Op[]): boolean {
  const used = (want: (plug: { kind: PlugKind; to: string }) => boolean) => build.plugs.filter((plug) => plug.from === psu.id && want(plug)).length + planned.filter((op) => op.op === "plug" && op.from === psu.id && want(op as { kind: PlugKind; to: string })).length;
  const pinOf = (to: string) => socketsOf(build).find((one) => one.id === to)?.pin ?? null;
  if (kind === "eps") return used((plug) => plug.kind === "eps") < (psu.facts.eps ?? 1);
  if (kind === "sata-power") return psu.facts.sata === null || used((plug) => plug.kind === "sata-power") < psu.facts.sata;
  if (kind === "pcie" && pin === "16-pin") return psu.facts.hpwr === null || used((plug) => plug.kind === "pcie" && pinOf(plug.to) === "16-pin") < psu.facts.hpwr;
  if (kind === "pcie") return psu.facts.pcie === null || used((plug) => plug.kind === "pcie" && pinOf(plug.to) !== "16-pin") < psu.facts.pcie;
  return true;
}

export function obviousPlugs(build: Build): Op[] {
  const ops: Op[] = [];
  const sockets = socketsOf(build);
  const used = new Set(build.plugs.map((plug) => plug.to));
  const free = (kind: PlugKind) => sockets.filter((socket) => socket.wants === kind && socket.socket !== "data" && !used.has(socket.id));
  const psus = build.parts.filter((part): part is PartOf<"psu"> => part.kind === "psu");
  const boards = build.parts.filter((part) => part.kind === "board");
  const psu = psus.length === 1 ? (psus[0] as PartOf<"psu">) : null;
  if (psu !== null && psu.at !== null) {
    for (const kind of ["atx24", "eps", "pcie", "sata-power"] as const) {
      for (const socket of free(kind)) {
        const owner = build.parts.find((part) => part.id === socket.part);
        if (owner === undefined || owner.at === null) continue;
        if (!psuRoom(build, psu, kind, socket.pin, ops)) continue;
        ops.push({ op: "plug", kind, from: psu.id, to: socket.id });
      }
    }
  }
  const board = boards.length === 1 ? boards[0] : undefined;
  if (board !== undefined && board.at !== null) {
    const box = build.parts.find((part) => part.kind === "case");
    const panel = free("front-panel").find((socket) => socket.part === board.id);
    if (box !== undefined && panel !== undefined) ops.push({ op: "plug", kind: "front-panel", from: box.id, to: panel.id });
    const coolers = build.parts.filter((part) => part.kind === "cooler" && part.at !== null && !pluggedFrom(build, part.id, ["cpu-fan", "fan"]));
    const header = free("cpu-fan").filter((socket) => socket.part === board.id);
    if (coolers.length === 1 && header.length === 1) ops.push({ op: "plug", kind: "cpu-fan", from: (coolers[0] as Part).id, to: (header[0] as { id: string }).id });
    if (!build.plugs.some((plug) => plug.kind === "monitor")) {
      const gpus = build.parts.filter((part) => part.kind === "gpu");
      const cpu = build.parts.find((part) => part.kind === "cpu");
      const into = gpus.length === 1 ? ((gpus[0] as Part).at === null ? null : `${(gpus[0] as Part).id}.video`) : gpus.length === 0 && cpu?.kind === "cpu" && cpu.facts.graphics !== false ? `${board.id}.video` : null;
      if (into !== null && free("monitor").some((socket) => socket.id === into)) ops.push({ op: "plug", kind: "monitor", from: "monitor", to: into });
    }
  }
  const kept: Op[] = [];
  for (const op of ops) if (kept.length < limits.ops && !("problem" in applyOps(build, [...kept, op]))) kept.push(op);
  return kept;
}

export function autoPlug(state: StudioState): StudioState {
  const ops = obviousPlugs(state.build);
  if (ops.length === 0) return refuse(state, "Nothing has only one right place to plug in: pick a cable and tap where it goes.");
  const after = applied(state, ops, { selected: null, cable: null });
  if (after.edits === state.edits) return after;
  const kinds = plugOrder.filter((kind) => ops.some((op) => op.op === "plug" && op.kind === kind)).map((kind) => {
    const count = ops.filter((op) => op.op === "plug" && op.kind === kind).length;
    const short = plugShort[kind];
    return `${count > 1 ? `${count} × ` : ""}${/^[A-Z][a-z]/.test(short) ? `${short.charAt(0).toLowerCase()}${short.slice(1)}` : short}`;
  });
  const words = kinds.length === 1 ? (kinds[0] as string) : `${kinds.slice(0, -1).join(", ")} and ${kinds[kinds.length - 1]}`;
  return { ...after, say: `Plugged ${ops.length === 1 ? "1 cable" : `${ops.length} cables`}, each with only one place to go: ${words}. Undo takes ${ops.length === 1 ? "it" : "them all"} out` };
}

export function pickUp(state: StudioState, id: string): StudioState {
  const part = state.build.parts.find((one) => one.id === id);
  if (part === undefined || part.kind === "case") return state;
  return { ...state, hand: { what: "move", id }, cables: false, cable: null, selected: null, say: null, merge: null };
}

export function place(state: StudioState, at: string): StudioState {
  if (state.hand === null) return state;
  const tried = tryPlace(state.build, state.hand, at);
  if (tried.problem !== null) return refuse(state, tried.problem);
  return applied(state, tried.ops, { hand: null, selected: { what: "part", id: tried.id } }, () => ({ what: "part", id: tried.id }));
}

export function addCase(state: StudioState, draft: Draft): StudioState {
  const old = state.build.parts.find((part) => part.kind === "case");
  if (old === undefined) {
    const id = nextId(state.build, "case");
    return applied(state, [addOp(draft, null), ...haveOp(id, draft.have)], { hand: null, cables: false, cable: null, selected: null }, () => ({ what: "part", id }));
  }
  const swapped = swapOps(state.build, old.id, draft, null);
  if ("problem" in swapped) return refuse(state, swapped.problem);
  const after = applied(state, swapped.ops, { hand: null, cables: false, cable: null, selected: null }, () => ({ what: "part", id: swapped.id }));
  return swapped.left.length === 0 || after.say !== null ? after : { ...after, say: `${swapped.left.map((id) => after.build.parts.find((part) => part.id === id)?.name ?? id).join(", ")} didn't fit the new case, so ${swapped.left.length === 1 ? "it's" : "they're"} on the bench` };
}

export function select(state: StudioState, selected: Selection | null): StudioState {
  return { ...state, selected: stillThere(state.build, selected), hand: null, say: null, merge: null };
}

export function cancel(state: StudioState): StudioState {
  if (state.hand !== null || state.say !== null) return { ...state, hand: null, say: null };
  if (state.cable !== null && state.cable.from !== null && sourcesFor(state.build, state.cable.kind).length > 1) return { ...state, cable: { ...state.cable, from: null } };
  if (state.cables) return { ...state, cables: false, cable: null };
  return state.selected === null ? state : { ...state, selected: null };
}

export const busyAt = (state: StudioState): boolean => state.hand !== null || state.cables || state.selected !== null;

export function stepBack(state: StudioState): StudioState {
  if (state.hand !== null) return { ...state, hand: null, say: null };
  if (state.cable !== null) return { ...state, cable: null, selected: null, say: null };
  if (state.cables) return { ...state, cables: false, selected: null, say: null };
  return { ...state, selected: null };
}

export function quiet(state: StudioState): StudioState {
  return state.say === null ? state : { ...state, say: null };
}

export function remove(state: StudioState, id: string): StudioState {
  return applied(state, [{ op: "remove", id }], { selected: null, hand: null });
}

export function unplug(state: StudioState, id: string): StudioState {
  return applied(state, [{ op: "unplug", id }], { selected: null });
}

export function setHave(state: StudioState, id: string, have: Have, paid: number | null): StudioState {
  return applied(state, [{ op: "have", id, have, paid: have === "need" ? null : paid }], {}, () => ({ what: "part", id }));
}

export function standoffs(state: StudioState, fitted: boolean): StudioState {
  if (state.build.standoffs === fitted) return state;
  return applied(state, [{ op: "standoffs", fitted }]);
}

export function sourcesFor(build: Build, kind: PlugKind): string[] {
  if (kind === "monitor") return ["monitor"];
  if (kind === "front-panel") return build.parts.filter((part) => part.kind === "case").map((part) => part.id);
  if (kind === "atx24" || kind === "eps" || kind === "pcie" || kind === "sata-power") return build.parts.filter((part) => part.kind === "psu").map((part) => part.id);
  if (kind === "sata-data") {
    const data = new Set(socketsOf(build).filter((socket) => socket.socket === "data").map((socket) => socket.part));
    return build.parts.filter((part) => data.has(part.id) && !build.plugs.some((plug) => plug.kind === "sata-data" && plug.from === part.id)).map((part) => part.id);
  }
  return build.parts.filter((part) => part.kind === "fan" || part.kind === "cooler").map((part) => part.id);
}

function pluggedFrom(build: Build, id: string, kinds: readonly PlugKind[]): boolean {
  return build.plugs.some((plug) => plug.from === id && kinds.includes(plug.kind));
}

export function obviousSource(build: Build, kind: PlugKind): string | null {
  const sources = sourcesFor(build, kind);
  if (sources.length === 1) return sources[0] as string;
  if (kind !== "cpu-fan" && kind !== "fan") return null;
  const fanKinds: readonly PlugKind[] = ["cpu-fan", "fan"];
  const free = (want: Kind) => sources.filter((id) => build.parts.find((part) => part.id === id)?.kind === want && !pluggedFrom(build, id, fanKinds));
  const first = kind === "cpu-fan" ? free("cooler") : free("fan");
  if (first.length > 0) return first.length === 1 ? (first[0] as string) : null;
  const other = kind === "cpu-fan" ? free("fan") : [];
  return other.length === 1 ? (other[0] as string) : null;
}

export function socketsFor(build: Build, kind: PlugKind): string[] {
  const used = new Set(build.plugs.map((plug) => plug.to));
  return socketsOf(build)
    .filter((socket) => socket.wants === kind && socket.socket !== "data" && !used.has(socket.id))
    .map((socket) => socket.id);
}

export function cablesOn(state: StudioState, on: boolean): StudioState {
  return { ...state, cables: on, cable: null, hand: null, selected: null, say: null, merge: null };
}

export function pickCable(state: StudioState, kind: PlugKind): StudioState {
  if (state.cable !== null && state.cable.kind === kind) return { ...state, cable: null, say: null };
  return { ...state, cables: true, hand: null, selected: null, merge: null, cable: { kind, from: obviousSource(state.build, kind) }, say: null };
}

export function tapSource(state: StudioState, id: string): StudioState {
  const cable = state.cable;
  if (cable === null) return state;
  if (!sourcesFor(state.build, cable.kind).includes(id)) {
    const part = state.build.parts.find((one) => one.id === id);
    return refuse(state, `${capital(plugNames[cable.kind])} doesn't come from ${part === undefined ? id : part.name}.`);
  }
  return { ...state, cable: { ...cable, from: id }, say: null };
}

export function whyNotSocket(build: Build, cable: Cable, socketId: string): string | null {
  const socket = socketsOf(build).find((one) => one.id === socketId);
  if (socket === undefined) return "That socket isn't in this build.";
  const taken = build.plugs.find((plug) => plug.to === socketId);
  if (taken !== undefined) return `${capital(socketWords(build, socketId))} already has ${plugNames[taken.kind]} in it: unplug that first.`;
  if (socket.socket === "data") return `A SATA data cable goes from the drive to one of the board's SATA ports, so start it at the drive.`;
  if (socket.wants !== cable.kind) return `${capital(socketWords(build, socketId))} takes ${plugNames[socket.wants]}, not ${plugNames[cable.kind]}.`;
  if (cable.from === null) return `Tap where ${plugNames[cable.kind]} comes from first.`;
  const done = applyOps(build, [{ op: "plug", kind: cable.kind, from: cable.from, to: socketId }]);
  return "problem" in done ? done.problem : null;
}

export function tapSocket(state: StudioState, socketId: string): StudioState {
  const cable = state.cable;
  if (cable === null) return state;
  const why = whyNotSocket(state.build, cable, socketId);
  if (why !== null) return refuse(state, why);
  const after = applied(state, [{ op: "plug", kind: cable.kind, from: cable.from as string, to: socketId }], {}, (made) => ({ what: "plug", id: made[0] as string }));
  if (after.edits === state.edits) return after;
  return { ...after, cable: { kind: cable.kind, from: obviousSource(after.build, cable.kind) } };
}

export function hintOf(state: StudioState): string | null {
  if (state.hand !== null) {
    const kind = handKind(state.build, state.hand);
    const name = state.hand.what === "new" ? state.hand.draft.name : (state.build.parts.find((part) => part.id === (state.hand as { id: string }).id)?.name ?? "it");
    if (kind === "board" && !state.build.parts.some((part) => part.kind === "case")) return `Tap the bench for ${name}: pick a case to fit it in`;
    return `Tap where ${name} goes`;
  }
  if (state.cable !== null) {
    const why = plugFor[state.cable.kind];
    if (state.cable.from === null) return state.cable.kind === "sata-data" ? `Tap the drive the data cable starts at: ${why}` : `Tap where ${plugNames[state.cable.kind]} comes from: ${why}`;
    return `Tap the socket for ${plugNames[state.cable.kind]}: ${why}`;
  }
  if (state.cables) return "Pick a cable to plug in";
  return null;
}

export function summaryOf(checks: readonly Check[]): { problems: number; unknown: number; fits: number; words: string } {
  const problems = checks.filter((check) => check.result === "no").length;
  const unknown = checks.filter((check) => check.result === "unknown").length;
  const fits = checks.filter((check) => check.result === "fits").length;
  const parts = [problems > 0 ? `${problems} problem${problems === 1 ? "" : "s"}` : "", unknown > 0 ? `${unknown} to look up` : ""].filter((one) => one !== "");
  return { problems, unknown, fits, words: parts.length > 0 ? parts.join(", ") : checks.length === 0 ? "Nothing yet" : "All fits" };
}

function carried(step: Step, build: Build): Step {
  const kept: Step = { build, by: step.by };
  if (step.label !== undefined) kept.label = step.label;
  if (step.target !== undefined) kept.target = step.target;
  return kept;
}

export function undo(state: StudioState): StudioState {
  const moved = undone(state, (step) => carried(step, state.build));
  if (moved === null) return state;
  const last = moved.step;
  return { ...state, build: last.build, past: moved.past, future: moved.future, selected: stillThere(last.build, state.selected), hand: null, cable: state.cable === null ? null : { kind: state.cable.kind, from: null }, edits: state.edits + 1, say: undoWords(last), merge: null };
}

export function redo(state: StudioState): StudioState {
  const moved = redone(state, (step) => carried(step, state.build));
  if (moved === null) return state;
  const next = moved.step;
  return { ...state, build: next.build, past: moved.past, future: moved.future, selected: stillThere(next.build, state.selected), hand: null, cable: state.cable === null ? null : { kind: state.cable.kind, from: null }, edits: state.edits + 1, say: undoWords(next, true), merge: null };
}

export function stepTarget(step: Step | undefined, build: Build): Selection | null {
  return step?.target === undefined ? null : stillThere(build, step.target);
}

export function openBuild(state: StudioState, doc: Doc, build: Build, unsaved = false): StudioState {
  return { ...initialState(build, doc), edits: state.edits + 1, savedEdits: unsaved ? state.edits : state.edits + 1, opened: state.opened + 1 };
}

export function renamed(state: StudioState, name: string): StudioState {
  return { ...state, doc: { ...state.doc, name } };
}

export function savedAs(state: StudioState, id: string, rev: number, edits: number): StudioState {
  return { ...state, doc: { id, name: state.doc.name, rev }, savedEdits: Math.max(state.savedEdits, edits) };
}

export function sending(state: StudioState, newKey: () => string): StudioState {
  return { ...state, doc: trying(state.doc, state.build, newKey) };
}

export function forgotten(state: StudioState): StudioState {
  return { ...state, doc: { id: null, name: state.doc.name, rev: 0 }, savedEdits: state.edits - 1, say: againWords("build") };
}

export function binnedElsewhere(state: StudioState): StudioState {
  return { ...state, doc: { id: null, name: state.doc.name, rev: 0 }, savedEdits: state.edits, say: binnedWords("build") };
}

export function namedNew(state: StudioState, name: string): StudioState {
  return { ...renamed(state, name), edits: state.edits + 1 };
}

export function whoWords(by: string): string {
  if (by === "jarvis") return "Jarvis";
  if (by === "claude") return "Claude";
  return "Another screen";
}

function same(a: Build, b: Build): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function outside(state: StudioState, hub: HubCopy): StudioState {
  const who = whoWords(hub.by);
  const doc: Doc = { id: hub.id ?? state.doc.id, name: hub.name, rev: hub.rev };
  if (same(state.build, hub.build)) return { ...state, doc, savedEdits: state.edits };
  if (isDirty(state) && hub.by === "phone" && wasSent(state.doc, hub.build)) return { ...state, doc };
  if (!isDirty(state)) {
    return { ...state, doc, build: hub.build, past: remembered(state.past, { build: state.build, by: who }), future: [], selected: stillThere(hub.build, state.selected), hand: null, cable: null, edits: state.edits + 1, savedEdits: state.edits + 1, say: `${who} changed this: Undo goes back`, merge: null };
  }
  return { ...state, doc, past: remembered(state.past, { build: hub.build, by: you }), say: `${who} changed this too: Undo shows ${who === "Jarvis" ? "his" : "that"} version`, merge: null };
}

export function readName(text: string): string | null {
  return readModelName(text, limits.buildName);
}

export function freeName(base: string, names: readonly string[]): string {
  if (!names.includes(base)) return base;
  for (let number = 2; number < 1000; number += 1) {
    const name = `${base.slice(0, limits.buildName - String(number).length - 1)} ${number}`;
    if (!names.includes(name)) return name;
  }
  return base;
}

export function newName(names: readonly string[]): string {
  for (let number = 1; number < 1000; number += 1) if (!names.includes(`PC ${number}`)) return `PC ${number}`;
  return "PC";
}

export function toKeep(state: StudioState): Kept {
  return { v: 1, doc: state.doc, build: state.build, dirty: isDirty(state) };
}

export function fromKept(value: unknown): Kept | null {
  if (typeof value !== "object" || value === null) return null;
  const kept = value as Record<string, unknown>;
  const doc = kept.doc as Record<string, unknown> | null;
  if (kept.v !== 1 || typeof kept.dirty !== "boolean" || typeof doc !== "object" || doc === null) return null;
  if (!(doc.id === null || (typeof doc.id === "string" && /^[0-9a-f]{8}$/.test(doc.id)))) return null;
  if (typeof doc.name !== "string" || readName(doc.name) !== doc.name) return null;
  if (typeof doc.rev !== "number" || !Number.isSafeInteger(doc.rev) || doc.rev < 0) return null;
  const read = readBuild(kept.build);
  if ("problem" in read) return null;
  return { v: 1, doc: { id: doc.id as string | null, name: doc.name, rev: doc.rev, ...readTrying(doc) }, build: read.build, dirty: kept.dirty };
}

export function restored(kept: Kept): StudioState {
  const state = initialState(kept.build, kept.doc);
  return kept.dirty ? { ...state, edits: 1 } : state;
}

export function partOf(build: Build, id: string): Part | null {
  return build.parts.find((part) => part.id === id) ?? null;
}
