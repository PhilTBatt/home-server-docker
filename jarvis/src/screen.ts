import { requestIn } from "./code-words.js";
import { fromLondon, londonClock, nextAt } from "./modes.js";
import { untilIn, type ClockTime } from "./time-words.js";
import { spanIn, wholeNumbersIn } from "./voice-more.js";

export type ScreenWord = { kind: "see"; seconds: number | null; at: ClockTime | null } | { kind: "not" };

export const screenClearsAt = "04:00";
export const canSeeWords = ["i can see the screen", "i can see the wall", "i can see the projector", "i can see the tv", "i'm looking at the screen", "i'm looking at the wall", "i'm watching the screen", "i'm in front of the screen", "short answers", "shorter answers", "keep your answers short", "keep the answers short", "give me short answers", "go back to short answers", "keep it short"];
export const cantSeeWords = ["i can't see the screen", "i can't see the wall", "i can't see the projector", "i can't see the tv", "i'm not looking at the screen", "i'm not looking at the wall", "i'm not in front of the screen", "i'm away from the screen", "full answers", "long answers", "longer answers", "give me full answers", "give me the full answers", "go back to full answers", "back to full answers", "stop keeping it short", "stop the short answers", "say everything out loud from now on"];

const spoken: Readonly<Record<string, string>> = { "i am": "i'm", im: "i'm", cannot: "can't", "can not": "can't", "can no longer": "can't", cant: "can't" };
const spokenPattern = new RegExp(`\\b(?:${Object.keys(spoken).join("|")})\\b`, "g");
const places = /\b(?:the|your|my|that) (screen|wall|projector|tv|telly|television|display|monitor)\b/;
const placeNames: Readonly<Record<string, string>> = { telly: "tv", television: "tv", display: "screen", monitor: "screen" };
const soShort = /,? (?:so|and) (?:you can |just |please )*(?:keep|give|make|use|go|be)\b.*\b(?:short|shorter|brief|briefer)$/;
const restOfDay = / (?:for the rest of the (?:day|evening|night|afternoon)|for the (?:day|evening|night|afternoon)|all (?:day|evening|night|afternoon)|today|tonight|this (?:evening|afternoon|morning)|until i (?:say|tell you)(?: otherwise| so| to stop)?|from here|from now on|any more|anymore|again)$/;
const leadTime = /^((?:for|until|till|til) .+?) (i can see .+|keep .+|short(?:er)? answers)$/;

function plain(said: string): string {
  const request = requestIn(wholeNumbersIn(said)).replace(soShort, "").replace(spokenPattern, (word) => spoken[word] ?? word).replace(/^(?:right|alright|all right|so|and|well|yeah|yes) /, "").replace(/^we (can|can't) /, "i $1 ").replace(/^i can now see\b/, "i can see");
  const lead = leadTime.exec(request);
  return lead === null ? request : `${lead[2]} ${lead[1]}`;
}

function placed(words: string): string {
  return words.replace(places, (_whole, place: string) => `the ${placeNames[place] ?? place}`).replace(/ now$/, "");
}

export function screenWordIn(said: string): ScreenWord | null {
  if (/\?\s*$/.test(said)) return null;
  const request = plain(said);
  const words = placed(request.replace(restOfDay, ""));
  if (cantSeeWords.includes(words) || cantSeeWords.includes(request)) return { kind: "not" };
  if (canSeeWords.includes(words)) return { kind: "see", seconds: null, at: null };
  const span = spanIn(request);
  if (span !== null) return canSeeWords.includes(placed(span.rest)) ? { kind: "see", seconds: span.seconds, at: null } : null;
  const until = untilIn(request);
  return until !== null && canSeeWords.includes(placed(until.rest)) ? { kind: "see", seconds: null, at: until.at } : null;
}

export function clearsAt(now: Date): Date {
  for (const ahead of [0, 1, 2]) {
    const at = fromLondon(londonClock(new Date(now.getTime() + ahead * 86_400_000)).day, screenClearsAt);
    if (at !== null && at.getTime() > now.getTime()) return at;
  }
  return new Date(now.getTime() + 86_400_000);
}

export function seesUntil(word: Extract<ScreenWord, { kind: "see" }>, now: Date): Date {
  const last = clearsAt(now).getTime();
  const asked = word.at !== null ? nextAt(word.at, now).getTime() : word.seconds === null ? last : now.getTime() + word.seconds * 1000;
  return new Date(Math.min(last, asked));
}

export function seeSay(word: Extract<ScreenWord, { kind: "see" }>, until: Date): string {
  return word.at === null && word.seconds === null ? "I'll keep it short and put the rest on the screen until you say otherwise." : `I'll keep it short and put the rest on the screen until ${londonClock(until).time}.`;
}

export const cantSeeSay = "I'll say the whole thing out loud again.";
export const alreadyFullSay = "I'm already saying the whole thing out loud.";

export function screenDoes(word: ScreenWord): string {
  return word.kind === "see" ? "keep my spoken answers short, with the rest on the screen" : "say my whole answers out loud again";
}
