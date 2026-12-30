// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { bench, keys, lessons, onDisk, rough } from "./circuits-controller-bench.js";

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
