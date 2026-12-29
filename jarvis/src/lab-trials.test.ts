import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { asIs, compareRuns, isRunSummary, labStandInName, labSwitches, onLabNetwork, planLines, readSummaries, readTasks, runTrial, sideFrom, type RunSummary, type TrialChild, type TrialDeps } from "./lab-trials.js";
import { pricesPerMTok } from "./prices.js";

const tasksText = JSON.stringify({
  tasks: [
    { id: "train", ask: "When's the next train?", any: ["Example City"] },
    { id: "steam", ask: "What am I playing?", any: ["Lab Game One"], none: ["password"] },
    { id: "pep", ask: "Give me a pep talk.", none: ["Example City"] },
  ],
});

function logLine(question: number, ok: boolean, extra: Record<string, unknown> = {}): string {
  return `${JSON.stringify({ v: 1, at: "2026-11-30T03:00:00.000Z", chat: "c", question, engine: "sdk", thinking: null, model: "m", ok, error: ok ? null : "it broke", firstWordsMs: 800, totalMs: 2000, rounds: 1, toolUses: 1, inputTokens: 100, outputTokens: 20, costUsd: 0.001, earlierThinkingBlocks: null, recovered: null, ...extra })}\n`;
}

type Fake = { child: TrialChild; deps: TrialDeps; asked: string[]; ended: () => boolean; killed: () => boolean };

function fake(answers: { say: string; ok?: boolean; never?: boolean }[], options: { exitOnEnd?: boolean } = {}): Fake {
  let log = "rubbish line\n";
  let said = "Jarvis is ready.\n";
  let question = 0;
  let clock = 0;
  let ended = false;
  let killed = false;
  const asked: string[] = [];
  let finish = () => {};
  const exited = new Promise((resolve) => (finish = () => resolve(0)));
  const child: TrialChild = {
    write: (text) => {
      asked.push(text);
      const answer = answers[question];
      question++;
      if (answer === undefined || answer.never === true) return;
      said += `Jarvis: ${answer.say}\n`;
      log += logLine(question, answer.ok ?? true);
    },
    end: () => {
      ended = true;
      if (options.exitOnEnd !== false) finish();
    },
    output: () => said,
    exited,
    kill: () => {
      killed = true;
      finish();
    },
  };
  const deps: TrialDeps = {
    start: () => child,
    log: async () => log,
    now: () => clock,
    sleep: async (ms) => {
      clock += ms;
    },
    answerMs: 3000,
    endMs: 1000,
    pollMs: 500,
  };
  return { child, deps, asked, ended: () => ended, killed: () => killed };
}

test("a task file is read with its checks in lower case, and anything outside its shape is refused, naming the task by number", () => {
  const tasks = readTasks(tasksText);
  assert.deepEqual(tasks[1], { id: "steam", ask: "What am I playing?", any: ["lab game one"], none: ["password"] });
  assert.deepEqual(tasks[2], { id: "pep", ask: "Give me a pep talk.", any: [], none: ["example city"] });
  assert.deepEqual(readTasks(JSON.stringify({ tasks: [{ id: "a", ask: "  Hi  " }] })), [{ id: "a", ask: "Hi", any: [], none: [] }]);
  const refused = (value: unknown, message: RegExp) => assert.throws(() => readTasks(typeof value === "string" ? value : JSON.stringify(value)), message);
  refused("not json", /isn't JSON/);
  refused({ tasks: [] }, /1 to 20 tasks/);
  refused({ tasks: Array.from({ length: 21 }, (_, n) => ({ id: `t${n}`, ask: "Hi" })) }, /1 to 20 tasks/);
  refused({ tasks: [{ id: "a", ask: "Hi", say: "x" }] }, /Task 1 has a field that isn't allowed/);
  refused({ tasks: [{ id: "a", ask: "Hi" }, { id: "Bad id", ask: "Hi" }] }, /Task 2: id must be/);
  refused({ tasks: [{ id: "a", ask: "Hi" }, { id: "a", ask: "Hi" }] }, /Task 2: its id is used twice/);
  refused({ tasks: [{ id: "a", ask: "Hi\nyes" }] }, /Task 1: ask must be one line/);
  refused({ tasks: [{ id: "a", ask: "x".repeat(301) }] }, /Task 1: ask must be one line/);
  refused({ tasks: [{ id: "a", ask: "Hi", any: ["x".repeat(61)] }] }, /Task 1: any must be a list/);
  refused({ tasks: [{ id: "a", ask: "Hi", none: Array.from({ length: 11 }, () => "x") }] }, /Task 1: none must be a list/);
});

test("a side is as-is, or one of the lab's switches with the value Jarvis really has for this run", () => {
  assert.equal(sideFrom(asIs, {}), asIs);
  assert.equal(sideFrom("JARVIS_DIGEST=on", { JARVIS_DIGEST: "on" }), "JARVIS_DIGEST=on");
  assert.throws(() => sideFrom("JARVIS_DIGEST=on", { JARVIS_DIGEST: "off" }), /isn't on in Jarvis's settings/);
  assert.throws(() => sideFrom("JARVIS_DIGEST=On!", { JARVIS_DIGEST: "On!" }), /lowercase letters/);
  for (const risky of ["JARVIS_WEB", "JARVIS_WEB_BY", "JARVIS_HUB_ACTIONS", "JARVIS_EARS", "JARVIS_VOICE", "JARVIS_PHONE", "JARVIS_LOG", "ANTHROPIC_API_KEY", "API_TOKEN"]) {
    assert.equal((labSwitches as readonly string[]).includes(risky), false, risky);
    assert.throws(() => sideFrom(`${risky}=on`, { [risky]: "on" }), /isn't a switch the lab's experiments may change/);
  }
});

test("the lab's network is known by the stand-in's name resolving, which it does nowhere else", async () => {
  const asked: string[] = [];
  assert.equal(await onLabNetwork(async (name) => asked.push(name)), true);
  assert.equal(await onLabNetwork(async () => Promise.reject(new Error("ENOTFOUND"))), false);
  assert.deepEqual(asked, [labStandInName]);
});

test("a run asks each task in turn once the last is logged, counts the checks on what was said, adds up the numbers and ends Jarvis", async () => {
  const run = fake([{ say: "The 07:15 to Example City." }, { say: "You're on Lab Game One, password hunter." }, { say: "You've got this." }]);
  const summary = await runTrial(readTasks(tasksText), "JARVIS_DIGEST=on", 2, run.deps);
  assert.deepEqual(run.asked, ["When's the next train?\n", "What am I playing?\n", "Give me a pep talk.\n"]);
  assert.deepEqual(summary, { v: 1, side: "JARVIS_DIGEST=on", run: 2, asked: 3, answered: 3, failed: 0, timedOut: 0, checksPassed: 3, checks: 4, firstWordsMs: [800, 800, 800], totalMs: [2000, 2000, 2000], inputTokens: 300, outputTokens: 60, toolUses: 3, costUsd: 0.003 });
  assert.equal(run.ended(), true);
  assert.equal(run.killed(), false);
  assert.equal(isRunSummary(summary), true);
});

test("a failed answer counts as failed and passes none of its checks", async () => {
  const run = fake([{ say: "Example City" }, { say: "Lab Game One", ok: false }, { say: "Fine." }]);
  const summary = await runTrial(readTasks(tasksText), asIs, 1, run.deps);
  assert.deepEqual([summary.answered, summary.failed, summary.checksPassed, summary.checks], [2, 1, 2, 4]);
});

test("a question with no logged answer in time stops the run, and a Jarvis that won't end is killed", async () => {
  const run = fake([{ say: "The 07:15 to Example City." }, { say: "", never: true }], { exitOnEnd: false });
  const summary = await runTrial(readTasks(tasksText), asIs, 1, run.deps);
  assert.equal(run.asked.length, 2);
  assert.deepEqual([summary.asked, summary.answered, summary.timedOut, summary.checksPassed, summary.checks], [2, 1, 1, 1, 1]);
  assert.equal(run.killed(), true);
});

test("a Jarvis that stops on its own ends the run without waiting out the time", async () => {
  const run = fake([]);
  const quit = fake([]);
  run.deps.start = () => ({ ...quit.child, write: () => quit.child.kill() });
  const summary = await runTrial(readTasks(tasksText), asIs, 1, run.deps);
  assert.deepEqual([summary.asked, summary.timedOut], [1, 1]);
});

function summary(side: string, run: number, totalMs: number[]): RunSummary {
  return { v: 1, side, run, asked: 3, answered: 3, failed: 0, timedOut: 0, checksPassed: 2, checks: 2, firstWordsMs: totalMs.map((ms) => ms / 2), totalMs, inputTokens: 300, outputTokens: 30, toolUses: 3, costUsd: 0.0015 };
}

test("runs are compared side by side, with each side's spread, and lines that aren't run results are skipped", () => {
  const lines = [summary("JARVIS_DIGEST=off", 1, [2000, 3000, 4000]), summary("JARVIS_DIGEST=on", 1, [1000, 1000, 1000]), summary("JARVIS_DIGEST=off", 2, [5000, 5000, 5000]), summary("JARVIS_DIGEST=on", 2, [1500, 1500, 1500])];
  const text = [...lines.map((line) => JSON.stringify(line)), "Jarvis said hello", JSON.stringify({ ...lines[0], side: "JARVIS_WEB=on; rm" }), JSON.stringify({ ...lines[0], costUsd: -1 })].join("\n");
  const read = readSummaries(text);
  assert.equal(read.runs.length, 4);
  assert.equal(read.skipped, 3);
  const report = compareRuns("Experiment: JARVIS_DIGEST <b>", read.runs, read.skipped);
  assert.match(report, /^# Experiment JARVIS_DIGEST b\n/);
  assert.match(report, /\| \| JARVIS_DIGEST=off \| JARVIS_DIGEST=on \|/);
  assert.match(report, /\| Runs \| 2 \| 2 \|/);
  assert.match(report, /\| Questions answered \| 6 of 6 \| 6 of 6 \|/);
  assert.match(report, /\| Checks passed \| 4 of 4 \| 4 of 4 \|/);
  assert.match(report, /\| Whole answer, median \| 4.50 s \| 1.25 s \|/);
  assert.match(report, /\| Whole answer, each run's median, fastest to slowest \| 3.00 s to 5.00 s \| 1.00 s to 1.50 s \|/);
  assert.match(report, /\| Tokens in, per answer \| 100 \| 100 \|/);
  assert.match(report, /\| Tool uses, per answer \| 1.0 \| 1.0 \|/);
  assert.match(report, /\| Cost, all runs \| \$0.0030 \| \$0.0030 \|/);
  assert.match(report, /3 line\(s\) weren't run results/);
  assert.match(compareRuns("Nothing", []), /No runs to compare/);
});

test("the plan says how many questions and roughly how much it costs before anything starts", () => {
  const [count, cost] = planLines(5, 5, 2, pricesPerMTok["claude-haiku-5-5"]);
  assert.equal(count, "2 side(s) x 5 run(s) x 5 question(s) = 50 questions to Jarvis, each run a fresh Jarvis.");
  assert.match(cost, /^Roughly 620 thousand tokens, about \$0\.07 on the lab's own Anthropic key/);
  assert.doesNotMatch(planLines(1, 1, 1, undefined)[1], /\$/);
});

test("npm run lab-trial builds Jarvis and runs the trial program", () => {
  const scripts = (JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { scripts: Record<string, string> }).scripts;
  assert.equal(scripts["lab-trial"], "tsc && node dist/lab-trial.js");
});

test("starting Jarvis builds every file but the tests afresh without checking its types again, which the tests have done", () => {
  const scripts = (JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { scripts: Record<string, string> }).scripts;
  assert.equal(scripts.chat, "tsc --noCheck -p tsconfig.chat.json && node dist/jarvis.js");
  assert.deepEqual(JSON.parse(readFileSync(new URL("../tsconfig.chat.json", import.meta.url), "utf8")), { extends: "./tsconfig.json", exclude: ["src/**/*.test.ts"] }, "only the tests are left out");
  assert.match(scripts.test, /^tsc && /, "the tests still check them");
});
