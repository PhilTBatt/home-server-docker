// @ts-check
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { bundledText, part, source } from "./forge-rig.js";

const { readExplanation, most, finishes, pictures, sides, designWith, readyMade, readyMades, emptyDesign } = await bundledText(`
export { readExplanation, most, finishes, pictures, sides, designWith } from "./src/explainer/format.ts";
export { readyMade, readyMades } from "./src/explainer/ready.ts";
export { emptyDesign } from "./src/forge/model.ts";
`);
const docs = source("../docs/explainer.md");

const joint = (/** @type {string} */ id, /** @type {string} */ partId, /** @type {string | null} */ on, more = {}) => ({ id, part: partId, on, kind: "slide", at: [0, 0, 0], axis: "z", min: null, max: null, spring: "none", free: false, ...more });
const phase = (/** @type {string} */ id, /** @type {number} */ to) => ({ joint: id, by: "hand", from: 0, to, rpm: 10 });

/** @returns {any} */
const design = () => ({
  ...emptyDesign(),
  parts: [part("base", { kind: "box", size: [40, 30, 10] }), part("lid", { kind: "box", size: [40, 30, 4] }, [0, 0, 10]), part("knob", { kind: "box", size: [6, 6, 6] }, [0, 0, 14])],
  joints: [joint("lid-slide", "lid", null), joint("knob-turn", "knob", "lid", { kind: "turn" })],
  drive: [phase("lid-slide", 20), phase("knob-turn", 90)],
});

/** @returns {any} */
const whole = () => ({
  v: 1,
  name: "How an example box opens",
  about: "A lid lifts off a box.",
  scale: 2.5,
  stage: "none",
  from: { design: design() },
  surfaces: { base: { finish: "wood", colour: "#a07040", brushed: "x" }, lid: { finish: "nickel", inside: "brass", turned: "z" }, coil: { finish: "steel" } },
  coils: [{ id: "coil", name: "Example spring", from: { part: "base", at: [0, 0, 10] }, to: { part: "lid", at: [0, 0, 12] }, r: 3, wire: 0.5, turns: 4 }],
  marks: [{ id: "edge", name: "the edge", kind: "line", from: [-20, 0, 10], to: [20, 0, 10] }, { id: "round", name: "the ring", kind: "ring", at: [0, 0, 14], across: "z", r: 5 }],
  trails: [{ id: "told", name: "Example words", kind: "words", through: [[0, 0, 0], [0, 0, 30], [10, 0, 40]], text: "Example" }],
  faces: [{ id: "front", part: "base", side: "y-", inset: 1.5 }],
  runs: [{ name: "open", ops: [{ op: "colour", id: "lid", colour: "orange" }], drive: [phase("lid-slide", 30), phase("knob-turn", 45)] }, { name: "own", ops: [{ op: "colour", id: "lid", colour: "red" }] }],
  moments: [
    { id: "start", title: "A box", say: "This is a box, and the lid lifts off.", look: "real", view: { on: ["everything"], from: [-60, 20] } },
    {
      id: "all",
      title: "Everything at once",
      say: "The lid comes up, the knob turns and the edge shows.",
      look: "technical",
      view: { on: ["base", "coil", "edge", "told"], from: [-90, 12], fill: 0.7, shift: [0.1, -0.05] },
      seconds: 9,
      cut: { across: "y", at: 1, keep: "less", whole: ["knob", "coil"], from: 14, when: [0.1, 0.5] },
      glass: ["lid"],
      hide: ["coil"],
      run: { name: "open", to: 1.5, from: 0.25, when: [0.4, 0.9] },
      apart: [{ parts: ["knob"], by: [0, 0, 30] }, { parts: ["lid", "knob"], by: [0, 0, 12] }],
      light: ["lid", "coil"],
      labels: [{ on: "lid", text: "Lid", at: [0, 0, 14], say: "the lid", side: "left" }],
      arrows: [{ on: "lid", at: [0, 0, 14], push: [0, 0, 8], say: "comes up" }, { on: "knob", turn: { about: "z", by: 70, r: 5, mid: 45 } }],
      marks: [{ id: "edge", tone: "good" }, { id: "round", tone: "plain" }],
      trails: [{ id: "told", when: [0.2, 0.7] }],
      faces: { front: { words: "Example", under: "A made-up screen" } },
    },
  ],
  notes: ["Simplified: there's no hinge."],
  sources: [{ title: "Example page", url: "https://example.com/boxes" }],
});

/** @param {any} file */
const read = (file) => readExplanation(JSON.parse(JSON.stringify(file)), readyMade);
/** @param {(file: any) => void} change */
const changed = (change) => {
  const file = whole();
  change(file);
  return read(file);
};
/** @param {any} done */
const refused = (done, /** @type {RegExp} */ says, /** @type {string} */ what) => {
  assert.deepEqual(Object.keys(done), ["problem"], `${what} is refused whole`);
  assert.match(done.problem, says, what);
  assert.match(done.problem, /\.$/, `${what}: it's a sentence`);
};
/** @param {string} from */
const named = (from) => [...from.matchAll(/`([a-z]+)`/g)].map((one) => /** @type {string} */ (one[1]));
/** @param {string} heading */
const keysIn = (heading) => {
  const rows = docs.slice(docs.indexOf(heading)).split("\n").slice(2);
  const out = [];
  for (const row of rows) {
    if (!row.startsWith("|")) break;
    out.push(...named(/** @type {string} */ (row.split("|")[1])));
  }
  return out;
};
/** @param {string} problem */
const takes = (problem) => (/It can have (.*)\.$/.exec(problem)?.[1] ?? "").split(", ").filter((one) => one !== "");
/** @type {[string, (file: any) => any][]} */
const places = [
  ["An explanation", (file) => file],
  ["Moment 2, 'Everything at once'", (file) => file.moments[1]],
  ["'view'", (file) => file.moments[1].view],
  ["'cut'", (file) => file.moments[1].cut],
  ["'run'", (file) => file.moments[1].run],
  ["step 1 of 'apart'", (file) => file.moments[1].apart[0]],
  ["label 1", (file) => file.moments[1].labels[0]],
  ["arrow 1", (file) => file.moments[1].arrows[0]],
  ["how arrow 2 turns", (file) => file.moments[1].arrows[1].turn],
  ["mark 1", (file) => file.moments[1].marks[0]],
  ["trail 1", (file) => file.moments[1].trails[0]],
  ["what's on front", (file) => file.moments[1].faces.front],
  ["The surface of base", (file) => file.surfaces.base],
  ["Coil 1", (file) => file.coils[0]],
  ["Coil 1's from", (file) => file.coils[0].from],
  ["Mark 1", (file) => file.marks[0]],
  ["Mark 2", (file) => file.marks[1]],
  ["Trail 1", (file) => file.trails[0]],
  ["Face 1", (file) => file.faces[0]],
  ["Run 1", (file) => file.runs[0]],
  ["Source 1", (file) => file.sources[0]],
];

test("a file with every key in it reads, and comes back exactly as it was written with nothing dropped", () => {
  const done = read(whole());
  assert.equal(done.problem, undefined);
  assert.deepEqual(done.explanation, whole());
  assert.deepEqual(done.design, design());
  const small = read({ v: 1, name: "Example", from: { ready: "gears" }, moments: [{ id: "a", title: "Example", say: "", look: "real", view: { on: ["everything"], from: [0, 0] } }] });
  assert.deepEqual({ ...small.explanation, moments: small.explanation.moments.length }, { v: 1, name: "Example", about: "", scale: 1, stage: "bench", from: { ready: "gears" }, surfaces: {}, coils: [], marks: [], trails: [], faces: [], runs: [], moments: 1, notes: [], sources: [] });
  assert.deepEqual(changed((file) => (file.moments[1].marks = ["edge"])).explanation.moments[1].marks, [{ id: "edge", tone: "plain" }]);
  assert.deepEqual(changed((file) => (file.moments[1].trails = ["told"])).explanation.moments[1].trails, [{ id: "told" }]);
  assert.deepEqual([changed((file) => (file.moments[1].say = "  The lid \n comes up,  the knob turns. ")).explanation.moments[1].say, changed((file) => (file.moments[1].glass = ["lid", "lid"])).explanation.moments[1].glass], ["The lid comes up, the knob turns.", ["lid"]]);
});

test("what the reader gives back can be read again, so a film can be saved, changed and copied", () => {
  const once = read(whole());
  assert.deepEqual(read(once.explanation).explanation, once.explanation);
  const plain = changed((file) => (file.runs = [{ name: "open" }, { name: "own", ops: [{ op: "colour", id: "lid", colour: "red" }] }]));
  assert.equal(plain.problem, undefined);
  const again = read(plain.explanation);
  assert.equal(again.problem, undefined, "a run that changes nothing about the design still reads the second time");
  assert.deepEqual(again.explanation, plain.explanation);
});

test("the docs' two tables name exactly the keys the reader takes, for the file and for a moment", () => {
  const top = takes(changed((file) => (file.extra = 1)).problem);
  const moment = takes(changed((file) => (file.moments[1].extra = 1)).problem);
  assert.ok(top.length > 10 && moment.length > 10);
  assert.deepEqual(keysIn("| Key | What it is |").sort(), [...top].sort());
  assert.deepEqual(keysIn("| Key | What it does |").filter((one) => one !== "when").sort(), [...moment].sort());
  assert.ok(keysIn("| Key | What it does |").includes("when"));
});

test("every smaller key, inside a moment, a coil, a label and the rest, is in the docs too, and so is every choice", () => {
  const text = docs.slice(docs.indexOf("## The file"), docs.indexOf("## An example"));
  const missing = [];
  for (const [where, pick] of places) {
    const keys = takes(changed((file) => (pick(file).extra = 1)).problem);
    assert.ok(keys.length > 0, `${where} says what it can have`);
    for (const key of keys) if (!new RegExp(`["\`]${key}["\`]`).test(text)) missing.push(`${where}: ${key}`);
  }
  for (const one of [...finishes, ...pictures, "left", "right", "above", "below", "good", "bad", "bench", "none", "real", "technical", "sound", "signal", "words"]) if (!text.includes(`\`${one}\``)) missing.push(one);
  assert.deepEqual(missing, []);
});

test("the limits in the docs are the reader's own, and one past each is refused", () => {
  const said = docs.slice(docs.indexOf("## Limits"), docs.indexOf("## Watching"));
  assert.match(said, new RegExp(`${most.moments} moments, ${most.film / 60} minutes, ${most.jsonBytes / 1024} KB, ${most.labels} labels and ${most.arrows} arrows a moment, ${most.coils} coils, ${most.marks} marks, ${most.trails} trails, ${most.faces} faces, ${most.runs} runs with ${most.ops} ops between them\\.`));
  assert.ok(said.includes(`${most.notes} notes of ${most.note} characters, ${most.sources} sources, ${most.title} characters for a title and ${most.label} for a label.`));
  assert.ok(docs.includes(`up to ${most.say} characters`) && docs.includes(`${most.least} to ${most.seconds}`));
  const copies = (/** @type {any} */ one, /** @type {number} */ count, key = "id") => Array.from({ length: count }, (_, at) => ({ ...one, [key]: `x-${at}` }));
  /** @type {[string, number, (file: any, count: number) => void][]} */
  const each = [
    ["moments", most.moments, (file, count) => (file.moments = copies(file.moments[0], count))],
    ["coils", most.coils, (file, count) => ((file.coils = copies(file.coils[0], count)), (file.surfaces = {}), (file.moments = [file.moments[0]]))],
    ["marks", most.marks, (file, count) => ((file.marks = copies(file.marks[0], count)), (file.moments = [file.moments[0]]))],
    ["trails", most.trails, (file, count) => ((file.trails = copies(file.trails[0], count)), (file.moments = [file.moments[0]]))],
    ["faces", most.faces, (file, count) => ((file.faces = copies(file.faces[0], count)), (file.moments = [file.moments[0]]))],
    ["runs", most.runs, (file, count) => ((file.runs = copies(file.runs[0], count, "name")), (file.moments = [file.moments[0]]))],
    ["labels", most.labels, (file, count) => (file.moments[1].labels = copies(file.moments[1].labels[0], count, "text"))],
    ["arrows", most.arrows, (file, count) => (file.moments[1].arrows = Array.from({ length: count }, () => file.moments[1].arrows[0]))],
    ["notes", most.notes, (file, count) => (file.notes = Array.from({ length: count }, () => "Example."))],
    ["sources", most.sources, (file, count) => (file.sources = Array.from({ length: count }, () => file.sources[0]))],
  ];
  for (const [what, limit, fill] of each) {
    assert.equal(changed((file) => fill(file, limit)).problem, undefined, `${limit} ${what} are fine`);
    refused(changed((file) => fill(file, limit + 1)), new RegExp(`'${what}'.* has ${limit + 1}: the most is ${limit}\\.`), what);
  }
  refused(changed((file) => (file.notes = Array.from({ length: 700 }, () => "x".repeat(299)))), /^It's too big: an explanation can be 160 KB\.$/, "a file that's too big");
});

test("the runs of a film can change its design so many times and no more, however they're shared out, and each says how finely it's worked out", () => {
  const ops = (/** @type {number} */ count) => Array.from({ length: count }, () => ({ op: "colour", id: "lid", colour: "red" }));
  const with_ = (/** @type {number[]} */ ...counts) => changed((file) => ((file.runs = counts.map((count, at) => ({ name: `r-${at}`, ops: ops(count) }))), (file.moments = [file.moments[0]])));
  assert.equal(with_(12, 12).problem, undefined);
  refused(with_(12, 12, 1), /^The runs have 25 'ops' between them: the most is 24\.$/, "one too many");
  const fine = (/** @type {any} */ value) => changed((file) => (file.runs[0].fine = value));
  assert.deepEqual([fine(4).explanation.runs[0].fine, fine(1).explanation.runs[0].fine], [4, undefined]);
  for (const odd of [0, 5, 1.5, "4", null]) refused(fine(odd), /'fine'/, String(odd));
});

test("words that are only dots or dashes are refused, since nobody could say them", () => {
  refused(changed((file) => (file.moments[1].say = "...")), /^Moment 2, .*: what's said has no words in it\. Leave it empty for a quiet moment\.$/, "dots");
  assert.doesNotMatch(String(changed((file) => (file.moments[1].say = "")).problem), /no words/);
});

test("a film longer than the docs' six minutes is refused, with how long it is", () => {
  const of = (/** @type {number} */ count) => changed((file) => (file.moments = Array.from({ length: count }, (_, at) => ({ ...whole().moments[0], id: `m-${at}`, seconds: most.seconds }))));
  assert.equal(of(8).problem, undefined);
  refused(of(most.moments), /minutes|seconds/, `${(most.moments * most.seconds) / 60} minutes of film`);
});

test("a key it doesn't know is refused wherever it is, with the place, the key and what can go there", () => {
  for (const [where, pick] of places) {
    const done = changed((file) => (pick(file).wobble = true));
    refused(done, /'wobble', which isn't something it can have\. It can have [a-z, ]+\.$/, where);
    assert.ok(done.problem.includes(where), `${done.problem} names ${where}`);
  }
  refused(changed((file) => (file.surfaces.nothing = { finish: "brass" })), /^'surfaces' has 'nothing', which isn't something it can have\. It can have base, lid, knob, coil\.$/, "a surface for a part that isn't there");
  refused(changed((file) => (file.moments[1].faces.back = "clock")), /^Moment 2, 'Everything at once': 'faces' has 'back'/, "a picture on a face that isn't there");
});

test("a part left out is refused, with what's missing and where", () => {
  /** @type {[string, (file: any) => any, string[]][]} */
  const needed = [
    ["An explanation", (file) => file, ["v", "name", "from", "moments"]],
    ["Moment 2, 'Everything at once'", (file) => file.moments[1], ["id", "say", "look", "view"]],
    ["Moment 2, 'Everything at once': 'view'", (file) => file.moments[1].view, ["on", "from"]],
    ["Moment 2, 'Everything at once': 'cut'", (file) => file.moments[1].cut, ["across", "at", "keep"]],
    ["Moment 2, 'Everything at once': 'run'", (file) => file.moments[1].run, ["name", "to"]],
    ["Moment 2, 'Everything at once': step 1 of 'apart'", (file) => file.moments[1].apart[0], ["parts", "by"]],
    ["Moment 2, 'Everything at once': label 1", (file) => file.moments[1].labels[0], ["on", "text"]],
    ["Moment 2, 'Everything at once': arrow 1", (file) => file.moments[1].arrows[0], ["on"]],
    ["Moment 2, 'Everything at once': how arrow 2 turns", (file) => file.moments[1].arrows[1].turn, ["about", "by", "r"]],
    ["The surface of base", (file) => file.surfaces.base, ["finish"]],
    ["Coil 1", (file) => file.coils[0], ["id", "name", "from", "to", "r", "wire", "turns"]],
    ["Coil 1's to", (file) => file.coils[0].to, ["part", "at"]],
    ["Mark 1", (file) => file.marks[0], ["id", "name", "from", "to"]],
    ["Mark 2", (file) => file.marks[1], ["id", "name", "at", "across", "r"]],
    ["Trail 1", (file) => file.trails[0], ["id", "name", "kind", "through"]],
    ["Face 1", (file) => file.faces[0], ["id", "part", "side"]],
    ["Run 1", (file) => file.runs[0], ["name"]],
    ["Source 1", (file) => file.sources[0], ["title", "url"]],
  ];
  for (const [where, pick, keys] of needed) for (const key of keys) {
    const done = changed((file) => {
      delete file.surfaces.coil;
      delete pick(file)[key];
    });
    refused(done, new RegExp(`is missing '${key}'\\.$`), `${where} without ${key}`);
    assert.ok(done.problem.startsWith(where), `${done.problem} starts with ${where}`);
  }
  refused(changed((file) => delete file.moments[1].title), /^Moment 2 is missing 'title'\.$/, "a moment with no title");
  refused(changed((file) => (file.moments[1].arrows = [{ on: "lid" }])), /arrow 1 needs either 'push' or 'turn', and not both\.$/, "an arrow that goes nowhere");
  refused(changed((file) => (file.moments[1].arrows[1].push = [0, 0, 1])), /arrow 2 needs either 'push' or 'turn', and not both\.$/, "an arrow that goes two ways");
  refused(changed((file) => (file.moments = [])), /^'moments' needs at least 1\.$/, "a film with nothing in it");
  refused(changed((file) => (file.moments[1].view.on = [])), /^Moment 2, 'Everything at once': 'view' has to name at least one part to look at\.$/, "a camera looking at nothing");
});

test("a number out of range, or a word that isn't one of the choices, is refused with the moment, the thing and the range", () => {
  /** @type {[(file: any) => void, RegExp][]} */
  const wrongs = [
    [(file) => (file.v = 2), /^It says it's version 2: this studio reads version 1\.$/],
    [(file) => (file.scale = 0), /^'scale' is 0: it has to be from 0\.01 to 1000\.$/],
    [(file) => (file.stage = "table"), /^'stage' is 'table': it has to be one of bench, none\.$/],
    [(file) => (file.name = ""), /^Its name is empty\.$/],
    [(file) => (file.name = "x".repeat(61)), /^Its name is 61 characters long: the most is 60\.$/],
    [(file) => (file.about = 7), /^What it's about has to be words in quotes\.$/],
    [(file) => (file.about = "<b>Example</b>"), /^What it's about has '<' in it, which can't be used\.$/],
    [(file) => (file.surfaces.base.finish = "gold"), /^The surface of base is 'gold': it has to be one of brass, .*fabric\.$/],
    [(file) => (file.surfaces.base.colour = "brown"), /^The surface of base has a colour that isn't like #c9a44a\.$/],
    [(file) => (file.surfaces.lid.turned = "w"), /^The surface of lid, turned about, is 'w': it has to be one of x, y, z\.$/],
    [(file) => (file.coils[0].wire = 3), /^Coil 1's wire is as thick as the coil\.$/],
    [(file) => (file.coils[0].turns = 61), /^Coil 1's turns is 61: it has to be from 1 to 60\.$/],
    [(file) => (file.coils[0].from.part = "spring"), /^Coil 1's from is on 'spring', and there's no part called that\. There's base, lid, knob\.$/],
    [(file) => ((file.surfaces = {}), (file.coils[0].id = "Coil 1")), /^Coil 1 needs an id of small letters, digits and dashes/],
    [(file) => (file.marks[0].kind = "square"), /^Mark 1's kind is 'square': it has to be one of line, ring\.$/],
    [(file) => (file.marks[1].r = 0), /^Mark 2's r is 0: it has to be from 0\.05 to 2000\.$/],
    [(file) => (file.trails[0].through = [[0, 0, 0]]), /^Trail 1's points needs at least 2\.$/],
    [(file) => (file.trails[0].kind = "light"), /^Trail 1's kind is 'light': it has to be one of sound, signal, words\.$/],
    [(file) => (file.faces[0].side = "front"), /^Face 1's side is 'front': it has to be one of x-, x\+, y-, y\+, z-, z\+\.$/],
    [(file) => (file.faces[0].part = "door"), /^Face 1 is on 'door', and there's no part called that\./],
    [(file) => (file.sources[0].url = "http://example.com/"), /^Source 1 needs a full https address\.$/],
    [(file) => (file.sources[0].url = "javascript:alert(1)"), /^Source 1 needs a full https address\.$/],
    [(file) => (file.moments[1].look = "x-ray"), /^Moment 2, 'Everything at once': 'look' is 'x-ray': it has to be one of real, technical\.$/],
    [(file) => (file.moments[1].seconds = 41), /^Moment 2, 'Everything at once': how long it lasts is 41: it has to be from 2 to 40\.$/],
    [(file) => (file.moments[1].seconds = "9"), /^Moment 2, 'Everything at once': how long it lasts has to be a number\.$/],
    [(file) => (file.moments[1].say = "x ".repeat(141)), /^Moment 2, 'Everything at once': what's said is 281 characters long: the most is 280\.$/],
    [(file) => (file.moments[1].view.from = [0, 90]), /^Moment 2, 'Everything at once': how high it's seen from is 90: it has to be from -10 to 89\.$/],
    [(file) => (file.moments[1].view.from = [0]), /^Moment 2, 'Everything at once': where it's seen from needs at least 2\.$/],
    [(file) => (file.moments[1].view.fill = 0), /^Moment 2, 'Everything at once': how much of the picture it fills is 0: it has to be from 0\.1 to 3\.$/],
    [(file) => (file.moments[1].view.shift = [0.6, 0]), /^Moment 2, 'Everything at once': 'shift' is 0\.6/],
    [(file) => (file.moments[1].view.on = ["door"]), /^Moment 2, 'Everything at once': 'view' names 'door', and there's nothing called that\. There's everything, base, lid, knob, coil, edge, round, told\.$/],
    [(file) => (file.moments[1].cut.across = "w"), /^Moment 2, 'Everything at once': 'cut' across is 'w'/],
    [(file) => (file.moments[1].cut.at = 2001), /^Moment 2, 'Everything at once': where it's cut is 2001: it has to be from -2000 to 2000\.$/],
    [(file) => (file.moments[1].cut.when = [0.5, 0.5]), /^Moment 2, 'Everything at once': when the cut sweeps has to end after it starts\.$/],
    [(file) => (file.moments[1].cut.whole = ["door"]), /^Moment 2, 'Everything at once': what isn't cut names 'door'/],
    [(file) => (file.moments[1].glass = ["edge"]), /^Moment 2, 'Everything at once': 'glass' names 'edge', and there's nothing called that\. There's base, lid, knob, coil\.$/],
    [(file) => (file.moments[1].hide = ["door"]), /^Moment 2, 'Everything at once': 'hide' names 'door'/],
    [(file) => (file.moments[1].light = ["door"]), /^Moment 2, 'Everything at once': 'light' names 'door'/],
    [(file) => (file.moments[1].run.name = "shut"), /^Moment 2, 'Everything at once': there's no run called 'shut'\. There's open, own\.$/],
    [(file) => (file.moments[1].run.to = 2.5), /^Moment 2, 'Everything at once': how far it runs is 2\.5: it has to be from 0 to 2\.$/],
    [(file) => (file.moments[1].run.when = [0.9, 1.1]), /^Moment 2, 'Everything at once': when it runs is 1\.1: it has to be from 0 to 1\.$/],
    [(file) => (file.moments[1].apart[1].parts = ["coil"]), /^Moment 2, 'Everything at once': step 2 of 'apart' names 'coil', and there's nothing called that\. There's base, lid, knob\.$/],
    [(file) => (file.moments[1].apart[1].by = [0, 0]), /^Moment 2, 'Everything at once': how far step 2 of 'apart' goes needs at least 3\.$/],
    [(file) => (file.moments[1].labels[0].on = "door"), /^Moment 2, 'Everything at once': label 1 is on 'door', and there's nothing called that\./],
    [(file) => (file.moments[1].labels[0].text = "x".repeat(29)), /^Moment 2, 'Everything at once': label 1 is 29 characters long: the most is 28\.$/],
    [(file) => (file.moments[1].labels[0].side = "middle"), /^Moment 2, 'Everything at once': which side label 1 goes is 'middle': it has to be one of left, right, above, below\.$/],
    [(file) => (file.moments[1].arrows[1].turn.by = 341), /^Moment 2, 'Everything at once': how far arrow 2 turns is 341: it has to be from -340 to 340\.$/],
    [(file) => (file.moments[1].marks = [{ id: "edge", tone: "great" }]), /^Moment 2, 'Everything at once': mark 1's tone is 'great'/],
    [(file) => (file.moments[1].marks = ["line"]), /^Moment 2, 'Everything at once': 'marks' names 'line', and there's nothing called that\. There's edge, round\.$/],
    [(file) => (file.moments[1].trails = ["edge"]), /^Moment 2, 'Everything at once': 'trails' names 'edge'/],
    [(file) => (file.moments[1].faces.front = "film"), /^Moment 2, 'Everything at once': what's on front is 'film': it has to be one of off, clock, wave, weather\.$/],
    [(file) => (file.moments[1].faces.front = null), /^Moment 2, 'Everything at once': what's on front/],
    [(file) => (file.runs[0].drive[0].joint = "door-turn"), /^Run 'open': A drive step names a joint that isn't there\.$/],
    [(file) => (file.runs[0].ops[0].id = "door"), /^Run 'open': .*\.$/],
    [(file) => ((file.from.design.drive = []), (file.runs = [{ name: "still" }])), /^Run 'still' has nothing to drive: give it a 'drive', or a design that has one\.$/],
    [(file) => (file.from.design.parts[0].shape.size = [0, 1, 1]), /^The design: Example base: a box's size has to be from 0\.05 to 1000 mm, not 0\.$/],
    [(file) => (file.from = { ready: "clock" }), /^There's no ready-made thing called 'clock'\.$/],
    [(file) => (file.from = { design: design(), model: "../../etc" }), /^'from' names a model that isn't one of the library's\.$/],
  ];
  for (const [change, says] of wrongs) refused(changed(change), says, String(says));
  for (const odd of [null, 7, "film", [], undefined]) refused(readExplanation(odd, readyMade), /^An explanation has to be a set of named values in curly brackets\.$/, String(odd));
  for (const odd of [Infinity, NaN]) {
    const file = whole();
    file.moments[1].view.fill = odd;
    refused(readExplanation(file, readyMade), /how much of the picture it fills has to be a number\.$/, String(odd));
  }
});

test("a label or an arrow waiting for words that aren't said in its own moment is refused, with the words", () => {
  refused(changed((file) => (file.moments[1].labels[0].say = "lifts off")), /^Moment 2, 'Everything at once': label 1 waits for 'lifts off', and that isn't said in this moment\.$/, "words from the moment before");
  refused(changed((file) => (file.moments[1].arrows[0].say = "goes down")), /^Moment 2, 'Everything at once': arrow 1 waits for 'goes down', and that isn't said in this moment\.$/, "an arrow");
  assert.equal(changed((file) => (file.moments[1].labels[0].say = "THE LID")).problem, undefined, "capitals don't matter");
  assert.equal(changed((file) => delete file.moments[1].labels[0].say).problem, undefined, "a label doesn't have to wait");
});

test("two things with one id are refused, whatever kinds they are", () => {
  /** @type {[(file: any) => void, string][]} */
  const twice = [
    [(file) => (file.coils[0].id = "lid"), "Two things are both called 'lid'."],
    [(file) => (file.marks[1].id = "edge"), "Two things are both called 'edge'."],
    [(file) => (file.trails[0].id = "base"), "Two things are both called 'base'."],
    [(file) => (file.faces[0].id = "round"), "Two things are both called 'round'."],
    [(file) => (file.runs[1].name = "open"), "Two runs are both called 'open'."],
    [(file) => (file.moments[1].id = "start"), "Two moments are both called 'start'."],
  ];
  for (const [change, says] of twice) assert.deepEqual(changed((file) => ((file.surfaces = {}), change(file))), { problem: says });
  refused(changed((file) => (file.from.design.parts[1].id = "base")), /^The design: .*'base'/, "two parts");
});

test("the file is only ever data: nothing in it runs, it's never changed by being read, and names that mean something to a browser are just names", () => {
  /** @type {any} */
  const here = globalThis;
  here.explainerRan = 0;
  const run = "globalThis.explainerRan=1";
  const tries = [
    changed((file) => (file.from.design.parts[0].shape.size = [`(()=>{${run}})()`, 1, 1])),
    changed((file) => (file.from.design.sizes = [{ name: "a", value: `${run}` }])),
    changed((file) => (file.moments[1].say = `\${${run}}`)),
    changed((file) => (file.moments[1].labels[0].text = `<img src=x onerror=${run}>`)),
    changed((file) => (file.sources[0].url = `https://example.com/"onclick="${run}`)),
  ];
  for (const done of tries) assert.deepEqual(Object.keys(done), ["problem"]);
  assert.equal(here.explainerRan, 0);
  delete here.explainerRan;

  for (const key of ["__proto__", "constructor", "toString"]) {
    const own = JSON.parse(`{"${key}":{"finish":"brass"}}`);
    refused(readExplanation({ ...whole(), surfaces: own }, readyMade), new RegExp(`^'surfaces' has '${key}'`), `a surface for ${key}`);
    refused(changed((file) => (file.coils[0].id = key)), /^'surfaces' has 'coil'|needs an id/, `a coil called ${key}`);
    refused(changed((file) => (file.moments[1].run = { name: key, to: 1 })), new RegExp(`there's no run called '${key}'`), `a run called ${key}`);
    refused(changed((file) => (file.from = { ready: key })), /^'from' needs an id|^There's no ready-made thing/, `a ready-made ${key}`);
  }
  assert.equal(/** @type {any} */ ({}).finish, undefined);

  /** @param {any} one @returns {any} */
  const frozen = (one) => {
    if (typeof one === "object" && one !== null) for (const inner of Object.values(Object.freeze(one))) frozen(inner);
    return one;
  };
  assert.deepEqual(readExplanation(frozen(whole()), readyMade).explanation, whole(), "reading a file it can't write to works, so it writes nothing");

  const folder = new URL("./src/explainer/", import.meta.url);
  for (const name of readdirSync(folder)) if (/\.tsx?$/.test(name)) assert.doesNotMatch(readFileSync(new URL(name, folder), "utf8"), /\beval\s*\(|\bnew Function\b|\bFunction\s*\(|innerHTML|outerHTML|insertAdjacentHTML|document\.write|\bimport\s*\(\s*[^"'\s)]/, `${name} never runs or parses words as code`);
});

test("whatever turns up where a word, a number or a list should be, the reader answers with a sentence and never falls over", () => {
  /** @type {any[]} */
  const odd = [null, true, 0, -1, 1e9, "", " ", "x", "\u0000", [], [[]], {}, { a: 1 }, { toString: 1, valueOf: 1 }, [null], ["lid", 7]];
  /** @type {string[]} */
  const fell = [];
  let tried = 0;
  const each = (/** @type {any} */ file, /** @type {any} */ inside, /** @type {string} */ path) => {
    for (const key of Object.keys(inside)) {
      const had = inside[key];
      for (const one of odd) {
        inside[key] = one;
        tried += 1;
        try {
          const done = read(file);
          if (done.problem !== undefined) assert.ok(Object.keys(done).length === 1 && /^.{8,}\.$/s.test(done.problem), `${path}${key}: ${done.problem}`);
          else assert.equal(readExplanation(done.explanation, readyMade).problem, undefined, `${path}${key} as ${JSON.stringify(one)} reads once and not twice`);
        } catch (error) {
          if (error instanceof assert.AssertionError) throw error;
          fell.push(`${path}${key} as ${JSON.stringify(one)}`);
        }
      }
      inside[key] = had;
      if (typeof had === "object" && had !== null && !(path === "from." && key === "design")) each(file, had, `${path}${key}.`);
    }
  };
  const file = whole();
  each(file, file, "");
  assert.ok(tried > 2000, `${tried} tries`);
  assert.deepEqual(fell.slice(0, 5), [], `${fell.length} of ${tried} threw an error instead of saying what's wrong`);
});

test("the example in the docs reads, and names real parts of the ready-made pair of gears", () => {
  const example = JSON.parse(/** @type {string} */ ([...docs.matchAll(/```json\n([\s\S]*?)\n```/g)].at(-1)?.[1]));
  const done = read(example);
  assert.equal(done.problem, undefined);
  assert.equal(done.explanation.moments.length, example.moments.length);
  assert.deepEqual(done.design.parts.map((/** @type {any} */ one) => one.id), ["gear-a", "gear-b"]);
  assert.match(docs, new RegExp(`From the ready-made pair of gears and the sentence "${example.about.replace(/^A /, "a ").replace(/\.$/, "")}"`));
});

test("the runs in the docs read: a drive of its own, a part taken away and a part swapped", () => {
  const { runs } = JSON.parse(`{${[...docs.matchAll(/```json\n([\s\S]*?)\n```/g)][0]?.[1]}}`);
  assert.equal(runs.length, 3);
  const using = (/** @type {string} */ ready, /** @type {any[]} */ some) => read({ v: 1, name: "Example", from: { ready }, runs: some, moments: [{ id: "a", title: "Example", say: "", look: "real", view: { on: ["everything"], from: [0, 0] } }] });
  const clock = using("escapement", runs.slice(0, 2));
  assert.equal(clock.problem, undefined);
  assert.deepEqual(clock.explanation.runs[0].drive.map((/** @type {any} */ one) => [one.joint, one.from, one.to]), [["anchor-turn", 4, -4], ["anchor-turn", -4, 4]]);
  assert.deepEqual(designWith(clock.design, clock.explanation.runs[1].ops).design.parts.map((/** @type {any} */ one) => one.id), ["clock-base", "escape-wheel"]);
  assert.equal(using("lock", runs.slice(2)).problem, undefined);
});

test("a run that would add a part is refused, since it could never be drawn, and says what to do instead", () => {
  const extra = { id: "dot", name: "Dot", colour: "red", at: [0, 0, 60], turn: [0, 0, 0], shape: { kind: "box", size: [4, 4, 4] }, does: "" };
  refused(changed((file) => file.runs[0].ops.push({ op: "add", part: extra })), /^Run '[a-z]+' adds the part 'dot', which wouldn't be drawn: put it in the design from the start/, "a part added by a run");
});

test("every ready-made design can be explained by its name alone, and the docs list them all", () => {
  const listed = /A ready-made one by name \(([^)]*)\)/.exec(docs)?.[1] ?? "";
  assert.deepEqual([...listed.replace(/`"from"[^`]*`/, "").matchAll(/`([a-z-]+)`/g)].map((one) => one[1]).sort(), readyMades.map((/** @type {any} */ one) => one.id).sort());
  for (const one of readyMades) {
    const made = readyMade(one.id);
    const moving = made.drive.length > 0;
    const done = read({ v: 1, name: one.name, about: one.about, from: { ready: one.id }, ...(moving ? { runs: [{ name: "run" }] } : {}), moments: [{ id: "all", title: one.name, say: one.about, look: "technical", view: { on: made.parts.map((/** @type {any} */ part) => part.id), from: [-60, 20] }, ...(moving ? { run: { name: "run", to: made.drive.length } } : {}) }] });
    assert.equal(done.problem, undefined, one.id);
    assert.deepEqual(done.design, made, one.id);
    assert.equal(read({ ...done.explanation, from: { design: made } }).problem, undefined, `${one.id} written out in full reads too`);
  }
  assert.equal(readyMade("toaster"), null);
});

test("a run's changes are made to its own copy of the design, and the film's design stays as it was", () => {
  const { design: before, explanation } = read(whole());
  const after = designWith(before, explanation.runs[0].ops);
  assert.deepEqual([after.design.parts[1].colour, before.parts[1].colour], ["orange", "grey"]);
  assert.equal(designWith(before, []).design, before);
  assert.match(designWith(before, [{ op: "colour", id: "door", colour: "red" }]).problem, /\.$/);
  assert.deepEqual(sides, ["x-", "x+", "y-", "y+", "z-", "z+"]);
});
