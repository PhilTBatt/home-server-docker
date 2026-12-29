// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { bench, files, onDisk } from "./circuits-pico-bench.js";
import { gadget, hold, wires } from "./drive-nunchuk-rig.js";
import { buttons, times } from "./drive-shared.js";
import { readNunchuk } from "./drive-sticks.js";

const example = JSON.parse(readFileSync(new URL("./drive-examples.json", import.meta.url), "utf8")).sticks[0].body;

/** @param {import("./drive-nunchuk-rig.js").Seen[]} seen @param {number} at */
const near = (seen, at) => seen.reduce((best, one) => (Math.abs(one.at - at) < Math.abs(best.at - at) ? one : best));
/** @param {import("./drive-nunchuk-rig.js").Seen[]} seen */
const taps = (seen) => seen.flatMap((one) => one.taps);
/** @param {import("./drive-nunchuk-rig.js").Seen[]} seen @param {"drive" | "slide" | "spin"} what @param {number} from @param {number} to */
const most = (seen, what, from, to) => seen.filter((one) => one.at >= from && one.at < to).map((one) => one[what]).reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a), 0);

const everything = `
def move(now):
    fore = lean(now, 2, 25) + lean(now, 3, -60)
    x = 1 if between(now, 5.2, 5.6) else 0
    y = 1 if between(now, 8.1, 8.3) else -1 if between(now, 8.5, 8.7) else 0
    c = between(now, 6, 6.2) or between(now, 6.5, 7.7) or between(now, 7.9, 8.9)
    return fore, lean(now, 4, 25), 0, x, y, c, now > 1.5 and not between(now, 5.7, 5.9)
bus, pad = play(move, 9.1`;

for (const [name, more] of Object.entries({ "a real one held upright": "", "a copy held flat, with its own middle and reach, that answers slowly": ", copy=True, grip=wires.FLAT" })) {
  test(`${name}: pushing drives, leaning slides, the thumb stick turns, Z is held to go, and C taps, holds and changes the speed`, () => {
    const run = hold(`${everything}${more})\nprint([data for address, data in bus.log[:3]])`);
    assert.equal(run.error, null, run.error ?? "");
    const { seen } = run;
    assert.equal(run.said[0], "[b'\\xf0U', b'\\xfb\\x00', b'\\xf0U']", "started without the encryption");
    assert.equal(seen.some((one) => one.go && one.at < 1.5), false);
    assert.deepEqual([near(seen, 1.7).go, near(seen, 5.8).go, near(seen, 6.1).go], [true, false, true]);
    assert.ok(near(seen, 2.5).drive > 0.35 && near(seen, 2.5).drive < 0.6, `push ${near(seen, 2.5).drive}`);
    assert.equal(near(seen, 3.5).drive, -1);
    assert.ok(near(seen, 4.5).slide > 0.35 && near(seen, 4.5).slide < 0.6, `lean ${near(seen, 4.5).slide}`);
    assert.ok(Math.abs(most(seen, "slide", 1.5, 3.9)) < 0.05 && Math.abs(most(seen, "drive", 4.05, 9)) < 0.05, "one doesn't leak into the other");
    assert.equal(near(seen, 5.4).spin, 1);
    assert.equal(most(seen, "spin", 1.5, 5), 0);
    assert.deepEqual(taps(seen), [1, 2, 8, 4]);
  });
}

const crooked = `
def move(now):
    fore = lean(now, 2, 25) + lean(now, 4, -20) + lean(now, 5, 20)
    side = lean(now, 3, 25) + lean(now, 5.5, -20)
    return fore, side, 90 * ease(now, 7, 7.8) - 90 * ease(now, 8.4, 9.2) + 90 * ease(now, 9.7, 10.5), 0, 0, False, now > 1.5 and not between(now, 9.4, 10.8)
mount = wires.times(wires.turn(0, 40), wires.turn(2, 70))
bus, pad = play(move, 10.8, mount=mount`;

for (const [name, more] of Object.entries({ "a MotionPlus in its lead": "plus=True", "an MPU-6050 on its wires": "gyro=True" })) {
  test(`${name}, held against it crooked: twisting it turns the robot the same way, and leaning it doesn't`, () => {
    const run = hold(`${crooked}, ${more})\nprint(pad.plus, pad.gyro, [data for address, data in bus.log if address == 0x53])`);
    assert.equal(run.error, null, run.error ?? "");
    assert.equal(run.said[0], more === "plus=True" ? "True None [b'\\xf0U', b'\\xfe\\x05']" : "False 104 [b'\\xf0U']");
    assert.ok(most(run.seen, "spin", 7, 8) > 0.4, `clockwise ${most(run.seen, "spin", 7, 8)}`);
    assert.ok(most(run.seen, "spin", 8.4, 9.3) < -0.4, `the other way ${most(run.seen, "spin", 8.4, 9.3)}`);
    assert.equal(most(run.seen, "spin", 9.6, 10.8), 0, "only while Z is held");
    assert.ok(Math.abs(most(run.seen, "spin", 1.5, 6.8)) < 0.08, `leaning only ${most(run.seen, "spin", 1.5, 6.8)}`);
    assert.ok(near(run.seen, 2.5).drive > 0.35 && near(run.seen, 3.5).slide > 0.35);
  });
}

test("a report that comes back half heard or a little wrong is never Z or C pressed, nor pushed over, and what's really held is still held", () => {
  const run = hold(`
class Rough(wires.Wires):
    reads = 0
    plan = lambda self, into: None
    def readfrom_into(self, address, into):
        super().readfrom_into(address, into)
        self.reads += 1
        self.plan(into)
wires.names["Wires"] = Rough
def still(now):
    return 0, 0, 0, 0, 0, False, False
def last(bus):
    def plan(into):
        if bus.reads % 9 == 0:
            into[5] = 0
    return plan
def half(bus):
    def plan(into):
        if bus.reads % 9 == 0:
            for n in range(bus.reads // 9 % 5, 6):
                into[n] = 255 if bus.reads % 2 else 0
    return plan
for made in (last, half):
    def change(now, bus):
        bus.plan = made(bus)
    play(still, 3.5, change=change, every=4)
print("held")
def held(now):
    return 0, 0, 0, 0, 0, between(now, 1.6, 1.8), now > 1.4
def change(now, bus):
    bus.plan = half(bus)
play(held, 2.6, change=change, every=4)
`);
  assert.equal(run.error, null, run.error ?? "");
  const cuts = run.seen.flatMap((one, i) => (i > 0 && one.at < /** @type {any} */ (run.seen[i - 1]).at ? [i] : []));
  assert.equal(cuts.length, 2);
  const nobody = run.seen.slice(0, cuts[1]), held = run.seen.slice(cuts[1]);
  assert.deepEqual([nobody.filter((one) => one.go).length, taps(nobody)], [0, []], "nobody touched it");
  assert.deepEqual([most(nobody, "drive", 0, 4), most(nobody, "slide", 0, 4), most(nobody, "spin", 0, 4)], [0, 0, 0]);
  const goes = held.filter((one) => one.at > 1.45);
  assert.equal(goes.length > 40 && goes.every((one) => one.go), true, `held: ${goes.filter((one) => !one.go).length} of ${goes.length} said let go`);
  assert.deepEqual(taps(held), [1], "one tap of C is one tap");
});

test("one that drops out half way lets go within a fifth of a second, comes back by itself, and Z has to be let go before it counts again", () => {
  const run = hold(`
def move(now):
    return 25 if now > 1.6 else 0, 0, 0, 0, 0, False, now > 1.4 and not between(now, 6.4, 6.6)
def change(now, bus):
    bus.gone = between(now, 2.5, 4)
play(move, 7.5, change=change, every=50)
`);
  assert.equal(run.error, null, run.error ?? "");
  assert.deepEqual([near(run.seen, 2.4).go, near(run.seen, 2.4).drive > 0.3], [true, true]);
  for (const one of run.seen.filter(({ at }) => at > 2.7 && at < 4)) assert.deepEqual([one.go, one.drive, one.there], [false, 0, false], `at ${one.at}`);
  assert.equal(near(run.seen, 5).there, true);
  assert.equal(run.seen.some((one) => one.go && one.at > 2.7 && one.at < 6.5), false, "still held from before");
  assert.deepEqual([near(run.seen, 7.2).go, near(run.seen, 7.2).drive], [true, 0], "level is taken again from how it's held now");
});

test("wires that say nothing sensible are no Nunchuk, one picked up a whole other way takes that as level, and its tilt can be turned off", () => {
  const run = hold(`
class Stuck(wires.Wires):
    def readfrom_into(self, address, into):
        into[:] = bytes([self.word] * 6)
for word in (0, 255):
    bus = Stuck(lambda at: (0, 0, 0, 0, 0, False, False))
    bus.word = word
    held = nunchuk.Held(nunchuk.Nunchuk(bus))
    was = time.ticks_ms()
    goes = []
    while time.ticks_diff(time.ticks_ms(), was) < 1500:
        held.step(time.ticks_ms())
        goes.append(held.go)
        time.sleep_ms(10)
    print("stuck", word, any(goes), held.pad.level)
def picked(now):
    return (0 if now < 1.2 else 90) + lean(now, 2, 25), 0, 0, 0, 0, False, now > 1.6
play(picked, 2.7)
print("next")
def stick(now):
    return lean(now, 1.5, 30), 25, 0, 0, 1 if between(now, 2, 2.5) else 0, between(now, 2.2, 2.3) or between(now, 2.8, 2.9), now > 1.3
play(stick, 3, tilts=False, every=50)
one, both, little = nunchuk.Axis(), nunchuk.Axis(), nunchuk.Axis()
for _ in range(20):
    one.learn([0, 0, 1], [60, 0, 0], [0, 60, 0], 50)
    for axis, ms in ((both, 50), (little, 2)):
        axis.learn([0, 0, 1], [60, 0, 0], [0, 60, 0], ms)
        axis.learn([0, 0, 1], [0, 60, 0], [0, 0, 60], ms)
print("learnt", one.up, little.up, both.up)
`);
  assert.equal(run.error, null, run.error ?? "");
  assert.deepEqual(run.said, ["stuck 0 False None", "stuck 255 False None", "next", "learnt None None [1.0, 0.0, 0.0]"], "leaning one way only, or hardly at all, teaches it nothing");
  const cut = run.seen.findIndex((one, i) => i > 0 && one.at < /** @type {any} */ (run.seen[i - 1]).at);
  const picked = run.seen.slice(0, cut), stick = run.seen.slice(cut);
  assert.equal(near(picked, 1.8).go, true);
  assert.ok(Math.abs(most(picked, "drive", 1.65, 1.95)) < 0.05, "it doesn't shoot off");
  assert.ok(near(picked, 2.5).drive > 0.35);
  assert.deepEqual([most(stick, "drive", 1.3, 1.95), most(stick, "slide", 0, 3)], [0, 0]);
  assert.equal(near(stick, 2.4).drive, 1);
  assert.equal(near(stick, 2.25).drive, 1, "a tap of C while the stick's pushed doesn't stop it");
  assert.deepEqual(taps(stick), [1, 1]);
});

test("a message the USB wouldn't take is tried again, and one still on its way is never doubled", () => {
  const run = hold(`
import nunchuk_usb
class Line:
    def __init__(self):
        self.says = [False, OSError(16), True]
        self.sent = 0
    def submit_xfer(self, end, what):
        self.sent += 1
        say = self.says.pop(0) if self.says else True
        if isinstance(say, OSError):
            raise say
        return say
class Quiet(nunchuk_usb.Usb):
    def __init__(self):
        pass
usb = Quiet()
for name, value in (("busy", False), ("end", 131), ("sent", 0), ("last", None), ("beat", 0), ("tap", 0), ("tapped", None), ("device", Line())):
    setattr(usb, name, value)
held = nunchuk.Held(None)
print([usb.tell(now, held) for now in (200, 400, 600, 800)], usb.device.sent, usb.busy)
usb.done(131, 0, 6)
print(usb.tell(1000, held), usb.device.sent)
usb.done(131, 0, 6)
now = time.ticks_ms()
later = time.ticks_add(now, 1 << 28)
usb.open, usb.frame, usb.looked, usb.heard, usb.sent, usb.tapped = True, -1, later, later, later, later
held.taps.append(1)
print(usb.there(now), usb.tell(now, held), usb.tap)
usb.heard, usb.looked = later, now
print(usb.there(now))
`, ["nunchuk_usb.py"]);
  assert.equal(run.error, null, run.error ?? "");
  assert.deepEqual(run.said, ["[False, False, True, False] 3 True", "True 4", "True True 1", "False"], "and it's the same after days without a computer, when the clock has gone round");
});

test("a message held up on its way says how it's held as it goes, not how it was", () => {
  const run = hold(`
import part_nunchuk
sent = []
class Slow:
    def joined(self):
        return True
    def feed(self):
        pass
    def ask(self, method, path, body):
        if len(sent) == 6:
            time.sleep_ms(1500)
        sent.append(body())
        return 200, {"menu": False}
began = time.ticks_ms()
bus = wires.Wires(lambda now: (30, 0, 0, 0, 0, False, 1300 < time.ticks_diff(now, began) < 2500))
part_nunchuk.start(Slow(), {"bus0": bus})
part_nunchuk.names["chosen"] = True
while len(sent) < 9:
    part_nunchuk.step(time.ticks_ms())
    time.sleep_ms(4)
print([one["go"] for one in sent], [one["n"] for one in sent])
`, ["part_nunchuk.py"]);
  assert.equal(run.error, null, run.error ?? "");
  const [goes = "", counts] = (run.said.at(-1) ?? "").split("] [");
  const said = goes.slice(1).split(", ");
  assert.ok(said.slice(0, 6).includes("True"), goes);
  assert.deepEqual(said.slice(6), ["False", "False", "False"], "Z was let go while the sixth waited");
  assert.equal(counts, "1, 2, 3, 4, 5, 6, 7, 8, 9]");
});

test("on Wi-Fi a game's told how it's tilted 20 a second with nothing held, and twice a second again once it's over", () => {
  const run = hold(`
import part_nunchuk
sent = []
class Hub:
    set = "game"
    def joined(self):
        return True
    def feed(self):
        pass
    def ask(self, method, path, body):
        sent.append(body()["go"])
        return 200, {"set": self.set}
hub = Hub()
part_nunchuk.start(hub, {"bus0": wires.Wires(lambda now: (30, 0, 0, 0, 0, False, False))})
part_nunchuk.names["chosen"] = True
def count(ms):
    end = time.ticks_add(time.ticks_ms(), ms)
    was = len(sent)
    while time.ticks_diff(end, time.ticks_ms()) > 0:
        part_nunchuk.step(time.ticks_ms())
        time.sleep_ms(4)
    return len(sent) - was
count(700)
quick = count(1000)
hub.set = "menus"
count(600)
print(quick, count(2000), any(sent))
`, ["part_nunchuk.py"]);
  assert.equal(run.error, null, run.error ?? "");
  const [quick, slow, any] = (run.said.at(-1) ?? "").split(" ");
  assert.ok(Number(quick) >= 12 && Number(quick) <= 21, `${quick} in a second`);
  assert.ok(Number(slow) >= 3 && Number(slow) <= 5, `${slow} in two`);
  assert.equal(any, "False");
});

/** @param {string} move @param {(run: ReturnType<typeof bench>) => void} look */
function overWifi(move, look) {
  const run = bench(gadget(move), { "drive_mix.py": files.boardShared["drive_mix.py"], "nunchuk.py": files.boardShared["nunchuk.py"], "part_nunchuk.py": files.boardShared["part_nunchuk.py"], "wires.py": wires });
  look(run);
}

test("on its own battery it's a gadget: whole messages, 20 a second while it's held and 2 when it isn't, let go at once, and a tap is a tap", () => {
  overWifi(`
def move(now):
    return lean(now, 8, 25), 0, 0, 0, between(now, 10.6, 11), between(now, 10, 10.2), between(now, 7.5, 9.6)
`, (run) => {
    /** @type {{ at: number, body: any }[]} */
    const sent = [];
    const note = () => {
      for (const post of run.posts().slice(sent.length)) sent.push({ at: run.state.took, body: post.body });
      return false;
    };
    run.until(() => run.state.text.includes("began"), 10);
    const began = run.state.took;
    for (let gone = 0; gone < 11.5; gone += 0.05) run.until(note, 0.05);
    assert.equal(run.state.error, null, run.state.error ?? "");
    const all = sent.map((one) => one.body);
    for (const [i, one] of all.entries()) {
      assert.deepEqual(Object.keys(one).sort(), [...Object.keys(example), "y"].sort());
      assert.deepEqual([one.v, one.kind, one.n, one.boot, /^[0-9a-f]{8}$/.test(one.boot)], [1, "nunchuk", i + 1, all[0].boot, true]);
      for (const share of [one.drive, one.slide, one.spin, one.y]) assert.ok(share >= -1 && share <= 1);
    }
    const goes = sent.filter((one) => one.body.go);
    const first = /** @type {any} */ (goes[0]).at, last = /** @type {any} */ (goes.at(-1)).at;
    const rate = goes.length / (last - first);
    assert.ok(rate > 10 && rate <= 1000 / times.sticksEveryMs + 0.5, `${rate} a second held`);
    const rest = sent.filter((one) => one.at > began + 4.5 && one.at < first - 0.1);
    const slow = (rest.length - 1) / (/** @type {any} */ (rest.at(-1)).at - /** @type {any} */ (rest[0]).at);
    assert.ok(slow > 1.5 && slow <= 2.3, `${slow} a second at rest`);
    const letGo = began + 9.6;
    assert.ok(goes.length === sent.filter((one) => one.at >= first && one.at <= last).length && last > letGo - 0.2, `held to the end: the last go was ${letGo - last} s before it was let go`);
    const after = /** @type {any} */ (sent.find((one) => one.at > last));
    assert.ok(after.at - letGo <= 0.2, `let go is said at once, not ${after.at - letGo} s later`);
    assert.ok(Math.max(...all.map((one) => one.drive)) > 0.35);
    assert.deepEqual(all.filter((one) => one.buttons !== 0).map((one) => one.buttons), [1]);
    assert.ok(!run.state.text.includes("USB:") || run.state.text.includes("no game controller over USB"), "it goes on without the USB part's file");
    const pushed = sent.filter((one) => one.body.y !== 0);
    assert.ok(pushed.length >= 3 && pushed.every((one) => one.body.y === 1 && !one.body.go), `${pushed.length} while the stick's pushed`);
    assert.ok(/** @type {any} */ (sent[sent.indexOf(/** @type {any} */ (pushed.at(-1))) + 1]).at - /** @type {any} */ (pushed.at(-1)).at <= 0.2, "and the middle's said at once");
  });
});

test("an extra button counts once a press, never from one held at the start or a spike, and one shorter than a message to the hub still counts", () => {
  const run = hold(`
class Leg:
    def __init__(self, level=1):
        self.level = level
        self.hook = None
    def value(self):
        return self.level
    def irq(self, hook, trigger):
        self.hook = hook
    def to(self, level):
        falls = self.level and not level
        self.level = level
        if falls and self.hook:
            self.hook(self)
legs = [Leg(), Leg(0), Leg(), Leg()]
extras = nunchuk.Extras(legs, 1)
now = time.ticks_ms()
def go(ms, every=4):
    global now
    end = time.ticks_add(now, ms)
    while time.ticks_diff(end, now) > 0:
        now = time.ticks_add(now, every)
        time.sleep_ms(every)
        extras.step(now)
def taken():
    out = []
    while True:
        one = extras.one()
        if not one:
            return out
        out.append(one)
go(100)
print("start", taken())
legs[1].to(1); go(60); legs[1].to(0); go(60)
print("the held one, pressed again", taken())
legs[0].to(0); go(8); legs[0].to(1); go(60)
print("a spike", taken())
legs[0].to(0); go(4); legs[0].to(1); go(4); legs[0].to(0); go(80); legs[0].to(1); go(4); legs[0].to(0); go(4); legs[0].to(1); go(80)
print("one that bounces", taken())
time.sleep_ms(30); legs[2].to(0); time.sleep_ms(40); legs[2].to(1); legs[2].to(0); legs[2].to(1); time.sleep_ms(90)
now = time.ticks_ms()
extras.step(now); go(80)
print("while a message was on its way", taken())
time.sleep_ms(30); legs[2].to(0); time.sleep_ms(40)
now = time.ticks_ms()
extras.step(now); go(60); legs[2].to(1); go(60)
print("still down when it was back", taken())
for wait in (0, 4, 16):
    legs[2].to(0); go(wait); time.sleep_ms(60); legs[2].to(1); time.sleep_ms(90)
    now = time.ticks_ms()
    extras.step(now); go(80)
    print("the message began", wait, "after it", taken())
legs[2].to(0); go(8); legs[2].to(1); go(8); time.sleep_ms(60)
now = time.ticks_ms()
extras.step(now); go(80)
print("a spike, then a message", taken())
legs[3].to(0); go(60); legs[3].to(1); go(1600)
print("too long ago", taken())
legs[1].to(1); go(60)
for n in range(2):
    legs[0].to(0); go(40); legs[0].to(1); go(40)
said = []
for yes in (False, False, True, True, True, True, True):
    said.append(extras.bits(now)); extras.heard(yes, now)
print("told", said)
legs[0].to(0); go(40)
said = []
for n in range(3):
    said.append(extras.bits(now)); extras.heard(True, now)
legs[0].to(1); go(40)
said.append(extras.bits(now))
print("held", said)
go(60)
for held in (False, True):
    legs[0].to(0); go(40)
    if not held:
        legs[0].to(1); go(40)
    said = [extras.bits(now)]; extras.heard(False, now)
    go(1000)
    said.append(extras.bits(now)); extras.heard(False, now)
    go(9000)
    for n in range(3):
        said.append(extras.bits(now)); extras.heard(True, now)
    legs[0].to(1); go(60); legs[0].to(0); go(40)
    said.append(extras.bits(now)); extras.heard(True, now)
    legs[0].to(1); go(60)
    said.append(extras.bits(now)); extras.heard(True, now)
    print("never answered", held, said)
`);
  assert.equal(run.error, null, run.error ?? "");
  assert.deepEqual(run.said, ["start []", "the held one, pressed again [2]", "a spike []", "one that bounces [1]", "while a message was on its way [3]", "still down when it was back [3]", "the message began 0 after it [3]", "the message began 4 after it [3]", "the message began 16 after it [3]", "a spike, then a message []", "too long ago []", "told [1, 1, 1, 0, 1, 0, 0]", "held [1, 1, 1, 0]", "never answered False [1, 1, 0, 0, 0, 1, 0]", "never answered True [1, 1, 0, 0, 0, 1, 0]"]);
});

test("extra buttons on real pins go to the hub as four bits only while they're pressed, and a hub from before them still drives the robot", () => {
  overWifi(`
def move(now):
    return 0, 0, 0, 0, 0, False, now > 13
def answer(query, body):
    if old and "extra" in body:
        return 400, {"error": "no"}
    return 200, SAID
old = False
socket.PRETEND["POST /api/drive/hand"] = answer
def age(now):
    global old
    old = now > 12
was = move
def move(now):
    age(now)
    return was(now)
`, (run) => {
    for (const gpio of [9, 10, 13, 14]) run.input(gpio, 1);
    run.input(13, 0);
    run.until(() => run.state.text.includes("began"), 10);
    const bodies = () => run.posts().map((/** @type {any} */ one) => one.body);
    run.until(() => bodies().length > 3, 8);
    assert.equal(run.state.error, null, run.state.error ?? "");
    assert.ok(bodies().length > 3 && bodies().every((one) => one.extra === undefined), "nothing wired, or held as it started, is nothing");
    run.input(10, 0);
    run.until(() => false, 0.06);
    run.input(10, 1);
    run.until(() => false, 0.4);
    run.input(9, 0);
    run.input(14, 0);
    run.until(() => false, 0.4);
    run.input(9, 1);
    run.input(14, 1);
    run.until(() => false, 0.6);
    const bits = bodies().map((one) => one.extra ?? 0);
    assert.deepEqual(bits.filter((one, i) => one !== bits[i - 1]), [0, 2, 0, 9, 0]);
    run.until(() => bodies().at(-1)?.go === true, 12);
    const from = bodies().length;
    run.input(9, 0);
    run.until(() => false, 0.8);
    const late = bodies().slice(from);
    assert.equal(late.filter((one) => one.extra !== undefined).length, 1, "refused once and not said again");
    assert.ok(late.length > 6 && late.every((one) => one.go), "and Z goes on driving");
  });
});

test("the Pico's files for it are the ones in the repo, and none of them touches the certificate, the token or Ctrl+C", () => {
  for (const name of ["nunchuk.py", "nunchuk_usb.py", "part_nunchuk.py"]) {
    assert.equal(files.boardShared[name], onDisk(name));
    assert.doesNotMatch(onDisk(name), /secrets|TOKEN|kbd_intr|KeyboardInterrupt|BaseException|except:|#/);
  }
  assert.match(onDisk("gadget_main.py"), /__import__\("part_nunchuk"\)\.early\(link, mine\)/);
  assert.doesNotMatch(onDisk("nunchuk_usb.py"), /BUILTIN_NONE/);
});

test("the page reads each button the Pico sends, by the number a computer gives it and by the one Android does", () => {
  const found = /^GO, SWAP, MENU, SLOWER, FASTER = (.+)$/m.exec(onDisk("nunchuk_usb.py"));
  const sent = (found?.[1] ?? "").split(", ").map((one) => Number(one.replace("1 << ", "")));
  assert.equal(sent.length, 5);
  const android = /** @type {Record<number, number>} */ ({ 0: 0, 1: 1, 3: 2, 4: 3, 6: 4, 7: 5, 8: 6, 9: 7, 10: 8, 11: 9, 12: 16, 13: 10, 14: 11 });
  const read = (/** @type {number} */ at, /** @type {number} */ count) => {
    const seen = readNunchuk({ id: "Nunchuk", index: 0, mapping: "", axes: [0, 0, 0, 0], buttons: Array.from({ length: count }, (_, i) => ({ pressed: i === at, value: Number(i === at) })) });
    return seen.go ? "go" : seen.buttons;
  };
  const want = ["go", buttons.swap, buttons.menu, buttons.slower, buttons.faster];
  assert.deepEqual(sent.map((at) => read(at, 16)), want);
  assert.deepEqual(sent.map((at) => read(android[at] ?? -1, 17)), want);
  assert.ok(sent.every((at) => ![8, 9].includes(at)), "never a trigger: on the server's pad service the right one can be hold to talk");
});
