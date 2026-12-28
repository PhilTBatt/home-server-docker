// @ts-check
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import test from "node:test";
import { check } from "./explainer-check.mjs";
import { bundledText, source } from "./forge-rig.js";

const { layout, tieOf, wrapped, twoLines, paintCaption, createOverlay, rectOn, screens, fontFor, labelsIn, seen, basisOf, captions, captionMost, readExplanation, designFor, unpacked } = await bundledText(`
export { layout, tieOf, wrapped, twoLines, paintCaption, createOverlay, rectOn } from "./src/explainer/overlay.ts";
export { screens, fontFor, labelsIn } from "./src/explainer/check.ts";
export { seen, basisOf } from "./src/explainer/lens.ts";
export { captions, captionMost } from "./src/explainer/film.ts";
export { readExplanation } from "./src/explainer/format.ts";
export { designFor, unpacked } from "./src/explainer/worked.ts";
`);

/** @typedef {{ x: number, y: number, w: number, h: number }} Rect */
/** @typedef {[number, number]} Spot */
/** @typedef {{ key: string, text: string, spots: Spot[], side?: string }} Anchor */

const short = ["Pin", "Spring", "Lower pin", "Bolt", "Plug", "Long pin", "Gear", "Arm", "Cam", "Body", "Key", "Rail"];
const long = ["Connecting rod", "Across the line", "Plug meets the body", "Escape wheel turns", "Stays behind in the body", "The one that goes round", "Shallow cut"];
const measureAt = (/** @type {number} */ font) => (/** @type {string} */ text) => text.length * font * 0.6;
/** @param {number} from */
const seeded = (from) => {
  let at = from;
  return () => {
    at = (Math.imul(at ^ (at >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0;
    return at / 2 ** 32;
  };
};
/** @param {Rect} a @param {Rect} b */
const shared = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
/** @param {Spot} spot @param {Rect} box */
const inside = (spot, box) => spot[0] > box.x && spot[0] < box.x + box.w && spot[1] > box.y && spot[1] < box.y + box.h;
/** @param {Spot} a @param {Spot} b @param {Spot} c @param {Spot} d */
const cross = (a, b, c, d) => {
  const run = (b[0] - a[0]) * (d[1] - c[1]) - (b[1] - a[1]) * (d[0] - c[0]);
  if (Math.abs(run) < 1e-9) return false;
  const along = ((c[0] - a[0]) * (d[1] - c[1]) - (c[1] - a[1]) * (d[0] - c[0])) / run;
  const other = ((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / run;
  return along > 0.001 && along < 0.999 && other > 0.001 && other < 0.999;
};
/** @param {any[]} placed @param {Spot[][]} spots @param {Rect[]} matters @param {{ width: number, height: number }} room */
const wrongWith = (placed, spots, matters, room) => {
  /** @type {Set<string>} */
  const out = new Set();
  placed.forEach((box, k) => {
    if (box.x < 0 || box.y < 0 || box.x + box.w > room.width || box.y + box.h > room.height) out.add("a label is off the picture");
    for (const one of matters) if (shared(box, one) > box.w * box.h * 0.02) out.add("a label covers what matters");
    placed.forEach((other, j) => {
      if (j > k && shared(box, other) > 0.5) out.add("two labels overlap");
      /** @type {Spot[]} */ (spots[k]).forEach((spot, when) => {
        const tie = tieOf(box, spot);
        const theirs = /** @type {Spot} */ (/** @type {Spot[]} */ (spots[j])[when]);
        if (inside(theirs, box)) out.add("a label sits on what one points at");
        if (j === k) return;
        if (j > k && cross(tie, spot, tieOf(other, theirs), theirs)) out.add("two lines cross");
        for (const [a, b] of /** @type {[Spot, Spot][]} */ ([[[other.x, other.y], [other.x + other.w, other.y + other.h]], [[other.x, other.y + other.h], [other.x + other.w, other.y]]])) if (cross(tie, spot, a, b)) out.add("a line goes through another label");
      });
    });
  });
  return [...out];
};
/** @param {() => number} random @param {{ width: number, height: number }} screen @param {number} count @param {readonly string[]} words @param {number} pattern */
const madeUp = (random, screen, count, words, pattern) => {
  const font = fontFor(screen.width, screen.height);
  const upright = screen.height > screen.width;
  const [w, h] = [screen.width * (0.1 + random() * 0.24), screen.height * (0.12 + random() * (upright ? 0.3 : 0.36))];
  const matter = { x: screen.width / 2 - w / 2 + (random() - 0.5) * screen.width * 0.06, y: screen.height / 2 - h / 2 + (random() - 0.5) * screen.height * 0.08, w, h };
  const lineUp = random();
  /** @type {Anchor[]} */
  const anchors = Array.from({ length: count }, (_, k) => {
    const share = (k + 0.5) / count;
    const x = matter.x + w * (pattern === 1 ? share : pattern === 2 ? lineUp : random());
    const y = matter.y + h * (pattern === 1 ? lineUp : pattern === 2 ? share : random());
    const drift = [random() - 0.5, random() - 0.5].map((one) => one * font * 0.6);
    return { key: `label-${k}`, text: /** @type {string} */ (words[Math.floor(random() * words.length)]), spots: [0, 0.5, 1].map((one) => /** @type {Spot} */ ([x + /** @type {number} */ (drift[0]) * one, y + /** @type {number} */ (drift[1]) * one])) };
  });
  return { font, matter, anchors, room: { width: screen.width, height: screen.height, font } };
};

const builtIns = readdirSync(new URL("./explainer/", import.meta.url)).filter((name) => name.endsWith(".json") && !name.endsWith(".kept.json")).map((name) => name.replace(/\.json$/, ""));
/** @type {Promise<Map<string, any>> | null} */
let loading = null;
/** @returns {Promise<Map<string, any>>} */
const filmsMade = () => {
  loading ??= (async () => {
    const films = new Map();
    for (const id of builtIns) {
      const [raw, kept] = [`./explainer/${id}.json`, `./explainer/${id}.kept.json`].map((name) => JSON.parse(source(name)));
      const read = readExplanation(raw);
      assert.equal(read.problem, undefined, id);
      for (const run of read.explanation.runs) assert.ok(unpacked(designFor(read.design, run), kept.runs?.[run.name], run.fine) !== null, `${id}.kept.json is from another version of the film: work '${run.name}' out again`);
      const done = /** @type {any} */ (await check(raw, kept));
      assert.equal(done.problem, undefined, id);
      films.set(id, done.film);
    }
    return films;
  })();
  return loading;
};

test("one to four labels never overlap, cross, leave the picture or cover what matters, on a wide screen and on a phone both ways up, wherever they point", () => {
  const random = seeded(41);
  for (const screen of screens) for (const words of [short, long]) for (let count = 1; count <= 4; count += 1) for (let turn = 0; turn < (count === 4 ? 45 : 90); turn += 1) {
    const { anchors, matter, room, font } = madeUp(random, screen, count, words, turn % 3);
    const placed = layout(anchors, [matter], room, measureAt(font));
    assert.deepEqual(placed.map((/** @type {any} */ one) => one.key), anchors.map((one) => one.key), "every label is there once, in order");
    assert.deepEqual(wrongWith(placed, anchors.map((one) => one.spots), [matter], room), [], `${screen.name}, ${JSON.stringify({ matter, anchors })}`);
  }
});

test("five and six labels manage it too, long ones on a wide screen and short ones on a phone held upright", () => {
  const random = seeded(43);
  for (const screen of screens) for (const count of [5, 6]) {
    const upright = screen.height > screen.width;
    for (let turn = 0; turn < (upright ? (count === 5 ? 9 : 3) : 60); turn += 1) {
      const { anchors, matter, room, font } = madeUp(random, screen, count, upright || turn % 2 === 0 ? short : long, turn % 3);
      const placed = layout(anchors, [matter], room, measureAt(font));
      assert.deepEqual(wrongWith(placed, anchors.map((one) => one.spots), [matter], room), [], `${screen.name}, ${JSON.stringify({ matter, anchors })}`);
    }
  }
});

test("two things that matter are both kept clear, a label goes the side it's asked to, and the same labels always go in the same places", () => {
  const random = seeded(47);
  const screen = screens[0];
  for (let turn = 0; turn < 60; turn += 1) {
    const { anchors, room, font } = madeUp(random, screen, 2, short, 0);
    const matters = anchors.map((one) => ({ x: /** @type {Spot} */ (one.spots[2])[0] - 60, y: /** @type {Spot} */ (one.spots[2])[1] - 40, w: 120, h: 80 }));
    assert.deepEqual(wrongWith(layout(anchors, matters, room, measureAt(font)), anchors.map((one) => one.spots), matters, room), []);
    assert.deepEqual(layout(anchors, matters, room, measureAt(font)), layout(JSON.parse(JSON.stringify(anchors)), matters, room, measureAt(font)));
  }
  for (const side of ["left", "right", "above", "below"]) for (const one of screens) {
    const { matter, room, font } = madeUp(random, one, 1, short, 0);
    const spot = /** @type {Spot} */ ([matter.x + matter.w / 2, matter.y + matter.h / 2]);
    const [placed] = layout([{ key: "a", text: "Pin", spots: [spot, spot, spot], side }], [matter], room, measureAt(font));
    assert.equal(placed.side, side, one.name);
    assert.ok(side === "left" ? placed.x + placed.w <= matter.x : side === "right" ? placed.x >= matter.x + matter.w : side === "above" ? placed.y + placed.h <= matter.y : placed.y >= matter.y + matter.h, `${side} on ${one.name}`);
  }
  assert.deepEqual(layout([], [], { width: 100, height: 100, font: 12 }, measureAt(12)), []);
});

test("a label never sits on top of the very thing it points at, however near the edge that is", () => {
  const random = seeded(59);
  for (const screen of screens) for (let turn = 0; turn < 60; turn += 1) {
    const font = fontFor(screen.width, screen.height);
    const room = { width: screen.width, height: screen.height, font };
    const tall = 0.16 + random() * 0.3;
    const matter = { x: screen.width * 0.2, y: screen.height * (0.5 - tall / 2), w: screen.width * 0.6, h: screen.height * tall };
    const far = random() < 0.5 ? 0.06 + random() * 0.05 : 0.89 + random() * 0.05;
    /** @type {Spot[][]} */
    const spots = [[far, 0.5 + (random() - 0.5) * tall], [0.3 + random() * 0.4, 0.5 + (random() - 0.5) * tall]].map(([x, y]) => Array.from({ length: 3 }, () => /** @type {Spot} */ ([/** @type {number} */ (x) * screen.width, /** @type {number} */ (y) * screen.height])));
    const placed = layout(spots.map((all, k) => ({ key: `label-${k}`, text: k === 0 ? "Plug meets body" : "Pin", spots: all })), [matter], room, measureAt(font));
    assert.deepEqual(wrongWith(placed, spots, [matter], room), [], `${screen.name}, pointing at ${spots.map((one) => one[0]).join(" and ")}`);
  }
});

test("in every moment of every film that comes with the studio, on all three screens, the labels are clear of each other, of the edges and of what they point at, from when they come in until they go", async () => {
  const films = await filmsMade();
  assert.ok(films.size >= 1);
  let looked = 0;
  /** @type {string[]} */
  const found = [];
  for (const [id, film] of films) {
    assert.deepEqual(labelsIn(film), [], id);
    for (const screen of screens) {
      const font = fontFor(screen.width, screen.height);
      const room = { width: screen.width, height: screen.height, font };
      const frame = { aspect: screen.width / screen.height };
      const overlay = createOverlay(film);
      for (const beat of film.beats) {
        const labels = beat.moment.labels ?? [];
        const placed = overlay.placedFor(beat.at, room, measureAt(font));
        assert.equal(placed.length, labels.length);
        if (labels.length === 0) continue;
        const states = Array.from({ length: 9 }, (_, k) => film.at(beat.from + beat.settled + ((beat.seconds - 0.05 - beat.settled) * k) / 8, frame));
        const spots = labels.map((/** @type {any} */ _, /** @type {number} */ k) => states.map((state) => {
          const spot = seen(basisOf(state.pose), state.tags[k].point, frame.aspect);
          return /** @type {Spot} */ ([spot.x * room.width, spot.y * room.height]);
        }));
        const last = states.at(-1);
        const small = [...new Set([...labels.map((/** @type {any} */ one) => one.on), ...(beat.moment.light ?? [])])].map((one) => film.boxAt(last, one)).filter((one) => one !== null).map((one) => rectOn(basisOf(last.pose), one, room.width, room.height)).filter((one) => one.w * one.h < room.width * room.height * 0.04);
        found.push(...wrongWith(placed, spots, small, room).map((one) => `${id}, ${beat.moment.id}, on ${screen.name}: ${one}`));
        for (const one of spots.flat()) assert.ok(one[0] >= 0 && one[0] <= room.width && one[1] >= 0 && one[1] <= room.height, `${id}, ${beat.moment.id}: a label points at something out of the picture on ${screen.name}`);
        looked += 1;
      }
    }
  }
  assert.ok(looked >= 30, `${looked} pictures looked at`);
  assert.deepEqual(found, []);
});

test("a label too long for one line wraps to two of about the same length, and one word stays whole", () => {
  const measure = measureAt(10);
  assert.deepEqual(wrapped("Lower pin", 100, measure), ["Lower pin"]);
  assert.deepEqual(wrapped("Stays behind in the body", 100, measure), ["Stays behind", "in the body"]);
  assert.deepEqual(wrapped("Extraordinarily", 20, measure), ["Extraordinarily"]);
  const [wide] = layout([{ key: "a", text: "Stays behind in the body", spots: [[200, 200], [200, 200], [200, 200]] }], [{ x: 150, y: 150, w: 100, h: 100 }], { width: 412, height: 470, font: 13 }, measureAt(13));
  assert.equal(wide.lines.length, 2);
  assert.equal(wide.lines.join(" "), "Stays behind in the body");
});

/** @param {string} text @param {Rect} box */
const captionDrawn = (text, box) => {
  /** @type {{ text: string, x: number, y: number, size: number }[]} */
  const drawn = [];
  const ctx = { font: "10px x", fillStyle: "", globalAlpha: 1, textAlign: "", textBaseline: "", save() {}, restore() {}, fillRect() {}, measureText: (/** @type {string} */ one) => ({ width: one.length * size() * 0.54 }), fillText: (/** @type {string} */ one, /** @type {number} */ x, /** @type {number} */ y) => drawn.push({ text: one, x, y, size: size() }) };
  const size = () => Number(/([\d.]+)px/.exec(ctx.font)?.[1]);
  paintCaption(ctx, text, box);
  return drawn;
};

test("a caption is at most two lines, inside its strip, big enough to read, and says every word", () => {
  const random = seeded(53);
  const words = ["a", "pin", "the", "lid,", "spring;", "sideways", "ninety-nine", "it's", "stops.", "why?", "Then", "extraordinarily", "and"];
  const texts = [...Array.from({ length: 120 }, () => {
    let text = "";
    while (text.length < 60 + random() * 200) text += `${text === "" ? "" : " "}${words[Math.floor(random() * words.length)]}`;
    return text.slice(0, 280).trim();
  }), ...builtIns.flatMap((id) => JSON.parse(source(`./explainer/${id}.json`)).moments.map((/** @type {any} */ one) => one.say))].flatMap((text) => captions(text).map((/** @type {string} */ one) => one.trim()));
  assert.ok(texts.length > 200);
  for (const box of [{ x: 0, y: 944, w: 1920, h: 136 }, { x: 0, y: 629, w: 1280, h: 91 }, { x: 0, y: 470, w: 720, h: 136 }]) for (const text of texts) {
    const lines = captionDrawn(text, box);
    assert.ok(lines.length === 1 || lines.length === 2, `${lines.length} lines: ${text}`);
    assert.equal(lines.map((one) => one.text).join(" "), text);
    for (const one of lines) {
      assert.ok(one.text.length * one.size * 0.54 <= box.w * 0.95, `'${one.text}' is wider than its strip`);
      assert.ok(one.size > box.h * (box.w < 1000 ? 0.15 : 0.2), `'${one.text}' is drawn at ${one.size}`);
      assert.ok(one.y - one.size / 2 >= box.y && one.y + one.size / 2 <= box.y + box.h);
    }
  }
  const longest = twoLines("x".repeat(20) + " " + "y".repeat(captionMost - 21), 400, measureAt(10));
  assert.deepEqual(longest.map((/** @type {string} */ one) => one[0]), ["x", "y"]);
  assert.deepEqual([captionDrawn("", { x: 0, y: 0, w: 100, h: 20 }), twoLines("One line", 400, measureAt(10))], [[], ["One line"]]);
});

test("words on their way keep inside the picture at either end, and are left alone when they go right out of it", async () => {
  const film = [...(await filmsMade()).values()][0];
  const room = { width: 412, height: 470, font: 13 };
  const drawn = (/** @type {number} */ x) => {
    /** @type {any[]} */
    const boxes = [];
    const nothing = () => {};
    const ctx = /** @type {any} */ (new Proxy({ measureText: (/** @type {string} */ text) => ({ width: text.length * 8 }), roundRect: (/** @type {number[]} */ ...box) => boxes.push(box) }, { get: (target, key) => /** @type {any} */ (target)[key] ?? nothing, set: () => true }));
    const state = film.at(0, { aspect: room.width / room.height });
    const basis = basisOf(state.pose);
    const away = 400;
    const across = ((x / room.width) * 2 - 1) * (room.width / room.height) * Math.tan((13 * Math.PI) / 180) * away;
    const point = basis.eye.map((/** @type {number} */ one, /** @type {number} */ k) => one + basis.forward[k] * away + basis.right[k] * across);
    const trail = { id: "told", name: "Example", kind: "words", text: "Example words", through: [point, point.map((/** @type {number} */ one) => one + 0.001)] };
    createOverlay({ ...film, explanation: { ...film.explanation, trails: [trail] } }).paint(ctx, { ...state, tags: [], pointers: [], drawings: [], travels: [{ id: "told", shown: 1, at: 0, share: 1 }] }, room);
    return boxes[0];
  };
  for (const [x, name] of /** @type {[number, string][]} */ ([[4, "left"], [408, "right"], [200, "middle"]])) {
    const [left, , wide] = drawn(x);
    assert.ok(left >= 0 && left + wide <= room.width, `${name}: ${left} to ${left + wide}`);
    if (name === "middle") assert.ok(Math.abs(left + wide / 2 - 200) < 1.5);
  }
  const [left, , wide] = drawn(-300);
  assert.ok(Math.abs(left + wide / 2 + 300) < 2, "words that haven't come in yet don't wait at the edge");
});

test("an arrow is yellow, green when it's right and red when it's wrong", async () => {
  const film = [...(await filmsMade()).values()][0];
  const state = film.at(0, { aspect: 2 });
  const inkOf = (/** @type {string} */ tone) => {
    /** @type {string[]} */
    const inks = [];
    const ctx = /** @type {any} */ (new Proxy({ measureText: () => ({ width: 10 }) }, { get: (target, key) => /** @type {any} */ (target)[key] ?? (() => {}), set: (_target, key, value) => (key === "fillStyle" && inks.push(value), true) }));
    createOverlay(film).paint(ctx, { ...state, tags: [], drawings: [], travels: [], pointers: [{ key: "a", path: [[0, 0, 0], [10, 0, 0]], shown: 1, tone }] }, { width: 800, height: 400, font: 13 });
    return inks.at(-1);
  };
  assert.equal(new Set(["plain", "good", "bad"].map(inkOf)).size, 3);
  assert.match(String(inkOf("bad")), /^rgb\(255/);
});
