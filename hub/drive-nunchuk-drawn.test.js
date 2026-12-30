// @ts-check
import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { bench, files } from "./circuits-pico-bench.js";
import { createHost, gadget, hold, wires } from "./drive-nunchuk-rig.js";
import { createSticks, readNunchuk } from "./drive-sticks.js";
import { browsers, homeScreenHears } from "./nunchuk-phone-rig.js";

test.afterEach(() => mock.timers.reset());

/** @param {string} code @param {readonly string[]} [also] */
function said(code, also) {
  const run = hold(code, also);
  assert.equal(run.error, null, run.error ?? "");
  assert.equal(run.ended, true);
  return run.said.filter((one) => one.startsWith("= ")).map((one) => JSON.parse(one.slice(2)));
}

const watched = `
def watch(move, seconds, change=None, tilts=True, **more):
    began = time.ticks_ms()
    at = lambda now: (now - began) / 1000
    bus = wires.Wires(lambda now: move(at(now)), **more)
    held = nunchuk.Held(nunchuk.Nunchuk(bus), tilts)
    was = None
    while at(time.ticks_ms()) < seconds:
        now = time.ticks_ms()
        if change:
            change(at(now), bus)
        held.step(now)
        taps = held.taps[:]
        del held.taps[:]
        says = [held.go, held.drawing, taps, bool(held.drive or held.slide or held.spin or held.y), held.drawn.ready]
        if says != was or taps:
            print("=", json.dumps([round(at(now), 3)] + says))
        was = says
        time.sleep_ms(4)
    return held
`;

/** @typedef {[number, boolean, boolean, number[], boolean, boolean]} Watched */

/** @param {Watched[]} seen @param {number} when @returns {Watched} */
function during(seen, when) {
  const found = seen.findLast((one) => one[0] <= when);
  assert.ok(found, `nothing seen by ${when}`);
  return found;
}

test("C and Z squeezed together, whichever's first, is a drawn move: it lets go at once, everything's still, there's no tap and no menu, and Z has to be let go before it drives", () => {
  const seen = /** @type {Watched[]} */ (said(`${watched}
def move(now):
    c = between(now, 1.58, 2.3) or between(now, 3.6, 4.6) or between(now, 5, 5.2) or between(now, 5.6, 6.9) or between(now, 7.2, 9.1)
    z = between(now, 1.5, 2.7) or between(now, 3, 4.7) or between(now, 7.5, 8.7) or between(now, 8.9, 9.3) or between(now, 9.5, 9.9)
    return 25, 20, 0, 1 if now < 3 or now > 7 else 0, 1 if between(now, 1.5, 2.8) or between(now, 3.9, 4.1) or between(now, 7.55, 8.6) else 0, c, z
def flat(now):
    was = move(now)
    return (0, 0) + was[2:] if now < 1.3 else was
watch(flat, 10)
`));
  assert.ok(during(seen, 1.57)[1], "Z drives till C comes");
  assert.deepEqual(during(seen, 1.62).slice(1, 5), [false, true, [], false], "and lets go within 40 ms of it");
  for (const one of seen.filter((each) => each[2])) assert.deepEqual([one[1], one[3], one[4]], [false, [], false], `still while it's drawn, at ${one[0]}`);
  assert.deepEqual([during(seen, 2.25)[2], during(seen, 2.35)[2], during(seen, 2.35)[5]], [true, false, true]);
  assert.equal(seen.some((one) => one[1] && one[0] > 1.62 && one[0] < 3), false, "Z still held from the move doesn't drive");
  assert.equal(during(seen, 3.1)[1], true);
  assert.equal(seen.some((one) => one[0] > 3.1 && one[0] < 4.65 && (!one[1] || one[2])), false, "Z held a while and then C goes on driving");
  assert.deepEqual([during(seen, 7.45)[2], during(seen, 7.55)[2], during(seen, 8.6)[2], during(seen, 8.75)[2]], [false, true, true, false], "C first, then Z");
  assert.equal(seen.some((one) => one[1] && one[0] > 4.8 && one[0] < 9.5), false, "nor Z pressed again with C never let go");
  assert.equal(during(seen, 9.6)[1], true);
  assert.deepEqual(seen.filter((one) => one[3].length > 0).map((one) => [Math.floor(one[0]), one[3][0]]), [[3, 8], [5, 1], [6, 2]], "faster, a tap and the menu, and none from the moves");
});

test("C that's been used for the speed or the menu, or was held from the start, doesn't begin a move with Z", () => {
  const seen = /** @type {Watched[]} */ (said(`${watched}
def move(now):
    c = now < 1.6 or between(now, 2.2, 3.2) or between(now, 3.6, 5.4)
    return 0, 0, 0, 0, 1 if between(now, 2.4, 2.6) else 0, c, between(now, 1.3, 1.5) or between(now, 2.8, 3.1) or between(now, 5, 5.3)
watch(move, 5.6)
`));
  assert.equal(seen.some((one) => one[2]), false);
  assert.deepEqual(seen.flatMap((one) => one[3]), [8, 2]);
  assert.deepEqual([during(seen, 1.4)[1], during(seen, 3)[1], during(seen, 5.2)[1]], [true, true, true]);
});

const shaken = `
def shape(bus, motion, began):
    was = bus.parts
    def parts():
        right, ahead, up = motion((time.ticks_ms() - began) / 1000)
        return was()[:2] + tuple(max(1, min(1019, int(one))) for one in (512 - 4 * right, 512 - 4 * ahead, 712 + 4 * up)) + was()[5:]
    bus.parts = parts
def draw(motion, squeeze, seconds, **more):
    began = time.ticks_ms()
    bus = wires.Wires(lambda now: (0, 0, 0, 0, 0) + squeeze((now - began) / 1000), **more)
    shape(bus, motion, began)
    held = nunchuk.Held(nunchuk.Nunchuk(bus))
    start = end = None
    while time.ticks_diff(time.ticks_ms(), began) < 1000 * seconds:
        now = time.ticks_ms()
        held.step(now)
        if held.drawing:
            start = start or now
            end = now
        time.sleep_ms(4)
    print("=", json.dumps([held.drawn.ready, held.drawn.felt(), start - began, end - began]))
`;

for (const [name, more] of Object.entries({ "as it comes": "", "with a MotionPlus, which takes longer than a reading to answer": ", plus=True", "with an MPU-6050": ", gyro=True" })) {
  test(`${name}, what it keeps is the raw push in fiftieths of a g, one every 20 ms: right, ahead and up, with level nothing`, () => {
    const [[ready, felt, start, end]] = said(`${shaken}
def motion(now):
    if now < 1.8:
        return 0, 0, 0
    angle = 6 * (now - 1.8)
    return 80 * math.sin(angle), 60 * math.cos(angle) - 60, -110 if now > 2.6 else 0
draw(motion, lambda now: (between(now, 1.5, 3), between(now, 1.5, 3)), 3.3${more})
`);
    assert.equal(ready, true);
    assert.ok(Math.abs(felt.length - (end - start) / 20) <= 3, `${felt.length} in ${end - start} ms`);
    for (const [i, [right, ahead, up]] of felt.entries()) {
      const at = (start + 20 * i + 10) / 1000, angle = Math.max(0, 6 * (at - 1.8));
      const near = (/** @type {number} */ is, /** @type {number} */ was, /** @type {string} */ what) => assert.ok(Math.abs(is - was) <= 13, `${what} ${is}, not ${was}, at ${at}`);
      near(right, 80 * Math.sin(angle), "right");
      near(ahead, 60 * Math.cos(angle) - 60, "ahead");
      if (Math.abs(at - 2.6) > 0.05) near(up, at > 2.6 ? -110 : 0, "up");
      if (at < 1.77) assert.deepEqual([right, ahead, up].map(Math.abs).every((one) => one <= 1), true, "still and level is nothing");
    }
  });
}

test("a move ends by itself at 4 seconds and 200 readings with both still held, a push past the end of its range is the end, and a Nunchuk lost half way drops it", () => {
  const [long, lost] = said(`${shaken}
draw(lambda now: (200, -200, 0), lambda now: (now > 1.5, now > 1.5), 6.5)
def gone(now):
    return 0, 0, 0, 0, 0, between(now, 1.5, 3.2), between(now, 1.5, 3.2)
${watched}
def pull(now, bus):
    bus.gone = now > 2
print = lambda *a: None
held = watch(gone, 3.5, change=pull)
__import__("builtins").print("=", json.dumps([held.drawn.ready, held.drawing, held.dropped is not None or held.go]))
`);
  assert.equal(long[1].length, 200);
  assert.ok(long[3] - long[2] > 3900 && long[3] - long[2] <= 4020, `${long[3] - long[2]} ms`);
  assert.deepEqual(long[1][100], [127, -127, 0]);
  assert.deepEqual(lost.slice(0, 2), [false, false]);
});

const wifi = `
import part_nunchuk
asked = []
class Link:
    def __init__(self, says):
        self.says = says
        self.fed = 0
        self.up = True
    def joined(self):
        return self.up
    def feed(self):
        self.fed += 1
    def ask(self, method, path, body):
        time.sleep_ms(15)
        one = body()
        asked.append((time.ticks_diff(time.ticks_ms(), began), path, json.loads(json.dumps(one))))
        if path != "/air-moves/drawn":
            return self.hand(one)
        return self.says.pop(0), None
    def hand(self, one):
        return 200, {"set": "menus"}
def go(says, squeeze, seconds, each=None, link=Link):
    global began
    del asked[:]
    began = time.ticks_ms()
    part_nunchuk.names["pad"] = None
    hub = link(says)
    part_nunchuk.start(hub, {"bus0": wires.Wires(lambda now: (30, 0, 0, 0, 0) + squeeze(time.ticks_diff(now, began) / 1000))})
    part_nunchuk.names["chosen"] = True
    while time.ticks_diff(time.ticks_ms(), began) < 1000 * seconds:
        now = time.ticks_ms()
        if each:
            each(time.ticks_diff(now, began) / 1000)
        part_nunchuk.step(now)
        time.sleep_ms(4)
    print("=", json.dumps([asked, hub.fed]))
both = lambda now: (between(now, 1.6, 2.4), between(now, 1.52, 2.4))
`;

/** @typedef {[number, string, any][]} Asked */
/** @param {Asked} asked */
const drawnOf = (asked) => asked.filter((one) => one[1] === "/air-moves/drawn");

test("over the Wi-Fi the hub hears Z let go at once and that it's a move, nothing more till it's over, and then the whole of it once", () => {
  const [[asked, fed], [again], [old], [never], [wrong]] = /** @type {[Asked, number][]} */ (said(`${wifi}
go([200], both, 3)
go([0, 200], both, 3)
go([404], both, 3)
go([503, 0], both, 3)
go([400], both, 3)
`, ["part_nunchuk.py"]));
  const drawn = drawnOf(asked);
  assert.equal(drawn.length, 1);
  const [at, , move] = /** @type {any} */ (drawn[0]);
  assert.deepEqual(Object.keys(move).sort(), ["boot", "every", "felt", "from", "n", "v"]);
  assert.match(move.boot, /^[0-9a-f]{8}$/);
  assert.deepEqual([move.v, move.n, move.from, move.every], [1, 1, "nunchuk", 20]);
  assert.ok(move.felt.length >= 36 && move.felt.length <= 41, `${move.felt.length} readings in 0.8 s`);
  assert.ok(move.felt.every((/** @type {unknown[]} */ one) => one.length === 3 && one.every((each) => Number.isInteger(each) && Math.abs(Number(each)) <= 127)));
  assert.ok(at > 2400 && at < 2520, `sent at ${at}`);
  const hand = asked.filter((one) => one[1] === "/drive/hand");
  const goes = hand.filter((one) => one[2].go);
  assert.ok(goes.length >= 1 && goes.every((one) => one[0] < 1660));
  const inside = hand.filter((one) => one[0] > Number(goes.at(-1)?.[0]) && one[0] < 2400);
  assert.deepEqual(inside.map((one) => [one[2].go, one[2].drive, one[2].y, one[2].drawing]), [[false, 0, 0, true]], "one message, and it lets go");
  assert.ok(Number(inside[0]?.[0]) < 1700);
  assert.ok(hand.filter((one) => one[0] > 2400).every((one) => !one[2].go && one[2].drawing === undefined && one[2].buttons === 0));
  assert.ok(fed > 40, "and the watchdog's fed all through it");
  const ns = (/** @type {Asked} */ all) => drawnOf(all).map((one) => one[2].n);
  assert.deepEqual([ns(again), ns(old), ns(never), ns(wrong)], [[2, 2], [3], [4, 4], [5]], "one more go after a failure, with the same number, and none after a no");
  assert.deepEqual(drawnOf(again)[0]?.[2], drawnOf(again)[1]?.[2]);
});

test("over the Wi-Fi a hub from before moves still hears Z let go, a let-go that's lost is said again, an extra button cuts a move short to get through, and one drawn with the Wi-Fi down or on a computer's lead isn't posted, nor one it's pulled off half way", () => {
  const [[older], [lost], [button], [down], [lead], [pulled]] = /** @type {[Asked, number][]} */ (said(`${wifi}
class Older(Link):
    def hand(self, one):
        return (400, None) if "drawing" in one else (200, {"set": "robot"})
class Loses(Link):
    lose = 1
    def hand(self, one):
        if "drawing" in one and self.lose:
            self.lose = 0
            return 0, None
        return 200, {}
go([200], both, 2.6, link=Older)
part_nunchuk.names["plain"] = None
go([200], both, 2.6, link=Loses)
class Leg:
    def value(self):
        return 0 if between(time.ticks_diff(time.ticks_ms(), began) / 1000, 2, 2.1) else 1
leg = Leg()
def press(now):
    if now < 0.1:
        part_nunchuk.names["extras"] = nunchuk.Extras([leg])
go([200], lambda now: (between(now, 1.5, 5), between(now, 1.5, 5)), 3, each=press)
class Down(Link):
    def joined(self):
        return time.ticks_diff(time.ticks_ms(), began) < 2000
go([200], both, 3, link=Down)
class Lead:
    hub = True
    told = 0
    till = 9000
    def there(self, now):
        return time.ticks_diff(now, began) < self.till
    def tell(self, now, held, extras):
        self.told += held.drawing
part_nunchuk.names["usb"] = Lead()
go([200], both, 3)
part_nunchuk.usb.till = 2000
go([200], both, 3)
print("=", json.dumps([[], part_nunchuk.usb.told]))
`, ["part_nunchuk.py"]));
  const inside = (/** @type {Asked} */ asked) => asked.filter((one) => one[1] === "/drive/hand" && one[0] > 1600 && one[0] < 2350).map((one) => [one[2].go, one[2].drawing ?? false]);
  assert.deepEqual(inside(older).filter((one) => !one[0]), [[false, true], [false, false]]);
  assert.deepEqual(inside(lost).filter((one) => !one[0]), [[false, true], [false, true]]);
  assert.deepEqual([drawnOf(older).length, drawnOf(lost).length], [1, 1]);
  const pressed = button.find((one) => one[2].extra === 1);
  assert.ok(pressed && pressed[0] < 2150, "it doesn't wait four seconds for a stop");
  assert.deepEqual([drawnOf(button).length, drawnOf(down).length, lead.length], [0, 0, 0]);
  assert.ok(pulled.length > 0 && drawnOf(pulled).length === 0);
});

test("with no room to send a move it's given up and the line to the hub is shut, so its answer can't be read as another's", () => {
  const [[asked, shut]] = said(`${wifi}
class Full(Link):
    shut = 0
    def close(self):
        self.shut += 1
    def ask(self, method, path, body):
        if path == "/air-moves/drawn":
            raise MemoryError
        return super().ask(method, path, body)
made = []
def full(says):
    made.append(Full(says))
    return made[0]
keep = print
print = lambda *a: None
go([], both, 3, link=full)
print = keep
print("=", json.dumps([[one[1] for one in asked], made[0].shut]))
`, ["part_nunchuk.py"]);
  assert.equal(shut, 1);
  assert.equal(asked.at(-1), "/drive/hand");
});

test("the whole program on the simulated Pico, a move over 4 seconds: one post under 8 KB with 200 readings, and it's back to ordinary messages after", () => {
  const run = bench(gadget(`
was = bus.parts
bus.parts = lambda: was()[:2] + (1019, 1019, 4) + was()[5:]
socket.PRETEND["POST /api/air-moves/drawn"] = {"did": "ran", "ok": True, "said": "Circle", "move": "m1"}
def move(now):
    return 0, 0, 0, 0, 0, between(now, 8, 12.7), between(now, 8, 12.7)
`), { "drive_mix.py": files.boardShared["drive_mix.py"], "nunchuk.py": files.boardShared["nunchuk.py"], "part_nunchuk.py": files.boardShared["part_nunchuk.py"], "wires.py": wires });
  run.until(() => run.state.text.includes("every"), 30);
  run.until(() => false, 1.5);
  assert.equal(run.state.error, null, run.state.error ?? "");
  const bodies = run.posts().map((/** @type {any} */ one) => one.body), drawn = bodies.filter((/** @type {any} */ one) => one.from === "nunchuk");
  assert.equal(drawn.length, 1);
  assert.equal(drawn[0].felt.length, 200);
  assert.deepEqual(drawn[0].felt[60], [-127, -127, -127]);
  const long = /would post: (.*"every".*)/.exec(run.state.text)?.[1]?.length ?? 0;
  assert.ok(long > 3000 && long < 8192, `${long} bytes`);
  assert.ok(bodies.indexOf(drawn[0]) < bodies.length - 2);
  assert.doesNotMatch(run.state.text, /no room|stopped, and tries again/);
});

const plateaus = /** @type {const} */ ([[0, 0, 0], [100, -60, 30], [-90, 45, -100], [20, -20, 0], [0, 110, 64]]);

/** @param {string} set */
function overUsb(set) {
  const host = createHost();
  assert.ok(host.start());
  host.type("\r\x01");
  host.go(50);
  host.type(gadget(`
${set}
was = bus.parts
steps = ${JSON.stringify(plateaus)}
def parts():
    now = seconds()
    bus.gone = between(now, 6.6, 8)
    right, ahead, up = steps[int((now - 3) / 0.4)] if between(now, 3, 5) else (40, 40, 40) if now > 5.5 else (0, 0, 0)
    return was()[:2] + (512 - 4 * right, 512 - 4 * ahead, 712 + 4 * up) + was()[5:]
bus.parts = parts
def move(now):
    both = between(now, 3, 5) or between(now, 6, 7) or between(now, 10, 12)
    return 0, 0, 0, 0, 0, both, both or between(now, 5.4, 5.5)
`));
  host.hub(3);
  for (const gpio of [9, 10, 13, 14]) host.input(gpio, 1);
  host.type("\x04");
  assert.ok(host.until(() => host.state.text.includes("began"), 25000), host.state.text.slice(-400));
  const from = host.found.reports.length;
  host.go(10700);
  host.input(9, 0);
  host.go(80);
  host.input(9, 1);
  host.go(2000);
  return { name: host.found.names.at(-1) ?? "", says: host.found.says, reports: host.found.reports.slice(from) };
}

const size = (/** @type {number} */ byte) => (byte << 24) >> 24;

for (const [layout, set, at] of /** @type {const} */ ([["only the hub", "", 5], ["the whole phone", 'MINE["options"]["hubonly"] = False', 5]])) {
  test(`over USB, set to work ${layout}, a move is a report every 20 ms, and the page hands over what was drawn in every browser, once, and never one that was lost or cut short`, async () => {
    const { name, says, reports } = overUsb(set);
    const beats = reports.map((one) => size(one.bytes[at] ?? 0));
    const first = beats.findIndex((one) => Math.abs(one) === 17), over = beats.findIndex((one, i) => i > first && Math.abs(one) !== 17);
    const drawn = reports.slice(first, over);
    const gaps = drawn.slice(1).map((one, i) => one.at - Number(drawn[i]?.at));
    assert.ok(drawn.length > 90 && drawn.length < 105, `${drawn.length} in two seconds`);
    assert.ok(Math.max(...gaps) < 60, `never ${Math.max(...gaps)} ms between two`);
    assert.ok(beats.slice(first, over).every((one, i, all) => i === 0 || one === -Number(all[i - 1])), "its sign flips each time");
    assert.ok(drawn.every((one) => one.bytes[0] === 0 && one.bytes[1] === 0));
    assert.ok(beats.some((one) => Math.abs(one) === 16), "one that was lost says so");
    if (layout === "only the hub") assert.deepEqual(homeScreenHears(says, reports), []);

    for (const [browser, seenBy] of Object.entries(browsers)) {
      const pads = drawn.map((one) => seenBy(name, says, one.bytes));
      for (const pad of pads) {
        const { felt, ...rest } = readNunchuk(pad);
        assert.ok(felt, browser);
        assert.deepEqual(rest, { go: false, drive: 0, slide: 0, spin: 0, buttons: 0, y: 0 }, browser);
      }
      /** @type {Map<string, number>} */
      const often = new Map();
      for (const pad of pads) often.set(String(readNunchuk(pad).felt), (often.get(String(readNunchuk(pad).felt)) ?? 0) + 1);
      for (const flat of plateaus) assert.ok((often.get(String(flat)) ?? 0) >= 12, `${browser} loses ${String(flat)}: ${JSON.stringify([...often])}`);

      const start = Number(reports[0]?.at);
      mock.timers.enable({ apis: ["setInterval", "setTimeout", "Date"], now: Math.floor(start) });
      const all = reports.map((one) => seenBy(name, says, one.bytes));
      let now = 0;
      const page = /** @type {any} */ (Object.assign(new EventTarget(), { navigator: { getGamepads: () => [all[now]] }, document: Object.assign(new EventTarget(), { visibilityState: "visible", hasFocus: () => true }), matchMedia: () => ({ matches: false }) }));
      /** @type {any[]} */
      const moves = [], sent = [];
      const sticks = createSticks({ send: () => null, hand: (one) => (sent.push(one), { set: "menus" }), drawn: (one) => void moves.push(one), only: true }, { page, now: () => Date.now() });
      sticks.start();
      while (now < all.length - 1) {
        mock.timers.tick(5);
        while (now < all.length - 1 && Number(reports[now + 1]?.at) <= Date.now()) now += 1;
        for (let i = 0; i < 8; i += 1) await Promise.resolve();
      }
      sticks.stop();
      mock.timers.reset();
      assert.equal(moves.length, 1, `${browser}: ${moves.length} moves`);
      assert.deepEqual([moves[0].n, moves[0].every, /^[0-9a-f]{8}$/.test(moves[0].boot)], [1, 20, true]);
      assert.ok(moves[0].felt.length > 95 && moves[0].felt.length < 103, `${browser}: ${moves[0].felt.length} readings`);
      for (const [i, flat] of plateaus.entries()) assert.deepEqual(moves[0].felt[20 * i + 10], [...flat], `${browser}, ${i}`);
      const quiet = sent.filter((one) => one.drawing === true);
      assert.ok(quiet.every((one) => !one.go && one.drive === 0 && one.slide === 0 && one.spin === 0 && one.y === 0 && one.buttons === 0), `${browser}: ${quiet.length} still ones`);
    }
  });
}
