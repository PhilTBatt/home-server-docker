import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createContext, runInContext } from "node:vm";
import { dayAfter, londonDayOf, londonLocalMs } from "../rtt/clock.js";

const folder = fileURLToPath(new URL("../../../../lab/week/", import.meta.url));
const load = async (name: string): Promise<Record<string, any>> => (await import(pathToFileURL(join(folder, name)).href)) as Record<string, any>;

async function pretendClock(start: number) {
  const { installClock } = await load("clock.mjs");
  const target: any = createContext({ setTimeout, clearTimeout, performance: { now: () => performance.now() }, AbortController, DOMException, AbortSignal: {} });
  target.Date = runInContext("Date", target);
  return { target, clock: installClock(target, start) };
}

test("the week's clock fires timers in order at the time each was due, repeats, stops, and says that time to the code it runs", async () => {
  const start = Date.parse("2027-03-28T00:59:00Z");
  const { target, clock } = await pretendClock(start);
  const heard: string[] = [];
  const say = (what: string) => heard.push(`${what} ${new target.Date().toISOString().slice(11, 19)}`);
  target.setTimeout(() => say("late"), 90_000);
  target.setTimeout(() => {
    say("early");
    target.setTimeout(() => say("from early"), 1_000);
  }, 5_000);
  const every = target.setInterval(() => say("every"), 40_000);
  const stopped = target.setTimeout(() => say("never"), 6_000);
  target.clearTimeout(stopped);
  await clock.advance(start + 60_000);
  assert.deepEqual(heard, ["early 00:59:05", "from early 00:59:06", "every 00:59:40"]);
  assert.equal(target.Date.now(), start + 60_000);
  target.clearInterval(every);
  await clock.advance(start + 200_000);
  assert.deepEqual(heard.slice(3), ["late 01:00:30"]);
  assert.equal(clock.timers(), 0);
  assert.equal(new target.Date("2027-01-01T00:00:00Z").getTime(), Date.parse("2027-01-01T00:00:00Z"), "a date that's given is left alone");
});

test("a timer that throws is still thrown for the week to note, and the clock and the other timers carry on", async () => {
  const thrown: unknown[] = [];
  const { installClock } = await load("clock.mjs");
  const target: any = createContext({ setTimeout: (run: () => void, ms: number, ...args: unknown[]) => setTimeout(() => { try { run(); } catch (error) { thrown.push(error); } }, ms, ...args), clearTimeout, performance: { now: () => performance.now() }, AbortController, DOMException, AbortSignal: {} });
  target.Date = runInContext("Date", target);
  const start = Date.parse("2027-03-28T12:00:00Z");
  const clock = installClock(target, start);
  let fired = 0;
  target.setTimeout(() => { throw new Error("broke"); }, 1_000);
  target.setTimeout(() => (fired += 1), 2_000);
  await clock.advance(start + 5_000);
  await new Promise((done) => setTimeout(done, 20));
  assert.deepEqual([fired, thrown.map((error) => (error as Error).message)], [1, ["broke"]]);
});

test("a page whose checks never finished on the fast clock fails its check, and the week says when a phone's place wasn't taken", async () => {
  const check = await readFile(join(folder, "../page-check/check.mjs"), "utf8");
  assert.match(check, /const security = new Set\(\["timeout", "load",/);
  assert.match(check, /if \(pass === fast && !security\.has\(item\.kind\)\)/);
  assert.match(check, /with the clock sped up/);
  assert.match(await readFile(join(folder, "run.mjs"), "utf8"), /status >= 200 && status < 300\) && status !== 423\)/);
});

test("the week's clock runs by itself while the pictures are taken, and stands still again after", async () => {
  const start = Date.parse("2027-03-28T12:00:00Z");
  const { target, clock } = await pretendClock(start);
  let fired = 0;
  target.setTimeout(() => (fired += 1), 20);
  clock.run();
  await assert.rejects(clock.advance(start + 1), /running by itself/);
  await new Promise((done) => setTimeout(done, 120));
  clock.hold();
  const held = target.Date.now();
  assert.equal(fired, 1);
  assert.ok(held >= start + 100 && held < start + 60_000, String(held - start));
  await new Promise((done) => setTimeout(done, 30));
  assert.equal(target.Date.now(), held);
});

test("each week has the clocks changing and a month's end in it, with its acts and pictures in order", async () => {
  const { tellStory, weeks } = await load("story.mjs");
  assert.deepEqual(Object.keys(weeks), ["spring", "autumn"]);
  for (const name of Object.keys(weeks)) {
    const story = tellStory(name, { londonLocalMs, dayAfter, londonDayOf });
    const lengths = story.days.map((day: string) => (londonLocalMs(dayAfter(day, 1), 0) - londonLocalMs(day, 0)) / 3_600_000);
    assert.equal(lengths.filter((hours: number) => hours === (name === "spring" ? 23 : 25)).length, 1, name);
    assert.ok(story.days.some((day: string) => day.endsWith("-01")), name);
    for (const list of [story.acts, story.moments]) {
      assert.ok(list.length > 20, name);
      assert.deepEqual(list.map((one: { at: number }) => one.at), list.map((one: { at: number }) => one.at).sort((a: number, b: number) => a - b));
      assert.ok(list.every((one: { at: number }) => one.at >= story.start && one.at < story.end), name);
    }
  }
});

test("the week's checks flag words that should never be on a screen, and a wall with the wrong clock, next thing or weather", async () => {
  const { checkMoment } = await load("checks.mjs");
  const now = Date.parse("2027-03-28T12:00:00Z");
  const events = [{ start: { dateTime: "2027-03-28T11:00:00Z" } }, { start: { dateTime: "2027-03-28T14:30:00Z" } }, { start: { date: "2027-03-28" } }];
  const house = { playingAt: () => null, warmthAt: () => 9, wetAt: (at: number) => at > now - 20 * 60_000 };
  const look = (text: string[], clock: string | null = "13:00", internet = true) => checkMoment({ text, now, name: "wall as it stood", where: "wall", clock, story: { events }, house, houseNow: { music: null, internet }, server: { away: false } });
  assert.deepEqual(look(["Next train", "07:33", "in 3 minutes"]), []);
  for (const words of ["in undefined minutes", "NaN\u00b0", "Invalid Date", "leaves in -4 min", "1 trains"]) assert.equal(look([words]).length, 1, words);
  assert.match(look(["Home"], "12:00")[0], /the clock says 12:00 at 13:00/);
  assert.deepEqual(look(["Next, 15:30", "In 2 h 30", "10\u00b0, raining"]), []);
  assert.deepEqual(look(["9\u00b0, dry"]), [], "it was dry half an hour ago, which is as old as the forecast gets");
  assert.match(look(["Next, 12:00"])[0], /says the next thing is at 12:00, and it's at 15:30/);
  assert.match(look(["14\u00b0, raining"])[0], /says it's 14\u00b0 outside, and it's 9\u00b0/);
  assert.deepEqual(look(["14\u00b0, raining", "Next, 12:00"], "13:00", false), [], "with no internet it can only say what it last heard");
});

test("the week's checks flag an alert sent twice, sent while asleep, or saying a train has gone that never does", async () => {
  const { checkSent } = await load("checks.mjs");
  const story = { days: ["2027-03-30"], phil: [{ from: 0, awake: false }], inOffice: () => true };
  const said = (at: string, title: string, message: string) => ({ at: `2027-03-30T${at}:00Z`, title, message });
  const found = (...sent: unknown[]) => (checkSent(sent, story) as { what: string }[]).map((one) => one.what.split(":")[0]);
  assert.deepEqual(found(said("08:00", "Home Hub", "All fine")), []);
  assert.deepEqual(found(said("08:00", "Home Hub", "One problem"), said("09:00", "Home Hub", "One problem")), ["sent again after 60 minutes"]);
  assert.deepEqual(found(said("02:05", "Reminder", "check the oven")), [], "one he set for the night himself");
  assert.deepEqual(found(said("02:05", "Printer upkeep", "Check the fans")), ["sent while asleep, at 03"]);
  assert.deepEqual(found(said("06:19", "Train change", "The 07:33 has gone from the board before it was due. It may have been cancelled.")), ["says a train has gone, and none goes early here"]);
});

const runs = (args: string[], env: Record<string, string> = {}) =>
  new Promise<{ code: number; out: string }>((done) => {
    execFile(process.execPath, ["--no-warnings", ...args], { env: { PATH: process.env.PATH ?? "", ...env }, timeout: 120_000 }, (error, out, err) => done({ code: error === null ? 0 : typeof error.code === "number" ? error.code : 1, out: `${out}${err}` }));
  });

test("the week never runs where the hub's real settings are", async () => {
  const repo = await mkdtemp(join(tmpdir(), "week-real-"));
  await mkdir(join(repo, "lab/week"), { recursive: true });
  await mkdir(join(repo, "lab/page-check"), { recursive: true });
  await mkdir(join(repo, "api"), { recursive: true });
  for (const name of ["run", "browser", "clock", "house", "pages", "checks", "settings", "story"]) await writeFile(join(repo, `lab/week/${name}.mjs`), await readFile(join(folder, `${name}.mjs`)));
  await writeFile(join(repo, "lab/page-check/cdp.mjs"), await readFile(join(folder, "../page-check/cdp.mjs")));
  await writeFile(join(repo, "api/.env"), "\n");
  const { code, out } = await runs([join(repo, "lab/week/run.mjs")]);
  assert.deepEqual([code, /looks like the real server/.test(out)], [2, true], out);
});

test("the week empties only a folder it filled itself, and asks which one when none is named", { skip: existsSync(join(folder, "../../api/.env")) ? "the hub's real settings are here" : false }, async () => {
  const mine = await mkdtemp(join(tmpdir(), "week-mine-"));
  await writeFile(join(mine, "report.json"), "{}\n");
  await writeFile(join(mine, "notes.txt"), "kept\n");
  const taken = await runs([join(folder, "run.mjs"), "--pictures=off", `--out=${mine}`]);
  assert.deepEqual([taken.code, /has something else in it, so it's left alone/.test(taken.out), await readFile(join(mine, "notes.txt"), "utf8")], [2, true, "kept\n"], taken.out);
  for (const none of ["--out=", "--out"]) {
    const { code, out } = await runs([join(folder, "run.mjs"), "--pictures=off", none]);
    assert.deepEqual([code, /say which folder after --out=/.test(out)], [2, true], out);
  }
});

test("ten minutes of the week run through the real hub, the clocks changing in the middle, with nothing wrong", { skip: existsSync(join(folder, "../../api/.env")) ? "the hub's real settings are here" : false }, async () => {
  const out = join(await mkdtemp(join(tmpdir(), "week-test-")), "out");
  const { code, out: said } = await runs([join(folder, "run.mjs"), "--pictures=off", "--from=2027-03-28T00:55:00Z", "--until=2027-03-28T01:05:00Z", `--out=${out}`]);
  assert.equal(code, 0, said);
  const report = JSON.parse(await readFile(join(out, "report.json"), "utf8")) as { faults: unknown[]; crashes: unknown[]; moments: { what: string }[]; missed: Record<string, number> };
  assert.deepEqual([report.faults, report.crashes, report.moments.map((one) => one.what)], [[], [], ["before the clocks change"]]);
});

test("a hub that stops part way is kept in the report with the time it stopped, and a folder with the hub's own errors in it is one the week filled itself", { skip: existsSync(join(folder, "../../api/.env")) ? "the hub's real settings are here" : false }, async () => {
  const out = await mkdtemp(join(tmpdir(), "week-crash-"));
  await mkdir(join(out, "moments"));
  await writeFile(join(out, "report.json"), '{"week":"spring"}\n');
  await writeFile(join(out, "hub-stderr.log"), "an old error\n");
  const from = "2027-03-28T00:55:00.000Z";
  const week = spawn(process.execPath, ["--no-warnings", join(folder, "run.mjs"), "--pictures=off", `--from=${from}`, "--until=2027-03-30T00:55:00Z", `--out=${out}`], { env: { PATH: process.env.PATH ?? "" }, stdio: ["ignore", "pipe", "pipe"] });
  let said = "";
  for (const one of [week.stdout, week.stderr]) one.on("data", (chunk) => (said += chunk));
  const ended = new Promise<number | null>((done) => week.on("exit", done));
  const report = async () => JSON.parse(await readFile(join(out, "report.json"), "utf8").catch(() => "{}")) as { moments?: unknown[]; crashes?: { at: string }[] };
  const started = Date.now();
  while (week.exitCode === null && Date.now() - started < 60_000 && !((await report().catch(() => ({ moments: [] }))).moments ?? []).length) await new Promise((done) => setTimeout(done, 20));
  for (const child of (await readFile(`/proc/${week.pid}/task/${week.pid}/children`, "utf8").catch(() => "")).split(" ").filter(Boolean)) process.kill(Number(child), "SIGKILL");
  assert.notEqual(await ended, 0, said);
  const { crashes } = await report();
  assert.equal(crashes?.length, 1, said);
  assert.ok(Date.parse(crashes![0]!.at) > Date.parse(from), `${crashes![0]!.at} is after the hub was started`);
});
