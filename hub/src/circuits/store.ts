import { applyOps, catalogue, columnsOf, emptyCircuit, footprint, limits, oneOnly, readCircuit, stripOf, taken, nextId, orderNames, picoPins, pinOrder, pinOrders, pinsAlong, placedIn, type Board, type Circuit, type Field, type Hole, type Kind, type LedColour, type Op, type Part, type Turn, type Wire, type WireColour } from "./model.js";
import { holeNamed, netsOf, rowNames, splitHole, stripName, underPico, type Hit } from "./geometry.js";
import { capitalised, labelNames, ohmsWords, faradsWords, partLabel, valueWords } from "./words.js";
import { isGadget } from "./gadget-parts.js";
import { againWords, binnedWords, readTrying, retryAfter, retryDelay, trying, wasSent, type Trying } from "../studio/autosave.js";
import { merges, mostSteps, redone, remembered, undone, undoWords, you } from "../studio/history.js";

export { mostSteps, retryAfter, retryDelay, you };

export type Selection = { what: "part" | "wire"; id: string };
export type Step = { circuit: Circuit; by: string; label?: string; target?: Selection };
export type Doc = { id: string | null; name: string; rev: number } & Trying;
export type StudioState = {
  circuit: Circuit;
  past: Step[];
  future: Step[];
  hand: Kind | null;
  wireFrom: Hole | null;
  wireTapped: Hole | null;
  selected: Selection | null;
  brief: boolean;
  say: string | null;
  edits: number;
  savedEdits: number;
  doc: Doc;
  merge: string | null;
  opened: number;
};
export type Spot = { at: Hole[]; problem: null } | { at: Hole[] | null; problem: string };
export type WireSpot = { from: Hole; to: Hole; colour: WireColour; problem: null } | { from: Hole; to: Hole | null; colour: WireColour; problem: string };
export type HubCopy = { id?: string; rev: number; name: string; circuit: Circuit; by: string };
export type Kept = { v: 1; doc: Doc; circuit: Circuit; dirty: boolean };

export const holeTaken = "That hole's taken";
export const wontFit = "It won't fit there";
export const rowFull = "That strip's full";
export const alreadyJoined = "Those two holes are already joined underneath";
export const namePattern = /^[A-Za-z0-9][A-Za-z0-9 .,:+&()'/_-]*$/;
export const nameRule = "A name is 1 to 40 letters, digits, spaces or . , : + & ( ) ' / _ - and starts with a letter or digit";
const cycle: readonly WireColour[] = ["blue", "green", "yellow", "orange", "white", "purple"];
const polarised: readonly Kind[] = ["led", "diode", "capacitor", "buzzer", "battery", "supply", "motor"];

export function initialState(circuit: Circuit = emptyCircuit(), doc: Doc = { id: null, name: "Circuit 1", rev: 0 }): StudioState {
  return { circuit, past: [], future: [], hand: null, wireFrom: null, wireTapped: null, selected: null, brief: false, say: null, edits: 0, savedEdits: 0, doc, merge: null, opened: 0 };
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

export function fullWords(hole: Hole): string {
  return `${capitalised(stripName(hole))} is full`;
}

export function hintOf(state: StudioState): string | null {
  if (state.hand !== null) {
    const kind = state.hand;
    const name = labelNames[kind];
    const shape = catalogue[kind].footprint;
    if (shape === "lead") return kind === "battery" || kind === "supply" ? `Tap a hole on a + or − rail for the ${name}'s leads` : `Tap a hole for the ${name}'s first lead`;
    if (shape === "button") return "Tap a hole in row e: the button straddles the middle gap";
    if (shape === "dip") return "Tap where the Pico's pin 1 (GP0, USB end) goes";
    if (kind === "imu" || kind === "pir") return "Tap a hole for the sensor's VCC pin";
    if (kind === "sht" || kind === "lux") return "Tap a hole for the sensor's VIN pin";
    if (isGadget(kind)) return `Tap a hole for the ${name}'s ${orderNames(kind)[0]} pin`;
    return `Tap a hole for the ${name}'s first leg`;
  }
  if (state.wireFrom !== null) return `Tap the hole for the wire's other end (from ${state.wireFrom})`;
  return null;
}

function plain(problem: string): string {
  if (/Two things are in hole/.test(problem)) return holeTaken;
  if (/more than 12 holes apart/.test(problem)) return "Its legs won't stretch that far";
  if (/different holes/.test(problem)) return holeTaken;
  if (/at most \d+ parts/.test(problem)) return `The board's full: ${limits.parts} parts is the most`;
  if (/at most \d+ wires/.test(problem)) return `That's the most wires a circuit can hold: ${limits.wires}`;
  if (/power rail/.test(problem)) return "It can't sit on a power rail";
  if (/isn't in a hole on the board/.test(problem)) return wontFit;
  if (/straddle|side by side/.test(problem)) return wontFit;
  return problem;
}

function checked(circuit: Circuit): { circuit: Circuit; problem: null } | { problem: string } {
  const read = readCircuit(circuit);
  return "problem" in read ? { problem: plain(read.problem) } : { circuit: read.circuit, problem: null };
}

function stillThere(circuit: Circuit, selected: Selection | null): Selection | null {
  if (selected === null) return null;
  const found = selected.what === "part" ? circuit.parts.some((part) => part.id === selected.id) : circuit.wires.some((wire) => wire.id === selected.id);
  return found ? selected : null;
}

type Change = { label: string; target?: Selection };

function commit(state: StudioState, circuit: Circuit, more: Partial<StudioState> = {}, merge: string | null = null, change?: Change): StudioState {
  const step: Step = change === undefined ? { circuit: state.circuit, by: you } : { circuit: state.circuit, by: you, ...change };
  const past = merges(state.merge, merge, state.past) ? state.past : remembered(state.past, step);
  return { ...state, circuit, past, future: [], edits: state.edits + 1, say: null, merge, ...more };
}

function refuse(state: StudioState, say: string): StudioState {
  return { ...state, say };
}

function freeOf(circuit: Circuit, ignore: readonly Hole[] = []): (hole: Hole) => boolean {
  const used = taken(circuit);
  return (hole) => !used.has(hole) || ignore.includes(hole);
}

function candidates(kind: Kind, board: Board, hole: Hole): (Hole[] | null)[] | string {
  const shape = catalogue[kind].footprint;
  const split = splitHole(hole);
  if (split === null) return wontFit;
  const onRail = split.rowIndex < 2 || split.rowIndex > 11;
  const turns = (order: readonly Turn[]) => order.map((turn) => footprint(kind, board, hole, turn));
  const toGap = turns(split.rowIndex < 7 ? [0, 1, 2, 3] : [0, 3, 2, 1]);
  if (shape === "flex") return onRail ? [...toGap, ...[...(split.rowIndex < 2 ? "jihgf" : "abcde")].map((row) => [hole, `${row}${split.column}`])] : toGap;
  if (shape === "lead") {
    if (onRail && (kind === "battery" || kind === "supply")) return [split.rowIndex < 2 ? [`bp${split.column}`, `bn${split.column}`] : [`tp${split.column}`, `tn${split.column}`]];
    return turns([0, 2, 1, 3]);
  }
  if (shape === "row") return onRail ? "It can't sit on a power rail" : turns([0, 2]);
  if (shape === "button") return [0, 1, 2].map((back) => (split.column - back >= 1 ? footprint(kind, board, `e${split.column - back}`, 0) : null));
  const column = Math.min(Math.max(1, split.column), columnsOf(board) - 19);
  return [column >= 1 ? footprint(kind, board, `c${column}`, 0) : null];
}

export function placement(circuit: Circuit, kind: Kind, hole: Hole, ignore: readonly Hole[] = []): Spot {
  if (circuit.parts.length >= limits.parts) return { at: null, problem: `The board's full: ${limits.parts} parts is the most` };
  if (oneOnly.includes(kind) && circuit.parts.some((part) => part.kind === kind)) return { at: null, problem: kind === "pico" ? "There's already a Pico on the board" : `There's already a ${labelNames[kind]} on the board` };
  const options = candidates(kind, circuit.board, hole);
  if (typeof options === "string") return { at: null, problem: options };
  const free = freeOf(circuit, ignore);
  const fits = options.filter((at): at is Hole[] => at !== null);
  const clear = fits.filter((at) => at.every(free));
  const twoLegged = catalogue[kind].legs.length === 2;
  const apart = clear.find((at) => !twoLegged || stripOf(at[0] as Hole) !== stripOf(at[1] as Hole));
  const best = apart ?? clear[0];
  if (best !== undefined) return { at: best, problem: null };
  const first = fits[0];
  if (first === undefined) return { at: null, problem: wontFit };
  return { at: first, problem: holeTaken };
}

function fieldsFor(kind: Kind): Partial<Part> {
  return { ...catalogue[kind].defaults };
}

export function place(state: StudioState, kind: Kind, hole: Hole): StudioState {
  const spot = placement(state.circuit, kind, hole);
  if (spot.problem !== null) return refuse(state, spot.problem);
  const id = nextId(state.circuit, kind);
  const part: Part = { id, kind, at: spot.at, ...fieldsFor(kind) };
  const next = checked({ ...state.circuit, parts: [...state.circuit.parts, part] });
  if (next.problem !== null) return refuse(state, next.problem);
  return commit(state, next.circuit, { hand: null, wireFrom: null, wireTapped: null, selected: { what: "part", id }, brief: true }, null, { label: `add ${partLabel(part)}`, target: { what: "part", id } });
}

export function freeOnStrip(circuit: Circuit, hole: Hole, ignore: readonly Hole[] = [], avoid: readonly Hole[] = []): Hole | null {
  const free = freeOf(circuit, ignore);
  const open = (one: Hole) => free(one) && !avoid.includes(one);
  const hidden = underPico(circuit);
  if (open(hole) && !hidden.has(hole)) return hole;
  const split = splitHole(hole);
  if (split === null) return null;
  const strip = stripOf(hole);
  const choices: { hole: Hole; gap: number }[] = [];
  if (strip.length === 2 && /^[tb][pn]$/.test(strip)) {
    for (let column = 1; column <= columnsOf(circuit.board); column += 1) choices.push({ hole: `${split.row}${column}`, gap: Math.abs(column - split.column) });
  } else {
    const from = split.rowIndex <= 6 ? 2 : 7;
    for (let index = from; index < from + 5; index += 1) choices.push({ hole: `${rowNames[index]}${split.column}`, gap: Math.abs(index - split.rowIndex) });
  }
  const best = choices.filter((choice) => open(choice.hole)).sort((left, right) => Number(hidden.has(left.hole)) - Number(hidden.has(right.hole)) || left.gap - right.gap)[0];
  return best?.hole ?? null;
}

export function wireColourFor(circuit: Circuit, from: Hole, to: Hole): WireColour {
  const strips = [stripOf(from), stripOf(to)];
  if (strips.includes("tp") || strips.includes("bp")) return "red";
  if (strips.includes("tn") || strips.includes("bn")) return "black";
  const others = circuit.wires.filter((wire) => wire.colour !== "red" && wire.colour !== "black").length;
  return cycle[others % cycle.length] as WireColour;
}

export function wireSpot(circuit: Circuit, from: Hole, hole: Hole, ignore: readonly Hole[] = []): WireSpot {
  const to = freeOnStrip(circuit, hole, ignore, [from]);
  const colour = wireColourFor(circuit, from, to ?? hole);
  if (circuit.wires.length >= limits.wires && ignore.length === 0) return { from, to, colour, problem: `That's the most wires a circuit can hold: ${limits.wires}` };
  if (to === null) return { from, to: null, colour, problem: fullWords(hole) };
  if (stripOf(to) === stripOf(from)) return { from, to, colour, problem: alreadyJoined };
  return { from, to, colour, problem: null };
}

export function tapHole(state: StudioState, hole: Hole): StudioState {
  if (state.wireFrom === null) {
    const from = freeOnStrip(state.circuit, hole);
    if (from === null) return { ...state, say: fullWords(hole), selected: null };
    return { ...state, hand: null, wireFrom: from, wireTapped: hole, selected: null, say: null };
  }
  if (hole === state.wireFrom || hole === state.wireTapped) return { ...state, wireFrom: null, wireTapped: null, say: null };
  const spot = wireSpot(state.circuit, state.wireFrom, hole);
  if (spot.problem !== null) return refuse(state, spot.problem);
  const wire: Wire = { id: nextId(state.circuit, "wire"), from: spot.from, to: spot.to, colour: spot.colour };
  const next = checked({ ...state.circuit, wires: [...state.circuit.wires, wire] });
  if (next.problem !== null) return refuse(state, next.problem);
  return commit(state, next.circuit, { wireFrom: null, wireTapped: null, selected: null }, null, { label: `add wire ${wire.id} (${wire.from} to ${wire.to})`, target: { what: "wire", id: wire.id } });
}

export function select(state: StudioState, selected: Selection | null): StudioState {
  return { ...state, selected: stillThere(state.circuit, selected), brief: false, hand: null, wireFrom: null, wireTapped: null, say: null, merge: null };
}

export function tap(state: StudioState, hit: Hit): StudioState {
  if (hit.what === "hole" || hit.what === "leg") return tapHole(state, hit.hole);
  if (hit.what === "nothing") return select(state, null);
  const id = hit.id;
  const what = hit.what === "part" ? "part" : "wire";
  if (state.selected !== null && state.selected.what === what && state.selected.id === id) return select(state, null);
  return select(state, { what, id });
}

export function pick(state: StudioState, kind: Kind): StudioState {
  if (state.hand === kind) return { ...state, hand: null, say: null };
  return { ...state, hand: kind, wireFrom: null, wireTapped: null, selected: null, say: null, merge: null };
}

export function cancel(state: StudioState): StudioState {
  if (state.hand === null && state.wireFrom === null && state.say === null) return state.selected === null ? state : { ...state, selected: null };
  return { ...state, hand: null, wireFrom: null, wireTapped: null, say: null };
}

export function widen(state: StudioState): StudioState {
  return state.brief ? { ...state, brief: false } : state;
}

export function quiet(state: StudioState): StudioState {
  return state.say === null ? state : { ...state, say: null };
}

function rangeWords(kind: Kind): string {
  const range = catalogue[kind].range;
  if (range === undefined) return "That value isn't one it comes in";
  const words = kind === "capacitor" ? faradsWords : ohmsWords;
  return `It goes from ${words(range[0])} to ${words(range[1])}`;
}

export function setField(state: StudioState, id: string, field: Field, value: number | LedColour, merge = false): StudioState {
  const part = state.circuit.parts.find((one) => one.id === id);
  if (part === undefined || !catalogue[part.kind].fields.includes(field)) return state;
  if (part[field] === value) return state;
  const changed = { ...part, [field]: value } as Part;
  const next = checked({ ...state.circuit, parts: state.circuit.parts.map((one) => (one.id === id ? changed : one)) });
  if (next.problem !== null) return refuse(state, field === "value" ? rangeWords(part.kind) : field === "count" ? "A strip here has 1 to 60 LEDs" : next.problem);
  const label = field === "value" && typeof value === "number" ? `change ${partLabel(part)} to ${valueWords(part.kind, value)}` : field === "colour" ? `make ${partLabel(part)} ${String(value)}` : `change ${partLabel(part)}`;
  return commit(state, next.circuit, {}, merge ? `${id}.${field}` : null, { label, target: { what: "part", id } });
}

export function stepTarget(step: Step | undefined, circuit: Circuit): Selection | null {
  return step?.target === undefined ? null : stillThere(circuit, step.target);
}

export function setWireColour(state: StudioState, id: string, colour: WireColour): StudioState {
  const wire = state.circuit.wires.find((one) => one.id === id);
  if (wire === undefined || wire.colour === colour) return state;
  return commit(state, { ...state.circuit, wires: state.circuit.wires.map((one) => (one.id === id ? { ...one, colour } : one)) }, {}, null, { label: `make wire ${id} ${colour}`, target: { what: "wire", id } });
}

function moveTo(state: StudioState, id: string, at: Hole[], verb: string): StudioState {
  const next = checked({ ...state.circuit, parts: state.circuit.parts.map((one) => (one.id === id ? { ...one, at } : one)) });
  if (next.problem !== null) return refuse(state, next.problem);
  const part = state.circuit.parts.find((one) => one.id === id);
  const name = part === undefined ? id : partLabel(part);
  return commit(state, next.circuit, { selected: { what: "part", id } }, null, { label: verb.replace("@", name), target: { what: "part", id } });
}

function turnOf(part: Part, board: Board): Turn | null {
  for (const turn of [0, 1, 2, 3] as const) {
    const at = footprint(part.kind, board, part.at[0] as Hole, turn);
    if (at !== null && at.every((hole, index) => hole === part.at[index])) return turn;
  }
  return null;
}

function turnedRigid(part: Part): Hole[] {
  if (part.kind === "pico") return [...part.at.slice(20), ...part.at.slice(0, 20)];
  if (part.kind === "button") return [part.at[3] as Hole, part.at[2] as Hole, part.at[1] as Hole, part.at[0] as Hole];
  return placedIn(pinOrder(part), pinsAlong(part).reverse());
}

export function turnSpot(circuit: Circuit, id: string): Spot {
  const part = circuit.parts.find((one) => one.id === id);
  if (part === undefined) return { at: null, problem: wontFit };
  const shape = catalogue[part.kind].footprint;
  if (shape === "lead") return { at: null, problem: "Its leads go anywhere: drag one instead" };
  if (shape !== "flex") return { at: turnedRigid(part), problem: null };
  const free = freeOf(circuit, part.at);
  const now = turnOf(part, circuit.board);
  const toGap = /^(b|[f-j]\d)/.test(part.at[0] as Hole) ? 1 : 3;
  const start = now === null ? 4 - toGap : now;
  for (let step = 1; step <= 4; step += 1) {
    const turn = ((start + step * toGap) % 4) as Turn;
    if (turn === now) continue;
    const at = footprint(part.kind, circuit.board, part.at[0] as Hole, turn);
    if (at !== null && at.every(free)) return { at, problem: null };
  }
  return { at: null, problem: "There's no room to turn it here" };
}

export function turn(state: StudioState, id: string): StudioState {
  const part = state.circuit.parts.find((one) => one.id === id);
  if (part === undefined) return state;
  const shape = catalogue[part.kind].footprint;
  if (shape === "row" || shape === "button" || shape === "dip") return moveTo(state, id, turnedRigid(part), "turn @");
  const spot = turnSpot(state.circuit, id);
  if (spot.problem !== null) return refuse(state, spot.problem);
  return moveTo(state, id, spot.at, "turn @");
}

export function canSwap(part: Part): boolean {
  return polarised.includes(part.kind);
}

export function swapLegs(state: StudioState, id: string): StudioState {
  const part = state.circuit.parts.find((one) => one.id === id);
  if (part === undefined || !canSwap(part)) return state;
  return moveTo(state, id, [part.at[1] as Hole, part.at[0] as Hole], "swap @'s legs");
}

function fedBackwards(circuit: Circuit, part: Part): boolean {
  const nets = netsOf(circuit);
  const net = (hole: Hole | undefined) => nets.get(stripOf(hole ?? ""));
  const fed = (plus: boolean) => circuit.parts.flatMap((one) => (one.kind === "battery" || one.kind === "supply" ? [net(one.at[plus ? 0 : 1])] : one.kind === "pico" ? picoPins.flatMap((pin, index) => ((plus ? ["3V3(OUT)", "VSYS", "VBUS"].includes(pin.name) : pin.role === "gnd") ? [net(one.at[index])] : [])) : []));
  const [vcc, gnd] = ["vcc", "gnd"].map((name) => net(part.at[catalogue[part.kind].legs.indexOf(name)]));
  const [plus, minus] = [fed(true), fed(false)];
  return (minus.includes(vcc) || plus.includes(gnd)) && !plus.includes(vcc) && !minus.includes(gnd);
}

export type Reordered = { circuit: Circuit; wires: "moved" | "none" | "right" | "shared" };

export function reordered(circuit: Circuit, id: string, order: readonly number[]): Reordered | null {
  const part = circuit.parts.find((one) => one.id === id);
  if (part === undefined || pinOrders[part.kind] === undefined || pinOrder(part).join() === order.join()) return null;
  const at = placedIn(order, pinsAlong(part));
  const parts = circuit.parts.map((one) => (one.id === id ? { ...one, at } : one));
  const moves = new Map(part.at.flatMap((hole, leg) => (at[leg] === hole ? [] : [[stripOf(hole), (splitHole(at[leg] as Hole) as { column: number }).column] as const])));
  if (!circuit.wires.some((wire) => moves.has(stripOf(wire.from)) || moves.has(stripOf(wire.to)))) return { circuit: { ...circuit, parts }, wires: "none" };
  if (fedBackwards(circuit, part)) return { circuit: { ...circuit, parts }, wires: "right" };
  if (circuit.parts.some((one) => one.id !== id && one.at.some((hole) => moves.has(stripOf(hole))))) return { circuit: { ...circuit, parts }, wires: "shared" };
  const staying = new Set([...circuit.wires.filter((wire) => !moves.has(stripOf(wire.from)) && !moves.has(stripOf(wire.to))).flatMap((wire) => [wire.from, wire.to]), ...circuit.parts.filter((one) => one.id !== id).flatMap((one) => one.at)]);
  const moved = (hole: Hole, other: Hole): Hole => {
    const [here, there] = [splitHole(hole), splitHole(other)] as { row: string; column: number }[];
    const column = moves.get(stripOf(hole));
    if (column !== undefined) return `${here?.row}${column}`;
    const straight = `${here?.row}${moves.get(stripOf(other))}`;
    return moves.has(stripOf(other)) && here?.row.length === 2 && here.column === there?.column && !staying.has(straight) ? straight : hole;
  };
  return { circuit: { ...circuit, parts, wires: circuit.wires.map((wire) => ({ ...wire, from: moved(wire.from, wire.to), to: moved(wire.to, wire.from) })) }, wires: "moved" };
}

export function setPinOrder(state: StudioState, id: string, order: readonly number[]): StudioState {
  const part = state.circuit.parts.find((one) => one.id === id);
  const made = reordered(state.circuit, id, order);
  if (part === undefined || made === null) return state;
  const next = checked(made.circuit);
  if (next.problem !== null) return refuse(state, next.problem);
  const names = orderNames(part.kind, order).join(" ");
  const say = {
    none: null,
    moved: `Drawn ${names}, and the wires in those two columns swapped with it`,
    right: `Drawn ${names}. Its wires already fit that, so they stayed put`,
    shared: `Drawn ${names}. Something else is in those columns, so no wire moved: check its VCC and GND`,
  }[made.wires];
  return commit(state, next.circuit, { say }, null, { label: `draw ${partLabel(part)} ${names}`, target: { what: "part", id } });
}

export function bin(state: StudioState, selected: Selection | null = state.selected): StudioState {
  if (selected === null || stillThere(state.circuit, selected) === null) return state;
  const circuit = selected.what === "part" ? { ...state.circuit, parts: state.circuit.parts.filter((part) => part.id !== selected.id) } : { ...state.circuit, wires: state.circuit.wires.filter((wire) => wire.id !== selected.id) };
  const part = selected.what === "part" ? state.circuit.parts.find((one) => one.id === selected.id) : undefined;
  return commit(state, circuit, { selected: null }, null, { label: `bin ${part === undefined ? `wire ${selected.id}` : partLabel(part)}`, target: selected });
}

export function partSpot(circuit: Circuit, id: string, leg: number, hole: Hole): Spot {
  const part = circuit.parts.find((one) => one.id === id);
  const from = part === undefined ? null : splitHole(part.at[leg] ?? "");
  const to = splitHole(hole);
  if (part === undefined || from === null || to === null) return { at: null, problem: wontFit };
  const shape = catalogue[part.kind].footprint;
  const across = to.column - from.column;
  let down = shape === "button" || shape === "dip" ? 0 : to.rowIndex - from.rowIndex;
  const at: Hole[] = [];
  let shifted = across;
  if (shape === "button" || shape === "dip") {
    const columns = part.at.map((one) => (splitHole(one) as { column: number }).column);
    shifted = Math.min(columnsOf(circuit.board) - Math.max(...columns), Math.max(1 - Math.min(...columns), across));
  }
  if (shape === "row" && (to.rowIndex < 2 || to.rowIndex > 11)) return { at: null, problem: "It can't sit on a power rail" };
  if (shape === "row") down = to.rowIndex - from.rowIndex;
  for (const one of part.at) {
    const split = splitHole(one) as { rowIndex: number; column: number };
    const moved = holeNamed(split.rowIndex + down, split.column + shifted, circuit.board);
    if (moved === null) return { at: null, problem: wontFit };
    at.push(moved);
  }
  const free = freeOf(circuit, part.at);
  if (!at.every(free)) return { at, problem: holeTaken };
  const read = checked({ ...circuit, parts: circuit.parts.map((one) => (one.id === id ? { ...one, at } : one)) });
  return read.problem === null ? { at, problem: null } : { at, problem: read.problem };
}

export function legSpot(circuit: Circuit, id: string, leg: number, hole: Hole): Spot {
  const part = circuit.parts.find((one) => one.id === id);
  if (part === undefined || part.at[leg] === undefined) return { at: null, problem: wontFit };
  const at = part.at.map((one, index) => (index === leg ? hole : one));
  const free = freeOf(circuit, [part.at[leg] as Hole]);
  if (!free(hole)) return { at, problem: holeTaken };
  const read = checked({ ...circuit, parts: circuit.parts.map((one) => (one.id === id ? { ...one, at } : one)) });
  return read.problem === null ? { at, problem: null } : { at, problem: read.problem };
}

export function movePart(state: StudioState, id: string, leg: number, hole: Hole): StudioState {
  const spot = partSpot(state.circuit, id, leg, hole);
  if (spot.problem !== null) return refuse(state, spot.problem);
  const part = state.circuit.parts.find((one) => one.id === id);
  if (part !== undefined && part.at.every((one, index) => one === spot.at[index])) return { ...state, selected: { what: "part", id }, say: null };
  return moveTo(state, id, spot.at, "move @");
}

export function moveLeg(state: StudioState, id: string, leg: number, hole: Hole): StudioState {
  const part = state.circuit.parts.find((one) => one.id === id);
  if (part !== undefined && part.at[leg] === hole) return { ...state, say: null };
  const spot = legSpot(state.circuit, id, leg, hole);
  if (spot.problem !== null) return refuse(state, spot.problem);
  return moveTo(state, id, spot.at, "move a leg of @");
}

export function wireEndSpot(circuit: Circuit, id: string, end: "from" | "to", hole: Hole): WireSpot {
  const wire = circuit.wires.find((one) => one.id === id);
  if (wire === undefined) return { from: hole, to: null, colour: "blue", problem: wontFit };
  const fixed = end === "from" ? wire.to : wire.from;
  const spot = wireSpot(circuit, fixed, hole, [wire[end]]);
  return { ...spot, colour: wire.colour };
}

export function moveWireEnd(state: StudioState, id: string, end: "from" | "to", hole: Hole): StudioState {
  const wire = state.circuit.wires.find((one) => one.id === id);
  if (wire === undefined) return state;
  const spot = wireEndSpot(state.circuit, id, end, hole);
  if (spot.problem !== null) return refuse(state, spot.problem);
  if (spot.to === wire[end]) return { ...state, say: null };
  const next = checked({ ...state.circuit, wires: state.circuit.wires.map((one) => (one.id === id ? { ...one, [end]: spot.to } : one)) });
  if (next.problem !== null) return refuse(state, next.problem);
  return commit(state, next.circuit, { selected: { what: "wire", id } }, null, { label: `move wire ${id}`, target: { what: "wire", id } });
}

function carried(step: Step, circuit: Circuit): Step {
  const kept: Step = { circuit, by: step.by };
  if (step.label !== undefined) kept.label = step.label;
  if (step.target !== undefined) kept.target = step.target;
  return kept;
}

export function undo(state: StudioState): StudioState {
  const moved = undone(state, (step) => carried(step, state.circuit));
  if (moved === null) return state;
  const last = moved.step;
  return {
    ...state,
    circuit: last.circuit,
    past: moved.past,
    future: moved.future,
    selected: stillThere(last.circuit, state.selected),
    hand: null,
    wireFrom: null,
    wireTapped: null,
    edits: state.edits + 1,
    say: undoWords(last),
    merge: null,
  };
}

export function redo(state: StudioState): StudioState {
  const moved = redone(state, (step) => carried(step, state.circuit));
  if (moved === null) return state;
  const next = moved.step;
  return {
    ...state,
    circuit: next.circuit,
    past: moved.past,
    future: moved.future,
    selected: stillThere(next.circuit, state.selected),
    hand: null,
    wireFrom: null,
    wireTapped: null,
    edits: state.edits + 1,
    say: undoWords(next, true),
    merge: null,
  };
}

export function openCircuit(state: StudioState, doc: Doc, circuit: Circuit, unsaved = false): StudioState {
  return { ...initialState(circuit, doc), edits: state.edits + 1, savedEdits: unsaved ? state.edits : state.edits + 1, opened: state.opened + 1 };
}

export function renamed(state: StudioState, name: string): StudioState {
  return { ...state, doc: { ...state.doc, name } };
}

export function savedAs(state: StudioState, id: string, rev: number, edits: number): StudioState {
  return { ...state, doc: { id, name: state.doc.name, rev }, savedEdits: Math.max(state.savedEdits, edits) };
}

export function sending(state: StudioState, newKey: () => string): StudioState {
  return { ...state, doc: trying(state.doc, state.circuit, newKey) };
}

export function forgotten(state: StudioState): StudioState {
  return { ...state, doc: { id: null, name: state.doc.name, rev: 0 }, savedEdits: state.edits - 1, say: againWords("circuit") };
}

export function binnedElsewhere(state: StudioState): StudioState {
  return { ...state, doc: { id: null, name: state.doc.name, rev: 0 }, savedEdits: state.edits, say: binnedWords("circuit") };
}

export function namedNew(state: StudioState, name: string): StudioState {
  return { ...renamed(state, name), edits: state.edits + 1 };
}

export function whoWords(by: string): string {
  if (by === "jarvis") return "Jarvis";
  if (by === "claude") return "Claude";
  return "Another screen";
}

function same(a: Circuit, b: Circuit): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function outside(state: StudioState, hub: HubCopy): StudioState {
  const who = whoWords(hub.by);
  const doc: Doc = { id: hub.id ?? state.doc.id, name: hub.name, rev: hub.rev };
  if (same(state.circuit, hub.circuit)) return { ...state, doc, savedEdits: state.edits };
  if (isDirty(state) && hub.by === "phone" && wasSent(state.doc, hub.circuit)) return { ...state, doc };
  if (!isDirty(state)) {
    return {
      ...state,
      doc,
      circuit: hub.circuit,
      past: remembered(state.past, { circuit: state.circuit, by: who }),
      future: [],
      selected: stillThere(hub.circuit, state.selected),
      wireFrom: null,
      wireTapped: null,
      edits: state.edits + 1,
      savedEdits: state.edits + 1,
      say: `${who} changed this: Undo goes back`,
      merge: null,
    };
  }
  return {
    ...state,
    doc,
    past: remembered(state.past, { circuit: hub.circuit, by: you }),
    say: `${who} changed this too: Undo shows ${who === "Jarvis" ? "his" : "that"} version`,
    merge: null,
  };
}

export function nudged(state: StudioState, ops: readonly Op[]): StudioState {
  const made = applyOps(state.circuit, ops);
  if ("problem" in made) return state;
  return { ...state, circuit: made.circuit, edits: state.edits + 1, merge: null };
}

export function setCode(state: StudioState, text: string): StudioState {
  const code = cleanCode(text);
  if (code === state.circuit.code) return state;
  return commit(state, { ...state.circuit, code }, {}, null, { label: "a change to the code" });
}

function tidyCode(text: string): string {
  return text.replace(/\r\n?/g, "\n").replace(/(?![\n\t])[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\p{DI}\u2800]/gu, "");
}

export function cleanCode(text: string): string {
  return tidyCode(text).slice(0, limits.codeChars);
}

export function codeRefused(before: string, next: string, caret = next.length): { words: string; at: number } | null {
  if (next.length <= limits.codeChars) return null;
  const long = tidyCode(next).length;
  if (long <= limits.codeChars) return null;
  const end = before.length - next.length + caret;
  let at = 0;
  while (at < end && before[at] === next[at]) at += 1;
  const count = (many: number) => many.toLocaleString("en-GB");
  return { words: `Not put in: a program here can be ${count(limits.codeChars)} characters at most, and that would make it ${count(long)}. Nothing here has changed.`, at };
}

export function readName(text: string): string | null {
  const name = text.trim().replace(/ {2,}/g, " ");
  return name.length >= 1 && name.length <= 40 && namePattern.test(name) ? name : null;
}

export function freeName(base: string, names: readonly string[]): string {
  if (!names.includes(base)) return base;
  for (let number = 2; number < 1000; number += 1) {
    const name = `${base.slice(0, 40 - String(number).length - 1).trimEnd()} ${number}`;
    if (!names.includes(name)) return name;
  }
  return base;
}

export function newName(names: readonly string[]): string {
  for (let number = 1; number < 1000; number += 1) if (!names.includes(`Circuit ${number}`)) return `Circuit ${number}`;
  return "Circuit";
}

export function toKeep(state: StudioState): Kept {
  return { v: 1, doc: state.doc, circuit: state.circuit, dirty: isDirty(state) };
}

export function fromKept(value: unknown): Kept | null {
  if (typeof value !== "object" || value === null) return null;
  const kept = value as Record<string, unknown>;
  const doc = kept.doc as Record<string, unknown> | null;
  if (kept.v !== 1 || typeof kept.dirty !== "boolean" || typeof doc !== "object" || doc === null) return null;
  if (!(doc.id === null || (typeof doc.id === "string" && /^[0-9a-f]{8}$/.test(doc.id)))) return null;
  if (typeof doc.name !== "string" || readName(doc.name) !== doc.name) return null;
  if (typeof doc.rev !== "number" || !Number.isSafeInteger(doc.rev) || doc.rev < 0) return null;
  const read = readCircuit(kept.circuit);
  if ("problem" in read) return null;
  return { v: 1, doc: { id: doc.id as string | null, name: doc.name, rev: doc.rev, ...readTrying(doc) }, circuit: read.circuit, dirty: kept.dirty };
}

export function restored(kept: Kept): StudioState {
  const state = initialState(kept.circuit, kept.doc);
  return kept.dirty ? { ...state, edits: 1 } : state;
}
