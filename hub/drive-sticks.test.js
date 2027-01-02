// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test, { mock } from "node:test";
import { buttons, calm, times } from "./drive-shared.js";
import { createSticks, evenly, extraOf, isNunchuk, kindNames, levelOf, padName, pushOf, readNunchuk, sticksRules, thumbOf, tiltOf, unknownPad, upOf } from "./drive-sticks.js";

/** @typedef {import("./drive-shared.js").Sticks} Sticks */
const { swap, menu, slower, faster, leave } = buttons;
const example = JSON.parse(readFileSync(new URL("./drive-examples.json", import.meta.url), "utf8")).sticks[0].body;

class Thing extends EventTarget {
  /** @type {Record<string, string>} */
  style = {};
  clientWidth = 100;
  className = "";
  /** @type {Thing[]} */
  inside = [];
  /** @param {string} name @param {string} value */
  setAttribute(name, value) {
    Object.assign(this, { [name]: value });
  }
  /** @param {Thing[]} more */
  append(...more) {
    this.inside.push(...more);
    for (const one of more) one.remove = () => void (this.inside = this.inside.filter((other) => other !== one));
  }
  remove() {}
}

/** @param {Partial<{ pads: any[], coarse: boolean, fine: boolean, angle: number, sensor: any, lift: boolean }>} [has] */
function openPage(has = {}) {
  mock.timers.enable({ apis: ["setInterval", "setTimeout", "Date"], now: 1000 });
  const page = /** @type {any} */ (new EventTarget());
  const pads = has.pads ?? [];
  const seen = { focus: true };
  page.document = Object.assign(new EventTarget(), { visibilityState: "visible", hasFocus: () => seen.focus, createElement: () => new Thing() });
  page.navigator = { getGamepads: () => pads };
  page.matchMedia = (/** @type {string} */ query) => ({ matches: query.includes("coarse") ? has.coarse === true : has.fine !== false });
  page.screen = { orientation: { angle: has.angle ?? 0 } };
  page.isSecureContext = true;
  page.DeviceOrientationEvent = "sensor" in has ? has.sensor : class {};
  const surface = new Thing();
  /** @type {{ at: number, body: Sticks }[]} */
  const sent = [];
  const hub = { takes: 0, fails: false, menu: false, age: /** @type {number | null} */ (null), over: 0, flying: 0, most: 0 };
  const send = async (/** @type {Sticks} */ body) => {
    sent.push({ at: Date.now(), body });
    if (hub.flying > 0) hub.over += 1;
    hub.flying += 1;
    hub.most = Math.max(hub.most, hub.flying);
    if (hub.takes > 0) await new Promise((done) => setTimeout(done, hub.takes));
    hub.flying -= 1;
    if (hub.fails) throw new Error("no hub");
    return { v: 1, on: true, menu: hub.menu };
  };
  const sticks = createSticks({ send, ageMs: () => hub.age, surface: /** @type {any} */ (surface), ...(has.lift === true ? { lift: true } : {}) }, { page, now: () => Date.now() });
  const go = async (/** @type {number} */ ms) => {
    for (let gone = 0; gone < ms; gone += 5) {
      mock.timers.tick(5);
      for (let i = 0; i < 8; i += 1) await Promise.resolve();
    }
  };
  const key = (/** @type {string} */ code, /** @type {boolean} */ on, more = {}) => {
    const event = Object.assign(new Event(on ? "keydown" : "keyup", { cancelable: true }), { code, repeat: false, ...more });
    page.dispatchEvent(event);
    return event;
  };
  const touch = (/** @type {number} */ which, /** @type {string} */ type, x = 0, y = 0, id = which + 1) => surface.inside[which]?.dispatchEvent(Object.assign(new Event(type), { pointerId: id, clientX: x, clientY: y }));
  const last = () => /** @type {{ at: number, body: Sticks }} */ (sent.at(-1)).body;
  return { page, pads, seen, surface, sent, hub, sticks, go, key, touch, last };
}

/** @param {string} id @param {number} axes @param {number} count @param {string} [mapping] */
const padOf = (id, axes, count, mapping = "") => ({ id, index: 0, connected: true, mapping, axes: Array.from({ length: axes }, () => 0), buttons: Array.from({ length: count }, () => ({ pressed: false, value: 0 })) });
/** @param {number} n @param {number} [push] */
const beatOf = (n, push = 0) => {
  let size = 26 + 2 * (Math.round(push * 7) + 7) + ((n % 4) >> 1);
  for (const old of [40, 55]) size += Number(size >= old);
  return ((n % 2 === 1 ? 1 : -1) * size) / 127;
};
/** @param {any} pad @param {number} at @param {boolean} on */
const press = (pad, at, on) => Object.assign(pad.buttons[at], { pressed: on, value: Number(on) });
const xbox = () => padOf("Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)", 4, 17, "standard");

test.afterEach(() => mock.timers.reset());

test("the keyboard does what the contract's table says, and only while it's a drive key by itself", async () => {
  const { sticks, go, key, last, sent, page } = openPage();
  sticks.start();
  await go(40);
  assert.deepEqual([sticks.now(), sent.length, last().go], [null, 1, false]);
  const space = key("Space", true);
  assert.equal(space.defaultPrevented, true, "the page doesn't scroll or press a button");
  for (const [code, what, value] of /** @type {[string, "drive" | "slide" | "spin", number][]} */ ([["KeyW", "drive", 1], ["KeyS", "drive", -1], ["KeyE", "slide", 1], ["KeyQ", "slide", -1], ["KeyD", "spin", 1], ["KeyA", "spin", -1]])) {
    key(code, true);
    await go(120);
    assert.deepEqual([last().kind, last().go, last().drive, last().slide, last().spin], ["keys", true, 0, 0, 0].with(["drive", "slide", "spin"].indexOf(what) + 2, value), code);
    key(code, false);
  }
  for (const [code, bit] of /** @type {[string, number][]} */ ([["KeyV", swap], ["Minus", slower], ["Equal", faster], ["KeyM", menu], ["Escape", leave]])) {
    const from = sent.length;
    key(code, true);
    key(code, false);
    await go(200);
    assert.deepEqual(sent.slice(from).map((one) => one.body.buttons).filter(Boolean), [bit], code);
  }
  key("KeyW", true, { ctrlKey: true });
  key("KeyS", true, { repeat: true });
  await go(100);
  assert.equal(last().drive, 0);
  const typed = Object.assign(new Event("keydown", { cancelable: true }), { code: "KeyW", repeat: false });
  Object.defineProperty(typed, "target", { value: { closest: () => ({}) } });
  page.dispatchEvent(typed);
  await go(100);
  assert.equal(last().drive, 0, "a letter typed in a box is a letter");
  key("MetaLeft", true, { key: "Meta" });
  await go(40);
  assert.equal(last().go, false, "a Mac says nothing about keys let go while Command's down, so they all are");
  key("MetaLeft", false, { key: "Meta" });
  key("Space", false);
  await go(40);
  assert.equal(last().go, false);
  assert.deepEqual(sticks.now(), { kind: "keys", name: "Keyboard", go: false, drive: 0, slide: 0, spin: 0, buttons: 0 });
});

test("an Xbox pad does what the contract's table says, and a trigger already held when it's first seen waits to be let go", async () => {
  const pad = xbox();
  press(pad, 7, true);
  press(pad, 3, true);
  const { sticks, go, last, sent } = openPage({ pads: [pad] });
  sticks.start();
  await go(300);
  assert.equal(sent.some((one) => one.body.go || one.body.buttons !== 0), false);
  press(pad, 7, false);
  press(pad, 3, false);
  await go(60);
  Object.assign(pad.buttons[7], { value: 0.3 });
  await go(100);
  assert.equal(last().go, false, "a trigger barely touched is nothing");
  press(pad, 7, true);
  pad.axes.splice(0, 4, 0.05, -1, 0, 0);
  await go(100);
  assert.deepEqual([last().kind, last().go], ["pad", true]);
  assert.ok(last().drive > 0.99 && Math.abs(last().slide) < 0.1);
  pad.axes.splice(0, 4, 1, 0, -1, 0);
  await go(100);
  assert.deepEqual([last().drive, last().slide, last().spin], [0, 1, -1]);
  pad.axes.splice(0, 4, 0.09, 0.09, 0.09, 0.09);
  await go(100);
  assert.deepEqual([last().drive, last().slide, last().spin], [0, 0, 0], "a worn stick at rest");
  for (const [at, bit] of /** @type {[number, number][]} */ ([[3, swap], [4, slower], [5, faster], [9, menu], [1, leave]])) {
    const from = sent.length;
    press(pad, at, true);
    await go(120);
    press(pad, at, false);
    await go(120);
    const bits = sent.slice(from).map((one) => one.body.buttons);
    assert.deepEqual([...new Set(bits)].filter(Boolean), [bit]);
    assert.equal(bits.filter((one, i) => one === bit && bits[i - 1] !== bit).length, 1, "one press");
  }
  assert.equal(sticks.now()?.name, "Xbox controller");
});

test("the Nunchuk's Pico plugged in is read the same whichever way a browser numbers it, and one that stops talking lets go", async () => {
  const computer = [7, 6, 11, 13, 14], phone = [5, 4, 9, 10, 11];
  const layouts = /** @type {[string, number, number, number, number[]][]} */ ([
    ["Home Hub Nunchuk (Vendor: 2e8a Product: 0005)", 6, 16, 5, computer],
    ["MicroPython Home Hub Nunchuk (Vendor: 2e8a Product: 0005)", 4, 16, 3, computer],
    ["MicroPython Home Hub Nunchuk (Vendor: 2e8a Product: 0005)", 4, 17, 3, phone],
    ["MicroPython Home Hub Nunchuk (Vendor: 2e8a Product: 0005)", 4, 19, 3, phone],
  ]);
  for (const [id, axes, count, beat, [z = 0, ...rest]] of layouts) {
    const pad = padOf(id, axes, count);
    assert.equal(isNunchuk(id), true);
    const { sticks, go, last, sent } = openPage({ pads: [pad] });
    let beating = true, beats = 0, push = 0;
    const alive = async (/** @type {number} */ ms) => {
      for (let gone = 0; gone < ms; gone += 40) {
        const size = beatOf(beats++, push);
        if (beating) pad.axes[beat] = axes === 4 && count === 16 ? (Math.sign(size) * (Math.abs(size) * 127 - 15)) / 97 : size;
        await go(40);
      }
    };
    press(pad, z, true);
    sticks.start();
    await alive(200);
    assert.equal(sent.some((one) => one.body.go), false, "held as it was plugged in");
    press(pad, z, false);
    await alive(count > 16 ? 320 : 80);
    press(pad, z, true);
    pad.axes.splice(0, 3, -0.2, -0.6, 0.3);
    await alive(120);
    const { kind, go: held, drive, slide, spin } = last();
    assert.deepEqual([kind, held, drive, slide, spin], ["nunchuk", true, 0.6, -0.2, 0.3], `${axes} axes and ${count} buttons`);
    for (const [i, bit] of [swap, menu, slower, faster].entries()) {
      const from = sent.length, at = rest[i] ?? 0;
      press(pad, at, true);
      await alive(120);
      press(pad, at, false);
      await alive(120);
      assert.deepEqual([...new Set(sent.slice(from).map((one) => one.body.buttons))].filter(Boolean), [bit]);
    }
    for (const to of [1, -0.571, 0]) {
      push = to;
      await alive(80);
      assert.equal(sticks.now()?.y, to, "the stick's up and down come in the beat");
    }
    beating = false;
    const stuck = Date.now();
    await alive(480);
    const stopped = sent.find((one) => one.at > stuck && !one.body.go);
    assert.ok(stopped !== undefined && stopped.at - stuck <= sticksRules.beatOldMs + 100, "the Pico hung with Z held");
    assert.equal(last().drive, 0);
    beating = true;
    await alive(120);
    assert.equal(last().go, true, "a hiccup is over as soon as it talks again");
    sticks.stop();
    mock.timers.reset();
  }
  assert.deepEqual(readNunchuk(padOf("Nunchuk", 4, 16)), { go: false, drive: 0, slide: 0, spin: 0, buttons: 0, y: 0 });
  for (let n = 0; n < 4; n += 1) for (let step = -7; step <= 7; step += 1) assert.equal(pushOf(beatOf(n, step / 7)), Math.round((step / 7) * 1000) / 1000 || 0);
  for (const old of [25, 40, 55]) assert.equal(pushOf(old / 127) || pushOf(-old / 127), 0, "a Pico with the older program is a stick at rest");
});

test("a Nunchuk that works only the hub, on a phone: its first moment is nobody's push, a crumb Android keeps back is still, and the menu, slower and faster come in the beat", async () => {
  const pad = padOf("MicroPython Home Hub Nunchuk, hub only (Vendor: 2e8a Product: 0005)", 4, 17);
  const { sticks, go, last, sent } = openPage({ pads: [pad] });
  let beats = 0, push = 0, tap = 0;
  const alive = async (/** @type {number} */ ms) => {
    for (let gone = 0; gone < ms; gone += 40) {
      pad.axes[3] = tap === 0 ? beatOf(beats++, push) : ((beats++ % 2 === 0 ? 1 : -1) * tap) / 127;
      await go(40);
    }
  };
  const pull = (/** @type {number} */ lean, /** @type {number} */ fore) => [lean, fore].forEach((one, i) => Object.assign(pad.buttons[6 + i], { pressed: true, value: (one + 1) / 2 }));
  pad.axes[3] = 0.4;
  sticks.start();
  await go(40);
  pad.axes[3] = 0;
  press(pad, 5, true);
  await go(200);
  assert.equal(sent.some((one) => one.body.go || one.body.drive !== 0), false, "a page just come back to reads noughts, which on a trigger is hard over");
  press(pad, 5, false);
  pull(0, 0);
  await alive(320);
  press(pad, 5, true);
  pull(0.25, -0.5);
  await alive(120);
  assert.deepEqual([last().kind, last().go, last().drive, last().slide], ["nunchuk", true, 0.5, 0.25]);
  pull(-3 / 127, 3 / 127);
  await alive(120);
  assert.deepEqual([last().go, last().drive, last().slide], [true, 0, 0], "Android keeps back a move that small, so level can read as a crawl");
  push = 1;
  await alive(80);
  for (const [size, bit] of /** @type {[number, number][]} */ ([[18, menu], [19, slower], [20, faster]])) {
    const from = sent.length;
    tap = size;
    await alive(120);
    assert.equal(sticks.now()?.y, 1, "the stick stays where it was meanwhile");
    tap = 0;
    await alive(120);
    assert.deepEqual([...new Set(sent.slice(from).map((one) => one.body.buttons))].filter(Boolean), [bit]);
  }
  sticks.stop();
});

test("Z held as a phone's page comes back is never a new press, though Android says it again, and one let go for a moment is", async () => {
  for (const id of ["Home Hub Nunchuk", "Home Hub Nunchuk, hub only"]) {
    const pad = padOf(id, 4, 17);
    const { sticks, go, sent } = openPage({ pads: [pad] });
    let beats = 0;
    const alive = async (/** @type {number} */ ms) => {
      for (let gone = 0; gone < ms; gone += 20) {
        pad.axes[3] = beatOf(beats++);
        await go(20);
      }
    };
    sticks.start();
    await alive(80);
    press(pad, 5, true);
    await alive(400);
    assert.equal(sent.some((one) => one.body.go), false, "Chrome starts it at let go, and the repeat comes after");
    press(pad, 5, false);
    await alive(300);
    press(pad, 5, true);
    await alive(60);
    assert.equal(sent.at(-1)?.body.go, true);
    press(pad, 5, false);
    await alive(40);
    press(pad, 5, true);
    await alive(60);
    assert.equal(sent.at(-1)?.body.go, true, "after the first, a quick one counts");
    sticks.stop();
    mock.timers.reset();
  }
});

test("the Nunchuk's own way in: its messages carry the stick, go at once when it's pushed and let go, and slow down only while it's driving", async () => {
  const pad = padOf("Home Hub Nunchuk", 6, 16);
  let beats = 0, push = 0;
  const { page, go, hub, sent } = openPage({ pads: [pad] });
  /** @type {any[]} */
  const got = [];
  const answer = { set: "menus" };
  const sticks = createSticks({ send: () => assert.fail("only through its own"), hand: (one) => (got.push(one), { ...answer }), only: true, ageMs: () => hub.age }, { page, now: () => Date.now() });
  const alive = async (/** @type {number} */ ms) => {
    for (let gone = 0; gone < ms; gone += 40) {
      pad.axes[5] = beatOf(beats++, push);
      await go(40);
    }
  };
  sticks.start();
  page.dispatchEvent(Object.assign(new Event("keydown", { cancelable: true }), { code: "Space" }));
  await alive(400);
  assert.ok(got.length <= 2 && got.every((one) => !one.go && one.kind === "nunchuk" && one.y === 0), "the keyboard isn't his to send here");
  push = 1;
  const before = got.length;
  await alive(400);
  const fast = got.slice(before);
  assert.ok(fast.length >= 6 && fast.slice(1).every((one) => one.y === 1), `${fast.length} while it's pushed`);
  push = 0;
  await alive(80);
  assert.equal(got.at(-1).y, 0, "back in the middle is said at once");
  hub.age = 5000;
  await alive(40);
  press(pad, 7, true);
  push = 1;
  await alive(120);
  assert.deepEqual([got.at(-1).go, got.at(-1).y], [true, 1], "an old picture is nothing to a menu");
  answer.set = "robot";
  await alive(160);
  assert.ok(got.at(-1).y < 0.5, "but it slows the robot");
  pad.connected = false;
  await go(100);
  assert.deepEqual([got.at(-1).go, sent.length], [false, 0], "pulled out with Z held, the hub's told");
  const gone = got.length;
  await go(2000);
  assert.equal(got.length, gone, "and with none here nothing's sent");
  sticks.stop();
});

test("the first press after a quiet spell isn't lost, a tap quicker than the hub is sent late and still, and never one that would drive", async () => {
  const pad = padOf("Home Hub Nunchuk", 6, 16);
  let beats = 0;
  const { page, go } = openPage({ pads: [pad] });
  /** @type {any[]} */
  const got = [];
  const answer = { set: "menus" };
  let takes = 0;
  const hand = async (/** @type {any} */ one) => {
    got.push(one);
    if (takes > 0) await new Promise((done) => setTimeout(done, takes));
    return { ...answer };
  };
  const sticks = createSticks({ send: () => null, hand, only: true }, { page, now: () => Date.now() });
  const alive = async (/** @type {number} */ ms) => {
    for (let gone = 0; gone < ms; gone += 20) {
      pad.axes[5] = beatOf(beats++);
      await go(20);
    }
  };
  const goes = () => got.splice(0).map((one) => one.go).filter((one, i, all) => i === 0 || one !== all[i - 1]);
  sticks.start();
  await alive(200);
  press(pad, 7, true);
  await alive(100);
  press(pad, 7, false);
  await alive(100);
  assert.deepEqual(goes(), [false, true, false], "the hub hears it let go before it hears it held");
  takes = 300;
  await alive(520);
  got.length = 0;
  pad.axes[1] = -1;
  press(pad, 7, true);
  await alive(60);
  press(pad, 7, false);
  await alive(900);
  const late = got.filter((one) => one.go);
  assert.deepEqual([late.length, late[0]?.drive, late[0]?.y], [1, 0, 0]);
  answer.set = "robot";
  await alive(900);
  got.length = 0;
  while (got.length === 0) await alive(20);
  press(pad, 7, true);
  await alive(60);
  press(pad, 7, false);
  await alive(900);
  assert.equal(got.some((one) => one.go), false, "a drive that's over is never sent");
  sticks.stop();
});

test("an extra button on the Nunchuk comes in the beat's own sizes: one press is one message, the stick stays where it was, and an old page would see a stick at rest", async () => {
  const pad = padOf("Home Hub Nunchuk", 4, 17);
  let beats = 0, push = 0, extra = 0, fails = false;
  const { page, go } = openPage({ pads: [pad] });
  /** @type {any[]} */
  const got = [];
  const sticks = createSticks({ send: () => null, hand: (one) => (got.push(one), fails ? null : { set: "robot" }), only: true }, { page, now: () => Date.now() });
  const alive = async (/** @type {number} */ ms) => {
    for (let gone = 0; gone < ms; gone += 20) {
      pad.axes[3] = extra === 0 ? beatOf(beats++, push) : ((beats++ % 2 === 0 ? 1 : -1) * (20 + extra)) / 127;
      await go(20);
    }
  };
  const press = async (/** @type {number} */ which) => {
    extra = which;
    await alive(100);
    extra = 0;
    await alive(100);
  };
  sticks.start();
  await alive(200);
  for (const which of [1, 2, 3, 4]) await press(which);
  assert.deepEqual(got.map((one) => one.extra ?? 0).filter((one) => one !== 0), [1, 2, 4, 8]);
  assert.ok(got.every((one) => one.go === false && (one.extra === undefined || one.extra > 0)), "it never drives, and is only there when it's pressed");
  push = 1;
  pad.buttons[5] = { pressed: true, value: 1 };
  await alive(200);
  got.length = 0;
  await press(2);
  assert.ok(got.length > 2 && got.every((one) => one.y > 0 && one.go), "still held and still pushed while the beat says something else");
  assert.equal(got.filter((one) => one.extra === 2).length, 1);
  pad.buttons[5] = { pressed: false, value: 0 };
  push = 0;
  await alive(200);
  got.length = 0;
  fails = true;
  await press(3);
  fails = false;
  await alive(600);
  const sent = got.map((one) => one.extra ?? 0).join("").replace(/^0+|0+$/g, "");
  assert.match(sent, /^44+$/, "one the hub may not have had is said again without a gap, so it's still one press");
  await alive(300);
  got.length = 0;
  page.document.hasFocus = () => false;
  await press(1);
  page.document.hasFocus = () => true;
  await alive(200);
  assert.equal(got.some((one) => one.extra !== undefined), false, "pressed while another page was in front");
  sticks.stop();
  const linux = padOf("Nunchuk", 4, 16);
  for (let size = 1; size <= 127; size += 1) {
    const beat = size / 127;
    for (const one of [pad, linux]) one.axes[3] = beat;
    const want = size >= 21 && size <= 24 ? 1 << (size - 21) : 0;
    assert.deepEqual([extraOf(pad), extraOf(linux)], [want, 0], `${size}`);
    if (want !== 0) assert.equal(pushOf(beat), 0);
  }
  for (let n = 0; n < 4; n += 1) for (let step = -7; step <= 7; step += 1) {
    pad.axes[3] = beatOf(n, step / 7);
    assert.equal(extraOf(pad), 0, "no push of the stick is a button");
  }
});

/** @param {any} pad */
function drawnPage(pad) {
  const { page, go, seen, pads } = openPage({ pads: [pad] });
  /** @type {any[]} */
  const got = [], moves = [];
  const answer = { set: "menus" };
  let looks = 0;
  const sticks = createSticks({ send: () => null, hand: async (one) => (got.push(one), { ...answer }), drawn: (one) => void moves.push(one), only: true }, { page, now: () => Date.now() + (looks += 1) / 1e6 });
  let beats = 0;
  const beat = (/** @type {number} */ size) => void (pad.axes[5] = ((beats++ % 2 === 0 ? 1 : -1) * size) / 127);
  const rest = async (/** @type {number} */ ms) => {
    for (let gone = 0; gone < ms; gone += 40) {
      pad.axes.splice(0, 3, 0, 0, 0);
      pad.axes[5] = beatOf(beats++);
      await go(40);
    }
  };
  const draw = async (/** @type {number} */ count, every = 20, from = 0) => {
    for (let n = from; n < from + count; n += 1) {
      pad.axes.splice(0, 3, (n * every) / 20 / 127, -(n * every) / 20 / 127, 50 / 127);
      beat(17);
      await go(every);
    }
  };
  return { page, pads, seen, go, sticks, got, moves, answer, beat, rest, draw };
}

test("a drawn move comes in the beat's own size: it's handed over whole as it ends, evenly spaced though the page was slow to look, and all the while the page says still", async () => {
  const pad = padOf("Home Hub Nunchuk", 6, 16);
  const { sticks, got, moves, rest, draw, go } = drawnPage(pad);
  sticks.start();
  await rest(200);
  press(pad, 7, true);
  await rest(80);
  press(pad, 7, false);
  await rest(200);
  const from = got.length;
  await draw(50);
  assert.deepEqual([moves.length, sticks.now()], [0, { kind: "nunchuk", name: "Nunchuk", go: false, drive: 0, slide: 0, spin: 0, buttons: 0, y: 0 }]);
  const during = got.slice(from);
  assert.ok(during.length >= 2 && during.length <= 3 && during.every((one) => one.drawing === true && !one.go && one.drive === 0 && one.slide === 0 && one.spin === 0 && one.y === 0 && one.buttons === 0), "twice a second, not 20");
  await rest(600);
  assert.equal(moves.length, 1);
  assert.deepEqual([moves[0].boot, moves[0].n, moves[0].every], [got[0].boot, 1, 20]);
  assert.ok(Math.abs(moves[0].felt.length - 50) <= 1, `${moves[0].felt.length}`);
  for (const [i, one] of moves[0].felt.entries()) assert.ok(Math.abs(one[0] - i) <= 1 && one[1] === -one[0] && one[2] === 50, `${i}: ${String(one)}`);
  assert.equal(got.at(-1).drawing, undefined);

  await draw(10);
  pad.axes[5] = (-Math.sign(pad.axes[5]) * 17) / 127;
  await go(60);
  await draw(10, 20, 13);
  await draw(20, 40, 12);
  await rest(80);
  assert.deepEqual([moves.length, moves[1].n], [2, 2]);
  assert.ok(moves[1].felt.length >= 60, "a slower one's as long as it took");
  await draw(260);
  await rest(80);
  assert.equal(moves[2].felt.length, 200, "and never more than the hub takes");
  for (let n = 0; n < 50; n += 1) await draw(1, 20, 0);
  await rest(80);
  assert.ok(moves[3].felt.length >= 49, `held still it's as long as it took, not ${moves[3].felt.length}`);
  sticks.stop();
});

test("readings seen at any old times come out one every 20 ms, on the line between the two beside them", () => {
  /** @param {number} at @returns {[number, number, number]} */
  const line = (at) => [at / 10, -at / 10, 7];
  const times = [0, 11, 40, 47, 90, 100, 160];
  assert.deepEqual(evenly(times.map((at) => ({ at: at + 5000, felt: line(at) }))), [0, 20, 40, 60, 80, 100, 120, 140, 160].map((at) => [Math.round(at / 10), Math.round(-at / 10) + 0, 7]));
  assert.deepEqual([evenly([]), evenly([{ at: 3, felt: [1, 2, 3] }])], [[], [[1, 2, 3]]]);
});

test("a move is dropped if the page loses the focus or is hidden, the Nunchuk's pulled out, goes quiet, says it was lost or an extra button cuts it short, and one that was half over when the page came isn't one", async () => {
  const pad = padOf("Home Hub Nunchuk", 6, 16);
  const { page, sticks, got, moves, rest, draw, go, seen, beat } = drawnPage(pad);
  beat(17);
  sticks.start();
  await draw(20);
  await rest(200);
  assert.equal(moves.length, 0, "it was on when the page opened");
  const cuts = /** @type {[string, () => void | Promise<void>, () => void][]} */ ([
    ["the focus", () => void (seen.focus = false), () => void (seen.focus = true)],
    ["a blur too quick for a look", () => void page.dispatchEvent(new Event("blur")), () => undefined],
    ["hidden", () => (page.document.visibilityState = "hidden", void page.document.dispatchEvent(new Event("visibilitychange"))), () => void (page.document.visibilityState = "visible")],
    ["pulled out", () => void (pad.connected = false), () => void (pad.connected = true)],
    ["quiet", () => go(sticksRules.beatOldMs + 60), () => undefined],
  ]);
  for (const [name, cut, back] of cuts) {
    await draw(20);
    await cut();
    await go(40);
    back();
    await draw(10);
    await rest(200);
    assert.equal(moves.length, 0, name);
  }
  for (const size of [16, 21, 24]) {
    await draw(20);
    beat(size);
    await go(40);
    await rest(200);
    assert.equal(moves.length, 0, `the beat at ${size}`);
  }
  await draw(20);
  sticks.stop();
  sticks.start();
  await rest(200);
  assert.equal(moves.length, 0);
  await draw(20);
  await rest(80);
  assert.deepEqual([moves.length, moves[0].n], [1, 1], "and the next whole one counts");
  assert.ok(got.every((one) => !one.go));
  sticks.stop();
});

test("Z down just before C never picks what's lit: said already, the let-go says it's a move, and not said yet, it never is", async () => {
  const pad = padOf("Home Hub Nunchuk", 6, 16);
  const { sticks, got, moves, rest, draw, go, beat } = drawnPage(pad);
  sticks.start();
  await rest(400);
  press(pad, 7, true);
  await rest(80);
  press(pad, 7, false);
  assert.equal(got.at(-1).go, true);
  const from = got.length;
  await draw(20);
  assert.deepEqual([got[from].go, got[from].drawing, got.slice(from).some((one) => one.go)], [false, true, false]);
  await rest(200);
  got.length = 0;
  while (got.length === 0) {
    beat(41);
    await go(10);
  }
  got.length = 0;
  pad.buttons[7] = { pressed: true, value: 1 };
  mock.timers.tick(10);
  pad.buttons[7] = { pressed: false, value: 0 };
  await draw(30);
  await rest(200);
  assert.equal(got.some((one) => one.go), false, "a tap of Z that was the start of a move isn't sent late");
  assert.equal(moves.length, 2);
  sticks.stop();
});

test("a move drawn on a Nunchuk doesn't take the robot from another controller, and a page that doesn't want moves says still and no more", async () => {
  const pad = padOf("Home Hub Nunchuk", 6, 16), other = { ...xbox(), index: 1 };
  const { sticks, go, last, sent } = openPage({ pads: [pad, other] });
  sticks.start();
  let beats = 0;
  const alive = async (/** @type {number} */ ms, /** @type {number} */ size) => {
    for (let gone = 0; gone < ms; gone += 20) {
      pad.axes[5] = ((beats++ % 2 === 0 ? 1 : -1) * size) / 127;
      await go(20);
    }
  };
  await alive(100, 41);
  press(other, 3, true);
  await alive(60, 41);
  press(other, 3, false);
  other.axes[1] = -1;
  assert.equal(sticks.now()?.kind, "pad");
  pad.axes.splice(0, 3, 1, 1, 1);
  await alive(200, 17);
  assert.equal(sticks.now()?.kind, "pad", "tilting it about as it's drawn isn't picking it up");
  press(other, 7, true);
  await alive(200, 17);
  assert.deepEqual([last().kind, last().go, last().drive], ["pad", true, 1]);
  assert.ok(sent.every((one) => !("drawing" in one.body)));
  sticks.stop();
});

test("an extra button is heard while another controller is driving from the same page, and that one stops for a moment and no more", async () => {
  const pad = padOf("Home Hub Nunchuk", 6, 16);
  let beats = 0, extra = 0;
  const { page, go, key } = openPage({ pads: [pad] });
  /** @type {any[]} */
  const got = [];
  const sticks = createSticks({ send: (one) => (got.push(one), { menu: false }), hand: (one) => (got.push(one), { set: "robot" }) }, { page, now: () => Date.now() });
  const alive = async (/** @type {number} */ ms) => {
    for (let gone = 0; gone < ms; gone += 20) {
      pad.axes[5] = extra === 0 ? beatOf(beats++) : ((beats++ % 2 === 0 ? 1 : -1) * (20 + extra)) / 127;
      await go(20);
    }
  };
  sticks.start();
  key("Space", true);
  key("KeyW", true);
  await alive(300);
  assert.equal(got.at(-1).kind, "keys");
  got.length = 0;
  extra = 1;
  await alive(100);
  extra = 0;
  await alive(300);
  assert.deepEqual(got.filter((one) => one.kind === "nunchuk").map((one) => [one.go, one.extra ?? 0]), [[false, 0], [false, 1]]);
  assert.deepEqual([got.at(-1).kind, got.at(-1).go, got.at(-1).drive], ["keys", true, 1]);
  const [mine, theirs] = ["keys", "nunchuk"].map((kind) => got.filter((one) => one.kind === kind));
  assert.equal(new Set(mine?.map((one) => one.boot)).size, 1);
  assert.equal(new Set(theirs?.map((one) => one.boot)).size, 1);
  assert.notEqual(mine?.[0].boot, theirs?.[0].boot, "a hand of its own, so the hub never takes it for the keys being let go");
  assert.ok(mine?.every((one, i) => i === 0 || one.n === mine[i - 1].n + 1), "with a count of its own too");
  assert.deepEqual(theirs?.map((one) => one.n), [1, 2]);
  extra = 1;
  await alive(20);
  key("Space", false);
  key("KeyW", false);
  extra = 0;
  await alive(100);
  const over = got.findLastIndex((one) => one.kind === "keys" && one.go);
  assert.ok(got.slice(over + 1).some((one) => one.boot === mine?.[0].boot && !one.go), "and a let-go just after one is still said at once");
  sticks.stop();
});

test("an extra button's answer from another set never takes away another controller's slowing by the picture's age", async () => {
  const pad = padOf("Home Hub Nunchuk", 6, 16);
  let beats = 0, extra = 0;
  const { page, go, key } = openPage({ pads: [pad] });
  /** @type {any[]} */
  const got = [];
  const sticks = createSticks({ send: (one) => (got.push(one), { menu: false }), hand: () => ({ set: "music" }), ageMs: () => 600 }, { page, now: () => Date.now() });
  const alive = async (/** @type {number} */ ms) => {
    for (let gone = 0; gone < ms; gone += 20) {
      pad.axes[5] = extra === 0 ? beatOf(beats++) : ((beats++ % 2 === 0 ? 1 : -1) * (20 + extra)) / 127;
      await go(20);
    }
  };
  sticks.start();
  key("Space", true);
  key("KeyW", true);
  await alive(300);
  extra = 1;
  await alive(100);
  extra = 0;
  await alive(300);
  const driven = [...new Set(got.filter((one) => one.go).map((one) => one.drive))];
  assert.ok(calm(600) < 1);
  assert.equal(driven.length, 1, `${driven}`);
  assert.ok(driven[0] < 1);
  sticks.stop();
});

test("two sticks on the glass: a thumb on the left one is go wherever it lands, the right one turns, and they're there only where there's a touch screen", async () => {
  const bare = openPage({ coarse: false });
  bare.sticks.start();
  assert.equal(bare.surface.inside.length, 0);
  assert.deepEqual(bare.sticks.there(), [{ kind: "keys", name: "Keyboard" }]);
  bare.sticks.stop();
  mock.timers.reset();

  const { sticks, surface, go, touch, last, sent } = openPage({ coarse: true, fine: false });
  sticks.start();
  assert.equal(surface.inside.length, 2);
  assert.deepEqual(sticks.there(), [{ kind: "touch", name: "Touch" }]);
  await go(40);
  touch(0, "pointerdown", 77, 13);
  await go(60);
  assert.deepEqual([last().kind, last().go, last().drive, last().slide], ["touch", true, 0, 0], "no jump as it lands off the middle");
  touch(0, "pointermove", 77, 13 - 60);
  await go(60);
  assert.deepEqual([last().drive, last().slide], [1, 0]);
  touch(0, "pointermove", 77 + 21, 13);
  await go(60);
  assert.ok(last().slide > 0.15 && last().slide < 0.5, `half way is gentle: ${last().slide}`);
  touch(1, "pointerdown", 10, 10);
  touch(1, "pointermove", -60, 10);
  await go(60);
  assert.equal(last().spin, -1);
  touch(0, "pointerup", 0, 0, 99);
  await go(60);
  assert.equal(last().go, true, "another finger lifting isn't this one");
  touch(0, "pointercancel");
  await go(20);
  assert.equal(last().go, false);
  touch(1, "pointerdown", 0, 0, 5);
  await go(300);
  assert.equal(last().go, false, "the right stick alone never moves it");
  sticks.stop();
  assert.equal(surface.inside.length, 0);
  assert.equal(sent.at(-1)?.body.go, false);
});

test("the sticks on the glass go while the Nunchuk's plugged in, so a stray thumb can't drive, and one that was down is let go", async () => {
  const { pads, surface, sticks, go, touch, last } = openPage({ coarse: true });
  sticks.start();
  await go(50);
  touch(0, "pointerdown", 50, 50);
  touch(0, "pointermove", 50, 0);
  await go(100);
  assert.deepEqual([last().kind, last().go, sticks.plugged()], ["touch", true, false]);
  const pad = padOf("MicroPython Home Hub Nunchuk (Vendor: 2e8a Product: 0005)", 4, 17);
  pads.push(pad);
  await go(100);
  assert.deepEqual([last().go, sticks.plugged(), surface.inside.map((one) => one.style.display)], [false, true, ["none", "none"]]);
  assert.equal(sticks.there().some((one) => one.kind === "touch"), false);
  touch(0, "pointerdown", 50, 50);
  touch(0, "pointermove", 50, 0);
  await go(200);
  assert.equal(last().go, false);
  touch(0, "pointerup");
  pads.pop();
  await go(600);
  assert.deepEqual([last().go, surface.inside.map((one) => one.style.display)], [false, ["", ""]]);
  touch(0, "pointerdown", 50, 50);
  await go(100);
  assert.deepEqual([last().kind, last().go], ["touch", true], "and they're back once it's pulled out");
  sticks.stop();
});

test("a phone's own tilt: a thumb on the left stick is go, how it's held then is level, and it's gone when there's no sensor", async () => {
  for (const [sensor, coarse] of [[undefined, true], [class {}, true], [class { static requestPermission = async () => "denied"; }, true]]) {
    const { sticks, go } = openPage({ coarse: Boolean(coarse), sensor });
    sticks.start();
    const asked = sticks.tilt();
    await go(1200);
    assert.equal(await asked, false);
    assert.equal(sticks.there().some((one) => one.kind === "tilt"), false);
    sticks.stop();
    mock.timers.reset();
  }
  const { sticks, page, go, touch, last } = openPage({ coarse: true, sensor: class {} });
  sticks.start();
  const lean = async (/** @type {number} */ beta, /** @type {number} */ gamma) => {
    for (let i = 0; i < 30; i += 1) {
      page.dispatchEvent(Object.assign(new Event("deviceorientation"), { beta, gamma }));
      await go(16);
    }
  };
  const asked = sticks.tilt();
  await lean(40, 5);
  assert.equal(await asked, true);
  assert.deepEqual(sticks.there().at(-1), { kind: "tilt", name: kindNames.tilt });
  assert.equal(last().go, false, "tilting by itself never moves it");
  touch(0, "pointerdown");
  await lean(40, 5);
  assert.deepEqual([last().kind, last().go, last().drive, last().slide], ["tilt", true, 0, 0], "however it's held is level");
  await lean(20, 5);
  assert.ok(last().drive > 0.25 && last().drive < 0.4, `20 degrees forwards ${last().drive}`);
  touch(0, "pointerup");
  await go(40);
  assert.equal(last().go, false);
  assert.equal(await sticks.tilt(), true, "asked again, it's still on");
  sticks.stop();
  sticks.start();
  assert.equal(sticks.there().at(-1)?.kind, "touch", "stopped and started, it's the sticks again");
});

test("tilt is read from how it was held, whichever way up the phone or the screen is", () => {
  for (const [angle, over] of /** @type {[number, (fore: number, lean: number) => [number, number]][]} */ ([[0, (f, l) => [-f, l]], [90, (f, l) => [l, f]], [270, (f, l) => [-l, -f]]])) {
    const flat = levelOf(upOf(0, 0, angle));
    const push = tiltOf(flat, upOf(...over(20, 0), angle));
    const side = tiltOf(flat, upOf(...over(0, 20), angle));
    assert.deepEqual([push.fore, push.lean, side.fore, side.lean].map((one) => Math.round(one) + 0), [20, 0, 0, 20], `screen at ${angle}`);
  }
  const upright = levelOf(upOf(90, 0, 0));
  assert.equal(Math.round(tiltOf(upright, upOf(70, 0, 0)).fore), 20);
  const side = levelOf([1, 0, 0]);
  assert.ok([side.right, side.ahead].flat().every(Number.isFinite));
});

test("20 a second while something's held, 2 a second otherwise, one on its way at a time, and every message is whole", async () => {
  const { sticks, go, key, sent, hub } = openPage();
  sticks.start();
  await go(5000);
  assert.ok(sent.length >= 10 && sent.length <= 11, `${sent.length} in five seconds at rest`);
  let from = sent.length;
  key("Space", true);
  await go(2000);
  assert.ok(sent.length - from >= 36 && sent.length - from <= 41, `${sent.length - from} in two seconds held`);
  hub.takes = 230;
  from = sent.length;
  await go(2000);
  assert.equal(hub.most, 1);
  assert.ok(sent.length - from >= 8 && sent.length - from <= 10, "a slow hub gets the newest, never a queue");
  sent.forEach(({ body }, i) => {
    assert.deepEqual(Object.keys(body), Object.keys(example));
    assert.deepEqual([body.v, body.n, body.boot], [1, i + 1, sent[0]?.body.boot]);
  });
  assert.match(sent[0]?.body.boot ?? "", /^[0-9a-f]{8}$/);
  hub.takes = 0;
  await go(300);
  from = sent.length;
  key("Space", false);
  assert.equal(sent.length, from + 1, "let go is said there and then");
  assert.equal(sent.at(-1)?.body.go, false);
});

test("a page that's hidden or loses the focus lets go straight away, even with one on its way, and what's still held has to be let go first", async () => {
  for (const how of ["blur", "hidden", "quiet"]) {
    const pad = xbox();
    const { sticks, go, key, sent, page, seen, hub, last } = openPage({ pads: [pad] });
    sticks.start();
    await go(40);
    press(pad, 7, true);
    pad.axes[1] = -1;
    await go(100);
    hub.takes = 700;
    await go(60);
    assert.equal(last().go, true);
    const from = sent.length;
    if (how === "hidden") page.document.visibilityState = "hidden";
    else seen.focus = false;
    if (how === "blur") page.dispatchEvent(new Event("blur"));
    if (how === "hidden") page.document.dispatchEvent(new Event("visibilitychange"));
    if (how === "quiet") await go(20);
    assert.deepEqual([sent.length, last().go, last().drive], [from + 1, false, 0], how);
    await go(900);
    assert.equal(hub.over, 1, "only the one that couldn't wait");
    hub.takes = 0;
    await go(1000);
    assert.equal(sent.slice(from).some((one) => one.body.go), false);
    page.document.visibilityState = "visible";
    seen.focus = true;
    key("Space", true, { repeat: true });
    await go(300);
    assert.equal(last().go, false, "still held from before");
    press(pad, 7, false);
    await go(40);
    press(pad, 7, true);
    await go(60);
    assert.equal(last().go, true);
    sticks.stop();
    assert.equal(last().go, false, "and stopping it lets go too");
    mock.timers.reset();
  }
});

test("what's being held wins, and going from one to another half way never lets go and never makes up a value", async () => {
  const pad = xbox();
  const { sticks, go, key, touch, sent } = openPage({ pads: [pad], coarse: true });
  sticks.start();
  await go(40);
  press(pad, 7, true);
  pad.axes[1] = -1;
  await go(200);
  key("Space", true);
  key("KeyS", true);
  await go(200);
  assert.equal(sticks.now()?.kind, "pad", "the first one held keeps it");
  const from = sent.length;
  press(pad, 7, false);
  await go(200);
  assert.deepEqual([sticks.now()?.kind, sticks.now()?.drive], ["keys", -1]);
  touch(0, "pointerdown");
  await go(60);
  key("Space", false);
  await go(200);
  assert.equal(sticks.now()?.kind, "touch");
  assert.deepEqual([...new Set(sent.slice(from).map((one) => `${one.body.kind} ${one.body.go} ${one.body.drive}`))], ["keys true -1", "touch true 0"]);
  pad.buttons = [];
  press(Object.assign(pad, xbox()), 7, true);
  touch(0, "pointerup");
  await go(100);
  assert.equal(sticks.now()?.kind, "pad", "back to the pad, held all along");
  press(pad, 7, false);
  key("Space", true);
  await go(60);
  press(pad, 7, true);
  await go(60);
  assert.equal(sticks.now()?.kind, "keys", "and the pad doesn't take it off the keys either");
});

test("a controller that drops off and comes back with its trigger held waits to be let go, like any other", async () => {
  const pad = xbox();
  const { sticks, go, pads, sent } = openPage({ pads: [pad] });
  sticks.start();
  await go(40);
  press(pad, 7, true);
  await go(100);
  assert.equal(sent.at(-1)?.body.go, true);
  pads.splice(0);
  await go(40);
  assert.equal(sent.at(-1)?.body.go, false, "gone is let go");
  const from = sent.length;
  press(pad, 9, true);
  pads.push(pad);
  await go(700);
  assert.equal(sent.slice(from).some((one) => one.body.go || one.body.buttons !== 0), false);
  press(pad, 7, false);
  await go(40);
  press(pad, 7, true);
  await go(60);
  assert.equal(sent.at(-1)?.body.go, true);
});

test("a controller whose battery goes while it's held stops the robot in three seconds, though the browser goes on showing its last push, and a nudge carries on", async () => {
  const pad = xbox();
  const { sticks, go, last, sent } = openPage({ pads: [pad] });
  sticks.start();
  await go(100);
  Object.assign(pad.buttons[7], { pressed: true, value: 1 });
  pad.axes[1] = -1;
  press(pad, 4, true);
  await go(2900);
  assert.deepEqual([last().go, last().drive, last().buttons], [true, 1, slower]);
  await go(300);
  assert.deepEqual([last().go, last().drive, last().slide, last().spin, last().buttons], [true, 0, 0, 0, slower]);
  await go(20_000);
  assert.equal(last().drive, 0);
  const from = sent.length;
  pad.axes[0] = 0.004;
  await go(100);
  assert.deepEqual([last().go, last().drive], [true, 1], "it was only held very still");
  assert.equal(sent.slice(from).every((one) => one.body.buttons === slower), true, "a button still down isn't pressed again");
  await go(3200);
  assert.equal(last().drive, 0);
  pad.axes[1] = 0;
  press(pad, 7, false);
  press(pad, 4, false);
  await go(10_000);
  press(pad, 7, true);
  await go(100);
  assert.equal(last().go, true, "one that's been left alone a while still answers the first pull");
});

test("keeping very still is never taken for letting go: a trigger that was down when the page was opened, or came back, still has to be let go", async () => {
  const pad = xbox();
  press(pad, 7, true);
  pad.axes[1] = -1;
  const { sticks, go, last, sent, seen } = openPage({ pads: [pad] });
  sticks.start();
  await go(3500);
  pad.axes[0] = 0.004;
  await go(300);
  assert.equal(sent.some((one) => one.body.go), false, "held as the page opened");
  press(pad, 7, false);
  await go(60);
  press(pad, 7, true);
  await go(3500);
  assert.deepEqual([last().go, last().drive], [true, 0]);
  seen.focus = false;
  await go(100);
  seen.focus = true;
  const from = sent.length;
  await go(3500);
  pad.axes[0] = 0.008;
  await go(300);
  assert.equal(sent.slice(from).some((one) => one.body.go), false, "held all the while he was in another window");
});

test("a Nunchuk put down on the desk, leaning all the time, never takes the menu's highlight from what's in his hand", async () => {
  const nunchuk = padOf("Home Hub Nunchuk", 6, 16);
  nunchuk.axes[1] = -1;
  const { sticks, go, key, hub, last } = openPage({ pads: [nunchuk] });
  const alive = async (/** @type {number} */ ms) => {
    for (let gone = 0; gone < ms; gone += 40) {
      nunchuk.axes[5] = beatOf(beats++);
      await go(40);
    }
  };
  let beats = 0;
  sticks.start();
  await alive(200);
  assert.equal(sticks.now(), null, "lying there isn't being held");
  key("Space", true);
  await alive(80);
  key("Space", false);
  hub.menu = true;
  await alive(600);
  assert.deepEqual([last().kind, last().drive], ["keys", 0]);
  key("KeyS", true);
  await alive(120);
  assert.deepEqual([last().kind, last().drive], ["keys", -1]);
  key("KeyS", false);
  nunchuk.axes[1] = 0;
  await alive(120);
  nunchuk.axes[1] = -0.6;
  await alive(120);
  assert.deepEqual([last().kind, last().drive], ["nunchuk", 0.6], "picked up and pushed, it has it");
});

test("a tap on something drawn is one press, two quick ones are two, and none is lost to a slow hub", async () => {
  const { sticks, go, sent, hub, key } = openPage();
  hub.takes = 180;
  sticks.start();
  await go(200);
  for (let i = 0; i < 3; i += 1) sticks.press("faster");
  key("KeyV", true);
  key("KeyV", false);
  await go(2000);
  const rises = (/** @type {number} */ bit) => sent.filter((one, i) => (one.body.buttons & bit) !== 0 && ((sent[i - 1]?.body.buttons ?? 0) & bit) === 0).length;
  assert.deepEqual([rises(faster), rises(swap), rises(menu)], [3, 1, 0]);
  sticks.press(/** @type {any} */ ("nothing"));
  key("KeyM", true);
  await go(1500);
  assert.equal(rises(menu), 1, "held down is one press");
  sticks.press("menu");
  await go(1500);
  assert.equal(rises(menu), 2, "and a tap on the screen while it's held is another");
});

test("an old picture slows it down, the menu's highlight is quick, a hub that can't be reached isn't hammered, and it comes back by itself", async () => {
  const { sticks, go, key, sent, hub, last } = openPage();
  sticks.start();
  hub.age = 800;
  key("Space", true);
  key("KeyW", true);
  await go(100);
  assert.equal(last().drive, calm(800));
  assert.equal(sticks.now()?.drive, 1, "what's held is still what's held");
  key("Space", false);
  hub.menu = true;
  await go(600);
  assert.equal(last().drive, 1, "the highlight isn't slowed");
  let from = sent.length;
  await go(1000);
  assert.ok(sent.length - from > 12, "quick while the menu's open");
  hub.menu = false;
  hub.fails = true;
  key("Space", true);
  await go(100);
  from = sent.length;
  await go(2000);
  assert.ok(sent.length - from <= 9, `${sent.length - from} tries in two seconds`);
  hub.fails = false;
  await go(400);
  from = sent.length;
  await go(1000);
  assert.ok(sent.length - from >= 18);
});

test("in a game a Nunchuk left still says how it's tilted 20 a second, and slows down again once it's done", async () => {
  const pad = padOf("Home Hub Nunchuk", 6, 16);
  let beats = 0;
  const { page, go } = openPage({ pads: [pad] });
  let got = 0;
  const answer = { set: "game" };
  const sticks = createSticks({ send: () => null, hand: async () => (got++, { ...answer }), only: true }, { page, now: () => Date.now() });
  const alive = async (/** @type {number} */ ms) => {
    const from = got;
    for (let gone = 0; gone < ms; gone += 20) {
      pad.axes[5] = beatOf(beats++);
      await go(20);
    }
    return got - from;
  };
  sticks.start();
  await alive(200);
  press(pad, 7, true);
  await alive(100);
  press(pad, 7, false);
  await alive(1000);
  const quick = await alive(2000);
  assert.ok(quick >= 30 && quick <= 41, `${quick} in two seconds`);
  answer.set = "menus";
  await alive(600);
  const slow = await alive(2000);
  assert.ok(slow >= 3 && slow <= 5, `${slow} in two seconds`);
});

test("a hub that never answers doesn't hold the next message up for good", async () => {
  const { sticks, go, key, sent, hub } = openPage();
  hub.takes = 60000;
  sticks.start();
  await go(100);
  key("Space", true);
  await go(sticksRules.lostMs + 100);
  assert.equal(sent.length, 2);
  assert.equal(sent.at(-1)?.body.go, true);
});

test("everything joined to the device is named in plain words, and one whose buttons nobody knows never drives", async () => {
  const strange = padOf("Generic USB Joystick (Vendor: 0079 Product: 0006)", 5, 12);
  const { sticks, go, sent } = openPage({ pads: [xbox(), padOf("Home Hub Nunchuk", 6, 16), strange, null] });
  assert.deepEqual(sticks.there(), [{ kind: "pad", name: "Xbox controller" }, { kind: "nunchuk", name: "Nunchuk" }, { kind: "pad", name: unknownPad }, { kind: "keys", name: "Keyboard" }]);
  assert.deepEqual([padName("DualSense Wireless Controller"), padName("Pro Controller")], ["PlayStation controller", "Controller"]);
  assert.deepEqual(thumbOf(0.05, 0.05), { x: 0, y: 0 });
  sticks.start();
  await go(100);
  strange.axes[1] = -1;
  for (const at of [1, 3, 7]) press(strange, at, true);
  await go(600);
  assert.deepEqual([sticks.now(), sent.some((one) => one.body.go || one.body.buttons !== 0)], [null, false]);
  assert.equal(sticksRules.restMs, 500);
  assert.equal(times.sticksEveryMs, 50);
});

test("something that flies gets up and down too: the arrow keys, a pad's right stick and the right thumb, and a robot on wheels never does", async () => {
  const keys = openPage({ lift: true });
  keys.sticks.start();
  keys.key("Space", true);
  assert.equal(keys.key("ArrowUp", true).defaultPrevented, true, "the page doesn't scroll");
  await keys.go(30);
  assert.deepEqual([keys.sticks.now()?.go, keys.sticks.now()?.y], [true, 1]);
  keys.key("ArrowUp", false);
  keys.key("ArrowDown", true);
  await keys.go(30);
  assert.equal(keys.sticks.now()?.y, -1);
  keys.sticks.stop();
  mock.timers.reset();

  const pad = xbox();
  const held = openPage({ lift: true, pads: [pad] });
  held.sticks.start();
  await held.go(30);
  press(pad, 7, true);
  pad.axes[3] = -1;
  await held.go(30);
  assert.deepEqual([held.sticks.now()?.go, held.sticks.now()?.y], [true, 1]);
  await held.go(sticksRules.stillMs + 100);
  assert.equal(held.sticks.now()?.y, 0, "a pad that's gone quiet lets go of this as well");
  held.sticks.stop();
  mock.timers.reset();

  const glass = openPage({ lift: true, coarse: true });
  glass.sticks.start();
  glass.touch(1, "pointerdown", 50, 50);
  glass.touch(1, "pointermove", 50, 0);
  await glass.go(30);
  assert.deepEqual([glass.sticks.now()?.go, glass.sticks.now()?.y, glass.sticks.now()?.drive], [true, 1, 0]);
  glass.touch(1, "pointerup");
  await glass.go(30);
  assert.deepEqual([glass.sticks.now()?.go, glass.sticks.now()?.y], [false, 0]);
  glass.sticks.stop();
  mock.timers.reset();

  const wheels = openPage({ coarse: true, pads: [pad] });
  wheels.sticks.start();
  assert.equal(wheels.key("ArrowUp", true).defaultPrevented, false);
  wheels.touch(1, "pointerdown", 50, 50);
  wheels.touch(1, "pointermove", 50, 0);
  await wheels.go(60);
  assert.equal(wheels.sticks.now()?.go ?? false, false);
  assert.equal(wheels.sticks.now()?.y, undefined);
});
