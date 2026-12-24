import { mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import { dayAfter } from "../rtt/clock.js";
import { londonNow } from "../trains/alerts.js";

export type Score = { day: string; us: number; them: number; at: string };
export type ScoresView = { today: string; most: number; last: Score | null; games: Score[]; won: number; drawn: number; lost: number };
export type ScoresNote = (facts: Record<string, string | number | boolean>, line: string) => void;
export type FiveASide = {
  view(now: Date): Promise<ScoresView>;
  note(score: { us: number; them: number; day: string }, now: Date): Promise<{ score: Score; changed: boolean }>;
  on(day: string): Promise<Score | null>;
  before(day: string): Promise<Score | null>;
  forget(): Promise<number>;
  kept(): Promise<{ items: number; oldest: string | null }>;
};

export const scoresFile = "/data/five-a-side.json";
export const mostScores = 200;
export const mostGoals = 50;
export const scoresShown = 20;
export const daysBack = 14;
export const scoresFileMostBytes = 64 * 1024;
export const lateUntilMinutes = 4 * 60;
export const scoresCouldNotRead = "the five-a-side scores' file couldn't be read";

const atPattern = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isGoals(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= mostGoals;
}

export function isDay(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d\d-\d\d$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
}

export function playedDay(now: Date): string {
  const { day, minutes } = londonNow(now);
  return minutes < lateUntilMinutes ? dayAfter(day, -1) : day;
}

export function dayAllowed(day: string, now: Date): boolean {
  const today = londonNow(now).day;
  return day <= today && day >= dayAfter(today, -daysBack);
}

export function resultOf(score: Pick<Score, "us" | "them">): "won" | "lost" | "drew" {
  return score.us > score.them ? "won" : score.us < score.them ? "lost" : "drew";
}

export function scoreWords(score: Pick<Score, "us" | "them">): string {
  return `${resultOf(score)} ${score.us}\u2013${score.them}`;
}

export function lastRow(score: Score | null, now: Date): [string, string] | null {
  if (score === null) return null;
  const today = londonNow(now).day;
  const lately = score.day >= dayAfter(today, -10) && score.day <= dayAfter(today, -4);
  return [lately ? "Last week" : "Last time", scoreWords(score)];
}

export function readScore(value: unknown): Score | null {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "at,day,them,us") return null;
  if (!isDay(value.day) || !isGoals(value.us) || !isGoals(value.them)) return null;
  if (typeof value.at !== "string" || !atPattern.test(value.at) || !Number.isFinite(Date.parse(value.at))) return null;
  return { day: value.day, us: value.us, them: value.them, at: value.at };
}

export function readScoresFile(text: string): Score[] | null {
  if (Buffer.byteLength(text) > scoresFileMostBytes) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(value) || Object.keys(value).join(",") !== "games" || !Array.isArray(value.games) || value.games.length > mostScores) return null;
  const games: Score[] = [];
  for (const one of value.games) {
    const score = readScore(one);
    if (score === null || games.some((other) => other.day === score.day)) return null;
    games.push(score);
  }
  return games.sort((a, b) => (a.day < b.day ? 1 : -1));
}

export function createFiveASide(options: { file?: string; note?: ScoresNote; save?: (file: string, text: string) => Promise<void>; read?: (file: string) => Promise<string> } = {}): FiveASide {
  const file = options.file ?? scoresFile;
  const save =
    options.save ??
    (async (path: string, text: string) => {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await saveAtomically(path, text);
    });
  const read = options.read ?? ((path: string) => readFile(path, "utf8"));
  let held: Score[] | null = null;
  let told = false;
  let queue: Promise<unknown> = Promise.resolve();
  const write = (games: Score[]) => save(file, `${JSON.stringify({ games })}\n`);
  const loaded = async (): Promise<Score[]> => {
    if (held !== null) return held;
    let text: string | null = null;
    try {
      text = await read(file);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        if (!told) options.note?.({ event: "unreadable" }, "the five-a-side scores couldn't be read, so none are shown or noted until they can be");
        told = true;
        throw new Error(scoresCouldNotRead);
      }
    }
    const games = text === null ? [] : readScoresFile(text);
    if (games === null) {
      if (!told) options.note?.({ event: "bad file" }, "the five-a-side scores' file wasn't the right shape, so none are shown or noted until it's put right");
      told = true;
      throw new Error(scoresCouldNotRead);
    }
    told = false;
    held = games;
    return held;
  };
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };
  return {
    view: (now) =>
      inTurn(async () => {
        const games = await loaded();
        const many = (result: ReturnType<typeof resultOf>) => games.filter((score) => resultOf(score) === result).length;
        return { today: londonNow(now).day, most: mostScores, last: games[0] ?? null, games: games.slice(0, scoresShown), won: many("won"), drawn: many("drew"), lost: many("lost") };
      }),
    note: ({ us, them, day }, now) =>
      inTurn(async () => {
        const before = await loaded();
        const same = before.find((score) => score.day === day);
        if (same !== undefined && same.us === us && same.them === them) return { score: same, changed: false };
        const score: Score = { day, us, them, at: now.toISOString() };
        const games = [score, ...before.filter((one) => one.day !== day)].sort((a, b) => (a.day < b.day ? 1 : -1)).slice(0, mostScores);
        await write(games);
        held = games;
        options.note?.({ event: same === undefined ? "noted" : "corrected", games: games.length }, "a five-a-side score was noted");
        return { score, changed: true };
      }),
    on: (day) => inTurn(async () => (await loaded()).find((score) => score.day === day) ?? null),
    before: (day) => inTurn(async () => (await loaded()).find((score) => score.day < day) ?? null),
    forget: () =>
      inTurn(async () => {
        const gone = await loaded().then((games) => games.length, () => null);
        await write([]);
        held = [];
        told = false;
        options.note?.({ event: "forgotten", gone: gone ?? "unknown" }, "the five-a-side scores were forgotten");
        return gone ?? 0;
      }),
    kept: () =>
      inTurn(async () => {
        const games = await loaded();
        return { items: games.length, oldest: games.map((score) => score.at).sort()[0] ?? null };
      }),
  };
}
