// @ts-check
import "./quick-clock.js";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { classed, happens, hubWith, kept, lib, studio, tap, Thing, wait } from "./pc-rig.js";

const [coding, server, gaming] = lib.starters;
const saved = { "0000000a": { name: "First", build: coding.build }, "0000000b": { name: "Second", build: server.build } };
const named = (/** @type {Thing} */ root) => root.find(classed("stu-title-words"))?.textContent;
const status = (/** @type {Thing} */ root) => root.find(classed("stu-status"))?.textContent;
const told = (/** @type {Thing} */ root) => root.find(classed("pc-line-bad"))?.textContent ?? null;
const link = (/** @type {string} */ words) => (/** @type {Thing} */ one) => one.nodeName === "a" && one.textContent === words;
const menu = async (/** @type {Thing} */ root, /** @type {string} */ words) => {
  if (root.find(classed("stu-title-button"))?.attributes["aria-expanded"] !== "true") tap(root, classed("stu-title-button"));
  await wait(20);
  tap(root, says(words));
  await wait(20);
};
const button = (/** @type {string} */ words) => (/** @type {Thing} */ one) => one.nodeName === "button" && one.attributes["aria-label"] === words;
const says = (/** @type {string} */ words) => (/** @type {Thing} */ one) => one.nodeName === "button" && one.textContent === words;

test("a hub that was away as the studio opened is asked again, and what it said about that goes once it answers", async (t) => {
  let away = true;
  const good = hubWith(saved);
  const root = await studio(t, { hub: { ...good, list: async () => (away ? { ok: false, why: "offline", words: "the hub didn't answer" } : good.list()) } });
  assert.equal(told(root), "Couldn't load your saved builds: the hub didn't answer. You can still build: it saves when the hub answers.");
  await menu(root, "Your builds");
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
  await menu(root, "Your builds");
  assert.equal(status(root), "Not logged in");
  const over = /** @type {Thing} */ (root.find(classed("pc-sheet")));
  assert.equal(over.find(link("Log in"))?.attributes.href, "/#pc");
  assert.equal(/** @type {Thing} */ (root.find(classed("pc-line-bad"))).find(link("Log in"))?.attributes.href, "/#pc");
  tap(over, (one) => classed("pc-saved-card-open")(one) && one.textContent.startsWith("Second"));
  await wait(20);
  assert.match(over.textContent, /Log in on the hub's main page first, then come back\./);
  assert.doesNotMatch(over.textContent, /Couldn't open it|\.\./);
  out = false;
  tap(over, button("Close"));
  await menu(root, "Your builds");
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
  await menu(root, "Your builds");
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
  await menu(root, "Your builds");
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
    tap(root, classed("stu-title-button"));
    await wait(10);
    const found = root.find(says("Is my build right?")) !== null;
    tap(root, classed("stu-title-button"));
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
  tap(root, button("Back to the front page"));
  await wait(20);
  tap(root, (one) => classed("stu-card")(one) && one.textContent.startsWith("Ready-made"));
  await wait(20);
  tap(root, button("Open a copy of PC with a graphics card"));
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
  await menu(root, "New build");
  await wait(200);
  assert.equal(root.find(classed("pc-line-say"))?.textContent, "This build hasn't saved yet, so it's staying open. Try again when it says Saved.");
  assert.equal(named(root), "First");
});

const without = (/** @type {any} */ build, /** @type {string[]} */ kinds) => ({ ...build, parts: build.parts.filter((/** @type {any} */ one) => !kinds.includes(one.kind)), plugs: [] });
const factsOf = (/** @type {any} */ build, /** @type {string} */ kind) => build.parts.find((/** @type {any} */ one) => one.kind === kind).facts;
const mark = (/** @type {any} */ build, /** @type {string} */ kind, /** @type {any} */ facts) => lib.markFor(lib.trialOf(build, kind), kind, facts);

test("a graphics card that would fit is never marked as not fitting because the build has no card yet, and nor is the CPU that needs one", () => {
  const build = without(gaming.build, ["gpu"]);
  const card = factsOf(gaming.build, "gpu");
  assert.equal(factsOf(build, "cpu").graphics, false, "a CPU that has to have a card");
  assert.deepEqual([mark(build, "gpu", card).result, mark(build, "gpu", card).checked], ["fits", true]);
  assert.notEqual(mark(build, "cpu", factsOf(build, "cpu")).result, "no");
  const long = mark(build, "gpu", { ...card, lengthMm: 900 });
  assert.deepEqual([long.result, /long/.test(long.say)], ["no", true], "one that's too long still doesn't");
  const blind = mark(build, "gpu", { ...card, outputs: 0 });
  assert.deepEqual([blind.result, blind.say], ["no", "The graphics card has no video outputs."]);
});

test("a part nothing was checked for isn't marked as fitting: it's not checked", () => {
  const empty = lib.emptyBuild();
  for (const kind of ["board", "gpu", "cpu", "memory"]) assert.equal(mark(empty, kind, factsOf(gaming.build, kind)).checked, false, kind);
  assert.equal(mark(gaming.build, "fan", factsOf(gaming.build, "fan")).checked, false, "no check covers a case fan");
  assert.equal(mark(gaming.build, "psu", factsOf(gaming.build, "psu")).checked, true);
  assert.deepEqual(mark(gaming.build, "cooler", null), { result: "unknown", say: "The studio couldn't check this one.", checked: true }, "one that was tried and couldn't be says so");
});

test("what the parts draw is said in watts, never as a count of parts or a spare below nothing, and no supply isn't an unknown one", () => {
  const said = (/** @type {any} */ build) => lib.powerWords(lib.powerOf(build), build.parts.some((/** @type {any} */ one) => one.kind === "psu"));
  const changed = (/** @type {string} */ kind, /** @type {any} */ facts) => ({ ...gaming.build, parts: gaming.build.parts.map((/** @type {any} */ one) => (one.kind === kind ? { ...one, facts: { ...one.facts, ...facts } } : one)) });
  assert.equal(said(gaming.build), "The parts draw about 378 W, on a 650 W power supply, 42% spare.");
  assert.equal(said(changed("psu", { watts: 300 })), "The parts draw about 378 W, more than the 300 W the power supply gives.");
  assert.equal(said(changed("gpu", { watts: null })), "What some parts draw isn't known: it's at least 238 W, on a 650 W power supply.");
  assert.equal(said(changed("psu", { watts: null })), "The parts draw about 378 W. What the power supply gives isn't known.");
  assert.equal(said(without(gaming.build, ["psu"])), "The parts draw about 378 W. There's no power supply yet.");
});

test("an amount that can't be read is said where it can be seen, under what was typed", async (t) => {
  const root = new Thing("main");
  t.after(() => lib.render(null, root));
  const part = { ...gaming.build.parts.find((/** @type {any} */ one) => one.kind === "psu"), have: "bought" };
  const actions = { ops() {}, move() {}, remove() {}, unplug() {}, close() {} };
  lib.render(lib.h(lib.PartPanel, { build: { ...gaming.build, parts: [part] }, part, checks: [], drawer: null, actions }), root);
  await wait(30);
  root.find((one) => one.attributes.id === "pc-paid")?.fire("input", { target: { value: "abc" } });
  await wait(10);
  tap(root, says("Save"));
  await wait(20);
  const note = root.find(classed("pc-note"));
  assert.equal(note?.textContent, "That isn't an amount in pounds, like 120 or 119.99.");
  assert.deepEqual([note?.attributes.role, note?.scrolled], ["alert", 1]);
});

test("with guests here the money goes from Cost and from a part's own sheet, says why, and comes back with what he'd half typed", async (t) => {
  const [part, ...rest] = gaming.build.parts;
  const build = { ...gaming.build, budget: 123_456, parts: [{ ...part, have: "bought", paid: 7_700 }, ...rest] };
  const root = new Thing("main");
  t.after(() => lib.render(null, root));
  const props = { build, apply: () => null, prefix: "pc", client: { features: async () => ({ ok: true, value: {} }) } };
  const cost = (/** @type {string} */ guests) => lib.render(lib.h(lib.CostsView, { ...props, guests }), root);
  const shut = () => String(root.find((one) => one.nodeName === "section")?.attributes.class) === "pc-cost pc-cost-shut";
  const note = () => root.find((one) => /pc-cost-guests/.test(String(one.attributes.class)))?.textContent ?? null;
  cost("none");
  await wait(20);
  assert.deepEqual([shut(), note(), /Budget £1234\.56/.test(root.textContent)], [false, null, true]);
  const box = /** @type {Thing} */ (root.find((one) => one.nodeName === "input"));
  box.fire("input", { target: { value: "900" }, currentTarget: { value: "900" } });
  cost("here");
  await wait(20);
  assert.deepEqual([shut(), note()], [true, "Your budget, the prices and what you've paid are hidden while guests are here."]);
  cost("unknown");
  await wait(20);
  assert.deepEqual([shut(), note()], [true, "Asking the hub…"], "nothing shows before it's known");
  cost("none");
  await wait(20);
  assert.deepEqual([shut(), root.find((one) => one.nodeName === "input")?.attributes.value], [false, "900"]);
  const actions = { ops() {}, move() {}, remove() {}, unplug() {}, close() {} };
  const sheet = (/** @type {string} */ guests) => lib.render(lib.h(lib.PartPanel, { build, part: build.parts[0], checks: [], drawer: null, guests, actions }), root);
  const paid = () => root.find(classed("pc-paid"))?.attributes.hidden === true;
  sheet("none");
  await wait(20);
  assert.deepEqual([paid(), /What you paid is hidden/.test(root.textContent)], [false, false]);
  sheet("here");
  await wait(20);
  assert.deepEqual([paid(), /What you paid is hidden while guests are here\./.test(root.textContent)], [true, true]);
  const css = readFileSync(new URL("./pc-costs.css", import.meta.url), "utf8");
  assert.match(css, /\.pc-cost-shut > :not\(\.pc-cost-title, \.pc-cost-guests\) \{\n  display: none;/);
});

test("a studio knows guests are here from the hub's mode, keeps what it last heard while the hub's away, and never takes silence for guests", async () => {
  const answers = (/** @type {any} */ status, /** @type {any} */ json) => /** @type {any} */ (async () => ({ ok: status === 200, status, json: async () => json }));
  const away = /** @type {any} */ (async () => Promise.reject(new Error("no signal")));
  const looks = async (/** @type {string} */ before, /** @type {any} */ ask) => lib.lookForGuests(before, ask);
  assert.deepEqual([await looks("unknown", answers(200, { mode: "guest" })), await looks("here", answers(200, { mode: "normal" })), await looks("unknown", answers(404, {}))], ["here", "none", "none"]);
  assert.deepEqual([await looks("here", away), await looks("here", answers(401, {})), await looks("here", answers(502, null)), await looks("unknown", away)], ["here", "here", "here", "none"]);
});

test("a build with no power supply says so in the checks and in the watts table on Try it, not that its watts aren't known", async (t) => {
  const root = await studio(t, { hub: hubWith({ "0000000a": { name: "First", build: without(gaming.build, ["psu"]) } }) });
  tap(root, says("Try it"));
  await wait(60);
  assert.match(String(root.find(classed("pc-group"))?.textContent), /The parts draw about 378 W\. There's no power supply yet\./);
  assert.match(root.textContent, /Power supplynone yetadd one to the buildSpareCan't tell: there's no power supply in the build yet\./);
});

test("the list to pick from says Not checked where nothing in the build could check a part, and only says fits first when something was", async (t) => {
  const was = globalThis.fetch;
  globalThis.fetch = /** @type {any} */ (async (/** @type {string} */ path) => (path.startsWith("/pc/opendb/") ? new Response(readFileSync(new URL(`.${path}`, import.meta.url))) : { ok: false, status: 404, json: async () => ({}) }));
  t.after(() => (globalThis.fetch = was));
  const root = await studio(t, { hub: hubWith({ "0000000a": { name: "First", build: gaming.build } }) });
  const list = async (/** @type {RegExp} */ chip) => {
    tap(root, (one) => one.nodeName === "button" && chip.test(String(one.attributes["aria-label"] ?? one.textContent)));
    for (let turn = 0; turn < 200 && !/ · (?:fits first|nothing in this build)/.test(root.find(classed("pc-sheet"))?.textContent ?? ""); turn += 1) await wait(10);
    const sheet = /** @type {Thing} */ (root.find(classed("pc-sheet")));
    const seen = [/ · (fits first|nothing in this build to check them against)/.exec(sheet.textContent)?.[1], sheet.find(classed("pc-mark"))?.textContent];
    tap(sheet, (one) => one.attributes["aria-label"] === "Close");
    await wait(20);
    return seen;
  };
  assert.deepEqual(await list(/^Fan$/), ["nothing in this build to check them against", "Not checked"]);
  const psu = gaming.build.parts.find((/** @type {any} */ one) => one.kind === "psu");
  tap(root, (one) => classed("pc-row-part")(one) && one.textContent.includes(psu.name));
  await wait(20);
  assert.deepEqual(await list(/^Swap$/), ["fits first", "✓ Fits"]);
});

test("an empty build in 3D says so, not just a blank picture", () => {
  assert.equal(lib.leftWords(lib.emptyBuild()), "Nothing in this build to draw yet.");
  assert.equal(lib.leftWords(gaming.build), null);
});

test("a long name is read whole in the list of builds, a new build just says New, and a lesson says it is one and gives its title on its strip", async (t) => {
  const long = "Living room machine for games and work";
  const root = await studio(t, { hub: hubWith({ "0000000a": { name: long, build: coding.build } }) });
  assert.equal(named(root), long);
  await menu(root, "Your builds");
  assert.match(String(root.find(classed("pc-saved-card-words"))?.textContent), new RegExp(`^${long}`));
  const css = readFileSync(new URL("./pc-sheets.css", import.meta.url), "utf8");
  const words = /\n\.pc-saved-card-words \{([^}]*)\}/.exec(css)?.[1] ?? "";
  assert.match(words, /overflow-wrap: anywhere;/);
  assert.doesNotMatch(css, /pc-saved-card-words[^{]*\{[^}]*(?:nowrap|ellipsis|line-clamp)/);
  const fresh = await studio(t, { hub: hubWith({}) });
  assert.equal(status(fresh), "New");
  await menu(fresh, "Lessons");
  tap(/** @type {Thing} */ (fresh.find(classed("pc-sheet"))), (one) => one.nodeName === "button" && /What each part does/.test(one.textContent));
  await wait(40);
  assert.deepEqual([named(fresh), status(fresh)], ["Lesson 1", "Lesson"]);
  assert.equal(fresh.find(classed("pc-lesson"))?.attributes["aria-label"], "Lesson 1: What each part does");
});

test("a finished lesson that couldn't be saved with the login run out has Log in beside it, on the strip and in the list, and only then", async (t) => {
  const [lesson] = lib.lessons;
  for (const [status, doors] of /** @type {const} */ ([[401, 1], [502, 0]])) {
    kept.clear();
    kept.set(lib.lessonKey, lesson.id);
    kept.set(`${lib.lessonKey}-${lesson.id}`, JSON.stringify(lib.toLessonKept(lesson, lesson.steps.length, structuredClone(lesson.start))));
    const ask = async () => ({ status, json: {} });
    const Page = () => {
      const held = lib.usePcLessons({ build: lesson.start, enter() {}, leave() {}, show() {}, ask });
      return lib.h("div", null, lib.h("div", { class: "strip" }, held.strip), lib.h("button", { onClick: held.open }, "The lessons"), lib.h("div", { class: "list" }, held.sheets));
    };
    const root = new Thing("main");
    lib.render(lib.h(Page, {}), root);
    t.after(() => lib.render(null, root));
    await wait(30);
    tap(root, says("The lessons"));
    await wait(20);
    for (const place of ["strip", "list"]) {
      const part = /** @type {Thing} */ (root.find(classed(place)));
      assert.match(part.textContent, /Couldn't save that you finished this/, place);
      assert.deepEqual([part.find(link("Log in")) === null ? 0 : 1, part.find(link("Log in"))?.attributes.href], [doors, doors === 1 ? "/#pc" : undefined], `${place} ${status}`);
    }
  }
});

test("a lesson finished while the hub's away keeps its tick through the next lesson and a reload, and goes on the hub's own list once it answers", { timeout: 20000 }, async (t) => {
  const page = /** @type {any} */ (globalThis);
  const was = page.fetch;
  let away = true;
  /** @type {string[]} */
  let lessons = ["memory"];
  page.fetch = async (/** @type {string} */ path, /** @type {any} */ more) => {
    if (away || !path.startsWith("/api/pc")) throw new Error("no signal");
    if (more.method === "PUT") lessons = JSON.parse(more.body).done;
    return { ok: true, status: 200, json: async () => ({ builds: [], open: null, lessons, most: 30 }) };
  };
  t.after(() => Object.assign(page, { fetch: was }));
  const lesson = lib.lessons.find((/** @type {any} */ one) => one.id !== "memory");
  const next = lib.lessons.find((/** @type {any} */ one) => one !== lesson && one.id !== "memory");
  const learn = async (/** @type {any} */ one, /** @type {number} */ reached) => {
    kept.set("pc-lesson", one.id);
    kept.set(`pc-lesson-${one.id}`, JSON.stringify({ v: 1, lesson: one.id, reached, build: one.start }));
    const root = new Thing("main");
    lib.render(lib.h(lib.Studio, { hub: hubWith(saved) }), root);
    await wait(30);
    return () => lib.render(null, root);
  };
  kept.clear();
  (await learn(lesson, lesson.steps.length))();
  (await learn(next, 0))();
  away = false;
  const leave = await learn(next, 0);
  t.after(leave);
  await wait(30);
  assert.deepEqual(lessons, ["memory", lesson.id]);
  assert.equal(kept.get("pc-done"), undefined, "and nothing's left waiting");
});

test("with guests here the photo check says so before a photo is taken, and one that didn't go is still there to send", async (t) => {
  const page = /** @type {any} */ (globalThis);
  const [was, wasBitmap] = [page.fetch, page.createImageBitmap];
  const now = { mode: "guest" };
  /** @type {any[]} */
  const replies = [];
  const said = (/** @type {number} */ status, /** @type {unknown} */ json) => ({ ok: status < 300, status, json: async () => json });
  /** @type {any[]} */
  const limits = [];
  page.fetch = async (/** @type {string} */ path, /** @type {any} */ more) => {
    if (path === "/api/system/features") return said(200, { pcPhotoCheck: true });
    if (path === "/api/mode") return said(200, now);
    if (path === "/api/lockdown") return said(200, { locked: false });
    if (!path.startsWith("/api/pc/photo-check")) return said(404, {});
    limits.push(more.signal instanceof AbortSignal);
    if (more.method !== "POST") return said(200, { state: "waiting" });
    const reply = replies.shift();
    if (reply === undefined) throw new Error("no signal");
    return reply;
  };
  page.createImageBitmap = async () => ({ width: 800, height: 600, close() {} });
  t.after(() => Object.assign(page, { fetch: was, createImageBitmap: wasBitmap }));
  const open = async () => {
    const root = await studio(t, { hub: hubWith(saved) });
    await menu(root, "Is my build right?");
    return /** @type {Thing} */ (root.find(classed("pc-sheet")));
  };
  const over = new Thing("main");
  t.after(() => lib.render(null, over));
  lib.render(lib.h(lib.PcPhotoSheet, { build: coding.build, id: "0000000a", rev: 1, unsaved: false, onClose() {}, onShow() {} }), over);
  await wait(20);
  const shut = /** @type {Thing} */ (over.find(classed("pc-sheet")));
  assert.equal(shut.find(says("Take the photo"))?.attributes.disabled, true);
  assert.match(shut.textContent, /The hub's in guest mode, so no photo is sent to Claude until that's off\./);
  const studioNow = await studio(t, { hub: hubWith(saved) });
  assert.deepEqual([studioNow.find(says("Is my build right?")), studioNow.find(classed("stu-door")) !== null], [null, true], "and his own build isn't there to photograph");
  now.mode = "normal";
  const sheet = await open();
  assert.notEqual(sheet.find(says("Take the photo"))?.attributes.disabled, true);
  const canvas = /** @type {any} */ (sheet.find((one) => one.nodeName === "canvas"));
  Object.assign(canvas, { getContext: () => ({ drawImage() {} }), toBlob: (/** @type {(blob: Blob) => void} */ done) => done(new Blob(["photo"])) });
  sheet.find((one) => one.attributes.type === "file")?.fire("change", { currentTarget: { files: [{}], value: "x" } });
  await wait(20);
  const send = async () => {
    tap(sheet, says("Send this photo"));
    await wait(20);
    return sheet.textContent;
  };
  assert.match(await send(), /The hub didn't answer, so the photo may not have been sent\. Try again in a minute\. The photo's still here to send again\./);
  assert.deepEqual([canvas.width, classed("pc-ph-hidden")(canvas)], [800, false]);
  replies.push(said(401, {}), said(202, { check: "0123456789abcdef", waitSeconds: 90 }));
  await send();
  assert.deepEqual([sheet.find(link("Log in"))?.attributes.href, canvas.width], ["/#pc", 800], "a photo the hub refused is still there too");
  assert.match(await send(), /Claude is looking/);
  assert.equal(canvas.width, 1, "it's wiped once the hub has it");
  await wait(2100);
  assert.deepEqual(limits, [true, true, true, true], "neither a send nor a look waits for ever");
});

test("an amount typed and not saved is still there after a look at another tab, on the part's own sheet too, and never in another build", async (t) => {
  const [part, ...rest] = gaming.build.parts;
  const bought = { ...gaming.build, budget: null, parts: [{ ...part, have: "bought", paid: null }, ...rest] };
  const root = await studio(t, { hub: hubWith({ "0000000a": { name: "First", build: bought }, "0000000b": { name: "Second", build: bought } }) });
  await wait(100);
  const under = (/** @type {any} */ one) => [one, ...one.childNodes.flatMap(under)];
  const boxes = () => under(root).filter((/** @type {Thing} */ one) => one.nodeName === "input" && classed("pc-cost-field")(one));
  const budget = () => boxes().find((/** @type {Thing} */ one) => one.attributes.placeholder === "none");
  const paidFor = () => boxes().find((/** @type {Thing} */ one) => one.attributes.placeholder === "0.00");
  const type = (/** @type {Thing} */ box, /** @type {string} */ value) => box.fire("input", { target: { value }, currentTarget: { value } });
  tap(root, says("For real"));
  await wait(50);
  type(budget(), "900");
  type(paidFor(), "77.5");
  await wait(20);
  tap(root, says("Build"));
  await wait(50);
  assert.equal(boxes().length, 0);
  tap(root, says("For real"));
  await wait(50);
  assert.deepEqual([budget(), paidFor()].map((one) => one.attributes.value), ["900", "77.5"]);
  const typed = new Map([[`paid ${part.id}`, "77.5"]]);
  const sheet = new Thing("main");
  t.after(() => lib.render(null, sheet));
  const show = (/** @type {object} */ now) => lib.render(lib.h(lib.PartPanel, { build: { ...bought, parts: [{ ...bought.parts[0], ...now }, ...rest] }, part: { ...bought.parts[0], ...now }, checks: [], drawer: null, actions: { ops() {}, move() {}, remove() {}, unplug() {}, close() {} }, typed }), sheet);
  const paid = () => sheet.find((/** @type {Thing} */ one) => one.attributes.id === "pc-paid")?.attributes.value;
  show({});
  await wait(20);
  assert.equal(paid(), "77.5");
  show({ paid: 7_750 });
  await wait(20);
  assert.deepEqual([paid(), typed.size], ["77.50", 0], "once it's saved what was typed is let go");
  await menu(root, "Your builds");
  tap(root, (one) => classed("pc-saved-card-open")(one) && one.textContent.startsWith("Second"));
  await wait(200);
  assert.equal(named(root), "Second");
  assert.deepEqual([budget(), paidFor()].map((one) => one.attributes.value), ["", ""], "what was typed for one build is never in another");
});

test("a part described by hand takes a socket however it's written, and a length that isn't a number is said, not thrown, with no name typed", () => {
  const cooler = (/** @type {string} */ sockets) => lib.draftFacts("cooler", { sockets }, "");
  assert.deepEqual(cooler("AM4, LGA 1700, lga1200 str5").facts.sockets, ["AM4", "LGA1700", "LGA1200", "sTR5"]);
  for (const [typed, meant] of [["sTR5", "sTR5"], ["strx4", "sTRX4"], ["sWRX8", "sWRX8"], ["lga 1700", "LGA1700"], ["am5", "AM5"]]) assert.equal(lib.draftFacts("cpu", { socket: typed }, "").facts.socket, meant);
  assert.match(lib.draftFacts("cpu", { socket: "round" }, "").problem, /has to be a socket like/);
  assert.match(lib.draftFacts("cooler", { heightMm: "165mm" }, "").problem, /has to be/);
  assert.match(lib.draftFacts("gpu", { lengthMm: "30,5" }, "").problem, /has to be/);
  assert.equal(lib.draftFacts("cooler", { heightMm: "165" }, "").name, lib.draftFacts("cooler", { heightMm: "165" }, "  ").name);
  assert.equal(lib.draftFacts("cooler", { heightMm: "165" }, "My cooler").name, "My cooler");
  assert.match(lib.draftFacts("cooler", {}, "!").problem, /^A name is/);
});

test("on a keyboard the ring goes once what was in the hand is placed, and Enter on Fit is left to Fit", async (t) => {
  const root = new Thing("main");
  t.after(() => lib.render(null, root));
  const card = gaming.build.parts.find((/** @type {any} */ one) => one.kind === "gpu");
  /** @type {any[]} */
  const taps = [];
  const edit = { tap: (/** @type {any} */ one) => void taps.push(one) };
  const show = async (/** @type {any} */ hand) => {
    lib.render(lib.h(lib.BenchView, { build: gaming.build, edit: { ...edit, state: { ...lib.initialState(gaming.build), hand } } }), root);
    await wait(30);
  };
  const bench = () => /** @type {Thing} */ (root.find(classed("pc-bench")));
  const ring = () => root.find(classed("pc-key-ring")) !== null;
  await show({ what: "move", id: card.id });
  bench().fire("keydown", { key: "ArrowRight" });
  await wait(20);
  assert.equal(ring(), true);
  bench().fire("keydown", { key: "Enter", target: root.find(classed("pc-fit")) });
  assert.deepEqual(taps, [], "Enter on the Fit button places nothing");
  bench().fire("keydown", { key: "Enter" });
  assert.equal(taps.length, 1);
  assert.equal(taps[0].what, "place");
  await show(null);
  assert.equal(ring(), false, "it doesn't land on whichever part has that number");
  bench().fire("keydown", { key: "Enter" });
  assert.equal(taps.length, 1);
});

test("a save that answers after its form was cancelled brings nothing back and shuts no other part's form, and what's typed can't change while it's saving", async (t) => {
  const root = new Thing("main");
  t.after(() => lib.render(null, root));
  const build = { ...gaming.build, parts: gaming.build.parts.map((/** @type {any} */ one) => ({ ...one, have: "need", paid: null })) };
  /** @type {((reply: any) => void)[]} */
  const answers = [];
  const fine = (/** @type {any} */ value) => async () => ({ ok: true, value });
  const client = { features: fine({ deals: true, dealsPage: true }), mode: fine("normal"), searches: fine([]), page: fine([]), drawer: fine([]), watch: () => new Promise((done) => answers.push(done)) };
  lib.render(lib.h(lib.CostsView, { build, apply: () => null, prefix: "pc", client }), root);
  await wait(40);
  const form = () => root.find(classed("pc-cost-watch-form"));
  const about = () => form()?.attributes["aria-label"];
  const watch = async (/** @type {number} */ nth) => {
    let seen = 0;
    tap(root, (one) => classed("pc-cost-watch")(one) && seen++ === nth);
    await wait(20);
  };
  const send = async () => {
    form()?.fire("submit");
    await wait(20);
  };
  await watch(0);
  const first = about();
  await send();
  assert.equal(answers.length, 1);
  const field = form()?.find((one) => one.nodeName === "input");
  assert.equal(/** @type {any} */ (field)?.readOnly ?? field?.attributes.readOnly, true);
  tap(root, says("Cancel"));
  await wait(20);
  assert.equal(form(), null);
  await watch(1);
  const second = about();
  assert.notEqual(second, first);
  answers[0]({ ok: false, why: "offline", words: "the hub didn't answer" });
  await wait(20);
  assert.equal(about(), second, "a late no doesn't put the cancelled one back");
  tap(root, says("Cancel"));
  await wait(20);
  await watch(0);
  await send();
  tap(root, says("Cancel"));
  await wait(20);
  await watch(1);
  answers[1]({ ok: true, value: [] });
  await wait(20);
  assert.equal(about(), second, "a late yes doesn't shut this one");
  assert.ok(root.find(classed("pc-cost-news")) !== null, "and it still says the first was saved");
  await send();
  answers[2]({ ok: false, why: "offline", words: "the hub didn't answer" });
  await wait(20);
  assert.match(form()?.textContent ?? "", /Not saved: the hub didn't answer/);
  await send();
  answers[3]({ ok: true, value: [] });
  await wait(20);
  assert.equal(form(), null, "its own yes shuts it");
});
