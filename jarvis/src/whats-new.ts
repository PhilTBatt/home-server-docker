import { readFile, rename, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { requestIn } from "./code-words.js";

export type NewThing = { day: string; needs: string | null; text: string };
export type WhatsNew = { things: NewThing[]; unseen(): NewThing[]; markSeen(said: readonly NewThing[]): Promise<void> };

export const whatsNewFile = fileURLToPath(new URL("../whats-new.md", import.meta.url));
export const whatsNewSeenFile = fileURLToPath(new URL("../data/whats-new.json", import.meta.url));
export const mostSaid = 3;
export const moreWithinMs = 2 * 60_000;
export const toldLine = "## Already told";
export const mostKept = 500;
export const nothingNewSay = "Nothing new since you last asked, sir.";

const linePattern = /^- (\d{4}-\d\d-\d\d)(?: ([A-Z][A-Z0-9_]+))?: (.+)$/;
export const words = ["what's new", "what is new", "what's new with you", "what's new in you", "what can you do that's new", "what's changed in you", "what have you learned", "anything new"];
export const moreWords = ["tell me the rest", "the rest", "yes", "yeah", "yep", "go on", "go ahead", "carry on", "keep going", "more", "tell me more", "what else", "and the rest"];

export function readNewThings(whole: string, switches: Record<string, string>): NewThing[] {
  const told = whole.indexOf(toldLine);
  const text = told === -1 ? whole : whole.slice(0, told);
  return text
    .split("\n")
    .map((line) => linePattern.exec(line.trim()))
    .filter((found): found is RegExpExecArray => found !== null)
    .map((found) => ({ day: found[1], needs: found[2] ?? null, text: found[3].trim() }))
    .filter((thing) => thing.needs === null || (switches[thing.needs] ?? "off") !== "off");
}

export function whatsNewIn(said: string): boolean {
  return words.includes(requestIn(said));
}

export function moreNewsIn(said: string): boolean {
  return moreWords.includes(requestIn(said));
}

export function toSay(things: readonly NewThing[]): NewThing[] {
  return things.slice(0, mostSaid);
}

function listed(things: readonly NewThing[]): string {
  return `${things.map((thing) => thing.text.replace(/[.!]+$/, "")).join(". ")}.`;
}

export function newsSay(unseen: readonly NewThing[], carryingOn = false): string {
  const left = unseen.length - toSay(unseen).length;
  const lead = carryingOn ? "" : left > 0 ? `${unseen.length} new things since you last asked. The first ${mostSaid}: ` : "Since you last asked: ";
  return `${lead}${listed(toSay(unseen))}${left > 0 ? ` There ${left === 1 ? "is one" : `are ${left}`} more. Want ${left === 1 ? "it" : "the rest"}?` : ""}`;
}

export function keyOf(thing: NewThing): string {
  return `${thing.day} ${thing.text}`;
}

export function whatsNewReply(things: readonly NewThing[], unseen: readonly NewThing[]): string {
  if (unseen.length > 0) return newsSay(unseen);
  if (things.length === 0) return nothingNewSay;
  return `Nothing new since you last asked. The latest: ${listed(things.slice(-mostSaid))}`;
}

export function readSeen(fields: unknown): string[] {
  if (typeof fields !== "object" || fields === null || Array.isArray(fields)) return [];
  const seen = (fields as Record<string, unknown>).seen;
  return Array.isArray(seen) ? seen.filter((key): key is string => typeof key === "string").slice(-mostKept) : [];
}

export async function loadWhatsNew(options: { switches: Record<string, string>; file?: string; seenFile?: string }): Promise<WhatsNew> {
  const text = await readFile(options.file ?? whatsNewFile, "utf8").catch(() => "");
  const things = readNewThings(text, options.switches);
  const seenFile = options.seenFile ?? whatsNewSeenFile;
  const seen = new Set(readSeen(await readFile(seenFile, "utf8").then((saved) => JSON.parse(saved) as unknown).catch(() => null)));
  const unseen = () => things.filter((thing) => !seen.has(keyOf(thing)));
  return {
    things,
    unseen,
    async markSeen(said) {
      for (const thing of said) seen.add(keyOf(thing));
      const next = `${seenFile}.new`;
      await writeFile(next, `${JSON.stringify({ seen: [...seen].slice(-mostKept) })}\n`, { mode: 0o600 });
      await rename(next, seenFile);
    },
  };
}
