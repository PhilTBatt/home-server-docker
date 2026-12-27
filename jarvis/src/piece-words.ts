import { errorOf, hubAsk, lastSentenceOf, reasonOf, requestIn } from "./code-words.js";
import { hubApiUrl } from "./hub-tools.js";
import { failed, hubErrorWhy, hubSilentWhy } from "./manner.js";
import { keyOf, walkTogetherWords, type WalkReply } from "./build-walk.js";
import { atHome } from "./stays-home.js";

export type PieceWord = { kind: "this" } | { kind: "named"; words: string };
export const pieceThisWords = ["help me put it together", "let's put it together", "how does it go together", "how does this go together", "how do i put it together", "how do i put this together", "help me put this together", "help me put this model together", "take me through putting it together", "walk me through putting it together"];
export const pieceNamedWords = ["help me put the phone stand together", "let's put the hinge box together", "how does the phone stand go together", "how do i put the lamp together"];
export const pieceFailedSay = "I couldn't get the steps for that.";
export const pieceGuestSay = "The hub's in guest mode, so your models stay hidden.";
export const pieceLockedSay = "The house is locked down, so there's no building just now.";
export const pieceNameMost = 80;

const asking = [
  /^(?:help me |let's |lets |let us )?put (?:the |my |a |this )?(.+?) together$/,
  /^(?:help me |let's |lets |let us )?put together (?:the |my |a |this )?(.+)$/,
  /^how (?:does|do) (?:the |my |a |this )?(.+?) go together$/,
  /^how do i put (?:the |my |a |this )?(.+?) together$/,
  /^(?:walk|take|talk) me through putting (?:the |my |a |this )?(.+?) together$/,
];
const notModels = /^(?:it|that|this|one|these|those|them|things|something|anything|everything)$|\b(?:list|playlist|plan|plans|report|email|message|meal|recipe|team|team's|words|sentence|budget|itinerary|route|circuit|page|summary|quiz|presentation|outfit|menu|pc|computer)\b/;

function alone(said: string): PieceWord | null {
  const request = requestIn(said);
  if (walkTogetherWords.includes(request)) return null;
  if (pieceThisWords.includes(request)) return { kind: "this" };
  for (const one of asking) {
    const words = one.exec(request)?.[1]?.replace(/ (?:please|for me)$/, "").trim() ?? "";
    if (words !== "" && [...words].length <= pieceNameMost && words.split(" ").length <= 6 && !notModels.test(words)) return { kind: "named", words };
  }
  return null;
}

export function pieceWordIn(said: string): PieceWord | null {
  const whole = alone(said);
  if (whole !== null) return whole;
  const last = lastSentenceOf(said);
  return last === null ? null : alone(last);
}

export async function onPieceWord(token: string | null, word: PieceWord, signal: AbortSignal, url = hubApiUrl): Promise<WalkReply | null> {
  if (token === null) return null;
  const headers = { Authorization: `Bearer ${token}`, "content-type": "application/json" };
  try {
    const { status, fields } = await hubAsk("/pieces/start", { method: "POST", headers, body: JSON.stringify({ said: word.kind === "this" ? null : word.words }) }, signal, url);
    const say = typeof fields.say === "string" && fields.say.length > 0 && fields.say.length <= 600 ? fields.say.replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ") : null;
    if (status === 404 || (word.kind === "named" && status !== 201 && (status !== 409 || say === null))) return null;
    if (status === 423) return { say: pieceLockedSay };
    if (status === 409 && say === null) return { say: pieceGuestSay };
    if (status === 409 && say !== null) return { say, note: "model steps: not started" };
    if (status !== 201 || say === null) return { say: failed(pieceFailedSay, hubErrorWhy), note: `the hub said: ${errorOf(fields, status)}` };
    const opened = await hubAsk("/wall/page", { method: "POST", headers, body: JSON.stringify({ page: "bench", by: "words" }) }, signal, url).then((reply) => reply.status, () => 0);
    return { ...atHome({ say }), ...keyOf(fields.open), note: `model steps started${opened === 200 ? ", on the wall" : ""}` };
  } catch (error) {
    return word.kind === "named" ? null : { say: failed(pieceFailedSay, hubSilentWhy), note: `couldn't reach the hub: ${reasonOf(error)}` };
  }
}

export function pieceDoes(word: PieceWord): string {
  return word.kind === "this" ? "take you through putting the model on the wall together" : `take you through putting "${word.words}" together`;
}
