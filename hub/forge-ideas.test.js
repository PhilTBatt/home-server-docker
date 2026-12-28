// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { bundled, manifold, part } from "./forge-rig.js";

const model = await bundled("./src/forge/model.ts");
const ideas = await bundled("./src/forge/ideas.ts");
const apart = await bundled("./src/forge/apart.ts");
const running = await bundled("./src/forge/running.ts");
const checking = await bundled("./src/forge/checking.ts");
const format = await bundled("../api/src/modules/forge/format.ts");
const { createEngine } = await bundled("./src/forge/engine.ts");
const wasm = await manifold();
const engine = createEngine(wasm);

const hook = { ...model.emptyDesign(), parts: [part("arm", { kind: "box", size: [40, 12, 4] })] };
const work = "0123456789abcdef";

test("the two designs Claude is shown as examples are real: the strict reader takes them, they build, the hook prints and the gears run", () => {
  for (const example of [format.forgeExampleHook, format.forgeExampleGears]) {
    const done = model.readDesign(JSON.parse(JSON.stringify(example)));
    assert.equal(done.problem, undefined);
    const built = engine.build(done.design);
    assert.deepEqual(built.problems, []);
    assert.ok(built.parts.every((/** @type {any} */ one) => one.volume > 100));
    built.free();
  }
  const hookBuilt = engine.build(model.readDesign(format.forgeExampleHook).design);
  const solid = hookBuilt.parts[0];
  assert.ok(solid.volume < 18 * 5 * (70 + 30 + 15) && solid.volume > 4000, `a hook with a hole through it, ${solid.volume}`);
  const checks = checking.checkDesign(wasm, hookBuilt, model.readDesign(format.forgeExampleHook).design);
  assert.deepEqual(checks.filter((/** @type {any} */ one) => one.answer === "problem").map((/** @type {any} */ one) => one.say), []);
  hookBuilt.free();
  const gears = model.readDesign(format.forgeExampleGears).design;
  const gearsBuilt = engine.build(gears);
  const tape = running.runDesign(gearsBuilt, gears);
  assert.equal(tape.stop, null);
  gearsBuilt.free();
});

test("the turn Claude is told to give the second of two gears never jams them, whatever teeth they have and whichever way it lies", () => {
  const said = /Put the second straight along \+x from the first and leave the first's turn at 0: then the second's turn about z is (.+?) degrees if its own number of teeth is even, and (\d+) if it's odd .+? In any other direction, d degrees round from \+x, it is (.+?)\. There is no gravity/.exec(format.forgeFormat);
  assert.ok(said, "the guide says how to turn it");
  const [, even, odd, anywhere] = said;
  const run = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ d, /** @type {number} */ first, /** @type {number} */ second) => {
    const apart = (1.5 * (a + b)) / 2;
    const at = [apart * Math.cos((d * Math.PI) / 180), apart * Math.sin((d * Math.PI) / 180), 0];
    const gear = (/** @type {string} */ id, /** @type {number} */ teeth, /** @type {number[]} */ where, /** @type {number} */ turn) => ({ ...part(id, { kind: "gear", teeth, module: 1.5, h: 4, bore: 2 }, where), turn: [0, 0, turn] });
    const joint = (/** @type {string} */ id, /** @type {number[]} */ where) => ({ id: `${id}-turn`, part: id, on: null, kind: "turn", at: where, axis: "z", min: null, max: null, spring: "none", free: false });
    const { design, problem } = model.readDesign({ ...model.emptyDesign(), parts: [gear("a", a, [0, 0, 0], first), gear("b", b, at, second)], joints: [joint("a", [0, 0, 0]), joint("b", at)], links: [{ kind: "ratio", from: "a-turn", to: "b-turn", ratio: -a / b, frame: null }], drive: [{ joint: "a-turn", by: "motor", from: 0, to: 45, rpm: 30 }] });
    assert.equal(problem, undefined);
    const built = engine.build(design);
    const { stop } = running.runDesign(built, design);
    built.free();
    return stop?.say ?? "runs";
  };
  for (const [a, b] of [[16, 32], [16, 15], [15, 16], [15, 21], [9, 7]]) {
    assert.equal(run(a, b, 0, 0, b % 2 === 0 ? /** @type {number} */ (model.evalNum(even.replace("teeth", "b"), { b })) : Number(odd)), "runs", `${a} and ${b} teeth`);
    for (const [d, first] of [[0, 0], [90, 0], [137, 11], [-60, 4]]) assert.equal(run(a, b, d, first, model.evalNum(anywhere.replaceAll("teethA", "a").replaceAll("teethB", "b").replaceAll("turnA", "first"), { a, b, d, first })), "runs", `${a} and ${b} teeth, ${d} degrees round`);
  }
  assert.match(run(16, 15, 0, 0, 180 / 15), /in each other's way before it starts/, "half a tooth jams an odd gear");
});

test("what Claude is told about the format matches the reader: its op names, its colours and its limits", () => {
  assert.deepEqual(format.forgeOps, [...model.opNames]);
  assert.deepEqual(format.forgeColours, [...model.colours]);
  assert.equal(format.mostForgeOps, model.limits.ops);
  for (const kind of [...model.solidKinds, ...model.groupKinds, "repeat", "ring"]) assert.ok(format.forgeFormat.includes(`kind: \\"${kind}\\"`) || format.forgeFormat.includes(`kind: "${kind}"`), kind);
  for (const words of ["at most 60 characters", "1 to 40 of", "3 to 240 points", "up to 6 steps", "under 96 KB", "up to 400 plain characters"]) assert.ok(format.forgeFormat.includes(words), words);
});

test("the phone reads the hub's view of the ideas desk strictly, and anything else is no view at all", () => {
  const view = { jarvis: true, today: 3, most: 20, work: { id: work, kind: "takes", state: "working" }, done: null, failed: null, tree: { request: "Example hook", nodes: 4 }, photo: false };
  assert.deepEqual(ideas.readView(view), { ...view, aside: "" });
  assert.equal(ideas.readView({ ...view, photo: true }).photo, true);
  assert.match(ideas.readView({ ...view, aside: "2026-12-28T08:00:00.000Z" }).aside, /^The hub's file of Claude's ideas for you was found damaged on Monday 28 December, .*forge-ideas\.json\.bad\.$/);
  assert.equal(ideas.readView({ ...view, photo: "yes" }).photo, false);
  assert.deepEqual(ideas.readView({ ...view, work: null, done: { id: work, kind: "takes", nodes: ["n1", "n2", "n3", "n4"] } }).done, { id: work, kind: "takes", nodes: ["n1", "n2", "n3", "n4"] });
  const change = ideas.readView({ ...view, work: null, done: { id: work, kind: "change", design: "0a1b2c3d", rev: 2, ops: [{ op: "gap", value: 0.4 }], words: ["Example words."] } });
  assert.deepEqual([change.done.design, change.done.rev, change.done.ops], ["0a1b2c3d", 2, [{ op: "gap", value: 0.4 }]]);
  const thing = ideas.readView({ ...view, work: null, done: { id: work, kind: "thing", name: "Example lock", design: { ...hook, sure: "guess", note: "Example note." } } });
  assert.equal(thing.done.design.sure, "guess");
  for (const bad of [null, { ...view, today: "3" }, { ...view, work: { id: work, kind: "other", state: "working" } }, { ...view, done: { id: work, kind: "change", design: "0a1b2c3d", rev: 2, ops: [{ op: "explode" }], words: [] } }, { ...view, done: { id: work, kind: "thing", name: "Example", design: { ...hook, script: "x" } } }, { ...view, done: { id: "nope", kind: "takes", nodes: [] } }, { ...view, failed: { kind: "takes", says: 4 } }]) assert.equal(ideas.readView(bad), null);
  assert.equal(ideas.leftWords({ today: 3, most: 20 }), "17 of 20 asks left today.");
  assert.equal(ideas.leftWords({ today: 20, most: 20 }), "Today's asks are used up.");
  assert.deepEqual([ideas.sureWords({ sure: "guess" }), ideas.sureWords({ sure: "known" }), ideas.sureWords({ sure: "mine" })], ["My best guess at the insides", "A well-known mechanism, simplified", null]);
});

test("the tree is read strictly and walked: the four under a take, the way back to the start, and the group new takes belong to", () => {
  const node = (/** @type {string} */ id, /** @type {string | null} */ parent) => ({ id, parent, name: `Example ${id}`, why: "Example reason", design: hook });
  const tree = ideas.readTree({ tree: { request: "Example hook", nodes: [node("n1", null), node("n2", null), node("n3", "n2"), node("n4", "n2"), node("n5", "n4")] } });
  assert.deepEqual(ideas.childrenOf(tree, null).map((/** @type {any} */ one) => one.id), ["n1", "n2"]);
  assert.deepEqual(ideas.childrenOf(tree, "n2").map((/** @type {any} */ one) => one.id), ["n3", "n4"]);
  assert.deepEqual(ideas.pathTo(tree, "n4").map((/** @type {any} */ one) => one.id), ["n2", "n4"]);
  assert.deepEqual(ideas.pathTo(tree, null), []);
  assert.deepEqual([ideas.groupOf(tree, ["n5"]), ideas.groupOf(tree, ["n1"]), ideas.groupOf(tree, ["n9"])], ["n4", null, null]);
  assert.equal(ideas.readTree({ tree: null }), null);
  assert.equal(ideas.readTree({ tree: { request: "Example", nodes: [{ ...node("n1", null), design: { ...hook, run: "x" } }] } }), undefined);
  assert.equal(ideas.readTree("nope"), undefined);
});

test("the phone asks the hub's own routes, says the hub's own words when refused, and knows off from broken", async () => {
  /** @type {string[]} */
  const calls = [];
  /** @type {Record<string, { status: number; json: unknown } | null>} */
  const replies = { "GET /api/forge/ideas": { status: 404, json: { error: "off" } }, "POST /api/forge/ideas/takes": { status: 429, json: { error: "Example: today's are used up" } }, "POST /api/forge/ideas/change": { status: 202, json: { work } }, "POST /api/forge/ideas/thing": null, "DELETE /api/forge/ideas/tree": { status: 200, json: { tree: null } }, "GET /api/forge/ideas/tree": { status: 200, json: { tree: null } } };
  const hub = ideas.createIdeas(async (/** @type {string} */ method, /** @type {string} */ path, /** @type {unknown} */ body) => (calls.push(`${method} ${path} ${JSON.stringify(body ?? null)}`), replies[`${method} ${path}`] ?? null));
  assert.equal(await hub.view(), "off");
  assert.deepEqual(await hub.takes("Example hook", null), { ok: false, words: "Example: today's are used up" });
  assert.deepEqual(await hub.change("0a1b2c3d", 2, "Example thicker"), { ok: true });
  assert.deepEqual(await hub.thing("Example lock"), { ok: false, words: "The hub didn't answer." });
  await hub.landed(work);
  assert.equal(await hub.clear(), true);
  assert.equal(await hub.tree(), null);
  assert.deepEqual(calls, ["GET /api/forge/ideas null", 'POST /api/forge/ideas/takes {"request":"Example hook","from":null}', 'POST /api/forge/ideas/change {"id":"0a1b2c3d","rev":2,"request":"Example thicker"}', 'POST /api/forge/ideas/thing {"request":"Example lock"}', `DELETE /api/forge/ideas/done/${work} null`, "DELETE /api/forge/ideas/tree null", "GET /api/forge/ideas/tree null"]);
});

test("being logged out is told apart from a hub that's away, so a request isn't said to be going for ever", async () => {
  const replying = (/** @type {any} */ reply) => ideas.createIdeas(async () => reply);
  assert.equal(await replying({ status: 401, json: { error: "x" } }).view(), "login");
  assert.equal(await replying(null).view(), null);
  assert.deepEqual(await replying({ status: 401, json: { error: "raw words" } }).takes("Example hook", null), { ok: false, words: "Log in on the hub's main page first, then come back." });
  const going = { kind: "takes", state: "working" };
  assert.deepEqual([ideas.workWords(going, null), ideas.workWords(going, ideas.lostWords)], [ideas.workingWords.takes, ideas.lostWords]);
});

test("pulled apart, every part moves away from the middle, none stays put, and at nought nothing moves", () => {
  const boxes = [
    { id: "base", min: [-20, -20, 0], max: [20, 20, 4] },
    { id: "lid", min: [-20, -20, 4], max: [20, 20, 8] },
    { id: "pin", min: [-2, -2, 0], max: [2, 2, 8] },
    { id: "knob", min: [18, -3, 2], max: [30, 3, 6] },
  ];
  const none = apart.apartOffsets(boxes, 0);
  assert.ok(Object.values(none).every((/** @type {number[]} */ by) => by.every((one) => one === 0)));
  const full = apart.apartOffsets(boxes, 1);
  for (const box of boxes) assert.ok(Math.hypot(...full[box.id]) >= apart.apartLeast * 0.9, `${box.id} moved ${Math.hypot(...full[box.id])}`);
  assert.ok(full.lid[2] > full.base[2] && full.knob[0] > 10);
  assert.ok(Object.values(full).every((/** @type {number[]} */ by) => by[2] >= 0), "nothing is pushed down into the bed");
  const half = apart.apartOffsets(boxes, 0.5);
  assert.ok(Math.abs(half.knob[0] - full.knob[0] / 2) < 1e-9);
  assert.deepEqual(apart.apartOffsets([], 1), {});
  assert.deepEqual(apart.boundsOf(boxes), { min: [-20, -20, 0], max: [30, 20, 8] });
});

test("a photo is shrunk to 1600 on its long side before it goes, and goes with a yes for that one photo", async () => {
  assert.deepEqual(ideas.photoSize(4000, 3000), { width: 1600, height: 1200 });
  assert.deepEqual(ideas.photoSize(3000, 4000), { width: 1200, height: 1600 });
  assert.deepEqual(ideas.photoSize(800, 600), { width: 800, height: 600 });
  assert.deepEqual(ideas.photoSize(0, 0), { width: 0, height: 0 });
  /** @type {unknown[]} */
  const sent = [];
  const hub = ideas.createIdeas(async () => null, async (/** @type {unknown} */ photo) => (sent.push(photo), sent.length === 1 ? { status: 202, json: { work } } : { status: 429, json: { error: "Example: used up" } }));
  assert.deepEqual(await hub.photo("example-photo"), { ok: true });
  assert.deepEqual(await hub.photo("example-photo"), { ok: false, words: "Example: used up" });
  assert.deepEqual(sent, ["example-photo", "example-photo"]);
  /** @type {any[]} */
  const calls = [];
  let limited = false;
  const before = globalThis.fetch;
  globalThis.fetch = /** @type {any} */ (async (/** @type {string} */ url, /** @type {any} */ options) => (calls.push([url, options.method, options.headers, options.credentials, options.body]), (limited = options.signal instanceof AbortSignal), { status: 202, json: async () => ({ work }) }));
  try {
    assert.deepEqual(await ideas.sendPhoto("example-photo"), { status: 202, json: { work } });
  } finally {
    globalThis.fetch = before;
  }
  assert.deepEqual(calls, [["/api/forge/ideas/photo", "POST", { "content-type": "image/jpeg", "photo-yes": "this-photo" }, "same-origin", "example-photo"]]);
  assert.equal(limited, true, "and it isn't waited on for ever");
});
