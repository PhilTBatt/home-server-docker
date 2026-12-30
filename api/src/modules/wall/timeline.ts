import { statSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Tests } from "./code.js";
import { cutWhole } from "../../unseen.js";

export const decisionsDir = "/decisions";
export const mostRecords = 2000;
export const mostRecordTitle = 120;
export const recordName = /^(\d{4})-[a-z0-9-]{1,120}\.md$/;

export type DecisionRecord = { file: string; number: string; date: string | null; title: string };
export type Milestone = { title: string; note: string; record?: string };
export type TimelineStep = { title: string; note: string; date: string | null; record: string | null };
export type TimelinePage = {
  kind: "timeline";
  records: number | null;
  steps: TimelineStep[];
  now: { number: string; title: string; date: string | null } | null;
  tests: { api: number | null; jarvis: number | null; at: string } | null;
  repos: number | null;
};

export const milestones: readonly Milestone[] = [
  { title: "The server", note: "Ubuntu, Docker, Tailscale, AdGuard, Caddy" },
  { title: "Home Hub API", note: "and the phone page at hub.home" },
  { title: "Claude Code on the server", note: "the hub's tools, and its own session", record: "0005-only-this-session-changes-things" },
  { title: "Jarvis", note: "a chat that reads the brain", record: "0006-jarvis-uses-the-engines-own-ripgrep" },
  { title: "His voice", note: "Kokoro, and the deal watcher", record: "0020-jarvis-speaks-through-kokoro-in-its-own-container" },
  { title: "Hey Jarvis", note: "ears, the wake word, Whisper", record: "0039-ears-listens-for-hey-jarvis-while-a-wake-chat-is-open" },
  { title: "Trains", note: "the live board, then the alerts", record: "0047-train-times-come-from-national-rail-s-live-departure-board-through-the-hub" },
  { title: "Web look-ups", note: "a separate, guarded helper", record: "0063-jarvis-looks-things-up-through-a-separate-helper-on-my-claude-plan" },
  { title: "Always on", note: "and talking from the phone", record: "0079-jarvis-always-on-in-tmux-from-boot" },
  { title: "The wall", note: "on the TV, through the Xbox", record: "0080-jarvis-tells-the-hub-what-hes-doing-for-the-wall" },
  { title: "Pages on the wall", note: "opened by words, or by Jarvis", record: "0094-the-walls-pages-are-cards-opened-by-code-words-the-remote-and-jarvis-by-himself" },
];

function clean(text: string, most: number): string {
  const flat = text.replace(/[\u0000-\u001f\u007f-\u009f\u061c\u2028\u2029\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]+/g, " ").replace(/[`*_]+/g, "").replace(/\s+/g, " ").trim();
  return flat.length > most ? `${cutWhole(flat, most - 1).trimEnd()}…` : flat;
}

export function readRecord(file: string, text: string): DecisionRecord | null {
  const name = recordName.exec(file);
  if (name === null) return null;
  const heading = /^# \d{4}\. (.+)$/m.exec(text);
  const date = /^- Date: (\d{4}-\d{2}-\d{2})\s*$/m.exec(text);
  const title = heading === null ? "" : clean(heading[1], mostRecordTitle);
  return { file: file.slice(0, -3), number: name[1], date: date === null || !Number.isFinite(Date.parse(`${date[1]}T12:00:00Z`)) ? null : date[1], title: title === "" ? `Record ${name[1]}` : title };
}

type KeptRecord = { stamp: string; record: DecisionRecord };
const keptRecords = new Map<string, Map<string, KeptRecord>>();
export const settledMs = 2_000;

function stampOf(path: string): { stamp: string; changedAt: number } | null {
  try {
    const seen = statSync(path);
    return seen.isFile() ? { stamp: `${seen.ino} ${seen.size} ${seen.mtimeMs} ${seen.ctimeMs}`, changedAt: Math.max(seen.mtimeMs, seen.ctimeMs) } : null;
  } catch {
    return null;
  }
}

export async function readRecords(dir = decisionsDir, now: () => number = Date.now): Promise<DecisionRecord[] | null> {
  const names = await readdir(dir).catch(() => null);
  if (names === null) {
    keptRecords.delete(dir);
    return null;
  }
  const before = keptRecords.get(dir);
  const kept = new Map<string, KeptRecord>();
  const records: DecisionRecord[] = [];
  for (const file of names.filter((one) => recordName.test(one)).sort().slice(0, mostRecords)) {
    const path = join(dir, file);
    const seen = stampOf(path);
    const held = before?.get(file);
    let record: DecisionRecord | null;
    if (seen !== null && held?.stamp === seen.stamp) record = held.record;
    else {
      const bytes = await readFile(path).catch(() => null);
      record = bytes === null ? null : readRecord(file, bytes.subarray(0, 2048).toString("utf8"));
    }
    if (seen !== null && record !== null && Math.abs(now() - seen.changedAt) > settledMs) kept.set(file, { stamp: seen.stamp, record });
    if (record !== null) records.push(record);
  }
  keptRecords.set(dir, kept);
  return records;
}

export function timelinePage(records: DecisionRecord[] | null, tests: Tests, repos: number | null): TimelinePage {
  const byFile = new Map((records ?? []).map((record) => [record.file, record]));
  const steps = milestones.map((milestone) => ({ title: milestone.title, note: milestone.note, date: milestone.record === undefined ? null : (byFile.get(milestone.record)?.date ?? null), record: milestone.record === undefined ? null : milestone.record.slice(0, 4) }));
  const latest = (records ?? []).reduce<DecisionRecord | null>((best, record) => (best === null || record.number > best.number || (record.number === best.number && record.file > best.file) ? record : best), null);
  const lastMilestone = milestones.at(-1)?.record;
  const now = latest === null || latest.file === lastMilestone ? null : { number: latest.number, title: latest.title, date: latest.date };
  const suites = "suites" in tests ? tests.suites : null;
  const passing = (id: string) => suites?.find((suite) => suite.id === id)?.pass ?? null;
  return { kind: "timeline", records: records === null ? null : records.length, steps, now, tests: suites === null || !("at" in tests) ? null : { api: passing("api"), jarvis: passing("jarvis"), at: tests.at }, repos };
}
