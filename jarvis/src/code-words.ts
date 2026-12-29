import { pageUndoMs, type Did, type HubUndo } from "./undo.js";
import { hubApiUrl } from "./hub-tools.js";
import { dogWordFor, type DogThing } from "./dog-words.js";
import { showControlIn, slideshowIn, type ShowWord } from "./show-words.js";
import { failed, hubErrorWhy, hubOddWhy, hubSilentWhy, hubToolsOffWhy, offInHubWhy } from "./manner.js";

export type CodeWord = { kind: "note"; text: string } | { kind: "phone" } | { kind: "projector"; on: boolean } | { kind: "page"; id: string } | { kind: "keep page" } | { kind: "forget page"; id: string } | { kind: "back" } | { kind: "page move"; move: "up" | TabMove } | { kind: "pointed" } | { kind: "never mind" } | { kind: "trains" } | { kind: "server" } | { kind: "explain" } | { kind: "stop listening" } | { kind: "questions" } | { kind: "time" } | { kind: "date" } | { kind: "look up"; text: string } | { kind: "dogs"; what: DogThing; asked: boolean } | ShowWord;

const address = /^\s*(?:(?:hey|hi|ok|okay)\b[\s,.!?]*)?(?:\S*vis\b[\s,.!?]*)?/i;
const askingWords = "can you|could you|would you|will you|can u|please|just|jarvis";
const noteStart = new RegExp(`^(?:(?:${askingWords})[\\s,]+)*(?:note this(?: down)?|(?:make|take) a note(?: of this| of that| of it)?)(?: for me)?(?=[\\s,.:;!?\\u2013\\u2014\\u2026]|$)[\\s,.:;!?\\u2013\\u2014\\u2026-]*`, "i");
const lookUpStart = new RegExp(`^(?:(?:${askingWords})[\\s,]+)*(?:look up|search (?:the web|the internet|online) for|google)(?=[\\s,.:;!?\\u2013\\u2014\\u2026]|$)[\\s,.:;!?\\u2013\\u2014\\u2026-]*`, "i");
const ownThings = /^(?:(?:in|from|through|on) (?:the|my|your) (?:brain|notes?|memory|files?|server|hub)|my)\b/i;

function plainWords(text: string): string {
  return text.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[^a-z0-9' ]+/g, " ").replace(/ {2,}/g, " ").trim();
}

export const fillersBefore = "please|oh|no|actually|thanks|thank you|okay|ok|jarvis";
export const fillersAfter = "please|now|jarvis|thanks|thank you|cheers|then|ok|okay|for now|for a bit|for a while";

const trimBefore = new RegExp(`^(?:(?:${fillersBefore}) )+`);
const trimAfter = new RegExp(`(?: (?:${fillersAfter}))+$`);
const askBefore = new RegExp(`^(?:(?:${askingWords}) )+`);

export const noneOf = /^[\s"']*(?:(?:oh|actually|please|okay|ok|and|but)[\s,]+)*no\s+(?:more\s+|need for\s+)?(?:guest|quiet|gaming|game|coding|bedtime|bed|drive|driving|away|normal|conversation|page|film|movie|slideshow|lockdown|lock ?down|routine|tidy)\b/i;

function trimmed(text: string): string {
  if (noneOf.test(text)) return plainWords(text).replace(trimAfter, "");
  return plainWords(text).replace(trimBefore, "").replace(trimAfter, "");
}

function asked(words: string): string {
  return words.replace(askBefore, "").replace(/ for me$/, "");
}

export function onlyAddressed(text: string): boolean {
  return /\S/.test(text) && address.test(text) && text.replace(address, "").replace(/[\s,.!?]+/g, "") === "" && /\b(?:hey|hi)\b|vis\b/i.test(text);
}

export function unaddressed(text: string): string {
  return text.replace(/[\u2018\u2019]/g, "'").replace(address, "");
}

const requests = new Map<string, string>();
export const requestsKept = 64;

export function requestIn(text: string): string {
  const before = requests.get(text);
  if (before !== undefined) return before;
  const request = asked(trimmed(unaddressed(text)));
  if (requests.size >= requestsKept) requests.clear();
  requests.set(text, request);
  return request;
}

const trainAsking = /^(?:(?:tell me|give me|check|get|show me) (?:the |my )?|(?:what are|what're|what's|what is) (?:the|my) |(?:the|my) )/;

export const neverMindWords = ["never mind", "nevermind", "that's all", "that is all"];
export const signOffWords = ["that's all", "that is all", "that'll do", "that will do"];
const pleasant = "(?:that's |that is |it's |all |very |i'm )?(?:great|perfect|lovely|brilliant|excellent|fine|good|cool|nice|nice one|sorted|done)";
const onlyPleasantries = new RegExp(`^(?:(?:${fillersBefore}|hey|hi|\\S*vis|cheers|ta|yes|yeah|yep|nope|right|alright|all right|never mind|nevermind|nothing|nothing else|i see|i know|(?:i |i've |i have )?got it|i get it|very much|so much|a lot|for that|${pleasant})(?: |$))+$`);
export const phoneWords = ["find my phone", "help me find my phone", "where's my phone", "where is my phone", "ring my phone", "ping my phone"];
export const foundWords = ["found it", "i found it", "i've found it", "i have found it", "found my phone", "i found my phone", "i've found my phone", "i have found my phone", "found the phone", "i've found the phone", "got my phone", "i've got my phone", "stop ringing", "stop ringing my phone", "you can stop ringing", "you can stop ringing my phone", "stop finding my phone", "stop the ringing", "stop the phone", "stop the phone ringing", "stop my phone ringing", "stop it ringing", "make it stop ringing", "turn off the ringing"];
export const projectorOnWords = ["projector on", "turn the projector on", "turn on the projector", "switch the projector on", "switch on the projector", "put the projector on", "wake the projector", "wake up the projector"];
export const projectorOffWords = ["projector off", "turn the projector off", "turn off the projector", "switch the projector off", "switch off the projector", "put the projector to sleep", "projector to sleep"];
export const pointedWords = ["open that", "open this", "open that one", "open this one", "open that page", "open this page"];
export const nextTabWords = ["next tab", "the next tab", "go to the next tab", "show me the next tab"];
export const previousTabWords = ["previous tab", "the previous tab", "the tab before", "go to the previous tab", "go to the tab before", "show me the previous tab", "show me the tab before", "go back a tab"];
export type TabMove = "nexttab" | "previoustab";
export const upLevelWords = ["up a level", "go up a level", "up one level", "go up one level", "back to the folder"];
export const backWords = ["back", "go back", "back to the main page", "go back to the main page", "close the page", "close that page", "stop the tour", "end the tour"];
export type WallTabWords = { id: string; title: string; say: string[]; private: boolean; of?: string; bare?: string[] };
export type WallPageWords = { id: string; title: string; say: string[]; private: boolean; listed?: false; tabs?: WallTabWords[] };

function withFirstTab(page: WallPageWords): WallTabWords {
  const own = page.tabs?.find((tab) => tab.id === page.id);
  return own === undefined || own.say.length === 0 ? page : { ...page, say: [...page.say, ...own.say] };
}

export function wallNames(pages: readonly WallPageWords[]): WallTabWords[] {
  return pages.flatMap((page) => [withFirstTab(page), ...(page.tabs ?? []).filter((tab) => tab.id !== page.id)]);
}

export function wallNamed(pages: readonly WallPageWords[] | null | undefined, id: string): WallTabWords | undefined {
  return pages === null || pages === undefined ? undefined : wallNames(pages).find((one) => one.id === id);
}

export function plainTitle(title: string): string {
  return plainWords(title).replace(/^(?:the|your|my) /, "");
}

export const tabTitlesTaken = ["now", "do it"];

const tabTitles = new WeakMap<WallTabWords, string>();

function tabTitle(tab: WallTabWords): string {
  const title = tabTitles.get(tab) ?? plainTitle(requestIn(tab.title));
  tabTitles.set(tab, title);
  return title;
}

function bareTabs(page: WallPageWords, request: string): WallTabWords[] {
  if (page.tabs === undefined || tabTitlesTaken.includes(request)) return [];
  const title = plainTitle(request);
  return page.tabs.filter((tab) => tab.bare?.includes(request) === true || tabTitle(tab) === title);
}

export function bareTabIn(said: string, pages: readonly WallPageWords[] | null, open: string | null = null): string | null {
  if (pages === null || /\?\s*$/.test(said)) return null;
  const request = requestIn(said);
  const found = pages.filter((page) => open === null || page.id === open).flatMap((page) => bareTabs(page, request))[0];
  return found === undefined ? null : found.id;
}


export const keepWords = ["keep this page", "keep that page", "keep the page", "keep this one", "save this page", "save that page"];
export const keptPagePattern = /^kept[a-l]$/;
export function builtListed(pages: readonly WallPageWords[] | null | undefined): boolean {
  return pages?.some((page) => page.id === "built") === true;
}
export type WallPageList = WallPageWords[] & { claudePages?: true };
export function claudePagesListed(pages: readonly WallPageWords[] | null | undefined): boolean {
  return (pages as WallPageList | null | undefined)?.claudePages === true;
}
export const serverWords = ["server check", "check the server", "how's the server", "how is the server", "how's the server doing", "how is the server doing", "is the server ok", "is the server okay"];
export const explainWords = ["what's wrong with the server", "what is wrong with the server", "what's up with the server", "what is up with the server", "what's the matter with the server", "what is the matter with the server", "explain the server's problem", "explain the server problem", "explain the problem with the server", "explain the server"];
const serverAfter = new RegExp(`(?: (?:${fillersAfter.split("|").filter((word) => word !== "ok" && word !== "okay").join("|")}))+$`);
export const questionWords = ["brain questions", "any brain questions", "ask me some brain questions", "ask me your brain questions", "any questions for me", "have you got any questions for me", "do you have any questions for me", "got any questions for me"];
export const trainWords = ["train times", "train time", "trains", "next train", "next trains", "when's my train", "when is my train", "when's the next train", "when is the next train", "what time's my train", "what time is my train", "what time's the next train", "what time is the next train", "is my train on time", "are my trains on time", "are the trains on time", "how are the trains", "how are the trains looking"];

export const timeWords = ["what time is it", "what time's it", "what's the time", "what is the time", "tell me the time", "tell me what time it is", "do you know the time", "do you know what time it is"];
export const dateWords = ["what's the date", "what is the date", "what's the date today", "what is the date today", "what's today's date", "what is today's date", "tell me the date", "tell me today's date", "what day is it", "what day is it today", "what day's it", "tell me what day it is", "do you know what day it is"];

function codeWordAlone(said: string, clock: boolean, web: boolean, projector: boolean, pages: readonly WallPageWords[] | null, dogs = false, sets = false, moves = false): CodeWord | null {
  const text = said.replace(/[\u2018\u2019]/g, "'").replace(address, "");
  const note = noteStart.exec(text);
  if (note !== null) return { kind: "note", text: text.slice(note[0].length).trim() };
  const lookUp = web ? lookUpStart.exec(text) : null;
  if (lookUp !== null) {
    const asked = text.slice(lookUp[0].length).trim();
    if (!ownThings.test(asked)) return { kind: "look up", text: asked };
  }
  const words = trimmed(text);
  const request = asked(words);
  if (phoneWords.includes(request)) return { kind: "phone" };
  const dog = dogs ? dogWordFor(request, /\?\s*$/.test(text)) : null;
  if (dog !== null) return { kind: "dogs", ...dog };
  const bareQuestion = /\?\s*$/.test(text) && (request === "projector on" || request === "projector off");
  if (projector && !bareQuestion && projectorOnWords.includes(request)) return { kind: "projector", on: true };
  if (projector && !bareQuestion && projectorOffWords.includes(request)) return { kind: "projector", on: false };
  if (pages !== null) {
    const shown = wallNames(pages).find((page) => page.say.includes(request) || page.say.includes(request.replace(/ on the wall$/, "")));
    if (shown !== undefined) return { kind: "page", id: shown.id };
    const tabMove = /\?\s*$/.test(text) ? null : nextTabWords.includes(request) ? "nexttab" : previousTabWords.includes(request) ? "previoustab" : null;
    if (tabMove !== null) return { kind: "page move", move: tabMove };
    const show = sets ? (slideshowIn(request) ?? showControlIn(request, /\?\s*$/.test(text))) : null;
    if (show !== null) return moves && show.kind === "show control" && /\bpage\b/.test(request) ? { ...show, page: true } : show;
    if (moves && upLevelWords.includes(request) && !/\?\s*$/.test(text)) return { kind: "page move", move: "up" };
    if (backWords.includes(request) && !/\?\s*$/.test(text)) return { kind: "back" };
    const built = builtListed(pages);
    if ((built || claudePagesListed(pages)) && keepWords.includes(request) && !/\?\s*$/.test(text)) return { kind: "keep page" };
    const forget = built && !/\?\s*$/.test(text) ? /^forget (?:the )?(.+?) page$/.exec(request) : null;
    const forgotten = forget === null ? undefined : pages.find((page) => keptPagePattern.test(page.id) && page.say.includes(`show me the ${forget[1].replace(/^the /, "")} page`));
    if (forgotten !== undefined) return { kind: "forget page", id: forgotten.id };
    if (pointedWords.includes(request.replace(/ on the wall$/, "")) && !/\?\s*$/.test(text)) return { kind: "pointed" };
  }
  if (neverMindWords.includes(words) && !/\?\s*$/.test(text)) return { kind: "never mind" };
  if (trainWords.includes(request) || trainWords.includes(request.replace(trainAsking, ""))) return { kind: "trains" };
  const server = asked(plainWords(text).replace(trimBefore, "").replace(serverAfter, ""));
  if (explainWords.includes(server)) return { kind: "explain" };
  if (serverWords.includes(server) || /^(?:do a|run a|give me a) server check$/.test(server)) return { kind: "server" };
  if (clock && timeWords.includes(request)) return { kind: "time" };
  if (clock && dateWords.includes(request)) return { kind: "date" };
  if (questionWords.includes(words.replace(askBefore, ""))) return { kind: "questions" };
  if (/^(?:(?:you can|can you|could you|would you|will you|just|please|now) )*stop listening(?: |$)/.test(words)) return { kind: "stop listening" };
  return null;
}

const ringStopVerbs = "stop|cancel|end|turn off|switch off|shut up|silence|mute|kill";
const ringSounds = "ringing|pinging|beeping|buzzing";
const ringPhone = "(?:my|the|that) phone";
const ringNeverMind = /^(?:never mind|nevermind) (?=\S)/;
const ringLeadIn = new RegExp(`^(?:(?:never mind|nevermind) )?(?:(?:i've |i have |i )?(?:found|got) (?:it|${ringPhone}) (?:so |and )?)?(?:you can |you could |you may )?`);
const ringTail = new RegExp(`(?<=\\S) (?:(?:i've|i have|i) )?(?:found|got) (?:it|${ringPhone})$`);
const ringStopPatterns = [
  new RegExp(`^(?:${ringStopVerbs}) (?:${ringSounds}|finding)(?: ${ringPhone}| it| me)?$`),
  new RegExp(`^(?:${ringStopVerbs}) (?:ping|${ringSounds}) (?:in|on) ${ringPhone}$`),
  new RegExp(`^stop ${ringPhone}$`),
  new RegExp(`^(?:${ringStopVerbs}) (?:${ringPhone} (?:${ringSounds})|(?:the|that) (?:ring|ringer|ping|${ringSounds})(?: (?:${ringSounds}))?)$`),
  new RegExp(`^(?:stop|make) (?:it|${ringPhone}) (?:stop )?(?:${ringSounds})$`),
  new RegExp(`^(?:turn|switch) (?:the|that) (?:ring|ringer|${ringSounds}) off$`),
];
export const ringMishearings = ["peeing", "pinning", "pinking", "pinching", "pining", "penning", "bringing", "wringing", "singing", "binging", "dinging"];
export const ringGotWords = ["got it", "i got it", "i've got it", "i have got it", "i have it", "make it stop", "turn it off", "switch it off"];
export const ringBareStops = ["stop", "stop it", "stop that", "stop now"];
const ringGoingPatterns = [
  new RegExp(`^(?:${ringStopVerbs}) [a-z]+ing ${ringPhone}$`),
  new RegExp(`^(?:${ringStopVerbs}) (?:${ringMishearings.join("|")})(?: it)?$`),
  new RegExp(`^(?:${ringStopVerbs}) ${ringPhone}$`),
  new RegExp(`^(?:turn|switch) ${ringPhone} off$`),
  new RegExp(`^shut ${ringPhone} up$`),
];

function ringRequest(said: string): string {
  return asked(trimmed(said.replace(/[\u2018\u2019]/g, "'").replace(address, ""))).replace(ringTail, "").replace(ringLeadIn, "");
}

function wholeOrLast(said: string, caught: (sentence: string) => boolean): boolean {
  if (caught(said)) return true;
  const last = lastSentenceOf(said);
  return last !== null && caught(last);
}

function foundAlone(said: string): boolean {
  const words = asked(trimmed(said.replace(/[\u2018\u2019]/g, "'").replace(address, "")));
  if (foundWords.includes(words) || foundWords.includes(words.replace(ringNeverMind, ""))) return true;
  const request = ringRequest(said);
  return ringStopPatterns.some((pattern) => pattern.test(request));
}

export function phoneFoundIn(said: string): boolean {
  return wholeOrLast(said, foundAlone);
}

function ringStopAlone(said: string): boolean {
  const request = ringRequest(said);
  return ringGotWords.includes(asked(trimmed(said.replace(/[\u2018\u2019]/g, "'").replace(address, "")))) || ringGotWords.includes(request) || ringBareStops.includes(request) || ringGoingPatterns.some((pattern) => pattern.test(request));
}

export function saysRingStop(said: string): boolean {
  return wholeOrLast(said, ringStopAlone);
}

export const leadingThisNote = "took \"this\" at the start as the end of your name, since the rest is one of my set phrases";

export function withoutLeadingThis(said: string, setPhrase: (rest: string) => boolean): string {
  const match = /^\s*this[\s.,!:;-]+(\S.*)$/is.exec(said);
  if (match === null) return said;
  return setPhrase(match[1]) ? match[1] : said;
}

export function lastSentenceOf(said: string): string | null {
  const sentences = said.split(/(?<=[.!?\u2026])\s+/).filter((sentence) => /[a-z0-9]/i.test(sentence));
  return sentences.length > 1 ? sentences[sentences.length - 1] : null;
}

export function beforeSignOff(said: string, answers: (before: string) => boolean = () => false): string | null {
  const last = lastSentenceOf(said);
  if (last === null || /\?\s*$/.test(last) || !signOffWords.includes(requestIn(last))) return null;
  const before = said.slice(0, said.lastIndexOf(last)).trim();
  const words = plainWords(before);
  return words === "" || (onlyPleasantries.test(words) && !answers(before)) ? null : before;
}

export function yesOrDone(said: string): boolean {
  return /\b(?:yes|yeah|yep|done)\b/.test(plainWords(said));
}

export function codeWordIn(said: string, clock = false, web = false, projector = false, pages: readonly WallPageWords[] | null = null, dogs = false, sets = false, moves = false): CodeWord | null {
  const whole = codeWordAlone(said, clock, web, projector, pages, dogs, sets, moves);
  if (whole !== null) return whole;
  const before = beforeSignOff(said);
  if (before !== null) return codeWordIn(before, clock, web, projector, pages, dogs, sets, moves);
  const last = lastSentenceOf(said);
  return last === null ? null : codeWordAlone(last, false, false, projector, pages, dogs, sets, moves);
}

export type CodeWordReply = { say: string; home?: boolean; names?: string; note?: string; outside?: true; did?: Did; rang?: true; ringSeconds?: number; stopped?: boolean };
export const longestRingSeconds = 120;

export const stopMyselfReply: CodeWordReply = { say: "Say just stop listening, and ears will stop.", note: "ears only mutes itself when stop listening is all you say, or mute it on the server with bash host/ears.sh mute" };
export const stoppedReply: CodeWordReply = { say: "I've stopped listening, sir.", note: "ears muted itself, so unmute it on the server with bash host/ears.sh unmute" };
export const earsStoppedWhy = "you said stop listening, so ears muted itself. Unmute it on the server with bash host/ears.sh unmute";

export function olderHubNote(what: string): string {
  return `this hub is older than Jarvis and has ${what} switched off, so rebuild it with docker compose up --build --wait api`;
}

export const uploadsOffNote = olderHubNote("note uploads");
export const wallOffNote = "the wall is off in the hub until it has WALL_TOKEN in api/.env, so set that and restart the hub";
const ringOffNote = "finding your phone is off in the hub until it has NTFY_TOPIC in api/.env, so set that and restart the hub";
export const hubOffNote = "notes, finding your phone, train times and the server check go through the hub, so set JARVIS_HUB_TOOLS=on in jarvis/.env and start Jarvis again with bash host/jarvis.sh";
export const noteTitle = "voice note";
export const codeWordMs = 12_000;

const stampFormat = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const lineFormat = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "long", year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

export function londonStamp(at: Date): string {
  const parts = Object.fromEntries(stampFormat.formatToParts(at).map((part) => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`;
}

function londonParts(at: Date): Record<string, string> {
  return Object.fromEntries(lineFormat.formatToParts(at).map((part) => [part.type, part.value]));
}

export const nightEndsHour = 4;

export function timeLine(at: Date): string {
  const parts = londonParts(at);
  const day = `${parts.weekday} ${parts.day} ${parts.month}`;
  const night = Number(parts.hour) < nightEndsHour ? ` It's before 4 in the morning, so if he says tomorrow he means ${day}, the day he's about to wake up to: name that day in your answer.` : "";
  return `[Time now: ${parts.hour}:${parts.minute} on ${day} ${parts.year}, in London.${night}]`;
}

export function withTimeLine(message: string, line: string | null): string {
  return line === null ? message : `${message}\n\n${line}`;
}

function ordinal(day: number): string {
  const tens = day % 100;
  const suffix = tens >= 11 && tens <= 13 ? "th" : day % 10 === 1 ? "st" : day % 10 === 2 ? "nd" : day % 10 === 3 ? "rd" : "th";
  return `${day}${suffix}`;
}

export function clockReply(kind: "time" | "date", at: Date): CodeWordReply {
  const parts = londonParts(at);
  return { say: kind === "time" ? `It's ${parts.hour}:${parts.minute}.` : `It's ${parts.weekday} the ${ordinal(Number(parts.day))} of ${parts.month}.` };
}

export function voiceNoteText(said: string, at: Date): string {
  return `# Voice note, ${londonStamp(at)}\n\nSaid to Jarvis, and turned into text by Whisper, so a word may be wrong.\n\n> ${said.replace(/\s+/g, " ").trim()}\n`;
}

async function hubPost(path: string, body: unknown, token: string, signal: AbortSignal, url: string): Promise<{ status: number; fields: Record<string, unknown> }> {
  return hubAsk(path, { method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body) }, signal, url);
}

export async function hubAsk(path: string, init: RequestInit, signal: AbortSignal, url: string, ms = codeWordMs): Promise<{ status: number; fields: Record<string, unknown> }> {
  const response = await fetch(`${url}${path}`, { ...init, redirect: "error", signal: AbortSignal.any([signal, AbortSignal.timeout(ms)]) });
  const parsed: unknown = await response.json().catch(() => null);
  return { status: response.status, fields: typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {} };
}

export function errorOf(fields: Record<string, unknown>, status: number): string {
  return typeof fields.error === "string" ? fields.error.replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ").slice(0, 200) : `the hub replied ${status}`;
}

export function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const noteFailed = "I couldn't save that note.";
const phoneFailed = "I couldn't reach your phone.";
const stopRingFailed = "I couldn't reach the hub to stop it.";

export async function saveVoiceNote(said: string, token: string | null, signal: AbortSignal, at = new Date(), url = hubApiUrl): Promise<CodeWordReply> {
  if (said.trim() === "") return { say: "Say note this, then what to note." };
  if (token === null) return { say: failed(noteFailed, hubToolsOffWhy), note: hubOffNote };
  try {
    const { status, fields } = await hubPost("/memory/inbox", { title: noteTitle, text: voiceNoteText(said, at) }, token, signal, url);
    if (status === 201 && typeof fields.saved === "string") return { say: "Noted.", note: `saved in the brain's inbox as ${fields.saved.replace(/[^\w.-]/g, "")}` };
    if (status === 404 && fields.error === "Note uploads are switched off") return { say: failed(noteFailed, offInHubWhy), note: uploadsOffNote };
    return { say: failed(noteFailed, hubErrorWhy), note: `the hub said: ${errorOf(fields, status)}` };
  } catch (error) {
    return { say: failed(noteFailed, hubSilentWhy), note: `couldn't reach the hub: ${reasonOf(error)}` };
  }
}

export async function findPhone(token: string | null, signal: AbortSignal, url = hubApiUrl): Promise<CodeWordReply> {
  if (token === null) return { say: failed(phoneFailed, hubToolsOffWhy), note: hubOffNote };
  try {
    const { status, fields } = await hubPost("/phone/find", {}, token, signal, url);
    if (status === 200 && typeof fields.seconds === "number" && Number.isSafeInteger(fields.seconds)) return { say: `Your phone's ringing for ${fields.seconds} seconds. Say found it when you have it.`, rang: true, ringSeconds: Math.min(Math.max(fields.seconds, 0), longestRingSeconds) };
    if (status === 200) return { say: "I've sent your phone a notification.", rang: true };
    if (status === 429 && typeof fields.error === "string" && fields.error.startsWith("It's already ringing")) return { say: "It's already ringing. Say found it when you have it.", rang: true, ringSeconds: longestRingSeconds };
    if (status === 429) return { say: "I sent your phone one a moment ago, so I didn't send another." };
    if (status === 404 && fields.error === "Finding the phone is switched off") return { say: failed(phoneFailed, offInHubWhy), note: ringOffNote };
    return { say: failed(phoneFailed, hubErrorWhy), note: `the hub said: ${errorOf(fields, status)}` };
  } catch (error) {
    return { say: failed(phoneFailed, hubSilentWhy), note: `couldn't reach the hub: ${reasonOf(error)}` };
  }
}

export async function projectorPower(token: string | null, on: boolean, signal: AbortSignal, url = hubApiUrl): Promise<CodeWordReply> {
  const problem = on ? "I couldn't switch the projector on." : "I couldn't switch the projector off.";
  if (token === null) return { say: failed(problem, hubToolsOffWhy), note: hubOffNote };
  try {
    const { status, fields } = await hubPost("/projector/power", { on }, token, signal, url);
    if (status === 200 && fields.sent === false) return { say: on ? "The projector's already on." : "The projector's already off." };
    if (status === 200 && fields.on === on) return { say: on ? "The projector's on, sir." : "The projector's off, sir." };
    if (status === 200 && fields.on === !on) return { say: on ? "I've told the projector to switch on, but it says it's still off." : "I've told the projector to switch off, but it says it's still on." };
    if (status === 200) return { say: on ? "I sent the projector the key, but it hasn't said it's on, so it may not have got it." : "I sent the projector the key, but it hasn't said it's off, so it may not have got it." };
    if (status === 404 && fields.error === "The projector is switched off") return { say: failed(problem, offInHubWhy), note: "the projector is off in the hub, so set PROJECTOR=on in api/.env and rebuild the hub" };
    return { say: failed(problem, hubErrorWhy), note: `the hub said: ${errorOf(fields, status)}` };
  } catch (error) {
    return { say: failed(problem, hubSilentWhy), note: `couldn't reach the hub: ${reasonOf(error)}` };
  }
}

const pageIdPattern = /^[a-z]{1,20}$/;
const sayPattern = /^[a-z][a-z' ]{2,60}[a-z]$/;

export function tabsToSay(pages: readonly WallPageWords[] | null | undefined): Record<string, string[]> {
  return Object.fromEntries((pages ?? []).map((page) => [page.id, (page.tabs ?? []).filter((tab) => tab.id !== page.id && tab.say.length > 0).map((tab) => tab.id)] as const).filter(([, tabs]) => tabs.length > 0));
}

export const mostWallPages = 120;
export const mostWallTabs = 40;

function readWallName(value: unknown): WallTabWords | null {
  if (typeof value !== "object" || value === null) return null;
  const { id, title, say, private: hidden } = value as Record<string, unknown>;
  if (typeof id !== "string" || !pageIdPattern.test(id) || typeof title !== "string" || title.length === 0 || title.length > 60 || !Array.isArray(say) || say.length > 10 || !say.every((words) => typeof words === "string" && sayPattern.test(words))) return null;
  return { id, title: title.replace(/[\u0000-\u001f\u007f-\u009f]+/g, " "), say: say as string[], private: hidden === true };
}

function readWallTabs(value: unknown): WallTabWords[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, mostWallTabs).flatMap((one) => {
    const tab = readWallName(one);
    if (tab === null) return [];
    const { of, bare } = one as Record<string, unknown>;
    const short = Array.isArray(bare) ? bare.slice(0, 10).filter((words): words is string => typeof words === "string" && sayPattern.test(words)) : [];
    return [{ ...tab, ...(typeof of === "string" && pageIdPattern.test(of) ? { of } : {}), ...(short.length === 0 ? {} : { bare: short }) }];
  });
}

export function readWallPages(fields: Record<string, unknown>): WallPageWords[] | null {
  if (!Array.isArray(fields.pages) || fields.pages.length > mostWallPages) return null;
  const pages: WallPageList = [];
  for (const one of fields.pages as unknown[]) {
    const page = readWallName(one);
    if (page === null) return null;
    const { listed, tabs } = one as Record<string, unknown>;
    const read = readWallTabs(tabs);
    pages.push({ ...page, ...(listed === false ? { listed: false as const } : {}), ...(read.length === 0 ? {} : { tabs: read }) });
  }
  if (fields.claudePages === true) pages.claudePages = true;
  return pages;
}

export async function wallPageList(token: string, signal: AbortSignal, url = hubApiUrl): Promise<WallPageWords[] | "off" | null> {
  const { status, fields } = await hubAsk("/wall/pages", { headers: { Authorization: `Bearer ${token}` } }, signal, url);
  if (status === 404 && typeof fields.error === "string" && /switched off/i.test(fields.error)) return "off";
  return status === 200 ? readWallPages(fields) : null;
}

export const pageShownSay = "It's on the wall.";
export const pageHellos: Readonly<Record<string, string>> = { ask: "Here's what you can ask me.", showoff: "Hello, I'm Jarvis. Here's what I am, how I was built, and what I'm for.", goodnight: "Today and tomorrow are on the wall. Good night, sir." };
export const pagePrivateSay = "That page is private while guests are here.";
export const backSay = "Back to the main page.";
export const phonePageId = "phone";
export const notRingingSay = "It isn't ringing. Say find my phone.";

export function notRinging(status: number, fields: Record<string, unknown>): boolean {
  return status === 409 && typeof fields.error === "string" && fields.error.startsWith("It isn't ringing");
}
export const fewStationsSay = "You haven't picked that many stations. Press the star under one on your phone.";

export function fewStations(status: number, fields: Record<string, unknown>): boolean {
  return status === 404 && typeof fields.error === "string" && fields.error.startsWith("You haven't picked that many stations");
}
const pageFailed = "I couldn't put that on the wall.";
const backFailed = "I couldn't reach the wall.";

export function pagePutUp(id: string, lastsMs = pageUndoMs): { what: string; undo: HubUndo } {
  return { what: "put a page up on the wall", undo: { kind: "hub", steps: [{ method: "POST", path: "/wall/page/back", body: { by: "words", only: id } }], say: backSay, lastsMs } };
}

export async function openWallPage(token: string | null, id: string, signal: AbortSignal, url = hubApiUrl, by: "words" | "wand" | "jarvis" = "words"): Promise<CodeWordReply> {
  if (token === null) return { say: failed(pageFailed, hubToolsOffWhy), note: hubOffNote };
  try {
    const { status, fields } = await hubPost("/wall/page", { page: id, by }, token, signal, url);
    if (status === 200) return { say: by === "wand" ? pageShownSay : (pageHellos[id] ?? pageShownSay), ...(id === phonePageId ? {} : { did: pagePutUp(id) }) };
    if (notRinging(status, fields)) return { say: notRingingSay };
    if (fewStations(status, fields)) return { say: fewStationsSay };
    if (status === 403) return { say: pagePrivateSay };
    if (status === 404 && fields.error === "The wall is switched off") return { say: failed(pageFailed, offInHubWhy), note: wallOffNote };
    return { say: failed(pageFailed, hubErrorWhy), note: `the hub said: ${errorOf(fields, status)}` };
  } catch (error) {
    return { say: failed(pageFailed, hubSilentWhy), note: `couldn't reach the hub: ${reasonOf(error)}` };
  }
}

export async function wallBack(token: string | null, signal: AbortSignal, url = hubApiUrl): Promise<CodeWordReply> {
  if (token === null) return { say: failed(backFailed, hubToolsOffWhy), note: hubOffNote };
  try {
    const { status, fields } = await hubPost("/wall/page/back", { by: "words" }, token, signal, url);
    if (status === 200) return { say: backSay };
    if (status === 404 && fields.error === "The wall is switched off") return { say: failed(backFailed, offInHubWhy), note: wallOffNote };
    return { say: failed(backFailed, hubErrorWhy), note: `the hub said: ${errorOf(fields, status)}` };
  } catch (error) {
    return { say: failed(backFailed, hubSilentWhy), note: `couldn't reach the hub: ${reasonOf(error)}` };
  }
}

export async function closeWallPage(token: string | null, id: string, signal: AbortSignal, url = hubApiUrl): Promise<CodeWordReply | "another page"> {
  if (token === null) return { say: failed(backFailed, hubToolsOffWhy), note: hubOffNote };
  try {
    const { status, fields } = await hubPost("/wall/page/back", { by: "words", only: id }, token, signal, url);
    if (status === 200) return { say: backSay };
    if (status === 409) return "another page";
    return { say: failed(backFailed, hubErrorWhy), note: `the hub said: ${errorOf(fields, status)}` };
  } catch (error) {
    return { say: failed(backFailed, hubSilentWhy), note: `couldn't reach the hub: ${reasonOf(error)}` };
  }
}

export type PageMove = "next" | "previous" | "up" | TabMove;
export const noOtherTabSay = "There's no other tab here.";
export const wallNowMs = 1_500;

const moveFailed = "I couldn't move the wall.";
const trackpadOffNote = "moving the wall's pages is off in the hub: it needs WALL_TOKEN in api/.env, or the hub is older than Jarvis and needs rebuilding";

export async function movePage(token: string | null, move: PageMove, signal: AbortSignal, url = hubApiUrl): Promise<CodeWordReply> {
  if (token === null) return { say: failed(moveFailed, hubToolsOffWhy), note: hubOffNote };
  const tab = move === "nexttab" || move === "previoustab";
  try {
    const { status, fields } = await hubPost("/wall/page/move", { move, by: "words" }, token, signal, url);
    if (status === 200) {
      if (fields.ended === true) return { say: "That was the last one, back to the main page." };
      const title = typeof fields.title === "string" && fields.title.length > 0 && fields.title.length <= 60 ? fields.title.replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ") : null;
      return { say: title === null ? (move === "up" ? "Up a level." : "Done.") : `${title}${/[.?!]$/.test(title) ? "" : "."}` };
    }
    if (status === 403) return { say: pagePrivateSay };
    if (tab && status === 409) return { say: noOtherTabSay };
    if (status === 409) return { say: typeof fields.error === "string" && fields.error.startsWith("Nothing is open") ? "There's nothing on the wall to go up from." : move === "up" ? "That's as far up as it goes." : "There's nothing beside this one." };
    if (status === 404 && fields.error === "The wall is switched off") return { say: failed(moveFailed, offInHubWhy), note: wallOffNote };
    if (tab && (status === 404 || status === 400)) return { say: failed(moveFailed, "The hub needs updating first."), note: "this hub's pages have no tabs yet, so update it and rebuild the API" };
    if (status === 404) return { say: failed(moveFailed, offInHubWhy), note: trackpadOffNote };
    return { say: failed(moveFailed, hubErrorWhy), note: `the hub said: ${errorOf(fields, status)}` };
  } catch (error) {
    return { say: failed(moveFailed, hubSilentWhy), note: `couldn't reach the hub: ${reasonOf(error)}` };
  }
}

export async function wallPageNow(token: string | null, signal: AbortSignal, url = hubApiUrl): Promise<string | null> {
  if (token === null) return null;
  try {
    const { status, fields } = await hubAsk("/wall/looking", { headers: { Authorization: `Bearer ${token}` } }, AbortSignal.any([signal, AbortSignal.timeout(wallNowMs)]), url);
    const page = fields.page;
    const id = typeof page === "object" && page !== null ? (page as Record<string, unknown>).id : null;
    return status === 200 && typeof id === "string" && pageIdPattern.test(id) ? id : null;
  } catch {
    return null;
  }
}

export const pageListEveryMs = 10 * 60_000;
export const pageListRetryMs = 60_000;
export const pageListFirstMs = 3_000;

export type PageWordsHolder = { current(): readonly WallPageWords[] | null; first(signal: AbortSignal): Promise<void>; refresh(): void; stop(): void };

export function keepPageWords(load: (signal: AbortSignal) => Promise<WallPageWords[] | "off" | null>, warn: (note: string) => void, timers: { set: typeof setTimeout; clear: typeof clearTimeout } = { set: setTimeout, clear: clearTimeout }): PageWordsHolder {
  let pages: readonly WallPageWords[] | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let warned = false;
  let asked = 0;
  let kept = 0;
  const stopping = new AbortController();
  const next = (ms: number) => {
    if (stopping.signal.aborted) return;
    timer = timers.set(() => void fetchNow(), ms);
    timer.unref?.();
  };
  const fetchNow = async () => {
    const mine = ++asked;
    const got = await load(stopping.signal).catch(() => null);
    const read = got !== null && got !== "off";
    if (read && mine > kept) {
      pages = got;
      kept = mine;
    }
    if (mine !== asked) return;
    if (read) {
      warned = false;
      next(pageListEveryMs);
      return;
    }
    if (got === null && !warned && pages === null) warn("couldn't read the wall's pages from the hub yet, so page words won't work until it can; trying again every minute");
    warned = got === null;
    next(pages === null ? pageListRetryMs : pageListEveryMs);
  };
  const started = fetchNow();
  return {
    current: () => pages,
    refresh() {
      if (stopping.signal.aborted) return;
      if (timer !== null) timers.clear(timer);
      timer = null;
      void fetchNow();
    },
    first: (signal) =>
      new Promise<void>((resolve) => {
        if (signal.aborted) return resolve();
        signal.addEventListener("abort", () => resolve(), { once: true });
        void started.then(() => resolve());
      }),
    stop() {
      stopping.abort();
      if (timer !== null) timers.clear(timer);
    },
  };
}

export function projectorCodeWords(on: boolean, token: string | null, url = hubApiUrl): { projectorWords: boolean; action?: (want: boolean, signal: AbortSignal) => Promise<CodeWordReply> } {
  if (!on) return { projectorWords: false };
  return { projectorWords: true, action: (want, signal) => projectorPower(token, want, signal, url) };
}

export async function phoneFound(token: string | null, signal: AbortSignal, url = hubApiUrl): Promise<CodeWordReply> {
  if (token === null) return { say: failed(stopRingFailed, hubToolsOffWhy), note: hubOffNote };
  try {
    const { status, fields } = await hubPost("/phone/found", {}, token, signal, url);
    if (status === 200 && fields.stopped === true) return fields.cleared === true ? { say: "I've stopped it ringing, sir.", stopped: true } : { say: "I've stopped sending, but I couldn't clear it from your phone. Dismiss it there.", note: "the hub couldn't clear the notification on ntfy, so dismiss it on the phone", stopped: true };
    if (status === 200) return { say: "It wasn't ringing.", stopped: false };
    if (status === 404 && fields.error === "Finding the phone is switched off") return { say: failed(phoneFailed, offInHubWhy), note: ringOffNote };
    return { say: failed(stopRingFailed, hubErrorWhy), note: `the hub said: ${errorOf(fields, status)}` };
  } catch (error) {
    return { say: failed(stopRingFailed, hubSilentWhy), note: `couldn't reach the hub: ${reasonOf(error)}` };
  }
}

export type TrainBoard = { from: string; to: string; departures: { due: string; expected: string; platform: string | null; cancelled: boolean; reason: string | null; bus?: true }[]; buses: number; messages: string[] };

export const spokenTrainsMost = 3;

function plain(value: unknown, limit = 120): string | null {
  return typeof value === "string" && value.trim() !== "" ? value.replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ").trim().slice(0, limit) : null;
}

function boardOf(fields: Record<string, unknown>): TrainBoard | null {
  const from = plain(fields.from);
  const to = plain(fields.to);
  if (from === null || to === null || !Array.isArray(fields.departures) || !Array.isArray(fields.messages)) return null;
  const departures = fields.departures.flatMap((item: unknown) => {
    if (typeof item !== "object" || item === null) return [];
    const train = item as Record<string, unknown>;
    const due = plain(train.due, 10);
    const expected = plain(train.expected, 20);
    if (due === null || expected === null) return [];
    return [{ due, expected, platform: plain(train.platform, 10), cancelled: train.cancelled === true, reason: plain(train.reason, 200), ...(train.bus === true ? { bus: true as const } : {}) }];
  });
  return { from, to, departures, buses: typeof fields.buses === "number" && Number.isSafeInteger(fields.buses) && fields.buses > 0 ? fields.buses : 0, messages: fields.messages.flatMap((message: unknown) => (plain(message, 300) === null ? [] : [plain(message, 300) as string])) };
}

export type TrainConnection = { leaves: string; expected: string; platform: string | null; arrives: string; arrivesExpected: string; change: number; bus: boolean };

export type TrainTram = { leaves: string; platform: string | null; catch: number; tight: boolean; scheduled?: true };

export type TrainJourney = { leaves: string; expected: string; cancelled: boolean; bus: boolean; reason: string | null; arrives: string; arrivesExpected: string; tight: TrainConnection | null; best: TrainConnection | null; fallback: TrainConnection | null; tram?: TrainTram | null };

export type TrainJourneys = { from: string; via: string; to: string; walk: number; journeys: TrainJourney[]; messages: string[] };

const isOnTime = (value: string) => /^on ?time$/i.test(value.trim());

function tramOf(value: unknown): TrainTram | null {
  if (typeof value !== "object" || value === null) return null;
  const tram = value as Record<string, unknown>;
  const leaves = plain(tram.leaves, 10);
  if (leaves === null || !/^\d\d:\d\d$/.test(leaves) || typeof tram.catch !== "number" || !Number.isInteger(tram.catch) || tram.catch < 0 || tram.catch > 600) return null;
  return { leaves, platform: plain(tram.platform, 10), catch: tram.catch, tight: tram.tight === true, ...(tram.scheduled === true ? { scheduled: true as const } : {}) };
}

function connectionOf(value: unknown): TrainConnection | null {
  if (typeof value !== "object" || value === null) return null;
  const fields = value as Record<string, unknown>;
  const leaves = plain(fields.leaves, 10);
  const expected = plain(fields.expected, 20);
  const arrives = plain(fields.arrives, 10);
  const arrivesExpected = plain(fields.arrivesExpected, 20);
  if (leaves === null || expected === null || arrives === null || arrivesExpected === null || typeof fields.change !== "number" || !Number.isSafeInteger(fields.change)) return null;
  return { leaves, expected, platform: plain(fields.platform, 10), arrives, arrivesExpected, change: fields.change, bus: fields.bus === true };
}

function journeysOf(fields: Record<string, unknown>): TrainJourneys | null {
  const from = plain(fields.from);
  const via = plain(fields.via);
  const to = plain(fields.to);
  if (from === null || via === null || to === null || typeof fields.walk !== "number" || !Array.isArray(fields.journeys) || !Array.isArray(fields.messages)) return null;
  const journeys = fields.journeys.flatMap((item: unknown) => {
    if (typeof item !== "object" || item === null) return [];
    const train = item as Record<string, unknown>;
    const leaves = plain(train.leaves, 10);
    const expected = plain(train.expected, 20);
    const arrives = plain(train.arrives, 10);
    const arrivesExpected = plain(train.arrivesExpected, 20);
    if (leaves === null || expected === null || arrives === null || arrivesExpected === null) return [];
    return [{ leaves, expected, cancelled: train.cancelled === true, bus: train.bus === true, reason: plain(train.reason, 200), arrives, arrivesExpected, tight: connectionOf(train.tight), best: connectionOf(train.best), fallback: connectionOf(train.fallback), ...("tram" in train ? { tram: tramOf(train.tram) } : {}) }];
  });
  return { from, via, to, walk: fields.walk, journeys, messages: fields.messages.flatMap((message: unknown) => (plain(message, 300) === null ? [] : [plain(message, 300) as string])) };
}

function minutesSaid(count: number): string {
  return `${count} minute${count === 1 ? "" : "s"}`;
}

function arrivalSaid(times: { arrives: string; arrivesExpected: string }): string {
  return /^\d{1,2}:\d{2}$/.test(times.arrivesExpected) ? times.arrivesExpected : times.arrives;
}

function journeyLine(journey: TrainJourney, seen: TrainJourneys): string {
  const name = `the ${journey.leaves}${journey.bus ? " bus" : ""}`;
  if (journey.cancelled) return `${name} is cancelled`;
  const start = isOnTime(journey.expected) ? `${name} is on time` : /^\d{1,2}:\d{2}$/.test(journey.expected) ? `${name} is expected at ${journey.expected}` : journey.expected.toLowerCase() === "delayed" ? `${name} is delayed, with no time yet` : `${name} shows ${journey.expected}`;
  const platform = (connection: TrainConnection) => (connection.platform === null ? "" : `, platform ${connection.platform}`);
  const said = (connection: TrainConnection, where: string) => `${minutesSaid(connection.change)}${where} for the ${connection.leaves}${connection.bus ? " bus" : ""}${/^\d\d:\d\d$/.test(connection.expected) && connection.expected !== connection.leaves ? `, expected ${connection.expected}` : ""}${platform(connection)}, into ${seen.to} at ${arrivalSaid(connection)}`;
  const known = /^\d{1,2}:\d{2}$/.test(journey.arrivesExpected) || isOnTime(journey.arrivesExpected);
  const change = journey.tight !== null ? `, with only ${minutesSaid(journey.tight.change)} at ${seen.via} for the ${journey.tight.leaves}${journey.best === null ? "" : `, else ${said(journey.best, "")}`}` : journey.best !== null ? `, with ${said(journey.best, ` at ${seen.via}`)}` : known ? ", with no connection on the board yet" : "";
  const fallback = journey.fallback === null ? "" : `, then the ${journey.fallback.leaves}, in at ${arrivalSaid(journey.fallback)}`;
  const tram = journey.tram === undefined || journey.tram === null ? "" : `, then the ${journey.tram.scheduled === true ? "scheduled " : ""}${journey.tram.leaves} tram${journey.tram.platform === null ? "" : `, platform ${journey.tram.platform}`}, ${journey.tram.tight ? "only " : ""}${minutesSaid(journey.tram.catch)} to change`;
  return `${start}${change}${fallback}${tram}`;
}

export function spokenJourneys(seen: TrainJourneys, most = spokenTrainsMost): CodeWordReply {
  const shown = seen.journeys.slice(0, most);
  const reasons = shown.flatMap((journey) => (journey.reason === null || (!journey.cancelled && isOnTime(journey.expected)) ? [] : [`${journey.leaves}: ${journey.reason}`]));
  const notes = [...reasons, ...seen.messages];
  const say = shown.length > 0 ? `From ${seen.from}: ${shown.map((journey) => journeyLine(journey, seen)).join("; ")}.` : `There are no trains from ${seen.from} to ${seen.via} on the board right now.`;
  return notes.length === 0 ? { say } : { say, note: notes.join("; ") };
}

function trainLine(train: TrainBoard["departures"][number]): string {
  if (train.cancelled) return `the ${train.due} is cancelled`;
  const platform = train.bus === true ? ", and it's a replacement bus" : train.platform === null ? "" : `, platform ${train.platform}`;
  if (isOnTime(train.expected)) return `the ${train.due} is on time${platform}`;
  if (/^\d{1,2}:\d{2}$/.test(train.expected)) return `the ${train.due} is expected at ${train.expected}${platform}`;
  if (train.expected.toLowerCase() === "delayed") return `the ${train.due} is delayed, with no time yet${platform}`;
  return `the ${train.due} shows ${train.expected}${platform}`;
}

export function spokenTrains(board: TrainBoard, most = spokenTrainsMost): CodeWordReply {
  const shown = board.departures.slice(0, most);
  const reasons = shown.flatMap((train) => (train.reason === null || (!train.cancelled && isOnTime(train.expected)) ? [] : [`${train.due}: ${train.reason}`]));
  const buses = board.buses === 1 ? "a bus" : `${board.buses} buses`;
  const notes = [...reasons, ...(board.buses === 0 || shown.length === 0 ? [] : [`the board also lists ${buses}`]), ...board.messages];
  const say = shown.length > 0 ? `Trains from ${board.from} to ${board.to}: ${shown.map(trainLine).join("; ")}.` : board.buses > 0 ? `There are no trains from ${board.from} to ${board.to} on the board right now, but it lists ${buses}.` : `There are no trains from ${board.from} to ${board.to} on the board right now.`;
  return notes.length === 0 ? { say } : { say, note: notes.join("; ") };
}

const trainsFailed = "I couldn't get the train times.";

export async function trainTimes(token: string | null, signal: AbortSignal, url = hubApiUrl, most = spokenTrainsMost): Promise<CodeWordReply> {
  if (token === null) return { say: failed(trainsFailed, hubToolsOffWhy), note: hubOffNote };
  try {
    const { status, fields } = await hubAsk("/trains", { headers: { Authorization: `Bearer ${token}` } }, signal, url);
    if (status === 404 && fields.error === "Train times are switched off") return { say: failed(trainsFailed, offInHubWhy), note: "train times are off in the hub until it has RAIL_DATA_KEY and the rest of the train settings in api/.env, so set those and restart the hub" };
    if (status !== 200) return { say: failed(trainsFailed, hubErrorWhy), note: `the hub said: ${errorOf(fields, status)}` };
    const journeys = journeysOf(fields);
    if (journeys !== null) return spokenJourneys(journeys, most);
    const board = boardOf(fields);
    return board === null ? { say: failed(trainsFailed, hubOddWhy), note: "the hub's reply wasn't a train board" } : spokenTrains(board, most);
  } catch (error) {
    return { say: failed(trainsFailed, hubSilentWhy), note: `couldn't reach the hub: ${reasonOf(error)}` };
  }
}

export function spokenTrainsOf(fields: Record<string, unknown>, most = spokenTrainsMost): CodeWordReply | null {
  const journeys = journeysOf(fields);
  if (journeys !== null) return spokenJourneys(journeys, most);
  const board = boardOf(fields);
  return board === null ? null : spokenTrains(board, most);
}

export type DoctorCheck = { name: string; state: "ok" | "warn" | "problem" | "off"; detail: string; next: string | null };

export type DoctorReport = { summary: string; checks: DoctorCheck[] };

export const spokenChecksMost = 3;

const spokenStates = ["problem", "warn"] as const;

function plainCut(value: unknown, limit: number): string | null {
  const text = plain(value, Infinity);
  if (text === null || text.length <= limit) return text;
  const cut = text.slice(0, limit - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > limit / 2 ? cut.slice(0, space) : cut).replace(/[\s,;:(]+$/, "")}\u2026`;
}

function doctorOf(fields: Record<string, unknown>): DoctorReport | null {
  const summary = plain(fields.summary, 300);
  if (summary === null || !Array.isArray(fields.checks)) return null;
  const checks = fields.checks.flatMap((item: unknown) => {
    if (typeof item !== "object" || item === null) return [];
    const check = item as Record<string, unknown>;
    const name = plain(check.name, 40);
    const detail = plainCut(check.detail, 300);
    const state = spokenStates.find((known) => known === check.state);
    if (name === null || detail === null || state === undefined) return [];
    return [{ name, state, detail, next: plain(check.next, 300) }];
  });
  return { summary, checks };
}

export function spokenDoctor(report: DoctorReport): CodeWordReply {
  const notOk = [...report.checks.filter((check) => check.state === "problem"), ...report.checks.filter((check) => check.state === "warn")];
  const shown = notOk.slice(0, spokenChecksMost);
  const say = [report.summary, ...shown.map((check) => `${check.name}: ${check.detail}`)].join(" ");
  const notes = [...shown.flatMap((check) => (check.next === null ? [] : [`${check.name}: ${check.next.replace(/\.$/, "")}`])), ...(notOk.length > shown.length ? [`${notOk.length - shown.length} more on the hub page`] : [])];
  return notes.length === 0 ? { say } : { say, note: notes.join("; ") };
}

const serverFailed = "I couldn't check the server.";

export async function serverCheck(token: string | null, signal: AbortSignal, url = hubApiUrl): Promise<CodeWordReply> {
  if (token === null) return { say: failed(serverFailed, hubToolsOffWhy), note: hubOffNote };
  try {
    const { status, fields } = await hubAsk("/system/doctor", { headers: { Authorization: `Bearer ${token}` } }, signal, url);
    if (status === 404) return { say: failed(serverFailed, "The hub needs updating first."), note: "the hub has no server doctor yet, so update it and rebuild the API" };
    if (status !== 200) return { say: failed(serverFailed, hubErrorWhy), note: `the hub said: ${errorOf(fields, status)}` };
    const report = doctorOf(fields);
    return report === null ? { say: failed(serverFailed, hubOddWhy), note: "the hub's reply wasn't a server check" } : spokenDoctor(report);
  } catch (error) {
    return { say: failed(serverFailed, hubSilentWhy), note: `couldn't reach the hub: ${reasonOf(error)}` };
  }
}
