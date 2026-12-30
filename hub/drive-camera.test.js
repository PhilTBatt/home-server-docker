// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mock, test } from "node:test";
import { againMs, awakeSays, boxBetween, busySays, cameraTrouble, createEye, dimAfterMs, drawEye, eyeIdOf, hiddenPart, hiddenSays, lensNames, linesUp, liveSays, mostBoxes, mostName, nameSays, nameTrouble, newEye, pickSays, planOf, pretendSays, promptMs, readKept, readTold, readyMs, readySays, restMs, sendMs, stoppedSays, storeKey, stuckMs, troubleSays, unlinedSays, signMs } from "./drive-camera.js";
import { limits } from "./drive-shared.js";
import { PageElement, pageEvent } from "./page-dom.js";
import { openPage, replied } from "./page-rig.js";

const read = (/** @type {string} */ name) => readFileSync(new URL(`./${name}`, import.meta.url), "utf8");
const examples = JSON.parse(read("drive-examples.json"));
const html = read("drive-camera.html");
const script = read("drive-camera.js");
const css = read("drive-camera.css");
const secret = { x: 40, y: 12, wide: 16, high: 12 };
const frame = { wide: 80, high: 60, angle: 0, lens: "back-1" };
const scene = {
  wide: frame.wide,
  high: frame.high,
  at: (/** @type {number} */ x, /** @type {number} */ y) => (x >= secret.x && x < secret.x + secret.wide && y >= secret.y && y < secret.y + secret.high ? 250 : 100 + ((x + y) % 7)),
};

class Paper {
  constructor() {
    /** @type {{ width: number, height: number }} */
    this.canvas = { width: 300, height: 150 };
    this.fillStyle = "";
    this.strokeStyle = "";
    this.lineWidth = 1;
    this.way = [1, 0, 0, 1, 0, 0];
    this.dots = new Uint8Array(0);
    /** @type {string[]} */
    this.did = [];
  }

  /** @param {number[]} way */
  setTransform(...way) {
    this.way = way;
  }

  /**
   * @param {typeof scene} image
   * @param {number} _x
   * @param {number} _y
   * @param {number} wide
   * @param {number} high
   */
  drawImage(image, _x, _y, wide, high) {
    const { width, height } = this.canvas;
    const [a, b, c, d, e, f] = this.way;
    const size = a * a + b * b;
    this.did.push("picture");
    this.dots = new Uint8Array(width * height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const across = x + 0.5 - e;
        const down = y + 0.5 - f;
        const from = [(a * across + b * down) / size, (c * across + d * down) / size];
        if (from[0] >= 0 && from[1] >= 0 && from[0] < wide && from[1] < high) this.dots[y * width + x] = image.at(Math.floor(from[0]), Math.floor(from[1]));
      }
    }
  }

  /**
   * @param {number} left
   * @param {number} top
   * @param {number} wide
   * @param {number} high
   */
  fillRect(left, top, wide, high) {
    assert.equal(this.fillStyle, "#000");
    assert.deepEqual(this.way, [1, 0, 0, 1, 0, 0]);
    this.did.push("hidden");
    for (let y = top; y < top + high; y++) this.dots.fill(0, y * this.canvas.width + left, y * this.canvas.width + left + wide);
  }

  strokeRect() {
    this.did.push("outline");
    this.dots.fill(255);
  }

  /** @returns {Blob} */
  jpeg() {
    return new Blob([new Uint8Array([0xff, 0xd8]), Uint8Array.from(this.dots)], { type: "image/jpeg" });
  }
}

const paper = (/** @type {Paper} */ one) => /** @type {CanvasRenderingContext2D} */ (/** @type {unknown} */ (one));
const picture = /** @type {CanvasImageSource} */ (/** @type {unknown} */ (scene));
const round = (/** @type {number} */ x) => Math.round(x * 1000) / 1000;
const settle = async () => {
  for (let turn = 0; turn < 12; turn++) await new Promise((done) => setImmediate(done));
};
const pass = async (/** @type {number} */ ms, step = 50) => {
  for (let left = ms; left > 0; left -= step) {
    mock.timers.tick(Math.min(left, step));
    await settle();
  }
};
const told = (/** @type {number} */ n, /** @type {boolean} */ want, more = {}) => ({ v: 1, n, want, wide: 640, quality: 0.55, everyMs: 80, ...more });

/**
 * @param {{ answer?: (ask: { path: string, body: any, init: RequestInit }) => unknown, camera?: Record<string, unknown> | string, encode?: (quality: number) => Blob | null }} [given]
 */
function rig(given = {}) {
  mock.timers.reset();
  mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000_000 });
  const page = new Paper();
  /** @type {{ path: string, body: any, at: number, live: boolean, aborted: () => boolean }[]} */
  const asks = [];
  /** @type {any[]} */
  const views = [];
  const state = { hidden: false, online: true, openMs: 0, opened: 0, closed: 0, going: 0, most: 0, frame: { ...frame }, fresh: true, camera: given.camera ?? {}, gone: () => undefined, answer: given.answer ?? (() => told(0, false)) };
  const eye = createEye({
    async ask(path, init) {
      const body = typeof init.body === "string" ? JSON.parse(init.body) : init.body;
      asks.push({ path, body, headers: init.headers, at: Date.now(), live: eye.now().live, aborted: () => init.signal?.aborted === true });
      state.going += 1;
      state.most = Math.max(state.most, state.going);
      try {
        const reply = await Promise.race([Promise.resolve(state.answer({ path, body, init })), new Promise((_, no) => init.signal?.addEventListener("abort", () => no(new DOMException("stopped", "AbortError"))))]);
        if (reply instanceof Response) return reply;
        return replied(200, reply);
      } finally {
        state.going -= 1;
      }
    },
    async open(_lens, _robot, gone) {
      state.opened += 1;
      if (state.openMs > 0) await new Promise((done) => setTimeout(done, state.openMs));
      state.gone = /** @type {() => undefined} */ (gone);
      if (typeof state.camera === "string") return /** @type {any} */ (state.camera);
      if (state.camera instanceof Promise) return state.camera;
      return { image: picture, frame: () => state.frame, fresh: async () => state.fresh, lenses: [], close: () => void (state.closed += 1), ...state.camera };
    },
    context: () => paper(page),
    encode: async (quality) => (given.encode === undefined ? page.jpeg() : given.encode(quality)),
    hidden: () => state.hidden,
    online: () => state.online,
    now: () => Date.now(),
    show: (view) => void views.push(view),
    boot: "9f3a1c2e",
  });
  const held = new Promise(() => undefined);
  const readies = () => asks.filter((one) => one.path.endsWith("/ready"));
  const frames = () => asks.filter((one) => one.path.includes("/frame"));
  const hold = () => new Promise((done) => setTimeout(() => done(told(2, false)), 20_000));
  return { eye, hold, asks, views, state, page, held, readies, frames, word: () => (eye.now().live ? "live" : (eye.now().trouble ?? eye.now().stage)) };
}

test("a name of his own makes an id the contract takes, and one that can't is said", () => {
  assert.deepEqual(["Robot", "Room", "My désk!", "  -- Door 2 --", "x".repeat(24), "Behind the big sofa", "🙂"].map(eyeIdOf), ["robot", "room", "my-desk", "door-2", "x".repeat(16), "behind-the-big-s", ""]);
  assert.deepEqual(["Camera", "Camera 1", "camera-12", eyeIdOf("Camera 1")].map(eyeIdOf), ["camera", "phone-camera-1", "phone-camera-12", "phone-camera-1"], "camera-1 is the first camera board's own, so a phone of that name would knock it off");
  for (const name of ["Robot", "My désk!", "Behind the big so sofa"]) assert.match(eyeIdOf(name), /^[a-z0-9-]{1,16}$/);
  assert.deepEqual([nameTrouble("Room"), nameTrouble(""), nameTrouble("🙂"), nameTrouble("a".repeat(mostName + 1)), nameTrouble("Pretend robot")], ["", nameSays, nameSays, nameSays, pretendSays]);
});

test("what's hidden is really cut out, whichever way the picture's turned and however far it's zoomed, and nothing else is", () => {
  const out = { x: secret.x - 1, y: secret.y - 1, wide: secret.wide + 2, high: secret.high + 2 };
  const box = { x: out.x / frame.wide, y: out.y / frame.high, wide: out.wide / frame.wide, high: out.high / frame.high };
  for (const turn of /** @type {const} */ ([0, 90, 180, 270])) {
    for (const zoom of [1, 1.3, 2]) {
      for (const wide of [640, 47, 80]) {
        const open = new Paper();
        const shut = new Paper();
        const plan = drawEye(paper(open), picture, frame, { ...newEye(), turn, zoom }, wide);
        drawEye(paper(shut), picture, frame, { ...newEye(), turn, zoom, boxes: [box], seen: frame }, wide);
        const where = `turned ${turn}, zoom ${zoom}, ${wide} wide`;
        assert.ok(open.dots.includes(250), `${where}: it was there to be seen`);
        assert.equal(shut.dots.includes(250), false, `${where}: not one dot of it is left`);
        assert.ok(Math.max(plan.wide, plan.high) <= wide, where);
        assert.equal(plan.wide > plan.high, turn % 180 === 0, `${where}: it's the right way up`);
        const cut = shut.dots.filter((dot) => dot === 0).length;
        assert.ok(cut < shut.dots.length * 0.6, `${where}: the rest is still there`);
      }
    }
  }
});

test("a box is where he drew it, and stays on what it covers when he zooms or turns afterwards", () => {
  for (const turn of /** @type {const} */ ([0, 90, 180, 270])) {
    for (const zoom of [1, 2]) {
      const plan = planOf(frame, { turn, zoom }, 640);
      const box = boxBetween(plan, frame, { x: plan.wide * 0.7, y: plan.high * 0.8 }, { x: plan.wide * 0.3, y: plan.high * 0.4 });
      assert.ok(box !== null);
      const [left, top, wide, high] = hiddenPart(plan, frame, box) ?? [];
      assert.ok(left <= plan.wide * 0.3 && left >= plan.wide * 0.3 - 2 && left + wide >= plan.wide * 0.7 && top <= plan.high * 0.4 && top + high >= plan.high * 0.8, `${turn} ${zoom}`);
    }
  }
  const plan = planOf(frame, { turn: 0, zoom: 2 }, 640);
  assert.deepEqual(Object.values(boxBetween(plan, frame, { x: -50, y: -50 }, { x: 999, y: 999 }) ?? {}).map(round), [0.25, 0.25, 0.5, 0.5], "one dragged off the edge stops at the edge");
  assert.equal(boxBetween(plan, frame, { x: 10, y: 10 }, { x: 10.2, y: 30 }), null, "a tap isn't a box");
  assert.equal(hiddenPart(plan, frame, { x: 0, y: 0, wide: 0.1, high: 0.1 }), null, "one that's out of the picture is left out");
});

test("boxes only count for the picture they were drawn on: another lens, another shape or the device turned round don't line up", () => {
  const eye = { ...newEye(), boxes: [{ x: 0, y: 0, wide: 0.5, high: 0.5 }], seen: frame };
  assert.equal(linesUp(eye, frame), true);
  assert.equal(linesUp(eye, { ...frame, wide: 1280, high: 960 }), true, "the same picture with more dots");
  for (const other of [{ ...frame, wide: 60, high: 80 }, { ...frame, wide: 1280, high: 720 }, { ...frame, angle: 180 }, { ...frame, lens: "front" }]) assert.equal(linesUp(eye, other), false, JSON.stringify(other));
  assert.equal(linesUp({ ...eye, seen: null }, frame), false);
  assert.equal(linesUp(newEye(), { ...frame, angle: 90 }), true, "with nothing hidden it doesn't matter");
});

test("what's kept on the device is read strictly, and anything odd is left out rather than half read", () => {
  const eye = { turn: 90, lens: "back-1", zoom: 2, boxes: [{ x: 0.1, y: 0.1, wide: 0.2, high: 0.2 }], seen: frame };
  assert.deepEqual(readKept(JSON.stringify({ name: "Room", eyes: { room: eye } })), { name: "Room", eyes: { room: eye } });
  for (const odd of [null, "", "{", "null", "[]", "{\"eyes\":[]}", "{\"eyes\":1}"]) assert.deepEqual(readKept(odd), { name: "", eyes: {} });
  for (const odd of [{ ...eye, turn: 45 }, { ...eye, zoom: 9 }, { ...eye, boxes: [{ x: 2, y: 0, wide: 0.1, high: 0.1 }] }, { ...eye, boxes: "none" }, { ...eye, boxes: Array(mostBoxes + 1).fill(eye.boxes[0]) }, null]) assert.deepEqual(readKept(JSON.stringify({ name: "Pretend robot", eyes: { room: odd, "Not an id": eye } })), { name: "", eyes: {} });
  assert.equal(readKept(JSON.stringify({ eyes: { room: { ...eye, seen: { wide: "x" } } } })).eyes.room.seen, null, "boxes with no picture to go with never line up");
});

test("the hub's answer is read strictly, and a lens and a refusal are given plain names", () => {
  assert.deepEqual(readTold(told(3, true)), { n: 3, want: true, wide: 640, quality: 0.55, everyMs: 80 });
  for (const odd of [null, [], {}, { ...told(1, true), v: 2 }, told(1.5, true), told(-1, true), told(1, true, { wide: 9999 }), told(1, true, { quality: 0 }), told(1, true, { everyMs: 0 }), told(1, true, { want: "yes" })]) assert.equal(readTold(odd), null, JSON.stringify(odd));
  const device = (/** @type {string} */ deviceId, /** @type {string} */ label, kind = "videoinput") => ({ kind, deviceId, label });
  assert.deepEqual(lensNames([device("m", "Mic", "audioinput"), device("a", "camera2 0, facing back"), device("b", "camera2 1, facing front"), device("c", "camera2 2, facing back"), device("d", "Back Ultra Wide Camera"), device("e", "HD Webcam")]).map((one) => one.label), ["Back 1", "Front", "Back 2", "Back Ultra Wide Camera", "HD Webcam"]);
  assert.deepEqual(["NotAllowedError", "SecurityError", "NotFoundError", "OverconstrainedError", "NotReadableError", "AbortError"].map((name) => cameraTrouble(new DOMException("", name))), ["refused", "refused", "none", "none", "busy", "busy"]);
});

test("it says it's ready in the contract's words, and sends nothing until the hub wants it", async () => {
  const one = rig({ answer: ({ path }) => (path.endsWith("/ready") && one.readies().length === 1 ? told(4, false) : one.held) });
  one.eye.start("My désk");
  await pass(300);
  const good = examples.ready.find((/** @type {any} */ each) => each.ok).body;
  assert.deepEqual(one.asks[0].body, { v: 1, boot: "9f3a1c2e", name: "My désk", kind: "phone", after: -1 });
  assert.deepEqual(Object.keys(one.asks[0].body).sort(), Object.keys(good).sort());
  assert.equal(one.asks[0].headers["x-sign"], "0", "and that it can show Jarvis is looking but isn't showing it now, or he's never given its pictures");
  assert.deepEqual(one.asks.map((ask) => ask.path), Array(2).fill("/api/drive/cameras/my-desk/ready"));
  assert.equal(one.asks[1].body.after, 4, "and then the number it was last given");
  await pass(20_000, 1_000);
  assert.deepEqual([one.frames().length, one.state.opened, one.word()], [0, 0, "on"], "the camera isn't even on");
});

test("a hub that answers not wanted at once, over and over, isn't asked again without a pause", async () => {
  const one = rig({ answer: () => told(0, false) });
  one.eye.start("Robot");
  await pass(10_000);
  assert.ok(one.asks.length >= 35 && one.asks.length <= 41, String(one.asks.length));
});

test("wanted, it sends one picture at a time and no faster than it's told to, and Live is up before a byte has gone", async () => {
  let wanted = true;
  const one = rig({ answer: async ({ path }) => {
    if (path.includes("/frame")) await new Promise((done) => setTimeout(done, 200));
    return path.endsWith("/ready") && !wanted ? one.held : told(1, wanted, { everyMs: 300 });
  } });
  one.eye.start("Robot");
  await pass(3_000);
  assert.equal(one.state.most, 1, "never two on their way");
  const sent = one.frames();
  assert.ok(sent.length >= 9 && sent.length <= 11, String(sent.length));
  assert.ok(sent.every((ask) => ask.live && ask.path === "/api/drive/cameras/robot/frame?boot=9f3a1c2e" && ask.body.type === "image/jpeg"));
  assert.ok(sent.slice(1).every((ask, at) => ask.at - sent[at].at >= 300));
  wanted = false;
  await pass(600);
  const count = one.frames().length;
  await pass(5_000);
  assert.deepEqual([one.frames().length, one.word()], [count, "on"], "told to stop, it stops and says so");
});

test("not one dot of what's hidden is in the bytes that leave, and a device that's been turned sends none at all until it's turned back", async () => {
  const one = rig({ answer: () => told(1, true) });
  const box = { x: (secret.x - 1) / frame.wide, y: (secret.y - 1) / frame.high, wide: (secret.wide + 2) / frame.wide, high: (secret.high + 2) / frame.high };
  const bytes = async () => new Uint8Array(await one.frames()[one.frames().length - 1].body.arrayBuffer()).slice(2);
  one.eye.set({ ...newEye(), turn: 90 });
  one.eye.start("Room");
  await pass(200);
  assert.ok((await bytes()).includes(250), "it can be seen before it's hidden");
  one.eye.back();
  one.eye.set({ ...newEye(), turn: 90, boxes: [box], seen: { ...frame } });
  one.eye.start("Room");
  await pass(1_000);
  const sent = await bytes();
  assert.deepEqual([sent.includes(250), sent.includes(0), sent.some((dot) => dot >= 100 && dot < 110)], [false, true, true]);
  one.state.frame = { ...frame, angle: 180 };
  await settle();
  const count = one.frames().length;
  await pass(10_000);
  assert.deepEqual([one.frames().length <= count + 1, one.word()], [true, "moved"]);
  const after = one.frames().length;
  one.state.frame = { ...frame };
  await pass(6_000);
  assert.ok(one.frames().length > after && one.word() === "live", "and carries on by itself");
});

test("a device turned while a picture's being made doesn't send that one", async () => {
  const one = rig({ answer: ({ path }) => (path.endsWith("/ready") ? told(1, true) : one.held), encode: () => {
    one.state.frame = { ...frame, angle: 90 };
    return one.page.jpeg();
  } });
  one.eye.set({ ...newEye(), boxes: [{ x: 0, y: 0, wide: 0.5, high: 0.5 }], seen: { ...frame } });
  one.eye.start("Room");
  await pass(100);
  assert.deepEqual([one.frames().length, one.word()], [0, "moved"]);
});

test("Stop works at once: the picture on its way is dropped, the camera's let go, and nothing's asked again", async () => {
  const one = rig({ answer: ({ path }) => (path.endsWith("/ready") ? told(1, true) : one.held) });
  one.eye.start("Robot");
  await pass(50);
  assert.deepEqual([one.frames().length, one.word()], [1, "live"]);
  one.eye.stop();
  assert.deepEqual([one.frames()[0].aborted(), one.state.closed, one.word()], [true, 1, "set"], "before anything else has had a turn");
  const count = one.asks.length;
  await pass(60_000, 1_000);
  assert.deepEqual([one.asks.length, one.state.opened], [count, 1]);
});

test("told that another device has its name, it stops, says so and never fights to take it back; a tap can", async () => {
  for (const which of ["/ready", "/frame"]) {
    let taken = true;
    const one = rig({ answer: ({ path }) => (path.includes(which) && taken ? replied(410, { error: "taken" }) : told(1, true)) });
    one.eye.start("Robot");
    await pass(200);
    assert.deepEqual([one.eye.now().stage, one.eye.now().live, one.state.closed], ["taken", false, which === "/frame" ? 1 : 0], which);
    const count = one.asks.length;
    one.eye.wake();
    await pass(60_000, 1_000);
    assert.equal(one.asks.length, count);
    taken = false;
    one.eye.start("Robot");
    await pass(200);
    assert.deepEqual([one.asks[count].body.after, one.word()], [-1, "live"]);
  }
});

test("every way the hub can say no is said in one line, waited out less and less often, and got over by itself", async () => {
  /** @type {[number | null, string][]} */
  const ways = [[401, "login"], [403, "address"], [404, "off"], [409, "guests"], [423, "locked"], [400, "odd"], [500, "odd"], [502, "hub"], [504, "hub"], [null, "hub"]];
  for (const [status, trouble] of ways) {
    let bad = true;
    const one = rig({ answer: () => {
      if (!bad) return told(1, true);
      if (status === null) throw new TypeError("fetch failed");
      return replied(status, { error: "no" });
    } });
    one.eye.start("Robot");
    await settle();
    await pass(20_000);
    assert.deepEqual([one.word(), one.frames().length], [trouble, 0], String(status));
    const gaps = one.asks.slice(1).map((ask, at) => ask.at - one.asks[at].at);
    assert.deepEqual(gaps.slice(0, 5), [...againMs, againMs[againMs.length - 1]].slice(0, 5), String(status));
    bad = false;
    await pass(5_100, 100);
    assert.equal(one.word(), "live", String(status));
  }
  const lines = Object.values(troubleSays);
  assert.ok(lines.every((line) => line.length <= 130 && !line.includes("\n") && line.endsWith(".")));
  assert.equal(new Set(lines).size, lines.length);
});

test("a hub that's started again is told it's ready again, an answer that isn't one stops it, and with no signal it says the signal", async () => {
  let turn = 0;
  const one = rig({ answer: ({ path }) => {
    turn += 1;
    if (turn === 1) return told(7, true);
    if (turn === 2) return replied(409, { error: "Say you're ready first" });
    return path.endsWith("/ready") ? one.held : told(7, true);
  } });
  one.eye.start("Robot");
  await pass(400);
  assert.deepEqual([one.readies().length, one.readies()[1].body.after, one.word()], [2, 7, "on"], "that 409 isn't guests");

  const two = rig({ answer: ({ path }) => (path.endsWith("/ready") && two.frames().length === 0 ? told(1, true) : { v: 1, want: true }) });
  two.eye.start("Robot");
  await pass(100);
  assert.equal(two.word(), "odd");

  const three = rig({ answer: () => {
    throw new TypeError("fetch failed");
  } });
  three.state.online = false;
  three.eye.start("Robot");
  await pass(100);
  assert.equal(three.word(), "signal");
});

const looked = (/** @type {number} */ status, /** @type {unknown} */ body, looking = true) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...(looking ? { "x-jarvis": "1" } : {}) } });

test("told that Jarvis is looking, by a ready or by a picture, the sign is up before the next picture leaves", async () => {
  /** @type {boolean[]} */
  const signs = [];
  let looking = true;
  const one = rig({ answer: ({ path }) => {
    if (path.includes("/frame")) signs.push(one.eye.now().jarvis && one.views.at(-1).jarvis);
    return looked(200, told(1, true), looking);
  } });
  one.eye.start("Robot");
  await pass(1_000);
  assert.ok(signs.length > 5 && signs.every(Boolean), "a ready told it");
  one.eye.stop();
  assert.equal(one.eye.now().jarvis, false, "nothing's sent once it's stopped");
  looking = false;
  signs.length = 0;
  one.eye.start("Robot");
  await pass(500);
  const before = signs.length;
  assert.ok(before > 2 && !signs.includes(true));
  looking = true;
  await pass(1_000);
  assert.ok(signs.length > before + 5);
  assert.ok(signs.indexOf(true) <= before + 1 && signs.slice(before + 1).every(Boolean), "a picture's answer told it, and every one after that had the sign up");
  looking = false;
  await pass(400);
  assert.equal(one.eye.now().jarvis, false, "an answer without it takes it down");
  assert.equal(one.eye.now().live, true);
});

test("the first picture after the sign comes on is taken a moment later, so the sign's been drawn first however slow the signal", async () => {
  let looking = false;
  /** @type {number[]} */
  const at = [];
  let toldAt = 0;
  const one = rig({ answer: ({ path }) => {
    if (path.includes("/frame")) {
      at.push(Date.now());
      if (at.length === 5) {
        looking = true;
        toldAt = Date.now();
      }
    }
    return looked(200, told(1, true), looking);
  } });
  one.eye.start("Robot");
  await pass(3_000, 10);
  assert.ok(at.length > 8 && toldAt > 0);
  assert.ok(at[5] - toldAt >= signMs, `${at[5] - toldAt} ms after it was told`);
  assert.ok(at[7] - at[6] < signMs, "and only the first one waits");
});

test("the sign that Jarvis is looking stays through no answer, a login gone and a hub that's starting, and goes on the hub's own word that he isn't", async () => {
  /** @type {() => unknown} */
  let answer = () => looked(200, told(1, true));
  const one = rig({ answer: () => answer() });
  one.eye.start("Robot");
  await pass(500);
  for (const [name, gone] of /** @type {[string, () => unknown][]} */ ([["no answer", () => Promise.reject(new TypeError("away"))], ["starting", () => looked(502, "", false)], ["the login", () => looked(401, {}, false)], ["a refusal of his own", () => looked(409, {})]])) {
    answer = gone;
    await pass(20_000);
    assert.equal(one.eye.now().jarvis, true, name);
    assert.equal(one.readies().at(-1)?.headers["x-sign"], "1", `${name}: the hub's told that the sign's up`);
  }
  answer = () => looked(409, {}, false);
  await pass(6_000);
  assert.deepEqual([one.eye.now().jarvis, one.word()], [false, "guests"], "the hub answers for itself, and he isn't looking");
  answer = () => looked(200, told(1, true));
  await pass(6_000);
  assert.equal(one.eye.now().jarvis, true);
  answer = () => looked(410, {});
  await pass(500);
  assert.deepEqual([one.eye.now().jarvis, one.eye.now().stage], [false, "taken"], "another device is the robot's camera now");
});

test("only the robot's own camera has the sign, since he never looks through another", async () => {
  const one = rig({ answer: () => looked(200, told(1, true)) });
  one.eye.start("Room");
  await pass(1_000);
  assert.deepEqual([one.word(), one.views.some((view) => view.jarvis)], ["live", false]);
});

test("a hub that takes a picture and never answers is given up on, and so is one that never answers a ready", async () => {
  const one = rig({ answer: ({ path }) => (path.endsWith("/ready") && one.readies().length === 1 ? told(1, true) : one.held) });
  one.eye.start("Robot");
  await pass(sendMs - 100);
  assert.equal(one.word(), "live");
  await pass(300);
  assert.deepEqual([one.word(), one.frames()[0].aborted()], ["hub", true]);
  await pass(1_000);
  const ready = one.readies()[1];
  await pass(readyMs - 2_000, 500);
  assert.equal(ready.aborted(), false, "the hub may hold a ready for 20 seconds");
  await pass(3_000, 500);
  assert.equal(ready.aborted(), true);
});

test("out of view it stops at once and lets the camera go, and in view again it carries on by itself", async () => {
  const one = rig({ answer: ({ path }) => (path.includes("/frame") && one.state.hidden ? one.held : told(1, true)) });
  one.eye.start("Robot");
  await pass(300);
  one.state.hidden = true;
  one.eye.hide();
  assert.deepEqual([one.word(), one.state.closed], ["hidden", 1]);
  await settle();
  const count = one.asks.length;
  await pass(60_000, 1_000);
  assert.equal(one.asks.length, count);
  one.state.hidden = false;
  one.eye.wake();
  await pass(300);
  assert.deepEqual([one.word(), one.state.opened], ["live", 2]);
});

test("each thing that can go wrong with the camera is said, tried again by itself, and never sends an old picture as a new one", async () => {
  for (const trouble of ["none", "refused", "busy"]) {
    const one = rig({ answer: () => told(1, true), camera: trouble });
    one.eye.start("Robot");
    await pass(500);
    assert.deepEqual([one.word(), one.frames().length], [trouble, 0]);
    one.state.camera = {};
    await pass(6_000);
    assert.equal(one.word(), "live", trouble);
  }
  const stuck = rig({ answer: () => told(1, true) });
  stuck.eye.start("Robot");
  await pass(200);
  stuck.state.fresh = false;
  await settle();
  const count = stuck.frames().length;
  await pass(2_000);
  assert.deepEqual([stuck.frames().length <= count + 1, stuck.word(), stuck.state.closed >= 1], [true, "stuck", true], "one that's frozen is started again");
  stuck.state.fresh = true;
  await pass(6_000);
  assert.equal(stuck.word(), "live");
  stuck.state.camera = "busy";
  stuck.state.gone();
  await pass(100);
  assert.equal(stuck.word(), "busy", "another app took it");
});

test("a trouble with the camera goes away by itself while nobody's looking too", async () => {
  let want = true;
  const one = rig({ answer: ({ path }) => (path.endsWith("/ready") && !want ? new Promise((done) => setTimeout(() => done(told(2, false)), 20_000)) : told(1, want)), camera: "busy" });
  one.eye.start("Room");
  await pass(300);
  want = false;
  await pass(3_000);
  assert.equal(one.word(), "busy");
  one.state.camera = {};
  await pass(25_000, 500);
  assert.equal(one.word(), "on");
});

test("a question from the browser that's never answered isn't waited for, and a yes to it later is used", async () => {
  /** @type {(camera: unknown) => void} */
  let yes = () => undefined;
  const one = rig({ answer: () => told(1, true), camera: /** @type {any} */ (new Promise((done) => {
    yes = done;
  })) });
  one.eye.start("Robot");
  await pass(promptMs + 200);
  assert.deepEqual([one.word(), one.state.opened], ["refused", 1]);
  yes({ image: picture, frame: () => one.state.frame, fresh: async () => true, lenses: [], close: () => undefined });
  await pass(200);
  assert.deepEqual([one.word(), one.state.opened], ["live", 1], "and it's only asked once");
});

test("a camera that opens after Stop is let go again", async () => {
  /** @type {(camera: unknown) => void} */
  let open = () => undefined;
  let closed = 0;
  const one = rig({ answer: () => told(1, true), camera: /** @type {any} */ (new Promise((done) => {
    open = done;
  })) });
  one.eye.start("Robot");
  await pass(100);
  one.eye.stop();
  open({ image: picture, frame: () => frame, fresh: async () => true, lenses: [], close: () => void (closed += 1) });
  await settle();
  assert.deepEqual([closed, one.eye.camera(), one.frames().length], [1, null, 0]);
});

test("the camera's kept for half a minute after it was last wanted, so a swap of the view is quick, then let go", async () => {
  let want = true;
  const one = rig({ answer: ({ path }) => (path.endsWith("/ready") && !want ? new Promise((done) => setTimeout(() => done(told(2, false)), 5_000)) : told(1, want)) });
  one.eye.start("Robot");
  await pass(300);
  want = false;
  await pass(restMs - 5_000, 500);
  assert.equal(one.state.closed, 0);
  await pass(11_000, 500);
  assert.equal(one.state.closed, 1);
});

test("an old want is never acted on: after a time out of view it says it's ready first, and so it does when the camera took too long to open", async () => {
  const one = rig({ answer: ({ path }) => (path.endsWith("/ready") && one.readies().length > 1 ? one.hold() : told(1, true, { everyMs: 1_000 })) });
  one.eye.start("Robot");
  await pass(300);
  assert.equal(one.frames().length, 1, "it's waiting between two pictures");
  one.state.hidden = true;
  one.eye.hide();
  await pass(600_000, 5_000);
  one.state.hidden = false;
  one.eye.wake();
  await pass(5_000);
  assert.deepEqual([one.frames().length, one.readies().length, one.state.opened, one.eye.now().live], [1, 2, 1, false]);

  const slow = rig({ answer: ({ path }) => (path.endsWith("/ready") && slow.readies().length > 1 ? slow.hold() : told(1, true)) });
  slow.state.openMs = 5_000;
  slow.eye.start("Robot");
  await pass(8_000);
  assert.deepEqual([slow.frames().length, slow.readies().length], [0, 2]);
});

test("Paused doesn't stay up once the hub's heard, though it holds a ready for 20 seconds, and does stay while it isn't", async () => {
  for (const status of [409, 423, 502]) {
    let bad = true;
    const one = rig({ answer: ({ path }) => (bad ? replied(status, { error: "no" }) : path === "/api/drive" ? { v: 1 } : one.hold()) });
    one.eye.start("Room");
    await pass(8_000);
    assert.notEqual(one.word(), "on");
    bad = false;
    await pass(6_500);
    assert.equal(one.word(), "on", String(status));
  }
  for (const said of [() => new Promise(() => undefined), () => replied(502, {}), () => replied(401, {})]) {
    const one = rig({ answer: ({ path }) => (path === "/api/drive" ? said() : one.held) });
    one.eye.start("Room");
    await pass(500);
    one.state.hidden = true;
    one.eye.hide();
    await settle();
    one.state.hidden = false;
    one.eye.wake();
    await pass(10_000);
    assert.deepEqual([one.word(), one.asks.filter((ask) => ask.path === "/api/drive").length], ["hidden", 1], "a hub that only holds on isn't taken for one that's fine");
  }
});

test("a camera that can't be used is tried less and less often while somebody's looking, and let go when nobody is", async () => {
  const one = rig({ answer: () => told(1, true), camera: "busy" });
  one.eye.start("Room");
  await pass(60_000);
  assert.ok(one.state.opened <= 16 && one.readies().length <= 16, `${one.state.opened} ${one.readies().length}`);

  let want = true;
  const turned = rig({ answer: ({ path }) => (path.endsWith("/ready") && !want ? turned.hold() : told(1, want)) });
  turned.eye.set({ ...newEye(), boxes: [{ x: 0, y: 0, wide: 0.5, high: 0.5 }], seen: { ...frame, angle: 90 } });
  turned.eye.start("Room");
  await pass(500);
  assert.equal(turned.word(), "moved");
  want = false;
  await pass(restMs + 45_000, 500);
  assert.deepEqual([turned.word(), turned.state.closed], ["moved", turned.state.opened]);
  const { opened } = turned.state;
  await pass(120_000, 1_000);
  assert.equal(turned.state.opened, opened, "and it isn't switched on again to look");
  turned.state.frame = { ...frame, angle: 90 };
  turned.eye.wake();
  await pass(500);
  assert.equal(turned.word(), "on", "until the device is turned");
});

test("another camera is never used in the place of the one he saw, with boxes or without, and it carries on when that one's back", async () => {
  const one = rig({ answer: () => told(1, true) });
  one.eye.set(newEye(), "back-1");
  one.eye.start("Room");
  await pass(300);
  assert.equal(one.word(), "live");
  one.state.frame = { ...frame, lens: "front" };
  one.state.gone();
  await settle();
  const count = one.frames().length;
  await pass(8_000);
  assert.deepEqual([one.frames().length <= count + 1, one.word(), one.state.closed], [true, "swapped", one.state.opened]);
  one.state.frame = { ...frame };
  await pass(6_000);
  assert.equal(one.word(), "live");

  const idle = rig({ answer: ({ path }) => (path.endsWith("/ready") && idle.readies().length > 2 ? idle.hold() : told(1, idle.readies().length < 2)) });
  idle.state.frame = { ...frame, lens: "front" };
  idle.eye.set(newEye(), "back-1");
  idle.eye.start("Room");
  await pass(24_000, 500);
  assert.deepEqual([idle.word(), idle.frames().length, idle.state.closed], ["swapped", 0, idle.state.opened], "and the wrong one isn't left on");
  assert.ok(idle.state.opened >= 2, "it's looked for again");
  await pass(restMs, 500);
  const { opened } = idle.state;
  await pass(120_000, 1_000);
  assert.equal(idle.state.opened, opened, "but not for ever while nobody's looking");
});

test("a camera opened for one thing isn't used for another", async () => {
  const one = rig();
  await one.eye.open("", true);
  assert.deepEqual([one.eye.fits("", true), one.eye.fits("", false), one.eye.fits("back-2", true)], [true, false, false]);
  await one.eye.open("", true);
  assert.deepEqual([one.state.opened, one.state.closed], [1, 0]);
  await one.eye.open("", false);
  assert.deepEqual([one.state.opened, one.state.closed, one.eye.fits("", false)], [2, 1, true]);
});

test("a picture over the contract's size is made again coarser, and never sent too big", async () => {
  /** @type {number[]} */
  const tried = [];
  const one = rig({ answer: ({ path }) => (path.endsWith("/ready") ? told(1, true) : one.held), encode: (quality) => {
    tried.push(round(quality));
    return new Blob([new Uint8Array(quality > 0.3 ? limits.pictureBytes + 1 : limits.pictureBytes)], { type: "image/jpeg" });
  } });
  one.eye.start("Room");
  await pass(100);
  assert.deepEqual(tried, [0.55, 0.33, 0.193]);
  assert.equal(one.frames()[0].body.size, limits.pictureBytes);
});

const devices = [{ kind: "videoinput", deviceId: "back-1", label: "camera2 0, facing back" }, { kind: "videoinput", deviceId: "back-2", label: "camera2 2, facing back" }];

/**
 * @param {{ search?: string, kept?: unknown, camera?: (asked: any) => unknown, answer?: (ask: any) => unknown, lock?: boolean, secure?: boolean, permission?: string }} [given]
 */
async function camera(given = {}) {
  const store = new Map(given.kept === undefined ? [] : [[storeKey, JSON.stringify(given.kept)]]);
  /** @type {any[]} */
  const asked = [];
  /** @type {any[]} */
  const tracks = [];
  const locks = { on: 0, off: 0, lose: () => undefined };
  /** @type {(event?: unknown) => void} */
  let allowed = () => undefined;
  const drawn = new Paper();
  const state = { answer: given.answer ?? (() => told(0, false)), permission: given.permission ?? "granted" };
  Object.assign(PageElement.prototype, {
    getContext: () => {
      const canvas = document.getElementById("dc-picture");
      if (canvas === null) return drawn;
      drawn.canvas = /** @type {any} */ (canvas);
      return drawn;
    },
    toBlob: (/** @type {(blob: Blob) => void} */ done) => done(drawn.jpeg()),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: drawn.canvas.width, height: drawn.canvas.height }),
    setPointerCapture: () => undefined,
    play: async () => undefined,
    requestVideoFrameCallback: (/** @type {() => void} */ next) => setTimeout(next, 33),
    videoWidth: frame.wide,
    videoHeight: frame.high,
    at: scene.at,
  });
  const localStorage = { getItem: (/** @type {string} */ key) => store.get(key) ?? null, setItem: (/** @type {string} */ key, /** @type {string} */ value) => void store.set(key, value) };
  const navigator = {
    onLine: true,
    mediaDevices: {
      async getUserMedia(/** @type {any} */ ask) {
        asked.push(ask);
        const odd = given.camera?.(ask);
        if (odd !== undefined) throw odd;
        const listening = new Map();
        const track = { stopped: false, muted: false, stop: () => void (track.stopped = true), addEventListener: (/** @type {string} */ type, /** @type {() => void} */ run) => listening.set(type, run), getSettings: () => ({ deviceId: ask.video.deviceId?.exact ?? "back-1" }), getCapabilities: () => ({ zoom: { min: 0.5, max: 8 } }), applied: /** @type {any[]} */ ([]), applyConstraints: async (/** @type {any} */ more) => void track.applied.push(more), end: () => listening.get("ended")() };
        tracks.push(track);
        return { getVideoTracks: () => [track], getTracks: () => [track] };
      },
      enumerateDevices: async () => devices,
    },
    permissions: { query: async () => ({ get state() {
      return state.permission;
    }, addEventListener: (/** @type {string} */ _type, /** @type {() => void} */ run) => void (allowed = run) }) },
    ...(given.lock === false ? {} : { wakeLock: { request: async () => {
      locks.on += 1;
      return { release: () => void (locks.off += 1), addEventListener: (/** @type {string} */ _type, /** @type {() => undefined} */ run) => void (locks.lose = run) };
    } } }),
  };
  const page = await openPage({ html, script: "drive-camera.js", search: given.search ?? "", around: { navigator, localStorage, screen: { orientation: { angle: 0, addEventListener: () => undefined } }, isSecureContext: given.secure !== false, URLSearchParams }, otherwise: (/** @type {any} */ ask) => state.answer(ask) });
  await page.pass(1);
  const pressed = () => ["dc-robot", "dc-room", "dc-other"].filter((id) => page.byId(id).getAttribute("aria-pressed") === "true");
  const drag = async (/** @type {number[]} */ from, /** @type {number[]} */ to) => {
    const event = (/** @type {string} */ type, /** @type {number[]} */ at) => page.byId("dc-picture").dispatchEvent(pageEvent(type, { clientX: at[0], clientY: at[1], pointerId: 1 }));
    event("pointerdown", from);
    event("pointermove", to);
    event("pointerup", to);
    await page.settle();
  };
  const classes = () => page.byId("dc-page").className.split(" ").filter((/** @type {string} */ name) => name !== "dc-page").sort();
  return { ...page, store, asked, tracks, locks, drawn, state, pressed, drag, classes, allow: () => allowed(), readies: () => page.asks.filter((ask) => ask.path.endsWith("/ready")), frames: () => page.asks.filter((ask) => ask.path.includes("/frame")) };
}

test("opening the page starts nothing: the camera waits for a tap, and the hub hears nothing until it's got ready by hand", async () => {
  const page = await camera({ search: "?as=robot", kept: { name: "Room", eyes: {} } });
  await page.pass(30_000);
  assert.deepEqual([page.asked.length, page.asks.length, page.pressed()], [0, 0, ["dc-robot"]], "?as= only picks the name");
  await page.click("dc-go");
  await page.pass(200);
  assert.deepEqual([page.asked.length, page.asks.length, page.text("dc-go"), page.shown("dc-picture"), page.shown("dc-tools")], [1, 0, "Get it ready", true, true]);
  await page.click("dc-go");
  await page.pass(50);
  assert.deepEqual([page.readies()[0].path, page.readies()[0].body.name, page.text("dc-word"), page.text("dc-on-line")], ["/api/drive/cameras/robot/ready", "Robot", "Ready", readySays]);
});

test("a link can only pick Robot or Room, and with no name picked it says to pick one", async () => {
  for (const search of ["?as=pretend-robot", "?as=<b>", ""]) {
    const page = await camera({ search });
    assert.deepEqual(page.pressed(), []);
    await page.click("dc-go");
    assert.deepEqual([page.text("dc-line"), page.asked.length], [pickSays, 0]);
  }
});

test("on the robot it asks for the back camera, goes as wide as it can, hides the boxes, and dims to nearly nothing with Stop still there", async () => {
  const page = await camera({ search: "?as=robot", answer: (ask) => (ask.path.endsWith("/ready") && page.frames().length > 150 ? new Promise(() => undefined) : told(1, page.frames().length <= 150)) });
  await page.click("dc-go");
  await page.pass(200);
  assert.deepEqual([page.asked[0].audio, page.asked[0].video.facingMode, page.tracks[0].applied], [false, { ideal: "environment" }, [{ advanced: [{ zoom: 0.5 }] }]]);
  assert.deepEqual([page.shown("dc-hide"), page.shown("dc-lens-box"), page.byId("dc-lens").children.map((/** @type {any} */ one) => one.textContent)], [false, true, ["Back 1", "Back 2"]]);
  await page.click("dc-go");
  await page.pass(1_000, 50);
  assert.deepEqual([page.text("dc-word"), page.classes(), page.locks.on, page.shown("dc-picture")], ["Live", ["dc-live"], 1, false]);
  await page.pass(dimAfterMs + 2_000, 50);
  assert.ok(page.classes().includes("dc-dim") && page.shown("dc-stop"));
  await page.pass(dimAfterMs * 2, 50);
  assert.deepEqual([page.text("dc-word"), page.classes()], ["Ready", ["dc-dim"]]);
  const touch = async (/** @type {string} */ id) => {
    page.byId(id).dispatchEvent(pageEvent("pointerdown", { bubbles: true }));
    await page.click(id);
  };
  await touch("dc-change");
  assert.deepEqual([page.classes(), page.shown("dc-on")], [[], true], "a touch brings it back, and doesn't press what it couldn't see");
  await touch("dc-change");
  assert.equal(page.shown("dc-on"), false, "the next one does");
  await page.pass(300, 50);
  await page.click("dc-go");
  await page.pass(dimAfterMs * 2, 50);
  assert.ok(page.classes().includes("dc-dim"));
  await touch("dc-stop");
  assert.deepEqual([page.text("dc-line"), page.tracks.every((track) => track.stopped), page.locks.off, page.classes(), page.shown("dc-on")], [stoppedSays, true, 2, [], false], "but Stop always works first time");
});

test("while Jarvis is looking the robot's screen is lit with the sign, wakes by itself if it was dark, and goes dark again once he's done", async () => {
  let looking = false;
  const page = await camera({ search: "?as=robot", answer: () => looked(200, told(1, true), looking) });
  const sign = () => [page.shown("dc-looks"), page.classes()];
  await page.click("dc-go");
  await page.pass(200);
  assert.equal(page.shown("dc-looks"), false);
  await page.click("dc-go");
  await page.pass(dimAfterMs + 1_000, 50);
  assert.deepEqual(sign(), [false, ["dc-dim", "dc-live"]]);
  looking = true;
  await page.pass(400, 50);
  assert.deepEqual(sign(), [true, ["dc-jarvis", "dc-live"]], "it lit up by itself");
  assert.deepEqual([page.text("dc-looks").replace(/\s+/g, " ").trim(), page.shown("dc-stop"), page.text("dc-word")], ["Jarvis is looking He's driving the robot himself.", true, "Live"]);
  await page.pass(dimAfterMs * 3, 50);
  assert.deepEqual(sign(), [true, ["dc-jarvis", "dc-live"]], "and stays lit the whole time");
  page.byId("dc-page").dispatchEvent(pageEvent("pointerdown", { bubbles: true }));
  await page.pass(dimAfterMs * 2, 50);
  assert.deepEqual(sign(), [true, ["dc-jarvis", "dc-live"]], "a touch doesn't start it dimming either");
  looking = false;
  await page.pass(400, 50);
  assert.deepEqual(sign(), [false, ["dc-live"]]);
  await page.pass(dimAfterMs + 1_000, 50);
  assert.deepEqual(sign(), [false, ["dc-dim", "dc-live"]]);
});

test("the sign can be read from across the room: a fifth of the phone's width upright, a tenth on its side, and Stop stays on the screen", () => {
  assert.match(css, /\.dc-looks-says \{[^}]*font-size: clamp\(3\.4rem, 19\.5vw, 9rem\);/);
  const sideways = css.slice(css.indexOf("@media (orientation: landscape) and (max-height: 520px)"));
  assert.match(sideways, /\.dc-looks-says \{[^}]*font-size: clamp\(3\.4rem, 11vw, 9rem\);[^}]*white-space: nowrap;/);
  assert.match(css, /\.dc-jarvis \.dc-on \.small \{\n {2}display: none;/);
});

test("the room's camera hides what he drags over, in the bytes that leave, keeps it on this device, and stays bright", async () => {
  const page = await camera({ search: "?as=room", answer: () => told(1, true) });
  await page.click("dc-go");
  await page.pass(200);
  assert.deepEqual([page.shown("dc-hide"), page.tracks[0].applied], [true, []]);
  assert.ok(page.drawn.dots.includes(250));
  await page.drag([secret.x - 1, secret.y - 1], [secret.x + secret.wide + 1, secret.y + secret.high + 1]);
  await page.click("dc-go");
  await page.pass(500, 50);
  const last = page.frames()[page.frames().length - 1];
  const bytes = new Uint8Array(await /** @type {any} */ (last.body).arrayBuffer()).slice(2);
  assert.deepEqual([bytes.includes(250), bytes.includes(255), bytes.includes(0)], [false, false, true], "neither the thing nor the line round it");
  assert.deepEqual([page.text("dc-word"), page.text("dc-on-line"), page.shown("dc-picture")], ["Live", liveSays, true], "he sees what's being sent");
  await page.pass(dimAfterMs * 2, 200);
  assert.deepEqual(page.classes(), ["dc-live"]);
  const kept = readKept(page.store.get(storeKey) ?? null);
  assert.deepEqual([kept.name, kept.eyes.room.boxes.length, kept.eyes.room.seen], ["Room", 1, frame]);
  assert.ok(page.asks.every((ask) => !JSON.stringify(ask.body).includes("boxes")), "the hub's never told where they are");

  const again = await camera({ kept });
  assert.deepEqual(again.pressed(), ["dc-room"]);
  await again.click("dc-go");
  await again.pass(200);
  assert.deepEqual([again.byId("dc-box-last").disabled, again.text("dc-hidden")], [false, "1 part is hidden."]);
  await again.click("dc-box-last");
  assert.equal(again.text("dc-hidden"), "Nothing's hidden.", "and it says so when this device has forgotten, before he taps Get it ready");
  assert.equal(hiddenSays(3), "3 parts are hidden.");
  assert.equal(readKept(again.store.get(storeKey) ?? null).eyes.room.boxes.length, 0);
});

test("the turn, the zoom and the lens are kept for each name by itself", async () => {
  const page = await camera({ search: "?as=room" });
  await page.click("dc-go");
  await page.pass(200);
  await page.click("dc-turn");
  page.byId("dc-zoom").value = "2.5";
  page.byId("dc-zoom").dispatchEvent(pageEvent("input"));
  page.byId("dc-lens").value = "back-2";
  page.byId("dc-lens").dispatchEvent(pageEvent("change"));
  await page.pass(200);
  assert.deepEqual([page.asked[1].video.deviceId, page.tracks[0].stopped], [{ exact: "back-2" }, true], "the first is let go before the second's opened");
  await page.click("dc-robot");
  await page.pass(200);
  await page.click("dc-turn");
  await page.click("dc-turn");
  const { eyes } = readKept(page.store.get(storeKey) ?? null);
  assert.deepEqual([[eyes.room.turn, eyes.room.zoom, eyes.room.lens], [eyes.robot.turn, eyes.robot.zoom, eyes.robot.lens]], [[90, 2.5, "back-2"], [180, 1, ""]]);
  assert.equal(page.asked[2].video.deviceId, undefined, "the robot's own lens, not the room's");
});

test("a quick change of mind while the camera's starting opens the right one: the room never has the robot's wide picture", async () => {
  const page = await camera();
  page.byId("dc-robot").click();
  page.byId("dc-room").click();
  await page.pass(300, 20);
  assert.deepEqual([page.pressed(), page.tracks.map((track) => [track.stopped, track.applied.length])], [["dc-room"], [[true, 1], [false, 0]]]);
});

test("boxes from another picture aren't passed off as right: Get it ready warns first, and a turn or a zoom doesn't hide the warning", async () => {
  const kept = { name: "Room", eyes: { room: { turn: 0, lens: "", zoom: 1, boxes: [{ x: 0.1, y: 0.1, wide: 0.2, high: 0.2 }], seen: { ...frame, angle: 90 } } } };
  const page = await camera({ kept });
  await page.click("dc-go");
  await page.pass(200);
  await page.click("dc-turn");
  page.byId("dc-zoom").value = "2";
  page.byId("dc-zoom").dispatchEvent(pageEvent("input"));
  await page.click("dc-go");
  assert.deepEqual([page.text("dc-line"), page.asks.length, page.shown("dc-on")], [unlinedSays, 0, false]);
  await page.click("dc-turn");
  assert.equal(page.text("dc-line"), "");
  await page.click("dc-go");
  assert.equal(page.text("dc-line"), unlinedSays, "and warns again after anything's changed");
  await page.click("dc-go");
  await page.pass(50);
  assert.deepEqual([page.text("dc-word"), readKept(page.store.get(storeKey) ?? null).eyes.room.seen], ["Ready", frame], "his second tap is his yes");
});

test("one more box, or one fewer, doesn't pass off the old ones that don't line up", async () => {
  const boxes = [{ x: 0.1, y: 0.1, wide: 0.2, high: 0.2 }, { x: 0.6, y: 0.6, wide: 0.2, high: 0.2 }];
  const kept = { name: "Room", eyes: { room: { turn: 0, lens: "", zoom: 1, boxes, seen: { ...frame, angle: 90 } } } };
  for (const change of ["draw", "undo"]) {
    const page = await camera({ kept });
    await page.click("dc-go");
    await page.pass(200);
    if (change === "draw") await page.drag([30, 30], [50, 50]);
    else await page.click("dc-box-last");
    assert.equal(readKept(page.store.get(storeKey) ?? null).eyes.room.boxes.length, change === "draw" ? 3 : 1);
    await page.click("dc-go");
    assert.deepEqual([page.text("dc-line"), page.asks.length], [unlinedSays, 0], change);
  }
  const page = await camera({ kept });
  await page.click("dc-go");
  await page.pass(200);
  await page.click("dc-box-all");
  await page.drag([30, 30], [50, 50]);
  await page.click("dc-go");
  await page.pass(50);
  assert.equal(page.text("dc-word"), "Ready", "all new ones are right by themselves");
});

test("the camera that's sent from is the one he saw as he got it ready", async () => {
  let there = true;
  const kept = { name: "Room", eyes: { room: { turn: 0, lens: "back-2", zoom: 1, boxes: [], seen: null } } };
  const page = await camera({ kept, answer: () => told(1, true), camera: (ask) => (ask.video.deviceId?.exact === "back-2" && !there ? new DOMException("", "OverconstrainedError") : undefined) });
  await page.click("dc-go");
  await page.pass(200);
  await page.click("dc-go");
  await page.pass(300, 50);
  assert.equal(page.text("dc-word"), "Live");
  there = false;
  page.tracks[0].end();
  await page.pass(20);
  const count = page.frames().length;
  await page.pass(3_000, 50);
  assert.deepEqual([page.text("dc-word"), page.text("dc-on-line"), page.frames().length <= count, page.tracks.every((track) => track.stopped)], ["Paused", troubleSays.swapped, true, true]);
});

test("Another name while the camera's starting leaves him able to type one, and a camera never comes on out of view", async () => {
  const page = await camera();
  page.byId("dc-room").click();
  page.byId("dc-other").click();
  await page.pass(300, 20);
  assert.deepEqual([page.byId("dc-name").disabled, page.shown("dc-name-box"), page.text("dc-go"), page.tracks.every((track) => track.stopped)], [false, true, "Turn the camera on", true]);

  let refuse = true;
  const away = await camera({ search: "?as=room", permission: "denied", camera: () => (refuse ? new DOMException("", "NotAllowedError") : undefined) });
  await away.click("dc-go");
  await away.pass(50);
  await away.hide(true);
  refuse = false;
  away.state.permission = "granted";
  away.allow();
  await away.pass(5_000);
  assert.equal(away.tracks.length, 0);
  await away.hide(false);
  await away.pass(200);
  assert.deepEqual([away.tracks.length, away.shown("dc-tools")], [1, true], "it does once he's back");
});

test("a lens that's gone doesn't go round for ever: the back camera's used, and what was hidden on the other isn't trusted", async () => {
  const kept = { name: "Room", eyes: { room: { turn: 0, lens: "webcam", zoom: 1, boxes: [], seen: null }, robot: { turn: 0, lens: "", zoom: 1, boxes: [], seen: null } } };
  const page = await camera({ kept, camera: (ask) => (ask.video.deviceId?.exact === "webcam" ? new DOMException("", "OverconstrainedError") : undefined) });
  await page.click("dc-go");
  await page.pass(200);
  await page.click("dc-go");
  await page.pass(50);
  assert.deepEqual([page.text("dc-word"), page.tracks.length], ["Ready", 1]);
});

test("a name of his own works, and one that can't be used is said before anything starts", async () => {
  const page = await camera();
  await page.click("dc-other");
  assert.equal(page.shown("dc-name-box"), true);
  for (const [name, says] of [["", nameSays], ["Pretend room", pretendSays]]) {
    page.byId("dc-name").value = name;
    await page.click("dc-go");
    assert.deepEqual([page.text("dc-line"), page.asked.length], [says, 0]);
  }
  page.byId("dc-name").value = "  My   desk ";
  await page.click("dc-go");
  await page.pass(200);
  assert.equal(page.byId("dc-name").disabled, true, "it can't change while he's hiding things under it");
  await page.click("dc-other");
  assert.deepEqual([page.byId("dc-name").disabled, page.tracks[0].stopped, page.shown("dc-tools")], [false, true, false], "to change it he taps Another name again");
  await page.click("dc-go");
  await page.pass(200);
  await page.click("dc-go");
  await page.pass(50);
  assert.deepEqual([page.readies()[0].path, page.readies()[0].body.name, page.text("dc-who")], ["/api/drive/cameras/my-desk/ready", "My desk", "My desk"]);
});

test("no camera, no permission and no secure address are each said, and a yes in the browser's settings carries on by itself", async () => {
  let refuse = true;
  const page = await camera({ search: "?as=robot", permission: "denied", camera: () => (refuse ? new DOMException("", "NotAllowedError") : undefined) });
  await page.click("dc-go");
  await page.pass(50);
  assert.deepEqual([page.text("dc-line"), page.text("dc-go")], [troubleSays.refused, "Turn the camera on"]);
  refuse = false;
  page.state.permission = "granted";
  page.allow();
  await page.pass(200);
  assert.deepEqual([page.text("dc-line"), page.shown("dc-picture")], ["", true]);
  const none = await camera({ search: "?as=room", camera: () => new DOMException("", "NotFoundError") });
  await none.click("dc-go");
  await none.pass(50);
  assert.equal(none.text("dc-line"), troubleSays.none);
  const busy = await camera({ search: "?as=room" });
  await busy.click("dc-go");
  await busy.pass(200);
  busy.tracks[0].end();
  await busy.pass(50);
  assert.deepEqual([busy.text("dc-line"), busy.text("dc-go"), busy.shown("dc-tools")], [busySays, "Turn the camera on", false]);
  await busy.click("dc-go");
  await busy.pass(200);
  assert.deepEqual([busy.text("dc-line"), busy.shown("dc-tools")], ["", true], "and the words go once it's back");
  const plain = await camera({ search: "?as=room", secure: false });
  plain.view.isSecureContext = false;
  await plain.click("dc-go");
  assert.match(plain.text("dc-line"), /https:\/\/hub\.home/);
});

test("the tab hidden, a login gone, and a screen that won't stay on are each said on the page", async () => {
  let gone = false;
  const page = await camera({ search: "?as=robot", lock: false, answer: () => (gone ? replied(401, { error: "no" }) : told(1, true)) });
  await page.click("dc-go");
  await page.pass(200);
  await page.click("dc-go");
  await page.pass(300, 50);
  assert.deepEqual([page.text("dc-word"), page.shown("dc-awake"), page.text("dc-awake")], ["Live", true, awakeSays]);
  await page.hide(true);
  assert.deepEqual([page.text("dc-word"), page.text("dc-on-line"), page.tracks[0].stopped, page.byId("dc-video").srcObject], ["Paused", troubleSays.hidden, true, null]);
  const count = page.asks.length;
  await page.pass(10_000);
  assert.equal(page.asks.length, count);
  await page.hide(false);
  await page.pass(300, 50);
  assert.equal(page.text("dc-word"), "Live");
  gone = true;
  await page.pass(300, 50);
  assert.deepEqual([page.text("dc-on-line"), page.shown("dc-login")], [troubleSays.login, true]);
  const link = page.byId("dc-login").querySelector("a");
  assert.deepEqual([link.getAttribute("href"), link.getAttribute("target")], ["/", "_blank"], "in a tab of its own, so this one carries on");
});

test("a screen the device stops keeping on is asked for again while it's a camera, and not once it's stopped", async () => {
  const page = await camera({ search: "?as=robot", answer: () => told(1, true) });
  await page.click("dc-go");
  await page.pass(200);
  await page.click("dc-go");
  await page.pass(300, 50);
  assert.equal(page.locks.on, 1);
  page.locks.lose();
  await page.pass(againMs[1] - 100);
  assert.equal(page.locks.on, 1, "not at once, or one that's always taken back would be asked for without a pause");
  await page.pass(200);
  assert.equal(page.locks.on, 2);
  page.locks.lose();
  await page.click("dc-stop");
  await page.pass(againMs[1] * 2);
  assert.equal(page.locks.on, 2);
});

test("with its name taken, the page says who has it, offers it back by a tap, and lets the screen sleep", async () => {
  let taken = false;
  const page = await camera({ search: "?as=room", answer: () => (taken ? replied(410, { error: "taken" }) : told(1, true)) });
  await page.click("dc-go");
  await page.pass(200);
  await page.click("dc-go");
  await page.pass(300, 50);
  taken = true;
  await page.pass(300, 50);
  assert.deepEqual([page.text("dc-word"), page.text("dc-on-line"), page.shown("dc-stop"), page.shown("dc-again"), page.locks.off], ["Stopped", "Another device is Room now, so this one has stopped.", false, true, 1]);
  taken = false;
  await page.click("dc-again");
  await page.pass(300, 50);
  assert.equal(page.text("dc-word"), "Live");
  await page.click("dc-change");
  await page.pass(100);
  assert.deepEqual([page.shown("dc-tools"), page.shown("dc-on")], [true, false]);
  const count = page.asks.length;
  await page.pass(5_000);
  assert.equal(page.asks.length, count, "changing it sends nothing");
});

test("the page keeps to the hub's rules: no code or style written into it, no picture kept or given an address, and one place a picture's made", () => {
  assert.doesNotMatch(html, /\son\w+=|<style|\sstyle=|https?:\/\//);
  assert.doesNotMatch(script, /innerHTML|insertAdjacent|createObjectURL|toDataURL|FileReader|console\.|indexedDB|caches|sessionStorage|\.style\b|eval\(|new Function|MediaRecorder|captureStream|audio: true/);
  assert.doesNotMatch(script, /Date\.now|new Date/, "a phone that puts its clock right must never be left waiting");
  assert.equal(script.match(/toBlob\(/g)?.length, 1);
  assert.equal(script.match(/getUserMedia\(/g)?.length, 1);
  assert.equal(script.match(/localStorage\.setItem\(/g)?.length, 1);
  assert.deepEqual([...new Set(script.match(/\/api\/[a-z/]+/g))], ["/api/drive/cameras/", "/api/drive"]);
  assert.match(script, /parts\.ask\("\/api\/drive", \{ method: "GET"/);
  assert.match(css, /\.dc-page \[hidden\] \{\n {2}display: none;\n\}/);
  assert.match(css, /\.dc-stop \{[^}]*min-height: 84px;/);
  const sideways = css.slice(css.indexOf("@media (orientation: landscape) and (max-height: 520px)"));
  assert.match(sideways, /\.dc-live \.dc-picture \{\n {4}display: none;/, "on its side, Stop is never pushed off the bottom by the picture");
  assert.match(sideways, /\.dc-acts \{\n {4}flex-direction: row;/);
  const names = [...new Set(html.match(/\bdc-[a-z-]+/g))].filter((name) => !html.includes(`id="${name}"`));
  for (const name of names) assert.ok(css.includes(`.${name}`), name);
  for (const sheet of ["style.css", "wall.css"]) assert.doesNotMatch(read(sheet), /\.dc-/, sheet);
});
