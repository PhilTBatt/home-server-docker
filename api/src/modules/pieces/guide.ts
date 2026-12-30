import { valueMost } from "../bench/types.js";
import { shortMost, type Guide, type GuideStep } from "../guides/guides.js";
import type { LibraryModel } from "../modellibrary/library.js";
import type { Apart, Piece } from "./pieces.js";
import type { Holds, KeptSteps, PieceStep, Way, Where } from "./steps.js";
import type { Vec } from "./shells.js";

export const modelGuidePattern = /^model-([0-9a-f]{8})$/;
export const guideIdOf = (model: string): string => `model-${model}`;

export function modelOfGuide(guide: string): string | null {
  return modelGuidePattern.exec(guide)?.[1] ?? null;
}

const plain = (value: number): string => (value >= 10 ? String(Math.round(value)) : String(Math.round(value * 10) / 10));

export function sizeWords(size: Vec): string {
  return `${plain(size[0])} by ${plain(size[1])} mm, ${plain(size[2])} mm tall`;
}

export function pieceLook(piece: Pick<Piece, "size" | "plate">, plates: number): string {
  return `${sizeWords(piece.size)} as printed${piece.plate !== null && plates > 1 ? `, on plate ${piece.plate}` : ""}`;
}

export function platesOf(apart: Apart): number {
  return new Set(apart.pieces.map((piece) => piece.plate)).size;
}

export function namesOf(apart: Apart, kept: Pick<KeptSteps, "names"> | null): Record<string, string> {
  return Object.fromEntries(apart.pieces.map((piece) => [piece.id, kept?.names[piece.id] ?? piece.name]));
}

const wayWords: Readonly<Record<Way, readonly [string, string]>> = {
  "as-printed": ["the way up it was printed", "the way up they were printed"],
  "upside-down": ["upside down from how it was printed", "upside down from how they were printed"],
  "on-its-side": ["on its side", "on their sides"],
  "stood-up": ["stood up on its end", "stood up on their ends"],
};
const holdsWords: Readonly<Record<Holds, string>> = { push: "It pushes in and stays by itself", clip: "It clips on", slide: "It slides on", screw: "Screws hold it", glue: "Glue holds it", rest: "It just sits there" };
const whereWords: Readonly<Record<Exclude<Where, "start">, string>> = { above: "on top of", below: "under", left: "to the left of", right: "to the right of", front: "in front of", back: "behind", inside: "inside" };

export function theName(name: string): string {
  const plain = /^\p{Lu}(?!\p{Lu}|\d)/u.test(name) ? `${name.charAt(0).toLowerCase()}${name.slice(1)}` : name;
  return /^the | \d+$/i.test(plain) ? plain : `the ${plain}`;
}

export function together(names: readonly string[]): string {
  if (names.length < 2) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

export const mostNamed = 3;

export function severalWords(names: readonly string[]): string {
  return names.length > mostNamed ? `${names.length} pieces` : together(names);
}

function sentence(words: string): string {
  return `${words.charAt(0).toUpperCase()}${words.slice(1)}.`;
}

export function howWords(step: PieceStep, names: Readonly<Record<string, string>>): string {
  if (step.pieces.length === 0) return "";
  const which = step.way === "as-printed" && step.where !== "start" ? "" : `, ${wayWords[step.way][step.pieces.length > 1 ? 1 : 0]}`;
  if (step.where === "start") return sentence(`${severalWords(step.pieces.map((piece) => theName(names[piece] ?? piece)))}${which}`);
  const what = step.on === null ? "what's done so far" : theName(names[step.on] ?? step.on);
  return `${sentence(`${whereWords[step.where]} ${what}${which}`)} ${holdsWords[step.holds]}.`;
}

export const stopMost = 30;

export function stopName(step: PieceStep, names: Readonly<Record<string, string>>): string {
  if (step.pieces.length === 0) return step.holds === "glue" ? "Glue" : step.holds === "screw" ? "Screws" : "Check";
  const first = names[step.pieces[0]] ?? step.pieces[0];
  const both = step.pieces.length === 2 ? `${first} and ${names[step.pieces[1]] ?? step.pieces[1]}` : "";
  return step.pieces.length === 1 ? first : both !== "" && both.length <= stopMost ? both : `${first} and ${step.pieces.length - 1} more`;
}

function shorter(name: string, most: number): string {
  const plain = name.replace(/^the /i, "").trim();
  const whole = plain.length <= most ? plain : plain.slice(0, most + 1).replace(/\s+\S*$/, "").replace(/(?: (?:and|of|the|with|for|to|a|in|on))+$/i, "");
  const cut = whole === "" || whole.length > most ? plain.slice(0, most).trim() : whole;
  return `${cut.charAt(0).toUpperCase()}${cut.slice(1)}`;
}

export function stepShorts(steps: readonly PieceStep[], names: Readonly<Record<string, string>>): string[] {
  const used = new Set<string>();
  const numbered = (name: string, tail: string): string => `${shorter(name, shortMost - tail.length)}${tail}`;
  return steps.map((step) => {
    const name = step.pieces.length < 2 ? stopName(step, names) : (names[step.pieces[0]] ?? step.pieces[0]);
    const tail = step.pieces.length > 1 ? ` + ${step.pieces.length - 1}` : name.length > shortMost ? (/ \d+$/.exec(name)?.[0] ?? "") : "";
    const base = tail === "" || step.pieces.length > 1 ? name : name.slice(0, -tail.length);
    let short = numbered(base, tail);
    for (let next = 2; used.has(short.toLowerCase()); next += 1) short = numbered(base, `${tail} ${next}`);
    used.add(short.toLowerCase());
    return short;
  });
}

const wayFacts: Readonly<Record<Exclude<Way, "as-printed">, string>> = { "upside-down": "upside down", "on-its-side": "on its side", "stood-up": "stood up on its end" };
const holdsFacts: Readonly<Record<Holds, string>> = { push: "by pushing in", clip: "by clipping on", slide: "by sliding on", screw: "with screws", glue: "with glue", rest: "it just sits there" };

export function pieceFacts(step: PieceStep, names: Readonly<Record<string, string>>): [string, string][] {
  if (step.pieces.length === 0) return [];
  const goes = step.where === "start" ? "" : `${whereWords[step.where]} ${step.on === null ? "what’s on already" : theName(names[step.on] ?? step.on)}`;
  const facts: [string, string][] = [...(goes === "" || goes.length > valueMost ? [] : [["Goes", goes] as [string, string]]), step.way === "as-printed" ? ["Holds", holdsFacts[step.holds]] : ["Which way", wayFacts[step.way]]];
  return facts;
}

export function stepOfPiece(kept: Pick<KeptSteps, "steps">, piece: string): number | null {
  const at = kept.steps.findIndex((step) => step.pieces.includes(piece));
  return at < 0 ? null : at + 1;
}

export function buildGuide(model: Pick<LibraryModel, "id" | "title">, apart: Apart, kept: KeptSteps): Guide {
  const names = namesOf(apart, kept);
  const plates = platesOf(apart);
  const shorts = stepShorts(kept.steps, names);
  const steps = kept.steps.map((step, index): GuideStep => {
    const pieces = step.pieces.flatMap((id) => apart.pieces.find((piece) => piece.id === id) ?? []);
    const name = severalWords(pieces.map((piece) => names[piece.id]));
    const need = pieces.length === 0 ? null : { kind: "piece" as const, name, look: pieces.length === 1 ? pieceLook(pieces[0], plates) : pieces.length > mostNamed ? "" : `${pieces.length} pieces`, ...(pieces.length > 1 ? { count: pieces.length } : {}) };
    return { id: `s${index + 1}`, short: shorts[index], say: step.say, done: step.done, kind: "piece", need, mark: null, goes: { pieces: [...step.pieces], on: step.on, where: step.where, way: step.way }, facts: pieceFacts(step, names) };
  });
  return { id: guideIdOf(model.id), title: model.title, names: [], starter: null, steps, model: { places: apart.places, pieces: apart.pieces.map((piece) => ({ id: piece.id, name: names[piece.id] })) } };
}
