import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { createJarvisDesk } from "../wall/jarvis.js";
import { createSpeedChecks, createSpeedStore, legsOf, mostSpeedPresses, mostWallPosts, speedLongestMs, speedPageMs, speedPersonalStore, speedSendMs } from "./speed.js";
import { isPhoneSpeed, isWallSpeed, readPhonePresses, readSpeedRuns, readWallSays, speedKept, type PhoneSpeed, type SpeedRun, type WallSpeed } from "./speed-shapes.js";

const dir = await mkdtemp(join(tmpdir(), "speed-"));
after(() => rm(dir, { recursive: true, force: true }));

const start = Date.parse("2026-12-25T08:00:00.000Z");
const phone: PhoneSpeed = { wide: 390, tall: 844, fps: 118, longestMs: 24, tapMs: 14, pingMs: 9, secure: true, pads: null, taps: { count: 8, off: 1.8, right: -0.4, down: 1.2 }, swipes: { count: 2, degrees: 4, turn: -3 } };
const screen: WallSpeed = { wide: 1920, tall: 1080, fps: 52, longestMs: 140, step: 0, secure: true, pads: 1, pages: [{ page: "weather", openMs: 320, fps: 41, longestMs: 140, drawMs: 12 }, { page: "server", openMs: null, fps: 55, longestMs: 60, drawMs: 9 }], since: { minutes: 90, stalls: 3, worstMs: 810, page: "server" } };
const run: SpeedRun = { at: "2026-12-25T08:00:00.000Z", end: "done", phone, presses: [], walls: [screen] };
const pages = ["weather", "server", "home"];
const isPage = (id: string) => pages.includes(id);

function checking(more: Partial<Parameters<typeof createSpeedChecks>[0]> = {}) {
  let at = start;
  let ids = 0;
  const timers: { due: number; run: () => void }[] = [];
  const runs: SpeedRun[] = [];
  const desk = createJarvisDesk();
  const allowed = { be: true };
  const checks = createSpeedChecks({ store: { list: async () => runs, add: async (one) => void runs.unshift(one), forget: async () => {} }, desk, pages: () => ["weather", "server"], allowed: () => allowed.be, now: () => at, later: (go, ms) => timers.push({ due: at + ms, run: go }), newId: () => `0000000${++ids}`, ...more });
  const pass = (ms: number) => {
    const until = at + ms;
    for (;;) {
      const next = timers.filter((timer) => timer.due <= until).sort((a, b) => a.due - b.due)[0];
      if (next === undefined) break;
      timers.splice(timers.indexOf(next), 1);
      at = Math.max(at, next.due);
      next.run();
    }
    at = until;
  };
  return { checks, desk, runs, pass, allowed, open: () => desk.view(at).page?.id ?? null, at: () => at };
}

test("a whole check: the presses are timed, the wall goes through its pages, says how it did, and one run is kept", async () => {
  const { checks, runs, pass, open } = checking();
  const { id } = checks.start();
  assert.deepEqual([checks.relay(), checks.now()?.screens], [{ id, doing: "press", n: 0 }, 0]);
  assert.equal(checks.wallSays({ id, screen: 7, here: true }), "taken");
  assert.deepEqual(checks.press(id), { n: 1 });
  checks.hubTook(1, 2.4);
  assert.equal(checks.relay()?.n, 1);
  pass(70);
  checks.wallSays({ id, screen: 7, n: 1, waitMs: 8, wallMs: 12, drawMs: 38 });
  assert.deepEqual([checks.now()?.presses, checks.now()?.answered], [{ phone: 1, pad: 0 }, 1]);
  assert.equal(checks.phoneSays(id, phone, [{ n: 1, startMs: 6, backMs: 22 }])?.stage, "pages");
  assert.deepEqual([open(), checks.relay()?.doing, checks.now()?.page, checks.now()?.of], ["weather", "pages", 1, 2]);
  pass(speedPageMs);
  assert.equal(open(), "server");
  checks.wallSays({ id, screen: 7, wall: screen });
  assert.equal(runs.length, 0, "its numbers aren't taken before the pages are done");
  pass(speedPageMs);
  assert.deepEqual([open(), checks.relay()?.doing], [null, "send"], "and it's left on Home");
  assert.equal(checks.wallSays({ id, screen: 7, wall: screen }), "taken");
  assert.deepEqual([checks.now(), checks.relay()], [null, null]);
  assert.deepEqual(runs, [{ at: "2026-12-25T08:00:00.000Z", end: "done", phone, presses: [{ from: "phone", count: 1, startMs: 6, toHubMs: 10, hubMs: 2, toWallMs: 6, waitMs: 8, wallMs: 12, drawMs: 38, totalMs: 82, worstMs: 82 }], walls: [screen] }]);
  assert.ok(readSpeedRuns(JSON.stringify({ v: 1, runs })), "what's kept can be read back");
});

test("the press shown is the middle one, so its legs add up, with the slowest beside it, and one the wall never showed isn't counted", () => {
  const shown = (at: number, wallMs: number, drawMs: number) => new Map([[1, { at, waitMs: 0, wallMs, drawMs }]]);
  const press = (at: number, ms: number) => ({ from: "phone" as const, at, startMs: 5, hubMs: 1, backMs: 11, shown: shown(at + ms, 10, 20) });
  const legs = legsOf("phone", [press(0, 40), press(100, 300), press(500, 60), { ...press(900, 0), shown: new Map() }]);
  assert.deepEqual(legs, { from: "phone", count: 3, startMs: 5, toHubMs: 5, hubMs: 1, toWallMs: 15, waitMs: 0, wallMs: 10, drawMs: 20, totalMs: 56, worstMs: 176 });
  assert.equal(legsOf("pad", [press(0, 40)]), null);
  assert.deepEqual(legsOf("phone", [press(0, 3)])?.toWallMs, 0, "never less than nothing");
});

test("a pad's presses are timed the same way while the check's waiting for them, and never outside one", () => {
  const { checks, runs, pass, desk } = checking();
  checks.padPressed(4);
  assert.equal(desk.view(start).seq, 0);
  const { id } = checks.start();
  checks.wallSays({ id, screen: 7, here: true });
  checks.padPressed(4.4);
  pass(30);
  checks.wallSays({ id, screen: 7, n: 1, waitMs: 6, wallMs: 5, drawMs: 15 });
  checks.phoneSays(id, phone, [{ n: 1, startMs: 9, backMs: 9 }]);
  checks.padPressed(4);
  assert.equal(checks.now()?.presses.pad, 1, "nor once the pages have begun");
  checks.stop(id);
  assert.deepEqual(runs[0].presses, [{ from: "pad", count: 1, startMs: 4, toHubMs: 0, hubMs: 0, toWallMs: 2, waitMs: 6, wallMs: 5, drawMs: 15, totalMs: 32, worstMs: 32 }]);
});

test("with no screen the phone's own numbers are still kept, and a phone that gave none keeps nothing", () => {
  const { checks, runs, open } = checking();
  const { id } = checks.start();
  assert.equal(checks.phoneSays(id, phone, [])?.screens, 0);
  assert.deepEqual([runs[0].end, runs[0].walls, open()], ["no wall", [], null]);
  const second = checks.start();
  assert.equal(checks.stop(second.id), true);
  assert.equal(runs.length, 1);
  assert.equal(checks.stop(second.id), false);
  const plain = checking({ desk: undefined });
  const third = plain.checks.start();
  plain.checks.wallSays({ id: third.id, screen: 1, here: true });
  plain.checks.phoneSays(third.id, phone, []);
  assert.equal(plain.runs[0].end, "no wall");
});

test("a wall that goes quiet, a page he opens himself, guests and a lockdown each end it, and it never lasts past its longest", () => {
  const quiet = checking();
  const begin = (one: ReturnType<typeof checking>) => {
    const { id } = one.checks.start();
    one.checks.wallSays({ id, screen: 7, here: true });
    one.checks.phoneSays(id, phone, []);
    return id;
  };
  begin(quiet);
  quiet.pass(speedPageMs * 2 + speedSendMs);
  assert.deepEqual([quiet.runs[0].end, quiet.runs[0].walls, quiet.checks.now()], ["no answer", [], null]);
  const taken = checking();
  const id = begin(taken);
  taken.desk.openPage("security", "words", taken.at());
  taken.pass(speedPageMs);
  assert.deepEqual([taken.open(), taken.checks.relay()?.doing], ["security", "send"], "his page is left up");
  taken.checks.wallSays({ id, screen: 7, wall: { ...screen, pages: screen.pages.slice(0, 1) } });
  assert.deepEqual([taken.runs[0].end, taken.runs[0].walls[0].pages.length, taken.open()], ["taken over", 1, "security"]);
  const shut = checking();
  begin(shut);
  shut.allowed.be = false;
  assert.equal(shut.checks.relay(), null);
  assert.deepEqual([shut.runs[0].end, shut.open()], ["stopped", null], "the page it had up goes too");
  const long = checking();
  long.checks.wallSays({ id: long.checks.start().id, screen: 7, here: true });
  long.pass(speedLongestMs);
  assert.equal(long.checks.now(), null);
});

test("presses, screens and what a screen sends all have a most, and an old check's id is worth nothing", () => {
  const { checks } = checking();
  const old = checks.start().id;
  const { id } = checks.start();
  assert.equal(checks.press(old), null);
  assert.equal(checks.phoneSays(old, phone, []), null);
  assert.equal(checks.wallSays({ id: old, screen: 1, here: true }), "not running");
  for (let i = 0; i < mostSpeedPresses; i++) assert.ok(checks.press(id));
  assert.equal(checks.press(id), null);
  checks.padPressed(1);
  assert.equal(checks.now()?.presses.pad, 0);
  for (const one of [1, 2, 3]) assert.equal(checks.wallSays({ id, screen: one, here: true }), "taken");
  assert.equal(checks.wallSays({ id, screen: 4, here: true }), "too many");
  for (let i = 3; i < mostWallPosts; i++) assert.equal(checks.wallSays({ id, screen: 1, here: true }), "taken");
  assert.equal(checks.wallSays({ id, screen: 1, here: true }), "too many");
});

test("the phone's and the wall's numbers are read strictly: numbers in range and the hub's own page names, nothing else", () => {
  assert.ok(isPhoneSpeed(phone) && isPhoneSpeed({ ...phone, tapMs: null, pingMs: null, taps: null, swipes: null, pads: 0 }));
  for (const bad of [null, [], {}, { ...phone, note: "hi" }, { ...phone, fps: -1 }, { ...phone, fps: 1.5 }, { ...phone, tapMs: "14" }, { ...phone, longestMs: 60_001 }, { ...phone, pads: 5 }, { ...phone, secure: 1 }, { ...phone, taps: { ...phone.taps, off: NaN } }, { ...phone, taps: { ...phone.taps, off: 1.85 } }, { ...phone, taps: { ...phone.taps, count: 0 } }, { ...phone, swipes: { ...phone.swipes, degrees: 181 } }]) assert.equal(isPhoneSpeed(bad), false, JSON.stringify(bad));
  assert.deepEqual(readPhonePresses([{ n: 1, startMs: 1, backMs: 2 }]), [{ n: 1, startMs: 1, backMs: 2 }]);
  for (const bad of [null, {}, [{ n: 1 }], [{ n: 1, startMs: 1, backMs: 2, x: 1 }], [{ n: 0, startMs: 1, backMs: 2 }], [{ n: 1, startMs: 1, backMs: 2 }, { n: 1, startMs: 1, backMs: 2 }], Array(11).fill(0).map((_, i) => ({ n: i + 1, startMs: 0, backMs: 0 }))]) assert.equal(readPhonePresses(bad), null);
  assert.ok(isWallSpeed(screen, isPage));
  for (const bad of [{ ...screen, title: "x" }, { ...screen, step: 4 }, { ...screen, secure: null }, { ...screen, pages: [{ ...screen.pages[0], page: "his diary" }] }, { ...screen, pages: [{ ...screen.pages[0], page: "secrets" }] }, { ...screen, pages: [screen.pages[0], screen.pages[0]] }, { ...screen, pages: [{ ...screen.pages[0], openMs: undefined }] }, { ...screen, since: { ...screen.since, page: "elsewhere" } }, { ...screen, since: { ...screen.since, words: "x" } }, { ...screen, pages: "none" }, { ...screen, pages: Array(25).fill(screen.pages[0]) }]) assert.equal(isWallSpeed(bad, isPage), false, JSON.stringify(bad).slice(0, 90));
  const id = "0a1b2c3d";
  for (const good of [{ id, screen: 1, here: true }, { id, screen: 1, n: 3, waitMs: 1, wallMs: 4, drawMs: 5 }, { id, screen: 9_999, wall: screen }]) assert.deepEqual(readWallSays(good, isPage), good);
  for (const bad of [null, { id, screen: 1 }, { id, screen: 1, here: false }, { id, screen: 0, here: true }, { id: "0A1B2C3D", screen: 1, here: true }, { id: "x", screen: 1, here: true }, { id, screen: 1, here: true, n: 1 }, { id, screen: 1, n: 1, wallMs: 1, drawMs: 1 }, { id, screen: 1, n: 0, waitMs: 1, wallMs: 1, drawMs: 1 }, { id, screen: 1, n: 1, waitMs: 1, wallMs: 1, drawMs: 1, page: "server" }, { id, screen: 1, wall: { ...screen, fps: "52" } }]) assert.equal(readWallSays(bad, isPage), null, JSON.stringify(bad));
});

test("the last runs are kept in a file only the hub can read, newest first, and a file that's been changed is put aside", async () => {
  const file = join(dir, "new", "speed-checks.json");
  const store = createSpeedStore({ file });
  assert.deepEqual(await store.list(), []);
  for (let i = 0; i <= speedKept; i++) await store.add({ ...run, at: new Date(start + i * 60_000).toISOString() });
  const kept = await createSpeedStore({ file }).list();
  assert.deepEqual([kept.length, kept[0].at, (await stat(file)).mode & 0o777], [speedKept, new Date(start + speedKept * 60_000).toISOString(), 0o600]);
  const logged: string[] = [];
  for (const text of ["{", JSON.stringify({ v: 2, runs: [] }), JSON.stringify({ v: 1, runs: [{ ...run, where: "home" }] }), JSON.stringify({ v: 1, runs: [{ ...run, end: "odd" }] }), JSON.stringify({ v: 1, runs: Array(speedKept + 1).fill(run) }), JSON.stringify({ v: 1, runs: [{ ...run, walls: [{ ...screen, pages: [{ ...screen.pages[0], page: "<b>" }] }] }] })]) {
    await writeFile(file, text);
    assert.deepEqual(await createSpeedStore({ file, log: (_facts, line) => void logged.push(line) }).list(), [], text.slice(0, 40));
  }
  assert.equal(logged.length, 6);
  assert.ok((await readdir(join(dir, "new"))).includes("speed-checks.json.bad"));
  await store.add(run);
  assert.equal(JSON.parse(await readFile(file, "utf8")).runs[0].at, run.at);
  const listed = speedPersonalStore(store, file);
  const { bytes, ...held } = await listed.count(new Date());
  assert.deepEqual([held, (bytes ?? 0) > 0], [{ items: speedKept, unit: "entries", oldest: new Date(start + 2 * 60_000).toISOString() }, true]);
  assert.equal(await listed.forget?.(new Date()), "forgot");
  assert.deepEqual([await store.list(), await readdir(join(dir, "new"))], [[], []], "forgotten, the file put aside with it");
});

test("a run that can't be saved says so once in the log, with no numbers of his in it, and the check still ends", async () => {
  const warned: object[] = [];
  const { checks } = checking({ store: { list: async () => [], add: async () => { throw new Error("full disk"); }, forget: async () => {} }, warn: (facts) => void warned.push(facts) });
  const { id } = checks.start();
  checks.phoneSays(id, phone, []);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual([checks.now(), warned], [null, [{ event: "not saved" }]]);
});
