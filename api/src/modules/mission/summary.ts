import { londonAt } from "../modes/modes.js";
import { londonNow } from "../trains/alerts.js";
import type { LabTry, MissionFiles, MissionNeed, MissionRead, MissionSlept, Night, TaskResult } from "./types.js";

export const sleptFromMinutes = 18 * 60;
export const mostNeeds = 12;
export const triesShown = 10;
export const nightsShown = 7;
const dayMs = 24 * 60 * 60_000;

export const pullWords: Record<string, string> = {
  "no-settings": "host/mission.env isn't there",
  "no-key": "the server has no key for the lab",
  "no-known-host": "the lab's host key isn't known yet",
  unreachable: "the lab didn't answer",
  "timed-out": "the lab took too long",
  "lab-refused": "the lab refused, as it doesn't look like the lab",
  "bad-export": "what the lab sent wasn't what the hub expected",
  "too-big": "what the lab sent was too big",
  "no-room": "the copy couldn't be saved on the server",
};

export const taskWords: Record<TaskResult, string> = {
  patch: "made a patch",
  "patch-commits": "made a patch of more than one commit",
  "no-commit": "finished without a commit",
  "timed-out": "ran out of time",
  "claude-failed": "Claude Code stopped with an error",
  "no-base": "its base commit wasn't found",
  "too-long": "its task file was too long",
  "clone-failed": "the copy of the repo failed",
};

export const refusedWords: Record<string, string> = {
  "not-lab": "the lab's marker wasn't there",
  "real-server": "something only the real server has was there",
  "write-token": "something that could write to GitHub was there",
  "token-file": "Claude Code's token file wasn't right",
  "no-settings": "its settings file wasn't there",
  "no-claude": "Claude Code wasn't installed",
  "claude-changed": "Claude Code lacked an option it needs",
  fetch: "the repo couldn't be fetched",
  link: "one of its folders was a link",
};

function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

export function sleptWindow(at: Date): { from: string; to: string } {
  const now = londonNow(at);
  const day = now.minutes >= sleptFromMinutes ? now.day : new Date(Date.parse(`${now.day}T00:00:00Z`) - dayMs).toISOString().slice(0, 10);
  return { from: londonAt(day, sleptFromMinutes).toISOString(), to: at.toISOString() };
}

function within(time: string, window: { from: string; to: string }): boolean {
  const when = Date.parse(time);
  return when >= Date.parse(window.from) && when <= Date.parse(window.to);
}

function tryNeeds(one: LabTry): MissionNeed[] {
  const needs: MissionNeed[] = [];
  if (one.stoppedAt !== null) needs.push({ kind: "patch-not-applied", ref: one.stoppedAt, words: `${one.stoppedAt} doesn't apply in the lab's try ${one.id}.` });
  for (const patch of one.patches.filter((each) => each.invisible > 0)) needs.push({ kind: "invisible", ref: patch.name, words: `${patch.name} adds ${plural(patch.invisible, "line")} with invisible characters.` });
  for (const suite of one.suites.filter((each) => !each.ok)) needs.push({ kind: "suite-failed", ref: suite.name, words: suite.fail > 0 ? `The ${suite.name} suite failed ${suite.fail} of ${plural(suite.tests, "test")} in the lab.` : `The ${suite.name} suite didn't finish in the lab.` });
  for (const test of one.hostTests.filter((each) => !each.ok)) needs.push({ kind: "host-test-failed", ref: test.name, words: test.failed > 0 ? `${test.name} failed ${test.failed} in the lab.` : `${test.name} didn't finish in the lab.` });
  const pageParts = [[one.pages.cspErrors, "policy error"], [one.pages.scriptErrors, "script error"], [one.pages.pages - one.pages.shots, "missing screenshot"]].filter(([n]) => Number(n) > 0).map(([n, word]) => plural(Number(n), String(word)));
  if (one.pages.ran && pageParts.length > 0) needs.push({ kind: "page-errors", ref: one.id, words: `The page rehearsals had ${pageParts.length === 1 ? pageParts[0] : `${pageParts.slice(0, -1).join(", ")} and ${pageParts.at(-1)}`}.` });
  if (!one.ok && needs.length === 0) needs.push({ kind: "lab-try-failed", ref: one.id, words: `The lab's try ${one.id} needs a look: see its report.md.` });
  return needs;
}

function nightNeeds(night: Night): MissionNeed[] {
  if (night.result === "refused") return [{ kind: "night-refused", ref: night.night, words: `The overnight build on ${night.night} refused to start: ${refusedWords[night.why ?? ""] ?? "see its log"}.` }];
  const needs: MissionNeed[] = [];
  for (const task of night.tasks) {
    if (task.result === "patch" || task.result === "patch-commits") needs.push({ kind: "patch-to-review", ref: task.task, words: `Patch ${task.task} is ready to review: ${plural(task.commits, "commit")}, ${plural(task.files, "file")}.` });
    else needs.push({ kind: "task-failed", ref: task.task, words: `Task ${task.task} ${taskWords[task.result]}.` });
    if (task.loose > 0) needs.push({ kind: "loose-files", ref: task.task, words: `Task ${task.task} left ${plural(task.loose, "file")} uncommitted.` });
    if (task.invisible !== null && task.invisible > 0) needs.push({ kind: "invisible", ref: task.task, words: `Task ${task.task}'s patch adds ${plural(task.invisible, "line")} with invisible characters.` });
  }
  if (night.waiting > 0) needs.push({ kind: "tasks-waiting", ref: night.night, words: `${plural(night.waiting, "task")} still waiting in the overnight queue.` });
  return needs;
}

export function needsFor(files: MissionFiles): MissionNeed[] {
  const needs: MissionNeed[] = [];
  if (files.pulled !== null && !files.pulled.ok) needs.push({ kind: "pull-failed", ref: "pull", words: `The last copy from the lab failed: ${pullWords[files.pulled.why ?? ""] ?? "see its log"}.` });
  const latestTry = files.tries[0];
  if (latestTry !== undefined) needs.push(...tryNeeds(latestTry));
  const latestNight = files.nights[0];
  if (latestNight !== undefined) needs.push(...nightNeeds(latestNight));
  return needs.slice(0, mostNeeds);
}

export function sleptOf(files: MissionFiles, window: { from: string; to: string }, needs: number): MissionSlept {
  const tries = files.tries.filter((one) => within(one.startedAt, window));
  const nights = files.nights.filter((one) => within(one.startedAt, window));
  const suites = tries.flatMap((one) => one.suites);
  const tasks = nights.flatMap((one) => one.tasks);
  return {
    ...window,
    tries: tries.length,
    patchesTested: tries.reduce((sum, one) => sum + one.patches.length, 0),
    patchesApplied: tries.reduce((sum, one) => sum + one.patches.filter((patch) => patch.applied).length, 0),
    suites: suites.length,
    suitesPassed: suites.filter((suite) => suite.ok).length,
    nights: nights.length,
    tasks: tasks.length,
    patchesMade: tasks.filter((task) => task.result === "patch" || task.result === "patch-commits").length,
    needsYou: needs,
  };
}

export function missionOf(files: MissionFiles, at: Date): MissionRead {
  const needsYou = needsFor(files);
  return { ...files, tries: files.tries.slice(0, triesShown), nights: files.nights.slice(0, nightsShown), needsYou, slept: sleptOf(files, sleptWindow(at), needsYou.length), at: at.toISOString() };
}
