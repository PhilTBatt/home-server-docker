import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { RepoReport } from "../catchup/catchup.js";
import { recordsIn } from "../catchup/github.js";
import type { Mode } from "../modes/modes.js";
import { heatDays } from "../wall/code.js";
import { decisionsDir, readRecord, recordName } from "../wall/timeline.js";
import { cutWhole } from "../../unseen.js";

export const teachDays = heatDays;
export const cardHours = 24;
export const mostPatchCommits = 5;
export const mostRecordChars = 12_000;
export const mostRecordBytes = 64 * 1024;
export const cardWhatMost = 60;
export const teachWaitMs = 5_000;

export type PatchCommit = { sha: string; at: string; message: string };
export type PatchRecord = { number: string; title: string; date: string | null; text: string };
export type LastPatch = { number: string; repo: string; at: string; commits: PatchCommit[]; records: string[]; record: PatchRecord | null };
export type TeachView = { patch: LastPatch | null; why: string | null; checkedAt: string };
export type TeachCard = { patch: string; at: string; what: string };
export type Teach = { latest(now: Date): Promise<TeachView>; card(now: Date): Promise<TeachCard | null> };
export type TeachOptions = { repo: string; commits: (days: number, now: Date) => Promise<RepoReport[]>; dir?: string; waitMs?: number };

const patchStart = /^(\d{1,4})(?: fixes)?(?=[\s:]|$)/;

export function patchNumberOf(message: string): string | null {
  const found = patchStart.exec(message);
  return found === null ? null : String(Number(found[1]));
}

export { recordsIn };

type Numbered = { sha: string; at: string; message: string; records?: string[] };

function recordsOf(commit: Numbered): string[] {
  return commit.records ?? recordsIn(commit.message);
}

export function isPatchCommit(commit: Numbered): boolean {
  return patchNumberOf(commit.message) !== null && (/^\d{1,4}[^:]*:/.test(commit.message) || recordsOf(commit).length > 0);
}

function flat(text: string, most: number): string {
  const line = text.replace(/[\u0000-\u001f\u007f-\u009f\u061c\u2028\u2029\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]+/g, " ").replace(/\s+/g, " ").trim();
  return line.length > most ? `${cutWhole(line, most - 1).trimEnd()}\u2026` : line;
}

export function recordText(text: string): string {
  const kept = text.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u061c\u2028\u2029\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]+/g, " ").trim();
  return kept.length > mostRecordChars ? `${cutWhole(kept, mostRecordChars - 1).trimEnd()}\u2026` : kept;
}

export function lastPatchOf(report: RepoReport): Omit<LastPatch, "record"> | null {
  if ("failed" in report) return null;
  const commits = report.days.flatMap((day) => day.commits).sort((a, b) => b.at.localeCompare(a.at));
  const newest = commits.find(isPatchCommit);
  if (newest === undefined) return null;
  const number = patchNumberOf(newest.message) as string;
  const mine = commits.filter((commit) => patchNumberOf(commit.message) === number).slice(0, mostPatchCommits);
  const records = [...new Set(mine.flatMap(recordsOf))];
  return { number, repo: report.repo, at: newest.at, commits: mine.map((commit) => ({ sha: commit.sha, at: commit.at, message: commit.message })), records };
}

export async function readPatchRecord(number: string, dir = decisionsDir): Promise<PatchRecord | null> {
  const names = await readdir(dir).catch(() => null);
  const file = names?.filter((name) => recordName.test(name) && name.startsWith(`${number}-`)).sort()[0];
  if (file === undefined) return null;
  const bytes = await readFile(join(dir, file)).catch(() => null);
  if (bytes === null) return null;
  const text = bytes.subarray(0, mostRecordBytes).toString("utf8");
  const record = readRecord(file, text);
  return record === null ? null : { number: record.number, title: record.title, date: record.date, text: recordText(text) };
}

export function cardOf(patch: Pick<LastPatch, "number" | "at" | "commits"> | null, now: Date, mode: Mode | null): TeachCard | null {
  if (patch === null || mode === "guest") return null;
  const age = now.getTime() - Date.parse(patch.at);
  if (!(age >= -5 * 60_000 && age <= cardHours * 3_600_000)) return null;
  const first = patch.commits[patch.commits.length - 1]?.message ?? "";
  const what = flat(first.replace(patchStart, "").replace(/^[\s:.\u2013\u2014-]+/, ""), cardWhatMost);
  return { patch: patch.number, at: patch.at, what };
}

function within<Value>(read: Promise<Value>, ms: number): Promise<Value> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([read, new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Error("slow")), ms)))]).finally(() => clearTimeout(timer));
}

export function createTeach(options: TeachOptions): Teach {
  const ms = options.waitMs ?? teachWaitMs;
  const reportOf = async (now: Date): Promise<RepoReport | null> => {
    const reports = await within(options.commits(teachDays, now), ms);
    return reports.find((report) => report.repo === options.repo) ?? null;
  };
  return {
    async latest(now) {
      const checkedAt = now.toISOString();
      const report = await reportOf(now).catch(() => "slow" as const);
      if (report === "slow") return { patch: null, why: `GitHub didn't answer within ${ms / 1000} seconds`, checkedAt };
      if (report === null) return { patch: null, why: "TEACH_REPO isn't one of catch-up's repos", checkedAt };
      if ("failed" in report) return { patch: null, why: report.failed, checkedAt };
      const patch = lastPatchOf(report);
      if (patch === null) return { patch: null, why: `no commit starting with a patch number in the last ${teachDays} days`, checkedAt };
      const record = patch.records.length === 0 ? null : await readPatchRecord(patch.records[0], options.dir);
      return { patch: { ...patch, record }, why: null, checkedAt };
    },
    async card(now) {
      const report = await reportOf(now).catch(() => null);
      return report === null ? null : cardOf(lastPatchOf(report), now, null);
    },
  };
}

export function withTeachCard<Picture extends { mode: Mode | null }>(make: () => Promise<Picture>, teach: Teach | undefined): () => Promise<Picture & { teach?: TeachCard }> {
  if (teach === undefined) return make;
  let last: TeachCard | null = null;
  let reading = false;
  const refresh = () => {
    if (reading) return;
    reading = true;
    teach.card(new Date()).then(
      (card) => {
        last = card;
        reading = false;
      },
      () => {
        reading = false;
      },
    );
  };
  return async () => {
    refresh();
    const picture = await make();
    const card = last;
    if (card === null || picture.mode === "guest") return picture;
    const age = Date.now() - Date.parse(card.at);
    return age <= cardHours * 3_600_000 ? { ...picture, teach: card } : picture;
  };
}
