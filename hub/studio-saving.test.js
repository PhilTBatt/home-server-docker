// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";
import { classed, kept, tap, Thing, wait } from "./pc-rig.js";

const made = await build({
  stdin: {
    contents: ["circuits", "pc", "forge"].map((one) => `export { Studio as ${one} } from "./src/${one}/ui/studio.tsx"; export { createHub as ${one}Hub, damaged as ${one}Damaged } from "./src/${one}/api.ts"; export * as ${one}Store from "./src/${one}/store.ts";`).join("\n") + 'export { emptyCircuit } from "./src/circuits/model.ts"; export { starters } from "./src/pc/starters.ts"; export { emptyDesign } from "./src/forge/model.ts"; export { render, h } from "preact";',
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
Object.assign(globalThis, { Worker: class { postMessage() {} terminate() {} addEventListener() {} } });
const look = async () => {
  for (const one of often.filter((each) => each.ms === 5000)) await one.work();
  await wait(20);
};
/** @param {() => boolean} ready @param {string} what */
async function until(ready, what) {
  for (let turn = 0; turn < 400 && !ready(); turn += 1) await wait(10);
  assert.ok(ready(), `it never came to ${what}`);
}

/** @type {any} */
let hands = null;
const holding = [{ id: "bench", name: "Bench", render: (/** @type {any} */ props) => ((hands = props), null) }];
const coding = lib.starters[0].build;
/** @type {Record<string, any>} */
const studios = {
  circuits: { p: "cs", key: "cs-unsaved", url: "/api/circuits", list: "circuits", what: "circuit", file: "circuits.json", extra: { lessons: [] }, counts: { parts: 0, wires: 0 }, props: { views: holding }, blank: lib.emptyCircuit, edit: (/** @type {number} */ k) => hands.apply((/** @type {any} */ state) => lib.circuitsStore.place(state, "resistor", `a${3 + 6 * k}`)), marks: (/** @type {any} */ one) => one.parts.length },
  pc: { p: "pc", key: "pc-unsaved", url: "/api/pc", list: "builds", what: "build", file: "pc.json", extra: {}, counts: { parts: 0, plugs: 0 }, props: { views: holding }, blank: () => structuredClone(coding), edit: (/** @type {number} */ k) => hands.edit((/** @type {any} */ state) => lib.pcStore.setHave(state.build.parts.length === 0 ? { ...state, build: coding } : state, coding.parts[k].id, "owned", null)), marks: (/** @type {any} */ one) => one.parts.filter((/** @type {any} */ part) => part.have === "owned").length },
  forge: { p: "fg", key: "fg-unsaved", url: "/api/forge/designs", list: "designs", what: "design", file: "forge.json", extra: {}, counts: { parts: 0, joints: 0 }, props: { forge: { build: () => new Promise(() => {}), check: async () => ({ kind: "checked", checks: [] }), stop() {} } }, blank: lib.emptyDesign, edit: (/** @type {number} */ k, /** @type {any} */ root) => tap(root, (one) => one.attributes["data-maker"] === ["box", "cylinder", "sphere"][k]), marks: (/** @type {any} */ one) => one.parts.length },
};

/** @param {string} name */
function hubFor(name) {
  const s = studios[name];
  const at = "2026-12-28T03:00:00.000Z";
  /** @type {any} */
  const mine = { things: new Map(), open: null, damaged: false, down: false, out: false, lose: null, hold: null, release: () => undefined, asked: [], next: 1 };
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
    if (mine.down) return null;
    if (mine.out) return { status: 401, json: { error: "Log in first" } };
    const [status, json] = JSON.parse(JSON.stringify(answer(method, path, body, saving)));
    return mine.lose?.test(line) ? null : { status, json };
  });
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
  await until(() => (heard.get("online")?.size ?? 0) > 0 && hub.asked.length > before && !root.textContent.includes("Loading your"), "being open");
  await wait(20);
  return root;
}
const text = (/** @type {Thing} */ root, /** @type {string} */ name) => root.find(classed(name))?.textContent ?? null;
const see = (/** @type {string} */ name, /** @type {Thing} */ root) => ({ called: text(root, `${studios[name].p}-name-only`), status: text(root, `${studios[name].p}-status`), line: text(root, `${studios[name].p}-line-bad`), say: text(root, `${studios[name].p}-line-say`) });
const at = (/** @type {string} */ name, /** @type {Thing} */ root, /** @type {string} */ words) => until(() => see(name, root).status === words, `saying ${words}`);
const keptBy = (/** @type {string} */ name) => JSON.parse(kept.get(studios[name].key) ?? "null");
const button = (/** @type {string} */ words) => (/** @type {Thing} */ one) => one.nodeName === "button" && (one.textContent === words || one.attributes["aria-label"] === words);
/** @param {string} name @param {Thing} root */
async function sheet(name, root) {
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
/** @param {string} words @param {(name: string) => Promise<void>} work */
const each = (words, work) => {
  for (const name of Object.keys(studios))
    test(`${words} (${name})`, async (t) => {
      kept.clear();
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

test("the Circuit studio asks for his list less and less often while the hub's away", async (t) => {
  const timers = window.setTimeout;
  /** @type {number[]} */
  const waits = [];
  window.setTimeout = /** @type {any} */ ((/** @type {() => void} */ work, /** @type {number} */ ms) => ((ms === 2000 || ms === 5000 || ms === 15000) && waits.push(ms), /** @type {any} */ (timers)(work, ms / 10)));
  t.after(() => {
    window.setTimeout = timers;
    if (shown !== null) lib.render(null, shown);
    shown = null;
  });
  kept.clear();
  const hub = hubFor("circuits");
  hub.down = true;
  await page("circuits", hub);
  await until(() => waits.length === 3, "asking three times");
  assert.deepEqual(waits, [2000, 5000, 15000]);
});

each("the Saved sheet never promises that a new one saves while the file's damaged", async (name) => {
  const s = studios[name];
  const hub = hubFor(name);
  const card = async () => {
    const root = await page(name, hub);
    tap(root, classed(`${s.p}-name`));
    await wait(20);
    return root.find(classed(`${s.p}-sheet`))?.textContent ?? "";
  };
  assert.match(await card(), /Open now · saves on its first change/);
  hub.damaged = true;
  const words = await card();
  assert.match(words, /Open now · can't save yet/);
  assert.doesNotMatch(words, /saves on its first change|Loading|still saved/);
});
