import assert from "node:assert/strict";
import { test } from "node:test";
import { createSession, handKeptMs, mostEyes, mostHands, mostScreens, realHeardMs, screenGoneMs, type Counts, type OffWhy } from "./session.js";
import { buttons, limits, times, type Echo, type Report, type Sticks } from "./shared.js";

const jpeg = (word: string) => Buffer.from(word);

function rig() {
  let at = 1_000_000;
  const turns: [boolean, OffWhy | null, Counts][] = [];
  let changes = 0;
  const session = createSession({ now: () => at, changed: () => void (changes += 1), turned: (...turn) => void turns.push(turn) });
  const wait = (ms: number, step = 50) => {
    for (let gone = 0; gone < ms; gone += step) {
      at += Math.min(step, ms - gone);
      session.tick();
    }
  };
  const hand = (who = "nunchuk-1", boot = "9f3a1c2e", kind: Sticks["kind"] = "nunchuk") => {
    let n = 0;
    return (go: boolean, drive = 0, more: Partial<Sticks> = {}) => session.sticks(who, `the ${who}`, { v: 1, boot, n: (n += 1), kind, go, drive, slide: 0, spin: 0, buttons: 0, ...more });
  };
  const robot = (id = "robot-1", pretend = false, boot = "51d00c7a") => {
    let n = 0;
    return (more: Partial<Report> = {}) => session.robot(id, `the ${id}`, { v: 1, boot, n: (n += 1), got: 0, pretend, wheels: [0, 0], stopped: null, sweep: [], at: null, battery: null, ...more });
  };
  const eye = (id: string, name: string, more: { boot?: string; kind?: "phone" | "board" | "pretend"; after?: number } = {}) => session.ready(id, { v: 1, boot: more.boot ?? "77aa01fe", name, kind: more.kind ?? "phone", after: more.after ?? -1 });
  return { session, wait, skip: (ms: number) => void (at += ms), hand, robot, eye, turns, changes: () => changes };
}

test("it starts off, turning it on needs asking, and stopping it twice is fine", () => {
  const { session, turns } = rig();
  assert.deepEqual([session.look().on, session.look().stopped, session.look().driver], [false, "off", null]);
  assert.equal(session.start("real").on, true);
  assert.equal(session.start("real").on, true);
  session.stop();
  session.stop();
  assert.deepEqual([session.isOn(), turns.map(([on, why]) => [on, why])], [false, [[true, null], [false, "asked"]]]);
});

test("holding go is how you drive: letting go stops it, and one that's already held when it's first heard waits until it's been let go", () => {
  const { session, hand, robot } = rig();
  session.start("real");
  const push = hand();
  const report = robot();
  assert.deepEqual([push(true, 1).yours, report().go], [false, false], "held from the start");
  push(false);
  assert.deepEqual([push(true, 0.6).yours, report().go, report().drive, session.look().stopped], [true, true, 0.6, null]);
  assert.deepEqual([push(false, 0.6).yours, report().go, report().drive, session.look().stopped], [true, false, 0, "let-go"]);
});

test("a controller that starts again while it's held is a new one, so it has to be let go before it drives", () => {
  const { session, hand, robot } = rig();
  session.start("real");
  const push = hand();
  push(false);
  push(true, 1);
  assert.equal(robot()().go, true);
  const again = hand("nunchuk-1", "aaaa0001");
  assert.equal(again(true, 1).yours, true, "it still has the controls");
  assert.equal(session.order().go, false);
  again(false);
  again(true, 0.4);
  assert.deepEqual([session.order().go, session.order().drive], [true, 0.4]);
});

test("sticks older than 300 ms are forgotten, so a controller that goes quiet stops the robot", () => {
  const { session, hand, skip } = rig();
  session.start("real");
  const push = hand();
  push(false);
  push(true, 1);
  skip(times.sticksOldMs);
  assert.equal(session.order().go, true);
  skip(1);
  assert.deepEqual([session.order().go, session.order().drive], [false, 0]);
});

test("the first to hold it drives, the rest are told it isn't theirs, and half a second after it's let go anyone can pick up", () => {
  const { session, hand, wait } = rig();
  session.start("real");
  const first = hand();
  const second = hand("page-1", "bbbb0002", "pad");
  first(false);
  second(false);
  first(true, 0.5);
  assert.deepEqual([second(false, -1).yours, session.order().drive], [false, 0.5]);
  first(false);
  assert.equal(second(true, -1).yours, false, "picked up a moment too soon");
  wait(times.handOverMs - 100);
  assert.equal(second(true, -1).yours, false);
  wait(150);
  assert.equal(session.look().driver, null, "nobody has it");
  assert.deepEqual([second(true, -0.4).yours, session.order().drive, session.look().driver?.name], [true, -0.4, "the page-1"], "it only had to wait");
});

test("a controller that's held while somebody else is driving, squashed under a cushion say, doesn't set off by itself when they stop: it has to be let go first", () => {
  const { session, hand, wait } = rig();
  session.start("real");
  const [driver, squashed] = [hand(), hand("pad", "bbbb0002", "pad")];
  driver(false);
  squashed(false);
  driver(true, 0.5);
  squashed(true, 1);
  driver(false);
  for (let gone = 0; gone < 3000; gone += 100) {
    wait(100);
    assert.equal(squashed(true, 1).yours, false);
    assert.equal(session.order().go, false);
  }
  driver(true, 0.5);
  assert.deepEqual([session.order().go, session.order().drive, session.look().driver?.id], [true, 0.5, "nunchuk-1"], "and it can't keep the controls from the one who was driving");
  driver(false);
  wait(times.handOverMs + 50);
  squashed(false);
  assert.deepEqual([squashed(true, 1).yours, session.order().drive], [true, 1]);
});

test("the server's clock being put back never keeps a stick or a picture alive", async (t) => {
  const session = createSession();
  const clock = Date.now;
  t.after(() => void (Date.now = clock));
  const say = (n: number, go: boolean) => session.sticks("nunchuk-1", "Nunchuk", { v: 1, boot: "9f3a1c2e", n, kind: "nunchuk", go, drive: 1, slide: 0, spin: 0, buttons: 0 });
  session.start("real");
  say(1, false);
  say(2, true);
  assert.equal(session.order().go, true);
  Date.now = () => clock() - 3_600_000;
  await new Promise((done) => setTimeout(done, times.sticksOldMs + 50));
  assert.equal(session.order().go, false);
});

test("a message that comes late or twice is left out", () => {
  const { session } = rig();
  session.start("real");
  const say = (n: number, go: boolean, drive: number, held = 0) => session.sticks("nunchuk-1", "Nunchuk", { v: 1, boot: "9f3a1c2e", n, kind: "nunchuk", go, drive, slide: 0, spin: 0, buttons: held });
  say(7, false, 0);
  say(9, true, 0.3);
  say(8, true, 1);
  say(9, true, 1);
  assert.equal(session.order().drive, 0.3);
  const top = session.setup().top;
  say(10, true, 0.3, buttons.faster);
  say(10, true, 0.3, 0);
  say(10, true, 0.3, buttons.faster);
  assert.equal(session.setup().top, top + limits.topStep);
});

test("a button counts once as it goes down, and what's held when a controller starts isn't a press", () => {
  const { session, hand } = rig();
  session.start("real");
  const push = hand();
  push(false, 0, { buttons: buttons.faster });
  assert.equal(session.setup().top, limits.topUsual, "held from the start");
  push(false);
  push(false, 0, { buttons: buttons.faster });
  push(false, 0, { buttons: buttons.faster | 2 ** 20 });
  assert.equal(session.setup().top, limits.topUsual + limits.topStep);
  for (let i = 0; i < 9; i += 1) for (const held of [0, buttons.faster]) push(false, 0, { buttons: held });
  assert.equal(session.setup().top, limits.topMost);
  for (let i = 0; i < 9; i += 1) for (const held of [0, buttons.slower]) push(false, 0, { buttons: held });
  assert.equal(session.setup().top, limits.topLeast);
  push(false);
  push(false, 0, { buttons: buttons.leave });
  assert.equal(session.isOn(), false);
});

test("someone else's buttons do nothing while it's being driven", () => {
  const { session, hand } = rig();
  session.start("real");
  const [driver, other] = [hand(), hand("controller-1", "cccc0003", "controller")];
  driver(false);
  other(false);
  driver(true, 1);
  other(false, 0, { buttons: buttons.leave | buttons.menu | buttons.faster });
  assert.deepEqual([session.isOn(), session.look().menu, session.setup().top], [true, false, limits.topUsual]);
});

test("nothing moves while the menu is open, whoever opened it moves the highlight, and it has to be let go after it shuts", () => {
  const { session, hand, robot } = rig();
  session.start("real");
  const push = hand();
  const report = robot();
  push(false);
  push(true, 1);
  report();
  push(true, 1, { buttons: buttons.menu });
  assert.deepEqual([session.look().menu, session.look().stopped, session.order().go], [true, "menu", false]);
  push(false, 0.8);
  assert.deepEqual([session.look().driver?.id, session.look().driver?.drive, session.look().driver?.go], ["nunchuk-1", 0.8, false]);
  push(true, 1);
  assert.deepEqual([session.look().driver?.go, session.order().go], [true, false], "go picks, and the robot stays put");
  assert.equal(session.menu(false).menu, false);
  push(true, 1);
  assert.equal(session.order().go, false, "still held from the menu");
  push(false);
  push(true, 0.7);
  assert.equal(session.order().drive, 0.7);
});

for (const [how, act] of [["pushes", (push: (go: boolean, drive?: number) => unknown) => push(false, -0.6)], ["presses go", (push: (go: boolean, drive?: number) => unknown) => push(true)]] as const)
  test(`a menu opened by a tap, with nobody driving, is worked by the first controller that ${how}, and by no other until it shuts`, () => {
    const { session, hand, wait } = rig();
    session.start("real");
    const [first, second] = [hand(), hand("handheld-1", "dddd0004", "handheld")];
    first(false);
    second(false);
    session.menu(true);
    first(false, 0.5);
    assert.equal(session.look().driver, null, "a nudge isn't a push");
    act(first);
    second(true, 1);
    assert.deepEqual([session.look().menu, session.look().driver?.id, session.order().go], [true, "nunchuk-1", false]);
    session.menu(false);
    first(false);
    second(false);
    wait(times.handOverMs + 50);
    session.menu(true);
    second(false, 1);
    assert.equal(session.look().driver?.id, "handheld-1");
  });

test("a menu isn't worked by a controller that was already held as it opened, and one that worked it and has gone leaves it to the next", () => {
  const { session, hand, wait } = rig();
  session.start("real");
  const [held, other] = [hand(), hand("handheld-1", "dddd0004", "handheld")];
  held(true);
  other(false);
  session.menu(true);
  held(true);
  assert.equal(session.look().driver, null);
  held(false, 1);
  assert.equal(session.look().driver?.id, "nunchuk-1");
  for (let gone = 0; gone <= handKeptMs; gone += 500) {
    wait(500);
    other(false);
  }
  other(false, -1);
  assert.equal(session.look().driver?.id, "handheld-1");
});

test("the order goes up by one when it changes and not otherwise, so a robot can say which it has", () => {
  const { session, hand } = rig();
  const push = hand();
  session.start("real");
  push(false);
  const { n } = session.order();
  push(false);
  assert.equal(session.order().n, n);
  push(true, 0.2);
  assert.equal(session.order().n, n + 1);
  session.set({ ...session.setup(), wheels: "three" });
  assert.deepEqual([session.order().n, session.order().wheels], [n + 2, "three"]);
});

test("the pretend robot waits while the real one's wanted, and the real one waits while the pretend one is", () => {
  const { session, robot, hand } = rig();
  const [real, pretend] = [robot(), robot("login", true, "0badcafe")];
  const push = hand();
  session.start("real");
  push(false);
  push(true, 1);
  assert.deepEqual([real().on, real().go, pretend().on, pretend().go, session.look().robot?.id], [true, true, false, false, "robot-1"]);
  session.start("pretend");
  assert.deepEqual([pretend().on, real().on, real().drive, session.look().robot?.pretend], [true, false, 0, true]);
});

test("a pretend robot isn't taken for the real one, even with no real one heard", () => {
  const { session, hand, robot } = rig();
  session.start("real");
  const push = hand();
  push(false);
  push(true, 1);
  const told = robot("login", true)();
  assert.deepEqual([told.on, told.go, told.drive, session.look().robot], [false, false, 0, null]);
});

test("off means off: nobody's driving, nothing heard or seen is left and no camera's wanted, though somebody was looking a moment ago", () => {
  const { session, hand, robot, eye } = rig();
  session.start("real");
  const push = hand();
  push(false);
  push(true, 1);
  robot()({ sweep: [{ a: 0, mm: 300 }] });
  eye("robot", "Robot");
  session.see("robot", -1);
  session.picture("robot", "77aa01fe", jpeg("one"));
  assert.deepEqual([session.look().echoes.length, session.look().cameras[0].ageMs, session.told("robot").want], [1, 0, true]);
  session.stop();
  const { driver, echoes, cameras, menu } = session.look();
  assert.deepEqual([driver, echoes, cameras[0].ageMs, menu, session.told("robot").want, session.order().go], [null, [], null, false, false, false]);
});

test("changing robots lets go of the controls, shuts the menu and forgets what was heard, so nothing carries on into the other one", () => {
  const { session, robot, hand } = rig();
  const push = hand();
  session.start("pretend");
  push(false);
  push(true, 1);
  robot("login", true)({ sweep: [{ a: 0, mm: 300 }] });
  assert.equal(session.order().go, true);
  const look = session.start("real");
  assert.deepEqual([look.driver, look.echoes, look.robot, look.menu, session.order().go], [null, [], null, false, false]);
  assert.equal(push(true, 1).yours, false, "still held from before");
  push(false);
  assert.equal(push(true, 1).yours, true);
});

for (const waiting of [false, true])
  test(`when one robot drops off and another ${waiting ? "that was already waiting is answered" : "reports"}, whoever's still holding has to let go before that one moves`, () => {
    const { session, hand, robot, skip } = rig();
    session.start("real");
    const push = hand();
    push(false);
    push(true, 1);
    assert.equal(robot("robot-1")().go, true);
    skip(times.robotGoneMs + 1);
    push(true, 1);
    const second = robot("robot-2");
    assert.equal(waiting ? session.orderFor("robot-2", { pretend: false }).go : second().go, false);
    push(true, 1);
    assert.deepEqual([second().go, session.look().robot?.id], [false, "robot-2"]);
    push(false);
    push(true, 1);
    assert.equal(second().go, true);
  });

test("one robot is driven at a time: a second one waits until the first has gone", () => {
  const { session, robot, hand, wait } = rig();
  const [first, second] = [robot(), robot("robot-2", false, "51d00c7b")];
  const push = hand();
  session.start("real");
  push(false);
  push(true, 1);
  assert.deepEqual([first().on, second().on, second().go, session.look().robot?.id], [true, false, false, "robot-1"]);
  wait(times.robotGoneMs + 50);
  assert.equal(session.look().stopped, "no-robot");
  assert.deepEqual([second().on, session.look().robot?.id], [true, "robot-2"]);
});

test("while it's off the real robot is the one remembered, unless it hasn't been heard for a minute", () => {
  const { session, robot, skip } = rig();
  const [real, pretend] = [robot(), robot("login", true, "0badcafe")];
  pretend();
  assert.equal(session.look().robot?.pretend, true);
  assert.equal(real().on, false);
  skip(realHeardMs);
  pretend();
  assert.deepEqual([session.look().robot?.pretend, session.look().robot?.ageMs], [false, realHeardMs]);
  skip(1);
  pretend();
  assert.equal(session.look().robot?.pretend, true);
});

test("a Nunchuk that's been put down leans all the way over, and that isn't a push: the menu's left to whoever picks something up", () => {
  const { session, hand, wait } = rig();
  session.start("real");
  const [down, pad] = [hand(), hand("page-1", "dddd0004", "pad")];
  down(false, -1);
  pad(false);
  session.menu(true);
  for (let i = 0; i < 20; i++) {
    wait(500);
    down(false, i % 2 === 0 ? -0.93 : -1);
    pad(false);
  }
  assert.equal(session.look().driver, null);
  pad(false, 0.7);
  assert.equal(session.look().driver?.id, "page-1");
  session.menu(false);
  session.menu(true);
  down(false, -0.4);
  assert.equal(session.look().driver, null);
  down(false, -0.8);
  assert.equal(session.look().driver?.id, "nunchuk-1", "picked up and pushed, it counts");
});

test("stopping it goes back to wanting the real robot, so its own cameras are the ones listed before the next drive", () => {
  const { session, eye } = rig();
  eye("room", "Room");
  eye("pretend-robot", "Robot", { kind: "pretend" });
  session.start("pretend");
  assert.deepEqual([session.look().want, session.look().cameras.map((one) => one.id)], ["pretend", ["pretend-robot"]]);
  session.stop();
  assert.deepEqual([session.wants(), session.look().want, session.look().cameras.map((one) => one.id)], ["real", "real", ["room"]]);
});

test("a robot that goes quiet is said to be gone, its own word for stopping is passed on, and a report that comes late is left out", () => {
  const { session, robot, wait } = rig();
  const report = robot();
  session.start("real");
  assert.equal(session.look().stopped, "no-robot");
  report({ stopped: "near", wheels: [0.1, 0.2, 0.3] });
  assert.deepEqual([session.look().stopped, session.look().wheels, session.look().robot?.there], ["near", [0.1, 0.2, 0.3], true]);
  session.robot("robot-1", "Robot", { v: 1, boot: "51d00c7a", n: 1, got: 0, pretend: false, wheels: [1, 1], stopped: null, sweep: [], at: null, battery: null });
  assert.equal(session.look().stopped, "near");
  wait(times.robotGoneMs + 50);
  assert.deepEqual([session.look().stopped, session.look().robot?.there, session.look().wheels], ["no-robot", false, []]);
});

test("how long the robot took to come back is told", () => {
  const { session, robot, skip } = rig();
  const report = robot();
  session.start("real");
  report();
  assert.equal(session.look().robot?.backMs, null);
  session.robotTold("robot-1");
  skip(35);
  report();
  assert.equal(session.look().robot?.backMs, 35);
});

test("what's heard is kept for three seconds and sixty at most, each with its own number, and the nearest thing ahead is told to a controller", () => {
  const { session, robot, hand, skip } = rig();
  const report = robot();
  session.start("real");
  const push = hand();
  report({ sweep: [{ a: -15, mm: 400 }, { a: 20, mm: 350 }, { a: 21, mm: 90 }, { a: 0, mm: null }], at: { x: 1, y: 2, turn: 3 } });
  assert.deepEqual(session.look().echoes.map(({ i, a, mm }) => [i, a, mm]), [[1, -15, 400], [2, 20, 350], [3, 21, 90], [4, 0, null]]);
  assert.deepEqual(session.look().echoes[0].at, { x: 1, y: 2, turn: 3 });
  assert.equal(push(false).near, 350);
  skip(1001);
  assert.equal(push(false).near, null);
  skip(times.echoKeptMs);
  assert.deepEqual(session.look().echoes, []);
  const nine: Echo[] = Array.from({ length: 9 }, () => ({ a: 0, mm: 100 }));
  for (let i = 0; i < 12; i += 1) report({ sweep: nine });
  assert.deepEqual([session.look().echoes.length, session.look().echoes.at(-1)?.i], [limits.echoesMost, 4 + 12 * 9]);
});

test("a camera is only told to send while it's on and somebody has asked for its picture in the last three seconds", () => {
  const { session, eye, skip } = rig();
  eye("robot", "Robot");
  assert.equal(session.told("robot").want, false);
  assert.equal(session.see("robot", -1), "no such camera", "drive mode is off");
  session.start("real");
  const before = session.told("robot");
  assert.equal(before.want, false);
  assert.equal(session.see("robot", -1), "nothing new");
  assert.deepEqual(session.told("robot"), { v: 1, n: before.n + 1, want: true, wide: limits.pictureWide, quality: limits.pictureQuality, everyMs: limits.pictureEveryMs });
  skip(times.watchedMs);
  assert.equal(session.told("robot").want, true);
  assert.equal(session.see("robot", -1, false), "nothing new", "looking again for the same ask isn't another ask");
  skip(1);
  assert.deepEqual([session.told("robot").want, session.told("robot").n], [false, before.n + 2]);
});

test("a picture nobody asked for isn't kept, one that was is shown once past the last, and an old number from before a restart still sees the next", () => {
  const { session, eye, skip } = rig();
  session.start("real");
  eye("robot", "Robot");
  session.picture("robot", "77aa01fe", jpeg("one"));
  assert.equal(session.see("robot", -1), "nothing new", "it came before anyone looked");
  session.picture("robot", "77aa01fe", jpeg("two"));
  const seen = session.see("robot", -1);
  assert.deepEqual(typeof seen === "object" ? [seen.n, String(seen.bytes), seen.ageMs] : seen, [1, "two", 0]);
  assert.equal(session.see("robot", 1), "nothing new");
  assert.equal(session.see("robot", 2), "nothing new", "a screen's second request asks one ahead, and waits for the picture after next");
  assert.equal(typeof session.see("robot", 3), "object", "two ahead is a number from before a restart");
  assert.equal(typeof session.see("robot", 500), "object");
  skip(times.pictureForgetMs + 1);
  assert.equal(session.see("robot", -1), "nothing new", "an old one isn't given, even before it's tidied away");
  assert.equal(session.picture("shed", "77aa01fe", jpeg("x")), "unknown");
});

test("the hub knows how far behind the worst screen is, it grows while that screen says nothing, and a screen that's gone stops counting", () => {
  const { session, skip, wait } = rig();
  session.watched("aa00aa00", 40);
  session.start("real");
  assert.equal(session.sight(), null, "what's said while it's off isn't kept, and nobody's watching yet");
  session.watched("aa00aa00", 40);
  session.watched("bb00bb00", 300);
  assert.equal(session.sight(), 300);
  assert.equal(session.sight("bb00bb00"), 40, "a screen that stopped showing the picture to be the controller isn't one of the others");
  skip(100);
  session.watched("bb00bb00", 20);
  assert.equal(session.sight(), 140, "the one that hasn't said anything since is the one that's behind now");
  skip(screenGoneMs - 100);
  assert.equal(session.sight(), 40 + screenGoneMs);
  session.watched("aa00aa00", null);
  assert.equal(session.sight(), 20 + screenGoneMs - 100, "one that says it's stopped showing the picture is out at once, one that only went quiet isn't");
  wait(101);
  assert.equal(session.sight(), null);
  for (let i = 0; i <= mostScreens; i += 1) session.watched(`${i}`, i === 0 ? 9_000 : i);
  assert.equal(session.sight(), mostScreens, "the one heard longest ago makes room");
  session.stop();
  session.start("real");
  assert.equal(session.sight(), null);
});

test("pictures are let go after five seconds, and at once when it goes off", () => {
  const { session, eye, wait } = rig();
  session.start("real");
  eye("robot", "Robot");
  const show = () => {
    session.see("robot", -1);
    session.picture("robot", "77aa01fe", jpeg("one"));
    return session.look().cameras[0];
  };
  assert.deepEqual([show().live, show().ageMs], [true, 0]);
  wait(times.pictureOldMs + 50);
  assert.equal(session.look().cameras[0].live, false);
  wait(times.pictureForgetMs - times.pictureOldMs);
  assert.deepEqual([session.look().cameras[0].ageMs, session.see("robot", -1)], [null, "nothing new"], "the picture itself is gone, not only hidden");
  show();
  session.stop();
  session.start("real");
  assert.equal(session.look().cameras[0].ageMs, null);
});

test("the newest camera with a name has it, and the one it took it from is told so and never fights back", () => {
  const { session, eye } = rig();
  session.start("real");
  eye("robot", "Robot");
  assert.equal(typeof eye("robot", "Robot", { boot: "88bb02ff" }), "object");
  assert.equal(eye("robot", "Robot", { after: 3 }), "taken");
  assert.equal(session.picture("robot", "77aa01fe", jpeg("x")), "taken");
  assert.deepEqual([session.owns("robot", "77aa01fe"), session.owns("robot", "88bb02ff")], [false, true]);
});

test("the robot's own camera comes first, next goes round, a pretend one isn't mixed in or asked to send, and one that's gone is left out", () => {
  const { session, eye, wait } = rig();
  session.start("real");
  eye("door", "Door");
  eye("room", "Room");
  eye("robot", "Robot");
  eye("pretend-robot", "Robot", { kind: "pretend" });
  assert.deepEqual([session.look().cameras.map((one) => one.id), session.look().view], [["robot", "door", "room"], "robot"]);
  assert.deepEqual([session.show("next")?.view, session.show("next")?.view, session.show("next")?.view, session.show("room")?.view], ["door", "room", "robot", "room"]);
  assert.deepEqual([session.show("shed"), session.show("pretend-robot"), session.see("pretend-robot", -1), session.told("pretend-robot").want], [null, null, "no such camera", false]);
  wait(times.eyeGoneMs - 1000);
  eye("door", "Door", { after: 0 });
  wait(1100);
  assert.deepEqual([session.look().cameras.map((one) => one.id), session.look().view], [["door"], "door"]);
  wait(times.eyeGoneMs + 100);
  assert.deepEqual([session.look().cameras, session.look().view, session.show("next")?.view], [[], null, null]);
});

test("it keeps so many cameras and controllers and no more, and forgets a controller that's been quiet", () => {
  const { session, eye, hand, wait, skip } = rig();
  session.start("real");
  for (let i = 0; i < mostEyes; i += 1) assert.equal(typeof eye(`eye-${i}`, `Eye ${i}`), "object");
  assert.equal(eye("one-more", "One more"), "full");
  assert.equal(typeof eye("eye-0", "Eye 0"), "object");
  skip(times.eyeGoneMs + 1);
  assert.equal(typeof eye("one-more", "One more"), "object", "the ones that have gone make room");
  assert.deepEqual([session.told("eye-1").n, session.owns("eye-1", "77aa01fe")], [0, false], "and are forgotten");
  const early = hand("early", "bbbb0001", "touch");
  early(false);
  const driver = hand();
  driver(false);
  driver(true, 1);
  for (let i = 0; i < mostHands * 3; i += 1) hand(`page-${i}`, "bbbb0002", "touch")(false);
  assert.equal(driver(true, 1).yours, true, "the driver isn't the one that's dropped");
  driver(false);
  wait(times.handOverMs + 50);
  assert.equal(early(true, 1).yours, false, "the one heard longest ago was, so it's new again");
  wait(handKeptMs + 100);
  assert.equal(driver(true, 1).yours, false, "held when it's heard again");
});

test("ten minutes with nobody driving turns it off, and driving starts the ten minutes again", () => {
  const { session, hand, wait, turns } = rig();
  session.start("real");
  const push = hand();
  wait(times.idleOffMs - 1000, 1000);
  push(false);
  push(true, 0.1);
  wait(times.idleOffMs, 1000);
  assert.equal(session.isOn(), true);
  wait(100);
  assert.deepEqual([session.isOn(), turns.at(-1)?.[1]], [false, "idle"]);
});

test("a screen that's waiting hears when the robot goes quiet, a camera stops and a stick is let go, and nothing else wakes it", () => {
  const { session, robot, eye, hand, wait } = rig();
  session.start("real");
  const push = hand();
  robot()();
  eye("robot", "Robot");
  session.see("robot", -1);
  session.picture("robot", "77aa01fe", jpeg("one"));
  push(false);
  push(true, 1);
  const seen = (ms: number) => {
    const before = session.count();
    wait(ms);
    return session.count() - before;
  };
  assert.ok(seen(times.sticksOldMs + 50) > 0, "the driver went quiet");
  assert.ok(seen(300) > 0, "nobody has the controls");
  assert.ok(seen(900) > 0, "the picture's old");
  assert.ok(seen(1000) > 0, "the robot's gone");
  seen(1000);
  assert.equal(seen(5000), 0);
});

test("recording makes that camera send with nobody watching, and keeps no picture from before it was pressed", () => {
  const { session, wait, eye } = rig();
  assert.equal(session.film(true), false, "not with drive mode off");
  session.start("real");
  const wanted = () => (eye("robot", "Robot") as { want: boolean }).want;
  const before = session.starts();
  eye("robot", "Robot");
  session.see("robot", -1);
  session.picture("robot", "77aa01fe", jpeg("before"));
  assert.equal(session.shown()?.bytes.toString(), "before");
  for (let gone = 0; gone < times.watchedMs + 100; gone += 500) {
    wait(500);
    eye("robot", "Robot");
  }
  assert.equal(wanted(), false);
  session.film(true);
  wait(50);
  assert.deepEqual([wanted(), session.shown()], [true, null]);
  session.picture("robot", "77aa01fe", jpeg("after"));
  assert.equal(session.shown()?.bytes.toString(), "after");
  session.film(false);
  for (let gone = 0; gone < times.watchedMs + 100; gone += 500) {
    wait(500);
    eye("robot", "Robot");
  }
  assert.equal(wanted(), false);
  session.stop();
  session.start("real");
  assert.deepEqual([session.filming(), session.starts() > before], [false, true]);
});

test("what's told as it goes off is how long and how many, and never what was in them", () => {
  const { session, hand, robot, eye, wait, turns } = rig();
  session.start("real");
  hand()(false, 0.7);
  robot()();
  eye("robot", "Robot");
  session.see("robot", -1);
  session.picture("robot", "77aa01fe", jpeg("one"));
  wait(2000);
  session.stop("locked");
  assert.deepEqual(turns.at(-1), [false, "locked", { ms: 2000, sticks: 1, reports: 1, pictures: 1 }]);
});

test("the battery and what the motors are told are shown while it's driven, and go when the robot's lost, starts again without them, or drive mode ends", () => {
  const { session, robot, wait } = rig();
  const live = { told: [1727, 1273], felt: [true, null] };
  const shown = () => [session.look().battery, session.look().live];
  const report = robot();
  session.start("real");
  report({ battery: 5.4, live });
  assert.deepEqual(shown(), [5.4, live]);
  report();
  assert.deepEqual(shown(), [null, null], "a report without it is not the last one's again");
  report({ battery: 5.4, live });
  robot("robot-1", false, "51d00c7b")();
  assert.deepEqual(shown(), [null, null], "it has started again");
  const again = robot("robot-1", false, "51d00c7c");
  again({ battery: 5.4, live });
  wait(times.robotGoneMs);
  assert.deepEqual(shown(), [5.4, live]);
  wait(50);
  assert.deepEqual([session.look().robot?.there, ...shown()], [false, null, null]);
  again({ battery: 5.4, live });
  session.stop();
  again({ battery: 5.4, live });
  assert.deepEqual([session.look().robot?.there, ...shown()], [true, null, null], "and none of it while drive mode's off");
});

test("the wiring is shown only while drive mode's on, stays through a change of robot, and is off again next time", () => {
  const { session } = rig();
  assert.equal(session.wiring(true).wiring, false);
  session.start("real");
  const before = session.count();
  assert.deepEqual([session.wiring(true).wiring, session.count()], [true, before + 1]);
  assert.deepEqual([session.wiring(true).wiring, session.count()], [true, before + 1], "the same again wakes nobody");
  assert.equal(session.start("pretend").wiring, true);
  assert.equal(session.wiring(false).wiring, false);
  session.wiring(true);
  session.stop();
  assert.equal(session.look().wiring, false);
  assert.equal(session.start("real").wiring, false);
});

test("a battery that jitters and pulses that change wake a waiting screen no more than the same reports without them, moving or still", () => {
  const counted = (extra: boolean, go: boolean) => {
    const { session, robot, hand, wait } = rig();
    session.start("real");
    const report = robot();
    const push = hand();
    push(false);
    const before = session.count();
    for (let i = 0; i < 40; i += 1) {
      if (go) push(true, 0.5);
      report({ wheels: go ? [0.5, 0.5] : [0, 0], ...(extra ? { battery: 5 + (i % 7) / 10, live: { told: [1500 + i, 1500 - i], felt: [i % 2 === 0, null] } } : {}) });
      wait(50);
    }
    return session.count() - before;
  };
  assert.equal(counted(true, true), counted(false, true));
  assert.equal(counted(true, false), counted(false, false));
  assert.ok(counted(true, false) <= 41, "one for each report");
});
