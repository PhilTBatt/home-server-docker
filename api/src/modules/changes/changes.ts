import type { PersonalStore } from "../privacy/stores.js";
import { tidyText } from "../network/network.js";

export const changesMost = 30;
export const changeWordsMost = 160;
export const whyMost = 120;
export const changesKeepMs = 24 * 60 * 60_000;
export const changeIdPattern = /^[0-9a-f]{8}$/;
export const changeWays = ["back", "ask", "none"] as const;

export type ChangeWay = (typeof changeWays)[number];
export type Change = { id: string; at: string; what: string; way: ChangeWay; why: string | null };
export type ChangesView = { told: boolean; running: boolean; changes: Change[] };
export type Changes = { tell(changes: Change[]): void; view(running: boolean, now: number): ChangesView; find(id: string, now: number): Change | null };

const atPattern = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function words(value: unknown, most: number): string | null {
  if (typeof value !== "string" || value.length > most * 4) return null;
  const tidy = tidyText(value, most);
  return tidy === "" ? null : tidy;
}

export function readChanges(body: unknown): Change[] | null {
  if (!isObject(body) || Object.keys(body).join(",") !== "changes" || !Array.isArray(body.changes) || body.changes.length > changesMost) return null;
  const changes: Change[] = [];
  for (const one of body.changes) {
    if (!isObject(one) || Object.keys(one).sort().join(",") !== "at,id,way,what,why") return null;
    const what = words(one.what, changeWordsMost);
    const why = one.why === null ? null : words(one.why, whyMost);
    if (typeof one.id !== "string" || !changeIdPattern.test(one.id) || changes.some((had) => had.id === one.id)) return null;
    if (typeof one.at !== "string" || !atPattern.test(one.at) || !Number.isFinite(Date.parse(one.at))) return null;
    if (what === null || !(changeWays as readonly unknown[]).includes(one.way) || (one.way === "none") !== (why !== null)) return null;
    changes.push({ id: one.id, at: one.at, what, way: one.way as ChangeWay, why });
  }
  return changes;
}

export function createChanges(): Changes {
  let kept: Change[] | null = null;
  const fresh = (now: number) => (kept ?? []).filter((one) => now - Date.parse(one.at) < changesKeepMs);
  return {
    tell(changes) {
      kept = changes;
    },
    view: (running, now) => ({ told: kept !== null, running, changes: fresh(now).map((one) => ({ ...one })) }),
    find: (id, now) => fresh(now).find((one) => one.id === id) ?? null,
  };
}

export function changesStore(changes: Changes): PersonalStore {
  return {
    id: "jarvis-changes",
    title: "What Jarvis changed",
    holds: "The last things he changed for you and how to put each back: what it was, in a few words (a reminder's, a list line's or a song's name), and when. He keeps it in his own folder, and the hub has a copy in memory for the phone's list",
    kept: "A day",
    place: "jarvis",
    async count(now) {
      const held = changes.view(true, now.getTime()).changes;
      return { items: held.length, unit: "changes", bytes: null, oldest: held.at(-1)?.at ?? null };
    },
    noForget: "It goes by itself within a day",
  };
}
