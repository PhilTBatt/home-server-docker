// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { bundledText, manifold, part } from "./forge-rig.js";

const kit = await bundledText(`
export { readExplanation, most } from "./src/explainer/format.ts";
export { fromReady, fromDesign, fromPieces } from "./src/explainer/make.ts";
export { firstGo, planApart, boxesOf, alike } from "./src/explainer/first-go.ts";
export { edited, freshId } from "./src/explainer/edit.ts";
export { prepare } from "./src/explainer/prepare.ts";
export { allIn } from "./src/explainer/check.ts";
export { readyMade, readyMades } from "./src/explainer/ready.ts";
export { designFor } from "./src/explainer/worked.ts";
export { emptyDesign } from "./src/forge/model.ts";
export { createEngine } from "./src/forge/engine.ts";
export { runDesign } from "./src/forge/running.ts";
`);
const wasm = await manifold();
const engine = kit.createEngine(wasm);

const touching = { deep: 0.03, volume: 0.06 };

/** @returns {{ draw(design: any): Promise<any>, run(design: any): Promise<any>, solids: Map<string, any> }} */
const makerFor = () => {
  /** @type {Map<string, any>} */
  const solids = new Map();
  /** @type {Map<string, any>} */
  const ran = new Map();
  return {
    solids,
    async draw(design) {
      const built = engine.build(design);
      for (const one of built.parts) solids.set(one.id, one.local.translate([0, 0, 0]));
      const answer = { kind: "drawn", parts: built.parts.map((/** @type {any} */ one) => engine.draw(one)), stats: [], problems: built.problems };
      built.free();
      return answer;
    },
    async run(design) {
      const key = JSON.stringify([design.parts, design.joints, design.drive, design.back]);
      const known = ran.get(key);
      if (known !== undefined) return known;
      const built = engine.build(design);
      const answer = { kind: "ran", tape: kit.runDesign(built, design, () => 0) };
      built.free();
      ran.set(key, answer);
      return answer;
    },
  };
};
/** @param {any} explanation */
const throughTheReader = (explanation) => kit.readExplanation(JSON.parse(JSON.stringify(explanation)), kit.readyMade);
/**
 * @param {any} film
 * @param {Map<string, any>} solids
 * @returns {string[]}
 */
const through = (film, solids) => {
  /** @type {Set<string>} */
  const found = new Set();
  for (const beat of film.beats) {
    const before = film.beats[beat.at - 1]?.moment.apart?.length ?? 0;
    if ((beat.moment.apart?.length ?? 0) === 0 && before === 0) continue;
    /** @type {Record<string, string>} */
    let last = {};
    for (let k = 0; k <= 70; k += 1) {
      const state = film.at(beat.from + beat.act[0] + ((beat.act[1] - beat.act[0]) * k) / 70, { aspect: 2 });
      const now = Object.fromEntries(state.parts.map((/** @type {any} */ one) => [one.id, one.pose.map((/** @type {number} */ value) => value.toFixed(3)).join()]));
      const moving = state.parts.filter((/** @type {any} */ one) => last[one.id] !== now[one.id]);
      last = now;
      for (const one of moving) for (const other of state.parts) {
        if (other.id === one.id || (moving.includes(other) && other.id < one.id)) continue;
        const [a, b] = [one, other].map((each) => solids.get(each.id).transform(each.pose));
        const both = a.intersect(b);
        const volume = both.isEmpty() ? 0 : both.volume();
        const deep = volume === 0 ? 0 : (2 * volume) / both.surfaceArea();
        for (const solid of [a, b, both]) solid.delete();
        if (deep > touching.deep && volume > touching.volume) found.add(`${beat.moment.id}: ${[one.id, other.id].sort().join(" and ")}`);
      }
    }
  }
  return [...found];
};
/** @param {any} explanation */
const namedIn = (explanation) => new Set(explanation.moments.flatMap((/** @type {any} */ moment) => ((moment.labels ?? []).length > 0 ? (moment.light ?? []) : [])));
/** @param {any} explanation @param {string} id */
const momentOf = (explanation, id) => explanation.moments.find((/** @type {any} */ one) => one.id === id);
/** @param {any} explanation */
const said = (explanation) => [...explanation.moments.map((/** @type {any} */ one) => one.say), ...explanation.notes].join(" ");
const joint = (/** @type {string} */ id, /** @type {string} */ partId, /** @type {string | null} */ on, more = {}) => ({ id, part: partId, on, kind: "turn", at: [0, 0, 0], axis: "z", min: null, max: null, spring: "none", free: false, ...more });
/** @param {any[]} parts @param {any} [more] */
const designOf = (parts, more = {}) => ({ ...kit.emptyDesign(), parts, ...more });
const boxWithLid = designOf([
  part("box", { kind: "cut", of: [{ kind: "box", size: [60, 40, 30] }, { kind: "box", size: [54, 34, 40], at: [0, 0, 3] }] }),
  part("lid", { kind: "join", of: [{ kind: "box", size: [60, 40, 3] }, { kind: "box", size: [53, 33, 4], at: [0, 0, -3.9] }] }, [0, 0, 30.1]),
  part("marble", { kind: "sphere", r: 6 }, [10, 0, 3.1]),
]);
const caught = designOf([part("cage", { kind: "cut", of: [{ kind: "box", size: [40, 40, 40] }, { kind: "box", size: [30, 30, 30], at: [0, 0, 5] }, { kind: "box", size: [18, 60, 18], at: [0, 0, 11] }] }), part("ball", { kind: "sphere", r: 12 }, [0, 0, 6]), part("cap", { kind: "box", size: [10, 10, 5] }, [0, 0, 41])]);
const quick = ["lock", "escapement", "spanner", "valve", "gears", "rack", "hinge", "slider", "crank", "cam", "ratchet"];
/** @type {Map<string, Promise<any>>} */
const goes = new Map();
/** @param {string} id @returns {Promise<any>} */
const goOf = (id) => {
  const known = goes.get(id) ?? (async () => {
    const maker = makerFor();
    const made = id === "box" ? await kit.fromDesign("Example box", boxWithLid, maker) : id === "caught" ? await kit.fromDesign("Example cage", caught, maker) : await kit.fromReady(id, kit.readyMades.find((/** @type {any} */ one) => one.id === id).name, maker);
    assert.equal(made.problem, undefined, id);
    return { maker, explanation: made.explanation, design: made.explanation.from.design };
  })();
  goes.set(id, known);
  return known;
};

test("a first go names every part, starts and ends real, and pulls apart each part that can come out", async () => {
  for (const id of ["box", "caught", ...quick]) {
    const { explanation, design } = await goOf(id);
    assert.deepEqual([...namedIn(explanation)].sort(), design.parts.map((/** @type {any} */ one) => one.id).sort(), `${id}: every part is lit and named`);
    assert.deepEqual([explanation.moments[0].look, explanation.moments.at(-1).look], ["real", "real"], id);
    const moved = (momentOf(explanation, "apart")?.apart ?? []).flatMap((/** @type {any} */ one) => one.parts);
    assert.equal(new Set(moved).size, moved.length, `${id}: each part is moved once`);
    assert.equal(momentOf(explanation, "together") === undefined, moved.length === 0, `${id}: what comes apart goes back together`);
    for (const moment of explanation.moments.filter((/** @type {any} */ one) => one.id.startsWith("part-"))) assert.deepEqual(moment.apart ?? [], momentOf(explanation, "apart")?.apart ?? [], "and stays apart while the parts are named");
  }
  const { explanation } = await goOf("box");
  assert.deepEqual(momentOf(explanation, "apart").apart.map((/** @type {any} */ one) => one.parts), [["lid"], ["marble"]], "the lid has to come off before the marble can come out");
  assert.ok(momentOf(explanation, "apart").apart.every((/** @type {any} */ one) => one.by[2] > 0));
  assert.match(momentOf(explanation, "apart").say, /everything/);
});

/** @param {string} id */
const wrongIn = async (id) => {
  const { maker, explanation, design } = await goOf(id);
  const ready = await kit.prepare(explanation, design, maker);
  assert.equal(ready.problem, undefined, id);
  return through(ready.film, maker.solids).map((one) => `${id}, ${one}`);
};

test("pulled apart and put back on the real solids, no part of a first go ever goes through another", async () => {
  const wrong = [];
  for (const id of ["box", "caught", ...quick.filter((one) => one !== "lock")]) wrong.push(...(await wrongIn(id)));
  assert.deepEqual(wrong, []);
});

test("a machine whose first position isn't the one it was drawn in, like the ready-made lock with its key out, comes apart without going through itself too", async () => {
  assert.deepEqual(await wrongIn("lock"), []);
});

test("nothing else about a first go looks wrong either: its labels, its camera and its timing", async () => {
  for (const id of ["box", "caught", "gears", "valve", "ratchet", "crank"]) {
    const { maker, explanation, design } = await goOf(id);
    const ready = await kit.prepare(explanation, design, maker);
    const stops = explanation.moments.some((/** @type {any} */ one) => /stops here/.test(one.say));
    assert.deepEqual(kit.allIn(ready.film, null).filter((/** @type {any} */ one) => !(stops && /That's right if it's meant to be stuck/.test(one.words))), [], id);
  }
});

test("what can't come apart in a straight line stays together, and the film says which parts and why", async () => {
  const cage = await goOf("caught");
  const apart = momentOf(cage.explanation, "apart");
  assert.deepEqual(apart.apart.map((/** @type {any} */ one) => one.parts), [["cap"]], "the loose cap comes off, and the ball stays in its cage");
  assert.match(apart.say, /as far as it comes apart in straight lines/);
  assert.ok(cage.explanation.notes.some((/** @type {string} */ one) => /wouldn't slide apart/.test(one) && one.includes("Example cage") && one.includes("Example ball") && !one.includes("Example cap")));
  const hinge = await goOf("hinge");
  assert.deepEqual([momentOf(hinge.explanation, "apart"), momentOf(hinge.explanation, "together")], [undefined, undefined]);
  assert.match(hinge.explanation.notes.join(" "), /shown together: Fixed leaf, Swinging leaf\./);
  assert.doesNotMatch(said(await goOf("box").then((one) => one.explanation)), /wouldn't slide apart/);
});

test("a design that stops part of the way says so in its own film, and one that runs says nothing about stopping", async () => {
  for (const id of ["ratchet", "spanner"]) {
    const { explanation } = await goOf(id);
    assert.match(momentOf(explanation, "moves").say, /^This is how it moves\. It stops here: .+ hits .+\.$/, id);
    assert.equal(explanation.moments.at(-1).run, undefined, "and it isn't run again at the end");
  }
  const { explanation } = await goOf("gears");
  assert.match(momentOf(explanation, "moves").say, /^This is how it moves\. For each turn of Small gear, Big gear turns half a turn the other way\.$/);
  assert.doesNotMatch(said(explanation), /stops/);
  assert.deepEqual([momentOf((await goOf("box")).explanation, "moves"), (await goOf("box")).explanation.runs], [undefined, []], "a thing with no motor in it isn't said to move");
});

test("whatever a first go makes reads back through the strict reader, word for word", async () => {
  for (const id of ["box", "caught", ...quick]) {
    const { explanation } = await goOf(id);
    const read = throughTheReader(explanation);
    assert.equal(read.problem, undefined, `${id}: ${read.problem}`);
    assert.deepEqual(read.explanation, JSON.parse(JSON.stringify(explanation)), id);
  }
});

test("odd names, long words and big designs still make a film the reader takes", () => {
  const names = ["", "   ", "Example <b>box</b> 🙂", "x".repeat(200), "A very long name for a box that goes on and on and never seems to get to the end of itself", "Tom's box & lid/tray_2"];
  const odd = designOf([
    { ...part("a", { kind: "box", size: [10, 10, 10] }), name: "A part with a name of exactly forty let.", does: "Holds it. ".repeat(20).trim() },
    { ...part("b", { kind: "box", size: [5, 5, 5] }, [0, 0, 20]), name: "O'Example & Sons (no. 2) + lid_3/4 x-y", does: "What's it for?" },
    { ...part("c", { kind: "box", size: [5, 5, 5] }, [0, 0, 40]), name: "Leg 1" },
    { ...part("d", { kind: "box", size: [5, 5, 5] }, [20, 0, 40]), name: "Leg 2" },
  ], { note: "Made up for this example. ".repeat(15).trim(), sure: "guess" });
  for (const name of names) for (const plan of [null, { steps: [], together: ["a", "b", "c", "d"] }, { steps: [{ parts: ["d"], by: [0, 0, 30] }], together: ["a", "b", "c"] }]) {
    const made = kit.firstGo({ name, design: odd, plan, stops: null });
    const read = throughTheReader(made);
    assert.equal(read.problem, undefined, `${name}: ${read.problem}`);
    assert.ok(read.explanation.name.length > 0);
    assert.ok(read.explanation.notes.some((/** @type {string} */ one) => /best guess/.test(one)));
    assert.deepEqual([...namedIn(made)].sort(), ["a", "b", "c", "d"]);
  }
  const legs = kit.alike(odd).find((/** @type {any} */ one) => one.ids.length > 1);
  assert.deepEqual([legs.ids, legs.name], [["c", "d"], "Leg"], "two the same share a moment");
});

const forty = designOf(Array.from({ length: 40 }, (_, at) => part(`p-${at + 1}`, { kind: "box", size: [4 + at / 10, 4, 4] }, [(at % 8) * 12, Math.floor(at / 8) * 12, 0])));

test("a design with more kinds of part than a film has room for names them all, or says how many it left out", () => {
  const made = kit.firstGo({ name: "Example rack", design: forty, plan: null, stops: null });
  assert.ok(made.moments.length <= kit.most.moments);
  const named = namedIn(made).size;
  assert.ok(named === 40 || /left out|not named|aren't named|the rest|more parts/i.test(said(made)), `it names ${named} of 40 and says nothing about the others`);
});

test("a design in more pieces than one moment can pull apart does it all, or says that it stopped", () => {
  const steps = forty.parts.slice(1).map((/** @type {any} */ one) => ({ parts: [one.id], by: [0, 0, 20] }));
  const made = kit.firstGo({ name: "Example rack", design: forty, plan: { steps, together: ["p-1"] }, stops: null });
  const shown = momentOf(made, "apart").apart.length;
  assert.ok(shown === steps.length || !/everything it's made of/.test(momentOf(made, "apart").say), `it pulls ${shown} of ${steps.length} off and says "${momentOf(made, "apart").say}"`);
});

/** @param {"real" | "rough"} places @returns {any} */
const plate = (places) => {
  const corners = (/** @type {number} */ x) => Array.from({ length: 8 }, (_, k) => [x + (k & 1 ? 10 : 0), k & 2 ? 10 : 0, k & 4 ? 6 : 0]).flat();
  const faces = [0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5];
  const pieces = [0, 1, 2].map((at) => ({ id: `p${at + 1}`, name: ["Example body.stl", "Example lid", "🙂"][at], min: [at * 30, 0, 0], max: [at * 30 + 10, 10, 6], size: [10, 10, 6], yaw: 0, middle: [at * 30 + 5, 5, 3] }));
  return {
    scene: { places, pieces, steps: [] },
    mesh: { header: { triangles: 36, parts: pieces.map((_, at) => ({ first: at * 36, count: 36 })) }, positions: new Float32Array([0, 30, 60].flatMap(corners)), indices: new Uint32Array([0, 8, 16].flatMap((from) => faces.map((one) => one + from))) },
  };
};

test("a print plate's film says what the file can't know, and never shows anything fitting together, moving or coming apart", () => {
  const made = kit.fromPieces("Example plate", "example-plate", plate("rough"));
  assert.equal(made.problem, undefined);
  const { explanation } = made;
  assert.deepEqual(explanation.moments.filter((/** @type {any} */ one) => one.apart !== undefined || one.run !== undefined || ["apart", "together", "moves"].includes(one.id)), []);
  assert.deepEqual([explanation.runs, explanation.from.model], [[], "example-plate"]);
  assert.match(explanation.moments.at(-1).say, /How the pieces fit together isn't in this file/);
  assert.match(explanation.notes.join(" "), /print plate: the pieces are laid out flat for printing\. The file doesn't say how they go together/);
  assert.doesNotMatch(explanation.moments.map((/** @type {any} */ one) => `${one.title} ${one.say}`).join(" "), /together again|pulled apart|made of|goes into|sits on|slots|clips/i);
  assert.equal(explanation.moments[0].say, "Example plate, in three pieces.");
  assert.deepEqual([...namedIn(explanation)].sort(), ["p1", "p2", "p3"]);
  assert.equal(throughTheReader(explanation).problem, undefined);
  assert.deepEqual(explanation.from.design.parts.map((/** @type {any} */ one) => [one.name, one.at]), [["Example body.stl", [5, 5, 0]], ["Example lid", [35, 5, 0]], ["Piece 3", [65, 5, 0]]]);
  const real = kit.fromPieces("Example model", "example-model", plate("real")).explanation;
  assert.doesNotMatch(said(real), /plate|isn't in this file/, "a model whose pieces are where they really go says no such thing");
  assert.equal(real.moments.some((/** @type {any} */ one) => one.apart !== undefined), false);
  assert.deepEqual(kit.fromPieces("Example", "example", { failed: "gone", says: "It isn't there." }), { problem: "It isn't there." });
  const heavy = plate("rough");
  heavy.mesh.header.triangles = 260_001;
  assert.match(kit.fromPieces("Example", "example", heavy).problem, /too much detail/);
});

test("with nothing to show, a first go says so instead of making an empty film", async () => {
  const maker = makerFor();
  assert.deepEqual(await kit.fromDesign("Example", designOf([]), maker), { problem: "There's nothing in this design yet." });
  assert.deepEqual(await kit.fromReady("toaster", "Example", maker), { problem: "That one isn't here any more." });
  const gone = designOf([part("a", { kind: "cut", of: [{ kind: "box", size: [5, 5, 5] }, { kind: "box", size: [9, 9, 9], at: [0, 0, -1] }] })]);
  assert.match((await kit.fromDesign("Example", gone, maker)).problem, /Example a came out as nothing/);
  assert.deepEqual(await kit.fromDesign("Example", boxWithLid, { ...maker, draw: async () => ({ kind: "failed", words: "Example trouble." }) }), { problem: "Example trouble." });
});

test("working out how it comes apart gives up in time, and what it hadn't got to is kept together", async () => {
  const maker = makerFor();
  const drawn = await maker.draw(boxWithLid);
  let now = 0;
  const plan = await kit.planApart(boxWithLid, kit.boxesOf(boxWithLid, drawn.parts), maker.run, () => (now += 9000), 15000);
  assert.ok(plan.together.length >= 2, "it stops");
  assert.equal(new Set([...plan.together, ...plan.steps.flatMap((/** @type {any} */ one) => one.parts)]).size, 3, "and every part is in one list or the other");
});

const moment = (/** @type {string} */ id, more = {}) => ({ id, title: `Example ${id}`, say: "The lid lifts off and the marble rolls.", look: "real", view: { on: ["everything"], from: [-60, 20], fill: 0.7, shift: [0.1, 0] }, ...more });
const film = throughTheReader({
  v: 1,
  name: "Example film",
  about: "Made up.",
  from: { design: { ...boxWithLid, joints: [joint("lid-turn", "lid", null)], drive: [{ joint: "lid-turn", by: "hand", from: 0, to: 90, rpm: 10 }] } },
  runs: [{ name: "open", ops: [{ op: "colour", id: "lid", colour: "red" }] }],
  marks: [{ id: "edge", name: "the edge", kind: "line", from: [0, 0, 0], to: [1, 0, 0] }],
  moments: [
    moment("one"),
    moment("two", { look: "technical", seconds: 7, labels: [{ on: "lid", text: "Lid", say: "the lid", at: [0, 0, 30], side: "left" }, { on: "marble", text: "Marble", say: "marble rolls" }], arrows: [{ on: "lid", push: [0, 0, 10], say: "lifts off" }], light: ["lid"], marks: [{ id: "edge", tone: "good" }], run: { name: "open", to: 0.5 } }),
    moment("three", { apart: [{ parts: ["lid"], by: [0, 0, 30] }] }),
  ],
}).explanation;
/** @param {any} edit */
const edit = (edit) => kit.edited(film, edit, kit.readyMade);

test("each kind of change does what it says to one moment and leaves the rest of the film exactly as it was", () => {
  const before = JSON.stringify(film);
  const rest = (/** @type {any} */ one, /** @type {number} */ at) => ({ ...one, moments: one.moments.filter((/** @type {any} */ _, /** @type {number} */ k) => k !== at) });
  /** @type {[any, any][]} */
  const each = [
    [{ do: "title", id: "two", title: "Up it comes" }, { title: "Up it comes" }],
    [{ do: "look", id: "two", look: "real" }, { look: "real" }],
    [{ do: "seconds", id: "two", seconds: 11.5 }, { seconds: 11.5 }],
    [{ do: "view", id: "two", from: [30, 45], fill: 1.1 }, { view: { on: ["everything"], from: [30, 45], fill: 1.1, shift: [0.1, 0] } }],
    [{ do: "words", id: "two", say: "  First the lid  lifts off, then the marble rolls. " }, { say: "First the lid lifts off, then the marble rolls." }],
  ];
  for (const [change, gives] of each) {
    const { explanation, problem } = edit(change);
    assert.equal(problem, undefined, change.do);
    assert.deepEqual(explanation.moments[1], { ...film.moments[1], ...gives }, change.do);
    assert.deepEqual(rest(explanation, 1), rest(film, 1), `${change.do} touches nothing else`);
  }
  const free = edit({ do: "seconds", id: "two", seconds: null }).explanation.moments[1];
  assert.deepEqual(["seconds" in free, free.title], [false, film.moments[1].title], "a moment can go back to being as long as its words");
  assert.deepEqual(edit({ do: "name", name: "Another name", about: "Still made up." }).explanation, { ...film, name: "Another name", about: "Still made up." });
  assert.equal(edit({ do: "name", name: "Another name" }).explanation.about, film.about);
  assert.equal(JSON.stringify(film), before, "the film it was given is never changed, so undo is just the one before");
});

test("moving, copying and taking out a moment keeps every other moment as it was", () => {
  const ids = (/** @type {any} */ done) => done.explanation.moments.map((/** @type {any} */ one) => one.id);
  const byId = (/** @type {any} */ one) => Object.fromEntries(one.moments.map((/** @type {any} */ each) => [each.id, each]));
  const up = edit({ do: "move", id: "three", by: -1 });
  assert.deepEqual([ids(up), byId(up.explanation)], [["one", "three", "two"], byId(film)]);
  assert.deepEqual([ids(edit({ do: "move", id: "one", by: 1 })), ids(edit({ do: "move", id: "one", by: -1 })), ids(edit({ do: "move", id: "three", by: 1 }))], [["two", "one", "three"], ["one", "two", "three"], ["one", "two", "three"]], "it stops at each end");
  assert.deepEqual(kit.edited(up.explanation, { do: "move", id: "three", by: 1 }, kit.readyMade).explanation, film, "and back again is the same film");
  assert.deepEqual(byId(edit({ do: "move", id: "two", by: 1 }).explanation), byId(film));
  const copied = edit({ do: "copy", id: "two" });
  assert.deepEqual([ids(copied), copied.explanation.moments[2]], [["one", "two", "two-2", "three"], { ...film.moments[1], id: "two-2" }]);
  assert.deepEqual(ids(kit.edited(copied.explanation, { do: "copy", id: "two-2" }, kit.readyMade)), ["one", "two", "two-2", "two-3", "three"]);
  const out = edit({ do: "remove", id: "two" });
  assert.deepEqual(out.explanation.moments, [film.moments[0], film.moments[2]]);
  assert.deepEqual([kit.freshId(["a", "a-2"], "a"), kit.freshId(["x".repeat(24)], "x".repeat(24)).length <= 24], ["a-3", true]);
});

test("a change that would break the film is refused with a sentence, and there's still a film", () => {
  /** @type {[any, RegExp][]} */
  const wrong = [
    [{ do: "title", id: "two", title: "" }, /^Moment 2, '': its title is empty\.$|^Moment 2.*its title is empty\.$/],
    [{ do: "title", id: "two", title: "x".repeat(41) }, /its title is 41 characters long: the most is 40\.$/],
    [{ do: "words", id: "two", say: "x ".repeat(150) }, /^Moment 2, 'Example two': what's said is 299 characters long: the most is 280\.$/],
    [{ do: "words", id: "two", say: "<script>" }, /^Moment 2, 'Example two': what's said has '<' in it, which can't be used\.$/],
    [{ do: "seconds", id: "two", seconds: 90 }, /^Moment 2, 'Example two': how long it lasts is 90: it has to be from 2 to 40\.$/],
    [{ do: "view", id: "two", from: [0, 95], fill: 1 }, /^Moment 2, 'Example two': how high it's seen from is 95/],
    [{ do: "look", id: "two", look: "x-ray" }, /^Moment 2, 'Example two': 'look' is 'x-ray'/],
    [{ do: "name", name: " " }, /^Its name is empty\.$/],
    [{ do: "words", id: "four", say: "Hello" }, /^That moment isn't there any more\.$/],
    [{ do: "remove", id: "four" }, /^That moment isn't there any more\.$/],
  ];
  for (const [change, says] of wrong) {
    const done = edit(change);
    assert.deepEqual(Object.keys(done), ["problem"], change.do);
    assert.match(done.problem, says);
  }
  const alone = { ...film, moments: [film.moments[0]] };
  assert.deepEqual(kit.edited(alone, { do: "remove", id: "one" }, kit.readyMade), { problem: "The last moment has to stay." });
  const full = { ...film, moments: Array.from({ length: 40 }, (_, at) => ({ ...film.moments[0], id: `m-${at}` })) };
  assert.deepEqual(kit.edited(full, { do: "copy", id: "m-0" }, kit.readyMade), { problem: "An explanation can have 40 moments." });
});

test("taking out the words a label or an arrow was waiting for doesn't break the film: it stays, and stops waiting", () => {
  const { explanation, problem } = edit({ do: "words", id: "two", say: "Now watch the marble rolls." });
  assert.equal(problem, undefined);
  const [lid, marble] = explanation.moments[1].labels;
  assert.deepEqual(lid, { on: "lid", text: "Lid", at: [0, 0, 30], side: "left" });
  assert.deepEqual(marble, { on: "marble", text: "Marble", say: "marble rolls" });
  assert.deepEqual(explanation.moments[1].arrows, [{ on: "lid", push: [0, 0, 10] }]);
  const silent = edit({ do: "words", id: "two", say: "" }).explanation.moments[1];
  assert.deepEqual([silent.say, silent.labels.length, silent.labels.some((/** @type {any} */ one) => "say" in one)], ["", 2, false], "even with no words at all");
});

test("a first go, a ready-made film and one with a run that changes nothing can all be changed", async () => {
  const { explanation } = await goOf("gears");
  const done = kit.edited(explanation, { do: "title", id: "whole", title: "Two gears" }, kit.readyMade);
  assert.equal(done.problem, undefined);
  assert.equal(done.explanation.moments[0].title, "Two gears");
  const named = throughTheReader({ v: 1, name: "Example", from: { ready: "gears" }, runs: [{ name: "turn" }], moments: [{ ...moment("a"), run: { name: "turn", to: 1 } }] });
  assert.equal(kit.edited(named.explanation, { do: "name", name: "Another" }, kit.readyMade).problem, undefined);
});

test("a design whose parts have a lot said about them still makes a film the reader takes, saying less about each", () => {
  const wordy = (/** @type {number} */ count, /** @type {number} */ long) => designOf(Array.from({ length: count }, (_, at) => ({ ...part(`w-${at + 1}`, { kind: "box", size: [4 + at / 10, 4, 4] }, [(at % 8) * 12, Math.floor(at / 8) * 12, 0]), does: `Holds number ${at + 1}. ${"It keeps the next one along from sliding about in there. ".repeat(6)}`.slice(0, long).trim() })));
  for (const [count, long] of [[20, 200], [40, 120], [40, 200]]) {
    const made = kit.firstGo({ name: "Example rack", design: wordy(count, long), plan: null, stops: null });
    assert.equal(throughTheReader(made).problem, undefined, `${count} parts with ${long} characters each`);
    assert.match(said(made), /Holds number 3\./);
  }
  assert.match(said(kit.firstGo({ name: "Example pair", design: wordy(2, 200), plan: null, stops: null })), /sliding about in there\. It keeps/, "a small one says it all");
});
