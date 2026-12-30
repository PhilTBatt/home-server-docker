import type { ConnectionStatus } from "./status.js";

export const internetWindowMs = 10 * 60_000;
export const slowestLeast = 3;
export const lostLeast = 2;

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
  const recent = status.list.flatMap((one) => status.times(one.id).filter((time) => time.at > now - internetWindowMs && time.at <= now).map((time) => ({ id: one.id, ...time })));
  const lostSince = (id: string, since: number) => {
    const kept = status.kept(id);
    return kept !== null && kept.lastFailedAt !== null && kept.lastFailedAt > since && (kept.why === "unreachable" || kept.why === "slow");
  };
  const ms = middleMs(recent.map((time) => time.ms));
  if (ms !== null) {
    const newest = Math.max(...recent.map((time) => time.at));
    const lost = [...new Set(recent.map((time) => time.id))].filter((id) => lostSince(id, newest));
    return lost.length >= lostLeast && lost.some((id) => status.kept(id)?.why === "unreachable") ? { state: "silent", ms: null } : { state: "answering", ms };
  }
  return status.list.some((one) => lostSince(one.id, now - internetWindowMs)) ? { state: "silent", ms: null } : { state: "idle", ms: null };
}

export function secondsWords(ms: number): string {
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;
}

export function internetWords(answer: InternetAnswer): string {
  if (answer.state === "answering") return `answering, ${secondsWords(answer.ms)}`;
  return answer.state === "silent" ? "not answering" : "not asked lately";
}
