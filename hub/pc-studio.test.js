// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { classed, happens, hubWith, kept, lib, studio, tap, wait } from "./pc-rig.js";

/** @typedef {import("./pc-rig.js").Thing} Thing */

const [coding, server] = lib.starters;
const saved = { "0000000a": { name: "First", build: coding.build }, "0000000b": { name: "Second", build: server.build } };
const named = (/** @type {Thing} */ root) => root.find(classed("pc-name-only"))?.textContent;
const status = (/** @type {Thing} */ root) => root.find(classed("pc-status"))?.textContent;
const told = (/** @type {Thing} */ root) => root.find(classed("pc-line-bad"))?.textContent ?? null;
const link = (/** @type {string} */ words) => (/** @type {Thing} */ one) => one.nodeName === "a" && one.textContent === words;
const says = (/** @type {string} */ words) => (/** @type {Thing} */ one) => one.nodeName === "button" && one.textContent === words;

test("a hub that was away as the studio opened is asked again, and what it said about that goes once it answers", async (t) => {
  let away = true;
  const good = hubWith(saved);
  const root = await studio(t, { hub: { ...good, list: async () => (away ? { ok: false, why: "offline", words: "the hub didn't answer" } : good.list()) } });
  assert.equal(told(root), "Couldn't load your saved builds: the hub didn't answer. You can still build: it saves when the hub answers.");
  tap(root, classed("pc-name"));
  await wait(20);
  const sheet = () => root.find(classed("pc-sheet"))?.textContent ?? "";
  assert.match(sheet(), /Couldn't load your saved builds: the hub didn't answer\./);
  assert.doesNotMatch(sheet(), /Loading/, "it isn't loading: it's failed");
  away = false;
  happens("online");
  await wait(40);
  assert.deepEqual([told(root), named(root)], [null, "First"]);
  assert.match(sheet(), /Saved · 2.*First.*Second/);
  assert.doesNotMatch(sheet(), /Couldn't load/);
});

test("being logged out is said with a way to log in, on the bench and over the saved list, and it goes once he's back in", async (t) => {
  let out = false;
  const good = hubWith(saved);
  const shut = { ok: false, why: "login", words: "Log in on the hub's main page first, then come back." };
  const root = await studio(t, { hub: { ...good, list: async () => (out ? shut : good.list()), get: async (/** @type {string} */ id) => (out ? shut : good.get(id)) } });
  assert.equal(status(root), "Saved");
  out = true;
  tap(root, classed("pc-name"));
  await wait(20);
  assert.equal(status(root), "Not logged in");
  const over = /** @type {Thing} */ (root.find(classed("pc-sheet")));
  assert.equal(over.find(link("Log in"))?.attributes.href, "/#pc");
  assert.equal(/** @type {Thing} */ (root.find(classed("pc-lines"))).find(link("Log in"))?.attributes.href, "/#pc");
  tap(over, (one) => classed("pc-saved-card-open")(one) && one.textContent.startsWith("Second"));
  await wait(20);
  assert.match(over.textContent, /Log in on the hub's main page first, then come back\./);
  assert.doesNotMatch(over.textContent, /Couldn't open it|\.\./);
  out = false;
  tap(root, classed("pc-round"));
  tap(root, classed("pc-name"));
  await wait(20);
  assert.deepEqual([status(root), told(root)], ["Saved", null]);
});

test("opening while logged out is put right by itself once he's logged in somewhere else", async (t) => {
  for (const event of ["visibilitychange", "pageshow"]) {
    let out = true;
    const good = hubWith(saved);
    const root = await studio(t, { hub: { ...good, list: async () => (out ? { ok: false, why: "login", words: "" } : good.list()) } });
    assert.deepEqual([status(root), told(root)], ["Not logged in", "Log in on the hub's main page first, then come back.Log in"]);
    out = false;
    happens(event);
    await wait(40);
    assert.deepEqual([status(root), named(root), told(root)], ["Saved", "First", null], event);
  }
});

test("the saved list says at once that it couldn't be read, finds his last build once it can be, and isn't asked for again after that", async (t) => {
  let [away, asked] = [true, 0];
  /** @type {(value?: unknown) => void} */
  let come = () => undefined;
  let held = Promise.resolve();
  const mine = { ...saved };
  const good = hubWith(mine);
  const list = async () => {
    asked += 1;
    await held;
    return away ? { ok: false, why: "offline", words: "the hub didn't answer" } : good.list();
  };
  const root = await studio(t, { hub: { ...good, list } });
  held = new Promise((done) => (come = /** @type {any} */ (done)));
  tap(root, classed("pc-name"));
  await wait(20);
  const sheet = () => /** @type {Thing} */ (root.find(classed("pc-sheet")));
  assert.match(sheet().textContent, /Couldn't load your saved builds: the hub didn't answer\./, "before the look it takes as it opens has come back");
  assert.doesNotMatch(sheet().textContent, /Loading/);
  assert.equal(sheet().find(classed("pc-load-bad"))?.attributes.role, "alert");
  away = false;
  come();
  await wait(60);
  assert.deepEqual([told(root), named(root), asked], [null, "First", 3]);
  assert.doesNotMatch(sheet().textContent, /Couldn't load/);
  for (const event of ["online", "pageshow", "visibilitychange"]) happens(event);
  await wait(30);
  assert.equal(asked, 3);
  Object.assign(mine, { "0000000c": { name: "Third", build: server.build } });
  tap(sheet(), (one) => one.attributes["aria-label"] === "Close");
  tap(root, classed("pc-name"));
  await wait(20);
  assert.match(sheet().textContent, /Saved · 3.*Third/, "one saved on another screen since is there when he looks");
});

test("a hub that was away as the studio opened is asked for the photo check too once it's back", async (t) => {
  const page = /** @type {any} */ (globalThis);
  const was = page.fetch;
  t.after(() => Object.assign(page, { fetch: was }));
  let [away, asked] = [true, 0];
  page.fetch = async (/** @type {string} */ path) => {
    if (path === "/api/system/features") asked += 1;
    if (away) throw new Error("no signal");
    return path === "/api/system/features" ? { ok: true, status: 200, json: async () => ({ pcPhotoCheck: true }) } : { ok: false, status: 404, json: async () => ({}) };
  };
  const good = hubWith(saved);
  const root = await studio(t, { hub: { ...good, list: async () => (away ? { ok: false, why: "offline", words: "the hub didn't answer" } : good.list()) } });
  const offered = async () => {
    tap(root, (one) => one.attributes["aria-label"] === "More");
    await wait(10);
    const found = root.find(says("Is my build right?")) !== null;
    tap(root, (one) => one.attributes["aria-label"] === "More");
    await wait(10);
    return found;
  };
  assert.equal(await offered(), false);
  away = false;
  happens("online");
  await wait(40);
  assert.deepEqual([await offered(), asked], [true, 1]);
});

test("a list that comes late never swaps away what he's opened since", async (t) => {
  /** @type {(value: any) => void} */
  let come = () => undefined;
  const good = hubWith({ ...saved, "0000000c": { name: "PC with a graphics card", build: server.build } });
  const root = await studio(t, { hub: { ...good, list: () => new Promise((done) => (come = done)) } });
  const late = come;
  tap(root, classed("pc-name"));
  await wait(20);
  tap(root, (one) => classed("pc-starter")(one) && one.textContent.startsWith("PC with a graphics card"));
  await wait(20);
  assert.equal(named(root), "PC with a graphics card");
  late(await good.list());
  await wait(40);
  assert.equal(named(root), "PC with a graphics card 2", "and it's told apart from one saved with that name");
  assert.equal(JSON.parse(kept.get("pc-unsaved") ?? "").build.parts.some((/** @type {any} */ one) => one.kind === "gpu"), true);
});

test("a build that can't be read is said, not shown as an empty bench", async (t) => {
  const root = await studio(t, { hub: hubWith(saved, { get: async () => ({ ok: false, why: "offline", words: "the hub didn't answer" }) }) });
  assert.equal(told(root), "Couldn't open your last build: the hub didn't answer. You can still build: it saves when the hub answers.");
  const gone = await studio(t, { hub: hubWith(saved, { get: async () => ({ ok: false, why: "gone", words: "it isn't there any more" }) }) });
  assert.deepEqual([told(gone), status(gone)], [null, "New"], "but one that's been binned as it opened isn't the hub in trouble");
});

test("New build with a change that hasn't saved says why it stays, though no sheet is open", async (t) => {
  const root = await studio(t, { hub: hubWith(saved, { save: async () => ({ ok: false, why: "offline", words: "the hub didn't answer" }) }) }, { id: "0000000a", name: "First", build: coding.build });
  tap(root, (one) => one.attributes["aria-label"] === "More");
  await wait(10);
  tap(root, says("New build"));
  await wait(200);
  assert.equal(root.find(classed("pc-line-say"))?.textContent, "This build hasn't saved yet, so it's staying open. Try again when it says Saved.");
  assert.equal(named(root), "First");
});
