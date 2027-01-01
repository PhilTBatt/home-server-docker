// @ts-check
import "./quick-clock.js";
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";
import { classed, kept, tap, Thing, wait } from "./pc-rig.js";

const made = await build({
  stdin: {
    contents: ["circuits", "pc", "forge"].map((one) => `export { Studio as ${one} } from "./src/${one}/ui/studio.tsx"; export { createHub as ${one}Hub, damaged as ${one}Damaged } from "./src/${one}/api.ts"; export * as ${one}Store from "./src/${one}/store.ts";`).join("\n") + 'export { emptyCircuit } from "./src/circuits/model.ts"; export { starters } from "./src/pc/starters.ts"; export { emptyDesign } from "./src/forge/model.ts"; export { newPartOps } from "./src/forge/makers.ts"; export { render, h } from "preact";',
    resolveDir: new URL(".", import.meta.url).pathname,
    loader: "ts",
  },
  bundle: true,
  format: "esm",
  write: false,
  logLevel: "silent",
});
const lib = await import(`data:text/javascript;base64,${Buffer.from(made.outputFiles[0].text).toString("base64")}`);
const quiet = console.error;
console.error = (...words) => (/WebGL/.test(String(words[0])) ? undefined : quiet(...words));

/** @type {Map<string, Set<(event: any) => void>>} */
const heard = new Map();
/** @type {{ work: () => unknown, ms: number }[]} */
const often = [];
const listens = {
  addEventListener: (/** @type {string} */ type, /** @type {(event: any) => void} */ work) => void (heard.get(type) ?? heard.set(type, new Set()).get(type))?.add(work),
  removeEventListener: (/** @type {string} */ type, /** @type {(event: any) => void} */ work) => void heard.get(type)?.delete(work),
};
Object.assign(document, listens);
Object.assign(window, listens, { setTimeout: (/** @type {() => void} */ work, /** @type {number} */ ms = 0) => setTimeout(work, ms / 10), setInterval: (/** @type {() => unknown} */ work, /** @type {number} */ ms) => often.push({ work, ms }), clearInterval: (/** @type {number} */ id) => void (often[id - 1] = { work: () => undefined, ms: 0 }) });
Object.assign(globalThis, { ResizeObserver: class { observe() {} disconnect() {} }, Worker: class { postMessage() {} terminate() {} addEventListener() {} } });
/** @param {string} type @param {any} [target] */
function happens(type, target = null) {
  let stopped = false;
  for (const work of [...(heard.get(type) ?? [])]) work({ type, target, preventDefault: () => (stopped = true), stopPropagation() {} });
  return stopped;
}
const look = async () => {
  for (const one of often.filter((each) => each.ms === 5000)) await one.work();
  await wait(20);
};
/** @param {() => boolean} ready @param {string} what */
async function until(ready, what) {
  for (let turn = 0; turn < 400 && !ready(); turn += 1) await wait(10);
  assert.ok(ready(), `it never came to ${what}`);
}
const shownAs = (/** @type {"visible" | "hidden"} */ state) => Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
const link = (/** @type {string} */ words) => ({ closest: (/** @type {string} */ which) => (which.startsWith("a[href") ? { textContent: ` ${words} ` } : null) });

/** @type {any} */
let hands = null;
const holding = [{ id: "bench", name: "Bench", render: (/** @type {any} */ props) => ((hands = props), null) }];
const coding = lib.starters[0].build;
/** @type {Record<string, any>} */
const studios = {
  circuits: { p: "cs", key: "cs-unsaved", url: "/api/circuits", list: "circuits", what: "circuit", file: "circuits.json", extra: { lessons: [] }, counts: { parts: 0, wires: 0 }, props: { views: holding, start: { inside: true, tab: "build", moved: false } }, names: { called: "stu-title-words", status: "stu-status" }, blank: lib.emptyCircuit, edit: (/** @type {number} */ k) => hands.apply((/** @type {any} */ state) => lib.circuitsStore.place(state, "resistor", `a${3 + 6 * k}`)), marks: (/** @type {any} */ one) => one.parts.length },
  pc: { p: "pc", key: "pc-unsaved", url: "/api/pc", list: "builds", what: "build", file: "pc.json", extra: {}, counts: { parts: 0, plugs: 0 }, props: { stage: holding[0].render }, names: { called: "stu-title-words", status: "stu-status" }, blank: () => structuredClone(coding), edit: (/** @type {number} */ k) => hands.edit((/** @type {any} */ state) => lib.pcStore.setHave(state.build.parts.length === 0 ? { ...state, build: coding } : state, coding.parts[k].id, "owned", null)), marks: (/** @type {any} */ one) => one.parts.filter((/** @type {any} */ part) => part.have === "owned").length },
  forge: { p: "fg", key: "fg-unsaved", url: "/api/forge/designs", list: "designs", what: "design", file: "forge.json", extra: {}, counts: { parts: 0, joints: 0 }, props: { forge: { build: () => new Promise(() => {}), check: async () => ({ kind: "checked", checks: [] }), stop() {} }, start: { inside: true, tab: "build", moved: false }, panels: [{ id: "hands", use: (/** @type {any} */ props) => ((hands = props), null) }] }, names: { called: "stu-title-words", status: "stu-status" }, blank: lib.emptyDesign, edit: (/** @type {number} */ k, /** @type {any} */ root) => {
    const kind = ["box", "cylinder", "sphere"][k];
    const tile = root.find((/** @type {any} */ one) => one.attributes["data-maker"] === kind);
    if (tile !== null) tile.fire("click");
    else hands.apply(lib.newPartOps(hands.design, kind, {}).ops);
  }, marks: (/** @type {any} */ one) => one.parts.length },
};

/** @param {string} name */
function hubFor(name) {
  const s = studios[name];
  const at = "2026-12-28T03:00:00.000Z";
  /** @type {any} */
  const mine = { things: new Map(), open: null, damaged: false, down: false, out: false, lose: null, hold: null, release: () => undefined, late: null, arrive: () => undefined, heard: null, asked: [], next: 1 };
  const summary = (/** @type {any} */ one) => ({ id: one.id, name: one.name, rev: one.rev, changed: at, by: "phone", ...s.counts });
  const listing = () => ({ [s.list]: [...mine.things.values()].map(summary), open: mine.open, most: 30, ...s.extra });
  const full = (/** @type {any} */ one) => ({ id: one.id, name: one.name, rev: one.rev, changed: at, by: "phone", [s.what]: one.thing });
  mine.put = (/** @type {string} */ called, /** @type {any} */ thing, id = String(mine.next++).padStart(8, "0")) => {
    mine.things.set(id, { id, name: called, rev: 1, thing: structuredClone(thing) });
    return id;
  };
  const answer = (/** @type {string} */ method, /** @type {string} */ path, /** @type {any} */ body, /** @type {any} */ saving) => {
    if (path === "/api/parts") return [404, {}];
    if (path.endsWith("/checks")) return [200, {}];
    if (mine.damaged) return [409, { error: "The file can't be read", damaged: true }];
    if (path.endsWith("/open") || path.endsWith("/live")) {
      if (method === "PUT") return (mine.open = body.id), [200, { open: body.id }];
      const open = mine.things.get(mine.open);
      return [200, { open: open === undefined ? null : full(open), frame: null }];
    }
    if (path === s.url && method === "GET") return [200, listing()];
    if (path === s.url) {
      const known = saving?.key === undefined ? undefined : mine.things.get(saving.key.slice(0, 8));
      if (known !== undefined && known.rev !== 1) return [409, { error: "changed", current: full(known) }];
      if (known !== undefined) Object.assign(known, { rev: 2, name: body.name, thing: body[s.what] });
      const one = known ?? mine.things.get(mine.put(body.name, body[s.what], saving?.key?.slice(0, 8)));
      return [201, { [s.what]: summary(one), rev: one.rev }];
    }
    const copied = /([0-9a-f]{8})\/copy$/.exec(path)?.[1];
    if (copied !== undefined) {
      const from = mine.things.get(copied);
      return [201, { [s.what]: summary(mine.things.get(mine.put(`${from.name} copy`, from.thing))), rev: 1 }];
    }
    const one = mine.things.get(path.slice(s.url.length + 1));
    if (one === undefined) return [404, { error: "gone" }];
    if (method === "DELETE") return mine.things.delete(one.id), [200, listing()];
    if (method === "GET") return [200, full(one)];
    if (body.rev !== one.rev) return [409, { error: "changed", current: { ...full(one), id: undefined } }];
    Object.assign(one, { rev: one.rev + 1, name: body.name ?? one.name, thing: body[s.what] ?? one.thing });
    return [200, { [s.what]: summary(one), rev: one.rev }];
  };
  mine.hub = lib[`${name}Hub`](async (/** @type {string} */ method, /** @type {string} */ path, /** @type {any} */ body, /** @type {any} */ saving) => {
    const line = `${method} ${path}`;
    mine.asked.push(line);
    if (mine.hold?.test(line)) await new Promise((done) => (mine.release = done));
    mine.heard?.(line);
    if (mine.down) return null;
    if (mine.out) return { status: 401, json: { error: "Log in first" } };
    const [status, json] = JSON.parse(JSON.stringify(answer(method, path, body, saving)));
    if (mine.late?.test(line)) await new Promise((done) => (mine.arrive = done));
    return mine.lose?.test(line) ? null : { status, json };
  });
  mine.saves = () => mine.asked.filter((/** @type {string} */ line) => /^(POST|PUT) /.test(line) && !/open$|checks$|live$/.test(line)).length;
  mine.has = () => [...mine.things.values()].map((/** @type {any} */ one) => [one.name, s.marks(one.thing)]);
  return mine;
}

/** @type {Thing | null} */
let shown = null;
/** @param {string} name @param {any} hub @param {any} [props] @returns {Promise<Thing>} */
async function page(name, hub, props = {}) {
  if (shown !== null) lib.render(null, shown);
  const root = (shown = new Thing("main"));
  const before = hub.asked.length;
  lib.render(lib.h(lib[name], { ...studios[name].props, hub: hub.hub, ...props }), root);
  await until(() => (heard.get("pagehide")?.size ?? 0) > 0 && hub.asked.length > before && !root.textContent.includes("Loading your"), "being open");
  await wait(20);
  return root;
}
const text = (/** @type {Thing} */ root, /** @type {string} */ name) => root.find(classed(name))?.textContent ?? null;
const see = (/** @type {string} */ name, /** @type {Thing} */ root) => ({ called: text(root, studios[name].names?.called ?? `${studios[name].p}-name-only`), status: text(root, studios[name].names?.status ?? `${studios[name].p}-status`), line: text(root, `${studios[name].p}-line-bad`), say: text(root, `${studios[name].p}-line-say`) });
const at = (/** @type {string} */ name, /** @type {Thing} */ root, /** @type {string} */ words) => until(() => see(name, root).status === words, `saying ${words}`);
const keptBy = (/** @type {string} */ name) => JSON.parse(kept.get(studios[name].key) ?? "null");
const button = (/** @type {string} */ words) => (/** @type {Thing} */ one) => one.nodeName === "button" && (one.textContent === words || one.attributes["aria-label"] === words);
/** @param {string} name @param {Thing} root */
async function sheet(name, root) {
  const saved = /** @type {Record<string, string>} */ ({ circuits: "Saved circuits", pc: "Your builds", forge: "Saved designs" })[name];
  if (saved !== undefined) {
    tap(root, classed("stu-title-button"));
    await wait(20);
    tap(root, button(saved));
    return wait(20);
  }
  tap(root, classed(`${studios[name].p}-name`));
  await wait(20);
}
/** @param {string} name @param {Thing} root @param {string} to */
async function rename(name, root, to) {
  await sheet(name, root);
  tap(/** @type {Thing} */ (root.find(classed(`${studios[name].p}-saved-card-acts`))), button("Rename"));
  await wait(20);
  const field = /** @type {any} */ (root.find(classed(`${studios[name].p}-rename-field`)));
  field.value = to;
  field.fire("input");
  await wait(20);
  root.find(classed(`${studios[name].p}-rename`))?.fire("submit");
}
/** @param {string} name @param {Thing} root */
async function startNew(name, root) {
  if (name === "pc") {
    tap(root, classed("stu-title-button"));
    await wait(20);
    return tap(root, button("New build"));
  }
  await sheet(name, root);
  tap(/** @type {Thing} */ (root.find(classed(`${studios[name].p}-sheet`))), (one) => classed(`${studios[name].p}-tall`)(one) && !one.textContent.startsWith("Lessons"));
}
/** @param {string} name */
const holdOn = (name) => (name === "forge" ? { panels: [{ id: "hands", use: (/** @type {any} */ props) => ((hands = props), null) }] } : {});
const change = (/** @type {(state: any) => any} */ work) => (hands.edit ?? hands.apply)(work);
/** @param {string} words @param {(name: string) => Promise<void>} work */
const each = (words, work) => {
  for (const name of Object.keys(studios))
    test(`${words} (${name})`, async (t) => {
      kept.clear();
      shownAs("visible");
      often.length = 0;
      t.after(() => {
        if (shown !== null) lib.render(null, shown);
        shown = null;
      });
      await work(name);
    });
};

each("a damaged file is said to be damaged, never to be empty: what's open stays, a change is kept in the tab, and it all saves by itself once the file's mended", async (name) => {
  const s = studios[name];
  const hub = hubFor(name);
  hub.open = hub.put("Night light", s.blank());
  await page(name, hub);
  hub.damaged = true;
  await look();
  assert.deepEqual([see(name, /** @type {Thing} */ (shown)).status, see(name, /** @type {Thing} */ (shown)).line], ["Can't save", lib[`${name}Damaged`]], "within one look");
  const root = await page(name, hub);
  const after = see(name, root);
  assert.deepEqual([after.called, after.status, after.line], ["Night light", "Can't save", lib[`${name}Damaged`]], "and a reload doesn't put it away for an empty one");
  assert.match(after.line ?? "", new RegExp(`damaged.*left as it is.*this tab only.*api/data/${s.file.replace(".", "\\.")}`));
  s.edit(0, root);
  await until(() => keptBy(name).dirty, "being kept in the tab");
  assert.deepEqual([hub.has(), keptBy(name).dirty, s.marks(keptBy(name)[s.what])], [[["Night light", 0]], true, 1]);
  assert.equal(happens("beforeunload"), true, "shutting the tab now would lose it, so it asks first");
  await page(name, hub);
  hub.damaged = false;
  await at(name, /** @type {Thing} */ (shown), "Saved");
  assert.deepEqual([hub.has(), see(name, /** @type {Thing} */ (shown)).status, see(name, /** @type {Thing} */ (shown)).line], [[["Night light", 1]], "Saved", null]);
});

each("a hub that doesn't answer a look never makes a damaged file look mended", async (name) => {
  const s = studios[name];
  const hub = hubFor(name);
  hub.open = hub.put("Night light", s.blank());
  const root = await page(name, hub);
  hub.damaged = true;
  await look();
  hub.down = true;
  await look();
  assert.deepEqual([see(name, root).status, see(name, root).line], ["Can't save", lib[`${name}Damaged`]]);
  hub.down = false;
  hub.damaged = false;
  await look();
  assert.deepEqual([see(name, root).status, see(name, root).line], ["Saved", null]);
});

each("once the hub's answered that the file's well, nothing on the page goes on saying it's damaged", async (name) => {
  const s = studios[name];
  const hub = hubFor(name);
  hub.open = hub.put("Night light", s.blank());
  await page(name, hub);
  hub.damaged = true;
  const root = await page(name, hub);
  assert.equal(see(name, root).status, "Can't save");
  hub.damaged = false;
  hub.hold = new RegExp(`^GET ${s.url}$`);
  await look();
  assert.deepEqual([see(name, root).status, see(name, root).line], ["Saved", null], "a look's enough, with the list still on its way");
  hub.hold = null;
  hub.release();
  await wait(20);
  s.edit(0, root);
  hub.damaged = true;
  await at(name, root, "Can't save");
  hub.damaged = false;
  hub.hold = /^PUT .*\d{8}$/;
  await sheet(name, root);
  assert.equal(see(name, root).line, null);
  assert.doesNotMatch(root.find(classed(`${s.p}-sheet`))?.textContent ?? "", /can't be read/);
  hub.hold = null;
  hub.release();
  await at(name, root, "Saved");
});

each("opened while the hub's away, he's logged out, the file's damaged or the last one didn't come, it finds his last one by itself, and nothing's left saying there was trouble", async (name) => {
  const s = studios[name];
  for (const [trouble, value] of [["down", true], ["out", true], ["damaged", true], ["lose", /^GET .*\d{8}$/]]) {
    kept.clear();
    const hub = hubFor(name);
    hub.open = hub.put("Night light", s.blank());
    hub[String(trouble)] = value;
    const root = await page(name, hub);
    assert.notEqual(see(name, root).called, "Night light");
    assert.notEqual(see(name, root).line, null, String(trouble));
    hub[String(trouble)] = trouble === "lose" ? null : false;
    if (name !== "circuits") await look();
    await until(() => see(name, root).called === "Night light", `opening his last one: ${trouble}`);
    await wait(20);
    assert.deepEqual([see(name, root).status, see(name, root).line], ["Saved", null], String(trouble));
  }
  kept.clear();
  const empty = hubFor(name);
  empty.out = true;
  const root = await page(name, empty);
  assert.equal(see(name, root).status, "Not logged in");
  empty.out = false;
  if (name !== "circuits") await look();
  await until(() => /^New/.test(see(name, root).status) && see(name, root).line === null, "being logged in, with nothing saved to open");
});

each("a hub that's back is asked the moment the signal returns or the page is looked at, once at a time, and never after he's left", async (name) => {
  const s = studios[name];
  const lists = (/** @type {any} */ hub) => hub.asked.filter((/** @type {string} */ line) => line === `GET ${s.url}`).length;
  for (const event of ["online", "visibilitychange"]) {
    kept.clear();
    const hub = hubFor(name);
    hub.open = hub.put("Night light", s.blank());
    hub.down = true;
    const root = await page(name, hub);
    hub.down = false;
    happens(event);
    await wait(40);
    assert.equal(see(name, root).called, "Night light", event);
  }
  kept.clear();
  const hub = hubFor(name);
  hub.down = true;
  await page(name, hub);
  hub.hold = new RegExp(`^GET ${s.url}$`);
  const before = lists(hub);
  happens("visibilitychange");
  await wait(10);
  if (name === "circuits") happens("visibilitychange");
  await wait(10);
  assert.equal(lists(hub), before + 1);
  hub.hold = null;
  hub.release();
  await wait(20);
  lib.render(null, shown);
  shown = null;
  const left = hub.asked.length;
  await look();
  await wait(700);
  assert.equal(hub.asked.length, left);
});

each("a new one he's started while the hub was away, or while his last one was on its way, is never swapped for it", async (name) => {
  const s = studios[name];
  for (const when of ["before", "during"]) {
    kept.clear();
    const hub = hubFor(name);
    hub.open = hub.put("Night light", s.blank());
    hub.down = true;
    const root = await page(name, hub);
    const asked = () => hub.asked.includes(`GET ${s.url}/${hub.open}`);
    if (when === "during") {
      hub.down = false;
      hub.hold = /^GET .*\d{8}$/;
      happens("visibilitychange");
      await until(asked, "asking for the last one");
    }
    await startNew(name, root);
    await wait(20);
    hub.down = false;
    hub.hold = null;
    hub.release();
    happens("visibilitychange");
    await look();
    await wait(300);
    assert.notEqual(see(name, root).called, "Night light", when);
    assert.match(see(name, root).status, /^New/);
  }
});

each("a change that saved while his last one was still on its way is never put back to how it was, on the page or on the hub", async (name) => {
  const s = studios[name];
  const hub = hubFor(name);
  const id = (hub.open = hub.put("Night light", s.blank()));
  const once = await page(name, hub);
  await at(name, once, "Saved");
  lib.render(null, once);
  hub.late = new RegExp(`^GET ${s.url}/${id}$`);
  hub.asked.length = 0;
  const root = (shown = new Thing("main"));
  lib.render(lib.h(lib[name], { ...s.props, hub: hub.hub }), root);
  await until(() => hub.asked.includes(`GET ${s.url}/${id}`), "asking for the one he had open");
  s.edit(0, root);
  await until(() => hub.has()[0][1] === 1, "his change being on the hub");
  await at(name, root, "Saved");
  hub.late = null;
  hub.arrive();
  await wait(50);
  assert.deepEqual([s.marks(keptBy(name)[s.what]), keptBy(name).doc.rev], [1, 2], "the answer from before his change is left alone");
  s.edit(1, root);
  await until(() => hub.things.get(id).rev === 3, "the next change being saved");
  await at(name, root, "Saved");
  assert.deepEqual([hub.has(), see(name, root).say], [[["Night light", 2]], null], "and the next one's saved on top of it, with no other screen blamed");
});

each("what he built with the hub away keeps its Undo once it's saved, and a list that was slow to come never swaps it for his last one", async (name) => {
  const s = studios[name];
  const undoOff = (/** @type {Thing} */ root) => root.find((one) => one.attributes["aria-label"] === "Undo")?.attributes.disabled === true;
  for (const when of ["the list after the save", "the list before the save, answered after it"]) {
    kept.clear();
    const hub = hubFor(name);
    hub.open = hub.put("Night light", s.blank());
    hub.down = true;
    const root = await page(name, hub);
    s.edit(0, root);
    await wait(20);
    s.edit(1, root);
    await wait(20);
    assert.equal(undoOff(root), false);
    if (when !== "the list after the save") hub.late = new RegExp(`^GET ${s.url}$`);
    hub.down = false;
    if (hub.late !== null) happens("visibilitychange");
    await until(() => hub.has().length === 2, "being saved");
    await at(name, root, "Saved");
    hub.late = null;
    hub.arrive();
    happens("visibilitychange");
    await wait(300);
    await look();
    assert.deepEqual([undoOff(root), see(name, root).called, s.marks(keptBy(name)[s.what])], [false, hub.has()[1][0], 2], when);
  }
});

test("Build it for real waits for every change to be saved, and never says it couldn't when it could", async (t) => {
  kept.clear();
  shownAs("visible");
  often.length = 0;
  /** @type {string[]} */
  const went = [];
  const { assign } = location;
  Object.assign(location, { assign: (/** @type {string} */ address) => void went.push(address) });
  t.after(() => {
    Object.assign(location, { assign });
    if (shown !== null) lib.render(null, shown);
    shown = null;
  });
  const s = studios.circuits;
  const hub = hubFor("circuits");
  hub.open = hub.put("Night light", s.blank());
  const root = await page("circuits", hub);
  hub.hold = /^PUT .*\d{8}$/;
  s.edit(0, root);
  await until(() => hub.asked.some((/** @type {string} */ line) => /^PUT .*\d{8}$/.test(line)), "the first save going");
  s.edit(1, root);
  await wait(20);
  tap(root, button("For real"));
  await wait(20);
  tap(root, button("Build it step by step"));
  await wait(20);
  hub.hold = null;
  hub.release();
  await until(() => hub.has()[0][1] === 2, "both changes being saved");
  await until(() => went.length > 0, "the build opening");
  assert.deepEqual(went.length, 1);
});

test("with guests here an Undo or a Redo in the PC studio says what it did without the money, and with it once they've gone", async (t) => {
  kept.clear();
  shownAs("visible");
  often.length = 0;
  const { fetch } = globalThis;
  let mode = "normal";
  globalThis.fetch = /** @type {any} */ (async () => Response.json({ mode }));
  t.after(() => {
    globalThis.fetch = fetch;
    if (shown !== null) lib.render(null, shown);
    shown = null;
  });
  const hub = hubFor("pc");
  hub.open = hub.put("First tower", coding);
  const root = await page("pc", hub);
  hands.apply([{ op: "budget", pence: 123400 }]);
  await wait(20);
  hands.apply([{ op: "have", id: coding.parts[0].id, have: "owned", paid: 4550 }]);
  await wait(20);
  const press = async (/** @type {string} */ words) => {
    tap(root, button(words));
    await wait(20);
    return see("pc", root).say ?? "";
  };
  assert.match(await press("Undo"), /£45\.50/);
  assert.match(await press("Undo"), /£1,?234/);
  mode = "guest";
  happens("visibilitychange");
  await wait(30);
  assert.doesNotMatch(root.textContent, /£|\d{4}|First tower/, "what's already up goes too, with his build");
  assert.deepEqual([root.find(button("Redo")), root.find(classed("stu-door")) !== null], [null, true]);
  tap(root, (one) => one.nodeName === "button" && /^Ready-made/.test(one.textContent));
  await wait(20);
  tap(root, button("Open a copy of Coding PC"));
  await until(() => root.find(button("Undo")) !== null, "a guest's own copy open");
  hands.apply([{ op: "budget", pence: 123400 }]);
  await wait(20);
  hands.apply([{ op: "have", id: coding.parts[0].id, have: "owned", paid: 4550 }]);
  await wait(20);
  assert.match(await press("Undo"), new RegExp(`^Undid: marked ${coding.parts[0].id} as \\w+$`));
  assert.equal(await press("Undo"), "Undid: set the budget");
  assert.equal(await press("Redo"), "Redid: set the budget");
  assert.match(await press("Redo"), new RegExp(`^Redid: marked ${coding.parts[0].id} as \\w+$`));
  mode = "normal";
  happens("visibilitychange");
  await wait(30);
  assert.match(await press("Undo"), /£45\.50/);
});

test("the Circuit studio asks for his list less and less often while the hub's away", async (t) => {
  const timers = window.setTimeout;
  /** @type {{ ms: number, work: string }[]} */
  const set = [];
  const asks = () => set.filter((one) => one.work === set.find((first) => first.ms === 2000)?.work).map((one) => one.ms);
  window.setTimeout = /** @type {any} */ ((/** @type {() => void} */ work, /** @type {number} */ ms) => (set.push({ ms, work: String(work) }), /** @type {any} */ (timers)(work, ms / 10)));
  t.after(() => {
    window.setTimeout = timers;
    if (shown !== null) lib.render(null, shown);
    shown = null;
  });
  kept.clear();
  const hub = hubFor("circuits");
  hub.down = true;
  await page("circuits", hub);
  await until(() => asks().length >= 3, "asking three times");
  assert.deepEqual(asks().slice(0, 3), [2000, 5000, 15000]);
});

each("the Saved sheet never promises that a new one saves while the file's damaged", async (name) => {
  const s = studios[name];
  const hub = hubFor(name);
  const card = async () => {
    const root = await page(name, hub);
    await sheet(name, root);
    return root.find(classed(`${s.p}-sheet`))?.textContent ?? "";
  };
  assert.match(await card(), /Open now · saves on its first change/);
  hub.damaged = true;
  const words = await card();
  assert.match(words, /Open now · can't save yet/);
  assert.doesNotMatch(words, /saves on its first change|Loading|still saved/);
});

each("a new one whose first save went unanswered is saved once, not twice, with what was added since", async (name) => {
  const s = studios[name];
  const hub = hubFor(name);
  let root = await page(name, hub);
  hub.lose = /^POST /;
  s.edit(0, root);
  await at(name, root, "Not saved");
  assert.deepEqual([hub.things.size, see(name, root).status], [1, "Not saved"]);
  root = await page(name, hub);
  s.edit(1, root);
  await wait(10);
  hub.lose = null;
  await at(name, root, "Saved");
  assert.deepEqual([hub.things.size, hub.has()[0][1], see(name, root).status], [1, 2, "Saved"]);
  await until(() => keptBy(name).doc.key === undefined && !keptBy(name).dirty, "forgetting its key, so the next new one is another");
});

each("a save that went unanswered isn't blamed on another screen, even after a reload, and a real change from one still is", async (name) => {
  const s = studios[name];
  const hub = hubFor(name);
  hub.open = hub.put("Night light", s.blank());
  let root = await page(name, hub);
  hub.lose = /^PUT .*\d$/;
  s.edit(0, root);
  await at(name, root, "Not saved");
  s.edit(1, root);
  await wait(20);
  hub.lose = null;
  root = await page(name, hub);
  await at(name, root, "Saved");
  assert.deepEqual([hub.has()[0][1], see(name, root).say, see(name, root).status], [2, null, "Saved"]);
  const theirs = hub.things.get(hub.open);
  Object.assign(theirs, { rev: theirs.rev + 1, thing: s.blank() });
  s.edit(2, root);
  await until(() => see(name, root).say !== null, "saying something");
  assert.match(see(name, root).say ?? "", /^Another screen changed this too: Undo shows that version/);
  await until(() => hub.has()[0][1] === 3, "his staying, and being saved");
});

each("what's just been changed is sent the moment the page is left or put away, not after the usual wait", async (name) => {
  const s = studios[name];
  const hub = hubFor(name);
  const root = await page(name, hub);
  s.edit(0, root);
  assert.equal(happens("beforeunload"), false, "it can be sent on the way out, so there's nothing to ask");
  happens("pagehide");
  await wait(5);
  assert.deepEqual(hub.has().map((/** @type {any} */ one) => one[1]), [1]);
  await wait(30);
  s.edit(1, root);
  shownAs("hidden");
  happens("visibilitychange");
  await wait(5);
  assert.equal(hub.has()[0][1], 2);
  shownAs("visible");
  await at(name, root, "Saved");
  hub.hold = /^PUT .*\w{8}$/;
  s.edit(2, root);
  await at(name, root, "Saving…");
  const before = hub.saves();
  shownAs("hidden");
  happens("visibilitychange");
  await wait(20);
  assert.equal(hub.saves(), before, "one save at a time");
  hub.hold = null;
  hub.release();
  await until(() => hub.has()[0][1] === 3, "holding the last change");
});

each("leaving asks first with no signal, with a change made after the one that's on its way, and with more than the browser will carry on its own", async (name) => {
  const s = studios[name];
  const hub = hubFor(name);
  hub.open = hub.put("Night light", s.blank());
  const root = await page(name, hub, holdOn(name));
  hub.out = true;
  await look();
  assert.deepEqual([see(name, root).status, happens("beforeunload")], ["Not logged in", false], "nothing's been changed, so there's nothing to lose");
  s.edit(0, root);
  assert.equal(happens("beforeunload"), true, "it can't be saved while he's logged out");
  hub.out = false;
  happens("online");
  await at(name, root, "Saved");
  s.edit(1, root);
  assert.equal(happens("beforeunload"), false);
  Object.defineProperty(navigator, "onLine", { configurable: true, value: false });
  assert.equal(happens("beforeunload"), true, "it hasn't failed yet, but it can't get there");
  Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
  hub.hold = /^PUT .*\d{8}$/;
  await at(name, root, "Saving…");
  assert.equal(happens("beforeunload"), false);
  s.edit(2, root);
  await wait(5);
  assert.equal(happens("beforeunload"), true, "only one save goes at a time, so this one would be left behind");
  hub.hold = null;
  hub.release();
  await at(name, root, "Saved");
  change((state) => ({ ...state, [s.what]: { ...state[s.what], note: "£".repeat(30_001) }, edits: state.edits + 1 }));
  await wait(5);
  assert.equal(happens("beforeunload"), true, "too big to be sent without the page");
  await at(name, root, "Saved");
  assert.equal(happens("beforeunload"), false);
});

each("with a save on its way as the page is put away, the change made since is kept in the tab at once and sent as soon as that one's answered, though a phone stops the page's timers; a hub that said no isn't asked twice", async (name) => {
  const s = studios[name];
  const hub = hubFor(name);
  hub.open = hub.put("Night light", s.blank());
  const root = await page(name, hub);
  hub.hold = /^PUT .*\d{8}$/;
  s.edit(0, root);
  await at(name, root, "Saving…");
  const timers = window.setTimeout;
  window.setTimeout = /** @type {any} */ (() => 0);
  shownAs("hidden");
  s.edit(1, root);
  happens("visibilitychange");
  assert.deepEqual([keptBy(name).dirty, s.marks(keptBy(name)[s.what])], [true, 2]);
  hub.hold = null;
  hub.release();
  await until(() => hub.has()[0][1] === 2, "sending the change made since");
  await wait(20);
  hub.down = true;
  const before = hub.saves();
  s.edit(2, root);
  happens("visibilitychange");
  await wait(30);
  assert.equal(hub.saves(), before + 1);
  window.setTimeout = timers;
  hub.down = false;
  shownAs("visible");
  happens("visibilitychange");
  await at(name, root, "Saved");
});

each("a studio that only shows something never saves it, or asks before it's left", async (name) => {
  const s = studios[name];
  const hub = hubFor(name);
  kept.set(s.key, JSON.stringify({ v: 1, doc: { id: hub.put("Night light", s.blank()), name: "Night light", rev: 1 }, [s.what]: s.blank(), dirty: true }));
  await page(name, hub, { readOnly: true });
  hub.damaged = true;
  await look();
  assert.equal(happens("beforeunload"), false);
  hub.damaged = false;
  const before = hub.saves();
  happens("pagehide");
  await wait(120);
  assert.equal(hub.saves(), before);
});

each("leaving asks first only when what's changed can't be counted on to save, and never on the way to log in", async (name) => {
  const s = studios[name];
  const hub = hubFor(name);
  const root = await page(name, hub);
  assert.equal(happens("beforeunload"), false);
  hub.down = true;
  s.edit(0, root);
  await at(name, root, "Not saved");
  assert.equal(happens("beforeunload"), true, "the hub's away");
  hub.down = false;
  hub.out = true;
  s.edit(1, root);
  await at(name, root, "Not logged in");
  assert.equal(happens("beforeunload"), true, "logged out");
  happens("click", link(""));
  assert.equal(happens("beforeunload"), true, "the back arrow leaves it unsaved, so that asks");
  happens("click", link("Log in"));
  assert.equal(happens("beforeunload"), false, "that's what he was told to do, and the tab keeps his work");
  assert.equal(happens("beforeunload"), true, "once");
  hub.out = false;
  happens("online");
  await at(name, root, "Saved");
  assert.equal(happens("beforeunload"), false);
  hub.hold = /^PUT .*\w{8}$/;
  s.edit(2, root);
  await at(name, root, "Saving…");
  assert.equal(happens("beforeunload"), false, "it's on its way, and carries on without the page");
  hub.hold = null;
  hub.release();
});

each("one that's binned on another screen says so, and a change to it says it's saved as a new one", async (name) => {
  const s = studios[name];
  const hub = hubFor(name);
  hub.open = hub.put("Night light", s.blank());
  const root = await page(name, hub);
  hub.things.clear();
  hub.open = null;
  await look();
  assert.match(see(name, root).status, /^New/);
  assert.equal(see(name, root).say, `This ${s.what} was binned on another screen. Change it here and it saves as a new one.`);
  s.edit(0, root);
  await at(name, root, "Saved");
  assert.deepEqual(hub.has(), [["Night light", 1]]);
  hub.things.clear();
  s.edit(1, root);
  const words = `This ${s.what} was binned on another screen, so yours is saved as a new one.`;
  await until(() => see(name, root).say === words, words);
  await until(() => hub.has().length === 1, "being saved again");
  assert.deepEqual(hub.has(), [["Night light", 2]]);
});

each("a new one is kept in the tab with its key before it's sent, and one another screen has changed since its first save went unanswered is taken up, not sent for ever", async (name) => {
  const s = studios[name];
  const hub = hubFor(name);
  const root = await page(name, hub);
  /** @type {string[]} */
  const keys = [];
  hub.heard = (/** @type {string} */ line) => void (line.startsWith("POST") && keys.push(keptBy(name).doc.key));
  hub.lose = /^POST /;
  s.edit(0, root);
  await at(name, root, "Not saved");
  assert.match(String(keys[0]), /^[0-9a-f]{32}$/);
  hub.lose = null;
  const [first] = [...hub.things.values()];
  Object.assign(first, { rev: 2, thing: s.blank() });
  s.edit(1, root);
  await at(name, root, "Saved");
  assert.deepEqual([hub.things.size, hub.has()[0][1], keptBy(name).doc.id], [1, 2, first.id]);
});

each("a save that couldn't be made is tried again by itself, a little longer apart each time, and another screen's change in the way ends the trouble and the wait", async (name) => {
  const s = studios[name];
  const timers = window.setTimeout;
  /** @type {number[]} */
  const waits = [];
  window.setTimeout = /** @type {any} */ ((/** @type {() => void} */ work, /** @type {number} */ ms) => ((ms === 2000 || ms === 5000 || ms === 15000) && waits.push(ms), /** @type {any} */ (timers)(work, ms)));
  try {
    for (const [trouble, words] of [["down", "Not saved"], ["out", "Not logged in"]]) {
      kept.clear();
      const hub = hubFor(name);
      hub.open = hub.put("Night light", s.blank());
      const root = await page(name, hub);
      hub[String(trouble)] = true;
      waits.length = 0;
      s.edit(0, root);
      await until(() => waits.length === 2, "trying again");
      assert.deepEqual([waits, see(name, root).status], [[2000, 5000], words]);
      Object.assign(hub.things.get(hub.open), { rev: 2 });
      hub[String(trouble)] = false;
      let went = 0;
      hub.heard = (/** @type {string} */ line) => void (/^PUT .*\d{8}$/.test(line) && (went += 1) === 1 && (hub.hold = /^PUT .*\d{8}$/));
      await until(() => went === 1, "trying again by itself");
      await at(name, root, "Saving…");
      hub.down = true;
      hub.hold = null;
      hub.heard = null;
      hub.release();
      await until(() => waits.length === 3, "waiting again");
      assert.equal(waits[2], 2000, "the count starts again");
      hub.down = false;
      await at(name, root, "Saved");
      assert.equal(hub.has()[0][1], 1);
    }
  } finally {
    window.setTimeout = timers;
  }
});

each("starting a new one saves everything first: a change made while the last was on its way, and one on top of another screen's; with no hub it's tried once and stays", async (name) => {
  const s = studios[name];
  const hub = hubFor(name);
  hub.open = hub.put("Night light", s.blank());
  let root = await page(name, hub);
  hub.down = true;
  s.edit(0, root);
  await at(name, root, "Not saved");
  const before = hub.saves();
  await startNew(name, root);
  await until(() => /hasn't saved yet, so it's staying open/.test(root.textContent), "saying why it stays");
  assert.deepEqual([hub.saves(), see(name, root).called], [before + 1, "Night light"]);
  hub.down = false;
  hub.hold = /^PUT .*\d{8}$/;
  const over = root.find(classed(`${s.p}-sheet`));
  if (over !== null) tap(over, button("Close"));
  await startNew(name, root);
  await wait(10);
  s.edit(1, root);
  await wait(5);
  hub.hold = null;
  hub.release();
  await until(() => see(name, root).called !== "Night light", "opening a new one");
  assert.deepEqual(hub.has(), [["Night light", 2]]);
  kept.clear();
  root = await page(name, hub);
  Object.assign(hub.things.get(hub.open), { rev: 9 });
  s.edit(2, root);
  await startNew(name, root);
  await until(() => see(name, root).called !== "Night light", "opening a new one");
  assert.deepEqual(hub.has(), [["Night light", 3]]);
});

each("an answer to a save never lands on one that's come up in its place", async (name) => {
  const s = studios[name];
  const hub = hubFor(name);
  hub.open = hub.put("Night light", s.blank());
  const root = await page(name, hub, holdOn(name));
  hub.hold = /^PUT .*\d{8}$/;
  s.edit(0, root);
  await at(name, root, "Saving…");
  change((state) => ({ ...state, doc: { id: null, name: "Another", rev: 0 }, [s.what]: s.blank(), opened: state.opened + 1, edits: 0, savedEdits: 0 }));
  await wait(5);
  hub.hold = null;
  hub.release();
  await wait(30);
  assert.deepEqual([see(name, root).called, keptBy(name).doc.id], ["Another", null]);
  assert.match(see(name, root).status, /^New/);
});

each("a change made while a new name is on its way that never gets there is saved by itself, not left waiting for the next change", async (name) => {
  const s = studios[name];
  const hub = hubFor(name);
  hub.open = hub.put("Night light", s.blank());
  const root = await page(name, hub);
  hub.hold = /^PUT .*\d{8}$/;
  await rename(name, root, "Bedside light");
  await wait(20);
  s.edit(0, root);
  await wait(150);
  assert.deepEqual([hub.has(), hub.saves()], [[["Night light", 0]], 1], "the change waits its turn behind the name");
  hub.down = true;
  hub.hold = null;
  hub.release();
  await wait(10);
  hub.down = false;
  await until(() => hub.has()[0][1] === 1, "saving what was changed");
  await at(name, root, "Saved");
});

each("a new name that reached the hub but went unanswered isn't blamed on another screen", async (name) => {
  const s = studios[name];
  const hub = hubFor(name);
  hub.open = hub.put("Night light", s.blank());
  const root = await page(name, hub);
  hub.lose = /^PUT .*\d{8}$/;
  await rename(name, root, "Bedside light");
  await until(() => hub.has()[0][0] === "Bedside light", "having the name");
  await wait(20);
  hub.lose = null;
  tap(/** @type {Thing} */ (root.find(classed(`${s.p}-sheet`))), button("Close"));
  s.edit(0, root);
  await until(() => hub.has()[0][1] === 1, "saving the change");
  await at(name, root, "Saved");
  assert.equal(see(name, root).called, "Bedside light");
  assert.doesNotMatch(see(name, root).say ?? "", /Another screen/);
});

each("a change made while the open one is being binned is never saved back over it, and is saved by itself when it couldn't be binned", async (name) => {
  const s = studios[name];
  for (const binned of [false, true]) {
    kept.clear();
    const hub = hubFor(name);
    hub.open = hub.put("Night light", s.blank());
    const root = await page(name, hub);
    await sheet(name, root);
    tap(/** @type {Thing} */ (root.find(classed(`${s.p}-saved-card-acts`))), button("Bin"));
    await wait(20);
    s.edit(0, root);
    hub.hold = /^DELETE /;
    tap(root, button("Bin it"));
    await wait(20);
    s.edit(1, root);
    await wait(150);
    assert.equal(hub.saves(), 0, "nothing's saved while it's on its way out");
    hub.down = !binned;
    hub.hold = null;
    hub.release();
    await wait(10);
    hub.down = false;
    if (!binned) {
      await until(() => hub.has()[0][1] === 2, "saving what was changed");
      await at(name, root, "Saved");
      continue;
    }
    await until(() => hub.things.size === 0, "being binned");
    await wait(150);
    assert.deepEqual([hub.has(), keptBy(name).doc.id, keptBy(name).dirty], [[], null, false]);
    s.edit(0, root);
    await at(name, root, "Saved");
    assert.deepEqual(hub.has().map((/** @type {any} */ one) => one[1]), [1], "and what he makes next saves as it always does");
  }
});

each("a change made while a copy opens is saved before it's put away", async (name) => {
  const s = studios[name];
  const hub = hubFor(name);
  hub.open = hub.put("First", s.blank());
  const root = await page(name, hub);
  await sheet(name, root);
  hub.hold = /^GET .*0{7}2$/;
  tap(/** @type {Thing} */ (root.find(classed(`${s.p}-saved-card-acts`))), button("Copy"));
  await until(() => hub.asked.some((/** @type {string} */ line) => /0{7}2$/.test(line)), "opening the copy");
  s.edit(0, root);
  hub.hold = null;
  hub.release();
  await until(() => see(name, root).called === "First copy", "showing the copy");
  assert.deepEqual(hub.has(), [["First", 1], ["First copy", 0]]);
});

each("what a look brings back late never touches the one he's opened, saved or changed since", async (name) => {
  const s = studios[name];
  const hub = hubFor(name);
  const first = hub.put("First", s.blank());
  hub.open = first;
  const other = hub.put("Other", s.blank());
  let root = await page(name, hub);
  const lookLate = async () => {
    hub.open = other;
    hub.late = new RegExp(`^GET .*${first}$`);
    void look();
    await wait(20);
    hub.late = null;
  };
  Object.assign(hub.things.get(first), { rev: 2, name: "First, changed" });
  await lookLate();
  await sheet(name, root);
  tap(root, (one) => classed(`${s.p}-saved-card-open`)(one) && one.textContent.startsWith("Other"));
  await until(() => see(name, root).called === "Other", "opening the other");
  hub.arrive();
  await wait(20);
  assert.equal(see(name, root).called, "Other", "it was about the one before");
  kept.clear();
  hub.open = first;
  root = await page(name, hub);
  assert.deepEqual([see(name, root).called, see(name, root).status], ["First, changed", "Saved"]);
  Object.assign(hub.things.get(first), { rev: 3 });
  await lookLate();
  s.edit(0, root);
  await until(() => hub.has()[0][1] === 1, "saving over the look");
  await at(name, root, "Saved");
  hub.arrive();
  await wait(20);
  await at(name, root, "Saved");
  assert.equal(s.marks(keptBy(name)[s.what]), 1, "the hub's older one doesn't come back over what's been saved since");
  hub.late = null;
  hub.open = other;
  const was = hub.things.get(first);
  hub.things.delete(first);
  hub.late = new RegExp(`^GET .*${first}$`);
  void look();
  await wait(20);
  hub.late = null;
  hub.things.set(first, was);
  s.edit(1, root);
  await wait(5);
  hub.arrive();
  await until(() => hub.has().some((/** @type {any} */ one) => one[1] === 2), "saving the change, whatever the look said");
});

each("one he's opened himself while the hub was coming back is never swapped for the last one, or for the one he'd asked for from the app", async (name) => {
  const s = studios[name];
  for (const asked of [true, false]) {
    kept.clear();
    const hub = hubFor(name);
    const first = hub.put("First", s.blank());
    hub.put("Second", s.blank());
    if (!asked) hub.open = first;
    hub.down = true;
    const root = await page(name, hub, asked ? { open: first } : {});
    hub.down = false;
    hub.hold = /^GET .*0{7}1$/;
    await sheet(name, root);
    tap(root, (one) => classed(`${s.p}-saved-card-open`)(one) && one.textContent.startsWith("Second"));
    await until(() => see(name, root).called === "Second", "opening the second");
    await wait(300);
    hub.hold = null;
    hub.release();
    await wait(50);
    assert.deepEqual([see(name, root).called, see(name, root).say], ["Second", null]);
  }
});

each("a save that was made but went unanswered isn't made again, and what the hub has is only taken for his own while he's changing it and nobody else says it's theirs", async (name) => {
  const s = studios[name];
  const hub = hubFor(name);
  hub.open = hub.put("Night light", s.blank());
  const root = await page(name, hub);
  hub.lose = /^PUT .*\d{8}$/;
  s.edit(0, root);
  await at(name, root, "Not saved");
  hub.lose = null;
  await at(name, root, "Saved");
  assert.deepEqual([hub.saves(), hub.things.get(hub.open).rev], [2, 2], "told it's there, it's done");

  const store = lib[`${name}Store`];
  const other = { ...s.blank(), note: "sent once" };
  const { tried } = store.sending({ ...store.initialState(s.blank()), [s.what]: other }, () => "a".repeat(32)).doc;
  const clean = { ...store.initialState(s.blank()), doc: { id: "0000000a", name: "Night light", rev: 1, tried } };
  const theirs = { rev: 2, name: "Night light", [s.what]: other };
  assert.equal(store.outside(clean, { ...theirs, by: "phone" })[s.what].note, "sent once", "with nothing of his waiting, the hub's is what's shown");
  const busy = { ...clean, edits: 1 };
  assert.deepEqual([store.outside(busy, { ...theirs, by: "phone" }).say, store.outside(busy, { ...theirs, by: "jarvis" }).say], [null, "Jarvis changed this too: Undo shows his version"]);
});

each("opening, copying, binning and renaming each say why they couldn't be done, a damaged file in its own words, and a copy that was made but couldn't be opened says both", async (name) => {
  const s = studios[name];
  const hub = hubFor(name);
  hub.open = hub.put("First", s.blank());
  hub.put("Second", s.blank());
  const root = await page(name, hub);
  const note = async (/** @type {string} */ what) => {
    await until(() => (root.find(classed(`${s.p}-note`))?.textContent ?? "") !== "", `saying why it couldn't ${what}`);
    await wait(20);
    return root.find(classed(`${s.p}-note`))?.textContent;
  };
  /** @type {Record<string, () => Promise<unknown> | void>} */
  const acts = {
    "open it": () => tap(root, (one) => classed(`${s.p}-saved-card-open`)(one) && one.textContent.startsWith("Second")),
    "copy it": () => tap(/** @type {Thing} */ (root.find(classed(`${s.p}-saved-card-acts`))), button("Copy")),
    "bin it": async () => {
      tap(/** @type {Thing} */ (root.find(classed(`${s.p}-saved-card-acts`))), button("Bin"));
      await wait(10);
      tap(root, button("Bin it"));
    },
    "rename it": async () => {
      tap(/** @type {Thing} */ (root.find(classed(`${s.p}-saved-card-acts`))), button("Rename"));
      await wait(10);
      const field = /** @type {any} */ (root.find(classed(`${s.p}-rename-field`)));
      field.value = "Bedside light";
      field.fire("input");
      await wait(10);
      root.find(classed(`${s.p}-rename`))?.fire("submit");
    },
  };
  for (const [what, act] of Object.entries(acts)) {
    for (const trouble of ["down", "damaged"]) {
      await sheet(name, root);
      assert.equal(root.find(classed(`${s.p}-note`)), null);
      hub[trouble] = true;
      await act();
      assert.equal(await note(what), trouble === "down" ? `Couldn't ${what}: the hub didn't answer.` : lib[`${name}Damaged`], `${what}, ${trouble}`);
      hub[trouble] = false;
      tap(/** @type {Thing} */ (root.find(classed(`${s.p}-sheet`))), button("Close"));
      await look();
    }
  }
  await sheet(name, root);
  hub.lose = /^GET .*0{7}3$/;
  await acts["copy it"]?.();
  assert.equal(await note("open the copy"), "Copied as 'First copy'. Couldn't open it: the hub didn't answer.");
  assert.deepEqual(hub.has().map((/** @type {any} */ one) => one[0]), ["First", "Second", "First copy"]);
});

each("one that isn't the hub's open one still shows a change made on another screen", async (name) => {
  const s = studios[name];
  const hub = hubFor(name);
  hub.open = hub.put("Night light", s.blank());
  const root = await page(name, hub);
  const first = hub.open;
  hub.open = hub.put("Other", s.blank());
  Object.assign(hub.things.get(first), { rev: 2, name: "Bedside light" });
  await look();
  assert.equal(see(name, root).called, "Bedside light");
});

each("a change made while another one opens is saved before it's put away", async (name) => {
  const s = studios[name];
  const hub = hubFor(name);
  hub.open = hub.put("First", s.blank());
  hub.put("Second", s.blank());
  const root = await page(name, hub);
  await sheet(name, root);
  hub.hold = /^GET .*\d{8}$/;
  tap(root, (one) => classed(`${s.p}-saved-card-open`)(one) && one.textContent.startsWith("Second"));
  await wait(20);
  s.edit(0, root);
  hub.hold = null;
  hub.release();
  await until(() => see(name, root).called === "Second", "opening the second");
  assert.deepEqual([see(name, root).called, hub.has()], ["Second", [["First", 1], ["Second", 0]]]);
});

each("a name given to a new one is kept, and one given while its first save is on the way reaches the hub", async (name) => {
  const s = studios[name];
  const hub = hubFor(name);
  let root = await page(name, hub);
  await rename(name, root, "Bedside thing");
  await at(name, root, "Saved");
  assert.deepEqual([hub.has().map((/** @type {any} */ one) => one[0]), see(name, root).status], [["Bedside thing"], "Saved"]);
  hub.things.clear();
  hub.open = null;
  kept.clear();
  root = await page(name, hub);
  hub.hold = /^POST /;
  s.edit(0, root);
  await at(name, root, "Saving…");
  await rename(name, root, "Desk thing");
  await wait(20);
  hub.hold = null;
  hub.release();
  await until(() => hub.has()[0]?.[0] === "Desk thing", "having the new name");
  await at(name, root, "Saved");
  assert.deepEqual([hub.has(), see(name, root).called, see(name, root).status], [[["Desk thing", 1]], "Desk thing", "Saved"]);
});

each("binning the open one with a change on its way leaves nothing of it behind, and a late answer never touches the new one", async (name) => {
  const s = studios[name];
  const hub = hubFor(name);
  hub.open = hub.put("Night light", s.blank());
  const root = await page(name, hub);
  hub.hold = /^PUT .*\d{8}$/;
  s.edit(0, root);
  await at(name, root, "Saving…");
  await sheet(name, root);
  tap(/** @type {Thing} */ (root.find(classed(`${s.p}-saved-card-acts`))), button("Bin"));
  await wait(20);
  tap(root, button("Bin it"));
  await wait(20);
  assert.equal(hub.asked.some((/** @type {string} */ line) => line.startsWith("DELETE")), false, "the change lands first");
  hub.hold = null;
  hub.release();
  await until(() => hub.things.size === 0, "being binned");
  await wait(150);
  assert.match(see(name, root).status, /^New/);
  assert.deepEqual([hub.has(), keptBy(name).doc.id], [[], null]);
});

each("with the hub away at first, a change made while the one he asked for is on its way is kept, and he's told the other has to wait", async (name) => {
  const s = studios[name];
  const hub = hubFor(name);
  const second = hub.put("Second", s.blank());
  hub.down = true;
  const root = await page(name, hub, { open: second });
  hub.down = false;
  hub.hold = /^GET .*\d{8}$/;
  happens("visibilitychange");
  await until(() => hub.asked.includes(`GET ${s.url}/${second}`), "asking for the one he wants");
  s.edit(0, root);
  hub.hold = null;
  hub.release();
  await until(() => see(name, root).say !== null, "saying something");
  assert.match(see(name, root).say ?? "", new RegExp(`^The ${s.what} you asked for has to wait until this one's saved\\.`));
  assert.notEqual(see(name, root).called, "Second");
  await until(() => hub.has().length === 2, "saving what he made");
  assert.equal(hub.has().find(([called]) => called !== "Second")?.[1], 1);
});

each("asked for one from the app with a change unsaved in another: that's saved, then the asked one opens, or it says why not", async (name) => {
  const s = studios[name];
  const hub = hubFor(name);
  hub.open = hub.put("First", s.blank());
  const second = hub.put("Second", s.blank());
  let root = await page(name, hub);
  s.edit(0, root);
  await wait(20);
  root = await page(name, hub, { open: second });
  await until(() => see(name, root).called === "Second", "opening the one he asked for");
  assert.deepEqual([see(name, root).called, hub.has(), hub.open], ["Second", [["First", 1], ["Second", 0]], second]);
  s.edit(0, root);
  await wait(20);
  hub.lose = /^(PUT|POST) .*\d$/;
  hub.things.get(second).rev += 5;
  root = await page(name, hub, { open: "00000001" });
  await until(() => see(name, root).say !== null, "saying something");
  assert.match(see(name, root).say ?? "", new RegExp(`^The ${s.what} you asked for has to wait until this one's saved\\. This is 'Second'\\.`));
  hub.lose = null;
  root = await page(name, hub, { open: "0000000f" });
  await until(() => see(name, root).say !== null, "saying something");
  assert.match(see(name, root).say ?? "", new RegExp(`^The ${s.what} you asked for isn't there any more\\.`));
});

test("all four send a save so it outlives the page, with its key on a new one, and none waits for ever for an answer", async () => {
  const four = await build({ stdin: { contents: ["circuits", "pc", "forge", "robots"].map((one) => `export { createHub as ${one} } from "./src/${one}/api.ts";`).join("\n"), resolveDir: new URL(".", import.meta.url).pathname, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent" });
  const hubs = await import(`data:text/javascript;base64,${Buffer.from(four.outputFiles[0].text).toString("base64")}`);
  const real = globalThis.fetch;
  /** @type {any[]} */
  const sent = [];
  globalThis.fetch = /** @type {any} */ (async (/** @type {string} */ path, /** @type {any} */ init) => (sent.push({ path, ...init }), { status: 500, json: async () => null }));
  const key = "a".repeat(32);
  for (const name of ["circuits", "pc", "forge", "robots"]) {
    sent.length = 0;
    const hub = hubs[name]();
    await hub.add("Example", {}, key);
    await hub.save("0000000a", 1, { name: "Example" });
    await hub.list();
    await hub.add("Example", { code: "£".repeat(40_000) }, key);
    await hub.add("Example", { code: "a".repeat(65_000) }, key);
    await hub.add("Example", { code: "a".repeat(59_000) }, key);
    assert.deepEqual(sent.map((one) => [one.method, one.headers["save-key"] ?? null, one.keepalive ?? false]), [["POST", key, true], ["PUT", null, true], ["GET", null, false], ["POST", key, false], ["POST", key, false], ["POST", key, true]], `${name}: the browser refuses to carry more than 64 KB past the page`);
    for (const one of sent) assert.ok(one.signal instanceof AbortSignal, `${name} ${one.method} gives up in the end`);
  }
  globalThis.fetch = real;
});

test("the PC studio asks again for which lessons he's finished when the hub can't be read, and says so instead of only showing none done", async (t) => {
  const real = globalThis.fetch;
  let away = true;
  globalThis.fetch = /** @type {any} */ (async () => (away ? { ok: false, status: 503, json: async () => null } : { ok: true, status: 200, json: async () => ({ builds: [], open: null, most: 30, lessons: ["parts", "memory"] }) }));
  t.after(() => {
    globalThis.fetch = real;
    if (shown !== null) lib.render(null, shown);
    shown = null;
  });
  kept.clear();
  const root = await page("pc", hubFor("pc"));
  tap(root, classed("stu-title-button"));
  await wait(10);
  tap(root, button("Lessons"));
  await wait(20);
  const sheetWords = () => root.find(classed("pc-sheet"))?.textContent ?? "";
  assert.match(sheetWords(), /Couldn't read which ones you've finished\. Still trying\./);
  away = false;
  await until(() => /2 of 11 done\./.test(sheetWords()), "showing the two he's finished");
  assert.doesNotMatch(sheetWords(), /Couldn't read/);
});
