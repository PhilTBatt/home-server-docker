import { readFile, rename, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { requestIn } from "./code-words.js";

export const volumeKinds = ["answers", "morning", "alerts"] as const;
export type VolumeKind = (typeof volumeKinds)[number];
export type Volumes = { answers: number | null; morning: number | null; alerts: number | null; quiet: boolean; low?: number };
export type VolumeWord = { kind: "step"; by: number } | { kind: "set"; what: VolumeKind; level: number } | { kind: "quiet"; on: boolean } | { kind: "tell" };

export const volumesFile = fileURLToPath(new URL("../data/volumes.json", import.meta.url));
export const volumeStep = 10;
export const quietLevel = 25;
export const lowestLevel = 10;
export const noVolumes: Volumes = { answers: null, morning: null, alerts: null, quiet: false };

const kindNames: Record<VolumeKind, string> = { answers: "my voice", morning: "the morning", alerts: "reminders and alerts" };
export const quieterWords = ["quieter", "a bit quieter", "speak quieter", "talk quieter", "speak more quietly", "turn yourself down", "turn your voice down", "you're too loud", "too loud", "softer"];
export const louderWords = ["louder", "a bit louder", "speak louder", "talk louder", "speak up", "turn yourself up", "turn your voice up", "i can't hear you", "you're too quiet"];
export const quietOnWords = ["quiet mode", "quiet mode on", "turn on quiet mode", "turn quiet mode on", "go quiet mode"];
export const quietOffWords = ["quiet mode off", "turn off quiet mode", "turn quiet mode off", "normal volume", "back to normal volume"];
export const tellWords = ["what's your volume", "what is your volume", "how loud are you", "what are your volumes", "what volume are you at"];
const kindWords: [VolumeKind, string][] = [
  ["answers", "(?:your|my|jarvis's)(?: voice)?"],
  ["morning", "(?:the )?(?:alarm|morning|wake up|wake-up)"],
  ["alerts", "(?:the )?(?:alerts?|reminders?|reminders and alerts|alerts and reminders)"],
];

function setIn(words: string): VolumeWord | null {
  for (const [what, name] of kindWords) {
    const found = new RegExp(`^(?:set |turn |put )?${name} volume (?:up |down )?(?:to |at )?(\\d{1,3})(?: percent)?$`).exec(words);
    if (found !== null) return { kind: "set", what, level: Number(found[1]) };
  }
  return null;
}

export function volumeWordIn(said: string): VolumeWord | null {
  const words = requestIn(said);
  if (quieterWords.includes(words)) return { kind: "step", by: -volumeStep };
  if (louderWords.includes(words)) return { kind: "step", by: volumeStep };
  if (quietOnWords.includes(words)) return { kind: "quiet", on: true };
  if (quietOffWords.includes(words)) return { kind: "quiet", on: false };
  if (tellWords.includes(words)) return { kind: "tell" };
  return setIn(words);
}

export function levelFor(volumes: Volumes, kind: VolumeKind, usual: number): number {
  const set = volumes[kind];
  if (kind === "morning") return set ?? Math.max(lowestLevel, usual - 30);
  const level = set ?? usual;
  return volumes.quiet ? Math.min(level, (kind === "answers" ? volumes.low : undefined) ?? quietLevel) : level;
}

export function applyWord(volumes: Volumes, word: Exclude<VolumeWord, { kind: "tell" }>, usual: number): { volumes: Volumes; say: string } {
  const { low: _low, ...lasting } = volumes;
  if (word.kind === "quiet") return { volumes: word.on ? { ...volumes, quiet: true } : { ...lasting, quiet: false }, say: word.on ? `Quiet mode on: I'll keep my voice down, except the morning.` : "Quiet mode off." };
  if (word.kind === "set") {
    if (!Number.isInteger(word.level) || word.level < lowestLevel || word.level > 100) return { volumes, say: `Volumes go from ${lowestLevel} to 100.` };
    const next = { ...(word.what === "answers" ? lasting : volumes), [word.what]: word.level };
    const held = levelFor(next, word.what, usual);
    return { volumes: next, say: `${capital(kindNames[word.what])} at ${word.level}${held < word.level ? ` once quiet mode's off. It's ${held} for now` : ""}.` };
  }
  const quiet = word.by < 0 && volumes.quiet;
  const now = levelFor({ ...volumes, quiet }, "answers", usual);
  const level = Math.min(100, Math.max(lowestLevel, now + word.by));
  if (level === now && !(word.by > 0 && volumes.quiet)) return { volumes, say: word.by < 0 ? "That's as quiet as I go, short of miming." : "That's as loud as I go, short of shouting." };
  return { volumes: quiet ? { ...volumes, low: level } : { ...lasting, answers: level, quiet: false }, say: `${word.by < 0 ? "Quieter" : "Louder"}: ${level}.` };
}

const volumeParts = ["answers", "morning", "alerts", "quiet", "low"] as const;

export function sameVolumes(one: Volumes, other: Volumes): boolean {
  return volumeParts.every((part) => one[part] === other[part]);
}

export function volumesBack(now: Volumes, before: Volumes, after: Volumes): Volumes | null {
  const back = volumeParts.filter((part) => before[part] !== after[part] && now[part] === after[part]);
  if (back.length === 0) return null;
  const { low, ...next } = { ...now, ...Object.fromEntries(back.map((part) => [part, before[part]])) } as Volumes;
  return low === undefined || !next.quiet ? next : { ...next, low };
}

export function tellVolumes(volumes: Volumes, usual: number): string {
  const parts = volumeKinds.map((kind) => `${kindNames[kind]} ${levelFor(volumes, kind, usual)}`);
  return `${capital(parts.join(", "))}${volumes.quiet ? ", and quiet mode is on" : ""}.`;
}

function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function readVolumes(fields: unknown): Volumes {
  if (typeof fields !== "object" || fields === null || Array.isArray(fields)) return noVolumes;
  const all = fields as Record<string, unknown>;
  const level = (value: unknown) => (typeof value === "number" && Number.isInteger(value) && value >= lowestLevel && value <= 100 ? value : null);
  const low = all.quiet === true ? level(all.low) : null;
  return { answers: level(all.answers), morning: level(all.morning), alerts: level(all.alerts), quiet: all.quiet === true, ...(low === null ? {} : { low }) };
}

export type VolumeStore = { load(): Promise<Volumes>; save(volumes: Volumes): Promise<void> };

export function fileVolumes(path = volumesFile): VolumeStore {
  return {
    async load() {
      try {
        return readVolumes(JSON.parse(await readFile(path, "utf8")));
      } catch {
        return noVolumes;
      }
    },
    async save(volumes) {
      const next = `${path}.new`;
      await writeFile(next, `${JSON.stringify(volumes)}\n`, { mode: 0o600 });
      await rename(next, path);
    },
  };
}
