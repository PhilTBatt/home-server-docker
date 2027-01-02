import { errorOf, hubAsk, lastSentenceOf, reasonOf, requestIn, type CodeWordReply } from "./code-words.js";
import { hubApiUrl } from "./hub-tools.js";
import type { KnownParts, PartWord } from "./known-parts.js";
import { failed, hubErrorWhy, hubSilentWhy } from "./manner.js";
import { designDesk } from "./model-design.js";

export type DesignWord = { kind: "new"; words: string; said: string } | { kind: "change"; words: string };
export type DesignAsks = { kind: "size" } | { kind: "claude"; words: string; change?: true };
export type DesignAnswer = { kind: "size"; words: string } | { kind: "claude"; words: string; change?: true } | { kind: "no" };
export type DesignReply = CodeWordReply & { asks?: DesignAsks };
export type UnknownParts = "ask" | "send" | "never";
export type DesignOptions = { url?: string; parts?: Pick<KnownParts, "fresh">; unknown?: UnknownParts; shut?: () => boolean };

export const unknownParts: UnknownParts = "ask";

export const designWordsMost = 400;
export const designSayMs = 90_000;
export const designAskMs = 2 * 60_000;
export const designSlowMs = 4_000;
export const designSaysMost = 600;
export const neverMindSize = "never mind";
export const guessSize = "just guess";
export const guessRestSize = "guess the rest";
export const roundSize = "it's round";
export const sizeAnswers = [guessSize, guessRestSize, neverMindSize] as const;
export const notASize: readonly string[] = [guessSize, guessRestSize, neverMindSize, roundSize];
export const claudeAnswers = ["yes", "no"] as const;
export const designUnknownSay = "I don't know that one by heart. Claude can design it, but that costs a little. Shall I?";
export const designChangeAskSay = "I can't work that change out myself. Claude can, but that costs a little. Shall I?";
export const designSlowSay = "One moment, I'm on it.";
export const designLeftSay = "Right, I'll leave it.";
export const designNotMadeSay = "I couldn't make that.";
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

const pointed = "qpointq";

export function sizedRequest(said: string): string {
  return requestIn(said.replace(/(\d)[.,](?=\d)/g, `$1${pointed}`).replace(/(\d) ?½/g, "$1 and a half").replace(/×/g, " x ")).replaceAll(pointed, ".").replace(/\s+/g, " ").trim();
}

function alone(said: string): DesignWord | null {
  const request = sizedRequest(said);
  const asked = starting.exec(request) ?? designing.exec(request);
  if (asked !== null) {
    const words = asked[1].trim();
    return words === "" || pronouns.test(words) || [...request].length > designWordsMost ? null : { kind: "new", words, said: request };
  }
  if (!changing.test(request) || aTime.test(request) || [...request].length > designWordsMost) return null;
  return /^\S+ it /.test(request) && !shaping.test(request.replace(/^\S+ it /, "")) ? null : { kind: "change", words: request };
}

export function designWordIn(said: string): DesignWord | null {
  const whole = alone(said);
  if (whole !== null) return whole;
  const last = lastSentenceOf(said);
  return last === null ? null : alone(last);
}

const small = "zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen";
const underHundred = `(?:(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[ -](?:${small}))?|${small})`;
export const amount = `(?:(?:\\d+(?:\\.\\d+)?|(?:(?:a|${underHundred}) hundred(?:(?: and)? ${underHundred})?|${underHundred})(?: point (?:${small})(?: (?:${small}))*)?)(?: and (?:a half|a quarter|three quarters))?|(?:a )?half(?: an?)?)`;
const unit = "(?:mms?|mils?|mill|millimet(?:re|er)s?|cms?|centimet(?:re|er)s?|met(?:re|er)s?|inch(?:es)?|degrees?)";
const sizeLead = /^(?:(?:um+|uh|erm?|oh|well|right|so|okay|ok|yes|yeah|please|just|about|around|roughly|approximately|nearly|maybe|probably|say|let's say|i'd say|i think|i reckon|i measured|it measures|make it|make that|call it|go for|go with|try|it's|its|it is|it'll be|that's|that is|they're|they are|mine's|mine is) )+/;
const sizeTail = /(?: (?:thick|wide|long|tall|high|deep|across|round|each|of them|or so|ish|exactly|roughly|ideally|please|thanks|sir|jarvis|i think|i reckon|i'd say|probably|maybe|in (?:its|the|my) case|with (?:its|the|my) case(?: on)?|with (?:it|the case) on))+$/;
const aSize = new RegExp(`^(?:${amount} ?${unit}?(?: (?:by|x) ${amount} ?${unit}?){0,2}|(?:an? )?m ?(?:\\d{1,2}(?:\\.\\d)?|${small}|two and a half|two point five)(?: (?:screw|bolt)s?)?|(?:\\d{1,2}|${small}) (?:cables|wires|slots)|(?:an? )?${amount} ?${unit} (?:screw|bolt)s?)$`);
const screwWords: Readonly<Record<string, string>> = { two: "2", "two and a half": "2.5", "2 and a half": "2.5", "two point five": "2.5", three: "3", four: "4", five: "5" };
const rounding = /^(?:(?:no|it's|just|fully|completely|all) )*round$|^(?:none|it doesn't have (?:one|a flat side)|it hasn't got (?:one|a flat side)|(?:there's )?no flat(?: side)?)$/;
const guessing = /^(?:just |you |just you |have a |take a )?guess(?: it| then| for me)?$|^(?:you|you can) (?:pick|choose|decide)$|^(?:i )?(?:don't know|do not know|dunno|haven't a clue|have no idea)$|^(?:i'm )?not sure$|^no (?:idea|clue)$|^(?:whatever|whatever you think|whatever's normal|the usual|usual|the normal size|the usual size|normal|standard|the default|default)$/;
const guessingRest = /^(?:just |you |please )*(?:guess|choose|pick|decide|skip)(?: on)? (?:(?:all )?the rest|them all|all of them|the others|the other ones|everything|everything else)(?: (?:of them|please|for me|then))*$/;
const dropping = /^(?:never mind|nevermind|forget it|forget that|forget about it|cancel|cancel it|cancel that|leave it|drop it|don't bother|no|nope|nah|no thanks|no thank you|not now)$/;
const byThing = /^(?:(?:um+|erm?|oh|yes|yeah|just) )*(?:(?:use|it's for|for|same as|the same as) (?:my|the) (?:[a-z0-9]+ ?){1,5}|(?:my|the) (?!(?:next|last|previous|other|first|second|third|one) )(?:[a-z0-9]+ ){1,4}one|my (?!.*\b(?:is|are|was|has|had|rang|said|says|went|came|got|wants|needs|[a-z]+ed)\b)(?:[a-z0-9]+ ?){1,4})$/;
const agreed = /^(?:yes|yeah|yep|yup)(?: (?:please|do|do it|go on|go ahead|go for it|go on then|that's fine|ask claude|ask him|jarvis|sir))*$|^(?:go on|go on then|go ahead|go for it|do it|please do|ask claude)$/;
const bareAnswer = (said: string): string => said.toLowerCase().replace(/[‘’]/g, "'").replace(/(\d)[.,](?=\d)/g, `$1${pointed}`).replace(/(\d) ?½/g, "$1 and a half").replace(/(\d ?(?:mm|cm)?) ?[x×] ?(?=\d)/g, "$1 x ").replace(/[^a-z0-9' ]+/g, " ").replaceAll(pointed, ".").replace(/\s+/g, " ").trim().replace(/^(?:hey |hi )?jarvis /, "").replace(/ (?:jarvis|sir)$/, "");

export function sizeAnswerIn(said: string): string | null {
  const words = bareAnswer(said);
  if (dropping.test(words)) return neverMindSize;
  const core = words.replace(sizeLead, "").replace(sizeTail, "");
  if (guessingRest.test(words)) return guessRestSize;
  if (guessing.test(words) || guessing.test(core)) return guessSize;
  if (rounding.test(words) || rounding.test(core)) return roundSize;
  if (byThing.test(words)) return words;
  if (!aSize.test(core) || words === "one of them") return null;
  const plain = screwWords[core] ?? core;
  return plain.length < 3 || plain !== core ? `it's ${plain}` : plain;
}

export function designAnswerIn(said: string, asks: DesignAsks): DesignAnswer | null {
  if (asks.kind === "size") {
    const words = sizeAnswerIn(said);
    return words === null ? null : { kind: "size", words };
  }
  const words = bareAnswer(said);
  return agreed.test(words) ? { ...asks } : dropping.test(words) ? { kind: "no" } : null;
}

type Asked = Exclude<DesignWord | DesignAnswer | PartWord, { kind: "no" }>;

async function askClaude(token: string, word: { kind: "new" | "change"; words: string }, signal: AbortSignal, url: string): Promise<DesignReply | null> {
  const { status, fields } = await hubAsk(word.kind === "new" ? "/design/ask" : "/design/change", asJson(token, word.words), signal, url);
  const error = typeof fields.error === "string" ? fields.error : "";
  if (status === 202) return { say: word.kind === "new" ? designStartedSay : designChangingSay, note: `design ${word.kind === "new" ? "asked for" : "change asked for"}${fields.jarvis === false ? "; the hub hasn't seen my design watcher yet" : ""}` };
  if (status === 404 || (word.kind === "change" && status === 409 && error.includes("No design is open"))) return null;
  return refusedSay(status, fields);
}

function asJson(token: string, request: string): RequestInit {
  return { method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ request }) };
}

function refusedSay(status: number, fields: Record<string, unknown>): DesignReply {
  if (status === 423) return { say: designLockedSay };
  if (status === 409 && typeof fields.error === "string" && fields.error.includes("guest mode")) return { say: designGuestSay };
  if (status === 409) return { say: designBusySay };
  if (status === 429) return { say: designDaySay };
  return { say: failed(designFailedSay, hubErrorWhy), note: `the hub said: ${errorOf(fields, status)}` };
}

function saysOf(fields: Record<string, unknown>): string {
  const says = typeof fields.says === "string" ? fields.says.replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ").trim().slice(0, designSaysMost) : "";
  return says === "" ? designNotMadeSay : says;
}

export async function onDesignWord(token: string | null, word: Asked, signal: AbortSignal, options: DesignOptions = {}): Promise<DesignReply | null> {
  if (token === null) return null;
  const url = options.url ?? hubApiUrl;
  const unknown = options.unknown ?? unknownParts;
  const maybe = word.kind === "part";
  try {
    if (word.kind === "claude") return await askClaude(token, { kind: word.change === true ? "change" : "new", words: word.words }, signal, url);
    if (maybe && (await options.parts?.fresh(signal)) === false) return null;
    const { status, fields } = await hubAsk("/design/say", asJson(token, word.kind === "new" ? word.said : word.words), signal, url, designSayMs);
    if (status === 404 || (maybe && status !== 200)) return null;
    if (status !== 200) return refusedSay(status, fields);
    if (fields.did === "unknown") {
      if (word.kind === "size") return word.words === neverMindSize ? { say: designLeftSay } : null;
      if (maybe || fields.claude !== true || unknown === "never") return null;
      if (word.kind === "change" && fields.open !== true) return null;
      if (unknown === "send") return await askClaude(token, word, signal, url);
      return word.kind === "change" ? { say: designChangeAskSay, asks: { kind: "claude", words: word.words, change: true } } : { say: designUnknownSay, asks: { kind: "claude", words: word.words } };
    }
    if (fields.did === "asks" || (word.kind === "size" && fields.did === "failed")) return { say: saysOf(fields), asks: { kind: "size" } };
    const opens = (fields.did === "made" || fields.did === "changed") && typeof fields.shown === "string" && options.shut?.() !== true;
    const opened = opens ? await designDesk(token, url).show(signal).catch(() => 0) : null;
    return { say: saysOf(fields), ...(opened === null ? {} : { note: opened === 200 ? "it's on the wall" : "the wall didn't open it" }) };
  } catch (error) {
    return maybe ? null : { say: failed(designFailedSay, hubSilentWhy), note: `couldn't reach the hub: ${reasonOf(error)}` };
  }
}

export function designDoes(word: Asked | { kind: "no" }): string {
  if (word.kind === "new" || word.kind === "part") return `make "${word.words}" as a model to print`;
  if (word.kind === "claude") return word.change === true ? `ask Claude to change the open design: "${word.words}"` : `ask Claude to design "${word.words}" as a model to print`;
  if (word.kind === "no") return "leave that design";
  return word.kind === "change" ? `change the open design: "${word.words}"` : word.words === neverMindSize ? "leave that model" : `make that model: "${word.words}"`;
}
