// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import * as sets from "./wall-look-fixtures/printer.js";
import { frameOf, paper } from "./wall-look-paper.js";
import { alongSlab, areaOf, drawPrint, dropShapes, holdShape, isOutline, printedOf, printThing, shapeKeyPattern, shapeOf, solidOf } from "./wall-look-print.js";
import { cameraDeadMs, cameraShot, cameraStillMs, lapseShot, look, printerSeams } from "./wall-look-printer.js";
import { isLookPage } from "./wall-look.js";

/** @typedef {import("./wall-look-print.js").Outline} Outline */

const shapes = { lampshade: sets.lampshade, sensorCase: sets.sensorCase, clips: sets.clips, hook: sets.hook };
const pages = /** @type {[string, any][]} */ (Object.entries(sets).filter(([name]) => !(name in shapes)));

function camera() {
  /** @type {any[]} */
  const asked = [];
  const time = { now: 1_000_000 };
  printerSeams({ shot: () => {
    const shot = { naturalWidth: 1280, naturalHeight: 720, src: "", onload: null, onerror: null };
    asked.push(shot);
    return shot;
  }, now: () => time.now });
  return { asked, time, addresses: () => asked.map((one) => one.src) };
}

/** @returns {void} */
function again() {
  return undefined;
}

test("every made-up page is one the wall takes, and every drawing on it draws with nothing under 28 and nothing off the side", () => {
  for (const [name, page] of pages) {
    assert.ok(isLookPage(page), name);
    for (const tab of page.tabs) {
      const { draw } = tab.body;
      if (draw === null) continue;
      assert.equal(look.fits(tab.id, draw), true, `${name} ${tab.id}`);
      for (const more of [{}, { still: false, a: 0.5, t: 100 }, { flip: true }]) {
        const { asked } = camera();
        const { pen, written, pictures } = paper();
        pen.scatter = more.a === undefined ? 0 : 0.5;
        look.paint(pen, frameOf(page, tab.id, more));
        for (const shot of asked) shot.onload?.();
        look.paint(pen, frameOf(page, tab.id, more));
        assert.ok(written.length > 0 || pictures.length > 0 || draw.kind === "idle", `${name} ${tab.id}`);
        for (const one of written) assert.ok(one.size >= 28 && one.y >= 180 && one.y <= 900 && one.x >= 690 && one.x <= 1830, `${name} ${tab.id} ${JSON.stringify(one)}`);
      }
    }
  }
});

test("an outline is taken only in the hub's exact shape", () => {
  for (const [name, shape] of Object.entries(shapes)) assert.ok(isOutline(shape), name);
  const layer = shapes.clips.layers[0];
  for (const bad of [null, {}, { ...shapes.clips, extra: 1 }, { ...shapes.clips, from: "guess" }, { ...shapes.clips, layers: [] }, { ...shapes.clips, layers: [layer, layer] }, { ...shapes.clips, layers: [{ ...layer, loops: [[1, 2, 3]] }] }, { ...shapes.clips, layers: [{ ...layer, loops: [[1, 2, 3, 4, 5, 0.5]] }] }]) assert.equal(isOutline(bad), false, JSON.stringify(bad)?.slice(0, 60));
  const api = readFileSync(new URL("../api/src/modules/shapes/outline.ts", import.meta.url), "utf8");
  const mine = readFileSync(new URL("./wall-look-print.js", import.meta.url), "utf8");
  for (const name of ["mostLayers", "mostLoops", "mostPoints", "mostTenths"]) assert.equal(new RegExp(`${name} = ([\\d_]+)`).exec(api)?.[1], new RegExp(`${name} = ([\\d_]+)`).exec(mine)?.[1], name);
});

test("a shape is asked for once, by a key of the hub's own, kept, and asked again a while after a no", async () => {
  dropShapes();
  /** @type {string[]} */
  const asked = [];
  let woken = 0;
  /** @type {any} */
  let answer = null;
  const ask = async (/** @type {string} */ key) => {
    asked.push(key);
    return answer;
  };
  const get = (/** @type {unknown} */ key, now = 0) => shapeOf(key, () => void (woken += 1), ask, now);
  for (const bad of [null, "", "p0123", "../../wall", "p0123abcd01/..", 5]) assert.equal(get(bad), null);
  assert.deepEqual(asked, []);
  assert.equal(get("p0123abcd01"), null);
  assert.equal(get("p0123abcd01"), null);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(get("p0123abcd01", 1000), null);
  assert.deepEqual([asked.length, woken], [1, 0]);
  answer = { key: "p0123abcd01", outline: shapes.clips };
  get("p0123abcd01", 30_000);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual([asked.length, woken, get("p0123abcd01", 30_001)], [2, 1, shapes.clips]);
  answer = { key: "p0000000001", outline: shapes.clips };
  get("p0123abcd02");
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(get("p0123abcd02", 1), null, "an answer about another one isn't drawn as this one");
  assert.ok(shapeKeyPattern.test("m0123abcd000"));
  holdShape("p0123abcd01", shapes.lampshade);
  holdShape("p0000000a01", shapes.clips);
  holdShape("p0000000b01", shapes.sensorCase);
  holdShape("m0000000c000", shapes.hook);
});

test("the printed part is the share of the layers the printer has done, never more, and all of it only at the end", () => {
  const solid = solidOf(shapes.lampshade);
  assert.deepEqual([printedOf(solid, 0), printedOf(solid, 1), printedOf(solid, 0.5)], [0, 48, 24]);
  for (let share = 0; share < 1; share += 0.03) {
    const printed = printedOf(solid, share);
    if (printed > 0) assert.ok(solid.slabs[printed - 1].n / solid.total <= share + 1e-6);
  }
  assert.ok(Math.abs(Math.max(...solid.slabs.flatMap((slab) => slab.rings.flatMap((ring) => ring.points.map((point) => Math.abs(point[0]))))) - 2.8) < 0.01 || solid.tall > 8.1, "it fills the room it has");
});

test("a hole is a hole, a bed is never bigger than the bed, and a thing at the front of it is drawn at the front", () => {
  assert.deepEqual(solidOf(shapes.sensorCase).slabs[20].rings.map((ring) => ring.hole), [false, true]);
  assert.ok(solidOf(shapes.sensorCase).slabs[0].rings.length === 1);
  /** @type {(x: number, y: number, w: number, d: number) => Outline} */
  const slab = (x, y, w, d) => ({ v: 1, from: "gcode", size: [w, d, 20], layers: [{ n: 1, z: 20, loops: [[x, y, x + w, y, x + w, y + d, x, y + d]] }] });
  const wide = solidOf(slab(30, 30, 2500, 2500));
  assert.ok(wide.tile < 4 && Math.abs(wide.tile * 2 - 2560 * wide.scale) < 1e-9);
  const front = solidOf(slab(20, 20, 400, 300));
  assert.ok(front.bedX > 0 && front.bedY < 0, "the bed goes back and to the right of a thing in its front left corner");
  const middle = solidOf(slab(1080, 1130, 400, 300));
  assert.deepEqual([middle.bedX, middle.bedY].map(Math.abs), [0, 0]);
  const points = solidOf(slab(20, 20, 400, 300)).slabs[0].rings[0].points;
  assert.ok(points[0][1] > points[2][1], "the front of the bed is nearest");
  assert.ok(areaOf([0, 0, 10, 0, 10, 10, 0, 10]) > 0);
});

test("the head goes round the layer being printed and stays on it", () => {
  const slab = solidOf(shapes.sensorCase).slabs[10];
  const { points } = slab.rings[0];
  for (let share = 0; share <= 1; share += 0.05) {
    const [x, y] = alongSlab(slab, share);
    const xs = points.map((point) => point[0]), ys = points.map((point) => point[1]);
    assert.ok([Math.min(...xs), Math.max(...xs)].some((side) => Math.abs(x - side) < 1e-6) || [Math.min(...ys), Math.max(...ys)].some((side) => Math.abs(y - side) < 1e-6));
  }
});

test("a print is worked out once and then only copied, until another layer's down", () => {
  const { pen } = paper();
  let made = 0;
  const make = pen.makeCanvas;
  pen.makeCanvas = (wide, tall) => {
    made += 1;
    return make(wide, tall);
  };
  for (let frame = 0; frame < 10; frame++) drawPrint(pen, shapes.lampshade, 0.61, frame, 1040, 700, 62, 1);
  const first = made;
  drawPrint(pen, shapes.lampshade, 0.611, 11, 1040, 700, 30, 1);
  assert.equal(made, first, "a smaller one is the same picture");
  drawPrint(pen, shapes.lampshade, 0.9, 11, 1040, 700, 62, 1);
  assert.equal(made, first + 1);
  const small = paper();
  small.pen.model((one, t) => printThing(one, shapes.clips, 0.5, t), 0, 1510, 330, 13, 1);
  assert.ok(small.pen.shapes.length > 20);
});

test("no shape means no shape: a plain plate with the bar, and never another print's", () => {
  const { asked } = camera();
  const { pen, written, pictures } = paper();
  look.paint(pen, frameOf(sets.noshape, "printer"));
  assert.ok(written.some((one) => one.words.includes("Started somewhere")));
  assert.equal(pictures.filter((one) => one.at.length > 4 && one.at[2] > 300).length, 0);
  assert.equal(asked.some((shot) => shot.src.includes("plate")), false);
});

test("the camera is asked for only while its picture is up, a second apart, one at a time, by its own address and nothing else", () => {
  const { asked, time, addresses } = camera();
  const { pen, pictures } = paper();
  look.paint(pen, frameOf(sets.full, "plate", { still: false }));
  look.paint(pen, frameOf(sets.full, "models", { still: false }));
  assert.equal(addresses().some((one) => one.includes("camera")), false, "not from the other tabs");
  for (let frame = 0; frame < 5; frame++) look.paint(pen, frameOf(sets.full, "frame", { still: false }));
  assert.deepEqual(addresses(), [`/api/printer/camera?t=${Math.floor(time.now / 1000)}`], "one at a time");
  time.now += 1500;
  look.paint(pen, frameOf(sets.full, "frame", { still: false }));
  assert.equal(asked.length, 1, "not another while one's on its way");
  asked[0].onload();
  look.paint(pen, frameOf(sets.full, "frame", { still: false }));
  assert.equal(pictures.some((one) => one.shot === asked[0]), true);
  assert.equal(asked.length, 2);
  time.now += 200;
  look.paint(pen, frameOf(sets.full, "frame", { still: false }));
  assert.equal(asked.length, 2, "nor before a second's gone");
  asked[1].onerror();
  const last = asked[0];
  time.now += cameraDeadMs;
  assert.equal(cameraShot({ kind: "live", clock: "18:24" }, false, again), null, "an old picture isn't shown as now");
  assert.ok(last.src.startsWith("/api/printer/camera?t="));
  const text = readFileSync(new URL("./wall-look-printer.js", import.meta.url), "utf8") + readFileSync(new URL("./wall-look-print.js", import.meta.url), "utf8");
  assert.equal(/toDataURL|toBlob|createObjectURL|getImageData|captureStream|data:image/.test(text), false, "the picture is drawn and never read back");
});

test("standing still it asks far less often, and an ended print's last picture is asked for once", () => {
  const { asked, time } = camera();
  const live = /** @type {const} */ ({ kind: "live", clock: "18:24" });
  cameraShot(live, true, again);
  asked[0].onload();
  for (let passed = 0; passed < cameraStillMs - 2_000; passed += 1000) {
    time.now += 1000;
    cameraShot(live, true, again);
  }
  assert.ok(asked.length <= 2, String(asked.length));
  const ended = /** @type {const} */ ({ kind: "last", id: "0123456789ab", clock: "16:10" });
  const before = asked.length;
  cameraShot(ended, false, again);
  asked[before].onload();
  time.now += 600_000;
  assert.equal(cameraShot(ended, false, again), asked[before]);
  assert.deepEqual([asked.length, asked[before].src], [before + 1, "/api/printer/camera/last?v=0123456789ab"]);
  assert.equal(cameraShot({ kind: "last", id: "../x", clock: "16:10" }, false, again), null);
});

test("a picture is only ever shown for the print it belongs to: while the next one's on its way the last print's isn't put up as it", () => {
  const { asked, time } = camera();
  const one = /** @type {const} */ ({ kind: "last", id: "aaaaaaaaaaaa", clock: "16:10" });
  const two = /** @type {const} */ ({ kind: "last", id: "bbbbbbbbbbbb", clock: "18:10" });
  cameraShot(one, false, again);
  asked[0].onload();
  assert.equal(cameraShot(one, false, again), asked[0]);
  assert.equal(cameraShot(two, false, again), null);
  asked[1].onerror?.();
  time.now += 600_000;
  assert.equal(cameraShot(two, false, again), null);
  assert.equal(asked.length, 3, "one that didn't come is asked for again");
  asked[2].onload();
  assert.equal(cameraShot(two, false, again), asked[2]);
});

test("the timelapse plays a picture at a time with a few ahead, starts over, and is one still picture when the wall is still", () => {
  const { asked, time } = camera();
  const lapse = { id: "0123456789ab", frames: [1, 2, 3, 4, 5, 6, 7, 8], fps: 10 };
  lapseShot(lapse, false, again);
  assert.deepEqual(asked.map((one) => one.src), [1, 2, 3, 4, 5].map((layer) => `/api/printer/lapses/0123456789ab/frames/${layer}`));
  /** @type {Set<number>} */
  const seen = new Set();
  for (let step = 0; step < 120; step++) {
    for (const shot of asked) shot.onload();
    time.now += 100;
    const shown = lapseShot(lapse, false, again);
    assert.ok(shown.shot !== null);
    seen.add(shown.at);
  }
  assert.equal(seen.size, 8);
  const still = camera();
  lapseShot(lapse, true, again);
  assert.deepEqual(still.asked.map((one) => one.src), ["/api/printer/lapses/0123456789ab/frames/8"]);
});

test("pointing at the camera or the plate opens its tab, and only when it's there", () => {
  assert.deepEqual(look.spots?.(frameOf(sets.full, "printer")).map((spot) => spot.tab), ["frame", "plate"]);
  assert.deepEqual(look.spots?.(frameOf(sets.idle, "printer")), []);
  assert.deepEqual(look.spots?.(frameOf(sets.full, "models")), []);
});

test("a drawing it doesn't know is refused, and a picture from anywhere but the hub is never asked for", () => {
  const good = /** @type {any} */ (sets.full.tabs[0].body.draw);
  for (const bad of [{}, { ...good, kind: "other" }, { ...good, share: "half" }, { ...good, shape: "https://x" }, { ...good, camera: { kind: "live" } }]) assert.equal(look.fits("printer", bad), false, JSON.stringify(bad));
  const { asked } = camera();
  const { pen } = paper();
  const draw = { kind: "models", found: null, cards: [{ name: "A", note: "b", more: null, tone: "watch", shape: null, picture: "https://example.com/a.jpg" }, { name: "A", note: "b", more: null, tone: "watch", shape: null, picture: "/api/model-library/0000000c/plates/2" }] };
  assert.equal(look.fits("models", draw), true);
  look.paint(pen, frameOf(sets.full, "models", { draw }));
  assert.deepEqual(asked.map((one) => one.src), ["/api/model-library/0000000c/plates/2"]);
});

test("the print turns, tips and comes nearer with the Nunchuk, and goes straight there with less motion", () => {
  const { pen } = paper();
  const [, page] = pages.find(([, one]) => typeof one.tabs[0].body.draw?.shape === "string") ?? assert.fail("no page with a shape");
  holdShape(page.tabs[0].body.draw.shape, shapes.hook);
  /** @type {number[][]} */
  const cameras = [];
  const was = pen.camera;
  pen.camera = (/** @type {any[]} */ ...given) => (cameras.push(given), was.apply(pen, /** @type {any} */ (given)));
  /** @param {any} turned */
  const seen = (turned) => {
    cameras.length = 0;
    look.paint(pen, { ...frameOf(page, "printer"), still: true, look: turned });
    return cameras[0].slice(0, 3).map((one) => Math.round(one * 100) / 100);
  };
  assert.deepEqual([seen(null), seen({ yaw: 90, pitch: 62, zoom: 2 })], [[0.74, 0.62, 62], [-0.83, 1.14, 124]]);
  dropShapes();
});
