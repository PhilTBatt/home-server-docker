// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";
import { readyPico } from "./circuits-kept-pico.js";

const here = new URL(".", import.meta.url).pathname;
const folder = new URL("./circuits/pico/", import.meta.url);
const bootrom = new Uint8Array(readFileSync(new URL("bootrom-b1.bin", folder)));
const firmware = new Uint8Array(readFileSync(new URL("micropython-rp2-pico-v1.29.0.bin", folder)));

/** @param {string[]} files @returns {Promise<any>} */
async function together(files) {
  const made = await build({ stdin: { contents: files.map((file) => `export * from "./src/circuits/${file}.ts";`).join("\n"), resolveDir: here, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: here });
  return import(`data:text/javascript;base64,${Buffer.from(made.outputFiles[0].text).toString("base64")}`);
}

const engine = await together(["pico-engine"]);
const { createShow, planOf, spread, tailOf, showRules, asItStarts, nowRunning, picoFailed, restingLine, createRunController, lessons, startRun, fed, ticked } = await together(["lesson-show", "ui/run-controller", "lessons", "lesson-run"]);
const frameMs = 1000 / 60;

/** @param {{ broken?: boolean }} [how] */
function pretendBrowser({ broken = false } = {}) {
  const at = /** @type {any} */ (globalThis);
  const names = ["fetch", "Worker", "document", "window", "requestAnimationFrame", "cancelAnimationFrame"];
  const saved = Object.fromEntries(names.map((name) => [name, at[name]]));
  const real = performance.now;
  let now = 1_000;
  /** @type {Map<number, any>} */
  const frames = new Map();
  let ids = 0;
  let most = 0;
  /** @type {any[]} */
  const workers = [];
  performance.now = () => now;
  at.fetch = async () => (broken ? { ok: false, status: 404 } : { ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(8) });
  at.document = { visibilityState: "visible", addEventListener() {}, removeEventListener() {} };
  at.window = { setTimeout: () => 1, clearTimeout() {} };
  at.requestAnimationFrame = (/** @type {any} */ work) => (frames.set((ids += 1), work), ids);
  at.cancelAnimationFrame = (/** @type {number} */ id) => void frames.delete(id);
  at.Worker = class {
    constructor() {
      this.onmessage = /** @type {any} */ (null);
      this.paused = false;
      this.closed = false;
      this.board = /** @type {any} */ (null);
      workers.push(this);
    }
    /** @param {any} say */
    postMessage(say) {
      if (say.type === "start") return void (this.board = readyPico(engine, { bootrom, firmware, emit: (event) => this.onmessage?.({ data: event }), reportEvery: 1 / 60 }));
      const pico = this.board;
      if (say.type === "run") pico.run(say.code);
      else if (say.type === "stop") pico.stop();
      else if (say.type === "softReset") pico.softReset();
      else if (say.type === "restart") pico.boot();
      else if (say.type === "pause") this.paused = say.paused;
      else if (say.type === "send") pico.send(say.text);
      else if (say.type === "advance") pico.advance(say.seconds);
      else if (say.type === "input") pico.setInput(say.gpio, say.level);
      else if (say.type === "adc") pico.setAdc(say.channel, say.volts);
      else if (say.type === "imu") pico.setImu(say.imu);
      else if (say.type === "motion") pico.setMotion(say.motion, say.id);
      else if (say.type === "kit") pico.setKit(say.kit);
      else if (say.type === "strips") pico.setStrips(say.gpios);
      else if (say.type === "sensors") pico.setSensors(say.sensors);
      else if (say.type === "air") pico.setAir(say.air);
      else if (say.type === "gadgets") pico.setGadgets(say.gadgets);
      else if (say.type === "dial") pico.moveDial(say.move);
      else if (say.type === "files") pico.setFiles(say.files);
      else if (say.type === "hub") pico.setHubReply(say.reply);
      else if (say.type === "ask") pico.askBoard(say.ask);
      else throw new Error(`the worker has no ${say.type}`);
    }
    terminate() {
      this.closed = true;
    }
  };
  return {
    workers,
    settle: async () => {
      for (let turn = 0; turn < 4; turn += 1) await new Promise((done) => setTimeout(done, 0));
    },
    asked: () => most,
    turn() {
      now += frameMs;
      for (const one of workers) if (!one.closed && !one.paused && one.board !== null) one.board.advance(frameMs / 1000);
      const works = [...frames.values()];
      frames.clear();
      most = Math.max(most, works.length);
      for (const work of works) work(now);
    },
    undo() {
      Object.assign(globalThis, saved);
      performance.now = real;
    },
  };
}

/** @param {number} number @param {number} step @param {{ broken?: boolean }} [how] */
async function onTheWall(number, step, { broken = false } = {}) {
  const browser = pretendBrowser({ broken });
  const lesson = lessons[number - 1];
  let run = startRun(lesson, step - 1);
  /** @type {any} */
  let control;
  /** @type {string[]} */
  const lines = [];
  const show = createShow(planOf(number, step), (/** @type {any} */ circuit) => {
    control = createRunController(circuit);
    const { press, sendSerial, reset } = control;
    control.press = (/** @type {string} */ id, /** @type {boolean} */ down) => (press(id, down), void (run = fed(run, { type: down ? "pressed" : "released", part: id })));
    control.sendSerial = (/** @type {string} */ text) => (sendSerial(text), void (run = fed(run, { type: "wall", mode: text.trim().replace(/^mode /, "") })));
    control.reset = () => (reset(), void (run = fed(run, { type: "reset" })));
    control.on((/** @type {any} */ event) => void (run = fed(run, event)));
    return control;
  });
  let circuit = show.picture().circuit;
  control.onTick((/** @type {any} */ frame) => {
    circuit = show.picture().circuit;
    run = ticked(lesson, run, circuit, frame, true);
  });
  const look = () => {
    const line = show.picture().line;
    if (lines[lines.length - 1] !== line) lines.push(line);
  };
  return {
    browser, show, lines, control: () => control, reached: () => run.reached,
    /** @param {number} seconds */
    async go(seconds, until = () => false) {
      for (let gone = 0; gone < seconds && !until(); gone += 1 / 60) {
        browser.turn();
        await null;
        look();
        if (Math.round(gone * 60) % 15 === 0) {
          show.pass(250);
          await browser.settle();
        }
      }
    },
    end() {
      show.stop();
      browser.undo();
    },
  };
}

const all = lessons.flatMap((/** @type {any} */ lesson, /** @type {number} */ index) => lesson.steps.map((/** @type {any} */ _one, /** @type {number} */ at) => [index + 1, at + 1]));
const withPico = (/** @type {number[]} */ [number, step]) => planOf(number, step).circuit.parts.some((/** @type {any} */ part) => part.kind === "pico");
const tried = [[12, 2], [13, 3], [18, 2], [19, 2]];

/** @param {number[]} which */
async function finishes([number, step]) {
  const wall = await onTheWall(number, step);
  try {
    await wall.go(40, () => wall.reached() >= step);
    assert.equal(wall.reached(), step, `lesson ${number} step ${step} isn't finished on the wall: ${wall.lines.join(", ")}`);
    assert.equal(wall.lines[0], asItStarts);
    assert.ok(wall.lines.every((line) => line.trim() !== "" && line.length <= 70 && !/undefined|NaN|null/.test(line)), wall.lines.join(", "));
    return wall.lines;
  } finally {
    wall.end();
  }
}

test("every step there is can be run on the wall, and there's none for a step there isn't", () => {
  for (const [number, step] of all) assert.notEqual(planOf(number, step), null, `lesson ${number} step ${step}`);
  assert.deepEqual([planOf(0, 1), planOf(3, 0), planOf(3, 6), planOf(lessons.length + 1, 1)], [null, null, null, null]);
});

test("the wall does each step of the battery lessons the way the lesson wants it done", async () => {
  const plain = all.filter((/** @type {number[]} */ one) => !withPico(one));
  assert.ok(plain.length >= 14);
  for (const one of plain) await finishes(one);
});

test("a short is taken out in front of him: the wire is marked, goes, and both LEDs light", async () => {
  const wall = await onTheWall(3, 5);
  try {
    const lights = () => wall.show.picture().frame.parts.filter((/** @type {any} */ part) => part.light > 0.02).length;
    await wall.go(2);
    assert.deepEqual([wall.show.picture().frame.faults.length > 0, lights()], [true, 0]);
    await wall.go(5, () => wall.lines.length > 1);
    assert.deepEqual([wall.show.picture().lit, lights()], [{ parts: [], joins: ["w5"] }, 0], "marked while it's still there");
    await wall.go(3);
    assert.deepEqual([wall.show.picture().circuit.wires.some((/** @type {any} */ wire) => wire.id === "w5"), lights(), wall.show.picture().frame.faults], [false, 2, []]);
    await wall.go(4);
    assert.deepEqual(wall.lines, [asItStarts, "Taking out the red wire, + rail to − rail", nowRunning]);
  } finally {
    wall.end();
  }
});

for (const one of tried) test(`the Pico runs its own program on the wall and lesson ${one[0]} step ${one[1]} is finished`, async () => void (await finishes(one)));

test("a step that ends with his hands goes on doing it, so there's always something to see", async () => {
  const wall = await onTheWall(7, 3);
  try {
    let presses = 0;
    const { press } = wall.control();
    wall.control().press = (/** @type {string} */ id, /** @type {boolean} */ down) => (press(id, down), void (presses += Number(down)));
    await wall.go(40, () => wall.reached() >= 3);
    const before = presses;
    await wall.go(8);
    assert.ok(presses >= before + 2, `${presses} after ${before}`);
  } finally {
    wall.end();
  }
});

test("a change is never sprung on him: there's time to read before each one, and only hands are done again", () => {
  for (const [number, step] of all) {
    const { deeds, again } = planOf(number, step);
    let waited = showRules.leadSeconds;
    let before = "wait";
    for (const deed of deeds) {
      if (deed.do === "wait") waited += deed.seconds;
      else {
        if (["code", "play"].includes(deed.do) && before === "wait") assert.ok(waited >= showRules.beforeEdit - 1e-9, `lesson ${number} step ${step}`);
        waited = 0;
      }
      before = deed.do;
    }
    assert.ok(again.every((/** @type {any} */ deed) => ["wait", "press", "dial", "ask", "mode", "motion", "edit"].includes(deed.do)), `lesson ${number} step ${step}`);
  }
  assert.deepEqual(tailOf([{ do: "code", code: "x" }, { do: "wait", seconds: 1 }]), []);
  assert.deepEqual(spread([{ do: "press", id: "b", down: true }, { do: "press", id: "b", down: false }]).map((/** @type {any} */ deed) => deed.do), ["press", "press"]);
});

test("every change has its words up long enough to read, also when the board is started again straight after", async () => {
  for (const [number, step, said] of [[9, 1, "LED strip moved to j1 and a1"], [10, 4, "60 lights on the strip. A 3 A supply"], [17, 2, "The hub turns it down"]]) {
    const wall = await onTheWall(Number(number), Number(step));
    try {
      await wall.go(20, () => wall.show.picture().line === said);
      await wall.go(showRules.beforeEdit - 0.5);
      assert.equal(wall.show.picture().line, said);
      if (number === 9) await wall.go(4);
      assert.equal(wall.browser.asked(), 1, "one picture asked for at a time, also after a fresh start");
    } finally {
      wall.end();
    }
  }
});

test("a step that ends with something wrong says what's wrong, not that it's done", async () => {
  const wall = await onTheWall(3, 4);
  try {
    await wall.go(9);
    assert.equal(wall.show.picture().line, "Battery is shorted.");
  } finally {
    wall.end();
  }
});

test("a Pico that won't start says so and the rest of the page is left alone", async () => {
  const wall = await onTheWall(7, 3, { broken: true });
  try {
    await wall.go(3);
    assert.deepEqual([wall.show.picture().line, wall.show.picture().running], [picoFailed, false]);
  } finally {
    wall.end();
  }
});

test("after ten minutes it pauses and says how to run it again, and leaving shuts the Pico", async () => {
  const wall = await onTheWall(7, 3);
  try {
    await wall.go(3);
    assert.deepEqual([wall.show.idle(), wall.show.picture().running], [false, true]);
    wall.show.pass(showRules.restAfterMs);
    assert.deepEqual([wall.show.idle(), wall.show.picture().running, wall.show.picture().line], [true, false, restingLine]);
    const at = wall.show.picture().frame.time;
    await wall.go(2);
    assert.equal(wall.show.picture().frame.time, at);
    assert.equal(wall.browser.workers[0].closed, false);
    wall.show.stop();
    assert.equal(wall.browser.workers[0].closed, true);
  } finally {
    wall.end();
  }
});
