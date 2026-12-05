import { readFile, rename, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { requestIn } from "./code-words.js";
import { pause } from "./wake.js";

export type NewThing = { day: string; needs: string | null; text: string };
export type WhatsNewEvent = { kind: "whats new" };
export type WhatsNew = { things: NewThing[]; unseen(): NewThing[]; markSeen(said: readonly NewThing[]): Promise<void>; events: AsyncIterable<WhatsNewEvent> };

export const whatsNewFile = fileURLToPath(new URL("../whats-new.md", import.meta.url));
export const whatsNewSeenFile = fileURLToPath(new URL("../data/whats-new.json", import.meta.url));
export const whatsNewEveryMs = 60_000;
export const whatsNewFirstMs = 15_000;
export const mostSaid = 5;
export const lastFew = 3;
export const mostKept = 500;
export const nothingNewSay = "Nothing new since you last asked.";

const linePattern = /^- (\d{4}-\d\d-\d\d)(?: (JARVIS_[A-Z_]+))?: (.+)$/;
export const words = ["what's new", "what is new", "what's new with you", "what's new in you", "what can you do that's new", "what's changed in you", "what have you learned", "anything new"];

export function readNewThings(text: string, switches: Record<string, string>): NewThing[] {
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

export function toSay(things: readonly NewThing[]): NewThing[] {
  return things.slice(0, mostSaid);
}

function listed(things: readonly NewThing[]): string {
  const said = toSay(things).map((thing) => thing.text.replace(/[.!]+$/, ""));
  const more = things.length - said.length;
  return `${said.join(". ")}.${more > 0 ? ` And ${more} more: ask me what's new.` : ""}`;
}

export function newsSay(unseen: readonly NewThing[]): string {
  return `Since my last update: ${listed(unseen)}`;
}

export function keyOf(thing: NewThing): string {
  return `${thing.day} ${thing.text}`;
}

export function whatsNewReply(things: readonly NewThing[], unseen: readonly NewThing[]): string {
  if (unseen.length > 0) return newsSay(unseen);
  if (things.length === 0) return nothingNewSay;
  return `Nothing new since you last asked. The latest: ${listed(things.slice(-lastFew))}`;
}

export function readSeen(fields: unknown): string[] {
  if (typeof fields !== "object" || fields === null || Array.isArray(fields)) return [];
  const seen = (fields as Record<string, unknown>).seen;
  return Array.isArray(seen) ? seen.filter((key): key is string => typeof key === "string").slice(-mostKept) : [];
}

export function watchWhatsNew(options: { unseen: () => number; signal: AbortSignal; firstMs?: number; everyMs?: number; wait?: (ms: number, signal: AbortSignal) => Promise<void> }): AsyncIterable<WhatsNewEvent> {
  const wait = options.wait ?? pause;
  async function* events(): AsyncGenerator<WhatsNewEvent> {
    await wait(options.firstMs ?? whatsNewFirstMs, options.signal).catch(() => {});
    while (!options.signal.aborted && options.unseen() > 0) {
      yield { kind: "whats new" };
      await wait(options.everyMs ?? whatsNewEveryMs, options.signal).catch(() => {});
    }
  }
  return events();
}

export async function loadWhatsNew(options: { switches: Record<string, string>; signal: AbortSignal; file?: string; seenFile?: string }): Promise<WhatsNew> {
  const text = await readFile(options.file ?? whatsNewFile, "utf8").catch(() => "");
  const things = readNewThings(text, options.switches);
  const seenFile = options.seenFile ?? whatsNewSeenFile;
  const seen = new Set(readSeen(await readFile(seenFile, "utf8").then((saved) => JSON.parse(saved) as unknown, () => null)));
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
    events: watchWhatsNew({ unseen: () => unseen().length, signal: options.signal }),
  };
}
