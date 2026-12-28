// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";

const here = new URL(".", import.meta.url).pathname;
const folder = new URL("./circuits/boards/", import.meta.url);

/**
 * @param {string} entry
 * @returns {Promise<any>}
 */
async function bundled(entry) {
  const built = await build({ entryPoints: [new URL(entry, import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: here });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

const engine = await bundled("./src/circuits/pico-engine.ts");
const files = await bundled("./src/circuits/board-files.ts");
const lessons = await bundled("./src/circuits/lessons.ts");
const bootrom = readFileSync(new URL("./circuits/pico/bootrom-b1.bin", import.meta.url));
const firmware = readFileSync(new URL("./circuits/pico/micropython-rp2-pico-v1.29.0.bin", import.meta.url));
const keys = { up: 2, down: 18, left: 16, right: 20, press: 3, a: 15, b: 17, x: 19, y: 21 };

/** @param {string} name */
const onDisk = (name) => readFileSync(new URL(name, folder), "utf8");

/** @param {string} [code] @param {{ reply?: number, given?: Record<string, string>, down?: (keyof typeof keys)[] }} [extra] */
function bench(code = lessons.controllerCode, extra = {}) {
  /** @type {any[]} */
  const heard = [];
  /** @type {any[]} */
  const pins = [];
  const pico = engine.createPico({ bootrom, firmware, emit: (/** @type {any} */ event) => heard.push(event), reportEvery: 16 });
  pico.boot();
  while (pico.state() !== "ready") pico.advance(0.005);
  heard.length = 0;
  const state = { text: "", error: /** @type {string | null} */ (null), time: 0, sent: /** @type {{ at: number, button: string, action: string, ago: number, n: number }[]} */ ([]) };
  let counted = 0;
  pico.setFiles({ ...files.boardFilesFor(code), ...extra.given });
  pico.setHubReply(extra.reply ?? 0);
  pico.run(code);
  const api = {
    state,
    pico,
    pins,
    /** @param {number} seconds */
    go(seconds) {
      for (let gone = 0; gone < seconds - 1e-9; gone += 0.02) {
        pico.advance(0.02);
        for (const event of heard.splice(0)) {
          if (event.type === "frame") {
            state.time = event.time;
            for (const pin of event.pins) pins[pin.gpio] = pin;
            state.text += event.text;
            const posts = files.hubPosts(state.text.slice(0, state.text.lastIndexOf("\n") + 1).replace(/\r/g, ""));
            for (; counted < posts.length; counted += 1) state.sent.push({ at: event.time * 1000, .../** @type {any} */ (posts[counted].body) });
          } else if (event.type === "ended" && event.error !== null) state.error = event.error.message;
        }
      }
    },
    /** @param {() => boolean} done @param {number} most */
    until(done, most) {
      for (let gone = 0; gone < most && !done(); gone += 0.1) api.go(0.1);
      return done();
    },
    /** @param {keyof typeof keys} key @param {number} seconds */
    hold(key, seconds) {
      pico.setInput(keys[key], 0);
      api.go(seconds);
      pico.setInput(keys[key], 1);
      api.go(0.2);
    },
    lines() {
      return state.text.split(/\r?\n/).map((line) => line.trim()).filter((line) => line !== "");
    },
    screen() {
      const drawn = api.lines().filter((line) => line.startsWith("screen: "));
      return (drawn[drawn.length - 1] ?? "").slice(8);
    },
    /** @param {number} from */
    actions(from = 0) {
      return state.sent.slice(from).map((one) => `${one.button} ${one.action}`);
    },
  };
  for (const [name, gpio] of Object.entries(keys)) pico.setInput(gpio, extra.down?.some((one) => one === name) ? 0 : 1);
  return api;
}

test("the controller's files in the studio are the files in the repo, and the screen part is one entry in the list of what a part needs", () => {
  assert.equal(files.boardShared["st7789.py"], onDisk("st7789.py"));
  assert.equal(files.boardShared["part_screen.py"], onDisk("part_screen.py"));
  assert.equal(files.boardShared["screen_says.py"], onDisk("screen_says.py"));
  assert.equal(files.boardSim["hub_controller.py"], onDisk("sim/hub_controller.py"));
  assert.deepEqual(files.partFiles.screen, ["st7789.py", "part_screen.py", "screen_says.py", "hub_controller.py"]);
  assert.equal(lessons.controllerCode, `import part_screen\n${files.gadgetProgram}`, "the studio's program is a gadget's own main.py with one line saying what's fitted");
  const given = files.boardFilesFor(lessons.controllerCode);
  assert.deepEqual(Object.keys(given).slice(8), ["st7789.py", "part_screen.py", "screen_says.py", "hub_controller.py"]);
  assert.ok(Object.keys(given).length <= engine.fileRules.most);
  assert.ok(engine.installer(given) !== null, "the simulated Pico takes them all");
  assert.equal(Object.keys(files.boardFilesFor(files.gadgetProgram)).length, 8, "a gadget with nothing fitted gets no part's files");
  const driver = onDisk("st7789.py");
  assert.ok(driver.length < 6000 && onDisk("part_screen.py").length < 20000, "small files: a Pico holds them and the studio's limit has room");
  assert.equal(/framebuf|bytearray\((?!WIDTH \* 2\))/.test(driver), false, "never a whole picture in memory: one row of pixels at a time");
  assert.match(driver, /SPI\(1, baudrate=40000000, polarity=0, phase=0, sck=Pin\(10\), mosi=Pin\(11\)\)/);
  for (const [pin, gpio] of [["cs", 9], ["dc", 8], ["rst", 12]]) assert.ok(driver.includes(`self.${pin} = Pin(${gpio}, Pin.OUT, value=1)`), String(pin));
  assert.ok(driver.includes("self.light = PWM(Pin(13))"));
  assert.ok(onDisk("part_screen.py").includes('KEYS = (("up", 2), ("down", 18), ("left", 16), ("right", 20), ("press", 3), ("a", 15), ("b", 17), ("x", 19), ("y", 21))'));
  assert.equal(/ADC|VSYS|batter/i.test(onDisk("part_screen.py").replace('"low": "Its battery is low"', "")), false, "no batteries-low of its own, only the robot's: it can't be measured properly behind a USB battery box");
});

test("the controller's real program runs in the simulated Pico: it shows what's on the wall, and a press is sent once with its timing and drawn from the reply", () => {
  const run = bench();
  assert.equal(run.until(() => run.screen() === "On the wall | Home", 8), true, run.state.text);
  assert.ok(run.lines().includes("I am controller-1 with 1 parts"));
  assert.equal(run.pins[10].use, "spi");
  assert.equal(run.pins[11].use, "spi");
  assert.ok(run.pins[13].duty > 0.99, "the backlight is full");
  run.hold("right", 0.2);
  assert.deepEqual(run.actions(), ["right down", "right up"]);
  assert.ok(run.state.sent[0].ago >= 20 && run.state.sent[0].ago < 60, `ago ${run.state.sent[0].ago}`);
  assert.equal(run.screen(), "On the wall | Calendar | Next page: Calendar");
  let from = run.state.sent.length;
  run.pico.setInput(keys.right, 0);
  run.go(0.012);
  run.pico.setInput(keys.right, 1);
  run.go(0.3);
  assert.deepEqual(run.actions(from), [], "a bounce shorter than 20 ms sends nothing");
  run.hold("right", 1.75);
  const held = run.state.sent.slice(from);
  assert.deepEqual(held.map((one) => one.action), ["down", "again", "again", "again", "up"], JSON.stringify(held));
  assert.ok(Math.abs(held[1].at - held[0].at - 400) < 80, `first again after ${held[1].at - held[0].at} ms`);
  assert.ok(Math.abs(held[2].at - held[1].at - 600) < 80 && Math.abs(held[3].at - held[2].at - 600) < 80, "then as often as the hub said");
  assert.equal(run.screen(), "On the wall | Printer | Next page: Printer");
  assert.deepEqual(run.state.sent.map((one) => one.n), run.state.sent.map((_, index) => index + 1), "the count only goes up");
  from = run.state.sent.length;
  run.hold("y", 0.12);
  assert.deepEqual(run.actions(from), ["y down", "y up"], "a tap on the bottom button");
  assert.equal(run.screen(), "On the wall | Home | Home");
  from = run.state.sent.length;
  run.hold("y", 2.5);
  const talked = run.state.sent.slice(from);
  assert.deepEqual(talked.map((one) => one.action), ["down", "held", "alive", "alive", "up"], JSON.stringify(talked));
  assert.ok(Math.abs(talked[1].at - talked[0].at - 250) < 80, `held after ${talked[1].at - talked[0].at} ms`);
  assert.ok(Math.abs(talked[2].at - talked[1].at - 1000) < 80 && Math.abs(talked[3].at - talked[2].at - 1000) < 80, "alive every second");
  assert.ok(run.lines().includes("screen: On the wall | Home | Listening"));
  assert.equal(run.screen(), "On the wall | Home | Stopped listening");
  assert.equal(run.state.error, null, run.state.text);
});

test("the menu on its own screen: favourites first, a highlight that moves and scrolls, and a pick that opens the page", () => {
  const run = bench();
  assert.equal(run.until(() => run.screen() === "On the wall | Home", 8), true, run.state.text);
  run.hold("a", 0.1);
  assert.equal(run.screen(), "Favourites | >Trains | Weather | Home | Calendar | My room | The workbench | Music");
  run.hold("down", 0.1);
  assert.equal(run.screen(), "Favourites | Trains | >Weather | Home | Calendar | My room | The workbench | Music");
  const from = run.state.sent.length;
  run.hold("down", 1.2);
  const moved = run.state.sent.slice(from);
  assert.deepEqual(moved.map((one) => one.action), ["down", "again", "again", "again", "again", "again", "up"], "held down it steps at the menu's own pace");
  assert.ok(Math.abs(moved[2].at - moved[1].at - 180) < 60, `${moved[2].at - moved[1].at} ms between steps`);
  assert.equal(run.screen(), "Pages | Calendar | My room | The workbench | Music | >Printer | Deals | Sky");
  run.hold("up", 0.1);
  assert.equal(run.screen(), "Pages | Calendar | My room | The workbench | >Music | Printer | Deals | Sky");
  run.hold("press", 0.1);
  assert.equal(run.screen(), "On the wall | Music | Opened Music");
  run.hold("a", 0.1);
  run.hold("b", 0.1);
  assert.equal(run.screen(), "On the wall | Music | Menu closed");
  run.hold("x", 0.1);
  assert.equal(run.screen(), "On the wall | Music | Tell me more");
  assert.equal(run.state.error, null, run.state.text);
});

test("it says plainly what's wrong: muted, guest mode, locked down, can't find the hub, that isn't my hub, and carries on after each", () => {
  const run = bench();
  assert.equal(run.until(() => run.screen() === "On the wall | Home", 8), true, run.state.text);
  run.pico.setHubReply(10);
  assert.equal(run.until(() => run.screen() === "Muted | Home", 4), true, run.screen());
  run.pico.setHubReply(11);
  assert.equal(run.until(() => run.screen() === "Guest mode | Home", 4), true, run.screen());
  run.pico.setHubReply(12);
  assert.equal(run.until(() => run.screen() === "Controller | Locked down", 4), true, run.screen());
  run.hold("right", 0.1);
  assert.equal(run.screen(), "Controller | Locked down");
  run.pico.setHubReply(0);
  assert.equal(run.until(() => run.screen().startsWith("On the wall | Home"), 4), true, run.screen());
  run.pico.setHubReply(1);
  assert.equal(run.until(() => run.screen() === "Controller | Can't find | the hub | The Wi-Fi's fine. | Is the server on? | I keep looking.", 12), true, run.screen());
  run.pico.setHubReply(2);
  assert.equal(run.until(() => run.screen() === "Controller | That isn't my | hub: set me | up again", 16), true, run.screen());
  assert.equal(run.state.text.includes("never checked"), false, "no token went to a hub that wasn't checked");
  run.pico.setHubReply(0);
  assert.equal(run.until(() => run.screen().startsWith("On the wall | Home"), 16), true, run.screen());
  assert.equal(run.state.error, null, run.state.text);
});

test("left alone the screen dims after 20 s and goes off after a minute, a press lights it again, and the program fits a Pico's memory", () => {
  const run = bench();
  assert.equal(run.until(() => run.screen() === "On the wall | Home", 8), true, run.state.text);
  run.hold("right", 0.1);
  const pressed = run.state.time;
  run.go(18);
  assert.ok(run.pins[13].duty > 0.99, "still lit");
  run.go(3);
  assert.ok(run.pins[13].duty > 0.05 && run.pins[13].duty < 0.25, `dim: ${run.pins[13].duty}`);
  run.go(40);
  assert.ok(run.state.time - pressed > 60 && run.pins[13].duty === 0, `off: ${run.pins[13].duty}`);
  const from = run.state.sent.length;
  run.hold("left", 0.1);
  assert.deepEqual(run.actions(from), ["left down", "left up"], "a press with the screen off still counts");
  assert.ok(run.pins[13].duty > 0.99, "and lights it");
  assert.equal(run.screen(), "On the wall | Home | Previous page: Home");
  assert.equal(run.state.error, null, run.state.text);
  const measure = bench(`import gc
import time
import gadget_link
gc.collect()
before = gc.mem_alloc()
import st7789
import part_screen
lcd = st7789.Screen()
gc.collect()
print("heap", gc.mem_alloc() - before, gc.mem_free())
start = time.ticks_us()
lcd.band(28, 30, "The workbench", 3, part_screen.WHITE, part_screen.BLACK)
print("row", time.ticks_diff(time.ticks_us(), start))
`);
  assert.equal(measure.until(() => measure.lines().some((line) => line.startsWith("row ")), 8), true, measure.state.text);
  const heap = Number(measure.lines().find((line) => line.startsWith("heap "))?.split(" ")[1]);
  const row = Number(measure.lines().find((line) => line.startsWith("row "))?.split(" ")[1]);
  assert.ok(heap > 0 && heap < 8000, `the screen's driver and one row of pixels took ${heap} bytes`);
  assert.ok(row > 0 && row < 120000, `one row of text took ${row} us`);
});

const pretendClock = `import time
now = [1000]
def later(ms):
    now[0] = time.ticks_add(now[0], ms)
class Clock:
    slept = 0
    def ticks_ms(self):
        return now[0]
    def ticks_add(self, a, b):
        return time.ticks_add(a, b)
    def ticks_diff(self, a, b):
        return time.ticks_diff(a, b)
    def sleep_ms(self, ms):
        self.slept = max(self.slept, ms)
        later(min(ms, 1000))
`;

const pretendFinger = `${pretendClock}import gadget_link
class Link:
    answer = 20
    def press(self, button, action, ago=0, steps=None):
        sent.append((action, ago) if steps is None else (action, steps))
        later(self.answer if action == "down" else 20)
        return {"ok": True, "hold": 250} if action == "down" else {"ok": True, "holding": action == "held"}
link = Link()
sent = []
finger = [0, 0]
def touching():
    return finger[0] <= now[0] < finger[1]
def told():
    said = " ".join(one[0] for one in sent)
    del sent[:]
    return said
`;

const cantFind = 'Controller | Can\'t find | your Wi-Fi | "example-wifi" | Is it on, and near | enough? I\'ll join | by myself when it\'s | back.';

const remembered = `import builtins
import io
def kept(name, mode="r"):
    if name == "mine.json":
        return io.StringIO('{"id": "controller-1", "parts": ["screen"]}')
    raise OSError(2)
builtins.open = kept
`;

test("switched on with no Wi-Fi it says Starting, then which Wi-Fi it can't find and what to do, saves its light while it waits, and starts properly when the Wi-Fi comes", () => {
  const run = bench(remembered + lessons.controllerCode, { reply: 3 });
  assert.equal(run.until(() => run.screen() === "Starting", 3), true, run.state.text);
  assert.ok(run.pins[13].duty > 0.99, "the light is on");
  assert.equal(run.until(() => run.screen() === cantFind, 14), true, run.screen());
  assert.equal(run.lines().includes("I am controller-1 with 1 parts"), false, "no part runs until the link is up");
  run.go(20);
  assert.ok(run.pins[13].duty > 0.05 && run.pins[13].duty < 0.25, `dim while it waits: ${run.pins[13].duty}`);
  run.go(42);
  assert.equal(run.pins[13].duty, 0, "then off");
  run.hold("a", 0.4);
  assert.ok(run.pins[13].duty > 0.99, "any button lights it");
  assert.deepEqual(run.actions(), []);
  run.pico.setHubReply(0);
  assert.equal(run.until(() => run.screen() === "On the wall | Home", 80), true, run.state.text);
  run.hold("right", 0.1);
  assert.deepEqual(run.actions(), ["right down", "right up"]);
  assert.equal(run.state.error, null, run.state.text);
});

test("a Wi-Fi that goes while it's in his hand: it says so at once, the buttons and the dimming don't wait for it, and it carries on by itself when it's back", () => {
  const run = bench();
  assert.equal(run.until(() => run.screen() === "On the wall | Home", 8), true, run.state.text);
  run.hold("right", 0.1);
  run.pico.setHubReply(3);
  assert.equal(run.until(() => run.screen() === 'Controller | No Wi-Fi | "example-wifi" | Trying to join it.', 1), true, run.screen());
  const from = run.state.sent.length;
  run.hold("right", 0.1);
  assert.deepEqual(run.actions(from), [], "a press with no Wi-Fi goes nowhere");
  run.go(24);
  assert.ok(run.pins[13].duty > 0.05 && run.pins[13].duty < 0.25, `it dims as it always does: ${run.pins[13].duty}`);
  run.hold("x", 0.1);
  assert.equal(run.screen(), cantFind, "it had joined it before, so the name isn't what's doubted");
  run.pico.setHubReply(0);
  assert.equal(run.until(() => run.screen().startsWith("On the wall | Calendar"), 24), true, run.screen());
  assert.deepEqual(run.actions(from), [], "nothing pressed meanwhile is sent late");
  assert.equal(run.state.error, null, run.state.text);
});

test("a tap whose finger has gone before the hub answers is only a tap: a slow reply never turns it into a hold that starts the microphone", () => {
  const run = bench(`${pretendFinger}import part_screen
clock = Clock()
part_screen.names.update({"time": clock, "clock": clock.ticks_ms, "link": link})
class Pin:
    def value(self):
        return 0 if touching() else 1
def press(ms):
    key = part_screen.Key("y", 21)
    key.pin = Pin()
    part_screen.names["keys"] = [key]
    now[0] = 1000
    finger[0] = 1012
    finger[1] = 1012 + ms
    while now[0] < 3000:
        for _ in range(3):
            part_screen.sample(None)
            later(4)
        part_screen.watch(key, now[0])
    return told()
link.answer = 400
print("tapped:", press(120))
print("held:", press(900))
`);
  assert.equal(run.until(() => run.lines().some((line) => line.startsWith("held:")), 8), true, run.state.text);
  assert.ok(run.lines().includes("tapped: down up"), run.state.text);
  assert.ok(run.lines().includes("held: down held up"), run.state.text);
});

test("a tap whose answer was slow says when the finger really left, so the hub can leave what a late tap would do", () => {
  const slow = onDisk("sim/hub_controller.py").replace("def press(button, action):\n", "SLOWS = [3000]\n\n\ndef press(button, action):\n    import time\n    if SLOWS:\n        time.sleep_ms(SLOWS.pop())\n    return pressed(button, action)\n\n\ndef pressed(button, action):\n");
  const run = bench(lessons.controllerCode, { given: { "hub_controller.py": slow } });
  assert.equal(run.until(() => run.screen() === "On the wall | Home", 8), true, run.state.text);
  run.hold("y", 0.1);
  run.go(4);
  assert.deepEqual(run.actions(), ["y down", "y up"]);
  const [down, up] = run.state.sent;
  assert.ok(down !== undefined && down.ago < 100, `down ${down?.ago} ms`);
  assert.ok(up !== undefined && up.ago > 2700 && up.ago < 3100, `up ${up?.ago} ms`);
  assert.equal(run.state.error, null, run.state.text);
});

test("a button already down when it starts is no press, so one wedged in a bag never starts a talk, and the others still work", () => {
  const run = bench(lessons.controllerCode, { down: ["y"] });
  assert.equal(run.until(() => run.screen() === "On the wall | Home", 8), true, run.state.text);
  run.go(2);
  assert.deepEqual(run.actions(), [], "nothing for the one that was down");
  run.hold("right", 0.1);
  assert.deepEqual(run.actions(), ["right down", "right up"]);
  run.pico.setInput(keys.y, 1);
  run.go(0.2);
  assert.deepEqual(run.actions(2), [], "nor for letting go of it");
  run.hold("y", 0.1);
  assert.deepEqual(run.actions(2), ["y down", "y up"], "then it's a button like any other");
});

/** @type {Record<string, (at: number) => 0 | 1>} */
const noises = {
  "a 50 Hz hum": (at) => ((at * 50) % 1 < 0.45 ? 0 : 1),
  "a 50 Hz hum that's low more than it's high": (at) => ((at * 50) % 1 < 0.6 ? 0 : 1),
  "short dips, a fifth of the time": (at) => ((Math.floor(at * 1000) * 7919) % 97 < 19 ? 0 : 1),
  "a break of 15 ms over and over": (at) => (at % 0.05 < 0.015 ? 0 : 1),
};

/** @param {ReturnType<typeof bench>} run @param {keyof typeof keys} key @param {number} seconds @param {(at: number) => 0 | 1} level */
function rough(run, key, seconds, level) {
  for (let ms = 0; ms < seconds * 1000; ms += 1) {
    run.pico.setInput(keys[key], level(ms / 1000));
    run.pico.advance(0.001);
  }
  run.go(0.02);
}

test("noise on a key's wire is no press, a key held through noise is one press, and a real press beside it still counts", () => {
  const run = bench();
  assert.equal(run.until(() => run.screen() === "On the wall | Home", 8), true, run.state.text);
  for (const [name, level] of Object.entries(noises)) {
    rough(run, "right", 1.5, level);
    assert.deepEqual(run.actions(), [], name);
    run.pico.setInput(keys.right, 1);
    run.go(0.06);
  }
  run.pico.setInput(keys.x, 0);
  rough(run, "right", 0.2, noises["a 50 Hz hum"]);
  run.pico.setInput(keys.right, 1);
  run.pico.setInput(keys.x, 1);
  run.go(0.2);
  assert.deepEqual(run.actions(), ["x down", "x up"], "with noise on another key's wire");
  rough(run, "y", 1.6, (at) => ((Math.floor(at * 1000) * 7919) % 97 < 19 ? 1 : 0));
  run.pico.setInput(keys.y, 1);
  run.go(0.2);
  assert.deepEqual(run.actions(2), ["y down", "y held", "y alive", "y up"], "a loose wire while it's held doesn't let it go and press it again");
  assert.equal(run.state.error, null, run.state.text);
});

test("looks that queued up while the Pico was busy count as one, so one dip after a wait is no press", () => {
  const run = bench(`import time
import gadget_link
import part_screen
class Pin:
    low = 0
    def value(self):
        return 0 if 0 <= time.ticks_diff(time.ticks_ms(), self.low) < self.long else 1
key = part_screen.Key("y", 21)
key.pin = Pin()
part_screen.names["keys"] = [key]
began = time.ticks_ms()
sum(range(20000))
busy = time.ticks_diff(time.ticks_ms(), began)
for long in (12, 60):
    key.pin.low = time.ticks_add(time.ticks_ms(), busy - 4)
    key.pin.long = long
    part_screen.sampling(True)
    sum(range(20000))
    time.sleep_ms(100)
    part_screen.sampling(False)
    print("low for", long, len(key.hits))
`);
  assert.equal(run.until(() => run.lines().some((line) => line.startsWith("low for 60")), 8), true, run.state.text);
  assert.deepEqual(run.lines().filter((line) => line.startsWith("low for")), ["low for 12 0", "low for 60 1"]);
});

test("a key that's stuck down is let go of after half a minute, named on the screen and left out until it's freed, and the others work", () => {
  assert.match(onDisk("part_screen.py"), /^STUCK = 30000$/m);
  const run = bench(lessons.controllerCode, { given: { "part_screen.py": onDisk("part_screen.py").replace("STUCK = 30000", "STUCK = 2000") } });
  assert.equal(run.until(() => run.screen() === "On the wall | Home", 8), true, run.state.text);
  run.pico.setInput(keys.right, 0);
  run.go(4);
  const sent = run.actions();
  assert.equal(sent.at(-1), "right up", sent.join(", "));
  assert.deepEqual([...new Set(sent)], ["right down", "right again", "right up"]);
  assert.ok(sent.length <= 6, sent.join(", "));
  assert.match(run.screen(), /^Stuck key: right \| /);
  let from = run.state.sent.length;
  run.hold("x", 0.1);
  assert.deepEqual(run.actions(from), ["x down", "x up"], "the others work");
  run.pico.setInput(keys.right, 1);
  assert.equal(run.until(() => run.screen().startsWith("On the wall | "), 4), true, run.screen());
  from = run.state.sent.length;
  run.hold("right", 0.1);
  assert.deepEqual(run.actions(from), ["right down", "right up"], "freed, it's a key like any other");
  const wedged = bench(lessons.controllerCode, { down: ["up"], given: { "part_screen.py": onDisk("part_screen.py").replace("STUCK = 30000", "STUCK = 2000") } });
  assert.equal(wedged.until(() => wedged.screen().startsWith("Stuck key: up | "), 12), true, wedged.screen());
  assert.deepEqual(wedged.actions(), [], "one that was down from the start is named too, and never sent");
  assert.equal(run.state.error, null, run.state.text);
});

test("after a sleep that stopped its clock it sets the clock again before it meets the hub, and a wedged button doesn't keep it awake", () => {
  const sleepy = `import sys
import time
import machine as real
class Machine:
    slept = 0
    def __getattr__(self, name):
        return getattr(real, name)
    def lightsleep(self, ms):
        if Machine.slept == 0:
            print("dozing")
            now = time.gmtime(time.time() - 8 * 3600)
            real.RTC().datetime((now[0], now[1], now[2], now[6] + 1, now[3], now[4], now[5], 0))
        Machine.slept += ms
        time.sleep_ms(ms)
sys.modules["machine"] = Machine()
`;
  const given = {
    "secrets.py": `${files.boardSim["secrets.py"]}${sleepy}`,
    "network.py": `${files.boardSim["network.py"]}\n\nWLAN.deinit = lambda self: None\n`,
    "part_screen.py": onDisk("part_screen.py").replace("SLEEP = 300000", "SLEEP = 4000"),
  };
  assert.ok(given["part_screen.py"].includes("SLEEP = 4000"));
  const run = bench(lessons.controllerCode, { given, down: ["b"] });
  assert.equal(run.until(() => run.screen() === "On the wall | Home", 8), true, run.state.text);
  assert.equal(run.until(() => run.lines().includes("dozing"), 6), true, run.state.text);
  run.go(3);
  assert.equal(run.lines().includes("awake"), false, "the button that was down all along doesn't wake it");
  rough(run, "right", 2.5, (at) => (Math.floor(at * 1000) % 7 < 2 ? 0 : 1));
  run.pico.setInput(keys.right, 1);
  run.go(0.1);
  assert.equal(run.lines().includes("awake"), false, "nor does noise on another one's wire");
  run.hold("right", 0.3);
  assert.equal(run.until(() => run.screen() === "On the wall | Home", 8), true, run.state.text);
  assert.ok(run.lines().includes("awake") && run.lines().includes("screen: Waking up"));
  assert.equal(run.state.text.includes("not my hub"), false, "the clock was set before the certificate was looked at");
  assert.equal(run.state.text.includes("set me up again"), false);
  assert.deepEqual(run.actions(), [], "the press that woke it isn't sent");
  assert.equal(run.state.error, null, run.state.text);
});

test("the controller's build steps say what he will really see, and that BOOTSEL stays in reach", () => {
  const guide = lessons.lessons.find((/** @type {any} */ one) => one.id === "controller").guide;
  const all = [...guide.wiring, ...guide.checks, ...guide.trouble, ...guide.unconfirmed].join("\n");
  assert.equal(/sits over the BOOTSEL|covers BOOTSEL/.test(all + readFileSync(new URL("../README.md", import.meta.url), "utf8")), false);
  assert.match(guide.wiring.join("\n"), /BOOTSEL button stays in reach/);
  assert.match(guide.checks.join("\n"), /says Starting, then what's on the wall\. If it can't get on the Wi-Fi it says which Wi-Fi, what's wrong and what to do/);
  const trouble = guide.trouble.join("\n");
  for (const said of ["No Wi-Fi called", "Wrong password for", "Can't join", "Can't find your Wi-Fi", "Can't find the hub", "That isn't my hub"]) assert.ok(trouble.includes(said), `${said}, as the screen puts it`);
  assert.doesNotMatch([...guide.setup, ...guide.trouble].join("\n"), /fetches the screen's/);
  assert.match(guide.trouble.join("\n"), /Thonny loses the board about 8 seconds after you press Stop/);
  const server = guide.setup.find((/** @type {string} */ line) => line.startsWith("On the server"));
  assert.match(server, /^On the server, in ~\/docker: PICO_GADGETS needs to be on in api\/\.env\. Look for its line first: it may be there already, so change it if it is and add it only if it isn't\. If you changed anything, run docker compose up -d --wait api\. If the set-up sheet on the Gadgets page says One step on the server is missing, run the command it shows\. Done when: the Gadgets page has Add a gadget on it\.$/);
  assert.ok(guide.setup.some((/** @type {string} */ line) => line.startsWith("On the laptop: open the hub's Gadgets page, tap Add a gadget, pick Controller and tap Add it.")));
  assert.ok(guide.setup.some((/** @type {string} */ line) => line.includes("each one's flat minus end against the spring")));
  assert.match(guide.setup.at(-1), /pick Controller case under Start from a board case \(needs MODEL_DESIGN on\)/);
  const line = (/** @type {RegExp} */ words) => guide.setup.findIndex((/** @type {string} */ one) => words.test(one));
  const [bare, ran, fitted, drawn] = [/^In Thonny: with the Pico plugged into the laptop and nothing plugged onto it/, /then Set up\. Restarting\.$/, /pull its lead out, fit the screen board as the wiring steps say, then plug the lead back in/, /^On the Pico: watch the screen/].map(line);
  assert.ok(bare >= 0 && ran > bare && fitted > ran && drawn > fitted, "the set-up file replaces whatever program was on the Pico before the screen board goes on");
  assert.match(guide.setup[fitted], /an old program can hold a pin high that a button joins to ground, GP15 and the A button for one, and putting MicroPython on again leaves the old main\.py there\. The set-up file has just replaced it\./);
  assert.equal(guide.setup.filter((/** @type {string} */ one) => /fit the screen board/.test(one)).length, 1);
  assert.match(guide.wiring[0], /Do the set-up steps below first, as far as the one that fits this board, with nothing plugged onto the Pico\./);
});
