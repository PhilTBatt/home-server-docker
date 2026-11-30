import { isObject, isPlain, thingPattern, timePattern } from "./run.js";

export type Card = { id: string; name: string; element: string; type: string; cost: number; numbers: Record<string, number>; changedAt?: string; changedBy?: ChangedBy };
export type Tweak = { name?: string; cost?: number; numbers?: Record<string, number>; by: ChangedBy };
export type CardsRead = { ok: true; cards: Card[] } | { ok: false; why: string };

export const changedBys = ["phone", "claude"] as const;
export type ChangedBy = (typeof changedBys)[number];
export const mostTableCards = 500;
export const mostNumbers = 8;
export const mostCost = 10;
export const mostNumber = 999;
export const mostNameLength = 40;
export const cardsFileMostBytes = 512 * 1024;
export const tweakBodyLimit = 2048;

export const wordPattern = /^[A-Za-z]+(?: [A-Za-z]+)*$/;
export const numberNamePattern = /^[a-z][A-Za-z0-9]{0,19}$/;

const cardKeys = ["changedAt", "changedBy", "cost", "element", "id", "name", "numbers", "type"];
const neededCardKeys = ["cost", "element", "id", "name", "numbers", "type"];
const tweakKeys = ["by", "cost", "name", "numbers"];

export function isWord(value: unknown): value is string {
  return typeof value === "string" && value.length <= 20 && wordPattern.test(value);
}

function isCount(value: unknown, most: number): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= most;
}

function readNumbers(value: unknown): Record<string, number> | null {
  if (!isObject(value)) return null;
  const entries = Object.entries(value);
  if (entries.length > mostNumbers) return null;
  const numbers: Record<string, number> = {};
  for (const [name, number] of entries) {
    if (!numberNamePattern.test(name) || !isCount(number, mostNumber)) return null;
    numbers[name] = number;
  }
  return numbers;
}

export function readCard(value: unknown): Card | null {
  if (!isObject(value) || Object.keys(value).some((key) => !cardKeys.includes(key)) || neededCardKeys.some((key) => !(key in value))) return null;
  if (typeof value.id !== "string" || !thingPattern.test(value.id) || !isPlain(value.name, mostNameLength) || !isWord(value.element) || !isWord(value.type) || !isCount(value.cost, mostCost)) return null;
  const numbers = readNumbers(value.numbers);
  if (numbers === null) return null;
  const card: Card = { id: value.id, name: value.name, element: value.element, type: value.type, cost: value.cost, numbers };
  if ("changedAt" in value) {
    if (typeof value.changedAt !== "string" || !timePattern.test(value.changedAt) || !Number.isFinite(Date.parse(value.changedAt))) return null;
    card.changedAt = new Date(Date.parse(value.changedAt)).toISOString();
  }
  if ("changedBy" in value) {
    const by = changedBys.find((one) => one === value.changedBy);
    if (by === undefined) return null;
    card.changedBy = by;
  }
  return card;
}

export function readCardsFile(text: string): CardsRead {
  if (text.length > cardsFileMostBytes) return { ok: false, why: "the card table's file is over 512 KB" };
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { ok: false, why: "the card table's file isn't JSON" };
  }
  if (!isObject(value) || Object.keys(value).join(",") !== "cards" || !Array.isArray(value.cards)) return { ok: false, why: "the card table's file must be { \"cards\": [ ... ] } and nothing else" };
  if (value.cards.length > mostTableCards) return { ok: false, why: `the card table has over ${mostTableCards} cards` };
  const cards: Card[] = [];
  const seen = new Set<string>();
  for (const [index, one] of value.cards.entries()) {
    const card = readCard(one);
    if (card === null) return { ok: false, why: `card number ${index + 1} in the card table isn't in the card format` };
    if (seen.has(card.id)) return { ok: false, why: `card number ${index + 1} in the card table has the same id as one before it` };
    seen.add(card.id);
    cards.push(card);
  }
  return { ok: true, cards };
}

export function readTweak(value: unknown): Tweak | { refused: string } {
  if (!isObject(value) || Object.keys(value).some((key) => !tweakKeys.includes(key))) return { refused: "Send { by: phone or claude } with any of name, cost and numbers, and nothing else" };
  const by = changedBys.find((one) => one === value.by);
  if (by === undefined) return { refused: "by must be phone or claude" };
  const tweak: Tweak = { by };
  if ("name" in value) {
    if (!isPlain(value.name, mostNameLength)) return { refused: `name must be 1 to ${mostNameLength} letters, digits, spaces and ' . , -` };
    tweak.name = value.name;
  }
  if ("cost" in value) {
    if (!isCount(value.cost, mostCost)) return { refused: `cost must be a whole number from 0 to ${mostCost}` };
    tweak.cost = value.cost;
  }
  if ("numbers" in value) {
    const numbers = readNumbers(value.numbers);
    if (numbers === null || Object.keys(numbers).length === 0) return { refused: `numbers must name the card's own numbers, each a whole number from 0 to ${mostNumber}` };
    tweak.numbers = numbers;
  }
  if (tweak.name === undefined && tweak.cost === undefined && tweak.numbers === undefined) return { refused: "Change at least one of name, cost and numbers" };
  return tweak;
}

export function tweaked(card: Card, tweak: Tweak, at: Date): Card | { refused: string } {
  const numbers = { ...card.numbers };
  for (const [name, number] of Object.entries(tweak.numbers ?? {})) {
    if (!Object.hasOwn(card.numbers, name)) return { refused: "numbers can only change the card's own numbers: add a new one in the card table's file" };
    numbers[name] = number;
  }
  return { ...card, name: tweak.name ?? card.name, cost: tweak.cost ?? card.cost, numbers, changedAt: at.toISOString(), changedBy: tweak.by };
}
