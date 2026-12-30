// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { bench, engine, files, keys, lessons, onDisk, rough } from "./circuits-controller-bench.js";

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
  assert.ok(guide.setup.some((/** @type {string} */ line) => line.startsWith("On the laptop: open the hub's Gadgets page, tap the plus (Add a gadget), pick Controller and tap Add it.")));
  assert.ok(guide.setup.some((/** @type {string} */ line) => line.includes("each one's flat minus end against the spring")));
  assert.match(guide.setup.at(-1), /pick Controller case under Start from a board case \(needs MODEL_DESIGN on\)/);
  const line = (/** @type {RegExp} */ words) => guide.setup.findIndex((/** @type {string} */ one) => words.test(one));
  const [bare, ran, fitted, drawn] = [/^In Thonny: with the Pico plugged into the laptop and nothing plugged onto it/, /then Set up\. Restarting\.$/, /pull its lead out, fit the screen board as the wiring steps say, then plug the lead back in/, /^On the Pico: watch the screen/].map(line);
  assert.ok(bare >= 0 && ran > bare && fitted > ran && drawn > fitted, "the set-up file replaces whatever program was on the Pico before the screen board goes on");
  assert.match(guide.setup[fitted], /an old program can hold a pin high that a button joins to ground, GP15 and the A button for one, and putting MicroPython on again leaves the old main\.py there\. The set-up file has just replaced it\./);
  assert.equal(guide.setup.filter((/** @type {string} */ one) => /fit the screen board/.test(one)).length, 1);
  assert.match(guide.wiring[0], /Do the set-up steps below first, as far as the one that fits this board, with nothing plugged onto the Pico\./);
});
