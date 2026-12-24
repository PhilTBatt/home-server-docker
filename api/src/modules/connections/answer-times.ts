import type { ConnectionStatus } from "./status.js";

export const internetWindowMs = 10 * 60_000;
export const slowestLeast = 3;

export type SlowestConnection = { id: string; name: string; ms: number };
export type InternetAnswer = { state: "answering"; ms: number } | { state: "silent"; ms: null } | { state: "idle"; ms: null };

export function middleMs(times: readonly number[]): number | null {
  if (times.length === 0) return null;
  const sorted = [...times].sort((a, b) => a - b);
  const half = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[half] : Math.round((sorted[half - 1] + sorted[half]) / 2);
}

export function slowestConnection(status: Pick<ConnectionStatus, "list" | "times">): SlowestConnection | null {
  let slowest: SlowestConnection | null = null;
  for (const one of status.list) {
    const times = status.times(one.id);
    const ms = times.length < slowestLeast ? null : middleMs(times.map((time) => time.ms));
    if (ms !== null && (slowest === null || ms > slowest.ms)) slowest = { id: one.id, name: one.name, ms };
  }
  return slowest;
}

export function internetAnswer(status: Pick<ConnectionStatus, "list" | "times" | "kept">, now: number): InternetAnswer {
  const recent = status.list.flatMap((one) => status.times(one.id).filter((time) => time.at > now - internetWindowMs && time.at <= now).map((time) => time.ms));
  const ms = middleMs(recent);
  if (ms !== null) return { state: "answering", ms };
  const failed = status.list.some((one) => {
    const kept = status.kept(one.id);
    return kept !== null && kept.lastFailedAt !== null && kept.lastFailedAt > now - internetWindowMs && (kept.why === "unreachable" || kept.why === "slow");
  });
  return failed ? { state: "silent", ms: null } : { state: "idle", ms: null };
}

export function secondsWords(ms: number): string {
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;
}

export function internetWords(answer: InternetAnswer): string {
  if (answer.state === "answering") return `answering, ${secondsWords(answer.ms)}`;
  return answer.state === "silent" ? "not answering" : "not asked lately";
}
