import assert from "node:assert/strict";
import { test } from "node:test";
import { createSession } from "./session.js";
import { usualSetup, type Echo, type Report, type Sticks } from "./shared.js";
import { createWander, pingsNow } from "./wander.js";
import { wanderEnds, wanderLimits, wanderSpeed, wanderTimes, wanderWords } from "./wander-shared.js";

type Room = (turn: number, y: number) => number | null;
const open: Room = () => 2000;

function rig(options: { room?: Room; top?: number } = {}) {
  let at = 1_000_000;
  const facts = { guest: false, locked: false, bedtime: false, robot: true, sweep: true, keep: true, room: options.room ?? open, stopped: null as Report["stopped"], boot: "51d00c7a", backMs: 0, };
  const session = createSession({ now: () => at, setup: { ...usualSetup, top: options.top ?? 60 }, turned: (_on, why) => void (why !== null && wander.off(why)) });
  const wander = createWander({ session, now: () => at, guest: () => facts.guest, locked: () => facts.locked, bedtime: () => facts.bedtime, random: () => 0 });
  const place = { x: 0, y: 0, turn: 0 };
  const orders: { at: number; go: boolean; drive: number; spin: number; doing: string | null }[] = [];
  let n = 0;
  let ping = 0;
  let sweep: Echo[] = [];
  let last = { drive: 0, spin: 0 };
  let id = "";
  const step = (): void => {
    at += 10;
    place.turn = (place.turn + last.spin * 1.5 + 360) % 360;
    place.y += last.drive * 3.5;
    if (facts.sweep && at % 80 === 0) {
      const a = [-45, -30, -15, 0, 15, 30, 45, 30, 15, 0, -15, -30][(ping += 1) % 12] ?? 0;
      sweep.push({ a, mm: facts.room(place.turn + a, place.y) });
    }
    if (facts.robot && at % 50 === 0) {
      session.robotTold("robot-1");
      at += facts.backMs;
      const order = session.robot("robot-1", "Rover", { v: 1, boot: facts.boot, n: (n += 1), got: 0, pretend: false, wheels: [0, 0], stopped: facts.stopped, sweep: sweep.slice(-9), at: { ...place }, battery: 5 });
      sweep = [];
      last = { drive: order.drive, spin: order.spin };
      orders.push({ at, go: order.go, drive: order.drive, spin: order.spin, doing: wander.told().doing });
    }
    if (at % 50 === 0) {
      if (facts.keep) wander.keep(id);
      session.tick();
      wander.tick();
    }
  };
  const pass = (ms: number): void => {
    for (const until = at + ms; at < until; ) step();
  };
  const until = (done: () => boolean, most = 20_000): number => {
    const from = at;
    while (!done()) {
      assert.ok(at - from <= most, `still waiting after ${most} ms: ${JSON.stringify(wander.told())}`);
      step();
    }
    return at - from;
  };
  const begin = (): void => {
    session.start("real");
    pass(300);
    const did = wander.start();
    assert.ok("go" in did, JSON.stringify(did));
    id = did.go;
  };
  const why = (): string | null => wander.told().ended?.why ?? null;
  return { session, wander, facts, orders, place, pass, until, begin, why, now: () => at };
}
const sticks = (more: Partial<Sticks> = {}): Sticks => ({ v: 1, boot: "aabbccdd", n: 1, kind: "pad", go: false, drive: 0, slide: 0, spin: 0, buttons: 0, ...more });

test("it looks before it moves, then goes forward no faster than it's let", () => {
  const it = rig();
  it.begin();
  it.pass(wanderTimes.lookMs - 100);
  assert.ok(it.orders.every((one) => !one.go));
  it.until(() => it.wander.told().doing === "forward");
  it.pass(500);
  const { drive } = it.orders.at(-1) ?? { drive: 0 };
  assert.ok(drive > 0 && (drive * 60) / 100 <= wanderSpeed.forward);
  const slow = rig({ top: 20 });
  slow.begin();
  slow.pass(2000);
  assert.equal(slow.orders.at(-1)?.drive, 1);
});

test("something ahead turns it towards the roomier side, the same way round until it's going again", () => {
  const it = rig({ room: (turn, y) => (((turn % 360) + 360) % 360 > 60 && ((turn % 360) + 360) % 360 < 200 ? 1500 : Math.max(20, 900 - y)) });
  it.begin();
  it.until(() => it.wander.told().doing === "turning");
  assert.ok(it.place.y <= 900 - wanderLimits.turnAtMm + 80, `${it.place.y}`);
  it.until(() => it.wander.told().doing === "forward");
  const spins = it.orders.filter((one) => one.spin !== 0);
  assert.ok(spins.length > 10 && spins.every((one) => one.spin > 0 && (one.spin * 60) / 100 <= wanderSpeed.turn && one.drive === 0));
  assert.ok(it.place.turn > 60 && it.place.turn < 200, `${it.place.turn}`);
});

test("nothing heard ahead only lets it creep a little way", () => {
  const it = rig({ room: (turn) => (Math.abs(((turn + 540) % 360) - 180) < 25 ? null : 1500) });
  it.begin();
  it.until(() => it.wander.told().doing === "forward");
  it.until(() => it.wander.told().doing === "turning");
  assert.ok(it.place.y > 0 && it.place.y <= wanderLimits.silentMostMm + 30, `${it.place.y}`);
  assert.ok(it.orders.every((one) => (one.drive * 60) / 100 <= wanderSpeed.creep));
});

test("a sensor that answers but never measures anything can't be crept along by signal gaps", () => {
  const it = rig({ room: () => null });
  it.begin();
  for (let round = 0; round < 60 && it.wander.isOn(); round += 1) {
    it.facts.robot = true;
    it.pass(1800);
    it.facts.robot = false;
    it.pass(700);
  }
  assert.ok(Math.abs(it.place.y) <= wanderLimits.silentMostMm + 60, `${it.place.y}`);
});

test("wheels that turn while nothing ahead gets nearer mean it's caught: it backs off, no further than it came, and turns", () => {
  const it = rig({ room: () => 1200 });
  it.begin();
  it.until(() => it.wander.told().doing === "backing");
  const from = it.place.y;
  assert.ok(from >= wanderLimits.sameMostMm, `${from}`);
  it.until(() => it.wander.told().doing === "turning");
  assert.ok(from - it.place.y > 100 && from - it.place.y <= wanderLimits.backMostMm + 30, `${from - it.place.y}`);
});

test("boxed in all round, it stops and says so", () => {
  const it = rig({ room: () => 300 });
  it.begin();
  it.until(() => !it.wander.isOn());
  assert.equal(it.why(), "boxed-in");
  assert.ok(it.orders.every((one) => one.drive === 0));
});

test("with no word from its sensor it never moves, and gives up", () => {
  const it = rig();
  it.facts.sweep = false;
  it.begin();
  const took = it.until(() => !it.wander.isOn());
  assert.equal(it.why(), "no-sensor");
  assert.ok(took <= wanderTimes.deafMostMs + 200);
  assert.ok(it.orders.every((one) => !one.go));
  const later = rig();
  later.begin();
  later.until(() => later.wander.told().doing === "forward");
  later.facts.sweep = false;
  later.pass(wanderTimes.echoMostMs + 200);
  assert.equal(later.orders.at(-1)?.go, false);
  later.until(() => !later.wander.isOn());
  assert.equal(later.why(), "no-sensor");
});

test("a sensor that goes quiet part way round a turn stops the turn, and hearing only the sides isn't a clear way", () => {
  const it = rig({ room: () => 300 });
  it.begin();
  it.until(() => it.wander.told().doing === "turning");
  it.facts.sweep = false;
  it.pass(wanderTimes.echoMostMs + 200);
  assert.equal(it.orders.at(-1)?.go, false);
  const sides = rig();
  sides.facts.sweep = false;
  sides.begin();
  for (let i = 0; i < 40; i += 1) {
    sides.session.robot("robot-1", "Rover", { v: 1, boot: "51d00c7a", n: 1000 + i, got: 0, pretend: false, wheels: [0, 0], stopped: null, sweep: [{ a: 45, mm: 2000 }], at: { x: 0, y: 0, turn: 0 }, battery: 5 });
    sides.facts.robot = false;
    sides.pass(50);
    assert.equal(sides.wander.told().doing, "looking");
  }
  assert.equal(sides.wander.isOn(), true);
  assert.ok(sides.orders.every((one) => !one.go) && !sides.session.order().go);
});

test("something close on one side turns it the other way, with the way ahead clear", () => {
  const it = rig({ room: (turn) => (Math.round(turn) === 45 ? 120 : 2000) });
  it.begin();
  it.until(() => it.wander.told().doing === "turning");
  it.pass(200);
  assert.ok((it.orders.at(-1)?.spin ?? 0) < 0);
  assert.equal(it.place.y, 0);
  const later = rig({ room: (turn, y) => (Math.round(turn) === -45 && y > 100 ? 120 : 2000 - y) });
  later.begin();
  later.until(() => later.wander.told().doing === "turning");
  assert.ok(later.place.y > 100 && later.place.y < 300, `${later.place.y}`);
  later.pass(200);
  assert.ok((later.orders.at(-1)?.spin ?? 0) > 0);
});

test("a robot that goes quiet is told to stand still in under a second, then it's over", () => {
  const it = rig();
  it.begin();
  it.pass(2000);
  it.facts.robot = false;
  it.pass(wanderTimes.robotQuietMs + 150);
  assert.equal(it.session.order().go, false);
  it.until(() => !it.wander.isOn());
  assert.equal(it.why(), "no-robot");
  const other = rig();
  other.begin();
  other.facts.boot = "00000001";
  other.pass(200);
  assert.equal(other.why(), "no-robot");
});

test("the screen that started it going quiet ends it, and only its own word keeps it", () => {
  const it = rig();
  it.begin();
  it.pass(1500);
  it.facts.keep = false;
  assert.equal(it.wander.keep("ffffffff"), false);
  const took = it.until(() => !it.wander.isOn());
  assert.ok(took <= wanderTimes.keepMostMs + 100, `${took}`);
  assert.equal(it.why(), "lost");
  it.pass(100);
  assert.equal(it.orders.at(-1)?.go, false);
});

test("a person's stick, button or menu takes over at once", () => {
  for (const hand of [sticks({ go: true, drive: -0.5 }), sticks({ drive: 0.3 }), sticks({ buttons: 1 })]) {
    const it = rig();
    it.begin();
    it.until(() => it.session.order().go);
    it.wander.touched("hand-pad", hand);
    assert.equal(it.why(), "taken");
    assert.equal(it.session.order().go, false);
    it.session.sticks("pad", "Pad", sticks({ n: 2 }));
    it.session.sticks("pad", "Pad", sticks({ n: 3, go: true, drive: -0.5 }));
    assert.equal(it.session.order().drive, -0.5);
  }
  const resting = rig();
  resting.wander.touched("hand-pad", sticks({ drive: 0.1 }));
  resting.begin();
  resting.wander.touched("hand-pad", sticks({ n: 2, drive: 0.12 }));
  assert.equal(resting.wander.isOn(), true);
  resting.session.menu(true);
  resting.pass(100);
  assert.equal(resting.why(), "taken");
  const pressed = rig();
  pressed.begin();
  pressed.wander.pressed();
  assert.equal(pressed.why(), "taken");
  const held = rig();
  held.session.start("real");
  held.pass(300);
  held.wander.touched("hand-pad", sticks({ go: true }));
  assert.deepEqual(held.wander.start(), { why: "taken" });
});

test("guests, a lockdown, bedtime, a tip, a flat battery, a slow signal, drive mode going off and three minutes each end it", () => {
  const ends: [string, (it: ReturnType<typeof rig>) => void][] = [
    ["guests", (it) => void (it.facts.guest = true)],
    ["locked", (it) => void (it.facts.locked = true)],
    ["bedtime", (it) => void (it.facts.bedtime = true)],
    ["tipped", (it) => void (it.facts.stopped = "tipped")],
    ["low", (it) => void (it.facts.stopped = "low")],
    ["slow", (it) => void (it.facts.backMs = 500)],
    ["stopped", (it) => it.session.stop()],
    ["guests", (it) => it.session.stop("guests")],
    ["asked", (it) => it.wander.stop()],
  ];
  for (const [why, how] of ends) {
    const it = rig();
    it.begin();
    it.pass(1500);
    how(it);
    it.until(() => !it.wander.isOn(), 8000);
    assert.equal(it.why(), why);
    assert.equal(it.session.order().go, false);
    assert.equal(it.wander.told().ended?.say, wanderWords[why as (typeof wanderEnds)[number]]);
  }
  const it = rig({ room: () => 1000 + ((it.now() / 50) % 1000) });
  it.begin();
  const took = it.until(() => !it.wander.isOn(), 200_000);
  assert.equal(it.why(), "time");
  assert.ok(took <= wanderTimes.goMostMs + 100);
  it.pass(wanderTimes.endedKeptMs + 100);
  assert.equal(it.wander.told().ended, null);
});

test("it won't start with drive mode off, no robot or guests here", () => {
  const it = rig();
  assert.deepEqual(it.wander.start(), { why: "off" });
  it.facts.robot = false;
  it.session.start("real");
  assert.deepEqual(it.wander.start(), { why: "no-robot" });
  it.facts.guest = true;
  assert.deepEqual(it.wander.start(), { why: "guests" });
});

test("what it heard before it turned or moved is put where it is now", () => {
  const [ping] = pingsNow({ at: { x: 0, y: 100, turn: 30 }, echoes: [{ i: 1, a: 0, mm: 500, at: { x: 0, y: 0, turn: 0 }, ageMs: 400 }] }, 1000);
  assert.deepEqual(ping, { by: -30, mm: 400, raw: 500, ageMs: 400 });
  assert.deepEqual(pingsNow({ at: null, echoes: [{ i: 1, a: 15, mm: null, at: null, ageMs: 1200 }] }, 1000), []);
});
