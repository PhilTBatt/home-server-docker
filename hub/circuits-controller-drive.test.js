// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { bench, files, onDisk } from "./circuits-pico-bench.js";
import { buttons, limits, stopWords, times } from "./drive-shared.js";

const keys = { up: 2, down: 18, left: 16, right: 20, press: 3, a: 15, b: 17, x: 19, y: 21 };
const says = { near: 30, quiet: 31, "no-robot": 32, tipped: 34, low: 35 };
const other = 33;
const squashed = 36;
const switchedOff = 38;
const guests = 39;
const far = (/** @type {number} */ tens) => 40 + tens;

const wall = files.boardSim["hub_controller.py"]
  .replace('"Deals", "Sky"', '"Deals", "Drive"')
  .replace("    if up and have is not None", '    if not up and FLAT[now["page"]] == "Drive":\n        shown["drive"] = "Drive"\n    if up and have is not None');

const hub = `import json
import machine
import socket
import time
SCRIPT = 0x4005800C
STOPS = ${JSON.stringify(Object.fromEntries(Object.entries(says).map(([word, code]) => [code, word]))).replace(/"(\d+)"/g, "$1")}
now = {"on": ON, "menu": False, "was": 0, "mine": False}
def stopped(go):
    code = machine.mem32[SCRIPT]
    return "off" if not now["on"] else "menu" if now["menu"] else STOPS[code] if code in STOPS else None if (go and code != ${squashed}) or code == ${other} else "let-go"
def near():
    code = machine.mem32[SCRIPT]
    return 140 if code == 30 else (code - 40) * 100 + 45 if code > 40 else None
def look(query, body):
    print("looked")
    if machine.mem32[SCRIPT] == ${switchedOff}:
        return 404, {"error": "Drive mode is switched off: set DRIVE_MODE to on in api/.env"}
    who = {"id": "nunchuk-1", "name": "Nunchuk"} if machine.mem32[SCRIPT] == ${other} else {"id": "controller-1", "name": "My controller"} if now["mine"] else None
    return 200, {"v": 1, "on": now["on"], "driver": who, "echoes": [{"i": n, "a": 15, "mm": 812, "at": {"x": 120, "y": -40, "turn": 85.5}, "ageMs": n} for n in range(${limits.echoesMost} if now["on"] else 0)]}
def start(query, body):
    print("start", body)
    if machine.mem32[SCRIPT] == ${guests}:
        return 409, {"error": "Not while guests are here"}
    now["on"] = True
    return 200, {"v": 1, "on": True}
def sticks(query, body):
    one = json.loads(body)
    pressed = one["buttons"] & ~now["was"]
    now["was"] = one["buttons"]
    if pressed & 16:
        now["on"] = now["menu"] = False
    if pressed & 2:
        now["menu"] = not now["menu"]
    now["mine"] = one["go"] and machine.mem32[SCRIPT] not in (${other}, ${squashed}) and not now["menu"]
    import part_screen
    print("sticks", time.ticks_ms(), pressed, body)
    time.sleep_ms(SLOW)
    return 200, {"v": 1, "on": now["on"], "yours": now["mine"], "top": 60, "wheels": "two", "menu": now["menu"], "view": None, "stopped": stopped(one["go"]), "near": near()}
socket.PRETEND.update({"GET /api/drive": look, "POST /api/drive/start": start, "POST /api/drive/sticks": sticks})
`;

/** @param {{ on?: boolean, slow?: number }} [how] */
function controller({ on = false, slow = 0 } = {}) {
  const run = bench(`import pretend_drive\nimport part_screen\n${files.gadgetProgram}`, { "hub_controller.py": wall, "pretend_drive.py": hub.replace("ON", on ? "True" : "False").replace("SLOW", String(slow)), "st7789.py": onDisk("st7789.py"), "part_screen.py": onDisk("part_screen.py") });
  for (const gpio of Object.values(keys)) run.input(gpio, 1);
  let from = 0;
  const api = {
    ...run,
    screen: () => (run.lines().filter((line) => line.startsWith("screen: ")).at(-1) ?? "").slice(8),
    /** @param {number} seconds */
    go: (seconds) => void run.until(() => false, seconds),
    /** @param {string} words @param {number} [most] */
    shows: (words, most = 4) => run.until(() => api.screen().includes(words), most),
    mark: () => void (from = run.lines().length),
    since: () => run.lines().slice(from),
    /** @param {keyof typeof keys} key */
    hold: (key) => run.input(keys[key], 0),
    /** @param {keyof typeof keys} key */
    free: (key) => run.input(keys[key], 1),
    /** @param {keyof typeof keys} key */
    tap(key) {
      api.hold(key);
      api.go(0.1);
      api.free(key);
      api.go(0.3);
    },
    /** @returns {{ at: number, pressed: number, body: any }[]} */
    sticks: () => api.since().filter((line) => line.startsWith("sticks ")).map((line) => {
      const [, at, pressed] = line.split(" ");
      return { at: Number(at), pressed: Number(pressed), body: JSON.parse(line.slice(line.indexOf("{"))) };
    }),
    pickDrive() {
      api.tap("a");
      for (let n = 0; n < 12 && !api.screen().includes(">Drive"); n += 1) api.tap("up");
      assert.ok(api.screen().includes(">Drive"), api.screen());
      api.tap("press");
    },
  };
  assert.equal(api.shows(on ? "Driving" : "On the wall | Home", 9), true, run.state.text);
  return api;
}

test("the words, the buttons and the times on the small screen are the ones every other part of drive mode uses", () => {
  const program = onDisk("part_screen.py");
  const words = Object.fromEntries([.../STOPS = \{\n([^}]+)\}/.exec(program)?.[1].matchAll(/"([a-z-]+)": "([^"]+)"/g) ?? []].map((one) => [one[1], one[2]]));
  assert.deepEqual(words, Object.fromEntries(Object.entries(stopWords).filter(([word]) => word !== "off" && word !== "let-go")));
  assert.match(program, new RegExp(`BITS = \\{"x": ${buttons.swap}, "y": ${buttons.menu}, "b": ${buttons.leave}\\}`));
  const number = (/** @type {string} */ name) => Number(new RegExp(`^${name} = (\\d+)$`, "m").exec(program)?.[1]);
  assert.ok(number("FAST") <= times.sticksEveryMs && 1000 / number("FAST") < limits.sticksASecond && number("SLOW") === 500);
});

test("with drive mode on it shows who's driving, the top speed, how close the nearest thing is and why it's stopped, and tells the hub twice a second until something's held", () => {
  const run = controller({ on: true });
  run.go(0.5);
  assert.equal(run.screen(), "Driving | Nobody yet | ring 0 | Nothing close | Hold A to drive | Top speed 60% | X view Y menu B end");
  run.mark();
  run.go(3);
  const idle = run.sticks();
  assert.ok(idle.length >= 5 && idle.length <= 7, `${idle.length} in 3 seconds`);
  assert.deepEqual(Object.keys(idle[0].body).sort(), ["boot", "buttons", "drive", "go", "kind", "n", "slide", "spin", "v"]);
  assert.match(idle[0].body.boot, /^[0-9a-f]{8}$/);
  assert.ok(idle.every((one, index) => one.body.boot === idle[0].body.boot && one.body.n === idle[0].body.n + index && one.body.go === false && one.body.buttons === 0 && one.body.kind === "controller"));
  run.mark();
  run.reply(far(3));
  run.hold("a");
  run.hold("up");
  run.go(2);
  const held = run.sticks().filter((one) => one.body.go);
  const gaps = held.slice(1).map((one, index) => one.at - held[index].at).sort((a, b) => a - b);
  assert.ok(gaps[Math.floor(gaps.length / 2)] <= 55, `${gaps[Math.floor(gaps.length / 2)]} ms between messages`);
  assert.ok(gaps[gaps.length - 1] < times.sticksOldMs, `never so long that the hub would forget it: ${gaps[gaps.length - 1]} ms`);
  assert.deepEqual([held.at(-1)?.body.drive, held.at(-1)?.body.slide, held.at(-1)?.body.spin], [1, 0, 0]);
  assert.equal(run.screen(), "Driving | You | ring 3 | 34 cm | Top speed 60% | X view Y menu B end");
  run.hold("right");
  run.go(0.3);
  const curve = run.sticks().at(-1)?.body;
  run.free("up");
  run.go(0.3);
  const turn = run.sticks().at(-1)?.body;
  assert.ok(curve.drive === 1 && curve.spin > 0.2 && curve.spin < 0.5 && turn.drive === 0 && turn.spin > curve.spin && turn.spin <= 1, JSON.stringify([curve, turn]));
  run.mark();
  run.free("a");
  run.go(0.12);
  assert.equal(run.sticks().some((one) => one.body.go === false), true, "letting go is said at once, not at the next half second");
  assert.equal(run.state.error, null, run.state.text);
});

test("with the hub a long way off, the first message after he lets go of A or of the stick says so, and a quick A still picks in the menu", () => {
  const run = controller({ on: true, slow: 120 });
  /** @param {"a" | "up"} key @param {(body: any) => boolean} still */
  const late = (key, still) => {
    let found = 0;
    for (let n = 0; n < 20; n += 1) {
      run.hold(key);
      run.go(0.45 + n * 0.007);
      assert.equal(still(run.sticks().at(-1)?.body), true, "it was being said while he held it");
      run.free(key);
      run.mark();
      run.go(0.4);
      if (still(run.sticks()[0].body)) found += 1;
    }
    return found;
  };
  const go = late("a", (body) => body.go);
  assert.ok(go <= 5, `${go} of 20 still said go: only one already being written can`);
  run.hold("a");
  const forwards = late("up", (body) => body.go && body.drive === 1);
  assert.ok(forwards <= 5, `${forwards} of 20 still said forwards with A held: only one already being written can`);
  run.free("a");
  run.go(0.5);
  run.tap("y");
  run.go(0.5);
  run.mark();
  run.hold("a");
  run.go(0.06);
  run.free("a");
  run.go(0.6);
  assert.equal(run.sticks().filter((one) => one.body.go).length >= 1, true, "a tap that was over before the hub answered is still a pick");
  assert.equal(run.state.error, null, run.state.text);
});

test("held for a long drive the screen stays lit, and every reason it can stop for is on it in plain words", () => {
  const run = controller({ on: true });
  for (const [word, code] of Object.entries(says)) {
    run.reply(code);
    assert.equal(run.until(() => run.screen().replaceAll(" | ", " ").includes(stopWords[/** @type {keyof typeof stopWords} */ (word)]), 2), true, `${word}: ${run.screen()}`);
  }
  run.reply(says.near);
  run.go(0.7);
  assert.ok(run.screen().includes("ring 1 | 14 cm"), run.screen());
  run.reply(other);
  assert.equal(run.shows("Nunchuk", 4), true);
  assert.equal(run.screen(), "Driving | Nunchuk | ring 0 | Nothing close | Let them stop, then | hold A to take over | Top speed 60% | X view Y menu B end");
  run.reply(far(8));
  run.hold("a");
  run.go(22);
  assert.ok(run.state.light > 0.99, `lit after 22 seconds of holding A: ${run.state.light}`);
  assert.equal(run.screen().startsWith("Driving | You"), true);
  assert.equal(run.state.text.includes("stopped:"), false, "the part never broke");
  assert.equal(run.state.error, null, run.state.text);
});

test("held while somebody else was driving, it says to let go of A first, and not in the half second anybody has to wait", () => {
  const run = controller({ on: true });
  run.reply(squashed);
  run.hold("a");
  run.go(0.4);
  assert.ok(run.screen().includes("Hold A to drive"), run.screen());
  assert.equal(run.shows("Let go of A, then | hold it again", 2), true, run.screen());
  run.free("a");
  assert.equal(run.shows("Hold A to drive", 2), true, run.screen());
  run.reply(other);
  assert.equal(run.shows("Nunchuk", 5), true, run.screen());
  run.hold("a");
  run.go(1);
  assert.ok(run.screen().includes("Let them stop, then"), run.screen());
  run.reply(squashed);
  assert.equal(run.shows("Let go of A, then | hold it again", 1), true, `and once they have stopped: ${run.screen()}`);
  run.reply(other);
  assert.equal(run.shows("Let them stop, then", 1), true, run.screen());
  run.reply(squashed);
  run.free("a");
  assert.equal(run.shows("Hold A to drive", 5), true, run.screen());
  run.go(1);
  assert.ok(run.screen().includes("Hold A to drive"), run.screen());
  run.reply(far(8));
  run.hold("a");
  run.go(1.5);
  assert.ok(run.screen().startsWith("Driving | You") && !run.screen().includes("hold it again"), run.screen());
  assert.equal(run.state.error, null, run.state.text);
});

test("X is the next view, Y the menu and B leaves, each once a press, and the B that leaves is no press on the wall", () => {
  const run = controller({ on: true });
  run.mark();
  run.tap("x");
  run.tap("x");
  assert.deepEqual(run.sticks().map((one) => one.pressed).filter(Boolean), [buttons.swap, buttons.swap]);
  run.tap("y");
  run.go(0.4);
  assert.ok(run.screen().includes("Stopped while the | menu's open") && run.screen().endsWith("A picks, Y shuts it"), run.screen());
  run.mark();
  run.tap("down");
  assert.equal(run.sticks().some((one) => one.body.drive === -1 && !one.body.go), true, "the joystick moves the menu with A let go");
  run.tap("y");
  run.mark();
  run.hold("b");
  assert.equal(run.shows("On the wall", 2), true);
  run.go(0.5);
  run.free("b");
  run.go(1);
  assert.deepEqual(run.sticks().map((one) => one.pressed).filter(Boolean), [buttons.leave]);
  assert.deepEqual(run.since().filter((line) => line.includes('"button"')), [], "nothing was pressed on the wall");
  run.tap("a");
  assert.ok(run.screen().startsWith("Favourites | >Trains"), "then its buttons are the wall's again");
  assert.equal(run.state.error, null, run.state.text);
});

test("picked from its own menu with drive mode off, it asks once: no leaves everything alone, and only a yes turns it on", () => {
  const run = controller();
  run.mark();
  run.pickDrive();
  assert.equal(run.shows("Drive mode is off | Turn it | on? | A yes | B no"), true, run.screen());
  for (const key of /** @type {const} */ (["up", "right", "x", "y", "press"])) run.tap(key);
  assert.equal(run.shows("Turn it | on?"), true, "only A and B answer it");
  assert.equal(run.since().some((line) => line.startsWith("start ")), false);
  run.tap("b");
  assert.equal(run.screen().startsWith("On the wall | Drive"), true);
  run.go(5);
  assert.equal(run.screen().startsWith("On the wall | Drive"), true, "it doesn't ask again by itself");
  run.pickDrive();
  assert.equal(run.shows("Turn it | on?"), true);
  run.mark();
  run.hold("a");
  assert.equal(run.shows("Driving", 2), true);
  run.go(0.5);
  assert.deepEqual(run.since().filter((line) => line.startsWith("start ")), ['start {"robot": "real"}']);
  assert.equal(run.sticks().some((one) => one.body.go), false, "the A that said yes isn't A held to drive");
  run.free("a");
  run.go(0.3);
  run.hold("a");
  run.go(0.3);
  assert.equal(run.sticks().at(-1)?.body.go, true);
  assert.equal(run.since().some((line) => line.includes('"button"')), false);
  assert.equal(run.state.error, null, run.state.text);
});

test("switched off on the hub, or with guests there, it says so and nothing starts, and while drive mode is off nothing it did before has changed", () => {
  const run = controller();
  run.reply(switchedOff);
  run.go(4);
  run.mark();
  run.go(12);
  assert.equal(run.since().filter((line) => line === "looked").length, 0, "with the switch off it asks once a minute, not every few seconds");
  run.tap("right");
  assert.ok(run.screen().includes("Next page: Calendar"), run.screen());
  assert.equal(run.sticks().length, 0, "no sticks are ever sent");
  run.pickDrive();
  assert.equal(run.shows("Drive mode is | switched off on the | hub"), true, run.screen());
  run.reply(guests);
  run.pickDrive();
  assert.equal(run.shows("Turn it | on?"), true);
  run.tap("a");
  assert.equal(run.shows("Not while guests | are here"), true, run.screen());
  assert.equal(run.screen().startsWith("On the wall"), true);
  assert.equal(run.state.error, null, run.state.text);
});

test("with the signal lost it says what's wrong in place of the drive, and carries on by itself when it's back", () => {
  const run = controller({ on: true });
  run.hold("up");
  run.reply(1);
  assert.equal(run.shows("Driving | Can't find | the hub", 8), true, run.screen());
  run.reply(3);
  assert.equal(run.shows("Driving | No Wi-Fi", 6), true, run.screen());
  run.reply(0);
  assert.equal(run.shows("Hold A to drive", 40), true, run.screen());
  assert.equal(run.state.error, null, run.state.text);
});

test("with the hub a long way off no quick tap is lost: each is played in its turn, with how old it is", () => {
  const run = bench(`import time
import part_screen
class Link:
    def press(self, button, action, ago=0, steps=None):
        sent.append(button + " " + action)
        ages.append(ago)
        time.sleep_ms(180)
        return {"ok": True, "did": "menu-down", "again": 150} if action == "down" else {"ok": True}
class Pin:
    def __init__(self, presses):
        self.presses = presses
    def value(self):
        now = time.ticks_ms()
        return 0 if any(0 <= time.ticks_diff(now, start) < 80 for start in self.presses) else 1
sent = []
ages = []
part_screen.names.update({"link": Link()})
begin = time.ticks_ms() + 200
part_screen.keys.extend([part_screen.Key("down", 18), part_screen.Key("press", 3)])
part_screen.keys[0].pin = Pin([begin, begin + 250, begin + 500, begin + 1000])
part_screen.keys[1].pin = Pin([begin + 750])
part_screen.sampling(True)
part_screen.names["asked"] = part_screen.names["due"] = begin + 9000
class Quiet(Link):
    pass
while time.ticks_diff(time.ticks_ms(), begin) < 2600:
    now = time.ticks_ms()
    waiting = [key for key in part_screen.keys if key.hits]
    waiting.sort(key=lambda key: time.ticks_diff(key.hits[0], now))
    for key in waiting + [key for key in part_screen.keys if key not in waiting]:
        part_screen.watch(key, now)
    time.sleep_ms(10)
print("sent:", ", ".join(one for one in sent if one.endswith("down")))
print("oldest:", max(ages))
`, { "st7789.py": onDisk("st7789.py"), "part_screen.py": onDisk("part_screen.py") });
  assert.equal(run.until(() => run.lines().some((line) => line.startsWith("oldest:")), 12), true, run.state.text);
  assert.ok(run.lines().includes("sent: down down, down down, down down, press down, down down"), run.state.text);
  const oldest = Number(run.lines().find((line) => line.startsWith("oldest:"))?.slice(8));
  assert.ok(oldest > 20 && oldest < 1500, `the last one was ${oldest} ms old, which the hub still takes`);
});

test("with the wall's own menu up its highlight moves on the small screen as he presses, waits for the wall to catch up, and gives way when the wall says otherwise", () => {
  const run = bench(`import time
import part_screen
asks = []
class Link:
    at = 0
    def view(self, menu):
        view = {"state": "ok", "title": "Home", "up": True, "at": self.at, "list": "x", "late": True}
        if menu:
            view["menu"] = [["Menu", ["Every page", "Music", "Lights"]]]
        return view
    def press(self, button, action, ago=0, steps=None):
        return {"ok": True, "did": "menu-" + button, "screen": self.view(False)}
    def ask(self, method, path, body=None):
        asks.append(path)
        return 200, {"screen": self.view(path.endswith("=0"))}
link = Link()
part_screen.names["link"] = link
part_screen.ask(time.ticks_ms())
def says(what):
    print(what, part_screen.view["at"])
says("first")
down = part_screen.Key("down", 18)
up = part_screen.Key("up", 2)
part_screen.send(down, "down")
part_screen.send(down, "again")
says("two down")
part_screen.ask(time.ticks_ms())
says("still behind")
link.at = 2
part_screen.ask(time.ticks_ms())
says("caught up")
part_screen.send(down, "down")
says("round to the top")
part_screen.send(up, "down")
says("and back")
link.at = 1
time.sleep_ms(1600)
part_screen.ask(time.ticks_ms())
says("the wall says")
part_screen.names["asked"] = time.ticks_ms()
part_screen.send(part_screen.Key("a", 15), "down")
print("asks again in", part_screen.ASK - time.ticks_diff(time.ticks_ms(), part_screen.asked))
print("done")
`, { "st7789.py": onDisk("st7789.py"), "part_screen.py": onDisk("part_screen.py") });
  assert.equal(run.until(() => run.lines().includes("done"), 12), true, run.state.text);
  assert.deepEqual(run.lines().slice(-9, -2), ["first 0", "two down 2", "still behind 2", "caught up 2", "round to the top 0", "and back 2", "the wall says 1"]);
  const soon = Number(/^asks again in (\d+)$/.exec(run.lines().at(-2) ?? "")?.[1]);
  assert.ok(soon > 0 && soon <= 200, `a press that changed nothing yet is looked at again in ${soon} ms, not three seconds`);
});

test("the question comes only from picking Drive: anything else picked while that page is up is just that", () => {
  const run = bench(`import time
import part_screen
class Link:
    def view(self):
        return {"state": "ok", "title": "Drive", "up": False, "at": -1, "list": "0", "drive": "Drive"}
    def press(self, button, action, ago=0, steps=None):
        return {"ok": True, "did": "pick", "said": "Picked", "screen": self.view()}
    def ask(self, method, path, body=None):
        return 200, {"screen": self.view(), "on": False, "driver": None}
    def wired(self):
        return False
    def joined(self):
        return True
    wlan = None
part_screen.names["link"] = Link()
part_screen.names["level"] = 2
part_screen.names["light"] = part_screen.names["show"] = lambda *more: None
for at in (0, 1, 2):
    part_screen.names["menu"] = [["Every page", ["Music", "Drive", "Sky"]]]
    part_screen.names["flat"] = [(0, title) for title in ("Music", "Drive", "Sky")]
    part_screen.names["view"] = {"state": "ok", "title": "Drive", "up": True, "at": at, "list": "0", "drive": "Drive"}
    part_screen.names["asking"] = False
    part_screen.names["picked"] = None
    part_screen.send(part_screen.Key("press", 3), "down")
    part_screen.names["touched"] = time.ticks_ms()
    part_screen.step(time.ticks_ms())
    print("picked", part_screen.flat[at][1], part_screen.asking)
print("done")
`, { "st7789.py": onDisk("st7789.py"), "part_screen.py": onDisk("part_screen.py") });
  assert.equal(run.until(() => run.lines().includes("done"), 12), true, run.state.text);
  assert.deepEqual(run.lines().slice(-4), ["picked Music False", "picked Drive True", "picked Sky False", "done"]);
});

test("a button that went down while the hub was being asked counts for nothing on the other side of a change, and a flicker in a held one is not a second press", () => {
  const run = bench(`import time
import part_screen
class Pin:
    def __init__(self, spans):
        self.spans = spans
    def value(self):
        now = time.ticks_diff(time.ticks_ms(), begin)
        return 0 if any(start <= now < end for start, end in self.spans) else 1
begin = time.ticks_ms()
a = part_screen.Key("a", 15)
b = part_screen.Key("b", 17)
part_screen.keys.extend([a, b])
part_screen.sampling(True)
def play(key, spans, ms):
    global begin
    key.pin = Pin(spans)
    begin = time.ticks_ms()
    went = 0
    while time.ticks_diff(time.ticks_ms(), begin) < ms:
        if part_screen.moved(key, time.ticks_ms()) and key.down:
            went += 1
        time.sleep_ms(5)
    return went
a.pin = b.pin = Pin([])
b.pin = Pin([(0, 400)])
begin = time.ticks_ms()
time.sleep_ms(100)
part_screen.rested()
late = 0
while time.ticks_diff(time.ticks_ms(), begin) < 700:
    if part_screen.moved(b, time.ticks_ms()):
        late += 1
    time.sleep_ms(5)
print("pressed meanwhile:", late)
print("pressed again:", play(b, [(50, 200)], 400))
print("flickers:", play(a, [(50, 300), (308, 600), (612, 900), (915, 1200)], 1400))
print("two real presses:", play(a, [(50, 150), (200, 300)], 500))
print("done")
`, { "st7789.py": onDisk("st7789.py"), "part_screen.py": onDisk("part_screen.py") });
  assert.equal(run.until(() => run.lines().includes("done"), 14), true, run.state.text);
  assert.deepEqual(run.lines().slice(-5), ["pressed meanwhile: 0", "pressed again: 1", "flickers: 1", "two real presses: 2", "done"]);
});

test("nothing on its screen is cut off in the middle of a word: a long page name is drawn smaller, and a long answer uses the room there is", () => {
  const long = ["Departures", "The window over the city", "How Jarvis works", "What's out there?", "Your room in 3D", "Home"];
  const run = bench(`import part_screen
import st7789
class Link:
    wlan = None
    def standing(self):
        return "ok"
    def wired(self):
        return False
    def away(self):
        return AWAY
part_screen.names["link"] = Link()
for AWAY in (False, True):
    for title in ${JSON.stringify(long)}:
        part_screen.names["view"] = {"state": "ok", "title": title, "up": False, "at": -1, "list": "0"}
        part_screen.names["said"] = "The wall's page on that screen is from before this: open it again, or restart the TV's browser"
        rows = part_screen.frame()
        print("page:", sum(row[0] for row in rows), "|".join("%d:%s" % (row[2], row[1]) for row in rows if row[1]))
part_screen.names["menu"] = [["Every page", ${JSON.stringify(long.slice(2, 5))}]]
part_screen.names["flat"] = [(0, title) for title in part_screen.names["menu"][0][1]]
part_screen.names["view"] = {"state": "ok", "title": "", "up": True, "at": 1, "list": "x"}
print("menu:", "|".join("%d:%s" % (row[2], row[1]) for row in part_screen.frame()))
print("done")
`, { "st7789.py": onDisk("st7789.py"), "part_screen.py": onDisk("part_screen.py") });
  assert.equal(run.until(() => run.lines().includes("done"), 10), true, run.state.text);
  const most = /** @type {Record<string, number>} */ ({ 2: 19, 3: 13, 4: 9 });
  const pages = run.lines().filter((line) => line.startsWith("page: "));
  assert.equal(pages.length, 12);
  for (const [index, line] of pages.entries()) {
    const [, high, rest] = /^page: (\d+) (.+)$/.exec(line) ?? [];
    assert.equal(Number(high), 240, "it fills the screen and no more");
    const rows = rest.split("|").map((row) => ({ size: row[0], words: row.slice(2) }));
    for (const row of rows) assert.ok(row.words.length <= most[row.size], line);
    assert.equal(rows[0].words, index < 6 ? "On the wall" : "On the wall (away)");
    const words = rows.slice(1).map((row) => row.words).join(" ");
    assert.ok(words.startsWith(long[index % 6]), line);
    if (long[index % 6] === "Home") assert.ok(words.endsWith("or restart the TV's browser"), line);
  }
  assert.ok(run.lines().includes("menu: 2:Every page|2:How Jarvis works|2:What's out there?|2:Your room in 3D"), run.state.text);
});
