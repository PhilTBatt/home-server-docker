export const phoneWays = ["asks first", "says why", "as a question", "to Claude"] as const;
export const typedWays = ["his code", "to Claude"] as const;
export type Phrase = { id: string; does: string; says: string[]; parts: string | null; room: boolean; phone: (typeof phoneWays)[number] | null; typed: (typeof typedWays)[number]; when: string | null; switches: string[]; hub: string[] };
export type PhrasesView = { phrases: Phrase[]; toldAt: string | null; stale: boolean };

export const mostPhrases = 300;
export const mostSays = 60;
export const mostSwitches = 8;
export const mostChars = 200;
export const staleMs = 15 * 60_000;
export const phrasesBodyLimit = 128 * 1024;
export const phrasesShape = `Send {"phrases": [...]} with at most ${mostPhrases}, each {"id", "does", "says", "parts", "room", "phone", "typed", "when", "switches", "hub"}: id of a to z, 0 to 9 and -, does, parts and when plain text of at most ${mostChars} characters (parts and when may be null), says 1 to ${mostSays} of them, room true or false, phone one of ${phoneWays.join(", ")} or null, typed ${typedWays.join(" or ")}, switches up to ${mostSwitches} JARVIS_ names and hub up to ${mostSwitches} of the hub's setting names`;

const keys = ["id", "does", "says", "parts", "room", "phone", "typed", "when", "switches", "hub"];
const unsafe = /[\u0000-\u001f\u007f-\u009f\u00a0\u061c\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff<>]/;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function keysAre(value: Record<string, unknown>, wanted: readonly string[]): boolean {
  const names = Object.keys(value).sort();
  return names.length === wanted.length && [...wanted].sort().every((key, index) => names[index] === key);
}

function isText(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "" && value.length <= mostChars && !unsafe.test(value);
}

function isNames(value: unknown, pattern: RegExp): value is string[] {
  return Array.isArray(value) && value.length <= mostSwitches && value.every((name) => typeof name === "string" && pattern.test(name));
}

function phraseOf(value: unknown): Phrase | null {
  if (!isObject(value) || !keysAre(value, keys)) return null;
  const { id, does, says, parts, room, phone, typed, when, switches, hub } = value;
  if (typeof id !== "string" || !/^[a-z0-9-]{1,40}$/.test(id) || !isText(does)) return null;
  if (!Array.isArray(says) || says.length === 0 || says.length > mostSays || !says.every(isText)) return null;
  if ((parts !== null && !isText(parts)) || (when !== null && !isText(when)) || typeof room !== "boolean") return null;
  if (phone !== null && !phoneWays.some((way) => way === phone)) return null;
  if (!typedWays.some((way) => way === typed)) return null;
  if (!isNames(switches, /^JARVIS_[A-Z_]{1,40}$/) || !isNames(hub, /^[A-Z][A-Z0-9_]{1,40}$/)) return null;
  return { id, does, says: [...says], parts, room, phone: phone as Phrase["phone"], typed: typed as Phrase["typed"], when, switches: [...switches], hub: [...hub] };
}

export function readPhrases(body: unknown): Phrase[] | null {
  if (!isObject(body) || !keysAre(body, ["phrases"]) || !Array.isArray(body.phrases) || body.phrases.length > mostPhrases) return null;
  const phrases = body.phrases.map(phraseOf);
  if (!phrases.every((one) => one !== null)) return null;
  const ids = phrases.map((one) => (one as Phrase).id);
  return new Set(ids).size === ids.length ? (phrases as Phrase[]) : null;
}

export type Phrases = { tell(phrases: Phrase[], at: Date): void; view(at: Date): PhrasesView };

export function createPhrases(): Phrases {
  let latest: { phrases: Phrase[]; at: Date } | null = null;
  return {
    tell(phrases, at) {
      latest = { phrases, at };
    },
    view(at) {
      if (latest === null) return { phrases: [], toldAt: null, stale: false };
      return { phrases: latest.phrases, toldAt: latest.at.toISOString(), stale: at.getTime() - latest.at.getTime() > staleMs };
    },
  };
}
