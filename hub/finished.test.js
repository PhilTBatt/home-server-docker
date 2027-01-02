// @ts-check
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { afterEach, test } from "node:test";
import { againMs, finished, finishedSeams, keptMost, waitMs, within } from "./finished.js";
import { files } from "./wall-car.js";
import { idlePicture, look as printer, printerSeams } from "./wall-look-printer.js";
import * as house from "./wall-look-fixtures/house.js";
import * as prints from "./wall-look-fixtures/printer.js";
import { frameOf, paper } from "./wall-look-paper.js";
import { look as room, roomAddresses, usualSpots } from "./wall-look-room.js";

afterEach(() => finishedSeams());

function loads() {
  /** @type {any[]} */
  const asked = [];
  const time = { now: 1_000_000 };
  /** @type {(() => void)[]} */
  const timers = [];
  finishedSeams({ shot: () => {
    const shot = { naturalWidth: 1060, naturalHeight: 996, src: "", onload: null, onerror: null };
    asked.push(shot);
    return shot;
  }, now: () => time.now, later: (run) => timers.push(run) });
  return { asked, time, timers, arrive: () => asked.forEach((one) => one.onload?.()) };
}

/** @param {Record<string, unknown>} [more] */
function roomPage(more = {}) {
  const page = structuredClone(house.myroom);
  Object.assign(page.tabs[0].body.draw, more);
  return page;
}

/** @param {import("./wall-look-pen.js").Look} look @param {any} page @param {string} tab @param {Record<string, unknown>} [frame] */
function painted(look, page, tab, frame = {}) {
  const { pen } = paper();
  /** @type {{ src: string, alpha: number, how: string, box: number[] }[]} */
  const laid = [];
  /** @type {number[][]} */
  const rings = [];
  let models = 0;
  const { scatter = 0, ...rest } = /** @type {any} */ (frame);
  pen.scatter = scatter;
  const k = pen.k;
  const real = k.drawImage;
  pen.k = new Proxy(k, {
    get: (from, name) => (name === "drawImage" ? (/** @type {any[]} */ ...given) => {
      if (given[0]?.src === undefined) return real?.(...(/** @type {[any, number, number]} */ (/** @type {unknown} */ (given))));
      laid.push({ src: given[0].src, alpha: from.globalAlpha, how: from.globalCompositeOperation, box: given.slice(1) });
    } : Reflect.get(from, name)),
    set: (from, name, value) => Reflect.set(from, name, value),
  });
  pen.arc = (x, y) => void rings.push([Math.round(x), Math.round(y)]);
  const begin = pen.begin.bind(pen);
  pen.begin = () => {
    models += 1;
    begin();
  };
  look.paint(pen, frameOf(page, tab, rest));
  return { laid, rings, models };
}

test("a picture is asked for once, tells whoever's waiting when it's here, and a failed one is asked for again only after a while", () => {
  const { asked, time, arrive } = loads();
  let told = 0;
  const again = () => void (told += 1);
  assert.deepEqual([finished(["/a", "/b"], again).state, finished(["/a", "/b"], again).state, asked.length], ["waiting", "waiting", 2]);
  asked[0].onload();
  assert.equal(finished(["/a", "/b"], again).state, "waiting", "never half of them");
  asked[1].onerror();
  assert.deepEqual([finished(["/a", "/b"], again).state, asked.length, told], ["missing", 2, 2]);
  time.now += againMs;
  assert.deepEqual([finished(["/a", "/b"], again).state, asked.length], ["missing", 3]);
  arrive();
  assert.deepEqual([finished(["/a", "/b"], again).state, finished(["/a", "/b"], again).shots.map((one) => one.src)], ["ready", ["/a", "/b"]]);
});

test("one that's slow lets the drawing stand in, only so many are kept, and a browser without pictures says so at once", () => {
  const { asked, time, timers, arrive } = loads();
  let told = 0;
  finished(["/slow"], () => void (told += 1));
  time.now += waitMs;
  timers.forEach((run) => run());
  assert.equal(told, 1, "a page standing still is told to draw without it");
  assert.equal(finished(["/slow"], () => undefined).state, "missing");
  arrive();
  assert.equal(told, 2, "and again when it comes after all");
  assert.equal(finished(["/slow"], () => undefined).state, "ready");
  for (let at = 0; at < keptMost; at += 1) finished([`/${at}`], () => undefined);
  const before = asked.length;
  finished(["/slow"], () => undefined);
  assert.equal(asked.length, before + 1, "the oldest had gone");
  finishedSeams({ shot: () => null });
  assert.equal(finished(["/a"], () => undefined).state, "missing");
  assert.deepEqual(within(/** @type {any} */ ({ naturalWidth: 200, naturalHeight: 100 }), 10, 10, 100, 100), { x: 10, y: 35, w: 100, h: 50 });
});

test("every picture the pages name is there, and is small", () => {
  for (const address of [...roomAddresses(null), idlePicture, ...Object.values(files)]) {
    const file = new URL(`.${address}`, import.meta.url);
    assert.ok(existsSync(file), address);
    const bytes = readFileSync(file);
    assert.ok(bytes.length < 256 * 1024, address);
    if (address.endsWith(".webp")) assert.equal(bytes.toString("latin1", 8, 12), "WEBP", address);
  }
});

test("the room is its picture with each lamp's light laid over by how bright it is, and a lamp that's off isn't laid at all", () => {
  const { arrive } = loads();
  const page = roomPage({ lamp: 0.4, big: 0 });
  assert.deepEqual([painted(room, page, "myroom").laid, painted(room, page, "myroom").models], [[], 0], "nothing half drawn while it's coming");
  arrive();
  const { laid, models } = painted(room, page, "myroom");
  assert.deepEqual(laid.map(({ src, alpha, how }) => [src, alpha, how]), [["/pictures/room-none.webp", 1, "source-over"], ["/pictures/room-lamp.webp", 0.4, "screen"]]);
  assert.equal(models, 0);
  for (const { box: [x, y, w, h] } of laid) assert.ok(x >= 690 && x + w <= 1590 && y >= 160 && y + h <= 930 && Math.abs(w / h - 1060 / 996) < 0.001);
  assert.ok(Number(painted(room, page, "myroom", { scatter: 0.4 }).laid[0].alpha) < 0.5, "it goes as the page goes");
});

test("his own picture is asked for by its version, his lamps are ringed where his places say, and one with no place has no ring", () => {
  const { asked, arrive } = loads();
  const own = { v: "0123456789abcdef", lamp: [0.25, 0.5], big: null };
  const page = roomPage({ lamp: 1, big: 1, picture: own, picked: { lamp: 0, big: 1 } });
  assert.ok(room.fits("myroom", page.tabs[0].body.draw));
  painted(room, page, "myroom");
  assert.deepEqual(asked.map((one) => one.src), ["none", "big", "lamp"].map((layer) => `/api/wall/room/${layer}?v=0123456789abcdef`));
  arrive();
  const mine = painted(room, page, "myroom");
  const [x, y, w, h] = mine.laid[0].box;
  assert.deepEqual(mine.rings, [[Math.round(x + w * 0.25), Math.round(y + h * 0.5)]]);
  const usual = roomPage({ lamp: 1, big: 1, picked: { lamp: 0, big: 1 } });
  painted(room, usual, "myroom");
  arrive();
  assert.deepEqual(painted(room, usual, "myroom").rings, [usualSpots.lamp, usualSpots.big].map(([across, down]) => [Math.round(x + w * across), Math.round(y + h * down)]));
  for (const bad of [{}, "x", { ...own, v: "../x" }, { ...own, lamp: [2, 0] }, { ...own, big: [0] }]) assert.equal(room.fits("myroom", { ...page.tabs[0].body.draw, picture: bad }), false, JSON.stringify(bad));
});

test("his picture failing falls back to the drawn room, never to the made-up one, and the page rests only once a picture's up", () => {
  const { asked } = loads();
  const page = roomPage({ picture: { v: "0123456789abcdef", lamp: null, big: null }, picked: { lamp: 0, big: null } });
  const frame = frameOf(page, "myroom");
  assert.equal(room.rests?.(frame), false);
  asked.forEach((one) => one.onerror());
  const { laid, models, rings } = painted(room, page, "myroom");
  assert.deepEqual([laid, models, rings.length, room.rests?.(frame)], [[], 1, 1, false]);
  assert.ok(asked.every((one) => one.src.startsWith("/api/wall/room/")));
  const other = loads();
  const usual = frameOf(roomPage(), "myroom");
  room.rests?.(usual);
  other.arrive();
  assert.equal(room.rests?.(usual), true);
});

test("a guest's room is the drawn one, and no picture is asked for", () => {
  const { asked } = loads();
  const { pen } = paper();
  room.bare?.(pen, frameOf(roomPage(), "myroom"));
  assert.deepEqual(asked, []);
});

test("the printer's picture is only for when nothing's printing, and the bare plate stands in when it can't be had", () => {
  printerSeams({ shot: () => ({ src: "", naturalWidth: 0, naturalHeight: 0 }) });
  const { asked, arrive } = loads();
  painted(printer, prints.idle, "printer");
  arrive();
  const { laid, models } = painted(printer, prints.idle, "printer");
  assert.deepEqual([laid.map((one) => one.src), models], [[idlePicture], 0]);
  const before = asked.length;
  for (const [name, page] of /** @type {[string, any][]} */ (Object.entries(prints))) {
    if (!("tabs" in page) || !["printing", "preparing", "paused", "ended"].includes(page.tabs[0]?.body.draw?.kind)) continue;
    assert.ok(painted(printer, page, page.tabs[0].id).laid.every((one) => one.src !== idlePicture), name);
  }
  assert.equal(asked.length, before);
  finishedSeams({ shot: () => null });
  const bare = painted(printer, prints.idle, "printer");
  assert.deepEqual([bare.laid, bare.models], [[], 1]);
});
