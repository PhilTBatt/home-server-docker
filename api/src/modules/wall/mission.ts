import type { MissionNeed, MissionRead, MissionSlept, NeedKind, TaskResult } from "../mission/types.js";

export const wallNeeds = 6;
export const wallTries = 5;
export const wallSuites = 8;
export const wallTasks = 6;

export type MissionTryShown = { id: string; startedAt: string; ok: boolean; base: string; head: string; stoppedAt: string | null; patches: number; applied: number; suites: { name: string; ok: boolean; pass: number; tests: number }[]; pages: { ran: boolean; pages: number; errors: number } };
export type MissionNightShown = { night: string; result: "ran" | "refused"; tasks: { task: string; result: TaskResult }[]; waiting: number };
export type MissionPage = {
  kind: "mission";
  guest: boolean;
  source: { state: "ok" | "empty" | "failed"; why: string | null };
  pulled: { at: string; ok: boolean } | null;
  slept: MissionSlept;
  needsYou: { kind: NeedKind; words: string }[];
  moreNeeds: number;
  latest: MissionTryShown | null;
  tries: { id: string; startedAt: string; ok: boolean; patches: number }[];
  night: MissionNightShown | null;
  at: string;
};

function needShown(need: MissionNeed): { kind: NeedKind; words: string } {
  return { kind: need.kind, words: need.words };
}

export function missionPage(read: MissionRead, guest: boolean): MissionPage {
  const slept = guest ? { ...read.slept, tries: 0, patchesTested: 0, patchesApplied: 0, suites: 0, suitesPassed: 0, nights: 0, tasks: 0, patchesMade: 0, needsYou: 0 } : read.slept;
  const first = guest ? undefined : read.tries[0];
  const night = guest ? undefined : read.nights[0];
  return {
    kind: "mission",
    guest,
    source: read.source,
    pulled: read.pulled === null || guest ? null : { at: read.pulled.at, ok: read.pulled.ok },
    slept,
    needsYou: guest ? [] : read.needsYou.slice(0, wallNeeds).map(needShown),
    moreNeeds: guest ? 0 : Math.max(0, read.needsYou.length - wallNeeds),
    latest:
      first === undefined
        ? null
        : {
            id: first.id,
            startedAt: first.startedAt,
            ok: first.ok,
            base: first.base,
            head: first.head,
            stoppedAt: first.stoppedAt,
            patches: first.patches.length,
            applied: first.patches.filter((patch) => patch.applied).length,
            suites: first.suites.slice(0, wallSuites).map((suite) => ({ name: suite.name, ok: suite.ok, pass: suite.pass, tests: suite.tests })),
            pages: { ran: first.pages.ran, pages: first.pages.pages, errors: first.pages.cspErrors + first.pages.scriptErrors },
          },
    tries: guest ? [] : read.tries.slice(0, wallTries).map((one) => ({ id: one.id, startedAt: one.startedAt, ok: one.ok, patches: one.patches.length })),
    night: night === undefined ? null : { night: night.night, result: night.result, tasks: night.tasks.slice(0, wallTasks).map((task) => ({ task: task.task, result: task.result })), waiting: night.waiting },
    at: read.at,
  };
}
