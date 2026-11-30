export type Choice = { floor: number; kind: string; picked: string | null; offered?: string[] };
export type Run = { id: string; seed: string; version: string; startedAt: string; endedAt: string; cards: string[]; choices: Choice[]; floor: number; act?: number; won: boolean; endedBy: string };
export type StoredRun = Run & { receivedAt: string };
export type Refused = { refused: string };

export const runBodyLimit = 32 * 1024;
export const mostCards = 200;
export const mostChoices = 300;
export const mostOffered = 10;
export const mostFloor = 999;
export const mostAct = 99;
export const mostRunMs = 7 * 86_400_000;
export const aheadMs = 10 * 60_000;
export const earliest = Date.parse("2020-01-01T00:00:00.000Z");

export const idPattern = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
export const thingPattern = /^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/;
export const versionPattern = /^[A-Za-z0-9][A-Za-z0-9.+-]{0,31}$/;
export const kindPattern = /^[a-z][a-z-]{0,19}$/;
export const timePattern = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,7})?Z$/;
export const plainPattern = /^[A-Za-z0-9](?:[A-Za-z0-9 '.,-]*[A-Za-z0-9.])?$/;

const runKeys = ["act", "cards", "choices", "endedAt", "endedBy", "floor", "id", "seed", "startedAt", "version", "won"];
const neededRunKeys = runKeys.filter((key) => key !== "act");
const choiceKeys = ["floor", "kind", "offered", "picked"];
const neededChoiceKeys = ["floor", "kind", "picked"];

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isPlain(value: unknown, most: number): value is string {
  return typeof value === "string" && value.length <= most && plainPattern.test(value) && !/ {2}/.test(value);
}

function wholeIn(value: unknown, least: number, most: number): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= least && value <= most;
}

function keysFit(value: Record<string, unknown>, allowed: readonly string[], needed: readonly string[]): string | null {
  const unknown = Object.keys(value).find((key) => !allowed.includes(key));
  if (unknown !== undefined) return "a field that isn't in the run format";
  const missing = needed.find((key) => !(key in value));
  if (missing !== undefined) return `${missing} is missing`;
  return null;
}

function timeOf(value: unknown): number | null {
  if (typeof value !== "string" || !timePattern.test(value)) return null;
  const at = Date.parse(value);
  return Number.isFinite(at) && new Date(at).toISOString().slice(0, 19) === value.slice(0, 19) ? at : null;
}

function readChoice(value: unknown, index: number): Choice | Refused {
  const where = `choices[${index}]`;
  if (!isObject(value)) return { refused: `${where} must be an object` };
  const keys = keysFit(value, choiceKeys, neededChoiceKeys);
  if (keys !== null) return { refused: `${where}: ${keys}` };
  if (!wholeIn(value.floor, 0, mostFloor)) return { refused: `${where}.floor must be a whole number from 0 to ${mostFloor}` };
  if (typeof value.kind !== "string" || !kindPattern.test(value.kind)) return { refused: `${where}.kind must be 1 to 20 lower-case letters or dashes, like card or rest` };
  if (value.picked !== null && (typeof value.picked !== "string" || !thingPattern.test(value.picked))) return { refused: `${where}.picked must be null or an id of 1 to 40 letters, digits, _ or -` };
  const choice: Choice = { floor: value.floor, kind: value.kind, picked: value.picked };
  if ("offered" in value) {
    if (!Array.isArray(value.offered) || value.offered.length > mostOffered || !value.offered.every((one) => typeof one === "string" && thingPattern.test(one))) return { refused: `${where}.offered must be a list of at most ${mostOffered} ids of 1 to 40 letters, digits, _ or -` };
    choice.offered = [...value.offered];
  }
  return choice;
}

export function readRun(value: unknown, now: number): Run | Refused {
  if (!isObject(value)) return { refused: "a run must be a JSON object" };
  const keys = keysFit(value, runKeys, neededRunKeys);
  if (keys !== null) return { refused: keys };
  if (typeof value.id !== "string" || !idPattern.test(value.id)) return { refused: "id must be 1 to 64 letters, digits, _ or -, starting with a letter or digit" };
  if (typeof value.seed !== "string" || !idPattern.test(value.seed)) return { refused: "seed must be a string of 1 to 64 letters, digits, _ or -: send a number as text" };
  if (typeof value.version !== "string" || !versionPattern.test(value.version)) return { refused: "version must be 1 to 32 letters, digits, . + or -" };
  const started = timeOf(value.startedAt);
  const ended = timeOf(value.endedAt);
  if (started === null || ended === null) return { refused: "startedAt and endedAt must be UTC times like 2026-01-31T20:15:00Z" };
  if (started < earliest || ended < started || ended - started > mostRunMs || ended > now + aheadMs) return { refused: "startedAt must be before endedAt, a run at most 7 days long, and not in the future" };
  if (!Array.isArray(value.cards) || value.cards.length > mostCards || !value.cards.every((one) => typeof one === "string" && thingPattern.test(one))) return { refused: `cards must be a list of at most ${mostCards} card ids of 1 to 40 letters, digits, _ or -` };
  if (!Array.isArray(value.choices) || value.choices.length > mostChoices) return { refused: `choices must be a list of at most ${mostChoices}` };
  const choices: Choice[] = [];
  for (const [index, one] of value.choices.entries()) {
    const choice = readChoice(one, index);
    if ("refused" in choice) return choice;
    choices.push(choice);
  }
  if (!wholeIn(value.floor, 0, mostFloor)) return { refused: `floor must be a whole number from 0 to ${mostFloor}` };
  if ("act" in value && !wholeIn(value.act, 0, mostAct)) return { refused: `act must be a whole number from 0 to ${mostAct}` };
  if (typeof value.won !== "boolean") return { refused: "won must be true or false" };
  if (!isPlain(value.endedBy, 60)) return { refused: "endedBy must be 1 to 60 letters, digits, spaces and ' . , -, like Stone Golem or won" };
  const run: Run = { id: value.id, seed: value.seed, version: value.version, startedAt: new Date(started).toISOString(), endedAt: new Date(ended).toISOString(), cards: [...(value.cards as string[])], choices, floor: value.floor, won: value.won, endedBy: value.endedBy };
  if (typeof value.act === "number") run.act = value.act;
  return run;
}

export function readStoredRun(value: unknown): StoredRun | null {
  if (!isObject(value) || typeof value.receivedAt !== "string" || timeOf(value.receivedAt) === null) return null;
  const { receivedAt, ...rest } = value;
  const run = readRun(rest, Date.parse(receivedAt as string));
  if ("refused" in run) return null;
  return { ...run, receivedAt: new Date(Date.parse(receivedAt as string)).toISOString() };
}
