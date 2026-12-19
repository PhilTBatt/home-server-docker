import { randomBytes } from "node:crypto";
import { tidyText } from "../network/network.js";
import { inboxText } from "../inbox/inbox.js";
import type { Change, Changes } from "../changes/changes.js";

export const recentMost = 40;
export const recentSaidMost = 1000;
export const recentAnswerMost = 4000;
export const recentAllMost = 60_000;
export const recentKeepMs = 24 * 60 * 60_000;
export const recentAheadMs = 60_000;
export const recentWheres = ["room", "phone", "typed"] as const;
export const recentMissing = ["outside", "failed"] as const;
export type RecentWhere = (typeof recentWheres)[number];
export type RecentMissing = (typeof recentMissing)[number];
export type Said = { id: string; at: string; where: RecentWhere; said: string; answer: string | null; missing: RecentMissing | null };
export type SaidAsk = Omit<Said, "id">;
export type RecentItem = ({ kind: "said" } & Said) | ({ kind: "did" } & Change);
export type RecentView = { running: boolean; told: boolean; items: RecentItem[] };
export type Recent = {
  add(asked: SaidAsk, now: number): { said: Said; dropped: number } | null;
  view(changes: Changes, running: boolean, now: number): RecentView;
  kept(now: number): { items: number; oldest: string | null };
  clear(): number;
};

const atPattern = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function charsOf(said: Said): number {
  return said.said.length + (said.answer?.length ?? 0);
}

export function readSaid(body: unknown, now: number): SaidAsk | null {
  if (!isObject(body) || Object.keys(body).sort().join(",") !== "answer,at,missing,said,where") return null;
  if (!(recentWheres as readonly unknown[]).includes(body.where)) return null;
  if (body.missing !== null && !(recentMissing as readonly unknown[]).includes(body.missing)) return null;
  if (typeof body.at !== "string" || !atPattern.test(body.at)) return null;
  const at = Date.parse(body.at);
  if (!Number.isFinite(at) || at <= now - recentKeepMs || at > now + recentAheadMs) return null;
  if (typeof body.said !== "string" || body.said.length > recentSaidMost * 4) return null;
  const said = tidyText(body.said, recentSaidMost);
  if (said === "") return null;
  const answer = body.answer === null ? null : inboxText(body.answer);
  if (body.answer !== null && answer === null) return null;
  if ((answer === null) === (body.missing === null)) return null;
  return { at: new Date(Math.min(at, now)).toISOString(), where: body.where as RecentWhere, said, answer, missing: body.missing as RecentMissing | null };
}

export function createRecent(options: { locked?: () => boolean; newId?: () => string } = {}): Recent {
  let kept: Said[] = [];
  const newId = options.newId ?? (() => randomBytes(4).toString("hex"));
  const fresh = (now: number) => {
    if (options.locked?.() === true) kept = [];
    kept = kept.filter((one) => now - Date.parse(one.at) < recentKeepMs);
    return kept;
  };
  return {
    add(asked, now) {
      fresh(now);
      if (options.locked?.() === true) return null;
      let id = newId();
      while (kept.some((one) => one.id === id)) id = newId();
      const said: Said = { id, ...asked };
      const next = [...kept, said].sort((one, other) => Date.parse(one.at) - Date.parse(other.at));
      let dropped = 0;
      while (next.length > recentMost || next.reduce((sum, one) => sum + charsOf(one), 0) > recentAllMost) {
        next.shift();
        dropped++;
      }
      kept = next;
      return { said: { ...said }, dropped };
    },
    view(changes, running, now) {
      const said: RecentItem[] = fresh(now).map((one) => ({ kind: "said", ...one }));
      const view = changes.view(running, now);
      const did: RecentItem[] = view.changes.map((one) => ({ kind: "did", ...one }));
      return { running, told: view.told, items: [...said, ...did].sort((one, other) => Date.parse(one.at) - Date.parse(other.at)) };
    },
    kept(now) {
      const held = fresh(now);
      return { items: held.length, oldest: held[0]?.at ?? null };
    },
    clear() {
      const count = kept.length;
      kept = [];
      return count;
    },
  };
}
