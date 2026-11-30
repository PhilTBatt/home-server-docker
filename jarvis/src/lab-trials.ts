import { readLog } from "./comparison.js";
import type { LogLine } from "./answer-log.js";
import type { Prices } from "./prices.js";
import { seconds, summarise } from "./timing.js";

export const labStandInName = "lab-standin.invalid";
export const labSwitches = ["JARVIS_ENGINE", "JARVIS_THINKING_HISTORY", "JARVIS_LENGTH_HINTS", "JARVIS_HUB_TOOLS", "JARVIS_SESSION_NOTES", "JARVIS_SPOKEN_STYLE", "JARVIS_LIVE_FACTS", "JARVIS_CLOCK", "JARVIS_DIGEST", "JARVIS_INTRO", "JARVIS_PERSONA"] as const;
export const asIs = "as-is";
export const valuePattern = /^[a-z0-9.-]{1,20}$/;
export const taskLimit = 20;
export const askLimit = 300;
export const wordLimit = 10;
export const wordLength = 60;
export const runLimit = 10;
export const answerMs = 180_000;
export const endMs = 30_000;
export const outputLimit = 1_000_000;
export const perQuestion = { input: 12_000, output: 400 };
export const summaryVersion = 1;

export type LabTask = { id: string; ask: string; any: string[]; none: string[] };

export type RunSummary = {
  v: number;
  side: string;
  run: number;
  asked: number;
  answered: number;
  failed: number;
  timedOut: number;
  checksPassed: number;
  checks: number;
  firstWordsMs: number[];
  totalMs: number[];
  inputTokens: number;
  outputTokens: number;
  toolUses: number;
  costUsd: number;
};

export type TrialChild = {
  write(text: string): void;
  end(): void;
  output(): string;
  exited: Promise<unknown>;
  kill(): void;
};

export type TrialDeps = {
  start: () => TrialChild;
  log: () => Promise<string>;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
  answerMs: number;
  endMs: number;
  pollMs: number;
};

const idPattern = /^[a-z0-9-]{1,40}$/;

function words(value: unknown, where: string, field: string): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > wordLimit || !value.every((word) => typeof word === "string" && word.trim() !== "" && word.length <= wordLength)) {
    throw new Error(`${where}: ${field} must be a list of up to ${wordLimit} words or phrases, each up to ${wordLength} characters`);
  }
  return value.map((word: string) => word.trim().toLowerCase());
}

export function readTasks(text: string): LabTask[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("The task file isn't JSON");
  }
  const list = typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) ? (parsed as Record<string, unknown>).tasks : undefined;
  if (!Array.isArray(list) || list.length === 0 || list.length > taskLimit) throw new Error(`The task file needs "tasks", a list of 1 to ${taskLimit} tasks`);
  const seen = new Set<string>();
  return list.map((task: unknown, index) => {
    const where = `Task ${index + 1}`;
    if (typeof task !== "object" || task === null || Array.isArray(task)) throw new Error(`${where} isn't an object`);
    const fields = task as Record<string, unknown>;
    const extra = Object.keys(fields).filter((key) => !["id", "ask", "any", "none"].includes(key));
    if (extra.length > 0) throw new Error(`${where} has a field that isn't allowed: only id, ask, any and none are`);
    if (typeof fields.id !== "string" || !idPattern.test(fields.id)) throw new Error(`${where}: id must be lowercase letters, digits and dashes, 1 to 40 characters`);
    if (seen.has(fields.id)) throw new Error(`${where}: its id is used twice`);
    seen.add(fields.id);
    if (typeof fields.ask !== "string" || fields.ask.trim() === "" || fields.ask.length > askLimit || /[\r\n]/.test(fields.ask)) throw new Error(`${where}: ask must be one line of up to ${askLimit} characters`);
    return { id: fields.id, ask: fields.ask.trim(), any: words(fields.any, where, "any"), none: words(fields.none, where, "none") };
  });
}

export function sideFrom(side: string, env: Record<string, string | undefined>): string {
  if (side === asIs) return side;
  const at = side.indexOf("=");
  const key = at === -1 ? side : side.slice(0, at);
  const value = at === -1 ? "" : side.slice(at + 1);
  if (!(labSwitches as readonly string[]).includes(key)) throw new Error(`${key} isn't a switch the lab's experiments may change`);
  if (!valuePattern.test(value)) throw new Error(`The value for ${key} must be lowercase letters, digits, dots and dashes, 1 to 20 characters`);
  if (env[key] !== value) throw new Error(`${key} isn't ${value} in Jarvis's settings for this run, so the run wouldn't be the side it's named for`);
  return side;
}

export function onLabNetwork(lookup: (name: string) => Promise<unknown>): Promise<boolean> {
  return lookup(labStandInName).then(
    () => true,
    () => false,
  );
}

function questionLines(text: string): LogLine[] {
  return readLog(text).lines;
}

function passes(task: LabTask, said: string): { passed: number; checks: number } {
  const text = said.toLowerCase();
  let passed = 0;
  let checks = 0;
  if (task.any.length > 0) {
    checks++;
    if (task.any.some((word) => text.includes(word))) passed++;
  }
  if (task.none.length > 0) {
    checks++;
    if (!task.none.some((word) => text.includes(word))) passed++;
  }
  return { passed, checks };
}

async function waitForLine(deps: TrialDeps, before: number, gone: () => boolean): Promise<LogLine | null> {
  const until = deps.now() + deps.answerMs;
  for (;;) {
    const lines = questionLines(await deps.log());
    if (lines.length > before) return lines[before];
    if (gone() || deps.now() >= until) return null;
    await deps.sleep(deps.pollMs);
  }
}

export async function runTrial(tasks: LabTask[], side: string, run: number, deps: TrialDeps): Promise<RunSummary> {
  const summary: RunSummary = { v: summaryVersion, side, run, asked: 0, answered: 0, failed: 0, timedOut: 0, checksPassed: 0, checks: 0, firstWordsMs: [], totalMs: [], inputTokens: 0, outputTokens: 0, toolUses: 0, costUsd: 0 };
  const child = deps.start();
  let gone = false;
  void child.exited.then(
    () => (gone = true),
    () => (gone = true),
  );
  try {
    for (const task of tasks) {
      if (gone) break;
      const before = questionLines(await deps.log()).length;
      const from = child.output().length;
      child.write(`${task.ask}\n`);
      summary.asked++;
      const line = await waitForLine(deps, before, () => gone);
      if (line === null) {
        summary.timedOut++;
        break;
      }
      if (line.ok) summary.answered++;
      else summary.failed++;
      const checked = passes(task, child.output().slice(from));
      if (line.ok) summary.checksPassed += checked.passed;
      summary.checks += checked.checks;
      if (line.firstWordsMs !== null) summary.firstWordsMs.push(Math.round(line.firstWordsMs));
      if (line.totalMs !== null) summary.totalMs.push(Math.round(line.totalMs));
      summary.inputTokens += (line.inputTokens ?? 0) + (line.cacheWriteTokens ?? 0) + (line.cacheReadTokens ?? 0);
      summary.outputTokens += line.outputTokens ?? 0;
      summary.toolUses += line.toolUses ?? 0;
      summary.costUsd += line.costUsd ?? 0;
    }
  } finally {
    child.end();
    const ended = await Promise.race([child.exited.then(() => true, () => true), deps.sleep(deps.endMs).then(() => false)]);
    if (!ended) child.kill();
  }
  summary.costUsd = Math.round(summary.costUsd * 1_000_000) / 1_000_000;
  return summary;
}

function isCount(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}

export function isRunSummary(value: unknown): value is RunSummary {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const line = value as Record<string, unknown>;
  return (
    line.v === summaryVersion &&
    typeof line.side === "string" &&
    (line.side === asIs || /^JARVIS_[A-Z_]+=[a-z0-9.-]{1,20}$/.test(line.side)) &&
    Number.isSafeInteger(line.run) &&
    (line.run as number) >= 1 &&
    ["asked", "answered", "failed", "timedOut", "checksPassed", "checks", "inputTokens", "outputTokens", "toolUses"].every((field) => isCount(line[field])) &&
    ["firstWordsMs", "totalMs"].every((field) => Array.isArray(line[field]) && (line[field] as unknown[]).every(isCount)) &&
    typeof line.costUsd === "number" &&
    Number.isFinite(line.costUsd) &&
    line.costUsd >= 0
  );
}

export function readSummaries(text: string): { runs: RunSummary[]; skipped: number } {
  const runs: RunSummary[] = [];
  let skipped = 0;
  for (const raw of text.split("\n")) {
    if (raw.trim() === "") continue;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (isRunSummary(parsed)) runs.push(parsed);
      else skipped++;
    } catch {
      skipped++;
    }
  }
  return { runs, skipped };
}

function median(values: number[]): string {
  const summary = summarise(values);
  return summary === null ? "no data" : seconds(summary.median);
}

function spread(runs: RunSummary[]): string {
  const medians = runs.flatMap((run) => {
    const summary = summarise(run.totalMs);
    return summary === null ? [] : [summary.median];
  });
  const summary = summarise(medians);
  return summary === null ? "no data" : `${seconds(summary.min)} to ${seconds(summary.max)}`;
}

function each(total: number, count: number): string {
  return count === 0 ? "no data" : String(Math.round(total / count));
}

export function compareRuns(title: string, runs: RunSummary[], skipped = 0): string {
  const sides = [...new Set(runs.map((run) => run.side))];
  const of = (side: string) => runs.filter((run) => run.side === side);
  const sum = (list: RunSummary[], field: "asked" | "answered" | "failed" | "timedOut" | "checksPassed" | "checks" | "inputTokens" | "outputTokens" | "toolUses") => list.reduce((total, run) => total + run[field], 0);
  const rows: [string, (list: RunSummary[]) => string][] = [
    ["Runs", (list) => String(list.length)],
    ["Questions answered", (list) => `${sum(list, "answered")} of ${sum(list, "asked")}`],
    ["Failed or timed out", (list) => `${sum(list, "failed")} failed, ${sum(list, "timedOut")} timed out`],
    ["Checks passed", (list) => `${sum(list, "checksPassed")} of ${sum(list, "checks")}`],
    ["First words, median", (list) => median(list.flatMap((run) => run.firstWordsMs))],
    ["Whole answer, median", (list) => median(list.flatMap((run) => run.totalMs))],
    ["Whole answer, each run's median, fastest to slowest", spread],
    ["Tokens in, per answer", (list) => each(sum(list, "inputTokens"), sum(list, "answered") + sum(list, "failed"))],
    ["Tokens out, per answer", (list) => each(sum(list, "outputTokens"), sum(list, "answered") + sum(list, "failed"))],
    ["Tool uses, per answer", (list) => (sum(list, "answered") + sum(list, "failed") === 0 ? "no data" : (sum(list, "toolUses") / (sum(list, "answered") + sum(list, "failed"))).toFixed(1))],
    ["Cost, all runs", (list) => `$${list.reduce((total, run) => total + run.costUsd, 0).toFixed(4)}`],
  ];
  const out = [`# ${title.replace(/[^A-Za-z0-9_=. -]/g, "").slice(0, 80) || "Lab runs"}`, ""];
  if (sides.length === 0) return [...out, "No runs to compare.", ...(skipped > 0 ? ["", `${skipped} line(s) weren't run results and were skipped.`] : []), ""].join("\n");
  out.push(`| | ${sides.join(" | ")} |`, `|---|${sides.map(() => "---").join("|")}|`);
  for (const [label, show] of rows) out.push(`| ${label} | ${sides.map((side) => show(of(side))).join(" | ")} |`);
  out.push("", "A difference smaller than the gap between a side's fastest and slowest run is likely noise. Checks look for the task file's words in what Jarvis said; the words themselves aren't kept.");
  if (skipped > 0) out.push("", `${skipped} line(s) weren't run results and were skipped.`);
  out.push("");
  return out.join("\n");
}

export function planLines(tasks: number, runs: number, sides: number, prices: Prices | undefined): string[] {
  const questions = tasks * runs * sides;
  const tokens = questions * (perQuestion.input + perQuestion.output);
  const cost = prices === undefined ? null : (questions * (perQuestion.input * prices.input + perQuestion.output * prices.output)) / 1_000_000;
  return [
    `${sides} side(s) x ${runs} run(s) x ${tasks} question(s) = ${questions} questions to Jarvis, each run a fresh Jarvis.`,
    `Roughly ${Math.round(tokens / 1000)} thousand tokens${cost === null ? "" : `, about $${cost.toFixed(2)}`} on the lab's own Anthropic key (an estimate of ${perQuestion.input / 1000} thousand tokens in and ${perQuestion.output} out per question; the real numbers are in the report).`,
  ];
}
