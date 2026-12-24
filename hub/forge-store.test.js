// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { bundled, part } from "./forge-rig.js";

const store = await bundled("./src/forge/store.ts");
const model = await bundled("./src/forge/model.ts");
const api = await bundled("./src/forge/api.ts");

const two = () => ({ ...model.emptyDesign(), parts: [part("a", { kind: "box", size: [20, 20, 20] }), part("b", { kind: "cylinder", r: 4, h: 30 })] });

test("a change is one step of undo with its own words, a refused one says why and changes nothing, and a run of one drag is one step", () => {
  const start = store.initialState(two());
  const moved = store.applied(start, [{ op: "move", id: "a", at: [5, 0, 0] }]);
  assert.deepEqual([moved.past.length, moved.edits, store.isDirty(moved), moved.say, moved.past[0].label], [1, 1, true, null, "Moved Example a to 5, 0, 0."]);
  const refused = store.applied(moved, [{ op: "set", id: "a", path: [], key: "size.0", value: 0 }]);
  assert.deepEqual([refused.edits, refused.design === moved.design, /has to be from 0\.05/.test(refused.say)], [1, true, true]);
  let pulled = moved;
  for (const value of [21, 22, 23]) pulled = store.applied(pulled, [{ op: "set", id: "a", path: [], key: "size.0", value }], { merge: "pull:a:x+", label: "resizing Example a", say: `${value} mm` });
  assert.deepEqual([pulled.past.length, pulled.say, pulled.design.parts[0].shape.size[0]], [2, "23 mm", 23]);
  const back = store.undo(pulled);
  assert.deepEqual([back.design.parts[0].shape.size[0], back.say, store.canRedo(back)], [20, "Undid: resizing Example a", true]);
  assert.equal(store.redo(back).design.parts[0].shape.size[0], 23);
  assert.equal(store.undo(store.undo(back)).past.length, 0);
});

test("Cut out and Join wait for a second part to be tapped, and tapping empty space stops them", () => {
  const picked = store.select(store.initialState(two()), "a");
  const tool = store.pickTool(picked, { kind: "cut", id: "a" });
  assert.equal(store.hintOf(tool), "Tap the part to cut out of Example a");
  assert.equal(store.tapPart(tool, "a").tool, null, "tapping the same part isn't a cut");
  assert.equal(store.cancel(tool).tool, null);
  const cut = store.tapPart(tool, "b");
  assert.deepEqual([cut.design.parts.map((/** @type {any} */ one) => one.id), cut.design.parts[0].shape.kind, cut.selected, cut.tool, cut.past.length], [["a"], "cut", "a", null, 1]);
  assert.deepEqual(store.undo(cut).design.parts.map((/** @type {any} */ one) => one.id), ["a", "b"]);
  assert.equal(store.hintOf(store.pickTool(picked, { kind: "join", id: "a" })), "Tap the part to join to Example a");
  assert.equal(store.tapPart(picked, "b").selected, "b", "with no tool, a tap picks");
  assert.equal(store.applied(picked, [{ op: "remove", id: "a" }]).selected, null, "a part that's gone isn't selected");
});

test("opening, saving and a change from outside keep the page and the hub in step", () => {
  const opened = store.openDesign(store.initialState(), { id: "0000000a", name: "Example hook", rev: 3 }, two());
  assert.deepEqual([store.isDirty(opened), opened.past.length, opened.opened], [false, 0, 1]);
  const edited = store.applied(opened, [{ op: "gap", value: 0.4 }]);
  assert.equal(store.isDirty(store.savedAs(edited, "0000000a", 4, edited.edits)), false);
  assert.equal(store.isDirty(store.savedAs(edited, "0000000a", 4, edited.edits - 1)), true, "a save that was sent before the last change leaves it unsaved");
  const theirs = { ...two(), gap: 0.5 };
  const taken = store.outside(opened, { rev: 4, name: "Example hook", design: theirs, by: "jarvis" });
  assert.deepEqual([taken.design.gap, taken.doc.rev, taken.say, store.isDirty(taken), store.undo(taken).design.gap], [0.5, 4, "Jarvis changed this: Undo goes back", false, 0.3]);
  const both = store.outside(edited, { rev: 4, name: "Example hook", design: theirs, by: "claude" });
  assert.deepEqual([both.design.gap, both.say, store.undo(both).design.gap], [0.4, "Claude changed this too: Undo shows that version", 0.5]);
  assert.equal(store.forgotten(opened).doc.id, null);
  assert.equal(store.isDirty(store.forgotten(opened)), true, "a design the hub no longer has is saved again as new");
});

test("the copy kept for a reload is read back through the strict reader, and names are found and checked", () => {
  const state = store.applied(store.initialState(two(), { id: "0000000a", name: "Example hook", rev: 2 }), [{ op: "gap", value: 0.4 }]);
  const kept = JSON.parse(JSON.stringify(store.toKeep(state)));
  const back = store.restored(store.fromKept(kept));
  assert.deepEqual([back.design.gap, back.doc, store.isDirty(back)], [0.4, { id: "0000000a", name: "Example hook", rev: 2 }, true]);
  assert.equal(store.fromKept({ ...kept, design: { ...kept.design, extra: 1 } }), null);
  assert.equal(store.fromKept({ ...kept, doc: { ...kept.doc, id: "../x" } }), null);
  assert.equal(store.fromKept({ ...kept, doc: { ...kept.doc, name: "<b>" } }), null);
  assert.equal(store.newName(["Design 1", "Design 2"]), "Design 3");
  assert.equal(store.freeName("Hook", ["Hook", "Hook 2"]), "Hook 3");
  assert.equal(store.readName("  My   hook "), "My hook");
  assert.equal(store.readName("<hook>"), null);
});

test("the hub's replies are read strictly, and a 401, a 404, a stale save and a silent hub each say their own thing", async () => {
  const design = two();
  const summary = { id: "0000000a", name: "Example hook", rev: 2, changed: "2026-12-24T12:00:00.000Z", by: "phone", parts: 2, joints: 0 };
  assert.deepEqual(api.readListing({ designs: [summary], open: "0000000a", most: 40 }), { designs: [summary], open: "0000000a", most: 40 });
  assert.equal(api.readListing({ designs: [{ ...summary, id: "nope" }], open: null }), null);
  assert.equal(api.readSaved({ ...summary, design: { ...design, extra: true } }), null);
  assert.deepEqual(api.readSaved({ ...summary, design }).design, design);
  /** @param {{ status: number, json: unknown } | null} reply */
  const hub = (reply) => api.createHub(async () => reply);
  assert.deepEqual(await hub(null).list(), { ok: false, why: "offline", words: api.offlineWords });
  assert.equal((await hub({ status: 401, json: {} }).list()).why, "login");
  assert.equal((await hub({ status: 404, json: { error: "There's no saved design with that id" } }).get("0000000a")).why, "gone");
  const stale = await hub({ status: 409, json: { error: "That design has changed since it was read", current: { rev: 5, name: "Example hook", design, by: "jarvis" } } }).save("0000000a", 2, { design });
  assert.deepEqual([stale.why, stale.current.rev], ["stale", 5]);
  assert.equal((await hub({ status: 200, json: { designs: "x" } }).list()).why, "odd");
  /** @type {any[]} */
  const asked = [];
  const real = api.createHub(async (/** @type {string} */ method, /** @type {string} */ path, /** @type {unknown} */ sent) => {
    asked.push([method, path, sent]);
    return { status: 200, json: { design: summary, rev: 2 } };
  });
  await real.add("Example hook", design);
  await real.save("0000000a", 2, { design });
  await real.copy("0000000a");
  assert.deepEqual(asked.map(([method, path]) => `${method} ${path}`), ["POST /api/forge/designs", "PUT /api/forge/designs/0000000a", "POST /api/forge/designs/0000000a/copy"]);
  assert.deepEqual(asked[1][2], { rev: 2, design });
});
