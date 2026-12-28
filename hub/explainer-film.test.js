// @ts-check
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import test from "node:test";
import { check } from "./explainer-check.mjs";
import { bundledText, part, source } from "./forge-rig.js";

const { readExplanation, makeFilm, captions, captionMost, guessSeconds, lead, tail, smooth, basisOf, emptyDesign, designFor, unpacked } = await bundledText(`
export { readExplanation } from "./src/explainer/format.ts";
export { guessSeconds, lead, tail } from "./src/explainer/format.ts";
export { designFor, unpacked } from "./src/explainer/worked.ts";
export { makeFilm, captions, captionMost, smooth } from "./src/explainer/film.ts";
export { basisOf } from "./src/explainer/lens.ts";
export { emptyDesign } from "./src/forge/model.ts";
`);

const wide = { aspect: 2 };
const swingLimit = 34;

/** @param {number} from */
const seeded = (from) => {
  let at = from;
  return () => {
    at = (Math.imul(at ^ (at >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0;
    return at / 2 ** 32;
  };
};
const slide = (/** @type {string} */ id, /** @type {string} */ partId, /** @type {string | null} */ on, more = {}) => ({ id, part: partId, on, kind: "slide", at: [0, 0, 0], axis: "x", min: null, max: null, spring: "none", free: false, ...more });

const design = {
  ...emptyDesign(),
  parts: [part("base", { kind: "box", size: [60, 40, 10] }), part("tray", { kind: "box", size: [20, 20, 6] }, [-15, 0, 10]), part("lid", { kind: "box", size: [60, 40, 4] }, [0, 0, 16]), part("knob", { kind: "box", size: [6, 6, 6] }, [0, 0, 20])],
  joints: [slide("tray-slide", "tray", "base"), slide("knob-turn", "knob", "lid", { kind: "turn", axis: "z" })],
  drive: [{ joint: "tray-slide", by: "hand", from: 0, to: 30, rpm: 10 }, { joint: "knob-turn", by: "hand", from: 0, to: 90, rpm: 10 }],
};
const other = { kind: "box", size: [20, 20, 3] };
const runs = [{ name: "own" }, { name: "stuck", ops: [{ op: "shape", id: "tray", shape: other }] }];
/** @type {Record<string, any>} */
const worked = {
  own: { joints: ["tray-slide", "knob-turn"], progress: [0, 0.5, 1, 2], frames: [[0, 0], [15, 0], [30, 0], [30, 90]], stop: null },
  stuck: { joints: ["tray-slide", "knob-turn"], progress: [0, 1, 1.4], frames: [[0, 0], [30, 0], [30, 36]], stop: { at: 1.4, a: "knob", b: "lid", say: "It stops here: Example knob hits Example lid." } },
};
/** @type {any} */
const everything = {
  v: 1,
  name: "How an example tray moves",
  from: { design },
  coils: [{ id: "coil", name: "Example spring", from: { part: "base", at: [-20, 0, 10] }, to: { part: "tray", at: [-15, 0, 12] }, r: 2, wire: 0.4, turns: 6 }],
  marks: [{ id: "edge", name: "the edge", kind: "line", from: [-30, 0, 16], to: [30, 0, 16] }],
  trails: [{ id: "told", name: "Example words", kind: "words", through: [[0, 0, 0], [0, 0, 30], [10, 0, 40]], text: "Example" }],
  faces: [{ id: "front", part: "base", side: "y-" }],
  runs,
  moments: [
    { id: "real", title: "A box", say: "This is a box with a tray in it. The lid sits on top, and the knob holds it down.", look: "real", view: { on: ["everything"], from: [-60, 20] }, run: { name: "own", to: 0 }, faces: { front: "clock" } },
    { id: "cut", title: "Inside", say: "Cut it down the middle and there's the tray.", look: "technical", view: { on: ["everything"], from: [-80, 14] }, cut: { across: "y", at: 0, keep: "more", whole: ["tray"] }, light: ["tray"], labels: [{ on: "tray", text: "Tray", say: "the tray" }] },
    { id: "moves", title: "It slides", say: "The tray slides along, all the way to the other end of the box.", look: "technical", view: { on: ["everything"], from: [-80, 14] }, cut: { across: "y", at: 0, keep: "more", whole: ["tray"] }, run: { name: "own", to: 1 }, marks: ["edge"], trails: ["told"] },
    { id: "apart", title: "In pieces", say: "Off comes the knob, then the lid, then the tray.", look: "technical", view: { on: ["everything"], from: [-50, 24] }, apart: [{ parts: ["knob"], by: [0, 0, 60] }, { parts: ["lid"], by: [0, 0, 36] }, { parts: ["tray"], by: [0, 0, 16] }], glass: ["base"] },
    { id: "names", title: "Still in pieces", say: "The knob is the small one.", look: "technical", view: { on: ["knob"], from: [-44, 26] }, apart: [{ parts: ["knob"], by: [0, 0, 60] }, { parts: ["lid"], by: [0, 0, 36] }, { parts: ["tray"], by: [0, 0, 16] }], labels: [{ on: "knob", text: "Knob", say: "small one" }], hide: ["base"] },
    { id: "back", title: "Together", say: "And back it all goes.", look: "technical", view: { on: ["everything"], from: [-50, 24] } },
    { id: "wrong", title: "The wrong tray", say: "Now a tray that's too thin. Turn the knob, and it sticks part of the way.", look: "technical", view: { on: ["everything"], from: [-50, 24] }, run: { name: "stuck", from: 0, to: 2 }, arrows: [{ on: "knob", turn: { about: "z", by: 70, r: 6 }, say: "turn the knob" }], faces: { front: "off" } },
    { id: "still", title: "Stuck", say: "It goes no further.", look: "technical", view: { on: ["knob", "lid"], from: [-40, 30] } },
    { id: "right", title: "The right one", say: "The right tray again, from the start.", look: "real", view: { on: ["everything"], from: [-60, 20] }, run: { name: "own", from: 0, to: 2 } },
  ],
};
/** @param {number} [at] @param {any} [more] @returns {any} */
const plain = (at = 0, more = {}) => ({ id: `m-${at}`, title: `Moment ${at}`, say: "", look: "technical", view: { on: ["everything"], from: [-60, 20] }, ...more });
/** @param {any} file @param {Record<string, number>} [voice] @param {Record<string, any>} [came] @returns {any} */
const filmOf = (file, voice = {}, came = worked) => {
  const read = readExplanation(JSON.parse(JSON.stringify(file)));
  assert.equal(read.problem, undefined);
  const boxOfShape = (/** @type {string | null} */ run, /** @type {string} */ id) => {
    const [x, y, z] = run !== null && id === "tray" ? other.size : read.design.parts.find((/** @type {any} */ one) => one.id === id).shape.size;
    return { min: [-x / 2, -y / 2, 0], max: [x / 2, y / 2, z] };
  };
  return makeFilm({ explanation: read.explanation, design: read.design, worked: (/** @type {string} */ name) => came[name] ?? null, boxOfShape, voice });
};
/** @param {any[]} moments @param {any} [more] */
const filmWith = (moments, more = {}) => filmOf({ v: 1, name: "Example", from: { design }, runs, moments, ...more });
/** @param {any} state @param {string} id */
const placeOf = (state, id) => state.parts.find((/** @type {any} */ one) => one.id === id).pose.slice(12, 15);
/** @param {any} film @param {any} beat @param {number} [count] */
const through = (film, beat, count = 200) => Array.from({ length: count + 1 }, (_, k) => film.at(beat.from + (Math.min(beat.seconds, beat.seconds - 1e-6) * k) / count, wide));
/** @param {any} film @param {number} time */
const cameraAt = (film, time) => {
  const { pose } = film.at(time, wide);
  return { ...basisOf(pose), dist: pose.dist, target: pose.target };
};
/** @param {number[]} a @param {number[]} b */
const between = (a, b) => (Math.acos(Math.max(-1, Math.min(1, a.reduce((sum, one, k) => sum + one * /** @type {number} */ (b[k]), 0)))) * 180) / Math.PI;
/** @param {any} film @param {number} [from] @param {number} [to] */
const swingsOf = (film, from = 0, to = film.total) => {
  const out = { fastest: 0, rolls: 0, slides: 0, zooms: 0, jolt: 0, at: 0 };
  let last = cameraAt(film, from);
  let speed = 0;
  for (let frame = 1; from + frame / 60 <= to; frame += 1) {
    const now = cameraAt(film, from + frame / 60);
    const turn = between(last.forward, now.forward) * 60;
    if (turn > out.fastest) [out.fastest, out.at] = [turn, from + frame / 60];
    out.rolls = Math.max(out.rolls, between(last.right, now.right) * 60);
    out.slides = Math.max(out.slides, (Math.hypot(...now.target.map((/** @type {number} */ one, /** @type {number} */ k) => one - last.target[k])) / now.dist) * 60);
    out.zooms = Math.max(out.zooms, Math.abs(Math.log(now.dist / last.dist)) * 60);
    if (frame > 1) out.jolt = Math.max(out.jolt, Math.abs(turn - speed));
    speed = turn;
    last = now;
  }
  return out;
};

const builtIns = readdirSync(new URL("./explainer/", import.meta.url)).filter((name) => name.endsWith(".json") && !name.endsWith(".kept.json")).map((name) => name.replace(/\.json$/, ""));
/** @type {Map<string, Promise<any>>} */
const made = new Map();
/** @param {string} id @returns {Promise<any>} */
const builtIn = (id) => {
  const known = made.get(id) ?? (async () => {
    const raw = JSON.parse(source(`./explainer/${id}.json`));
    const kept = JSON.parse(source(`./explainer/${id}.kept.json`));
    const read = readExplanation(raw);
    assert.equal(read.problem, undefined, id);
    for (const run of read.explanation.runs) assert.ok(unpacked(designFor(read.design, run), kept.runs?.[run.name], run.fine) !== null, `${id}.kept.json is from another version of the film: work '${run.name}' out again`);
    const done = await check(raw, kept);
    assert.equal(/** @type {any} */ (done).problem, undefined);
    return /** @type {any} */ (done).film;
  })();
  made.set(id, known);
  return known;
};

test("the same file at the same second is always the same picture, whatever was asked for before: a new film each time, forwards, backwards, in any order and on any screen", () => {
  const film = filmOf(everything);
  const times = Array.from({ length: 121 }, (_, k) => (film.total * k) / 120);
  const frames = times.map((time) => filmOf(everything).at(time, wide));
  assert.deepEqual(times.map((time) => film.at(time, wide)), frames, "forwards");
  assert.deepEqual([...times].reverse().map((time) => film.at(time, wide)).reverse(), frames, "backwards");
  const random = seeded(11);
  const order = times.map((_, at) => ({ at, by: random() })).sort((a, b) => a.by - b.by);
  for (const { at, by } of order) {
    const [when, screen] = [by * film.total, { aspect: 0.6 + (at % 5) / 3 }];
    assert.deepEqual(film.at(when, screen), filmOf(everything).at(when, screen), `at ${when} s on a screen ${screen.aspect} wide for its height`);
    film.restPose(Math.floor(by * film.beats.length), { aspect: 1 + by });
    assert.deepEqual(film.at(times[at], wide), frames[at], `at ${times[at]} s, after others`);
  }
  assert.deepEqual([film.at(-5, wide), film.at(film.total + 60, wide)], [film.at(0, wide), film.at(film.total, wide)], "and it holds its first and last picture outside its own time");
  assert.doesNotMatch(source("./src/explainer/film.ts") + source("./src/explainer/lens.ts") + source("./src/explainer/spots.ts"), /Math\.random|Date\.|performance\.|new Date/);
});

test("every moment lasts at least as long as its words, its own seconds and its camera move, and they follow on with no gap", () => {
  const random = seeded(5);
  const words = "the pin goes up and down in its own little hole while a key slides past. Then it stops, and so do you".split(" ");
  const moments = Array.from({ length: 40 }, (_, at) => plain(at, { say: Array.from({ length: Math.floor(random() * 45) }, () => words[Math.floor(random() * words.length)]).join(" ").slice(0, 280).trim(), view: { on: ["everything"], from: [random() * 360 - 180, random() * 60] }, ...(random() < 0.4 ? { seconds: 2 + Math.round(random() * 100) / 10 } : {}) }));
  for (const film of [filmWith(moments), filmOf(everything)]) {
    let clock = 0;
    for (const beat of film.beats) {
      assert.ok(Math.abs(beat.from - clock) < 1e-9, beat.moment.id);
      assert.ok(beat.seconds >= 2 && beat.seconds >= (beat.moment.seconds ?? 0), beat.moment.id);
      if (beat.moment.say !== "") assert.ok(beat.seconds + 1e-3 >= lead + guessSeconds(beat.moment.say) + tail, `${beat.moment.id}: ${beat.seconds} s`);
      assert.ok(beat.settled <= beat.seconds && beat.act[0] >= 0 && beat.act[1] <= beat.seconds, beat.moment.id);
      for (const line of beat.lines) assert.ok(line.from >= beat.from && line.to <= beat.from + beat.seconds, "the last word is said before the moment ends");
      clock += beat.seconds;
    }
    assert.ok(Math.abs(film.total - clock) < 1e-2);
  }
  assert.ok(guessSeconds("One. Two. Three. Four.") > guessSeconds("One two three four now"), "a full stop is a breath");
  assert.equal(guessSeconds(""), 0);
});

test("the captions put back together are exactly what's said, in order, each short enough to read and none cut inside a word", () => {
  const random = seeded(3);
  const words = ["a", "pin", "the lid,", "spring;", "sideways", "ninety-nine", "it's", "“quoted”", "stops.", "why?", "Then", "extraordinarily", "ten", "mm", "Never!", "and"];
  const texts = [...Array.from({ length: 600 }, () => {
    let text = "";
    const long = random() * 280;
    while (text.length < long) text += `${text === "" ? "" : " "}${words[Math.floor(random() * words.length)]}`;
    return text.slice(0, 280).trim();
  }), ...everything.moments.map((/** @type {any} */ one) => one.say), "x".repeat(280), ""];
  for (const text of texts) {
    const all = captions(text);
    assert.equal(all.join(""), text);
    for (const one of all) assert.ok(one.trim().length <= captionMost && one.trim() !== "", one);
    if (text.includes(" ")) for (const one of all.slice(0, -1)) assert.match(one, / $/, `'${one}' ends between words`);
  }
  assert.deepEqual(captions("Here is the first sentence, which is quite a long one. Here is the second, and it's long too, all the way."), ["Here is the first sentence, which is quite a long one. ", "Here is the second, and it's long too, all the way."]);
  const short = ["Two gears. One is small.", "Slide it in. Turn it. It opens."];
  for (const text of short) assert.deepEqual(captions(text), [text], "short sentences share a caption");
  const film = filmOf(everything);
  for (const beat of film.beats) {
    assert.equal(beat.lines.map((/** @type {any} */ line) => line.text).join(" "), beat.moment.say);
    for (const line of beat.lines) assert.equal(film.at((line.from + line.to) / 2, wide).line.text, line.text);
  }
});

test("a caption never ends in the middle of a number with a point in it", () => {
  for (const text of ["The pin is 10.5 millimetres long, which is about as long as the nail on your smallest finger.", "Version 1.2 is the one to use, and it's the only one that fits this example."]) {
    const all = captions(text);
    assert.equal(all.join(""), text);
    for (const one of all.slice(0, -1)) assert.match(one, / $/, `'${one}' is cut inside a number`);
  }
});

test("told how long each line takes to say, the timing follows it, and a line it isn't told about is still guessed", () => {
  const voice = { real: 9.5, moves: 1.2, wrong: 12 };
  const guessed = filmOf(everything);
  const spoken = filmOf(everything, voice);
  spoken.beats.forEach((/** @type {any} */ beat, /** @type {number} */ at) => {
    const given = /** @type {Record<string, number>} */ (voice)[beat.moment.id];
    assert.equal(beat.spoken, given ?? guessed.beats[at].spoken, beat.moment.id);
    assert.ok(beat.seconds + 1e-3 >= lead + beat.spoken + tail, beat.moment.id);
    const [first, last] = [beat.lines[0], beat.lines.at(-1)];
    assert.ok(Math.abs(first.from - (beat.from + lead)) < 1e-9 && Math.abs(last.to - (beat.from + lead + beat.spoken)) < 1e-9, "the captions run from the first word to the last");
  });
  assert.ok(spoken.beats[0].seconds > guessed.beats[0].seconds);
  assert.ok(Math.abs(spoken.beats[0].seconds - (lead + 9.5 + tail)) < 1e-3, "and it doesn't wait about after them");
  const label = (/** @type {number} */ seconds) => {
    const film = filmOf({ ...everything, moments: [plain(0, { say: "One two three four five six and then the tray", labels: [{ on: "tray", text: "Tray", say: "the tray" }] })] }, { "m-0": seconds });
    return through(film, film.beats[0], 1000).findIndex((state) => state.tags[0].shown > 0.5) * (film.beats[0].seconds / 1000);
  };
  assert.ok(Math.abs(label(8) - label(4) - 4 * ((label(4) - lead + 0.03) / 4)) < 0.15, `a label waits longer when the line is slower: ${label(4)} and ${label(8)}`);
});

test("the camera moves smoothly from the first second to the last, and never swings faster than is easy to watch, in every film that comes with the studio", async () => {
  const film = filmOf(everything);
  /** @type {[string, any][]} */
  const films = [["the made-up one", film]];
  for (const id of builtIns) films.push([id, await builtIn(id)]);
  for (const [name, one] of films) {
    const found = swingsOf(one);
    assert.ok(found.fastest <= swingLimit, `${name} swings at ${found.fastest.toFixed(1)} degrees a second at ${found.at.toFixed(1)} s`);
    assert.ok(found.jolt < 4, `${name}: the most it speeds up between two frames is ${found.jolt.toFixed(2)} degrees a second`);
    assert.ok(found.slides < 1 && found.zooms < 1.6, `${name} slides at ${found.slides.toFixed(2)} of its distance a second and zooms at ${found.zooms.toFixed(2)}`);
  }
});

test("however far apart two moments look from, the move between them is given long enough: from the side to nearly overhead, half way round, and close up", () => {
  const random = seeded(23);
  /** @type {[number, number][][]} */
  const pairs = [[[-90, 20], [90, 20]], [[0, 0], [10, 60]], [[-90, 60], [90, 60]], [[0, -10], [179, 88]], ...Array.from({ length: 40 }, () => /** @type {[number, number][]} */ ([[random() * 360 - 180, random() * 80], [random() * 360 - 180, random() * 80]]))];
  const fast = pairs.map(([from, to]) => {
    const film = filmWith([plain(0, { view: { on: ["everything"], from } }), plain(1, { view: { on: ["everything"], from: to } })]);
    return { from, to, speed: Math.round(swingsOf(film).fastest) };
  }).filter((one) => one.speed > swingLimit);
  assert.deepEqual(fast.slice(0, 4), [], `${fast.length} of ${pairs.length} swing faster than ${swingLimit} degrees a second`);
});

test("seen from nearly overhead, going round doesn't spin the whole picture at once", () => {
  const film = filmWith([plain(0, { view: { on: ["everything"], from: [-90, 86] } }), plain(1, { view: { on: ["everything"], from: [80, 86] } })]);
  const { rolls } = swingsOf(film);
  assert.ok(rolls <= swingLimit * 2, `the picture spins at ${Math.round(rolls)} degrees a second`);
});

test("the camera goes round the short way", () => {
  const film = filmWith([plain(0, { view: { on: ["everything"], from: [-170, 20] } }), plain(1, { view: { on: ["everything"], from: [170, 20] } })]);
  for (const state of through(film, film.beats[1])) assert.ok(Math.cos((state.pose.yaw * Math.PI) / 180) < -0.9, `${state.pose.yaw}`);
});

test("a cut sweeps in from outside everything and goes back out the same way, never jumping", () => {
  const cut = { across: "y", at: 3, keep: "more", whole: ["tray"] };
  for (const [keep, axis, across] of /** @type {["more" | "less", 0 | 1 | 2, "x" | "y" | "z"][]} */ ([["more", 1, "y"], ["less", 1, "y"], ["more", 0, "x"], ["less", 2, "z"]])) {
    const film = filmWith([plain(0), plain(1, { cut: { ...cut, keep, across }, seconds: 6 }), plain(2, { cut: { ...cut, keep, across } }), plain(3, { seconds: 6 }), plain(4)]);
    const way = keep === "more" ? 1 : -1;
    const box = film.boundsAt(1);
    const outside = way === 1 ? box.min[axis] : box.max[axis];
    const into = through(film, film.beats[1], 400).map((state) => state.slice);
    assert.equal(into[0], null, "nothing is cut as the moment starts");
    const first = into.find((one) => one !== null);
    assert.ok((outside - first.at) * way >= -0.2, `it starts at ${first.at}, outside ${outside}`);
    const places = into.filter((one) => one !== null).map((one) => one.at);
    places.forEach((one, k) => assert.ok(k === 0 || (one - places[k - 1]) * way >= -1e-9, "one way only"));
    assert.equal(places.at(-1), 3);
    for (const state of through(film, film.beats[2])) assert.equal(state.slice.at, 3, "it stays while the next moment has it too");
    const out = through(film, film.beats[3], 400).map((state) => state.slice);
    assert.ok(Math.abs(out[0].at - 3) < 1e-9 && out.at(-1) === null);
    const leaving = out.filter((one) => one !== null).map((one) => one.at);
    leaving.forEach((one, k) => assert.ok(k === 0 || (one - leaving[k - 1]) * way <= 1e-9, "and back the way it came"));
    assert.ok((outside - /** @type {number} */ (leaving.at(-1))) * way >= -0.2, "until nothing is cut");
    for (const list of [places, leaving]) list.forEach((one, k) => assert.ok(k === 0 || Math.abs(one - /** @type {number} */ (list[k - 1])) < 3, "with no jump"));
    assert.deepEqual([...first.whole], ["tray"]);
  }
});

test("a cut that changes direction goes all the way out before the new one comes in, and one with a start of its own begins there", () => {
  const film = filmWith([plain(0, { cut: { across: "y", at: 0, keep: "more" } }), plain(1, { cut: { across: "x", at: 5, keep: "less" }, seconds: 6 }), plain(2, { cut: { across: "x", at: 5, keep: "less", from: 25 }, seconds: 6 })]);
  const box = film.boundsAt(1);
  const states = through(film, film.beats[1], 600).map((state) => state.slice);
  const change = states.findIndex((one) => one.axis === 0);
  assert.ok(states[change - 1].at < box.min[1] + 0.3 && states[change].at > box.max[0] - 0.3, `out at ${states[change - 1].at} and in at ${states[change].at}`);
  assert.equal(film.at(film.beats[2].from + 0.01, wide).slice.at, 25);
  assert.equal(film.at(film.beats[2].from + 5.9, wide).slice.at, 5);
});

test("when one cut gives way to another the camera gets clear first: the old one holds its place, and the new one's there before the camera stops", () => {
  const along = { across: "y", at: 0, keep: "more", whole: ["tray"] };
  const film = filmWith([plain(0, { cut: along }), plain(1, { cut: { ...along, across: "x", at: 5 }, view: { on: ["everything"], from: [40, 20] }, seconds: 9 })]);
  const { from, settled } = film.beats[1];
  const sliceAt = (/** @type {number} */ share) => film.at(from + settled * share, wide).slice;
  for (const share of [0.05, 0.3]) assert.deepEqual([sliceAt(share).axis, Math.round(sliceAt(share).at * 100)], [1, 0], `${share} of the way`);
  assert.deepEqual([sliceAt(0.82).axis, sliceAt(0.82).at], [0, 5]);
});

test("a cut that comes in while things are still apart starts outside the parts where they are then, so nothing vanishes at once", () => {
  const film = filmWith([plain(0, { apart: [{ parts: ["knob"], by: [0, 0, 90] }, { parts: ["lid"], by: [0, 0, 50] }] }), plain(1, { cut: { across: "z", at: 13, keep: "less" }, seconds: 8 })]);
  const beat = film.beats[1];
  const states = through(film, beat, 400);
  const first = states.find((state) => state.slice !== null);
  const tops = first.parts.map((/** @type {any} */ one) => [one.id, one.pose[14]]);
  for (const [id, z] of tops) assert.ok(z < first.slice.at, `${id} is at ${z} when the cut comes in at ${first.slice.at.toFixed(1)}`);
});

test("things come apart one after another in the order they're written, and go back in the opposite order", () => {
  const film = filmOf(everything);
  const orderIn = (/** @type {string} */ id) => {
    const beat = film.beats.find((/** @type {any} */ one) => one.moment.id === id);
    const states = through(film, beat, 600);
    return ["knob", "lid", "tray"].map((one) => {
      const start = placeOf(states[0], one);
      const end = placeOf(states.at(-1), one);
      return { one, first: states.findIndex((state) => Math.abs(placeOf(state, one)[2] - start[2]) > 0.01), done: states.findIndex((state) => Math.abs(placeOf(state, one)[2] - end[2]) < 0.01), by: end[2] - start[2] };
    });
  };
  const apart = orderIn("apart");
  assert.deepEqual([...apart].sort((a, b) => a.first - b.first).map((one) => one.one), ["knob", "lid", "tray"]);
  assert.deepEqual([...apart].sort((a, b) => a.done - b.done).map((one) => one.one), ["knob", "lid", "tray"]);
  assert.deepEqual(apart.map((one) => Math.round(one.by)), [60, 36, 16]);
  for (const one of orderIn("names")) assert.deepEqual([one.first, one.by], [-1, 0], `${one.one} waits where it is while the next moment has it apart too`);
  const back = orderIn("back");
  assert.deepEqual([...back].sort((a, b) => a.first - b.first).map((one) => one.one), ["tray", "lid", "knob"]);
  assert.deepEqual(back.map((one) => Math.round(one.by)), [-60, -36, -16]);
  const twice = filmWith([plain(0), plain(1, { apart: [{ parts: ["lid", "knob"], by: [0, 0, 30] }, { parts: ["knob"], by: [0, 0, 20] }] }), plain(2)]);
  const height = (/** @type {number} */ time, /** @type {string} */ id) => placeOf(twice.at(time, wide), id)[2];
  assert.deepEqual([height(twice.beats[2].from, "lid"), height(twice.beats[2].from, "knob"), height(twice.total, "lid"), height(twice.total, "knob")], [46, 70, 16, 20], "a part in two steps goes by both, and comes all the way back");
});

test("a part that moves in two steps, one after the other, goes smoothly from the first into the second", () => {
  const film = filmWith([plain(0), plain(1, { apart: [{ parts: ["lid", "knob"], by: [0, 0, 30] }, { parts: ["knob"], by: [0, 0, 20] }] }), plain(2)]);
  /** @type {string[]} */
  const jumps = [];
  for (const id of ["lid", "knob"]) {
    const height = (/** @type {number} */ time) => placeOf(film.at(time, wide), id)[2];
    let speed = 0;
    for (let time = 1 / 60; time <= film.total; time += 1 / 60) {
      const now = (height(time) - height(time - 1 / 60)) * 60;
      if (Math.abs(now - speed) > 60) jumps.push(`${id} goes from ${speed.toFixed(0)} to ${now.toFixed(0)} mm a second at ${time.toFixed(2)} s`);
      speed = now;
    }
  }
  assert.deepEqual(jumps, []);
});

test("a label comes in as its own words are said, not before, and is there until its moment ends", () => {
  const say = "First the base, which holds it all. After that comes the lid, and at the very end the little knob.";
  const film = filmWith([plain(0), plain(1, { say, labels: [{ on: "base", text: "Base", say: "the base" }, { on: "lid", text: "Lid", say: "the lid" }, { on: "knob", text: "Knob" }] })]);
  const beat = film.beats[1];
  const states = through(film, beat, 2000);
  const lead4 = (/** @type {string} */ words) => (say.indexOf(words) / say.length) * beat.spoken + lead;
  beat.moment.labels.forEach((/** @type {any} */ label, /** @type {number} */ at) => {
    const heard = lead4(label.say ?? label.text.toLowerCase());
    const comes = (states.findIndex((state) => state.tags[at].shown > 0.5) / 2000) * beat.seconds;
    assert.ok(Math.abs(comes - heard) < 0.6, `'${label.text}' comes in at ${comes.toFixed(2)} s and is said at about ${heard.toFixed(2)} s`);
    assert.ok(states.every((state, k) => k === 0 || (k / 2000) * beat.seconds > beat.seconds - 0.25 || state.tags[at].shown >= states[k - 1].tags[at].shown), `'${label.text}' only ever comes in`);
    assert.ok(film.at(beat.from + beat.seconds - 0.3, wide).tags[at].shown === 1);
    assert.ok(film.at(beat.from + beat.seconds - 0.001, wide).tags[at].shown < 0.02, "and is gone before the next one");
  });
  const order = beat.moment.labels.map((/** @type {any} */ _, /** @type {number} */ at) => states.findIndex((state) => state.tags[at].shown > 0.5));
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  const kept = filmWith([plain(0, { labels: [{ on: "lid", text: "Lid" }] }), plain(1, { labels: [{ on: "lid", text: "Lid" }] })]);
  assert.deepEqual([kept.at(kept.beats[1].from - 0.01, wide).tags[0].shown, kept.at(kept.beats[1].from + 0.01, wide).tags[0].shown], [1, 1], "one that's in the next moment too doesn't blink");
});

test("a label waits for its word itself, not for the same letters inside an earlier one", () => {
  const film = filmWith([plain(0, { say: "The monkey in this film has nothing to do with it, and neither has the turkey. This is the key.", labels: [{ on: "knob", text: "Key", say: "key" }] })]);
  const beat = film.beats[0];
  const comes = (through(film, beat, 1000).findIndex((state) => state.tags[0].shown > 0.5) / 1000) * beat.seconds;
  assert.ok(comes > beat.seconds * 0.7, `it comes in at ${comes.toFixed(1)} s of ${beat.seconds}, as the monkey is mentioned`);
});

test("the look changes only at the start of a moment that changes it, one way, all the way, and holds still in between", async () => {
  const films = [filmOf(everything), ...(await Promise.all(builtIns.map(builtIn)))];
  for (const film of films) film.beats.forEach((/** @type {any} */ beat, /** @type {number} */ at) => {
    const want = beat.moment.look === "technical" ? 1 : 0;
    const was = at === 0 ? want : film.beats[at - 1].moment.look === "technical" ? 1 : 0;
    let last = -1;
    for (const state of through(film, beat, 60)) {
      assert.deepEqual([state.look.from, state.look.to], [was, want], beat.moment.id);
      if (was === want) assert.equal(state.look.swept, 1);
      assert.ok(state.look.swept >= last, `${beat.moment.id} goes back on itself`);
      last = state.look.swept;
    }
    assert.equal(last, 1, `${beat.moment.id} gets all the way there`);
    if (was !== want) assert.equal(film.at(beat.from, wide).look.swept, 0);
  });
});

test("a run stopped by something in the way stays where it stopped, for the rest of its moment and the ones after it", () => {
  const film = filmOf(everything);
  const [stuck, after] = ["wrong", "still"].map((id) => film.beats.find((/** @type {any} */ one) => one.moment.id === id));
  assert.deepEqual([stuck.moment.run.to, stuck.run.to, stuck.run.reach], [2, 1.4, 1.4]);
  const turn = (/** @type {any} */ state) => (Math.atan2(state.parts.find((/** @type {any} */ one) => one.id === "knob").pose[1], state.parts.find((/** @type {any} */ one) => one.id === "knob").pose[0]) * 180) / Math.PI;
  const turns = through(film, stuck).map(turn);
  turns.forEach((one, k) => assert.ok(one <= 36 + 1e-9 && (k === 0 || one >= /** @type {number} */ (turns[k - 1]) - 1e-9), `it goes to ${one}`));
  assert.ok(Math.abs(/** @type {number} */ (turns.at(-1)) - 36) < 1e-9);
  for (const state of through(film, after)) assert.ok(Math.abs(turn(state) - 36) < 1e-9);
  const further = filmWith([plain(0, { run: { name: "stuck", to: 2 } }), plain(1, { run: { name: "stuck", from: 1.8, to: 2 } }), plain(2, { run: { name: "stuck", to: 0 } })]);
  assert.deepEqual(further.beats.map((/** @type {any} */ one) => [one.run.from, one.run.to]), [[0, 1.4], [1.4, 1.4], [1.4, 0]]);
});

test("a machine carries on from where it was, and does its moves in the share of the moment it's given", () => {
  const film = filmWith([plain(0, { run: { name: "own", to: 1 } }), plain(1), plain(2, { run: { name: "own", to: 0 }, seconds: 10 }), plain(3, { run: { name: "own", to: 1, when: [0.5, 0.75] }, seconds: 10 })]);
  const x = (/** @type {number} */ time) => placeOf(film.at(time, wide), "tray")[0];
  assert.deepEqual(film.beats.map((/** @type {any} */ one) => [one.run.from, one.run.to]), [[0, 1], [1, 1], [1, 0], [0, 1]]);
  const { from } = film.beats[3];
  assert.deepEqual([x(from), x(from + 4.99), x(from + 7.51), x(from + 9.9)], [-15, -15, 15, 15]);
  assert.ok(Math.abs(x(from + 6.25)) < 0.01, "half way there half way through");
});

test("a part that's swapped for another fades across: the old one out, the new one in, and never both or neither", () => {
  const film = filmOf(everything);
  for (const [id, from, to] of [["wrong", "tray", "stuck:tray"], ["right", "stuck:tray", "tray"]]) {
    const beat = film.beats.find((/** @type {any} */ one) => one.moment.id === id);
    const fades = through(film, beat, 600).map((state) => state.parts.filter((/** @type {any} */ one) => one.id === "tray"));
    assert.equal(fades[0].length, 2);
    let last = 1;
    for (const both of fades) {
      const old = both.find((/** @type {any} */ one) => one.shape === from)?.seen ?? 0;
      const now = both.find((/** @type {any} */ one) => one.shape === to)?.seen ?? 0;
      assert.ok(Math.abs(old + now - 1) < 1e-9, `${old} and ${now}`);
      assert.ok(old <= last + 1e-9, "the old one only goes");
      last = old;
    }
    assert.equal(last, 0);
    assert.deepEqual(fades.at(-1).map((/** @type {any} */ one) => one.shape), [to]);
    for (const state of through(film, beat, 60)) for (const one of ["base", "lid", "knob"]) assert.equal(state.parts.filter((/** @type {any} */ part) => part.id === one).length, 1, "nothing else is drawn twice");
  }
});

test("what's hidden, seen through or lit fades in and out without a jump, a mark is drawn on, and a screen keeps its picture until another is put on it", () => {
  const film = filmOf(everything);
  const step = 1 / 60;
  let last = film.at(0, wide);
  for (let time = step; time <= film.total; time += step) {
    const now = film.at(time, wide);
    for (const one of now.parts) {
      const was = last.parts.find((/** @type {any} */ part) => part.shape === one.shape);
      if (was === undefined) continue;
      for (const key of ["seen", "glass", "lit"]) assert.ok(Math.abs(one[key] - was[key]) < 0.12, `${one.id}'s ${key} jumps from ${was[key]} to ${one[key]} at ${time}`);
    }
    last = now;
  }
  const at = (/** @type {string} */ id, share = 0.9) => {
    const beat = film.beats.find((/** @type {any} */ one) => one.moment.id === id);
    return film.at(beat.from + beat.seconds * share, wide);
  };
  const base = (/** @type {any} */ state) => state.parts.find((/** @type {any} */ one) => one.id === "base");
  assert.deepEqual([base(at("apart")).glass, base(at("names")).seen, base(at("names")).glass, base(at("back")).seen], [1, 0, 0, 1]);
  assert.deepEqual([at("moves").drawings.map((/** @type {any} */ one) => [one.mark.id, one.shown]), at("back").drawings, at("moves").travels.map((/** @type {any} */ one) => one.id)], [[["edge", 1]], [], ["told"]]);
  assert.deepEqual(["real", "back", "wrong", "right"].map((id) => at(id).faces.front.to), ["clock", "clock", "off", "off"]);
});

test("a trail is there for the share of the moment it's given: words go along in it and stay where they end, and a sound stops", () => {
  const trails = [{ id: "told", name: "Example words", kind: "words", through: [[0, 0, 0], [0, 0, 30]], text: "Example" }, { id: "heard", name: "Example sound", kind: "sound", through: [[0, 0, 0], [30, 0, 0]] }];
  const film = filmWith([plain(0, { seconds: 10, trails: ["told", "heard"].map((id) => ({ id, when: [0.4, 0.6] })) }), plain(1, { seconds: 4 })], { trails });
  const seen = (/** @type {number} */ time) => Object.fromEntries(film.at(time, wide).travels.map((/** @type {any} */ one) => [one.id, one]));
  assert.deepEqual(seen(3.9), {}, "nothing before");
  assert.ok(seen(5).told.shown === 1 && seen(5).heard.shown === 1);
  assert.ok(seen(4.2).told.share < 0.15 && Math.abs(seen(5).told.share - 0.5) < 0.05 && seen(5.99).told.share > 0.99, "the words get there in their own share of it");
  assert.deepEqual([seen(7).told.shown, seen(7).told.share, seen(7).heard], [1, 1, undefined], "then the words stay and the sound's gone");
  assert.equal(film.at(10.02, wide).travels.some((/** @type {any} */ one) => one.id === "heard"), false, "and it doesn't come back as it leaves");
  const without = filmWith([plain(0, { seconds: 10, trails: ["heard"] })], { trails }).at(9.9, wide).travels[0];
  assert.equal(without.shown, 1, "one with no share of its own is there to the end");
});

test("the easing starts and ends still, and never goes back on itself", () => {
  assert.deepEqual([smooth(-1), smooth(0), smooth(0.5), smooth(1), smooth(2)], [0, 0, 0.5, 1, 1]);
  for (let at = 0; at < 1; at += 0.01) assert.ok(smooth(at + 0.01) >= smooth(at));
  assert.ok(smooth(0.01) < 1e-4 && 1 - smooth(0.99) < 1e-4);
});
