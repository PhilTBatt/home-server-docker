import type { Hub as CircuitsHub, Saved } from "../circuits/api.js";
import { readCircuit, type Circuit } from "../circuits/model.js";

export type Mark = { robot: string; made: string };
export type Which = "his" | "fresh" | null;
export type Outcome =
  | { did: "made" | "updated" | "same" | "his"; id: string; name: string; words: string }
  | { did: "ask"; id: string; name: string; words: string }
  | { did: "failed"; words: string };
export type CircuitsDoor = Pick<CircuitsHub, "list" | "get" | "add" | "save" | "open">;

export const keptCircuitKey = "cs-unsaved";
export const unsavedWords = "The Circuit studio still has changes of yours it hasn't saved. Open it and let it say Saved, then come back and try again.";
const markPattern = /^# From the Robotics studio: robot ([0-9a-f]{8}), wiring ([0-9a-f]{8})\.[^\n]*\n/;
const nameMost = 40;
const mostNamed = 6;

function marked(robot: string, made: string): string {
  return `# From the Robotics studio: robot ${robot}, wiring ${made}. Keep this line: it's how your own changes are told apart.\n`;
}

export function readMark(code: string): Mark | null {
  const found = markPattern.exec(code);
  return found === null ? null : { robot: found[1] as string, made: found[2] as string };
}

export function printOf(circuit: Circuit): string {
  const read = readCircuit(circuit);
  const whole = "problem" in read ? circuit : read.circuit;
  const text = JSON.stringify({ ...whole, code: whole.code.replace(markPattern, ""), parts: whole.parts.map((part) => (part.kind === "sonar" ? { ...part, value: 0 } : part)) });
  let hash = 0x811c9dc5;
  for (let at = 0; at < text.length; at += 1) {
    hash ^= text.charCodeAt(at);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

export function withMark(circuit: Circuit, robot: string): Circuit {
  return { ...circuit, code: marked(robot, printOf(circuit)) + circuit.code };
}

export function isUntouched(circuit: Circuit): boolean {
  return readMark(circuit.code)?.made === printOf(circuit);
}

export function wiringName(robotName: string, number = 1): string {
  const end = ` wiring${number === 1 ? "" : ` ${number}`}`;
  return `${robotName.slice(0, nameMost - end.length).trimEnd()}${end}`;
}

export async function openWiring(hub: CircuitsDoor, robot: { id: string; name: string }, circuit: Circuit, pick: Which = null): Promise<Outcome> {
  const made = withMark(circuit, robot.id);
  const print = printOf(circuit);
  const fits = readCircuit(made);
  if ("problem" in fits) return { did: "failed", words: `The Circuit studio can't take this one: ${fits.problem}` };
  const listing = await hub.list();
  if (!listing.ok) return { did: "failed", words: `Couldn't read your circuits: ${listing.words}` };
  const names = Array.from({ length: mostNamed }, (_, at) => wiringName(robot.name, at + 1));
  const mine: Saved[] = [];
  for (const one of listing.value.circuits.filter((summary) => names.includes(summary.name)).sort((a, b) => (a.changed < b.changed ? 1 : -1))) {
    const got = await hub.get(one.id);
    if (!got.ok) return { did: "failed", words: `Couldn't read ${one.name}: ${got.words}` };
    if (readMark(got.value.circuit.code)?.robot === robot.id) mine.push(got.value);
  }
  const opened = async (did: "made" | "updated" | "same" | "his", id: string, name: string, words: string): Promise<Outcome> => {
    const reply = await hub.open(id);
    return reply.ok ? { did, id, name, words } : { did: "failed", words: `${name} is saved, but the studio wouldn't open it: ${reply.words}` };
  };
  const untouched = mine.find((one) => isUntouched(one.circuit));
  const his = mine.find((one) => !isUntouched(one.circuit));
  if (untouched !== undefined && pick !== "his") {
    if (printOf(untouched.circuit) === print) return opened("same", untouched.id, untouched.name, `Opening ${untouched.name}.`);
    const saved = await hub.save(untouched.id, untouched.rev, { circuit: made });
    return saved.ok ? opened("updated", untouched.id, untouched.name, `${untouched.name} now matches the robot.`) : { did: "failed", words: `Couldn't bring ${untouched.name} up to date: ${saved.words}` };
  }
  if (his !== undefined && pick !== "fresh") {
    if (pick === "his" || readMark(his.circuit.code)?.made === print) return opened("his", his.id, his.name, `Opening ${his.name}, with your own changes in it.`);
    return { did: "ask", id: his.id, name: his.name, words: `You've changed ${his.name} since it was made, and the robot has changed too. Yours is never written over.` };
  }
  const taken = listing.value.circuits.map((one) => one.name);
  const name = names.find((one) => !taken.includes(one));
  if (name === undefined) return { did: "failed", words: `There are ${mostNamed} circuits with this robot's name already. Remove one in the Circuit studio first` };
  const added = await hub.add(name, made);
  return added.ok ? opened("made", added.value.circuit.id, name, `Made ${name}.`) : { did: "failed", words: `Couldn't make the circuit: ${added.words}` };
}

export function hasUnsaved(kept: unknown): boolean | null {
  return typeof kept === "object" && kept !== null && (kept as { dirty?: unknown }).dirty === true ? true : null;
}
