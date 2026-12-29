import { mkdir, readFile, rm } from "node:fs/promises";
import { dirname } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import { appLinks } from "../notify/app-links.js";
import type { Notification } from "../notify/notifier.js";
import { intervalsChecked, intervalsNote, upkeepTasks, type UpkeepTask } from "./upkeep-tasks.js";

export type DueState = "fine" | "soon" | "due" | "overdue" | "when needed";
export type TaskKept = { doneAt: string | null; doneHours: number | null; snoozedUntil: string | null; told: boolean };
export type UpkeepFile = { v: 1; since: { at: string; hours: number }; tasks: Record<string, TaskKept> };
export type TaskView = { id: string; title: string; state: DueState; snoozedUntil: string | null; interval: string; guess: boolean; steps: readonly string[]; link: string; doneAt: string | null; doneHours: number | null; hoursSince: number | null; daysSince: number | null; hoursLeft: number | null; daysLeft: number | null };
export type UpkeepView = { at: string; guest?: true; damaged?: true; hoursUnread?: true; hours: number; checked: boolean; note: string; tasks: TaskView[] };
export type UpkeepBrief = { due: string[]; soon: string[] };
export type Upkeep = {
  load(): Promise<void>;
  tick(): void;
  view(): UpkeepView;
  brief(): UpkeepBrief;
  done(id: string): Promise<TaskView | null>;
  snooze(id: string): Promise<TaskView | null>;
  kept(): { items: number; oldest: string | null };
  damaged(): boolean;
  forget(): Promise<void>;
  settled(): Promise<void>;
};
export type UpkeepOptions = { file: string; now: () => number; hours: () => number; hoursKnown?: () => boolean; send?: (notification: Notification) => Promise<void>; log?: (event: string) => void; save?: (file: string, text: string) => Promise<void>; tasks?: readonly UpkeepTask[] };

export const upkeepFileName = "upkeep.json";
export const soonFrom = 0.8;
export const overdueFrom = 1.5;
export const snoozeMs = 7 * 24 * 60 * 60_000;
export const checkEveryMs = 60_000;
export const mostHours = 1_000_000;
const dayMs = 24 * 60 * 60_000;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function time(value: unknown): value is string {
  return typeof value === "string" && value.length <= 30 && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
}

function hoursOk(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= mostHours;
}

export function readUpkeepFile(text: string, ids: readonly string[]): UpkeepFile | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(value) || Object.keys(value).length !== 3 || value.v !== 1 || !isObject(value.since) || !isObject(value.tasks)) return null;
  const since = value.since;
  if (Object.keys(since).length !== 2 || !time(since.at) || !hoursOk(since.hours)) return null;
  const tasks: Record<string, TaskKept> = {};
  for (const [id, one] of Object.entries(value.tasks)) {
    if (!ids.includes(id) || !isObject(one) || Object.keys(one).length !== 4 || typeof one.told !== "boolean") return null;
    if (!(one.doneAt === null || time(one.doneAt)) || !(one.doneHours === null || hoursOk(one.doneHours)) || (one.doneAt === null) !== (one.doneHours === null) || !(one.snoozedUntil === null || time(one.snoozedUntil))) return null;
    tasks[id] = { doneAt: one.doneAt, doneHours: one.doneHours, snoozedUntil: one.snoozedUntil, told: one.told };
  }
  return { v: 1, since: { at: since.at, hours: since.hours }, tasks };
}

export function dueState(task: Pick<UpkeepTask, "everyHours" | "everyDays">, hoursSince: number, daysSince: number): DueState {
  if (task.everyHours === null && task.everyDays === null) return "when needed";
  const used = Math.max(task.everyHours === null ? 0 : hoursSince / task.everyHours, task.everyDays === null ? 0 : daysSince / task.everyDays);
  return used >= overdueFrom ? "overdue" : used >= 1 ? "due" : used >= soonFrom ? "soon" : "fine";
}

export function upkeepNotification(titles: readonly string[]): Notification | null {
  if (titles.length === 0) return null;
  const rest = titles.length - 1;
  return { title: "Printer upkeep", message: `${titles[0]} is due${rest === 0 ? "" : rest === 1 ? ", and one more job" : `, and ${rest} more jobs`}. The steps are on the Workshop page.`, tags: "wrench", click: appLinks.filament };
}

export function createUpkeep(options: UpkeepOptions): Upkeep {
  const now = options.now;
  const save = options.save ?? saveAtomically;
  const tasks = options.tasks ?? upkeepTasks;
  const ids = tasks.map((task) => task.id);
  let kept: UpkeepFile | null = null;
  let loaded = false;
  let bad = false;
  let checkedAt: number | null = null;
  let turn: Promise<unknown> = Promise.resolve();

  function inTurn<T>(work: () => Promise<T>): Promise<T> {
    const next = turn.then(work, work);
    turn = next.catch(() => undefined);
    return next;
  }

  const known = () => options.hoursKnown?.() !== false;

  function hoursNow(): number {
    if (!known()) return Math.max(0, kept?.since.hours ?? 0, ...Object.values(kept?.tasks ?? {}).map((one) => one.doneHours ?? 0));
    const hours = options.hours();
    return hoursOk(hours) ? hours : 0;
  }

  function fresh(): UpkeepFile {
    return { v: 1, since: { at: new Date(now()).toISOString(), hours: hoursNow() }, tasks: {} };
  }

  async function persist(): Promise<boolean> {
    if (kept === null || bad) return false;
    try {
      await mkdir(dirname(options.file), { recursive: true, mode: 0o700 });
      await save(options.file, `${JSON.stringify(kept)}\n`);
      return true;
    } catch {
      options.log?.("not kept");
      return false;
    }
  }

  function viewOf(task: UpkeepTask, file: UpkeepFile, at: number, hours: number): TaskView {
    const one = file.tasks[task.id] ?? { doneAt: null, doneHours: null, snoozedUntil: null, told: false };
    const fromAt = Date.parse(one.doneAt ?? file.since.at);
    const fromHours = one.doneHours ?? file.since.hours;
    const hoursSince = Math.max(0, Math.round((hours - fromHours) * 10) / 10);
    const daysSince = Math.max(0, Math.floor((at - fromAt) / dayMs));
    const snoozed = one.snoozedUntil !== null && Date.parse(one.snoozedUntil) > at ? one.snoozedUntil : null;
    return {
      id: task.id,
      title: task.title,
      state: dueState(task, hoursSince, daysSince),
      snoozedUntil: snoozed,
      interval: task.interval,
      guess: task.guess,
      steps: task.steps,
      link: task.link,
      doneAt: one.doneAt,
      doneHours: one.doneHours,
      hoursSince: task.everyHours === null ? null : hoursSince,
      daysSince: task.everyDays === null ? null : daysSince,
      hoursLeft: task.everyHours === null ? null : Math.round((task.everyHours - hoursSince) * 10) / 10,
      daysLeft: task.everyDays === null ? null : task.everyDays - daysSince,
    };
  }

  function views(): TaskView[] {
    const file = kept ?? fresh();
    const at = now();
    const hours = hoursNow();
    const order: Record<DueState, number> = { overdue: 0, due: 1, soon: 2, fine: 3, "when needed": 4 };
    return tasks.map((task) => viewOf(task, file, at, hours)).sort((a, b) => order[a.state] - order[b.state]);
  }

  async function change(id: string, alter: (one: TaskKept, file: UpkeepFile) => TaskKept): Promise<TaskView | null> {
    return inTurn(async () => {
      const task = tasks.find((one) => one.id === id);
      if (task === undefined || !loaded) return null;
      const file = kept ?? fresh();
      const before = file.tasks[id] ?? { doneAt: null, doneHours: null, snoozedUntil: null, told: false };
      const old = kept;
      kept = { ...file, tasks: { ...file.tasks, [id]: alter(before, file) } };
      if (!(await persist())) {
        kept = old;
        return null;
      }
      return viewOf(task, kept, now(), hoursNow());
    });
  }

  function untell(ids: readonly string[]): Promise<void> {
    return inTurn(async () => {
      if (kept === null) return;
      const late = Object.entries(kept.tasks).filter(([id, one]) => ids.includes(id) && one.told);
      if (late.length === 0) return;
      kept = { ...kept, tasks: { ...kept.tasks, ...Object.fromEntries(late.map(([id, one]) => [id, { ...one, told: false }])) } };
      await persist();
    });
  }

  return {
    async load() {
      await inTurn(async () => {
        let text: string | null = null;
        let unreadable = false;
        try {
          text = await readFile(options.file, "utf8");
        } catch (error) {
          unreadable = (error as NodeJS.ErrnoException).code !== "ENOENT";
        }
        const found = text === null ? null : readUpkeepFile(text, ids);
        bad = unreadable || (text !== null && found === null);
        if (bad) options.log?.("unreadable");
        kept = found ?? fresh();
        loaded = true;
        if (found === null && text === null) await persist();
      });
    },
    tick() {
      const at = now();
      if (!loaded || kept === null || (checkedAt !== null && at - checkedAt < checkEveryMs && at >= checkedAt)) return;
      checkedAt = at;
      const hours = hoursNow();
      if (hours < kept.since.hours || Object.values(kept.tasks).some((one) => one.doneHours !== null && one.doneHours > hours)) {
        const file = kept;
        kept = { ...file, since: { ...file.since, hours: Math.min(file.since.hours, hours) }, tasks: Object.fromEntries(Object.entries(file.tasks).map(([id, one]) => [id, { ...one, doneHours: one.doneHours === null ? null : Math.min(one.doneHours, hours) }])) };
        void inTurn(persist);
      }
      const file = kept;
      const newly = tasks.map((task) => viewOf(task, file, at, hours)).filter((view) => (view.state === "due" || view.state === "overdue") && view.snoozedUntil === null && file.tasks[view.id]?.told !== true);
      if (newly.length === 0) return;
      const next = { ...file.tasks };
      for (const view of newly) next[view.id] = { ...(file.tasks[view.id] ?? { doneAt: null, doneHours: null, snoozedUntil: null }), snoozedUntil: null, told: true };
      kept = { ...file, tasks: next };
      void inTurn(persist);
      const note = upkeepNotification(newly.map((view) => view.title));
      if (note !== null) void options.send?.(note).catch(() => untell(newly.map((view) => view.id)));
    },
    view: () => ({ at: new Date(now()).toISOString(), ...(bad ? { damaged: true as const } : {}), ...(known() ? {} : { hoursUnread: true as const }), hours: hoursNow(), checked: intervalsChecked, note: intervalsNote, tasks: views() }),
    brief() {
      const all = views().filter((view) => view.snoozedUntil === null);
      return { due: all.filter((view) => view.state === "due" || view.state === "overdue").map((view) => view.title), soon: all.filter((view) => view.state === "soon").map((view) => view.title) };
    },
    done: (id) => change(id, () => ({ doneAt: new Date(now()).toISOString(), doneHours: hoursNow(), snoozedUntil: null, told: false })),
    snooze: (id) => change(id, (one) => ({ ...one, snoozedUntil: new Date(now() + snoozeMs).toISOString(), told: false })),
    kept: () => ({ items: kept === null ? 0 : Object.values(kept.tasks).filter((one) => one.doneAt !== null).length, oldest: kept?.since.at ?? null }),
    damaged: () => bad,
    forget: () =>
      inTurn(async () => {
        await rm(options.file, { force: true });
        bad = false;
        kept = fresh();
        checkedAt = null;
        await persist();
      }),
    settled: () => inTurn(async () => undefined),
  };
}
