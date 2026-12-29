import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createRaceStore, readRaces, type RaceKept } from "./race-store.js";
import { createRace, crossed, lapMostMs, lineAheadMm, lineHalfMm, offCourse, onCourse, passed, ringMm, ringsAlong } from "./race.js";
import { usualSetup, type Look, type Place, type Wanted } from "./shared.js";

const square: [number, number][] = [[0, 1000], [1000, 1000], [1000, -400], [0, -400], [0, 300]];

function rig(options: { store?: ReturnType<typeof createRaceStore>; want?: Wanted } = {}) {
  const store = options.store ?? createRaceStore({ file: "/nowhere", save: async () => {} });
  let at = 50_000;
  let reports = 0;
  let boot = "51d00c7a";
  let want: Wanted = options.want ?? "pretend";
  let top = 60;
  const place: Place = { x: 0, y: 0, turn: 0 };
  const race = createRace({ now: () => at, store });
  const tick = (more: Partial<Look> = {}, fresh = 1) => {
    reports += fresh;
    race.tick({ v: 1, n: 1, on: true, want, robot: { id: "r", name: "R", pretend: want === "pretend", there: true, ageMs: 0, backMs: null }, driver: null, stopped: null, setup: { ...usualSetup, top }, menu: false, view: null, cameras: [], wheels: [], at: { ...place }, battery: null, live: null, wiring: false, echoes: [], ...more }, { boot, reports });
  };
  const to = (x: number, y: number, speed = 300, more?: Partial<Look>) => {
    const far = Math.hypot(x - place.x, y - place.y);
    const steps = Math.max(1, Math.round(far / (speed / 10)));
    const from = { ...place };
    place.turn = ((Math.atan2(x - from.x, y - from.y) * 180) / Math.PI + 360) % 360;
    for (let step = 1; step <= steps; step += 1) {
      at += (far / steps / speed) * 1000;
      Object.assign(place, { x: from.x + ((x - from.x) * step) / steps, y: from.y + ((y - from.y) * step) / steps });
      tick(more);
    }
  };
  const lap = (speed = 300, points = square) => {
    for (const [x, y] of points) to(x, y, speed);
  };
  const set = (x: number, y: number, turn = 0) => {
    Object.assign(place, { x, y, turn });
    tick();
  };
  return { store, race, place, to, lap, set, tick, again: () => tick({}, 0), wait: (ms: number) => void (at += ms), boot: (next: string) => void (boot = next), want: (next: Wanted) => void (want = next), top: (next: number) => void (top = next) };
}

test("a place turned onto the course and back again is where it was, whichever way the start line faces", () => {
  for (const turn of [0, 37, 90, 200, 359]) {
    const from = { x: 120, y: -340, turn };
    const back = offCourse(from, onCourse(from, { x: -800, y: 650, turn: 12 }));
    assert.ok(Math.abs(back.x + 800) <= 1 && Math.abs(back.y - 650) <= 1 && back.turn === 12, JSON.stringify(back));
  }
  assert.deepEqual(offCourse({ x: 10, y: 20, turn: 90 }, { x: 0, y: 100, turn: 0 }), { x: 110, y: 20, turn: 90 }, "ahead of a robot facing right is to its right");
});

test("a line is crossed only between its ends, says which way and how far along the step it was", () => {
  const line = { x: 0, y: 100, turn: 0 };
  assert.deepEqual(crossed(line, { x: 0, y: 75 }, { x: 0, y: 175 }), { share: 0.25, forwards: true });
  assert.equal(crossed(line, { x: 0, y: 175 }, { x: 0, y: 75 })?.forwards, false);
  assert.equal(crossed(line, { x: 0, y: 20 }, { x: 0, y: 90 }), null);
  assert.equal(crossed(line, { x: lineHalfMm + 1, y: 75 }, { x: lineHalfMm + 1, y: 175 }), null);
  assert.notEqual(crossed(line, { x: lineHalfMm - 1, y: 75 }, { x: lineHalfMm - 1, y: 175 }), null);
});

test("a ring counts if any of the step goes through it, and rings are spread along the first lap", () => {
  assert.equal(passed({ x: 0, y: 0 }, { x: -1000, y: ringMm }, { x: 1000, y: ringMm }), true);
  assert.equal(passed({ x: 0, y: 0 }, { x: -1000, y: ringMm + 1 }, { x: 1000, y: ringMm + 1 }), false);
  assert.equal(passed({ x: 0, y: 0 }, { x: 0, y: 400 }, { x: 0, y: 400 }), false);
  assert.deepEqual(ringsAlong([[0, 0, 0, 0], [1, 0, 1400, 0], [2, 0, 2800, 0]]), [{ x: 0, y: 1400 }, { x: 0, y: 1400 }, { x: 0, y: 2800 }]);
  assert.equal(ringsAlong([[0, 0, 0, 0], [1, 0, 100, 0]]).length, 1, "there's always one, so a short lap can't be cut to nothing");
});

test("a start line, a lap back over it, and the next lap races it: a faster one takes over and a slower one says by how much", () => {
  const go = rig();
  assert.equal(go.race.act("start"), "no robot");
  go.tick({ at: null });
  assert.equal(go.race.act("start"), "no place");
  go.set(0, 0);
  assert.equal(go.race.act("start"), null);
  assert.deepEqual([go.race.seen().start, go.race.seen().lapMs, go.race.seen().best], [{ x: 0, y: lineAheadMm, turn: 0 }, null, null]);
  go.tick();
  go.lap(300);
  const first = go.race.seen();
  const round = 880 + 1000 + 1400 + 1000 + 520;
  assert.deepEqual([first.last?.kind, Math.abs((first.best?.ms ?? 0) - (round / 300) * 1000) < 3], ["first", true], `${first.best?.ms}`);
  assert.ok(first.lapMs !== null && first.lapMs < 1000, "and the next lap's begun already");
  assert.ok(first.rings.length >= 4 && first.next === 0);
  go.lap(200);
  assert.deepEqual([go.race.seen().last?.kind, go.race.seen().best?.ms], ["slower", first.best?.ms]);
  assert.ok((go.race.seen().last?.offMs ?? 0) > 4000);
  go.top(100);
  go.lap(400);
  go.lap(400);
  const last = go.race.seen();
  assert.deepEqual([last.last?.kind === "best" || last.last?.kind === "slower", last.best?.top, last.laps], [true, 100, 4]);
  assert.ok(Math.abs((last.best?.ms ?? 0) - (round / 400) * 1000) < 60, `${last.best?.ms}`);
  assert.deepEqual([go.store.read("pretend")?.best.ms, go.store.read("real"), go.store.read("pretend")?.rings.length], [last.best?.ms, null, first.rings.length], "the rings stay where the first lap put them");
  assert.deepEqual(last.best?.path.at(0)?.slice(0, 3), [0, 0, lineAheadMm]);
  assert.equal(last.best?.path.at(-1)?.[0], last.best?.ms);
});

test("a lap has to go round the way the first one did: cutting it short doesn't count, and backing over the line at the start is only a false start", () => {
  const { race, lap, to, set, tick } = rig();
  set(0, 0);
  race.act("start");
  tick();
  to(0, 300);
  to(0, 0);
  assert.deepEqual([race.seen().last, race.seen().lapMs, race.seen().best], [null, null, null], "a few centimetres and back is no lap");
  lap();
  const best = race.seen().best?.ms;
  to(0, 1000);
  to(400, 1000);
  to(400, -400);
  to(0, -400);
  to(0, 300);
  const cut = race.seen();
  assert.deepEqual([cut.last?.kind, cut.best?.ms, cut.next], ["missed", best, 0]);
  assert.notEqual(cut.lapMs, null, "crossing the line starts another");
  to(0, 0);
  assert.deepEqual([race.seen().last?.i, race.seen().lapMs], [cut.last?.i, null]);
  lap();
  assert.equal(race.seen().last?.kind === "missed", false);
});

test("the finish can be somewhere else: it goes where the robot stopped, the time is up to when it stopped, and later laps end there", () => {
  const { race, to, set, tick, wait } = rig();
  set(0, 0);
  assert.equal(race.act("finish"), "no lap");
  race.act("start");
  tick();
  assert.equal(race.act("finish"), "no lap");
  to(0, 500);
  assert.equal(race.act("finish"), "too short");
  to(0, 1500);
  for (let i = 0; i < 30; i += 1) {
    wait(100);
    tick();
  }
  assert.equal(race.act("finish"), null);
  const { best, finish, last, racing, lapMs } = race.seen();
  assert.deepEqual([last?.kind, finish, racing, lapMs], ["first", { x: 0, y: 1500, turn: 0 }, true, null]);
  assert.ok(Math.abs((best?.ms ?? 0) - 4600) < 3, `${best?.ms}`);
  assert.equal(race.act("finish"), null, "a second screen asking for the same press changes nothing");
  to(600, 1500);
  to(600, 0);
  to(0, 0);
  assert.equal(race.seen().lapMs, null);
  to(0, 1600, 340);
  assert.deepEqual([race.seen().last?.kind, race.seen().lapMs], ["best", null]);
});

test("where the robot counts from starting again: the pretend one is on its line at once, the real one has to be put back on it", () => {
  for (const want of ["pretend", "real"] as const) {
    const { race, set, tick, boot, to } = rig({ want });
    set(500, 200, 90);
    race.act("start");
    tick();
    to(1500, 200);
    to(1500, -800);
    to(100, -800);
    to(100, 200);
    to(700, 200);
    const best = race.seen().best?.ms;
    assert.ok(best !== undefined, want);
    boot("99999999");
    set(0, 0);
    const seen = race.seen();
    assert.deepEqual([seen.lined, seen.lapMs, seen.best?.ms, seen.best?.path.length === 0], [want === "pretend", null, best, want === "real"]);
    race.act("stop");
    assert.equal(race.act("again"), want === "pretend" ? null : "not lined up");
    const laid = { x: 500 + lineAheadMm, y: 200, turn: 90 };
    if (want === "pretend") assert.deepEqual(race.seen().start, laid);
    assert.equal(race.act("here"), null);
    assert.deepEqual([race.seen().lined, race.seen().start, race.seen().best?.ms], [true, { x: 0, y: lineAheadMm, turn: 0 }, best], "and the same lap is laid out from where it stands");
    tick();
    to(0, 1000);
    to(1000, 1000);
    to(1000, -400);
    to(0, -400);
    to(0, 200, 340);
    assert.equal(race.seen().last?.kind, "best", want);
    boot("77777777");
    set(0, 0);
    assert.deepEqual(race.seen().start, want === "pretend" ? laid : null, "lining the pretend one up lasts until it starts again from its own spot");
  }
});

test("a new start line keeps the old best lap until a lap's been finished from it", () => {
  const { race, lap, to, set, tick } = rig();
  set(0, 0);
  race.act("start");
  tick();
  lap();
  const best = race.seen().best?.ms;
  race.act("start");
  assert.equal(race.seen().best, null);
  race.act("stop");
  assert.deepEqual([race.seen().racing, race.seen().best?.ms], [false, best]);
  race.act("start");
  assert.equal(race.act("again"), null);
  assert.equal(race.seen().best?.ms, best);
  to(0, 0);
  set(0, 0);
  race.act("start");
  tick();
  to(0, 1500);
  assert.equal(race.act("finish"), null);
  assert.notEqual(race.seen().best?.ms, best);
});

test("a new start line's own lap is laid out from that line, not from where the old one was last lined up", () => {
  const { race, lap, to, set, tick } = rig();
  set(0, 0);
  race.act("start");
  tick();
  lap();
  set(100, 50);
  assert.equal(race.act("here"), null);
  assert.deepEqual(race.seen().start, { x: 100, y: 50 + lineAheadMm, turn: 0 });
  set(2000, 0);
  race.act("start");
  tick();
  to(2000, 1500);
  assert.equal(race.act("finish"), null);
  assert.deepEqual([race.seen().start, race.seen().finish], [{ x: 2000, y: lineAheadMm, turn: 0 }, { x: 2000, y: 1500, turn: 0 }]);
});

test("a lap ends with no time when the robot jumps, restarts or takes too long, and nothing's raced once it's over", () => {
  const go = () => {
    const one = rig();
    one.set(0, 0);
    one.race.act("start");
    one.tick();
    one.to(0, 800);
    assert.notEqual(one.race.seen().lapMs, null);
    return one;
  };
  const jumped = go();
  jumped.set(900, 900);
  assert.equal(jumped.race.seen().lapMs, null);
  const restarted = go();
  restarted.boot("99999999");
  restarted.tick();
  assert.equal(restarted.race.seen().lapMs, null);
  const slow = go();
  slow.wait(lapMostMs);
  slow.tick();
  assert.deepEqual([slow.race.seen().lapMs, slow.race.seen().racing], [null, true]);
  const off = go();
  const n = off.race.count();
  off.race.off();
  assert.deepEqual([off.race.seen().racing, off.race.seen().lined, off.race.act("start")], [false, false, "no robot"]);
  assert.notEqual(off.race.count(), n);
  const other = go();
  other.want("real");
  other.tick();
  assert.deepEqual([other.race.seen().racing, other.race.act("again")], [false, "nothing kept"]);
});

test("a lap that's over the longest there is by the time it crosses doesn't count, so what's saved can always be read back", () => {
  const { store, race, lap, to, set, tick, wait } = rig();
  set(0, 0);
  race.act("start");
  tick();
  to(0, 1000);
  to(1000, 1000);
  to(1000, -400);
  to(0, -400);
  to(0, 100);
  wait(lapMostMs - (race.seen().lapMs ?? 0) - 50);
  tick();
  assert.notEqual(race.seen().lapMs, null);
  to(0, 160);
  assert.deepEqual([race.seen().last, race.seen().best, (race.seen().lapMs ?? Infinity) < 1000], [null, null, true]);
  lap();
  assert.notEqual(readRaces(JSON.stringify({ v: 1, pretend: store.read("pretend"), real: null })), null);
});

test("edging over the line and back isn't a missed ring, even on a course so short its ring is within reach of the start", () => {
  const { race, to, set, tick } = rig();
  set(0, 0);
  race.act("start");
  tick();
  to(0, 800);
  assert.equal(race.act("finish"), null);
  const { last } = race.seen();
  to(600, 800);
  to(600, 0);
  to(0, 0);
  to(0, 300);
  assert.equal(race.seen().next, 1);
  to(0, 0);
  assert.deepEqual([race.seen().last, race.seen().lapMs], [last, null]);
});

test("a best lap that's forgotten while nobody's racing is news to the screens", async () => {
  const { store, race, lap, set, tick } = rig({ store: createRaceStore({ file: "/nowhere/none", save: async () => {} }) });
  set(0, 0);
  race.act("start");
  tick();
  lap();
  race.act("stop");
  tick();
  const n = race.count();
  await store.forget();
  tick();
  assert.notEqual(race.count(), n);
  const after = race.count();
  tick();
  assert.equal(race.count(), after);
});

test("the clock starts where the line was crossed between two messages, and a report that's come twice isn't a place", () => {
  const { race, set, tick, wait, place } = rig();
  set(0, 0);
  race.act("start");
  tick();
  wait(100);
  Object.assign(place, { y: 160 });
  tick();
  assert.equal(race.seen().lapMs, 25);
  wait(100);
  tick({ robot: { id: "r", name: "R", pretend: true, there: true, ageMs: 80, backMs: null } });
  assert.equal(race.seen().lapMs, 125);
  const late = rig();
  late.set(0, 0);
  late.race.act("start");
  late.tick();
  late.wait(100);
  late.again();
  late.wait(100);
  Object.assign(late.place, { y: 160 });
  late.tick({ robot: { id: "r", name: "R", pretend: true, there: true, ageMs: 40, backMs: null } });
  assert.equal(late.race.seen().lapMs, 80, "160 ms between the two that say where it is, over the line three quarters of the way, and heard 40 ms ago");
});

test("best laps are kept in a file, a damaged one is moved aside, one that can't be saved is said, and forgetting takes the file and the lap", async (t) => {
  const folder = await mkdtemp(join(tmpdir(), "drive-race-"));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const file = join(folder, "drive-race.json");
  const said: string[] = [];
  const note = (line: string) => void said.push(line);
  const store = createRaceStore({ file, note });
  await store.load();
  const { race, lap, set, tick } = rig({ store });
  set(0, 0);
  race.act("start");
  tick();
  lap();
  await store.settled();
  const again = createRaceStore({ file, note });
  await again.load();
  assert.deepEqual([again.read("pretend"), again.read("real"), said], [store.read("pretend"), null, []]);
  await store.forget();
  tick();
  assert.deepEqual([await readdir(folder), race.seen().racing, race.seen().best], [[], false, null]);
  for (const text of ["{", "[]", `{"v":2,"pretend":null,"real":null}`, JSON.stringify({ v: 1, real: null, pretend: { ...again.read("pretend"), best: { ms: 5, top: 60, path: [[0, 0, 0, 0], [5, 0, "1", 0]] } } }), JSON.stringify({ v: 1, real: null, pretend: { ...again.read("pretend"), best: { ms: 5, top: 60, path: [[5, 0, 0, 0], [0, 0, 1, 0]] } } })]) {
    await writeFile(file, text);
    const bad = createRaceStore({ file, note });
    await bad.load();
    assert.deepEqual([bad.read("pretend"), await readdir(folder), said.splice(0).length], [null, ["drive-race.json.bad"], 1], text);
    assert.equal(await readFile(`${file}.bad`, "utf8"), text);
  }
  assert.equal(readRaces(JSON.stringify({ v: 1, pretend: again.read("pretend"), real: null }))?.pretend?.boot, "51d00c7a");
  const full = createRaceStore({ file, note, save: async () => Promise.reject(new Error("the disk is full")) });
  full.keep("real", again.read("pretend") as RaceKept);
  await full.settled();
  assert.deepEqual([full.read("real")?.best.ms, said.length], [again.read("pretend")?.best.ms, 1], "it's still raced until a restart");
});
