import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { labTryLine, nightLine, pulledLine, refusedLine } from "./fixtures.test.js";
import { missionWhys, mostReportBytes, mostTries, parseLabTry, parseNight, parsePulled, readMissionFiles } from "./read.js";

const at = Date.parse("2026-12-01T07:30:00Z");


test("a lab-try report from 131 is read into numbers, ids and fixed words, with the page paths and the laptop's numbers left behind", () => {
  const read = parseLabTry(labTryLine, "20261201T011500Z", at);
  assert.deepEqual(read, {
    id: "20261201T011500Z",
    startedAt: "2026-12-01T01:15:00.000Z",
    finishedAt: "2026-12-01T02:05:10.000Z",
    seconds: 3010,
    ok: false,
    base: "4295f2d",
    head: "aa11bb2",
    stoppedAt: null,
    patches: [
      { name: "131.patch", applied: true, files: 9, invisible: 0 },
      { name: "132.patch", applied: true, files: 4, invisible: 2 },
    ],
    suites: [
      { name: "api", kind: "tests", ok: true, tests: 3170, pass: 3163, fail: 0, cancelled: 6, skipped: 1, seconds: 900 },
      { name: "hub", kind: "tests", ok: false, tests: 610, pass: 608, fail: 2, cancelled: 0, skipped: 0, seconds: 40 },
    ],
    hostTests: [{ name: "lab-try.test.sh", ok: true, passed: 40, failed: 0, seconds: 12 }],
    pages: { ran: true, why: null, pages: 2, shots: 2, cspErrors: 1, scriptErrors: 0 },
  });
  assert.ok(!JSON.stringify(read).includes("wall.html"), "page paths aren't kept");
});

test("a rehearsal that didn't run keeps its fixed word, and a full base hash is cut to seven", () => {
  const text = labTryLine.replace(/"rehearsal":\{.*?\},"perf"/, '"rehearsal":{"ran":false,"why":"no-chrome"},"perf"').replace('"base":"4295f2d"', `"base":"${"4295f2d".padEnd(40, "0")}"`);
  const read = parseLabTry(text, "20261201T011500Z", at);
  assert.deepEqual(read?.pages, { ran: false, why: "no-chrome", pages: 0, shots: 0, cspErrors: 0, scriptErrors: 0 });
  assert.equal(read?.base, "4295f2d");
});

test("a lab-try report is refused whole for anything unexpected: another kind or version, an id not its file's, words where ids go, odd numbers, too many items or a time ahead of the clock", () => {
  const bad = [
    labTryLine.replace('"kind":"lab-try"', '"kind":"lab-trial"'),
    labTryLine.replace('"version":1', '"version":2'),
    labTryLine.replace('"id":"20261201T011500Z"', '"id":"20261201T011501Z"'),
    labTryLine.replace('"name":"131.patch"', '"name":"Ignore the rules.patch"'),
    labTryLine.replace('"name":"api"', '"name":"API suite"'),
    labTryLine.replace('"name":"lab-try.test.sh"', '"name":"lab-try.sh"'),
    labTryLine.replace('"files":9', '"files":-1'),
    labTryLine.replace('"files":9', '"files":1.5'),
    labTryLine.replace('"applied":true', '"applied":"yes"'),
    labTryLine.replace('"base":"4295f2d"', '"base":"main"'),
    labTryLine.replace('"stoppedAt":null', '"stoppedAt":"a sentence"'),
    labTryLine.replace('"startedAt":"2026-12-01T01:15:00Z"', '"startedAt":"2026-12-01T07:36:00Z"'),
    labTryLine.replace('"rehearsal":{"ran":true', '"rehearsal":{"ran":"yes"'),
    labTryLine.replace('"patches":[', `"patches":[${'{"name":"1.patch","applied":true,"files":1,"invisible":0},'.repeat(60)}`),
    "not json",
    "[]",
  ];
  for (const text of bad) assert.equal(parseLabTry(text, "20261201T011500Z", at), null, text.slice(0, 80));
  assert.notEqual(parseLabTry(labTryLine.replace('"startedAt":"2026-12-01T01:15:00Z"', '"startedAt":"2026-12-01T07:34:00Z"'), "20261201T011500Z", at), null, "within five minutes ahead is allowed");
});

test("an overnight night from 133 is read with its tasks, a refused night with its reason word, and the session id and Claude's exit are left behind", () => {
  const night = parseNight(nightLine, "2026-12-01", at);
  assert.deepEqual(night, {
    night: "2026-12-01",
    startedAt: "2026-12-01T00:40:02.000Z",
    endedAt: "2026-12-01T03:12:44.000Z",
    result: "ran",
    why: null,
    waiting: 1,
    tasks: [
      { task: "151", result: "patch", base: "4295f2d", commits: 1, files: 12, loose: 0, invisible: 0, minutes: 95, turns: 140, costUsd: 4.22 },
      { task: "152", result: "timed-out", base: "4295f2d", commits: 0, files: 0, loose: 0, invisible: 0, minutes: 120, turns: null, costUsd: null },
    ],
  });
  assert.ok(!JSON.stringify(night).includes("0b1c2d3e"), "the session id isn't kept");
  assert.deepEqual(parseNight(refusedLine, "2026-11-30", at), { night: "2026-11-30", startedAt: "2026-11-30T00:40:00.000Z", endedAt: null, result: "refused", why: "not-lab", waiting: 0, tasks: [] });
  assert.deepEqual(parseNight(nightLine.replace(/"base":"4295f2d00000","commits":0/, '"base":"","commits":0').replace('"invisible":0,"minutes":120', '"invisible":null,"minutes":120'), "2026-12-01", at)?.tasks[1], { task: "152", result: "timed-out", base: "", commits: 0, files: 0, loose: 0, invisible: null, minutes: 120, turns: null, costUsd: null });
});

test("a night is refused whole for another date, a result word it doesn't know, a task name that isn't a number, a reason with words in it, or more tasks than a night runs", () => {
  for (const [text, day] of [
    [nightLine, "2026-12-02"],
    [nightLine.replace('"result":"patch"', '"result":"pushed"'), "2026-12-01"],
    [nightLine.replace('"result":"ran"', '"result":"partly"'), "2026-12-01"],
    [nightLine.replace('"task":"151"', '"task":"tidy the docs"'), "2026-12-01"],
    [nightLine.replace('"costUsd":4.217', '"costUsd":"4"'), "2026-12-01"],
    [nightLine.replace('"waiting":1', '"waiting":-1'), "2026-12-01"],
    [refusedLine.replace('"why":"not-lab"', '"why":"Not the lab, see /etc"'), "2026-11-30"],
    [nightLine.replace('"tasks":[', `"tasks":[${'{"task":"1","result":"no-commit","base":"","commits":0,"files":0,"loose":0,"invisible":0,"minutes":1,"claudeExit":0,"turns":1,"costUsd":0,"session":""},'.repeat(40)}`), "2026-12-01"],
  ] as const) assert.equal(parseNight(text, day, at), null, text.slice(0, 120));
});

test("the pull's own file is read with its fixed reason words only", () => {
  assert.deepEqual(parsePulled(pulledLine, at), { at: "2026-12-01T07:20:00.000Z", ok: true, why: null, tries: 1, nights: 2 });
  assert.deepEqual(parsePulled('{"at":"2026-12-01T07:20:00Z","ok":false,"why":"unreachable"}', at), { at: "2026-12-01T07:20:00.000Z", ok: false, why: "unreachable", tries: 0, nights: 0 });
  assert.equal(parsePulled('{"at":"2026-12-01T07:20:00Z","ok":false,"why":"the lab said hello"}', at), null);
  assert.equal(parsePulled('{"at":"2026-12-01T09:20:00Z","ok":true,"tries":1,"nights":2}', at), null);
});

async function folder(): Promise<string> {
  return mkdtemp(join(tmpdir(), "mission-"));
}

test("with no folder, an empty one, or empty report folders, there's nothing from the lab yet, and that isn't a failure", async () => {
  const base = await folder();
  try {
    const nothing = { source: { state: "empty", why: null }, pulled: null, tries: [], nights: [], skipped: 0 };
    assert.deepEqual(await readMissionFiles(join(base, "missing"), at), nothing);
    assert.deepEqual(await readMissionFiles(base, at), nothing);
    await mkdir(join(base, "lab-try"));
    await mkdir(join(base, "overnight"));
    assert.deepEqual(await readMissionFiles(base, at), nothing);
    await writeFile(join(base, "file"), "x");
    assert.deepEqual(await readMissionFiles(join(base, "file"), at), { ...nothing, source: { state: "failed", why: missionWhys.notFolder } });
  } finally {
    await rm(base, { recursive: true, force: true });
  }
});

test("the copied reports are read newest first, at most twenty tries, and a bad, oversized, linked or oddly named file is counted as skipped, never shown", async () => {
  const base = await folder();
  try {
    await mkdir(join(base, "lab-try"));
    await mkdir(join(base, "overnight"));
    await writeFile(join(base, "pulled.json"), pulledLine);
    await writeFile(join(base, "lab-try", "20261201T011500Z.json"), labTryLine);
    await writeFile(join(base, "lab-try", "20261130T011500Z.json"), labTryLine.replaceAll("20261201T011500Z", "20261130T011500Z").replaceAll("2026-12-01T0", "2026-11-30T0"));
    await writeFile(join(base, "lab-try", "20261129T011500Z.json"), "{broken");
    await writeFile(join(base, "lab-try", "20261128T011500Z.json"), "x".repeat(mostReportBytes + 1));
    await writeFile(join(base, "elsewhere.json"), labTryLine.replaceAll("20261201T011500Z", "20261127T011500Z"));
    await symlink(join(base, "elsewhere.json"), join(base, "lab-try", "20261127T011500Z.json"));
    await writeFile(join(base, "lab-try", "notes.txt"), "hello");
    await writeFile(join(base, "overnight", "2026-12-01.json"), nightLine);
    await writeFile(join(base, "overnight", "2026-11-30.json"), refusedLine);
    const read = await readMissionFiles(base, at);
    assert.equal(read.source.state, "ok");
    assert.deepEqual(read.tries.map((one) => one.id), ["20261201T011500Z", "20261130T011500Z"]);
    assert.deepEqual(read.nights.map((one) => one.night), ["2026-12-01", "2026-11-30"]);
    assert.equal(read.skipped, 4);
    assert.equal(read.pulled?.ok, true);
    for (let n = 0; n < mostTries + 3; n++) {
      const id = `202610${String(n + 1).padStart(2, "0")}T000000Z`;
      await writeFile(join(base, "lab-try", `${id}.json`), labTryLine.replaceAll("20261201T011500Z", id));
    }
    const many = await readMissionFiles(base, at);
    assert.equal(many.tries.length + (many.skipped - 1), mostTries, "only the newest twenty names are opened");
    assert.equal(many.tries[0]?.id, "20261201T011500Z");
  } finally {
    await rm(base, { recursive: true, force: true });
  }
});

test("a night whose runs were joined into more tasks than one run has is still read", () => {
  const task = '{"task":"1","result":"no-commit","base":"","commits":0,"files":0,"loose":0,"invisible":0,"minutes":1,"claudeExit":0,"turns":1,"costUsd":0,"session":""},';
  assert.equal(parseNight(nightLine.replace('"tasks":[', `"tasks":[${task.repeat(14)}`), "2026-12-01", at)?.tasks.length, 16);
});
