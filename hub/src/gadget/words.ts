import { partNames, unmeasured, type Gadget, type PartId } from "./format.js";
import { programsFor } from "./layout.js";
import type { Lead } from "./made.js";
import { guessedOf } from "./ready.js";

export type Note = { id: string; say: string };

const padParts = ["keypad", "dial", "dialtwo", "oled"];

export function kindFor(parts: readonly PartId[]): string {
  const programs = programsFor(parts);
  if (programs.length > 0 && programs.every((one) => padParts.includes(one))) return "Shortcut pad";
  if (programs.length === 1 && programs[0] === "sensors") return "Room box";
  if (programs.length === 1 && programs[0] === "door") return "Door board";
  return "Test board";
}

export function fittedFor(parts: readonly PartId[]): string[] {
  const names: Readonly<Record<string, string>> = { sensors: "Room sensors" };
  return [...new Set(parts.map((id) => (id === "air" || id === "light" ? (names.sensors as string) : partNames[id])))];
}

export function listed(words: readonly string[]): string {
  return words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

export function guessWords(gadget: Pick<Gadget, "parts" | "sizes">): string | null {
  const which = unmeasured(gadget);
  if (which.length === 0) return null;
  const count = which.reduce((sum, id) => sum + guessedOf(gadget, id), 0);
  return `${count} ${count === 1 ? "size is" : "sizes are"} still a guess: ${listed(which.map((id) => partNames[id].toLowerCase()))}. Boards that look alike differ by a few millimetres, so measure yours before you print.`;
}

export type LeadNeed = { count: number; words: string };

export function leadNeeds(leads: readonly Pick<Lead, "part">[]): LeadNeed[] {
  const boards = leads.filter((one) => one.part !== "keypad" && one.part !== "door");
  const ribbon = leads.filter((one) => one.part === "keypad");
  const names = [...new Set(boards.map((one) => partNames[one.part].toLowerCase()))];
  return [
    ...(boards.length === 0 ? [] : [{ count: boards.length, words: `leads with a socket at one end and a pin at the other, for the ${listed(names)}` }]),
    ...(ribbon.length === 0 ? [] : [{ count: ribbon.length, words: "leads with a pin at both ends, for the keypad's ribbon" }]),
  ];
}

export function wiringNotes(gadget: Pick<Gadget, "parts" | "first">): Note[] {
  const onLid = gadget.parts.filter((id) => id !== "door").map((id) => partNames[id].toLowerCase());
  const [first, other] = gadget.first === "vcc" ? ["VCC", "GND"] : ["GND", "VCC"];
  return [
    ...(gadget.parts.includes("oled") ? [{ id: "first", say: `This is wired for a small screen whose first pin says ${first}. Read the letters on yours before any power goes in. If ${other} comes first, tap the screen and change it here, or the power goes in backwards.` }] : []),
    ...(onLid.length === 0 ? [] : [{ id: "leads", say: `The steps show the ${listed(onLid)} pushed straight into the breadboard, but here the lid holds ${onLid.length === 1 ? "it" : "them"}. Run a lead from each pin to the hole shown instead.` }]),
    { id: "power", say: "The steps end with power. Stop before that one and do step 2 first, which puts the program on." },
  ];
}

export function notesFor(gadget: Pick<Gadget, "parts">): Note[] {
  const has = (id: PartId) => gadget.parts.includes(id);
  const notes: Note[] = [];
  const loose = (["oled", "air", "light"] as const).filter(has).map((id) => partNames[id].toLowerCase());
  if (loose.length > 0) notes.push({ id: "glue", say: `A dab of hot glue at the edge keeps the ${listed(loose)} in place. Keep it off the pins.` });
  if (has("keypad")) notes.push({ id: "keypad", say: "The keypad sticks to the top of the lid by its own backing. Feed its ribbon through the slot first." });
  if (has("dial")) notes.push({ id: "dial", say: "A dial is held by its own nut, on top of the lid." });
  if (has("dialtwo")) notes.push({ id: "dialtwo", say: "The second dial needs the first of its little switches on, so it answers at 0x31. Two at 0x30 would talk over each other." });
  if (has("air")) notes.push({ id: "air", say: "The Pico is warm and shares this box with the air sensor, so it may read a little high. The Room box's own case keeps them apart." });
  if (has("air") || has("light")) notes.push({ id: "motion", say: "Its program also reports movement, and with no motion sensor fitted it always says there's none." });
  return notes;
}
