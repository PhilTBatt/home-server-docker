// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";

const here = new URL(".", import.meta.url).pathname;
const folder = new URL("./circuits/pico/", import.meta.url);

/**
 * @param {string} entry
 * @param {import("esbuild").BuildOptions} [more]
 * @returns {Promise<any>}
 */
async function bundled(entry, more = {}) {
  const built = await build({ entryPoints: [new URL(entry, import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: here, ...more });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

const engine = await bundled("./src/circuits/pico-engine.ts");
const model = await bundled("./src/circuits/model.ts");
const running = await bundled("./src/circuits/runner.ts");
const course = await bundled("./src/circuits/lessons.ts");
const lessonRun = await bundled("./src/circuits/lesson-run.ts");
const loop = await bundled("./src/circuits/run-loop.ts");
/** @type {import("esbuild").Plugin} */
const stubHooks = {
  name: "stub-hooks",
  setup(one) {
    one.onResolve({ filter: /^preact\/hooks$/ }, () => ({ path: "hooks", namespace: "stub" }));
    one.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: "export const useState = (v) => [typeof v === 'function' ? v() : v, () => {}]; export const useEffect = () => {}; export const useLayoutEffect = () => {}; export const useMemo = (make) => make(); export const useCallback = (work) => work; export const useRef = (v) => ({ current: v });", loader: "js" }));
  },
};
const screens = await bundled("./src/circuits/ui/lesson-strip.tsx", { jsx: "automatic", jsxImportSource: "preact", plugins: [stubHooks] });
const bootrom = readFileSync(new URL("bootrom-b1.bin", folder));
const firmware = readFileSync(new URL("micropython-rp2-pico-v1.29.0.bin", folder));

/**
 * @param {any} lesson
 * @param {{ drift?: boolean }} [extra]
 */
function desk(lesson, extra = {}) {
  let circuit = lesson.start;
  const runner = running.createRunner(circuit);
  /** @type {any[]} */
  const fromPico = [];
  const hasPico = circuit.parts.some((/** @type {any} */ part) => part.kind === "pico");
  const pico = hasPico ? engine.createPico({ bootrom, firmware, emit: (/** @type {any} */ event) => fromPico.push(event), reportEvery: 16 }) : null;
  const pins = Array.from({ length: 30 }, (_, gpio) => ({ gpio, mode: "in", pull: "none", level: 0, duty: 0, edges: 0, use: "none" }));
  let run = lessonRun.startRun(lesson);
  let taken = 0;
  let starting = false;
  let programRunning = false;
  /** @type {number[]} */
  const leftOnAdvance = [];
  /** @type {any} */
  let wiring = loop.wiringOf(circuit);
  if (pico !== null) {
    pico.boot();
    while (pico.state() !== "ready") pico.advance(0.005);
    fromPico.length = 0;
  }
  function plug() {
    wiring = loop.wiringOf(circuit);
    if (pico === null) return;
    pico.setStrips(wiring.strips.map((/** @type {any} */ strip) => strip.gpio));
    pico.setImu(wiring.imus.map((/** @type {any} */ one) => ({ sda: one.sda, scl: one.scl, drift: extra.drift ?? false, seed: 7 })));
  }
  plug();
  /** @param {any} input */
  const feed = (input) => {
    run = lessonRun.fed(run, input);
  };
  function drain() {
    for (; taken < fromPico.length; taken += 1) {
      const event = fromPico[taken];
      if (event.type === "frame") {
        for (const pin of event.pins) pins[pin.gpio] = pin;
        runner.setPins(pins);
        if (event.text !== "") feed({ type: "serial", text: event.text });
        if (event.pins.length > 0) feed({ type: "pins", pins });
        for (const strip of event.strips) {
          for (const wired of wiring.strips) {
            if (wired.gpio !== strip.gpio) continue;
            runner.setStrip(wired.part, strip.pixels);
            feed({ type: "strip", part: wired.part, gpio: strip.gpio, pixels: strip.pixels });
          }
        }
      } else if (event.type === "ended") {
        programRunning = false;
        if (event.error !== null) feed({ type: "error", error: event.error });
        feed({ type: "program", state: event.stopped ? "stopped" : "ended" });
      } else if (event.type === "state" && event.state === "running") {
        programRunning = true;
        if (starting) {
          starting = false;
          feed({ type: "program", state: "started" });
        }
      }
    }
  }
  function program() {
    if (pico === null || circuit.code.trim() === "") return;
    if (programRunning) {
      pico.stop();
      for (let turn = 0; turn < 200 && programRunning; turn += 1) {
        pico.advance(0.005);
        drain();
      }
    }
    for (const wired of wiring.strips) runner.setStrip(wired.part, null);
    starting = true;
    pico.run(circuit.code);
  }
  const api = {
    leftOnAdvance,
    get run() {
      return run;
    },
    get reached() {
      return run.reached;
    },
    get circuit() {
      return circuit;
    },
    feed,
    play() {
      feed({ type: "stopped" });
      runner.reset();
      feed({ type: "reset" });
      feed({ type: "ran" });
      program();
      for (let turn = 0; turn < 120 && starting; turn += 1) api.go(1 / 60);
      api.go(0.05);
    },
    /** @param {any[]} ops */
    edit(ops) {
      const made = model.applyOps(circuit, ops);
      if ("problem" in made) throw new Error(made.problem);
      circuit = made.circuit;
      runner.setCircuit(circuit);
      plug();
    },
    /** @param {string} code */
    code(code) {
      api.edit([{ op: "code", code }]);
      program();
      for (let turn = 0; turn < 120 && starting; turn += 1) api.go(1 / 60);
      assert.equal(starting, false, "the program started");
    },
    /** @param {string} id @param {boolean} down */
    press(id, down) {
      runner.press(id, down);
      feed({ type: down ? "pressed" : "released", part: id });
    },
    /** @param {string} id @param {number} [held] @param {number} [after] */
    tap(id, held = 0.3, after = 0.3) {
      api.press(id, true);
      api.go(held);
      api.press(id, false);
      api.go(after);
    },
    /** @param {string} [id] */
    mend(id) {
      runner.mend(id);
    },
    /** @param {Record<string, number>} motion */
    motion(motion) {
      pico.setMotion({ ax: 0, ay: 0, az: 1, gx: 0, gy: 0, gz: 0, ...motion });
    },
    /** @param {number} seconds */
    go(seconds) {
      const step = 1 / 60;
      for (let gone = 0; gone < seconds - 1e-9; gone += step) {
        if (pico !== null) {
          pico.advance(step);
          drain();
        }
        const frame = runner.tick(step);
        if (pico !== null) {
          for (const pin of frame.pins) {
            if (wiring.imus.some((/** @type {any} */ one) => pin.gpio === one.sda || pin.gpio === one.scl)) continue;
            pico.setInput(pin.gpio, pin.mode === "in" ? (pin.level >= 0.5 ? 1 : 0) : null);
          }
        }
        const before = run.reached;
        run = lessonRun.ticked(lesson, run, circuit, frame, true);
        if (run.reached !== before) leftOnAdvance.push(run.events.length);
      }
    },
  };
  return api;
}

const sin = (/** @type {number} */ angle) => Math.sin((angle * Math.PI) / 180);
const cos = (/** @type {number} */ angle) => Math.cos((angle * Math.PI) / 180);

const held = `from machine import Pin
import time

key = Pin(16, Pin.IN, Pin.PULL_UP)
red = Pin(15, Pin.OUT)

while True:
    red.value(not key.value())
    time.sleep_ms(10)
`;

const dimmed = `from machine import Pin, PWM
import time

red = PWM(Pin(15), freq=1000, duty_u16=32768)

while True:
    time.sleep_ms(100)
`;

const both = `from machine import Pin
import time

key = Pin(16, Pin.IN, Pin.PULL_UP)
red = Pin(15, Pin.OUT)
yellow = Pin(14, Pin.OUT)
last = time.ticks_ms()

while True:
    now = time.ticks_ms()
    if time.ticks_diff(now, last) >= 500:
        last = now
        red.toggle()
    yellow.value(not key.value())
    time.sleep_ms(10)
`;

const gloveHead = `from machine import Pin, I2C
import struct, time, math

bus = I2C(0, sda=Pin(4), scl=Pin(5), freq=400000)
ADDR = 0x68
print("found", bus.scan())
bus.writeto_mem(ADDR, 0x6B, b"\\x00")

def read():
    raw = struct.unpack(">7h", bus.readfrom_mem(ADDR, 0x3B, 14))
    return raw[0] / 16384, raw[1] / 16384, raw[2] / 16384, raw[4] / 131, raw[5] / 131, raw[6] / 131

`;

const gloveTilt = `${gloveHead}while True:
    ax, ay, az, gx, gy, gz = read()
    print("acc", ax, ay, az)
    print("tilt", math.degrees(math.atan2(ay, az)), math.degrees(math.atan2(ax, az)))
    time.sleep_ms(100)
`;

const gloveSmooth = `${gloveHead}pitch = 0.0
roll = 0.0
last = time.ticks_ms()
while True:
    now = time.ticks_ms()
    dt = time.ticks_diff(now, last) / 1000
    last = now
    ax, ay, az, gx, gy, gz = read()
    tp = math.degrees(math.atan2(ay, az))
    tr = math.degrees(math.atan2(ax, az))
    pitch = 0.98 * (pitch + gx * dt) + 0.02 * tp
    roll = 0.98 * (roll - gy * dt) + 0.02 * tr
    print("tilt", tp, tr)
    print("aim", pitch, roll)
    time.sleep_ms(20)
`;

/** @type {Record<string, { extra?: { drift?: boolean }, steps: ((r: ReturnType<typeof desk>) => void)[] }>} */
const ways = {
  loop: {
    steps: [
      (r) => {
        r.play();
        r.go(0.3);
        assert.equal(r.reached, 0);
        r.edit([{ op: "connect", from: "a12", to: "tn12" }]);
        r.go(0.3);
      },
      (r) => {
        r.edit([{ op: "disconnect", id: "w1" }, { op: "add", kind: "resistor", at: ["tp8", "a8"], value: 470 }]);
        r.mend("led1");
        r.go(0.3);
      },
      (r) => {
        r.edit([{ op: "set", id: "r1", value: 100 }]);
        r.go(4);
      },
      (r) => {
        r.edit([{ op: "set", id: "r1", value: 470 }]);
        r.mend();
        r.go(0.3);
      },
    ],
  },
  pico: {
    steps: [
      (r) => {
        r.play();
        r.go(2.2);
        assert.equal(r.reached, 0);
        r.edit([{ op: "move", id: "led1", at: ["c24", "c28"] }]);
        r.go(2.2);
      },
      (r) => {
        r.go(0.5);
        assert.equal(r.reached, 1);
        r.code(dimmed);
        r.go(0.5);
      },
      (r) => {
        r.tap("btn1");
        r.tap("btn1");
        assert.equal(r.reached, 2);
        r.code(held);
        r.go(0.3);
        r.tap("btn1");
        r.tap("btn1");
      },
      (r) => {
        r.go(1);
        assert.equal(r.reached, 3);
        r.code(both);
        r.go(0.3);
        r.tap("btn1", 0.4, 0.4);
        r.tap("btn1", 0.4, 0.6);
      },
    ],
  },
  glove: {
    extra: { drift: true },
    steps: [
      (r) => {
        r.play();
        r.go(0.5);
        assert.equal(r.reached, 0);
        r.edit([{ op: "connect", from: "i25", to: "a6" }]);
        r.code(r.circuit.code.replace('print("found", bus.scan())', 'print("found", bus.scan())\nbus.writeto_mem(ADDR, 0x6B, b"\\x00")'));
        r.go(0.5);
      },
      (r) => {
        r.motion({ ay: sin(25), az: cos(25) });
        r.go(0.8);
        assert.equal(r.reached, 1);
        r.code(gloveTilt);
        r.go(1);
      },
      (r) => {
        r.go(0.5);
        assert.equal(r.reached, 2);
        r.code(gloveSmooth);
        r.go(0.4);
        for (let angle = 4; angle <= 20; angle += 4) {
          r.motion({ gx: 40, ay: sin(angle), az: cos(angle) });
          r.go(0.1);
        }
        r.motion({ ay: sin(20), az: cos(20) });
        r.go(0.4);
      },
      (r) => {
        r.motion({});
        r.code(course.lessonById("glove").guide.code);
        r.go(1.2);
        assert.equal(r.reached, 3);
        r.motion({ gz: -30 });
        r.go(0.5);
        r.motion({ gz: 30 });
        r.go(0.5);
        r.motion({ gx: -24, ay: sin(-6), az: cos(-6) });
        r.go(0.5);
        r.motion({ ay: sin(-12), az: cos(-12) });
        r.go(0.5);
        r.motion({});
        r.go(1.5);
      },
      (r) => {
        r.tap("btn1", 0.15, 0.3);
        assert.equal(r.reached, 4);
        r.tap("btn1", 0.6, 0.3);
      },
      (r) => {
        r.motion({ gx: 400 });
        r.go(0.1);
        r.motion({});
        r.go(1.2);
        r.motion({ gx: -400 });
        r.go(0.1);
        r.motion({});
        r.go(1.2);
        assert.equal(r.reached, 5);
        r.motion({ ax: sin(50), az: cos(50) });
        r.go(3);
        r.motion({});
        r.go(3);
      },
      (r) => {
        r.motion({ gz: -30 });
        r.go(0.5);
        r.motion({});
        r.go(0.2);
        assert.equal(r.reached, 6);
        r.motion({ az: -1 });
        r.go(0.3);
        r.motion({});
        r.go(0.4);
      },
    ],
  },
};

for (const id of Object.keys(ways)) {
  const lesson = course.lessonById(id);
  test(`lesson ${lesson.number} (${id}) is finished from the controller's events alone, and its events clear each time a step is met`, () => {
    const r = desk(lesson, ways[id].extra);
    ways[id].steps.forEach((act, index) => {
      assert.equal(r.reached, index, `before step ${lesson.steps[index].id}`);
      act(r);
      assert.equal(r.reached, index + 1, `after step ${lesson.steps[index].id}: ${JSON.stringify(r.run.error)} ${JSON.stringify(r.run.text.slice(-200))}`);
    });
    assert.equal(lessonRun.isFinished(lesson, r.reached), true);
    assert.deepEqual(r.leftOnAdvance, lesson.steps.map(() => 0));
    r.go(0.2);
    assert.equal(r.reached, lesson.steps.length);
  });
}

const frame = (/** @type {number} */ time, /** @type {any[]} */ parts, /** @type {any[]} */ faults = []) => ({ time, solved: true, words: null, parts, wires: [], legs: [], strips: {}, faults, pins: [] });
const lit = { id: "led1", volts: 2, amps: 0.01, watts: 0.02, state: "lit" };

test("events carry the runner's time, a frame after Reset starts from nothing, and a step met empties them", () => {
  const lesson = course.lessons[0];
  let run = lessonRun.startRun(lesson);
  assert.deepEqual([run.reached, run.events.length, run.hasPico], [0, 0, false]);
  run = lessonRun.fed(run, { type: "ran" });
  run = lessonRun.ticked(lesson, run, lesson.start, frame(0.5, [lit]), true);
  assert.deepEqual(run.events, [{ kind: "ran", at: 0 }, { kind: "lit", part: "led1", at: 0.5 }]);
  run = lessonRun.ticked(lesson, run, lesson.start, frame(0.6, [lit]), true);
  assert.equal(run.events.length, 2, "nothing changed, so nothing is added");
  run = lessonRun.fed(run, { type: "pressed", part: "btn1" });
  run = lessonRun.fed(run, { type: "released", part: "btn1" });
  run = lessonRun.fed(run, { type: "wall", mode: "gaming" });
  assert.deepEqual(run.events.slice(2), [{ kind: "pressed", part: "btn1", at: 0.6 }, { kind: "released", part: "btn1", at: 0.6 }, { kind: "wall", detail: "mode gaming", at: 0.6 }]);
  run = lessonRun.fed(run, { type: "stopped" });
  run = lessonRun.fed(run, { type: "reset" });
  assert.deepEqual([run.time, run.last], [0, null]);
  run = lessonRun.fed(run, { type: "ran" });
  run = lessonRun.ticked(lesson, run, lesson.start, frame(0.02, [lit]), true);
  assert.deepEqual(run.events.slice(-2), [{ kind: "ran", at: 0 }, { kind: "lit", part: "led1", at: 0.02 }]);
  const burnt = lessonRun.ticked(lesson, run, lesson.start, frame(0.04, [{ ...lit, state: "burnt" }], [{ part: "led1", kind: "led-burnt" }]), true);
  assert.deepEqual([burnt.reached, burnt.events], [1, []]);
  assert.equal(lessonRun.fed(run, { type: "lit", part: "led1" }), run, "the controller's own lit and dark are not counted twice");
  assert.equal(lessonRun.ticked(lesson, lessonRun.startRun(lesson, 99), lesson.start, frame(1, [lit]), true).reached, lesson.steps.length);
});

test("what the Pico printed: the last 2000 characters since it started, every wand line kept apart from that, and both cleared when a program starts", () => {
  const lesson = course.lessonById("glove");
  let run = lessonRun.startRun(lesson);
  assert.equal(run.hasPico, true);
  run = lessonRun.fed(run, { type: "program", state: "started" });
  assert.deepEqual([run.picoRunning, run.events.map((/** @type {any} */ event) => event.kind)], [true, ["ran"]]);
  run = lessonRun.fed(run, { type: "serial", text: "move 0.10 0.2" });
  assert.deepEqual(run.wand, [], "half a line is not a signal yet");
  run = lessonRun.fed(run, { type: "serial", text: "0\r\ngesture tap\r\ncentre\r\nmove 9 9\r\n" });
  assert.deepEqual(run.wand, [{ kind: "move", x: 0.1, y: 0.2 }, { kind: "gesture", name: "tap" }]);
  for (let turn = 0; turn < 700; turn += 1) run = lessonRun.fed(run, { type: "serial", text: `move 0.${String(turn % 100).padStart(2, "0")} 0\r\n` });
  assert.equal(run.wand.length, course.wandKeep);
  assert.equal(run.text.length, course.textKeep);
  assert.ok(run.text.endsWith("move 0.99 0\r\n"));
  const pins = [{ gpio: 4, mode: "out", pull: "none", level: 1, duty: 1, edges: 0, use: "i2c" }];
  run = lessonRun.fed(run, { type: "pins", pins });
  pins[0] = { ...pins[0], level: 0 };
  assert.equal(run.pins[0].level, 1, "the list is copied, because the Pico's client keeps writing into its own");
  run = lessonRun.fed(run, { type: "strip", part: "px1", gpio: 0, pixels: new Uint8Array([1, 2, 3]) });
  run = lessonRun.fed(run, { type: "strip", part: "px1", gpio: 0, pixels: new Uint8Array([4, 5, 6]) });
  assert.deepEqual(run.strips.map((/** @type {any} */ strip) => [strip.gpio, [...strip.pixels]]), [[0, [4, 5, 6]]]);
  run = lessonRun.fed(run, { type: "error", error: { line: 3, message: "NameError: x", trace: "" } });
  run = lessonRun.fed(run, { type: "program", state: "ended" });
  assert.deepEqual([run.error, run.picoRunning, run.events.slice(-1)[0].kind], [{ line: 3, message: "NameError: x" }, false, "error"]);
  const seen = lessonRun.seenOf(run, lesson.start, null, false);
  assert.deepEqual([seen.pico.error.line, seen.pico.running, seen.pico.wand.length, seen.running], [3, false, course.wandKeep, false]);
  run = lessonRun.fed(run, { type: "program", state: "started" });
  assert.deepEqual([run.error, run.text, run.wand, run.strips, run.picoRunning], [null, "", [], [], true]);
  run = lessonRun.fed(run, { type: "program", state: "ended" });
  assert.equal(run.events.slice(-1)[0].kind, "stopped");
  assert.equal(lessonRun.seenOf(lessonRun.startRun(course.lessons[0]), course.lessons[0].start, null, false).pico, null);
  let long = lessonRun.startRun(lesson);
  for (let turn = 0; turn < lessonRun.eventsKeep + 50; turn += 1) long = lessonRun.fed(long, { type: "pressed", part: "btn1" });
  assert.equal(long.events.length, lessonRun.eventsKeep);
});

test("the pretend hub and wall read the printed lines: keys down, mute, the mode, and an aim that eases toward the last move", () => {
  assert.deepEqual(lessonRun.splitLines("ke", "y 1 down\r\nkey 1 up\nmu"), { lines: ["key 1 down", "key 1 up"], part: "mu" });
  let pad = lessonRun.padFrom(lessonRun.quietPad, ["key 1 down", "key 2 down", "nonsense", "key 9 down"]);
  assert.deepEqual([pad.down, pad.muted, pad.heard], [[true, true, false, false], false, 2]);
  pad = lessonRun.padFrom(pad, ["key 2 up", "mute on"]);
  assert.deepEqual([pad.down, pad.muted, pad.heard], [[true, false, false, false], true, 4]);
  assert.equal(lessonRun.padFrom(pad, ["mute off"]).muted, false);
  assert.equal(lessonRun.modeFrom(null, ["mode gaming", "mode party", "hello"]), "gaming");
  assert.equal(lessonRun.modeFrom("away", []), "away");
  assert.deepEqual(lessonRun.aimToward(null, { x: 1, y: -1 }, 16), { x: 1, y: -1 });
  const eased = lessonRun.aimToward({ x: 0, y: 0 }, { x: 1, y: -1 }, lessonRun.wallTauMs);
  assert.ok(Math.abs(eased.x - (1 - Math.exp(-1))) < 1e-9 && Math.abs(eased.y + (1 - Math.exp(-1))) < 1e-9);
  assert.deepEqual(lessonRun.aimToward({ x: 0.2, y: 0.2 }, { x: 1, y: 1 }, 0), { x: 0.2, y: 0.2 });
  assert.deepEqual(lessonRun.wallPoint({ x: -1, y: 1 }, 320, 180), { x: 0, y: 180 });
  assert.deepEqual(lessonRun.wallPoint({ x: 0, y: 0 }, 320, 180), { x: 160, y: 90 });
  assert.deepEqual(lessonRun.wallPoint({ x: 5, y: -5 }, 320, 180), { x: 320, y: 0 });
  for (const name of course.gestureNames) assert.ok(lessonRun.gestureWords[name].length > 0, name);
});

test("the list of lessons has a Build guide button beside every lesson with one, before any is finished, and it opens the guide and not the lesson", () => {
  /** @type {string[]} */
  const did = [];
  const props = { done: [], current: null, note: null, onClose() {}, onAgain() {}, onLeave() {}, onOpen: (/** @type {any} */ lesson) => did.push(`lesson ${lesson.id}`), onGuide: (/** @type {any} */ lesson) => did.push(`guide ${lesson.id}`) };
  /** @param {any} node @returns {any[]} */
  const buttons = (node) => (Array.isArray(node) ? node.flatMap(buttons) : node === null || typeof node !== "object" ? [] : [...(node.type === "button" ? [node] : []), ...buttons(node.props?.children)]);
  const drawn = (/** @type {any} */ more = {}) => {
    const sheet = screens.LessonsSheet({ ...props, ...more });
    return buttons(sheet.type(sheet.props)).filter((one) => String(one.props.class).includes("cs-lesson-guide"));
  };
  const guides = drawn();
  const guided = course.lessons.filter((/** @type {any} */ lesson) => lesson.guide !== undefined);
  assert.deepEqual(guides.map((one) => [one.props.children, one.props["aria-label"]]), guided.map((/** @type {any} */ lesson) => ["Build guide", `Build guide for lesson ${lesson.number}, ${lesson.title}`]));
  guides.at(-1).props.onClick();
  assert.deepEqual(did, ["guide room-box"]);
  assert.equal(drawn({ done: ["pad"], current: "room-box" }).length, guided.length, "and they stay as lessons are opened and finished");
});

test("the studio opens at its lessons or at any lesson's build guide by address, whether it's finished or not, and at nothing else", () => {
  assert.deepEqual(lessonRun.askedPlace("#lessons"), { sheet: "lessons", guide: null });
  assert.deepEqual(lessonRun.askedPlace("#practice"), { sheet: "practice", guide: null });
  for (const lesson of course.lessons) assert.deepEqual(lessonRun.askedPlace(`#guide/${lesson.id}`), lesson.guide === undefined ? { sheet: "lessons", guide: null } : { sheet: "guide", guide: lesson.id }, lesson.id);
  for (const gone of ["#guide/nope", "#guide/kit-led"]) assert.deepEqual(lessonRun.askedPlace(gone), { sheet: "lessons", guide: null }, gone);
  for (const odd of ["", "#", "#guide", "#guide/", "#guide/Room Box", "#guide/../x", "#practice/x", `#guide/${"a".repeat(33)}`, "#lessons/room-box"]) assert.equal(lessonRun.askedPlace(odd), null, odd);
});

test("a lesson's step has an address by its numbers, and one that isn't there opens the list of lessons", () => {
  for (const lesson of course.lessons) lesson.steps.forEach((/** @type {any} */ _, /** @type {number} */ index) => {
    const hash = `#lesson/${lesson.number}/${index + 1}`;
    assert.deepEqual([lessonRun.askedStep(hash), lessonRun.askedPlace(hash)], [{ lesson: lesson.id, reached: index }, null], hash);
  });
  for (const gone of ["#lesson/3/6", "#lesson/3/0", "#lesson/0/1", "#lesson/22/1"]) assert.deepEqual([lessonRun.askedStep(gone), lessonRun.askedPlace(gone)], [null, { sheet: "lessons", guide: null }], gone);
  for (const odd of ["", "#lessons", "#lesson/3", "#lesson/3/", "#lesson/three/4", "#lesson/3/4/5", "#lesson/300/1", "#guide/pad"]) assert.equal(lessonRun.askedStep(odd), null, odd);
});

test("a lesson he jumped into is kept as jumped into, and one he worked through isn't", () => {
  const lesson = course.lessons[2];
  assert.deepEqual(lessonRun.fromLessonKept(lessonRun.toLessonKept(lesson, 3, lesson.start, true)), { v: 1, lesson: lesson.id, reached: 3, circuit: lesson.start, jumped: true });
  assert.deepEqual(lessonRun.fromLessonKept(lessonRun.toLessonKept(lesson, 3, lesson.start)), { v: 1, lesson: lesson.id, reached: 3, circuit: lesson.start });
});

test("progress is a list of finished ids and nothing else; a kept lesson is checked before it is trusted", () => {
  assert.deepEqual(lessonRun.readDone(["loop", "ohm", "loop", "Not An Id", 7, "x".repeat(40)]), ["loop", "ohm"]);
  assert.deepEqual(lessonRun.readDone("loop"), []);
  assert.deepEqual(lessonRun.doneFrom(["loop"], { ohm: true }), ["loop", "ohm"]);
  assert.deepEqual(lessonRun.doneFrom(["loop"], { loop: true }), ["loop"]);
  assert.equal(lessonRun.firstNotDone([]).id, "loop");
  assert.equal(lessonRun.firstNotDone(["loop", "ohm"]).id, "breadboard");
  assert.equal(lessonRun.firstNotDone(course.lessons.map((/** @type {any} */ lesson) => lesson.id)), null);
  assert.equal(lessonRun.lessonAfter("loop").id, "ohm");
  assert.equal(lessonRun.lessonAfter("glove").id, "room-sensors");
  assert.equal(lessonRun.lessonAfter("window-sensor").id, "doorway-sensor");
  assert.equal(lessonRun.lessonAfter("doorway-sensor").id, "shortcut-pad");
  assert.equal(lessonRun.lessonAfter("shortcut-pad").id, "controller");
  assert.equal(lessonRun.lessonAfter("controller").id, "room-box");
  assert.equal(lessonRun.lessonAfter("room-box"), null);
  assert.equal(lessonRun.lessonAfter("nope"), null);
  const lesson = course.lessonById("pad");
  const kept = JSON.parse(JSON.stringify(lessonRun.toLessonKept(lesson, 2, lesson.start)));
  assert.deepEqual(lessonRun.fromLessonKept(kept), { v: 1, lesson: "pad", reached: 2, circuit: lesson.start });
  assert.equal(lessonRun.fromLessonKept({ ...kept, reached: 9 }), null);
  assert.equal(lessonRun.fromLessonKept({ ...kept, lesson: "nope" }), null);
  assert.equal(lessonRun.fromLessonKept({ ...kept, circuit: { ...kept.circuit, extra: 1 } }), null);
  assert.equal(lessonRun.fromLessonKept({ ...kept, circuit: model.emptyCircuit("half") }), null, "a pad lesson's circuit is on a full board");
  assert.equal(lessonRun.fromLessonKept(null), null);
});
