import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { mkdtemp, realpath, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import { deflateSync } from "node:zlib";
import { createWorking, plainPng, problems, readWorked, usedMb, workingFile, workingFolder, type Working, type WorkingLimits } from "./film-working.js";

const example = () => ({ v: 1, name: "Example film", moments: [{ id: "m1", say: "Example words." }] });

function chunk(kind: string, data: Buffer): Buffer {
  const size = Buffer.alloc(4);
  size.writeUInt32BE(data.length);
  return Buffer.concat([size, Buffer.from(kind, "latin1"), data, Buffer.alloc(4)]);
}

function png(width = 2, height = 2, extra: Buffer[] = []): Buffer {
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", head), ...extra, chunk("IDAT", deflateSync(Buffer.alloc(14))), chunk("IEND", Buffer.alloc(0))]);
}

const still = { png: png().toString("base64"), moments: ["Example title"] };
const good = { ok: true, seconds: 12.5, moments: 2, say: ["The arm goes 0 to 30."], wrong: [{ moment: "Example title", words: "The arm hides the label." }], notes: ["Example note."], stills: [still] };
const bytes = (value: unknown): Uint8Array => Buffer.from(typeof value === "string" ? value : JSON.stringify(value));

const readIn = `let text = "";\nfor await (const part of process.stdin) text += part;\nconst { film } = JSON.parse(text);\n`;
const answer = (value: unknown): string => `process.stdout.write(${JSON.stringify(JSON.stringify(value))});\n`;
const spin = "for (;;) Math.sqrt(Math.random());\n";

async function standIn(t: TestContext, code: string, limits: Partial<WorkingLimits> = {}): Promise<{ working: Working; folder: string; pid(): number | null }> {
  const folder = await realpath(await mkdtemp(join(tmpdir(), "film-apart-")));
  await writeFile(join(folder, "package.json"), '{ "type": "module" }');
  await writeFile(join(folder, workingFile), code);
  const working = createWorking({ folder, limits });
  t.after(() => working.stop());
  const pid = (): number | null => {
    for (const name of readdirSync("/proc")) {
      if (!/^\d+$/.test(name)) continue;
      try {
        if (readFileSync(`/proc/${name}/cmdline`, "utf8").includes(join(folder, workingFile))) return Number(name);
      } catch {
        continue;
      }
    }
    return null;
  };
  return { working, folder, pid };
}

async function until<T>(look: () => T | null | false, ms = 10_000): Promise<T> {
  const end = performance.now() + ms;
  for (;;) {
    const found = look();
    if (found !== null && found !== false) return found;
    assert.ok(performance.now() < end, "it never happened");
    await wait(5);
  }
}

function after(pid: number): string[] {
  const line = readFileSync(`/proc/${pid}/stat`, "utf8");
  return line.slice(line.lastIndexOf(")") + 2).split(" ");
}

const state = (pid: number): string => after(pid)[0];
const ticks = (pid: number): number => Number(after(pid)[11]) + Number(after(pid)[12]);
const never = (): AbortSignal => new AbortController().signal;

function going(t: TestContext, working: Working): void {
  working.pace(true);
  const again = setInterval(() => working.pace(true), 500);
  t.after(() => clearInterval(again));
}

test("a film goes in on its own and what it does, what's wrong with it and its stills come back", async (t) => {
  const { working, pid } = await standIn(t, `${readIn}const given = ${JSON.stringify(good)};\ngiven.say = [film.name, Object.keys(process.env).join(",") || "no settings"];\nprocess.stdout.write(JSON.stringify(given));\n`);
  assert.equal(await working.ready(), true);
  going(t, working);
  assert.deepEqual(await working.work(example(), never()), { ...good, say: ["Example film", "no settings"] });
  assert.equal(pid(), null, "nothing is left of it");
});

test("it isn't ready until the checker has been built, and starting it anyway says it stopped", async (t) => {
  const { folder } = await standIn(t, "");
  const none = createWorking({ folder: join(folder, "nowhere") });
  assert.equal(await none.ready(), false);
  assert.equal(workingFolder, "/hub/dist");
  going(t, none);
  assert.deepEqual(await none.work(example(), never()), { ok: false, problem: problems.start });
});

test("the checker can read its own folder and nothing else: no other file, no writing, no network, no program and no thread of its own", async (t) => {
  const tries = `import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { Worker } from "node:worker_threads";
import { connect } from "node:net";
const said = [];
const tried = async (name, act) => { try { await act(); said.push(name + " worked"); } catch (error) { said.push(name + " " + (error.code ?? error.cause?.code)); } };
await tried("own", () => readFileSync(new URL("./package.json", import.meta.url)));
await tried("read", () => readFileSync("/etc/hostname"));
await tried("write", () => writeFileSync(new URL("./left.txt", import.meta.url), "x"));
await tried("spawn", () => { const ran = spawnSync("true"); if (ran.error) throw ran.error; });
await tried("thread", () => { new Worker("1", { eval: true }); });
await tried("network", () => new Promise((done, fail) => connect(9, "127.0.0.1", done).on("error", fail)));
process.stdout.write(JSON.stringify({ ...${JSON.stringify(good)}, say: said }));
`;
  const { working } = await standIn(t, tries);
  going(t, working);
  const worked = await working.work(example(), never());
  assert.ok(worked !== "busy" && worked !== "cut off" && worked.ok);
  assert.deepEqual(worked.say, ["own worked", "read ERR_ACCESS_DENIED", "write ERR_ACCESS_DENIED", "spawn ERR_ACCESS_DENIED", "thread ERR_ACCESS_DENIED", "network ERR_ACCESS_DENIED"]);
});

test("nothing starts until Jarvis has said go, and it stops by itself when he goes quiet", async (t) => {
  const { working, pid } = await standIn(t, spin, { goMs: 700 });
  const cut = new AbortController();
  const worked = working.work(example(), cut.signal);
  await wait(400);
  assert.equal(pid(), null, "it hasn't been started");
  working.pace(true);
  const mine = await until(pid);
  await until(() => state(mine) === "T");
  cut.abort();
  assert.equal(await worked, "cut off");
});

test("a go said just before the check began still counts", async (t) => {
  const { working } = await standIn(t, answer(good));
  working.pace(true);
  assert.deepEqual(await working.work(example(), never()), good);
});

test("paused uses no processor at all, from a twentieth of a second after it's told, and carries on after", async (t) => {
  const { working, pid } = await standIn(t, `${readIn}const end = process.cpuUsage().user + 900_000;\nwhile (process.cpuUsage().user < end) Math.sqrt(Math.random());\n${answer(good)}`);
  working.pace(true);
  const worked = working.work(example(), never());
  const mine = await until(pid);
  const slowest: number[] = [];
  for (let k = 0; k < 5; k += 1) {
    await wait(60);
    const used = ticks(mine);
    const told = performance.now();
    working.pace(false);
    await until(() => state(mine) === "T");
    slowest.push(performance.now() - told);
    const before = ticks(mine);
    assert.ok(before - used <= 5, `it ran on for ${(before - used) * 10} ms`);
    await wait(200);
    assert.equal(ticks(mine), before, "it used the processor while it was paused");
    working.pace(true);
  }
  going(t, working);
  t.diagnostic(`paused within ${slowest.map((ms) => ms.toFixed(1)).join(", ")} ms`);
  assert.deepEqual(await worked, good);
});

test("it's the last thing in line for the processor and the first to go when memory is short", async (t) => {
  const { working, pid } = await standIn(t, spin);
  going(t, working);
  const cut = new AbortController();
  const worked = working.work(example(), cut.signal);
  const mine = await until(pid);
  await until(() => readdirSync(`/proc/${mine}/task`).length > 4);
  await wait(300);
  for (const thread of readdirSync(`/proc/${mine}/task`)) {
    const line = readFileSync(`/proc/${mine}/task/${thread}/stat`, "utf8");
    assert.equal(line.slice(line.lastIndexOf(")") + 2).split(" ")[16], "19", "every thread of it");
  }
  assert.equal(readFileSync(`/proc/${mine}/oom_score_adj`, "utf8").trim(), "1000");
  assert.ok(usedMb(mine) > 10);
  cut.abort();
  await worked;
});

test("stopped by Jarvis, by the hub closing or while it's paused, it's gone and nothing is left", async (t) => {
  for (const how of ["aborted", "stopped", "aborted while paused", "stopped before it began"] as const) {
    const { working, pid } = await standIn(t, spin);
    const cut = new AbortController();
    if (how !== "stopped before it began") working.pace(true);
    const worked = working.work(example(), cut.signal);
    if (how !== "stopped before it began") {
      const mine = await until(pid);
      if (how === "aborted while paused") {
        working.pace(false);
        await until(() => state(mine) === "T");
      }
      if (how === "stopped") working.stop();
      else cut.abort();
      assert.equal(await worked, "cut off", how);
      assert.equal(existsSync(`/proc/${mine}`), false, `${how}: not even a zombie`);
    } else {
      working.stop();
      assert.equal(await worked, "cut off", how);
    }
    assert.equal(pid(), null, how);
  }
  const { working } = await standIn(t, answer(good));
  assert.equal(await working.work(example(), AbortSignal.abort()), "cut off");
  going(t, working);
  assert.deepEqual(await working.work(example(), never()), good, "and the next one still works");
});

test("one at a time: a second is told it's busy and the first isn't disturbed", async (t) => {
  const { working } = await standIn(t, `${readIn}setTimeout(() => { ${answer(good)} }, 300);\n`);
  going(t, working);
  const first = working.work(example(), never());
  assert.equal(await working.work(example(), never()), "busy");
  assert.deepEqual(await first, good);
  assert.deepEqual(await working.work(example(), never()), good);
});

test("one that eats memory is stopped, inside node's own heap and outside it, and told what to do about it", async (t) => {
  const outside = await standIn(t, "const kept = [];\nsetInterval(() => kept.push(Buffer.alloc(8 * 1024 * 1024, 1)), 5);\n", { memoryMb: 200 });
  going(t, outside.working);
  assert.deepEqual(await outside.working.work(example(), never()), { ok: false, problem: problems.memory });
  assert.equal(outside.pid(), null);
  const inside = await standIn(t, "const kept = [];\nfor (;;) kept.push(new Array(1000).fill(kept.length));\n", { memoryMb: 4_000 });
  going(t, inside.working);
  assert.deepEqual(await inside.working.work(example(), never()), { ok: false, problem: problems.memory });
  assert.match(problems.memory, /fewer parts, simpler outlines, fewer steps/);
});

test("only the time it runs counts towards its limit, and one that won't end is stopped", async (t) => {
  const { working, pid } = await standIn(t, `process.on("SIGTERM", () => undefined);\n${spin}`, { runMs: 600, watchMs: 20 });
  working.pace(true);
  const began = performance.now();
  const worked = working.work(example(), never());
  const mine = await until(pid);
  await wait(100);
  working.pace(false);
  await wait(900);
  assert.equal(state(mine), "T", "still there: paused time isn't counted");
  working.pace(true);
  assert.deepEqual(await worked, { ok: false, problem: problems.slow });
  assert.ok(performance.now() - began > 1_400);
  assert.equal(existsSync(`/proc/${mine}`), false);
});

test("left paused too long, or taking too long in all, it's cut off and not blamed on the film", async (t) => {
  const paused = await standIn(t, spin, { pausedMs: 300, watchMs: 20 });
  paused.working.pace(true);
  const first = paused.working.work(example(), never());
  await until(paused.pid);
  paused.working.pace(false);
  assert.equal(await first, "cut off");
  assert.equal(paused.pid(), null);
  const long = await standIn(t, spin, { allMs: 400, watchMs: 20 });
  going(t, long.working);
  assert.equal(await long.working.work(example(), never()), "cut off");
  assert.equal(long.pid(), null);
});

test("told to stop from outside, as when he's closed at the keyboard, it's cut off and not blamed on the film", async (t) => {
  const { working, pid } = await standIn(t, spin);
  going(t, working);
  const worked = working.work(example(), never());
  process.kill(await until(pid), "SIGINT");
  assert.equal(await worked, "cut off");
});

test("half an answer, junk, too much, nothing, or stopping with a fault is never taken for an answer", async (t) => {
  const whole = JSON.stringify(good);
  const cases: [string, string, string][] = [
    ["half", `process.stdout.write(${JSON.stringify(whole.slice(0, -20))});`, problems.unread],
    ["junk", 'process.stdout.write("It went well, sir.");', problems.unread],
    ["nothing", "process.exitCode = 0;", problems.unread],
    ["twice", `process.stdout.write(${JSON.stringify(whole + whole)});`, problems.unread],
    ["too long", `${answer(good)}process.stdout.write(" ".repeat(300_000));`, problems.unread],
    ["never ends", 'const more = () => process.stdout.write("x".repeat(65536), more);\nmore();', problems.unread],
    ["fault after", `${answer(good)}process.exitCode = 1;`, problems.broke],
    ["throws", 'throw new Error("Example fault");', problems.broke],
  ];
  for (const [name, code, problem] of cases) {
    const { working, pid } = await standIn(t, code, { answerBytes: 200_000 });
    going(t, working);
    assert.deepEqual(await working.work(example(), never()), { ok: false, problem }, name);
    assert.equal(pid(), null, name);
  }
});

test("the answer is read strictly: a key too many or few, a wrong kind or an odd number and none of it is used", () => {
  assert.deepEqual(readWorked(bytes(good)), good);
  const whole = { ...good, wrong: [{ moment: "", words: "There's no arm." }] };
  assert.deepEqual(readWorked(bytes(whole)), whole, "what's wrong can be about the whole film");
  assert.deepEqual(readWorked(bytes({ ok: false, problem: "Moment 2 has no view." })), { ok: false, problem: "Moment 2 has no view." });
  const off: [string, unknown][] = [
    ["extra key", { ...good, run: "x" }],
    ["missing key", { ...good, notes: undefined }],
    ["ok as words", { ...good, ok: "true" }],
    ["refused with more", { ok: false, problem: "Example", stills: [] }],
    ["refused with nothing", { ok: false, problem: "\u200b" }],
    ["a list", [good]],
    ["null", null],
    ["seconds as words", { ...good, seconds: "12" }],
    ["seconds below nought", { ...good, seconds: -1 }],
    ["part of a moment", { ...good, moments: 1.5 }],
    ["too many moments", { ...good, moments: 41 }],
    ["say as words", { ...good, say: "Example" }],
    ["wrong with a key too many", { ...good, wrong: [{ moment: "a", words: "b", by: "c" }] }],
    ["wrong with no words", { ...good, wrong: [{ moment: "a", words: " " }] }],
    ["too many stills", { ...good, stills: Array(41).fill(still) }],
    ["still with an address", { ...good, stills: [{ ...still, url: "x" }] }],
  ];
  for (const [name, value] of off) assert.deepEqual(readWorked(bytes(value)), { ok: false, problem: problems.unread }, name);
  assert.deepEqual(readWorked(Buffer.concat([Buffer.from('{"ok":false,"problem":"'), Buffer.from([0xff, 0xfe]), Buffer.from('"}')])), { ok: false, problem: problems.unread });
});

test("hidden and control characters are taken out of its words, and long ones are cut without losing that something is wrong", () => {
  const read = readWorked(bytes({ ...good, say: ["The\u202e arm\u0007\nmoves\u200b."], notes: ["x".repeat(5_000)], wrong: Array(2_000).fill({ moment: "m".repeat(900), words: "Example" }) }));
  assert.ok(read.ok);
  assert.deepEqual(read.say, ["The arm moves."]);
  assert.equal(read.notes[0].length, 600);
  assert.equal(read.wrong.length, 400);
  assert.equal(read.wrong[0].moment.length, 300);
});

test("a still has to be a plain PNG from end to end", () => {
  const one = (value: string) => readWorked(bytes({ ...good, stills: [{ png: value, moments: [] }] })).ok;
  assert.equal(one(png(640, 360).toString("base64")), true);
  assert.equal(plainPng(png()), true);
  const bad: [string, string][] = [
    ["a JPEG", Buffer.from([0xff, 0xd8, 0xff, 0xe0]).toString("base64")],
    ["only the start", png().subarray(0, 8).toString("base64")],
    ["cut short", png().subarray(0, -5).toString("base64")],
    ["something after it", Buffer.concat([png(), Buffer.from("more")]).toString("base64")],
    ["words tucked inside", png(2, 2, [chunk("tEXt", Buffer.from("Comment\0Example"))]).toString("base64")],
    ["far too wide", png(5_000, 2).toString("base64")],
    ["not base64", `${png().toString("base64")}!`],
    ["an address", "https://example.com/a.png"],
    ["web base64", png().toString("base64url")],
  ];
  for (const [name, value] of bad) assert.equal(one(value), false, name);
});
