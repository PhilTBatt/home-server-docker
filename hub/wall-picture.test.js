// @ts-check
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { handClock } from "./wall-look-canvas-rig.js";
import { createWallPicture, keptBack, pictureAsked, pictureOf, settleMs } from "./wall-picture.js";

const id = "0a1b2c3d";
const home = { page: "home", talking: false, guest: false, draw: null };

/** @param {Partial<import("./wall-picture.js").PictureParts>} [more] */
function screen(more = {}) {
  const clock = handClock();
  /** @type {[string, any][]} */
  const sent = [];
  const now = { settled: true, up: /** @type {import("./wall-picture.js").OnShow | null} */ (home), taken: 0 };
  const picture = createWallPicture({ asleep: () => false, up: () => now.up, settled: () => now.settled, take: async () => (now.taken++, new Blob(["jpeg"])), send: (query, body) => void sent.push([query, body]), later: clock.later, now: clock.now, ...more });
  const hear = async (/** @type {unknown} */ view = { picture: { id } }) => {
    picture.heard(view);
    await new Promise((done) => setImmediate(done));
  };
  return { hear, sent, now, clock };
}

test("the wall takes its picture only when it's asked, and once for each time", async () => {
  const { hear, sent, now } = screen();
  await hear({ page: null });
  await hear({ picture: { id: "not one" } });
  assert.deepEqual([sent, now.taken], [[], 0]);
  await hear();
  await hear();
  assert.deepEqual([sent.map(([query]) => query), now.taken], [[`?id=${id}&page=home`], 1]);
  assert.equal(pictureAsked({ picture: { id: 7 } }), null);
});

test("a camera, your own room's picture, the Wi-Fi code and what's said to Jarvis are never in it", async () => {
  const kept = [
    [{ page: "drive" }, "camera"], [{ page: "printer", draw: { camera: { kind: "live", clock: null } } }, "camera"], [{ page: "printer", draw: { camera: { kind: "last", id: "a", clock: "" } } }, "camera"],
    [{ page: "printer", draw: { camera: null, lapse: { id: "a", frames: [1] } } }, "camera"], [{ page: "bench", draw: { build: { live: { every: 900 } } } }, "camera"],
    [{ page: "settings", draw: { kind: "code" } }, "code"], [{ page: "myroom", draw: { lamp: 0, big: 0, cards: [], picture: { at: "a", lamp: null, big: null } } }, "room"], [{ page: "ask" }, "talk"], [{ page: "home", talking: true }, "talk"],
  ];
  for (const [up, why] of kept) {
    const { hear, sent, now } = screen();
    now.up = { ...home, .../** @type {object} */ (up) };
    await hear();
    assert.deepEqual([sent, now.taken], [[["", { id, why }]], 0], JSON.stringify(up));
  }
  assert.equal(keptBack({ ...home, page: "printer", draw: { camera: { kind: "none", words: "off" }, lapse: null } }), null);
  assert.equal(keptBack({ ...home, page: "bench", draw: { build: { live: null } } }), null);
  assert.equal(keptBack({ ...home, page: "server", draw: { kind: "code" } }), null, "the Server page's code tab is only its commits");
  assert.equal(keptBack({ ...home, page: "myroom", draw: { lamp: 0, big: 0, cards: [], picture: null } }), null, "the made-up room is anyone's to see");
  assert.equal(keptBack(null), "old", "and a page the new look doesn't draw");
});

test("every drawing of the wall that loads a picture is known, so a new camera on it can't slip into one", () => {
  const files = [...readdirSync("hub").filter((name) => /^wall-look.*\.js$/.test(name) && !name.endsWith(".test.js")).map((name) => `hub/${name}`), ...readdirSync("hub/src/bench").map((name) => `hub/src/bench/${name}`)];
  assert.deepEqual(files.filter((name) => /\.src = [^"]|from "\.\/finished\.js"/.test(readFileSync(name, "utf8"))).sort(), ["hub/src/bench/live.ts", "hub/src/bench/picture.ts", "hub/wall-look-pictures.js", "hub/wall-look-printer.js", "hub/wall-look-room.js"], "a new one here needs a line in keptBack (hub/wall-picture.js) if it can show a camera's picture or the real room's");
});

test("half way through a change it waits, looks again at what's up then, and gives up in the end", async () => {
  const { hear, sent, now, clock } = screen();
  now.settled = false;
  await hear();
  assert.deepEqual(sent, []);
  now.up = { ...home, page: "drive" };
  now.settled = true;
  clock.pass(300);
  assert.deepEqual(sent, [["", { id, why: "camera" }]], "the camera came up while it waited");
  const stuck = screen();
  stuck.now.settled = false;
  await stuck.hear();
  stuck.clock.pass(settleMs + 500);
  assert.deepEqual(stuck.sent, [["", { id, why: "busy" }]]);
});

test("a screen that isn't on show, or can't make one, says so", async () => {
  const asleep = screen({ asleep: () => true });
  await asleep.hear();
  assert.deepEqual(asleep.sent, [["", { id, why: "asleep" }]]);
  for (const take of [() => { throw new Error("no roundRect"); }, async () => null, async () => Promise.reject(new Error("tainted"))]) {
    const broken = screen({ take });
    await broken.hear();
    assert.deepEqual(broken.sent, [["", { id, why: "failed" }]]);
  }
});

test("his captions, hidden words and frames of their own are left out of the picture, and the rest is in it", async (t) => {
  /** @type {string[]} */
  const drawn = [];
  const context = new Proxy(/** @type {any} */ ({ globalAlpha: 1, measureText: () => ({ fontBoundingBoxAscent: 8, fontBoundingBoxDescent: 2 }), fillText: (/** @type {string} */ words) => void drawn.push(words) }), { get: (kept, key) => kept[key] ?? (() => undefined), set: (kept, key, value) => ((kept[key] = value), true) });
  const box = () => ({ left: 0, top: 0, width: 100, height: 20 });
  class Element {
    constructor(/** @type {string} */ tagName, /** @type {string} */ name, /** @type {any[]} */ childNodes, style = {}) {
      Object.assign(this, { tagName, childNodes, style, offsetWidth: 100, classList: { contains: (/** @type {string} */ one) => one === name }, getBoundingClientRect: box });
      for (const child of childNodes) child.parentElement = this;
    }
  }
  class Text {
    constructor(/** @type {string} */ data) {
      this.data = data;
    }
  }
  const words = (/** @type {string} */ name, /** @type {string} */ says, tag = "SPAN", style = {}) => new Element(tag, name, [new Text(says)], style);
  const fakes = {
    Element, HTMLElement: Element, Text, SVGElement: class {}, HTMLCanvasElement: class {},
    getComputedStyle: (/** @type {any} */ element) => ({ display: "block", visibility: "visible", opacity: "1", overflowX: "visible", backgroundColor: "transparent", color: "rgb(1, 2, 3)", fontSize: "10px", ...element.style }),
    document: { createElement: () => ({ getContext: () => context, toBlob: (/** @type {(blob: Blob) => void} */ done) => done(new Blob(["jpeg"])) }), createRange: () => ({ setStart: () => undefined, setEnd: () => undefined, getClientRects: () => [box()] }) },
  };
  for (const [name, value] of Object.entries(fakes)) {
    const was = /** @type {any} */ (globalThis)[name];
    /** @type {any} */ (globalThis)[name] = value;
    t.after(() => void (/** @type {any} */ (globalThis)[name] = was));
  }
  const page = new Element("SECTION", "look", [words("lk-big", "Quiet one"), words("lk-caption", "whatyousaid"), words("lk-heard", "hidden"), words("drv-wall", "camera"), words("", "framed", "IFRAME"), words("", "gone", "SPAN", { display: "none" })]);
  assert.ok((await pictureOf(/** @type {any} */ (page))) instanceof Blob);
  assert.deepEqual(drawn, ["Quiet", "one"]);
});
