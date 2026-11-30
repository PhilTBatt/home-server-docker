export const stageIds = ["wake", "recording", "whisper", "claude", "sentence", "kokoro", "playback"] as const;
export type StageId = (typeof stageIds)[number];
export type TimedAnswer = { at: string } & Record<StageId, number | null>;
export type StageAverage = { id: StageId; ms: number | null; count: number };
export type TimingsAverages = { answers: number; stages: StageAverage[]; wait: { ms: number | null; count: number } };
export type TimingsView = { answers: TimedAnswer[]; averages: TimingsAverages; toldAt: string | null; stale: boolean };
export type TimingsSummary = { averages: TimingsAverages; ageMs: number; stale: boolean };

export const mostAnswers = 20;
export const mostStageMs = 600_000;
export const staleMs = 15 * 60_000;
export const timingsBodyLimit = 8 * 1024;
export const timingsShape = `Send {"answers": [...]} with at most ${mostAnswers} answers, oldest first, each {"at", ${stageIds.map((id) => `"${id}"`).join(", ")}}: at an ISO time, and each stage null or whole milliseconds from 0 to ${mostStageMs}`;

const isoPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function keysAre(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const names = Object.keys(value).sort();
  return names.length === keys.length && [...keys].sort().every((key, index) => names[index] === key);
}

function stageMs(value: unknown): number | null | undefined {
  if (value === null) return null;
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= mostStageMs ? value : undefined;
}

function answerOf(value: unknown): TimedAnswer | null {
  if (!isObject(value) || !keysAre(value, ["at", ...stageIds])) return null;
  if (typeof value.at !== "string" || !isoPattern.test(value.at) || Number.isNaN(new Date(value.at).getTime())) return null;
  const answer: TimedAnswer = { at: value.at, wake: null, recording: null, whisper: null, claude: null, sentence: null, kokoro: null, playback: null };
  for (const id of stageIds) {
    const ms = stageMs(value[id]);
    if (ms === undefined) return null;
    answer[id] = ms;
  }
  return answer;
}

export function readTimings(body: unknown): TimedAnswer[] | null {
  if (!isObject(body) || !keysAre(body, ["answers"]) || !Array.isArray(body.answers) || body.answers.length > mostAnswers) return null;
  const answers = body.answers.map(answerOf);
  return answers.every((one) => one !== null) ? (answers as TimedAnswer[]) : null;
}

function mean(values: number[]): number | null {
  return values.length === 0 ? null : Math.round(values.reduce((sum, one) => sum + one, 0) / values.length);
}

export function waitOf(answer: TimedAnswer): number | null {
  const parts = [answer.whisper, answer.claude, answer.sentence, answer.kokoro, answer.playback];
  return parts.every((one) => one !== null) ? (parts as number[]).reduce((sum, one) => sum + one, 0) : null;
}

export function averagesOf(answers: TimedAnswer[]): TimingsAverages {
  const stages = stageIds.map((id) => {
    const values = answers.flatMap((answer) => (answer[id] === null ? [] : [answer[id] as number]));
    return { id, ms: mean(values), count: values.length };
  });
  const waits = answers.flatMap((answer) => {
    const wait = waitOf(answer);
    return wait === null ? [] : [wait];
  });
  return { answers: answers.length, stages, wait: { ms: mean(waits), count: waits.length } };
}

export type Timings = { tell(answers: TimedAnswer[], at: Date): void; view(at: Date): TimingsView; summary(at: Date): TimingsSummary | null };

export function createTimings(): Timings {
  let latest: { answers: TimedAnswer[]; at: Date } | null = null;
  return {
    tell(answers, at) {
      latest = { answers: answers.slice(-mostAnswers), at };
    },
    view(at) {
      if (latest === null) return { answers: [], averages: averagesOf([]), toldAt: null, stale: false };
      return { answers: latest.answers, averages: averagesOf(latest.answers), toldAt: latest.at.toISOString(), stale: at.getTime() - latest.at.getTime() > staleMs };
    },
    summary(at) {
      if (latest === null) return null;
      const ageMs = Math.max(0, at.getTime() - latest.at.getTime());
      return { averages: averagesOf(latest.answers), ageMs, stale: ageMs > staleMs };
    },
  };
}
