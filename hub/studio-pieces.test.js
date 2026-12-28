// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";

/**
 * @param {string} file
 * @returns {Promise<any>}
 */
async function bundled(file) {
  const built = await build({ entryPoints: [new URL(file, import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", jsx: "automatic", jsxImportSource: "preact", absWorkingDir: new URL(".", import.meta.url).pathname });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

const history = await bundled("./src/studio/history.ts");
const autosave = await bundled("./src/studio/autosave.ts");
const leaving = await bundled("./src/studio/leaving.ts");
const saved = await bundled("./src/studio/saved.tsx");
const menu = await bundled("./src/studio/menu.ts");
const lessons = await bundled("./src/studio/lessons.tsx");

/** @param {number} n */
const step = (n) => ({ value: n, by: history.you, label: `step ${n}` });

test("the history keeps the last 100 steps, and a merged run is one step", () => {
  /** @type {any[]} */
  let past = [];
  for (let n = 0; n < 130; n += 1) past = history.remembered(past, step(n));
  assert.equal(past.length, history.mostSteps);
  assert.deepEqual([past[0].value, past[99].value], [30, 129]);
  assert.equal(history.merges("slide r1", "slide r1", past), true);
  assert.equal(history.merges("slide r1", "slide r2", past), false);
  assert.equal(history.merges(null, null, past), false);
  assert.equal(history.merges("slide r1", "slide r1", []), false, "nothing to merge into");
});

test("undo and redo move one step across, swapped for what's showing, and say what they did", () => {
  const swap = (/** @type {any} */ one) => ({ ...one, value: "now" });
  assert.equal(history.undone({ past: [], future: [] }, swap), null);
  assert.equal(history.redone({ past: [], future: [] }, swap), null);
  const back = history.undone({ past: [step(1), step(2)], future: [] }, swap);
  assert.deepEqual([back.step.value, back.past.map((/** @type {any} */ one) => one.value), back.future], [2, [1], [{ value: "now", by: "you", label: "step 2" }]]);
  const again = history.redone({ past: back.past, future: back.future }, swap);
  assert.deepEqual([again.step.value, again.past.map((/** @type {any} */ one) => one.value), again.future], ["now", [1, "now"], []]);
  assert.equal(history.undoWords({ by: "you", label: "turn LED led1" }), "Undid: turn LED led1");
  assert.equal(history.undoWords({ by: "you", label: "turn LED led1" }, true), "Redid: turn LED led1");
  assert.equal(history.undoWords({ by: "Jarvis" }), "Undid Jarvis's change");
  assert.equal(history.undoWords({ by: "you" }), null);
});

test("autosave waits 800 ms, retries after 2, 5 and 15 s and then every 30 s", () => {
  assert.equal(autosave.saveAfterMs, 800);
  assert.deepEqual([0, 1, 2, 3, 9].map(autosave.retryDelay), [2000, 5000, 15000, 30000, 30000]);
});

test("the save status puts a login first, then a failure while unsaved, then sending, waiting, new and saved", () => {
  const base = { loggedOut: false, loginWords: "Log in first.", failing: null, dirty: false, sending: false, fresh: false };
  const kind = (/** @type {object} */ change) => autosave.saveStatus({ ...base, ...change }).kind;
  assert.equal(kind({ loggedOut: true, failing: "x", dirty: true, sending: true }), "login");
  assert.equal(kind({ failing: "Couldn't save", dirty: true, sending: true }), "failing");
  assert.equal(kind({ failing: "Couldn't save" }), "saved", "a failure once it's saved is gone");
  assert.equal(kind({ sending: true, dirty: true }), "saving");
  assert.equal(kind({ dirty: true }), "waiting");
  assert.equal(kind({ fresh: true }), "new");
  assert.equal(kind({}), "saved");
  assert.deepEqual(autosave.saveStatus({ ...base, failing: "Couldn't save: no.", dirty: true }), { kind: "failing", words: "Couldn't save: no." });
  assert.deepEqual(["failing", "login", "saved", "new"].map((one) => autosave.shortStatus({ kind: one, words: "Words" })), ["Not saved", "Not logged in", "Words", "Words"]);
});

test("a damaged file comes before everything but a login, in its own words, and is said once without 'Not saved' in front", () => {
  const words = autosave.damagedWords("circuits", "circuits.json");
  assert.match(words, /^Your saved circuits can't be read: .*damaged.*left as it is\. .*this tab only.*api\/data\/circuits\.json/);
  const base = { loggedOut: false, loginWords: "Log in first.", damaged: words, failing: null, dirty: false, sending: false, fresh: true };
  for (const more of [{}, { dirty: true, failing: "Couldn't save" }, { sending: true, dirty: true }]) assert.deepEqual([autosave.saveStatus({ ...base, ...more }).words, autosave.shortStatus(autosave.saveStatus({ ...base, ...more }))], [words, "Can't save"], "never New, Saving or Saved");
  assert.equal(autosave.saveStatus({ ...base, loggedOut: true }).kind, "login");
  assert.equal(autosave.savedNews("saved", autosave.saveStatus(base)), words);
  assert.equal(autosave.couldnt("open it", { why: "damaged", words }), words);
  assert.equal(autosave.couldnt("open it", { why: "offline", words: "the hub didn't answer" }), "Couldn't open it: the hub didn't answer.");
});

test("what was sent and not answered is known again, a new one keeps one key until it's saved, and both are read back strictly", () => {
  let made = 0;
  const newKey = () => String((made += 1)).padStart(32, "0");
  const first = autosave.trying({ id: null, name: "One" }, { a: 1 }, newKey);
  const second = autosave.trying(first, { a: 2 }, newKey);
  assert.deepEqual([first.key, second.key, made], ["1".padStart(32, "0"), "1".padStart(32, "0"), 1]);
  assert.deepEqual([{ a: 1 }, { a: 2 }, { a: 3 }].map((one) => autosave.wasSent(second, one)), [true, true, false]);
  assert.equal(autosave.trying({ id: "0000000a" }, {}, newKey).key, undefined, "a saved one has its id already");
  let many = first;
  for (let n = 0; n < 9; n += 1) many = autosave.trying(many, { n }, newKey);
  assert.deepEqual([many.tried.length, autosave.wasSent(many, { n: 8 }), autosave.wasSent(many, { a: 1 })], [autosave.mostTried, true, false]);
  assert.deepEqual(autosave.readTrying(JSON.parse(JSON.stringify(second))), { key: second.key, tried: second.tried });
  assert.deepEqual([autosave.readTrying({ key: "x", tried: [1] }), autosave.readTrying({})], [{}, {}]);
  assert.deepEqual([autosave.readTrying({ tried: ["a".repeat(41)] }), autosave.readTrying({ tried: Array(autosave.mostTried + 1).fill("a") }), autosave.readTrying({ key: 7, tried: "a" })], [{}, {}, {}]);
});

test("the save status is said once when it changes, and only the changes worth saying", () => {
  const say = (/** @type {string} */ was, /** @type {string} */ kind) => autosave.savedNews(was, { kind, words: "the hub didn't answer" });
  assert.equal(say("saving", "saved"), "Saved");
  assert.equal(say("failing", "saved"), "Saved");
  assert.equal(say("new", "saved"), null, "opening one isn't news");
  assert.equal(say("saved", "saved"), null);
  assert.equal(say("waiting", "failing"), "Not saved: the hub didn't answer");
  assert.equal(say("saved", "login"), "the hub didn't answer");
  assert.equal(say("saved", "waiting"), null);
});

test("the open copy is kept in the tab's own storage and read back only through its reader", () => {
  /** @type {Map<string, string>} */
  const shelf = new Map();
  let full = false;
  Object.defineProperty(globalThis, "sessionStorage", {
    configurable: true,
    value: {
      getItem: (/** @type {string} */ key) => shelf.get(key) ?? null,
      setItem: (/** @type {string} */ key, /** @type {string} */ value) => {
        if (full) throw new Error("full");
        shelf.set(key, value);
      },
    },
  });
  const read = (/** @type {unknown} */ value) => (typeof value === "object" && value !== null && /** @type {any} */ (value).v === 1 ? value : null);
  autosave.keepIn("pc-unsaved", { v: 1, build: [] });
  assert.equal(shelf.get("pc-unsaved"), '{"v":1,"build":[]}');
  assert.deepEqual(autosave.readKept("pc-unsaved", read), { v: 1, build: [] });
  assert.equal(autosave.readKept("nothing", read), null);
  shelf.set("odd", '{"v":2}');
  shelf.set("broken", "{not json");
  assert.deepEqual([autosave.readKept("odd", read), autosave.readKept("broken", read)], [null, null]);
  full = true;
  assert.doesNotThrow(() => autosave.keepIn("pc-unsaved", { v: 1 }));
  assert.equal(shelf.get("pc-unsaved"), '{"v":1,"build":[]}');
  Reflect.deleteProperty(globalThis, "sessionStorage");
  assert.equal(autosave.readKept("pc-unsaved", read), null, "no storage at all reads as nothing");
});

/** @param {string} [seen] */
function listener(seen = "visible") {
  /** @type {{ type: string, work: (event: any) => void, first: boolean }[]} */
  const heard = [];
  const same = (/** @type {any} */ one, /** @type {string} */ type, /** @type {any} */ work, first = false) => one.type === type && one.work === work && one.first === first;
  return {
    heard,
    visibilityState: seen,
    addEventListener: (/** @type {string} */ type, /** @type {any} */ work, first = false) => void heard.push({ type, work, first }),
    removeEventListener: (/** @type {string} */ type, /** @type {any} */ work, first = false) => void heard.splice(heard.findIndex((one) => same(one, type, work, first)), heard.some((one) => same(one, type, work, first)) ? 1 : 0),
    happens(/** @type {string} */ type, /** @type {any} */ target = null, kept = false) {
      let stopped = false;
      for (const one of heard.filter((each) => each.type === type && (each.first || !kept)).sort((left, right) => Number(right.first) - Number(left.first))) one.work({ target, preventDefault: () => (stopped = true) });
      return stopped;
    },
  };
}

test("a page put away or shut has its last change sent once each, a tap on Log in is known even when the page keeps it to itself, and nothing's left listening after", () => {
  const [view, shown] = [listener(), listener()];
  let sent = 0;
  const stop = leaving.whenLeaving(view, shown, () => ({ save: () => (sent += 1), unsure: () => true }));
  shown.happens("visibilitychange");
  assert.equal(sent, 0, "coming back isn't leaving");
  shown.visibilityState = "hidden";
  shown.happens("visibilitychange");
  view.happens("pagehide");
  assert.equal(sent, 2);
  const link = (/** @type {string} */ words, /** @type {string} */ href) => ({ closest: (/** @type {string} */ which) => (which === 'a[href^="/#"]' && href.startsWith("/#") ? { textContent: words } : null) });
  const asks = (/** @type {any} */ target) => (shown.happens("click", target, true), view.happens("beforeunload"));
  assert.deepEqual([asks(link(" Log in ", "/#pc")), asks(link("Log in", "https://example.com/")), asks(link("Back", "/#workshop")), asks(null)], [false, true, true, true]);
  stop();
  assert.deepEqual([view.heard, shown.heard], [[], []]);
});

test("a box that hands its text on after a wait hands it on before the page is saved on its way out, and stops when it's gone", () => {
  const was = [globalThis.window, globalThis.document];
  const [view, shown] = [listener(), listener()];
  Object.assign(globalThis, { window: view, document: shown });
  /** @type {string[]} */
  const did = [];
  const saves = leaving.whenLeaving(view, shown, () => ({ save: () => did.push("save"), unsure: () => false }));
  const box = leaving.whenPutAway(() => did.push("box"));
  view.happens("pagehide");
  shown.happens("visibilitychange");
  shown.visibilityState = "hidden";
  shown.happens("visibilitychange");
  assert.deepEqual(did, ["box", "save", "box", "save"]);
  box();
  view.happens("pagehide");
  assert.deepEqual(did.slice(4), ["save"]);
  saves();
  assert.deepEqual([view.heard, shown.heard], [[], []]);
  Object.assign(globalThis, { window: was[0], document: was[1] });
});

test("a bad name says what's wrong with it, up to the studio's own longest name", () => {
  assert.equal(saved.nameProblem("Phil's LED!"), "'!' can't be in a name.");
  assert.equal(saved.nameProblem("a<b>#c"), "'<', '>' and '#' can't be in a name.");
  assert.equal(saved.nameProblem("é?!*~"), "'é', '?' and '!' can't be in a name, nor 2 more.");
  assert.equal(saved.nameProblem("a b", 40), null);
  assert.equal(saved.nameProblem("  "), "Type a name first.");
  assert.equal(saved.nameProblem("-x"), "A name has to start with a letter or a digit, not '-'.");
  assert.equal(saved.nameProblem("x".repeat(45)), "That's 45 characters: a name can have up to 40.");
  assert.equal(saved.nameProblem("x".repeat(45), 60), null);
  assert.equal(saved.nameProblem("x".repeat(61), 60), "That's 61 characters: a name can have up to 60.");
});

test("saved things list most recently changed first, a tie or an odd date keeping its place", () => {
  const list = [
    { id: "odd", changed: "not a date" },
    { id: "old", changed: "2026-01-01T00:00:00Z" },
    { id: "new", changed: "2026-12-01T00:00:00Z" },
    { id: "tie", changed: "2026-06-01T00:00:00Z" },
    { id: "mid", changed: "2026-06-01T00:00:00Z" },
  ];
  assert.deepEqual(saved.savedOrder(list).map((/** @type {any} */ one) => one.id), ["new", "tie", "mid", "old", "odd"]);
  assert.deepEqual(list[0].id, "odd", "the list itself is left alone");
});

test("the menu's arrow keys go round, and Home and End jump", () => {
  assert.equal(menu.menuMove(0, -1, "ArrowDown"), null);
  assert.deepEqual(["ArrowDown", "ArrowUp", "Home", "End", "a"].map((key) => menu.menuMove(4, -1, key)), [0, 3, 0, 3, null]);
  assert.deepEqual([menu.menuMove(4, 3, "ArrowDown"), menu.menuMove(4, 0, "ArrowUp")], [0, 3]);
});

test("a guide's ticks are kept per studio and per guide, and read back strictly", () => {
  assert.equal(lessons.tickKey("pc", "Fit the cooler: step by step"), "pc-ticks-fit-the-cooler-step-by-step");
  assert.equal(lessons.tickKey("cs", "x".repeat(60)).length, "cs-ticks-".length + 40);
  assert.deepEqual(lessons.readTicks('["p0","w3","x1",4,"w12","p100"]'), ["p0", "w3", "w12"]);
  assert.deepEqual([lessons.readTicks("not json"), lessons.readTicks(null), lessons.readTicks('{"p0":true}')], [[], [], []]);
  assert.equal(lessons.readTicks(JSON.stringify(Array.from({ length: 99 }, (_, n) => `p${n}`))).length, 80);
});
