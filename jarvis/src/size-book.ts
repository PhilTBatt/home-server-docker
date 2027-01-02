import { errorOf, hubAsk, lastSentenceOf, reasonOf, type CodeWordReply } from "./code-words.js";
import { amount, sizedRequest } from "./design-words.js";
import { hubApiUrl } from "./hub-tools.js";
import { failed, hubErrorWhy, hubOddWhy, hubSilentWhy } from "./manner.js";

export type ThingSizeWord = { kind: "save"; words: string; sure?: true } | { kind: "ask"; words: string };

export const thingWordsMost = 200;
export const thingSizeFailedSay = "I couldn't get to your saved sizes.";

const unit = "(?:mms?|mils?|mill|millimet(?:re|er)s?|cms?|centimet(?:re|er)s?|met(?:re|er)s?|inch(?:es)?)";
const side = "(?:long|tall|high|wide|broad|across|thick|deep|round|in (?:length|height|width|depth|thickness|diameter))";
const near = "(?:about |around |roughly |exactly |just )?";
const one = `${near}${amount} ?${unit}?(?: ${side})?`;
const run = `${one}(?:(?: by| x| and)? ${one}){0,3}`;
const named = "((?:[a-z0-9'-]+ ){0,6}?[a-z0-9'-]+?)";
const noting = "(?:remember|save|store|note down|note|make a note|write down)(?: that| down| of)*";
const isIt = "(?: is| are| measures| measure|'s|,)?";
const noted = new RegExp(`^${noting} (?:(?:the )?(?:size|measurements|dimensions) (?:of|for) )?(?:my |our |the )?${named}${isIt} (${run})$`);
const mine = new RegExp(`^(?:the (?:size|measurements|dimensions) (?:of|for) )?(?:my|our) ${named}(?: is| are| measures| measure|'s) (${run})$`);
const bare = new RegExp(`^the (?:(?:size|measurements|dimensions) (?:of|for) (?:my |our |the )?)?${named}(?: is| are| measures| measure|'s) (${run})$`);
const wanting = "(?:do you (?:know|remember) |tell me )?";
const sizing = "(?:size|measurements|dimensions)";
const asked = new RegExp(`^(?:${wanting}(?:what's |what is |what are |what )?(?:the )?${sizing} (?:(?:of|for|is|are) )?|${wanting}how (?:big|wide|thick|tall|deep) (?:is |are )?)(?:my|our) ${named}(?: is| are)?(?: again)?$`);
const askedOf = new RegExp(`^${wanting}(?:what's |what are )(?:my|our) ${named}'s? ${sizing}(?: again)?$`);
const pronoun = /^(?:it|that|this|them|these|those|one|thing|size|other one)$/;
const united = new RegExp(`(?:\\d|\\b)${unit}\\b`);
const numbers = new RegExp(`\\b${amount}(?= ?${unit}?\\b)`, "g");
const joined = / (?:by|x) /;
const notSized = /\b(?:train|bus|tram|flight|meeting|shift|run|walk|commute|journey|score|rent|wage|weight|age|birthday|appointment|height|throw|jump|best|record|room|bedroom|kitchen|garden|house|flat|street|road|pool|mum|dad|mother|father|brother|sister|son|daughter|wife|husband|partner|girlfriend|boyfriend|friend|mate|boss|waist|chest|foot|feet|hair)\b/;

const countOf = (size: string): number => [...size.matchAll(numbers)].length;

function cased(request: string, said: string): string {
  const capitals = new Map([...said.matchAll(/(?<=\S\s+)[\p{L}\d'-]*\p{Lu}[\p{L}\d'-]*/gu)].map((word) => [word[0].toLowerCase(), word[0]]));
  return request.split(" ").map((word) => capitals.get(word) ?? word).join(" ");
}

function alone(said: string): ThingSizeWord | null {
  const request = sizedRequest(said.replace(/(\d),(?=\d{3}\b)/g, "$1")).replace(/\b(?:um+|uh|erm?) /g, "").replace(/^(?:right|so|now|well) /, "").replace(/(\d ?(?:mm|cm)?)x(?= ?\d)/g, "$1 x ").replace(/\s+/g, " ");
  if (request.length > thingWordsMost) return null;
  const question = asked.exec(request) ?? askedOf.exec(request);
  if (question !== null) return pronoun.test(question[1]) ? null : { kind: "ask", words: cased(request, said) };
  if (said.trim().endsWith("?") && !/\b(?:can|could|will|would) you\b/i.test(said)) return null;
  const note = noted.exec(request);
  const found = note ?? mine.exec(request) ?? bare.exec(request);
  if (found === null || pronoun.test(found[1]) || notSized.test(found[1])) return null;
  const size = found[2];
  const sure = united.test(size) || joined.test(size);
  const enough = note !== null || request.startsWith("the size ") || !request.startsWith("the ") ? sure : sure && countOf(size) > (united.test(size) ? 1 : 2);
  return enough ? { kind: "save", words: cased(request, said), ...(note !== null || countOf(size) > 2 ? { sure: true as const } : {}) } : null;
}

export function thingSizeWordIn(said: string): ThingSizeWord | null {
  const whole = alone(said);
  if (whole !== null) return whole;
  const last = lastSentenceOf(said);
  return last === null ? null : alone(last);
}

export async function onThingSize(token: string | null, word: ThingSizeWord, signal: AbortSignal, url = hubApiUrl): Promise<CodeWordReply | null> {
  if (token === null) return null;
  try {
    const { status, fields } = await hubAsk("/parts/sizes/say", { method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ request: word.words }) }, signal, url);
    if (status === 404 || (status === 200 && fields.did === "unknown")) return null;
    if (status === 200 && fields.did === "unsure" && word.kind === "save" && word.sure !== true) return null;
    if (status !== 200) return { say: failed(thingSizeFailedSay, hubErrorWhy), note: `the hub said: ${errorOf(fields, status)}` };
    const says = typeof fields.says === "string" ? fields.says.replace(/[\p{Cc}\p{Cf}]+/gu, " ").trim().slice(0, 300) : "";
    return says === "" ? { say: failed(thingSizeFailedSay, hubOddWhy), note: "the hub's reply had nothing to say" } : { say: says, ...(fields.did === "saved" ? { note: "a size saved" } : {}) };
  } catch (error) {
    return word.kind === "ask" ? null : { say: failed(thingSizeFailedSay, hubSilentWhy), note: `couldn't reach the hub: ${reasonOf(error)}` };
  }
}

export function thingSizeDoes(word: ThingSizeWord): string {
  return word.kind === "save" ? `save a size: "${word.words}"` : "tell you a size you've saved";
}
