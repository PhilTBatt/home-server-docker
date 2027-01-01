import { errorOf, hubAsk, lastSentenceOf, reasonOf, requestIn, type CodeWordReply } from "./code-words.js";
import { hubApiUrl } from "./hub-tools.js";
import { matchHeld } from "./lists.js";
import { failed, hubErrorWhy, hubOddWhy, hubSilentWhy } from "./manner.js";
import { printNotFoundSay } from "./print-list.js";

export const modelSteps = ["round", "left", "right", "up", "down", "in", "out", "plate", "reset"] as const;
export type ModelStep = (typeof modelSteps)[number];
export type ModelWord = { kind: "step"; step: ModelStep } | { kind: "show"; words: string };

export const modelStepWords: Readonly<Record<ModelStep, readonly string[]>> = {
  round: ["turn it round", "turn it around", "turn the model round", "turn the model around", "spin it round", "spin it around", "show me the other side", "show me the back of it"],
  left: ["turn it left", "turn it to the left", "turn the model left", "turn the model to the left"],
  right: ["turn it right", "turn it to the right", "turn the model right", "turn the model to the right"],
  up: ["tip it up", "tilt it up", "tip the model up", "tilt the model up"],
  down: ["tip it down", "tilt it down", "tip the model down", "tilt the model down"],
  in: ["zoom in", "zoom in on it", "zoom in on the model", "zoom in a bit"],
  out: ["zoom out", "zoom out a bit", "zoom out from the model"],
  plate: ["next plate", "the next plate", "show me the next plate", "go to the next plate"],
  reset: ["show me the whole model", "show me the whole thing", "put the model back", "straighten it", "straighten it up"],
};
export const modelStepSays: Readonly<Record<ModelStep, string>> = { round: "Turned round.", left: "Turned left.", right: "Turned right.", up: "Tipped up.", down: "Tipped down.", in: "Closer.", out: "Further back.", plate: "Next plate.", reset: "Straightened." };
export const modelOnePlateSay = "It only has the one plate.";
export const modelFailedSay = "I couldn't reach the model on the wall.";
export const modelShowFailedSay = "I couldn't put that model on the wall.";
export const modelGuestSay = "The hub's in guest mode, so your models stay hidden.";
export const modelFlatSay = "That's a picture, so it doesn't turn.";
export const modelNotOnListSay = printNotFoundSay;
export const modelSeveralSay = "More than one thing on the print list matches that. Say a little more of it.";
export const modelNoLinkSay = "That one has no model linked to it yet.";
export const modelNotKeptSay = "Its model isn't in your library yet. Download it, then share the file to Home Hub.";
export const modelWordsMost = 80;

const showing = /^(?:show me|show|put up|bring up) (?:the |my )?model (?:for|of) (?:the |my )?(.+)$/;
const showingOwned = /^(?:show me|show|put up|bring up) (?:the |my )?(.+?)(?:'s|s') model$/;

function alone(said: string): ModelWord | null {
  const request = requestIn(said);
  for (const step of modelSteps) if (modelStepWords[step].includes(request)) return { kind: "step", step };
  const found = showing.exec(request) ?? showingOwned.exec(request);
  const words = found === null ? "" : found[1].replace(/\s+/g, " ").replace(/ (?:on the wall|please)$/, "").trim();
  return words === "" || [...words].length > modelWordsMost || /^(?:it|that|this|one)$/.test(words) ? null : { kind: "show", words };
}

export function modelWordIn(said: string): ModelWord | null {
  const whole = alone(said);
  if (whole !== null) return whole;
  const last = lastSentenceOf(said);
  return last === null ? null : alone(last);
}

type Linked = { id: string; text: string; model: string | null };

export function readLinked(fields: Record<string, unknown>): Linked[] | "guest" | null {
  if (fields.guest === true) return "guest";
  if (!Array.isArray(fields.items)) return null;
  const items: Linked[] = [];
  for (const one of fields.items as unknown[]) {
    const { id, text, model } = (typeof one === "object" && one !== null ? one : {}) as Record<string, unknown>;
    if (typeof id !== "string" || !/^[0-9a-f]{8}$/.test(id) || typeof text !== "string") return null;
    const link = typeof model === "object" && model !== null ? (model as Record<string, unknown>).id : null;
    const words = [...text.replace(/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\p{DI}\u2800]+/gu, " ").replace(/\s+/g, " ").trim()].slice(0, modelWordsMost).join("");
    if (words !== "") items.push({ id, text: words, model: typeof link === "string" && /^[a-z0-9-]{1,40}$/.test(link) ? link : null });
  }
  return items;
}

export async function onModelWord(token: string | null, word: ModelWord, signal: AbortSignal, url = hubApiUrl): Promise<CodeWordReply | null> {
  if (token === null) return null;
  const headers = { Authorization: `Bearer ${token}` };
  const sending = { ...headers, "content-type": "application/json" };
  const guest = (status: number, fields: Record<string, unknown>) => status === 409 && typeof fields.error === "string" && fields.error.includes("guest mode");
  try {
    if (word.kind === "step") {
      const { status, fields } = await hubAsk("/bench/look", { method: "POST", headers: sending, body: JSON.stringify({ step: word.step }) }, signal, url);
      if (status === 409 && typeof fields.error === "string" && /^That's a picture\b/.test(fields.error)) return { say: modelFlatSay };
      if (status === 409 && !guest(status, fields)) return null;
      if (guest(status, fields)) return { say: modelGuestSay };
      if (status !== 200) return { say: failed(modelFailedSay, hubErrorWhy), note: `the hub said: ${errorOf(fields, status)}` };
      return { say: word.step === "plate" && typeof fields.plates === "number" && fields.plates < 2 ? modelOnePlateSay : modelStepSays[word.step], note: `model ${word.step}` };
    }
    const list = await hubAsk("/print-list", { headers }, signal, url);
    if (list.status !== 200) return { say: failed(modelShowFailedSay, hubErrorWhy), note: `the hub said: ${errorOf(list.fields, list.status)}` };
    const items = readLinked(list.fields);
    if (items === "guest") return { say: modelGuestSay };
    if (items === null) return { say: failed(modelShowFailedSay, hubOddWhy), note: "the hub's reply wasn't its print list" };
    const found = matchHeld(items, word.words);
    if (found === "none") return { say: modelNotOnListSay };
    if (found === "several") return { say: modelSeveralSay };
    const link = items.find((one) => one.id === found.id)?.model ?? null;
    if (link === null) return { say: modelNoLinkSay };
    const shown = await hubAsk("/model-library/shown", { method: "POST", headers: sending, body: JSON.stringify({ model: link }) }, signal, url);
    if (shown.status === 404) return { say: modelNotKeptSay };
    if (guest(shown.status, shown.fields)) return { say: modelGuestSay };
    if (shown.status !== 200) return { say: failed(modelShowFailedSay, hubErrorWhy), note: `the hub said: ${errorOf(shown.fields, shown.status)}` };
    const opened = await hubAsk("/wall/page", { method: "POST", headers: sending, body: JSON.stringify({ page: "model", by: "words" }) }, signal, url);
    if (opened.status !== 200) return { say: failed(modelShowFailedSay, hubErrorWhy), note: `the wall said: ${errorOf(opened.fields, opened.status)}` };
    return { say: `The model for ${found.text} is on the wall.`, note: "model shown" };
  } catch (error) {
    return { say: failed(word.kind === "step" ? modelFailedSay : modelShowFailedSay, hubSilentWhy), note: `couldn't reach the hub: ${reasonOf(error)}` };
  }
}

export function modelDoes(word: ModelWord): string {
  if (word.kind === "show") return `put the model for "${word.words}" on the wall`;
  return word.step === "plate" ? "show the model's next plate on the wall" : word.step === "reset" ? "put the model on the wall back as it started" : word.step === "in" || word.step === "out" ? `zoom ${word.step} on the model on the wall` : `turn the model on the wall ${word.step}`;
}
