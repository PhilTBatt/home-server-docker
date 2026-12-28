import { errorOf, hubAsk, lastSentenceOf, reasonOf, requestIn, type CodeWordReply } from "./code-words.js";
import { hubApiUrl } from "./hub-tools.js";
import { failed, hubErrorWhy, hubSilentWhy } from "./manner.js";

export type DesignWord = { kind: "new"; words: string } | { kind: "change"; words: string };

export const designWordsMost = 400;
export const designStartedSay = "I've asked for the design. It'll be on your phone's Workshop page shortly, and I'll put it on the wall when it's made.";
export const designChangingSay = "Changing the design now. The new one will be on the wall and your phone shortly.";
export const designFailedSay = "I couldn't ask for the design.";
export const designGuestSay = "The hub's in guest mode, so nothing is designed until that's off.";
export const designLockedSay = "The hub's locked down, so nothing is designed.";
export const designBusySay = "A design is already being written. Ask again when it's done.";
export const designDaySay = "Today's designs are used up. The sliders on your phone still work.";

const starting = /^(?:can you |could you |will you |please )?(?:design|make|model|draw up) (?:me |us )?(?:a |an |some )?(?:3d )?(?:model|design|part) (?:for|of) (.+)$/;
const designing = /^(?:can you |could you |will you |please )?design (?:me |us )?(.+)$/;
const changing = /^make (?:it|the design|the model|the part) (.+)$|^(?:give|add) (?:it|the design|the model|the part) (.+)$|^(?:change|alter) (?:it|the design|the model|the part) (?:so|to) (.+)$/;
const shaping = /\d|\b(?:mm|cm|millimetres?|centimetres?|half|twice|double|size|taller|shorter|wider|narrower|thicker|thinner|longer|deeper|shallower|bigger|smaller|larger|slimmer|chunkier|stronger|sturdier|tighter|looser|rounder|round|rounded|square|squarer|flat|flatter|hollow|solid|holes?|slots?|edges?|corners?|walls?|base|lid|lip|rim|gap|hook|handle|chamfer|fillet|radius|diameter|width|height|depth|length|thickness|clearance|angle)\b/;
const aTime = /^\S+ it (?:for |at |to )?(?:(?:half|quarter|five|ten|twenty|twenty five|\d{1,2})(?: past| to)? )?(?:\d{1,2}(?:[: .]\d\d)?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|midnight|midday|noon)(?: ?(?:am|pm|a m|p m|o'?clock))?(?: (?:in the (?:morning|evening|afternoon)|at night|tonight|tomorrow|today|instead|for bedtime))*$/;
const pronouns = /^(?:it|that|this|them|something|one|anything|a thing)$/;

function alone(said: string): DesignWord | null {
  const request = requestIn(said);
  const asked = starting.exec(request) ?? designing.exec(request);
  if (asked !== null) {
    const words = asked[1].replace(/\s+/g, " ").trim();
    return words === "" || pronouns.test(words) || [...words].length > designWordsMost ? null : { kind: "new", words };
  }
  const change = changing.exec(request);
  if (change !== null) {
    const words = request.replace(/\s+/g, " ").trim();
    if (aTime.test(words)) return null;
    return [...words].length > designWordsMost || (/^\S+ it /.test(words) && !shaping.test(words.replace(/^\S+ it /, ""))) ? null : { kind: "change", words };
  }
  return null;
}

export function designWordIn(said: string): DesignWord | null {
  const whole = alone(said);
  if (whole !== null) return whole;
  const last = lastSentenceOf(said);
  return last === null ? null : alone(last);
}

export async function onDesignWord(token: string | null, word: DesignWord, signal: AbortSignal, url = hubApiUrl): Promise<CodeWordReply | null> {
  if (token === null) return null;
  const headers = { Authorization: `Bearer ${token}`, "content-type": "application/json" };
  try {
    const { status, fields } = await hubAsk(word.kind === "new" ? "/design/ask" : "/design/change", { method: "POST", headers, body: JSON.stringify({ request: word.words }) }, signal, url);
    const error = typeof fields.error === "string" ? fields.error : "";
    if (status === 202) return { say: word.kind === "new" ? designStartedSay : designChangingSay, note: `design ${word.kind === "new" ? "asked for" : "change asked for"}${fields.jarvis === false ? "; the hub hasn't seen my design watcher yet" : ""}` };
    if (status === 404 || (word.kind === "change" && status === 409 && error.includes("No design is open"))) return null;
    if (status === 423) return { say: designLockedSay };
    if (status === 409 && error.includes("guest mode")) return { say: designGuestSay };
    if (status === 409) return { say: designBusySay };
    if (status === 429) return { say: designDaySay };
    return { say: failed(designFailedSay, hubErrorWhy), note: `the hub said: ${errorOf(fields, status)}` };
  } catch (error) {
    return { say: failed(designFailedSay, hubSilentWhy), note: `couldn't reach the hub: ${reasonOf(error)}` };
  }
}

export function designDoes(word: DesignWord): string {
  return word.kind === "new" ? `ask Claude to design "${word.words}" as a model to print` : `ask Claude to change the open design: "${word.words}"`;
}
