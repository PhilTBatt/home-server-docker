import assert from "node:assert/strict";
import { test } from "node:test";
import { createLookCount } from "../benchcam/looks.js";
import { createHimself, homeFrom, type Himself, type Picked } from "./himself.js";
import { doesOf, endWords, readEnd, readGo, readMove, readPlan, selfLimits, selfMoves, selfSpeed, selfTimes, ways, type EndWhy, type Moved, type Much, type Way } from "./himself-shared.js";
import { createSession } from "./session.js";
import { usualSetup, type Report, type Sticks } from "./shared.js";
import { jpegOf } from "./test-jpeg.js";

const views = Array.from({ length: 14 }, (_, view) => jpegOf(160, 120, (x, y) => 128 + 90 * Math.sin((x * (view + 2)) / 23 + view) * Math.cos((y * (view + 1)) / 31 + view * 2)));
const dark = jpegOf(160, 120, () => 3);

function rig(options: { most?: number; frameEveryMs?: number; top?: number } = {}) {
  let at = 1_000_000;
  const facts = { guest: false, locked: false, bedtime: false, robot: true, camera: true, mm: 2000 as number | null, sweep: true, rolls: true, stopped: null as Report["stopped"], view: 0, boot: "51d00c7a", backMs: 0, picture: null as Buffer | null };
  const ended: EndWhy[] = [];
  const session = createSession({ now: () => at, setup: { ...usualSetup, top: options.top ?? 60 }, turned: (_on, why) => void (why !== null && himself.off(why)) });
  const himself: Himself = createHimself({ session, now: () => at, guest: () => facts.guest, locked: () => facts.locked, bedtime: () => facts.bedtime, looks: createLookCount(options.most ?? selfLimits.picturesADay), ended: ({ why }) => void ended.push(why) });
  let n = 0;
  let frameAt = 0;
  let robotAt = 0;
  let rolling = false;
  let late = false;
  let place = { x: 0, y: 0, turn: 0 };
  const orders: { at: number; go: boolean; drive: number; spin: number; share: number }[] = [];
  const step = (): void => {
    at += 10;
    if (facts.camera && at - frameAt >= (options.frameEveryMs ?? 200)) {
      frameAt = at;
      session.picture("robot", "77aa01fe", facts.picture ?? (views[facts.view % views.length] as Buffer));
    }
    if (facts.robot && at - robotAt >= 50 + facts.backMs) {
      robotAt = at;
      session.robotTold("robot-1");
      at += facts.backMs === 0 ? 0 : facts.backMs;
      const order = session.robot("robot-1", "Rover", { v: 1, boot: facts.boot, n: (n += 1), got: 0, pretend: false, wheels: (rolling && facts.rolls) || late ? [0.3, 0.3] : [0, 0], stopped: facts.stopped, sweep: facts.sweep ? [{ a: 0, mm: facts.mm }] : [], at: place, battery: 5 });
      rolling = order.go;
      orders.push({ at, go: order.go, drive: order.drive, spin: order.spin, share: (Math.max(Math.abs(order.drive), Math.abs(order.spin)) * order.top) / 100 });
    }
    if (at % 50 === 0) {
      if (facts.locked) session.stop("locked");
      else if (facts.guest) session.stop("guests");
      session.tick();
      himself.tick();
    }
  };
  const pass = (ms: number): void => {
    const until = at + ms;
    while (at < until) step();
  };
  const until = (done: () => boolean, most = 10_000): boolean => {
    const from = at;
    while (!done()) {
      if (at - from > most) return false;
      step();
    }
    return true;
  };
  const begin = (): void => {
    session.start("real");
    session.ready("robot", { v: 1, boot: "77aa01fe", name: "Robot", kind: "phone", after: -1 });
    himself.signs("robot", "77aa01fe");
    pass(500);
  };
  const go = (goal: "look" | "find" | "back" | "forward" = "look"): string => {
    const did = himself.start({ goal, words: "have a look round" });
    assert.ok("go" in did, JSON.stringify(did));
    return did.go;
  };
  const look = (id: string): Picked | { why: string } => {
    let found: ReturnType<typeof himself.look> = "wait";
    until(() => (found = himself.look(id)) !== "wait", 6000);
    return found as unknown as Picked | { why: string };
  };
  const seen = (id: string): Picked => {
    const found = look(id);
    assert.ok("bytes" in found, JSON.stringify(found));
    return found;
  };
  const move = (id: string, way: Way, much: Much = "some"): Moved | { why: string } => {
    const picture = seen(id).picture;
    const planned = himself.plan({ go: id, picture, way, much, say: "Very well.", saw: "I think that's a wall." });
    assert.ok("does" in planned);
    const begun = himself.move(id, picture);
    if (begun !== "begun") return begun;
    until(() => himself.moved(id) !== null || !himself.isGoing(id));
    facts.view += 1;
    return himself.moved(id) ?? { why: himself.whyOver() };
  };
  const hand = (who = "pad-1") => {
    let count = 0;
    return (go: boolean, more: Partial<Sticks> = {}) => {
      const sticks: Sticks = { v: 1, boot: "9f3a1c2e", n: (count += 1), kind: "pad", go, drive: 0, slide: 0, spin: 0, buttons: 0, ...more };
      himself.touched(who, sticks);
      return session.sticks(who, who, sticks);
    };
  };
  return { skip: (ms: number) => void (at += ms), himself, session, facts, orders, ended, pass, until, begin, go, look, seen, move, hand, now: () => at, setPlace: (next: typeof place) => void (place = next), setRolling: (on: boolean) => void (late = on), moving: () => session.order().go };
}

const planned = (one: ReturnType<typeof rig>, id: string, way: Way = "forward", much: Much = "some"): number => {
  const { picture } = one.seen(id);
  assert.ok("does" in one.himself.plan({ go: id, picture, way, much, say: "", saw: "" }));
  return picture;
};
const midMove = (one: ReturnType<typeof rig>, id: string, way: Way = "forward"): void => {
  const picture = planned(one, id, way);
  assert.equal(one.himself.move(id, picture), "begun");
  assert.ok(one.until(() => one.moving(), 2000), "he never set off");
  one.pass(200);
  assert.equal(one.moving(), true);
};

test("one look, one plan, one move of the hub's own length and speed, then he stands still until he's looked again", () => {
  const one = rig();
  one.begin();
  const id = one.go();
  one.orders.length = 0;
  const did = one.move(id, "forward") as Moved;
  assert.deepEqual([did.did, did.why], ["all", null]);
  assert.ok(did.ms <= selfTimes.moveMostMs);
  const going = one.orders.filter((order) => order.go);
  assert.ok(going.length > 20);
  assert.ok(going.every((order) => order.share <= selfSpeed.forward && order.spin === 0 && order.drive > 0));
  assert.ok((going.at(-1)?.at ?? 0) - (going[0]?.at ?? 0) <= selfTimes.moveMostMs + 50);
  one.pass(5000);
  assert.equal(one.moving(), false);
  assert.deepEqual(one.himself.move(id, 1), { why: "over" });
});

test("no way he can ask for is ever longer or faster than the hub's own limits, whatever top speed is set", () => {
  for (const top of [20, 40, 60, 80, 100])
    for (const way of ways)
      for (const much of ["little", "some"] as const) {
        const one = rig({ top });
        one.begin();
        const id = one.go();
        if (way === "back") one.move(id, "forward");
        one.orders.length = 0;
        const did = one.move(id, way, much) as Moved;
        assert.ok(did.ms <= selfTimes.moveMostMs, `${way} ${much} at ${top}`);
        assert.ok(one.orders.every((order) => order.share <= (way === "forward" ? selfSpeed.forward : selfSpeed.turn) + 1e-9), `${way} ${much} at ${top}`);
        if (way === "stay") assert.ok(one.orders.every((order) => !order.go));
        else assert.ok(one.orders.some((order) => order.go), `${way} ${much} at ${top} never moved`);
      }
  assert.ok(Object.values(selfMoves).every((much) => Math.max(...Object.values(much)) <= selfTimes.moveMostMs));
});

test("the hub refuses a plan with a speed, a time or anything else added, and one that isn't on the list", () => {
  const good = { go: "0123abcd", picture: 3, way: "forward", much: "some", say: "", saw: "" };
  assert.deepEqual(readPlan(good), good);
  for (const bad of [{ ...good, ms: 9000 }, { ...good, speed: 1 }, { ...good, top: 100 }, { ...good, way: "full speed ahead" }, { ...good, much: "all the way" }, { ...good, much: 9000 }, { ...good, go: "x" }, { ...good, picture: -1 }, { ...good, picture: 1.5 }, { ...good, say: 4 }, { ...good, way: ["forward"] }, [good], null, "forward"]) assert.equal(readPlan(bad), null, JSON.stringify(bad));
  assert.equal(readGo({ goal: "outside", words: "go outside" }), null);
  assert.equal(readGo({ goal: "find", words: "" }), null);
  assert.equal(readMove({ go: "0123abcd", picture: 3, ms: 5000 }), null);
  assert.equal(readEnd({ why: "taken", say: "" }), null);
  const long = readPlan({ ...good, say: `one\u0000two\u202e${"a".repeat(500)}`, saw: "  a\n\nb  " });
  assert.ok(long !== null && long.say.length <= selfLimits.words && !/[\u0000\u202e]/.test(long.say) && long.saw === "a b");
});

test("a person's controller takes over at once, and he never takes it back by himself", () => {
  const touches: [string, (hand: ReturnType<ReturnType<typeof rig>["hand"]>) => void][] = [
    ["held", (hand) => void hand(true, { drive: 0.4 })],
    ["a button", (hand) => void hand(false, { buttons: 1 })],
    ["a push of the stick", (hand) => void hand(false, { drive: 0.3 })],
    ["a lean", (hand) => void hand(false, { slide: -0.3 })],
    ["a turn", (hand) => void hand(false, { spin: 0.2 })],
  ];
  for (const [name, touch] of touches) {
    const one = rig();
    one.begin();
    const hand = one.hand();
    hand(false);
    const id = one.go();
    midMove(one, id);
    touch(hand);
    assert.equal(one.himself.isOn(), false, name);
    assert.equal(one.session.look().driver?.id === "jarvis", false, name);
    assert.deepEqual(one.ended, ["taken"], name);
    if (name === "held") assert.deepEqual([one.moving(), one.session.look().driver?.id, one.session.order().drive], [true, "pad-1", 0.4]);
    else assert.equal(one.moving(), false, name);
    hand(false);
    one.pass(5000);
    assert.equal(one.moving(), false, name);
    assert.deepEqual(one.himself.move(id, 1), { why: "taken" });
    assert.deepEqual(one.look(id), { why: "taken" });
  }
});

test("a stick pushed ever so slowly stops him as surely as one that's shoved", () => {
  for (const overMs of [100, 350, 600, 1000, 3000])
    for (const axis of ["drive", "slide", "spin"] as const) {
      const one = rig();
      one.begin();
      const hand = one.hand();
      hand(false);
      one.go();
      for (let gone = 0; gone <= overMs && one.himself.isOn(); gone += 50) {
        one.pass(50);
        hand(false, { [axis]: Math.min(1, gone / overMs) });
      }
      assert.deepEqual(one.ended, ["taken"], `${axis} over ${overMs} ms`);
    }
});

test("no picture is handed over once guests, a lockdown or bedtime have begun, even before the next tick", () => {
  for (const [why, happen] of [["guests", { guest: true }], ["locked", { locked: true }], ["bedtime", { bedtime: true }]] as const) {
    const one = rig();
    one.begin();
    const id = one.go();
    one.seen(id);
    one.facts.view += 1;
    one.pass(600);
    Object.assign(one.facts, happen);
    assert.deepEqual(one.himself.look(id), { why });
    assert.equal(one.himself.told().day.used, 1);
  }
});

test("why he stopped is forgotten after 20 seconds, with nothing left ticking to do it", () => {
  const one = rig();
  one.begin();
  one.go();
  one.himself.end("found", "I think that's the door.");
  assert.equal(one.himself.told().ended?.say, "I think that's the door.");
  one.skip(selfTimes.endedKeptMs + 1);
  assert.equal(one.himself.told().ended, null);
});

test("a controller lying still, leaning, doesn't stop him, and one that's held keeps him from starting", () => {
  const one = rig();
  one.begin();
  const lying = one.hand("nunchuk-1");
  lying(false, { slide: 0.9, drive: -0.5 });
  const id = one.go();
  lying(false, { slide: 0.88, drive: -0.52 });
  assert.equal(one.himself.isGoing(id), true);
  const other = rig();
  other.begin();
  other.hand()(true);
  assert.deepEqual(other.himself.start({ goal: "look", words: "look" }), { why: "taken" });
});

test("guests, a lockdown, bedtime, drive mode ending and the menu each stop a move under way and end the go", () => {
  const ways: [EndWhy, (one: ReturnType<typeof rig>) => void][] = [
    ["guests", (one) => void (one.facts.guest = true)],
    ["locked", (one) => void (one.facts.locked = true)],
    ["bedtime", (one) => void (one.facts.bedtime = true)],
    ["stopped", (one) => one.session.stop("asked")],
    ["taken", (one) => void one.session.menu(true)],
    ["tipped", (one) => void (one.facts.stopped = "tipped")],
    ["low", (one) => void (one.facts.stopped = "low")],
    ["no-robot", (one) => void (one.facts.boot = "00000001")],
  ];
  for (const [why, happen] of ways) {
    const one = rig();
    one.begin();
    midMove(one, one.go());
    happen(one);
    const from = one.now();
    assert.ok(one.until(() => !one.moving(), 500), why);
    assert.ok(one.now() - from <= 110, `${why} took ${one.now() - from} ms`);
    one.pass(200);
    if (one.himself.isOn()) assert.fail(`${why} left him going`);
    assert.equal(one.himself.told().ended?.why, why);
    one.facts.stopped = null;
    one.pass(4000);
    assert.equal(one.moving(), false, why);
  }
});

test("he can't start with guests, in a lockdown, at bedtime, with drive mode off, with Record on, or with no robot or camera", () => {
  const ask = { goal: "look", words: "have a look round" } as const;
  const off = rig();
  assert.deepEqual(off.himself.start(ask), { why: "off" });
  for (const [why, happen] of [["guests", { guest: true }], ["locked", { locked: true }], ["bedtime", { bedtime: true }]] as const) {
    const one = rig();
    one.begin();
    Object.assign(one.facts, happen);
    assert.deepEqual(one.himself.start(ask), { why });
  }
  const filmed = rig();
  filmed.begin();
  filmed.session.film(true);
  assert.deepEqual(filmed.himself.start(ask), { why: "recording" });
  const gone = rig();
  gone.begin();
  gone.facts.robot = false;
  gone.pass(3000);
  assert.deepEqual(gone.himself.start(ask), { why: "no-robot" });
  const blind = rig();
  blind.session.start("real");
  blind.pass(500);
  assert.deepEqual(blind.himself.start(ask), { why: "no-picture" });
});

test("a camera page that hasn't said it can show he's looking is never looked through, and one swapped for such a page ends the go", () => {
  const one = rig();
  one.session.start("real");
  one.session.ready("robot", { v: 1, boot: "77aa01fe", name: "Robot", kind: "phone", after: -1 });
  one.pass(500);
  const ask = { goal: "look", words: "look" } as const;
  assert.deepEqual(one.himself.start(ask), { why: "no-sign" });
  one.himself.signs("robot", "00000000");
  one.himself.signs("camera-1", "77aa01fe");
  assert.deepEqual(one.himself.start(ask), { why: "no-sign" });
  one.himself.signs("robot", "77aa01fe");
  one.go();
  one.session.ready("robot", { v: 1, boot: "77aa01ff", name: "Robot", kind: "phone", after: -1 });
  one.pass(100);
  assert.deepEqual(one.ended, ["no-picture"]);
});

test("only the camera on the robot is looked through, never one round the room", () => {
  const one = rig();
  one.session.start("real");
  one.session.ready("camera-1", { v: 1, boot: "77aa01ff", name: "Shelf", kind: "board", after: -1 });
  one.pass(500);
  assert.deepEqual(one.himself.start({ goal: "look", words: "look" }), { why: "no-picture" });
});

test("something close in front stops him, and he doesn't set off towards it", () => {
  const one = rig();
  one.begin();
  const id = one.go();
  midMove(one, id);
  one.facts.mm = selfLimits.stopMm;
  assert.ok(one.until(() => !one.moving(), 200));
  assert.deepEqual([one.himself.moved(id)?.did, one.himself.moved(id)?.why], ["some", "near"]);
  one.facts.view += 1;
  one.facts.mm = selfLimits.startMm;
  assert.deepEqual(one.move(id, "forward"), { v: 1, did: "none", why: "near", ms: 0 });
  assert.equal((one.move(id, "left") as Moved).did, "all");
});

test("a third thing close in front in a row and he gives up", () => {
  const one = rig();
  one.begin();
  const id = one.go();
  one.facts.mm = 200;
  one.move(id, "forward");
  one.move(id, "forward");
  one.move(id, "forward");
  one.pass(100);
  assert.deepEqual(one.ended, ["close"]);
});

test("with the sensor saying nothing he won't go forward, and stops if it goes quiet on the way", () => {
  const one = rig();
  one.begin();
  const id = one.go();
  midMove(one, id);
  one.facts.sweep = false;
  assert.ok(one.until(() => !one.moving(), selfTimes.sensorMostMs + 200));
  assert.equal(one.himself.moved(id)?.why, "no-sensor");
  one.facts.view += 1;
  assert.deepEqual(one.move(id, "forward"), { v: 1, did: "none", why: "no-sensor", ms: 0 });
});

test("no echo at all isn't a clear way: he won't set off into silence, and stops when what he was hearing goes", () => {
  const one = rig();
  one.begin();
  const id = one.go();
  one.facts.mm = null;
  one.pass(1200);
  assert.deepEqual(one.move(id, "forward"), { v: 1, did: "none", why: "no-sensor", ms: 0 });
  assert.equal((one.move(id, "right") as Moved).did, "all", "but he can turn to look elsewhere");
  one.facts.mm = 2000;
  one.pass(400);
  midMove(one, id);
  one.facts.mm = null;
  assert.ok(one.until(() => !one.moving(), selfTimes.sensorMostMs + 200));
  assert.equal(one.himself.moved(id)?.why, "no-sensor");
});

test("a move the robot never made counts as none, and gives him no room to go back over", () => {
  const one = rig();
  one.begin();
  const id = one.go();
  one.facts.rolls = false;
  assert.deepEqual(one.move(id, "forward"), { v: 1, did: "none", why: "no-sensor", ms: 0 });
  one.facts.rolls = true;
  assert.equal((one.move(id, "back") as Moved).why, "no-room-behind");
});

test("on a slower signal a move whose wheels are heard of late still counts as made, with nothing told to move meanwhile", () => {
  const one = rig();
  one.begin();
  const id = one.go();
  one.facts.rolls = false;
  const picture = planned(one, id, "left", "little");
  one.himself.move(id, picture);
  assert.ok(one.until(() => one.moving(), 2000));
  assert.ok(one.until(() => !one.moving(), 2000));
  assert.equal(one.himself.moved(id), null, "he waits a moment to hear");
  one.setRolling(true);
  assert.ok(one.until(() => one.himself.moved(id) !== null, 500));
  assert.deepEqual([one.himself.moved(id)?.did, one.himself.moved(id)?.why], ["all", null]);
  assert.equal(one.moving(), false);
});

test("a picture that's gone old stops him, and he won't set off without a new one", () => {
  const one = rig();
  one.begin();
  const id = one.go();
  midMove(one, id);
  one.facts.camera = false;
  const from = one.now();
  assert.ok(one.until(() => !one.moving(), 3000));
  assert.ok(one.now() - from <= selfTimes.sightMostMs + 100, `${one.now() - from}`);
  assert.equal(one.himself.moved(id)?.why, "old-picture");
  assert.deepEqual(one.look(id), { why: "no-picture" });
});

test("a picture that took long to come counts from when the one before it landed, so a slow camera can't hide its age", () => {
  const one = rig({ frameEveryMs: 1200 });
  one.begin();
  const id = one.go();
  assert.deepEqual(one.look(id), { why: "no-picture" });
  assert.equal(one.orders.some((order) => order.go), false);
});

test("a plan from a picture that's too old, an earlier picture or a picture he's used is never moved on", () => {
  const one = rig();
  one.begin();
  const id = one.go();
  const { picture } = one.seen(id);
  one.pass(selfTimes.decideMostMs + 100);
  assert.deepEqual(one.himself.plan({ go: id, picture, way: "forward", much: "some", say: "", saw: "" }), { why: "over" });
  one.facts.view += 1;
  const next = planned(one, id);
  assert.deepEqual(one.himself.move(id, picture), { why: "over" });
  one.pass(selfTimes.decideMostMs + 100);
  one.himself.move(id, next);
  assert.deepEqual([one.himself.moved(id)?.did, one.himself.moved(id)?.why], ["none", "old-picture"]);
  assert.deepEqual(one.himself.move(id, next), { why: "over" });
  assert.equal(one.orders.some((order) => order.go), false);
});

test("a move asked for just in time, that then has to wait for a fresh picture, isn't made once the one he decided from is too old", () => {
  const one = rig();
  one.begin();
  const id = one.go();
  const picture = planned(one, id);
  one.pass(selfTimes.decideMostMs - 1_600);
  one.facts.camera = false;
  one.pass(1_300);
  assert.equal(one.himself.move(id, picture), "begun");
  one.pass(600);
  one.facts.camera = true;
  one.pass(600);
  assert.deepEqual([one.himself.moved(id)?.did, one.himself.moved(id)?.why], ["none", "old-picture"]);
  assert.equal(one.orders.some((order) => order.go), false);
});

test("if what's in front has changed since the picture he decided from, he looks again and doesn't move", () => {
  const one = rig();
  one.begin();
  const id = one.go();
  const picture = planned(one, id);
  one.facts.view += 5;
  one.pass(600);
  one.himself.move(id, picture);
  one.until(() => one.himself.moved(id) !== null);
  assert.deepEqual([one.himself.moved(id)?.did, one.himself.moved(id)?.why], ["none", "changed"]);
  assert.equal(one.orders.some((order) => order.go), false);
});

test("something that keeps moving in view, like a television, has him give up and not spend the go's pictures on it", () => {
  const one = rig();
  one.begin();
  const id = one.go();
  for (let i = 0; i < 3; i += 1) {
    const picture = planned(one, id);
    one.facts.view += 1;
    one.pass(600);
    one.himself.move(id, picture);
    one.until(() => one.himself.moved(id) !== null || !one.himself.isOn());
    one.facts.view += 1;
    one.pass(600);
  }
  assert.deepEqual([one.ended, one.orders.some((order) => order.go), one.himself.told().day.used], [["busy"], false, 3]);
});

test("backwards is only over ground he's just come forward over, and a turn forgets it", () => {
  const one = rig();
  one.begin();
  const id = one.go();
  assert.deepEqual(one.move(id, "back"), { v: 1, did: "none", why: "no-room-behind", ms: 0 });
  const forward = one.move(id, "forward", "little") as Moved;
  one.orders.length = 0;
  const back = one.move(id, "back") as Moved;
  assert.ok(back.ms > 0 && back.ms <= forward.ms + 50, `${back.ms} after ${forward.ms}`);
  one.move(id, "forward", "little");
  one.move(id, "left", "little");
  assert.equal((one.move(id, "back") as Moved).why, "no-room-behind");
});

test("he gives up after so many moves, so many pictures, so long, and the same view three times", () => {
  const moves = rig();
  moves.begin();
  const id = moves.go();
  for (let i = 0; i < selfLimits.moves; i += 1) assert.equal((moves.move(id, i % 2 === 0 ? "left" : "forward") as Moved).did, "all");
  assert.deepEqual(moves.look(id), { why: "moves" });

  const pictures = rig();
  pictures.begin();
  const second = pictures.go();
  for (let i = 0; i < selfLimits.pictures; i += 1) {
    pictures.seen(second);
    pictures.facts.view += 1;
    pictures.pass(500);
  }
  assert.deepEqual(pictures.look(second), { why: "pictures" });

  const long = rig();
  long.begin();
  const third = long.go();
  for (let gone = 0; gone < selfTimes.goMostMs + 1000; gone += 5000) {
    long.pass(5000);
    long.himself.hold(third);
  }
  assert.deepEqual(long.ended, ["time"]);

  const same = rig();
  same.begin();
  const fourth = same.go();
  same.seen(fourth);
  same.seen(fourth);
  assert.deepEqual(same.look(fourth), { why: "same" });
});

test("being held while he thinks, as when he's spoken to, isn't trying and failing: he may look again as often as his pictures allow", () => {
  const one = rig();
  one.begin();
  const id = one.go();
  for (let turn = 0; turn < 5; turn++) {
    one.seen(id);
    assert.equal(one.himself.hold(id), true);
    one.pass(300);
  }
  assert.equal(one.himself.isGoing(id), true);
  one.facts.camera = false;
  one.pass(1_500);
  assert.equal(one.himself.look(id), "wait");
  one.himself.hold(id);
  one.pass(selfTimes.lookWaitMs + 500);
  assert.equal(one.himself.look(id), "wait", "the wait for a picture starts again after a hold");
});

test("wheels that slip on the spot count as the same view, whatever the robot's own count says it turned", () => {
  const one = rig();
  one.begin();
  const id = one.go();
  for (let turn = 1; turn <= 2; turn += 1) {
    assert.equal((one.move(id, "left") as Moved).did, "all");
    one.facts.view = 0;
    one.setPlace({ x: 0, y: 0, turn: 360 - 60 * turn });
    one.pass(400);
  }
  assert.deepEqual(one.look(id), { why: "same" });
});

test("a dark lens is never sent, and he says he can't see", () => {
  const one = rig();
  one.begin();
  one.facts.picture = dark;
  const id = one.go();
  assert.deepEqual(one.look(id), { why: "no-picture" });
  assert.equal(one.himself.told().day.used, 0);
});

test("the day's pictures run out, and a new day starts again", () => {
  const one = rig({ most: 2 });
  one.begin();
  const id = one.go();
  one.seen(id);
  one.facts.view += 1;
  one.pass(400);
  one.seen(id);
  one.facts.view += 1;
  one.pass(400);
  assert.deepEqual(one.look(id), { why: "day" });
  assert.deepEqual(one.himself.start({ goal: "look", words: "look" }), { why: "day" });
  assert.deepEqual(one.himself.told().day, { used: 2, most: 2 });
});

test("a signal that's too slow stops him and ends the go", () => {
  const one = rig();
  one.begin();
  const id = one.go();
  midMove(one, id);
  one.facts.backMs = selfTimes.signalMostMs + 200;
  assert.ok(one.until(() => !one.moving(), 2500));
  assert.ok(one.until(() => !one.himself.isOn(), 8000));
  assert.deepEqual(one.ended, ["slow"]);
});

test("a robot that goes quiet stops the move before the hub counts it as gone", () => {
  const one = rig();
  one.begin();
  const id = one.go();
  midMove(one, id, "left");
  one.facts.robot = false;
  const from = one.now();
  assert.ok(one.until(() => !one.moving(), 3000));
  assert.ok(one.now() - from <= selfTimes.robotQuietMs + 100);
  assert.equal(one.himself.moved(id)?.why, "no-sensor");
});

test("one hiccup on the robot's Wi-Fi stops that move and not the whole go", () => {
  const one = rig();
  one.begin();
  const id = one.go();
  midMove(one, id);
  one.facts.stopped = "quiet";
  assert.ok(one.until(() => !one.moving(), 200));
  one.facts.stopped = null;
  assert.deepEqual([one.himself.moved(id)?.did, one.himself.moved(id)?.why, one.himself.isGoing(id)], ["some", "no-sensor", true]);
  one.pass(1000);
  assert.equal(one.moving(), false, "and it doesn't carry on with what was left of it");
  one.facts.view += 1;
  assert.equal((one.move(id, "left") as Moved).did, "all");
});

test("any controller's button stops him, even one that's meant for the wall", () => {
  const one = rig();
  one.begin();
  midMove(one, one.go());
  one.himself.pressed();
  assert.deepEqual([one.moving(), one.ended], [false, ["taken"]]);
});

test("hold stops the move there and then, and nothing moves again from the picture he had", () => {
  const one = rig();
  one.begin();
  const id = one.go();
  midMove(one, id);
  assert.equal(one.himself.hold(id), true);
  assert.equal(one.moving(), false);
  assert.deepEqual([one.himself.moved(id)?.did, one.himself.moved(id)?.why], ["some", "held"]);
  const picture = one.himself.told().picture ?? -1;
  assert.deepEqual(one.himself.plan({ go: id, picture, way: "forward", much: "some", say: "", saw: "" }), { why: "over" });
  assert.deepEqual(one.himself.move(id, picture), { why: "over" });
  one.facts.view += 1;
  assert.equal((one.move(id, "left") as Moved).did, "all");
});

test("if his own code goes quiet the go ends by itself", () => {
  const one = rig();
  one.begin();
  one.go();
  one.pass(selfTimes.silentMostMs + 100);
  assert.deepEqual(one.ended, ["lost"]);
});

test("the first picture is one taken after the camera had been told he's looking, and each later one after he'd stopped", () => {
  const one = rig();
  one.begin();
  const from = one.now();
  const id = one.go();
  one.seen(id);
  assert.ok(one.now() - from >= selfTimes.signMs);
  one.facts.view += 1;
  one.pass(400);
  const picture = planned(one, id);
  one.himself.move(id, picture);
  one.until(() => one.himself.moved(id) !== null);
  const stoppedAt = one.now();
  one.facts.view += 1;
  one.seen(id);
  assert.ok(one.now() - stoppedAt >= selfTimes.settleMs);
});

test("the picture he decided from is there while the go's on and gone when it ends", () => {
  const one = rig();
  one.begin();
  const id = one.go();
  const seen = one.seen(id);
  assert.deepEqual(one.himself.frame(), { n: seen.picture, bytes: seen.bytes });
  one.himself.end("asked");
  assert.equal(one.himself.frame(), null);
  assert.deepEqual([one.himself.told().on, one.himself.told().ended?.say], [false, endWords.asked]);
  one.pass(100);
  assert.equal(JSON.stringify(one.himself.told()).includes("bytes"), false);
});

test("the way back to where he set off is worked out from the robot's own count", () => {
  assert.equal(homeFrom(null, { x: 0, y: 0, turn: 0 }), null);
  assert.deepEqual(homeFrom({ x: 0, y: 1000, turn: 0 }, { x: 0, y: 0, turn: 0 }), { way: "behind", degrees: 180, mm: 1000 });
  assert.deepEqual(homeFrom({ x: 0, y: 1000, turn: 90 }, { x: 0, y: 0, turn: 0 }), { way: "right", degrees: 90, mm: 1000 });
  assert.deepEqual(homeFrom({ x: 0, y: 1000, turn: 180 }, { x: 0, y: 0, turn: 0 }), { way: "ahead", degrees: 0, mm: 1000 });
  assert.deepEqual(homeFrom({ x: 500, y: 0, turn: 0 }, { x: 0, y: 0, turn: 0 }), { way: "left", degrees: 90, mm: 500 });
});

test("what a move is called comes from the hub's own words", () => {
  assert.equal(doesOf("forward", "little"), "forward a little");
  assert.equal(doesOf("stay", "some"), "stay here");
  assert.ok(Object.values(endWords).every((words) => words.endsWith(".") && words.length < 100));
});
