// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { readyPico } from "./circuits-kept-pico.js";
import { engine, files } from "./circuits-pico-bench.js";

const bootrom = readFileSync(new URL("./circuits/pico/bootrom-b1.bin", import.meta.url));
const firmware = readFileSync(new URL("./circuits/pico/micropython-rp2-pico-v1.29.0.bin", import.meta.url));

const hubFile = `import json
import time

import machine

ORDERS = []


def hub(method, path, body):
    if method != "POST" or path != "/api/drive/robot":
        return None
    one = ORDERS[machine.mem32[0x4005800C] - 20]
    if "wait" in one:
        time.sleep_ms(one["wait"])
    if "hang" in one:
        machine.disable_irq()
        while True:
            pass
    if "order" not in one:
        raise OSError(110)
    if body["got"] == one["order"]["n"]:
        time.sleep_ms(50)
    print("answered", time.ticks_ms())
    return 200, one["order"]
`;

const ring = ["1100", "0110", "0011", "1001"];
const [homePin, farPin] = [6, 7];
const drum = { mm: 38, turn: 2038 };
const stepMm = (Math.PI * drum.mm) / drum.turn;
/** @param {number} n @param {Record<string, unknown>} more */
const order = (n, more = {}) => ({ order: { v: 1, n, on: true, go: true, drive: 0, slide: 0, spin: 0, top: 100, wheels: "two", trim: [0, 0, 0], flip: [false, false, false], ...more } });
const still = order(1, { go: false });
const forwards = order(2, { drive: 1 });
const back = order(3, { drive: -1 });

/** @param {Record<string, unknown>[]} orders @param {{ change?: [string, string], home?: boolean, far?: boolean }} [how] */
function trolley(orders, { change = ["", ""], home = false, far = false } = {}) {
  /** @type {any[]} */
  const heard = [];
  const pico = readyPico(engine, { bootrom, firmware, emit: (/** @type {any} */ event) => heard.push(event), reportEvery: 1 });
  heard.length = 0;
  const gadget = files.gadgetProgramWith(["trolley"]);
  const own = files.boardFilesFor(gadget);
  const program = `import json, sys\nsys.modules["hub_robot"].names["ORDERS"] = json.loads('''${JSON.stringify(orders)}''')\n${gadget}`;
  assert.ok(own["part_trolley.py"].includes(change[0]));
  pico.setFiles({ ...own, "part_trolley.py": own["part_trolley.py"].replace(change[0], change[1]), "hub_robot.py": hubFile });
  pico.setInput(homePin, home ? 0 : 1);
  pico.setInput(farPin, far ? 0 : 1);
  pico.setHubReply(20);
  pico.run(program);
  let text = "";
  let taken = 0;
  let before = 0;
  let last = 0;
  let coils = "0000";
  /** @type {Record<number, number>} */
  const levels = {};
  /** @type {{ t: number, coils: string }[]} */
  const turned = [];
  const clock = () => {
    const at = pico.time();
    if (at < last) before += last;
    last = at;
    return before + at;
  };
  const api = {
    turned,
    clock,
    coils: () => coils,
    /** @param {number} index */
    say: (index) => pico.setHubReply(20 + index),
    /** @param {number} pin @param {boolean} touching */
    touch: (pin, touching) => pico.setInput(pin, touching ? 0 : 1),
    /** @param {number} seconds */
    go(seconds) {
      const end = clock() + seconds;
      while (clock() < end - 1e-6) {
        pico.advance(0.001);
        for (; taken < heard.length; taken += 1) {
          const event = heard[taken];
          if (event.type !== "frame") continue;
          text += event.text;
          for (const pin of event.pins) levels[pin.gpio] = pin.level;
          const now = [2, 3, 4, 5].map((gpio) => levels[gpio] ?? 0).join("");
          if (now !== "0000" && !ring.includes(now)) continue;
          if (now !== coils) turned.push({ t: clock(), coils: now });
          coils = now;
        }
      }
    },
    /** @param {() => boolean} done @param {number} most @param {string} what */
    until(done, most, what) {
      const end = clock() + most;
      while (!done() && clock() < end) api.go(0.02);
      assert.ok(done(), `${what}\n${text.slice(-900)}`);
    },
    text: () => text,
    reports: () => files.hubPosts(text.replace(/\r/g, "")).map((/** @type {any} */ post) => post.body).filter((/** @type {any} */ body) => body !== null),
    last: () => api.reports().at(-1),
    answered: () => Number([...text.matchAll(/^answered (\d+)\r?$/gm)].at(-1)?.[1]) / 1000,
    /** @param {number} from */
    steps: (from) => {
      const seen = turned.filter((one) => one.t > from && one.coils !== "0000").map((one) => one.coils);
      let count = 0;
      seen.slice(1).forEach((one, i) => {
        const gone = (ring.indexOf(one) - ring.indexOf(/** @type {string} */ (seen[i])) + 4) % 4;
        assert.ok(gone !== 2, `${seen[i]} to ${one}`);
        count += gone === 3 ? -1 : gone;
      });
      return count;
    },
  };
  api.until(() => api.reports().length > 1, 10, "it talks to the hub");
  return api;
}

test("holding forwards winds one way and back winds the other, a step at a time, and where it says it is comes from the steps it made", () => {
  const bot = trolley([still, forwards, back, order(4, { drive: 1, slide: 1, spin: -1, top: 50, wheels: "three" })]);
  assert.equal(bot.coils(), "0000", "nothing held: the motor's off");
  assert.ok(bot.reports().every((/** @type {any} */ one) => one.battery === null && !("live" in one)), "it has no motor pack to measure and no wheels' pins to look at");
  assert.equal(bot.turned.length, 0);
  let from = bot.clock();
  bot.say(1);
  bot.go(1.5);
  const out = bot.steps(from);
  assert.ok(out > 450 && out < 600, String(out));
  assert.deepEqual([bot.last().wheels, bot.last().at.x, bot.last().at.turn, bot.last().stopped, bot.last().pretend], [[1, 1], 0, 0, null, false]);
  assert.ok(Math.abs(bot.last().at.y - out * stepMm) < 3, `${bot.last().at.y} for ${out} steps`);
  bot.say(0);
  bot.go(0.8);
  assert.equal(bot.coils(), "0000", "standing still it lets the motor go cold");
  from = bot.clock();
  bot.say(2);
  bot.go(1);
  assert.ok(bot.steps(from) < -250, String(bot.steps(from)));
  bot.say(0);
  bot.go(0.8);
  from = bot.clock();
  bot.say(3);
  bot.go(1);
  const half = bot.steps(from);
  assert.ok(half > 120 && half < 210, `half speed, and leaning the stick changes nothing: ${half}`);
});

test("turning the motor round in the menu winds the thread the other way for the same stick", () => {
  const bot = trolley([still, order(2, { drive: 1, flip: [true, false, false] })]);
  bot.say(1);
  const from = bot.clock();
  bot.go(1);
  assert.ok(bot.steps(from) < -200);
  assert.ok(bot.last().at.y > 10, "forwards is still forwards on the map");
});

test("a touch at the far end stops it there within a few hundredths of a second, still held, and only back moves it; home does the same and is where the counting starts", () => {
  const bot = trolley([still, forwards, back]);
  bot.say(1);
  bot.go(1.5);
  bot.touch(farPin, true);
  const met = bot.clock();
  bot.go(1);
  assert.ok((bot.turned.filter((one) => one.coils !== "0000").at(-1)?.t ?? 0) - met < 0.02, "no more steps after the touch");
  assert.equal(bot.last().stopped, "near");
  assert.deepEqual(bot.last().wheels, [0, 0]);
  const from = bot.clock();
  bot.say(2);
  bot.go(0.3);
  bot.touch(farPin, false);
  bot.go(1.5);
  assert.ok(bot.steps(from) < -400);
  bot.touch(homePin, true);
  bot.go(0.5);
  assert.deepEqual([bot.last().stopped, Math.abs(bot.last().at.y)], ["near", 0]);
  const at = bot.clock();
  bot.say(1);
  bot.go(0.5);
  bot.touch(homePin, false);
  bot.go(0.05);
  bot.touch(homePin, true);
  bot.go(0.03);
  bot.touch(homePin, false);
  bot.go(0.5);
  assert.ok(bot.steps(at) > 250, "a contact that chatters as it leaves doesn't hold it");
  assert.equal(bot.last().stopped, null);
});

test("switched on already touching an end, it only goes the other way", () => {
  const bot = trolley([still, forwards, back], { home: true });
  bot.say(2);
  bot.go(0.8);
  assert.equal(bot.turned.filter((one) => one.coils !== "0000").length, 0);
  assert.equal(bot.last().stopped, "near");
  bot.say(1);
  bot.go(0.8);
  assert.ok(bot.last().at.y > 5);
});

test("with the two end wires swapped it still stops at whatever it meets, says so once, and can go back", () => {
  const bot = trolley([still, forwards, back]);
  bot.say(1);
  bot.go(1);
  bot.touch(homePin, true);
  bot.go(0.5);
  const from = bot.clock();
  bot.go(0.5);
  assert.equal(bot.steps(from), 0);
  assert.equal(bot.last().stopped, "near");
  assert.equal(bot.text().split("it met the wrong end").length, 2);
  bot.say(2);
  bot.go(0.6);
  assert.ok(bot.steps(from) < -80);
});

test("turned round while it's touching an end, it still won't go into the block, and the other way is out", () => {
  const bot = trolley([still, forwards, back, order(4, { go: false, flip: [true, false, false] }), order(5, { drive: 1, flip: [true, false, false] }), order(6, { drive: -1, flip: [true, false, false] })]);
  bot.say(2);
  bot.go(1);
  bot.touch(homePin, true);
  bot.go(0.5);
  bot.say(3);
  bot.go(0.8);
  let from = bot.clock();
  bot.say(4);
  bot.go(0.8);
  assert.deepEqual([bot.steps(from), bot.last().stopped], [0, "near"], "forwards is now the way into the block");
  from = bot.clock();
  bot.say(5);
  bot.go(0.8);
  assert.ok(bot.steps(from) > 150);
});

test("backed off a hair and pushed at the same end again, it stops again, with the end wires swapped too", () => {
  for (const pin of [farPin, homePin]) {
    const bot = trolley([still, forwards, back]);
    bot.say(1);
    bot.go(1);
    bot.touch(pin, true);
    bot.go(0.3);
    bot.say(2);
    bot.go(0.25);
    bot.touch(pin, false);
    bot.go(0.1);
    bot.say(1);
    bot.go(0.3);
    bot.touch(pin, true);
    bot.go(0.1);
    const from = bot.clock();
    bot.go(0.6);
    assert.deepEqual([bot.steps(from), bot.last().stopped], [0, "near"], String(pin));
    bot.say(2);
    bot.go(0.6);
    assert.ok(bot.steps(from) < -80, "and back is still the way out");
  }
});

test("if the timer that says how fast ever stopped while it was going, the steps stop with it within a third of a second", () => {
  const bot = trolley([still, forwards], { change: ["        self.awake = awake\n        self.stood", "        if self.now[0] == 1000 and not self.muddled:\n            self.muddled = True\n            self.timer.deinit()\n        self.awake = awake\n        self.stood"] });
  bot.say(1);
  bot.until(() => bot.text().includes("the wheels' timer stopped, starting it again"), 3, "it notices");
  bot.go(0.05);
  const full = bot.turned.find((one) => one.coils !== "0000")?.t ?? 0;
  const dark = bot.turned.find((one) => one.t > full && one.coils === "0000")?.t ?? Infinity;
  assert.ok(dark - full < 0.65, `${dark - full}`);
});

test("with no answer from the hub it stops by itself in about half a second, held or not, and a chip that locks up can't turn it at all", () => {
  const bot = trolley([still, forwards, { wait: 4000 }, { hang: true }]);
  bot.say(1);
  bot.go(1);
  bot.say(2);
  bot.go(1.5);
  const late = (bot.turned.filter((one) => one.coils !== "0000").at(-1)?.t ?? 0) - bot.answered();
  assert.ok(late > 0.3 && late <= 0.54, `last step ${late} s after the last answer`);
  assert.equal(bot.coils(), "0000");
  bot.say(1);
  bot.until(() => bot.last().wheels[0] === 1, 12, "it goes again once the hub's back");
  bot.say(3);
  bot.go(0.4);
  const from = bot.clock();
  bot.go(0.4);
  assert.equal(bot.turned.filter((one) => one.t > from).length, 0);
});

test("if its step timer ever stopped, the program sees it and starts it again", () => {
  const bot = trolley([still, forwards], { change: ["        self.feel(0, self.home, way)\n", "        if self.steps == 1200 and not self.muddled:\n            self.muddled = True\n            self.stepper.deinit()\n            return\n        self.feel(0, self.home, way)\n"] });
  bot.say(1);
  bot.until(() => bot.text().includes("the wheels' timer stopped, starting it again"), 6, "it notices");
  const from = bot.clock();
  bot.go(1.5);
  assert.ok(bot.steps(from) > 100);
});
