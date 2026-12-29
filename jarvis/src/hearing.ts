import { requestIn } from "./code-words.js";

export const noiseWords = ["oh", "ooh", "oo", "ah", "aah", "aw", "uh", "um", "er", "erm", "hmm", "hm", "mm", "mmm", "ugh", "urgh", "argh", "agh", "ow", "ouch", "yuck", "ew", "eww", "huh", "eh", "phew", "oof", "whoa", "god", "gosh", "jeez", "jesus", "christ", "damn", "dammit", "fuck", "f**k", "f***", "shit", "s**t", "s***", "bollocks", "crap", "cough", "achoo"];
export const noisePhrases = ["oh my god", "oh god", "oh my", "oh dear", "oh no", "oh man", "bloody hell", "for fuck's sake", "for f**k's sake", "oh for fuck's sake", "oh for f**k's sake", "fucking hell", "f**king hell", "oh fuck", "oh f**k", "oh shit", "oh s**t", "excuse me", "bless you"];
export const mostNoiseWords = 6;
export const answerLeadIns = ["oh", "um", "er", "erm", "ah"];
export const answerSounds = ["uh huh", "mm hmm", "mm hm", "mmm hmm", "uh uh", "mm mm", "huh", "eh"];
export const loneNoiseNote = "only a noise or an exclamation, so nothing was asked";
export const wakeTailNote = "dropped a stray \"this\" from the front: the end of Hey Jarvis, heard as a word";
export const notForMeMark = "[not for me]";
export const notForMeNote = "that didn't sound like it was said to me, so I've said nothing";
export const misheardWords = ["you misheard me", "you misheard", "you misheard that", "you've misheard me", "you have misheard me", "you heard me wrong", "you heard that wrong", "you heard wrong", "that's not what i said", "that is not what i said", "that isn't what i said", "i didn't say that", "i did not say that", "i never said that", "scratch that"];
export const misheardSay = "I misheard that, so I've dropped it. Say it again.";
export const misheardNothingSay = "There's nothing I've just heard to drop.";
export const misheardMineSay = "I did that one myself from what I heard. Tell me what to put right.";
export const misheardUnjudgedSay = "I couldn't tell it was you, so I've dropped nothing. Say it again, a bit longer.";
export const misheardNote = "you said I misheard, so the last thing I heard and my answer to it are to be left out from now on";
export const misheardLine = "(Jarvis's code, not Phil: he says the speech-to-text misheard the last thing you were sent from him. Treat it, and what you answered to it, as never said: don't act on either, and don't bring either up again.)";
export const hearingFact = `What Phil says reaches you through a room microphone and speech-to-text, so it's often wrong: it mishears words, turns coughs and groans into words, and picks up the TV, videos and other people. Three rules follow. If what arrives plainly wasn't said to you (a passage from a programme, someone else's conversation, a fragment that makes no sense as a request), answer with exactly ${notForMeMark} and nothing else, and your own code stays silent. If it's odd, out of nowhere or alarming, don't act on it as fact: say in a few words what you heard and ask whether that's right. And when he tells you you misheard or got it wrong, believe him: drop it, don't repeat what you said, and don't raise it again unless he does.`;

function plain(text: string): string {
  return text.toLowerCase().replace(/[‘’]/g, "'").replace(/[^\p{L}\p{N}'* ]+/gu, " ").replace(/\s+/g, " ").trim();
}

function isAnswerSound(flat: string): boolean {
  const words = flat.split(" ");
  while (words.length > 1 && answerLeadIns.includes(words[0])) words.shift();
  const rest = words.join(" ");
  return answerSounds.some((sound) => rest === sound || rest === `${sound} ${sound}` || rest === `${sound} ${sound} ${sound}`);
}

export function onlyNoise(said: string, answering = false): boolean {
  const flat = plain(said);
  if (flat === "") return false;
  if (noisePhrases.includes(flat)) return true;
  if (answering && isAnswerSound(flat)) return false;
  const words = flat.split(" ");
  return words.length <= mostNoiseWords && words.every((word) => noiseWords.includes(word));
}

export function withoutWakeTail(said: string): { marked: string | null; bare: string | null } {
  const marked = /^\s*this\s*[.!]\s*(\S.*)$/is.exec(said);
  if (marked !== null) return { marked: marked[1], bare: null };
  const bare = /^\s*this\s*[,;:]?\s+(\S.*)$/is.exec(said);
  return { marked: null, bare: bare === null ? null : bare[1] };
}

export function misheardIn(said: string): boolean {
  return !/\?\s*$/.test(said) && misheardWords.includes(requestIn(said));
}

export function withMisheard(message: string, misheard: boolean): string {
  return misheard ? `${misheardLine}\n\n${message}` : message;
}

export function markOnly(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}[\] ]+/gu, "").trim();
}

export type Hold = { push(delta: string): string; end(): { rest: string; silent: boolean }; reset(): void };

export function createHold(mark = notForMeMark): Hold {
  let held = "";
  let open = true;
  const fits = (text: string) => mark.startsWith(markOnly(text)) || markOnly(text) === mark;
  return {
    push(delta) {
      if (!open) return delta;
      held += delta;
      if (fits(held)) return "";
      open = false;
      const out = held;
      held = "";
      return out;
    },
    end() {
      if (!open) return { rest: "", silent: false };
      open = false;
      const silent = markOnly(held) === mark;
      const rest = silent ? "" : held;
      held = "";
      return { rest, silent };
    },
    reset() {
      held = "";
      open = true;
    },
  };
}

export function stampOf(at: Date): string {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(at).map((part) => [part.type, part.value]));
  return `${parts.hour}:${parts.minute}:${parts.second}`;
}

export const stampedStarts = ["You said: ", "Jarvis: ", "  (heard Hey Jarvis", "  (nothing was sent", "  (listening for a follow-up", "  (no follow-up heard"];

export function createStamper(write: (text: string) => void, clock: () => Date): (text: string) => void {
  let atLineStart = true;
  return (text) => {
    if (text === "") return;
    write(atLineStart && stampedStarts.some((start) => text.startsWith(start)) ? `[${stampOf(clock())}] ${text}` : text);
    atLineStart = text.endsWith("\n");
  };
}

export const freshLeast = 10;
export const freshMost = 1440;
export const freshUsual = 180;

export function freshNote(minutes: number | null): string {
  return minutes === null ? "a fresh chat: the saved one had grown long, and a new one is cheaper and carries no old misunderstandings" : `a fresh chat: your last question was ${minutes >= 120 ? `${Math.round(minutes / 60)} hours` : `${minutes} minutes`} ago, so the old chat was put away`;
}

export function freshDue(input: { afterMs: number; lastTalkAt: number | null; now: number; size: number | null; longAt: number }): number | null | false {
  if (input.lastTalkAt === null) return input.size !== null && input.size >= input.longAt ? null : false;
  const gap = input.now - input.lastTalkAt;
  return gap >= input.afterMs ? Math.round(gap / 60_000) : false;
}
