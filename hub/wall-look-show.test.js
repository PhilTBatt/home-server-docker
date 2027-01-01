// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { handClock, standInCanvas } from "./wall-look-canvas-rig.js";
import { places } from "./wall-look-fixtures/places.js";
import { full } from "./wall-look-fixtures/home.js";
import { look as homeLook } from "./wall-look-home.js";
import { createLookShow, holdMs, wantMs } from "./wall-look-show.js";
import { homeTabMs } from "./wall-look.js";

/** @typedef {import("./wall-look-show.js").LookNow} LookNow */

const flip = { on: "What’s blocked?", off: "Put it back", words: { kick: "Blocked", big: "1 in 5", sub: "", rows: [["Most", "ads"]] } };

/** @param {string} id @param {string[]} tabs @param {any} [more] */
function page(id, tabs, more = {}) {
  return { kind: "look", id, title: id, under: "", bar: "tabs", at: "", opens: tabs[0], guest: false, tabs: tabs.map((tab) => ({ id: tab, name: tab, body: { kick: tab, big: tab, sub: "", rows: [["a", "b"]], state: "ok", tone: "watch", draw: { picks: { three: { kick: "Third", big: "Three", sub: "", rows: [] } } }, ...(tab === "network" ? { flip } : {}) } })), ...more };
}

/** @param {any} [options] */
async function shown(options = {}) {
  const clock = handClock();
  /** @type {any[]} */
  const frames = [];
  /** @type {string[][]} */
  const picked = [];
  /** @type {string[]} */
  const opened = [];
  /** @type {Record<string, any>} */
  const answers = { home: full, server: page("server", ["server", "network", "health"]), sky: page("sky", ["sky", "moon"]), bench: page("bench", ["one", "two"], { bar: "steps" }), ...options.answers };
  const box = { hidden: true };
  let cleared = 0;
  const spotted = { cont: 0, fits: () => true, paint: () => undefined, rests: () => true, turns: true, spots: () => [{ key: "to-moon", box: [900, 300, 1000, 400], tab: "moon" }, { key: "third", box: [1100, 300, 1200, 400], pick: "three" }, { key: "tile", box: [1300, 300, 1400, 400], open: "memory" }] };
  /** @type {LookNow} */
  let now = { moment: "home", open: null, homeTab: null, said: null, clock: "18:24", still: false, reduced: false, dim: false, awake: true, guest: false, local: null, turn: null, spin: 0 };
  /** @type {any} */
  const parts = {
    box, canvas: { getContext: () => standInCanvas().context }, holder: { querySelectorAll: () => [] },
    views: async () => ({ drawFrame: (/** @type {any} */ _holder, /** @type {any} */ view, /** @type {any} */ acts) => void frames.push({ view, acts }), forgetFrame: () => void cleared++ }),
    pages: { home: async () => ({ look: homeLook }), sky: async () => ({ look: spotted }), server: async () => ({ look: { ...spotted, spots: undefined, turns: undefined } }) },
    ask: async (/** @type {string} */ address) => {
      const id = /look\/([a-z]+)/.exec(address)?.[1] ?? "";
      const one = answers[id];
      return one === undefined ? { status: 500, body: null } : { status: 200, body: typeof one === "function" ? await one() : one };
    },
    storage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined },
    now: clock.now, frame: clock.ask, cancel: clock.cancel, later: clock.later, unlater: clock.unlater,
    makeCanvas: () => ({ width: 64, height: 64, getContext: () => standInCanvas().context }), visible: () => true,
    picked: (/** @type {string} */ from, /** @type {string} */ tab) => void picked.push([from, tab]),
    again: () => show.update(now),
    ...options.parts,
  };
  if (options.phone) parts.opens = (/** @type {string} */ id) => void opened.push(id);
  const show = createLookShow(parts);
  const settle = async () => {
    for (let i = 0; i < 6; i++) await new Promise((resolve) => setImmediate(resolve));
    clock.pass(48);
  };
  const put = async (/** @type {Partial<LookNow>} */ more) => {
    now = { ...now, ...more };
    show.update(now);
    await settle();
    show.update(now);
    return frames.at(-1)?.view;
  };
  const open = (/** @type {string} */ id, /** @type {string | null} */ tab = null, key = id) => put({ moment: "page", open: { id, tab, key } });
  await put({});
  return { show, clock, frames, picked, opened, answers, box, put, open, settle, view: () => frames.at(-1).view, cleared: () => cleared };
}

test("Home opens on its own tab, a picked one stays two minutes and is told to the hub, then Home goes back", async () => {
  const { show, clock, picked, put, view } = await shown();
  assert.deepEqual([view().page.id, view().tab.id], ["home", "next"]);
  show.tap({ kind: "tab", key: "train" });
  assert.equal(view().tab.id, "train");
  assert.deepEqual(picked, [["home", "train"]]);
  clock.move(20_000);
  await put({});
  clock.move(homeTabMs - 21_000);
  await put({});
  assert.equal(view().tab.id, "train");
  clock.move(1_100);
  await put({});
  assert.equal(view().tab.id, "next");
  await put({ homeTab: { tab: "server", at: clock.now() } });
  assert.equal(view().tab.id, "server", "one said to the hub works the same");
});

test("Back on Home does something only where the tab it leaves isn't the one it would go to, so a press is never swallowed", async () => {
  const { show, clock, put, view } = await shown();
  assert.deepEqual([show.putsBack(), show.back()], [false, false]);
  show.tap({ kind: "tab", key: "train" });
  assert.deepEqual([show.putsBack(), show.back()], [true, true]);
  assert.equal(view().tab.id, "next");
  show.tap({ kind: "tab", key: "train" });
  await put({ homeTab: { tab: "train", at: clock.now() } });
  assert.deepEqual([show.putsBack(), show.back(), view().tab.id], [false, false, "train"], "once the hub has the tab too, Home stays on it");
  show.tap({ kind: "more", key: "more" });
  assert.equal(show.putsBack(), true);
  assert.equal(show.putBack(), true);
  assert.equal(show.putsBack(), false);
});

test("a note about what's already up on Home isn't said twice, and there are never more than two", async () => {
  const notes = [{ tone: "bad", what: "A", since: "", tab: "next" }, { tone: "bad", what: "B", since: "" }, { tone: "next", what: "C", since: "" }, { tone: "next", what: "D", since: "" }];
  const { open, view } = await shown({ answers: { home: { ...full, notes } } });
  assert.deepEqual(view().notes.map((/** @type {any} */ note) => note.what), ["B", "C"]);
  await open("sky");
  assert.deepEqual(view().notes.map((/** @type {any} */ note) => note.what), ["A", "B"]);
});

test("a page opens at the tab it was asked for, his pick wins over it, and a new word from the hub wins over his pick", async () => {
  const { show, clock, picked, open, view } = await shown();
  await open("server", "health");
  assert.deepEqual([view().page.id, view().tab.id], ["server", "health"]);
  show.tap({ kind: "tab", key: "server" });
  assert.equal(view().tab.id, "server");
  assert.deepEqual(picked, [["server", "server"]]);
  await open("server", "health");
  assert.equal(view().tab.id, "server");
  clock.move(5_000);
  await open("server", "network");
  assert.equal(view().tab.id, "network");
  await open("server", null, "server again");
  assert.equal(view().tab.id, "server", "opened again it starts again");
});

test("two quick picks never flick back when the hub says the first one", async () => {
  const { show, clock, open, view } = await shown();
  await open("server", null);
  show.tap({ kind: "tab", key: "network" });
  clock.move(200);
  show.tap({ kind: "tab", key: "health" });
  clock.move(200);
  await open("server", "network");
  assert.equal(view().tab.id, "health");
  await open("server", "health");
  assert.equal(view().tab.id, "health");
});

test("Tell me more opens and shuts, and shuts when the tab changes; a flip turns over instead", async () => {
  const { show, open, view } = await shown();
  await open("server");
  show.tap({ kind: "more", key: "more" });
  assert.deepEqual([view().more, view().flip], [true, false]);
  show.tap({ kind: "more", key: "more" });
  assert.equal(view().more, false);
  show.tap({ kind: "more", key: "more" });
  show.tap({ kind: "tab", key: "network" });
  assert.deepEqual([view().more, view().flip], [false, false]);
  show.tap({ kind: "more", key: "more" });
  assert.deepEqual([view().more, view().flip], [false, true]);
  show.tap({ kind: "tab", key: "health" });
  assert.equal(view().flip, false);
});

test("a thing in the drawing can be picked, put back, open a tab, or on the phone open a page", async () => {
  const wall = await shown();
  await wall.open("sky");
  await wall.settle();
  assert.deepEqual(wall.show.targets().map((one) => one.key), ["to-moon", "third"], "a page's tile is no button on the TV");
  assert.deepEqual(wall.show.targets()[0].box, { left: 600, top: 200, width: 100 * (2 / 3), height: 100 * (2 / 3) });
  wall.show.tap({ kind: "spot", key: "third" });
  assert.equal(wall.view().picked.big, "Three");
  wall.show.tap({ kind: "spot", key: "third" });
  assert.equal(wall.view().picked, null);
  assert.equal(wall.show.tap({ kind: "spot", key: "not there" }), false);
  wall.show.tap({ kind: "spot", key: "to-moon" });
  assert.equal(wall.view().tab.id, "moon");
  const phone = await shown({ phone: true });
  await phone.open("sky");
  await phone.settle();
  assert.ok(phone.show.targets().some((one) => one.key === "tile"));
  phone.show.tap({ kind: "spot", key: "tile" });
  assert.deepEqual(phone.opened, ["memory"]);
});

test("an example on Ask Jarvis is asked of him by its name, never opened or looked closer at", async () => {
  /** @type {string[]} */
  const says = [];
  const example = { cont: 0, fits: () => true, paint: () => undefined, rests: () => true, spots: () => [{ key: "ask-the-time", box: [900, 300, 1000, 400], say: { id: "the-time", words: "What’s the time?" } }] };
  const one = await shown({ parts: { says: (/** @type {string} */ id) => void says.push(id), pages: { home: async () => ({ look: homeLook }), sky: async () => ({ look: example }) } } });
  await one.open("sky");
  await one.settle();
  assert.deepEqual(one.show.targets().map((spot) => spot.key), ["ask-the-time"]);
  assert.deepEqual(one.show.words({ kind: "spot", key: "ask-the-time" }), { title: "What’s the time?", choose: "Ask him", say: "the-time" });
  assert.equal(one.show.tap({ kind: "spot", key: "ask-the-time" }), true);
  assert.deepEqual([says, one.view().picked, one.opened], [["the-time"], null, []]);
});

test("left and right go along the tabs and stop at the ends, and never move the workbench", async () => {
  const { show, open, view } = await shown();
  await open("server");
  assert.equal(show.beside(-1), false);
  assert.equal(show.beside(1), true);
  assert.equal(view().tab.id, "network");
  show.beside(1);
  assert.deepEqual([show.beside(1), view().tab.id], [false, "health"]);
  await open("bench");
  assert.deepEqual([show.beside(1), view().tab.id], [false, "one"]);
});

test("a step tapped on the workbench is only handed on: the page moves when the walk-through does, never by itself", async () => {
  const { show, picked, open, view } = await shown();
  await open("bench");
  show.tap({ kind: "tab", key: "two" });
  await open("bench");
  assert.deepEqual([picked, view().tab.id], [[["bench", "two"]], "one"]);
});

test("a tab that goes while it's up falls back to the page's own first one", async () => {
  const { show, clock, answers, open, view } = await shown();
  await open("server");
  show.tap({ kind: "tab", key: "health" });
  answers.server = page("server", ["server", "network"]);
  clock.move(31_000);
  await open("server");
  await open("server");
  assert.equal(view().tab.id, "server");
});

test("what was up stays while the next page is on its way, but not for long, and a page that can't be read says so", async () => {
  /** @type {(value: any) => void} */
  let arrive = () => undefined;
  const { show, clock, open, put, view } = await shown({ answers: { sky: () => new Promise((resolve) => (arrive = resolve)) } });
  await open("sky");
  assert.equal(view().page.id, "home");
  clock.move(holdMs + 50);
  await put({});
  assert.deepEqual([view().page.id, view().body.big], ["sky", "One moment"]);
  arrive(page("sky", ["sky", "moon"]));
  await put({});
  assert.equal(view().body.big, "sky");
  await open("music");
  await put({});
  assert.deepEqual([view().body.state, view().body.kick, view().body.big], ["failed", "No answer", "From the hub"]);
  assert.equal(show.none("music"), false);
});

test("locked down, the frame and drawing go, everything read is dropped, and picks are forgotten", async () => {
  const { show, box, put, open, view, cleared } = await shown();
  show.tap({ kind: "tab", key: "train" });
  await open("server");
  show.update({ moment: "locked", open: null, homeTab: null, said: null, clock: "", still: true, reduced: false, dim: true, awake: false, guest: false, local: null, turn: null, spin: 0 });
  assert.deepEqual([box.hidden, cleared(), show.feed.home(), show.feed.page("server").page, show.targets(), show.now()], [true, 1, null, null, [], null]);
  await put({ moment: "home", open: null });
  assert.equal(view().tab.id, "next");
});

test("guests arriving or going drops everything that was read before", async () => {
  const { show, answers, put } = await shown();
  answers.home = undefined;
  assert.notEqual(show.feed.home(), null);
  await put({ guest: true });
  assert.equal(show.feed.home(), null);
});

test("wherever what was read is dropped, the notes last shown go with it, so none sits in memory through a lockdown", () => {
  const source = readFileSync(new URL("./wall-look-show.js", import.meta.url), "utf8");
  const drops = source.split("feed.forget();").slice(1).map((after) => after.split("}")[0]);
  assert.equal(drops.length, 2);
  for (const after of drops) assert.match(after, /notesUp = \[\];/);
});

test("guests who come while an old page is up never see what Home had", async () => {
  const { show, answers, put } = await shown();
  answers.home = undefined;
  show.update(null);
  await put({ guest: true });
  assert.equal(show.feed.home(), null);
});

test("a timer in its last minute takes Home even from a tab he picked, and he can still leave it", async () => {
  const { show, clock, picked, put, view } = await shown();
  show.tap({ kind: "tab", key: "train" });
  clock.move(1_000);
  const timed = { ...full, home: { ...full.home, opens: "timer", tabs: [{ ...full.home.tabs[0], id: "timer" }, ...full.home.tabs] } };
  await put({ shape: () => timed });
  assert.equal(view().tab.id, "timer");
  clock.move(1_000);
  const told = picked.length;
  show.tap({ kind: "tab", key: "timer" });
  assert.equal(picked.length, told, "the hub has no tab of that name to be told");
  show.tap({ kind: "tab", key: "train" });
  assert.equal(view().tab.id, "train");
  await put({ shape: undefined });
  assert.equal(view().tab.id, "train");
});

test("his words are split, what was heard is quoted, and how to answer is said with them or alone", async () => {
  const { put } = await shown();
  const colour = "#5FD8F0";
  assert.deepEqual((await put({ said: { text: "Dry, sir.", ageMs: 0, colour } })).caption, { text: "Dry, sir.", colour, hint: null });
  assert.deepEqual((await put({ said: { text: "what’s on", ageMs: 0, colour, quoted: true, hint: "Say “yes”" } })).caption, { text: "“what’s on”", colour, hint: "Say “yes”" });
  assert.equal((await put({ said: { text: "Restart the media server and the print watcher, sir?", ageMs: 0, colour, hint: "Say “yes”" } })).caption.text, "Restart the media server and the", "one line of it, so how to answer always fits under");
  assert.deepEqual((await put({ said: { text: "", ageMs: 0, colour, hint: "Say “yes”" } })).caption, { text: "", colour, hint: "Say “yes”" });
  assert.equal((await put({ said: { text: "", ageMs: 0, colour } })).caption, null);
  assert.deepEqual((await put({ said: { text: "Restart the media server and the print watcher, sir?", ageMs: 90_000, colour, asks: true, hint: "Say “yes”" } })).caption, { text: "Restart the media server and the print watcher, sir?", colour, hint: "Say “yes”", asks: true }, "a question he’s waiting on is there whole");
});

test("nothing is painted till the fonts are in, or a moment has passed without them", async () => {
  /** @type {() => void} */
  let load = () => undefined;
  const slow = await shown({ parts: { fonts: () => new Promise((resolve) => (load = () => resolve(undefined))) } });
  assert.deepEqual([slow.frames.length, slow.box.hidden], [0, false]);
  load();
  await slow.settle();
  assert.equal(slow.view().page.id, "home");
  const never = await shown({ parts: { fonts: () => new Promise(() => undefined) } });
  never.clock.move(1_600);
  await never.put({});
  assert.equal(never.view().page.id, "home");
});

test("a drawing's file that won't load is asked for again under another name", async () => {
  /** @type {any[]} */
  const reloads = [];
  const { clock, open, put } = await shown({ parts: { pages: { sky: async () => { throw new Error("no"); } }, reload: async (/** @type {string} */ id, /** @type {number} */ tries) => {
    reloads.push([id, tries]);
    return { look: homeLook };
  } } });
  await open("sky");
  assert.deepEqual(reloads, []);
  clock.move(5_100);
  await put({});
  assert.deepEqual(reloads, [["sky", 1]]);
});

test("a thing he picked is put back when it's no longer on the page, and stays picked while it is", async () => {
  const { show, open, view, clock, answers, put } = await shown();
  await open("sky", "sky");
  show.tap({ kind: "spot", key: "third" });
  assert.equal(view().picked?.big, "Three");
  clock.move(31_000);
  await put({});
  await put({});
  assert.equal(view().picked?.big, "Three");
  answers.sky = page("sky", ["sky", "moon"]);
  answers.sky.tabs[0].body.draw = { picks: {} };
  clock.move(31_000);
  await put({});
  await put({});
  assert.equal(view().picked, null);
  assert.ok(view().wordsKey.endsWith("/"));
});

test("in front of a page that never got a new drawing it keeps what was up, then says one moment, then says when it can't be opened, and never asks the hub for a new-look page of it", async () => {
  /** @type {string[]} */
  const asked = [];
  /** @type {string[][]} */
  const told = [];
  const { show, clock, put, view } = await shown({ parts: { failed: (/** @type {string[]} */ ...what) => void told.push(what) }, answers: { mail: () => void asked.push("mail") } });
  const old = (/** @type {boolean} */ failed, key = "mail@1") => put({ moment: "page", open: { id: "mail", tab: null, key, title: "Your email", old: { failed } } });
  await old(false);
  assert.deepEqual([view().page.id, show.opening()], ["home", true], "no flash of a page that's only there for a moment");
  clock.move(holdMs);
  await old(false);
  assert.deepEqual([view().page.id, view().body.big, view().body.state, show.opening()], ["mail", "One moment", "waiting", true]);
  await old(true);
  assert.deepEqual([view().body.kick, view().body.big, view().body.sub, view().body.state, show.opening()], ["Can’t open it yet", "Your email", "I’ll keep trying.", "failed", false]);
  await old(true);
  assert.deepEqual([asked, told], [[], [["mail", "not read"]]], "said to the hub once");
  assert.deepEqual([show.beside(1), show.putBack()], [false, false]);
  await put({ moment: "home", open: null });
  assert.equal(view().page.id, "home");
});

test("a page or Home that can't be read while the hub's answering is said to be that one, and only a hub that's gone is said to have given no answer", async () => {
  const { clock, answers, put, view } = await shown({ answers: { sky: () => { throw new Error("no"); } } });
  const said = () => [view().body.kick, view().body.big, view().body.sub, view().body.state];
  const sky = { id: "sky", tab: null, key: "sky", title: "Night sky" };
  await put({ moment: "page", open: sky });
  assert.deepEqual(said(), ["Can’t open it yet", "Night sky", "I’ll keep trying.", "failed"]);
  await put({ gone: true });
  assert.deepEqual(said(), ["No answer", "From the hub", "I’ll keep trying.", "failed"]);
  answers.home = () => ({ kind: "home" });
  await put({ moment: "home", open: null, gone: false });
  clock.move(200_000);
  await put({});
  assert.deepEqual(said(), ["Can’t open it yet", "Home", "I’ll keep trying.", "failed"]);
  await put({ gone: true });
  assert.deepEqual(said().slice(0, 2), ["No answer", "From the hub"]);
});

test("it can say whether a page's drawing is here yet, so the clock in the corner stays till the big one can be drawn", async () => {
  const { show } = await shown();
  assert.deepEqual([show.drawn("home"), show.drawn("standby")], [true, false]);
});

/** @param {any} [more] */
async function placedShow(more = {}) {
  /** @type {any[]} */
  const went = [];
  let mails = 0;
  const box = { hidden: true, classList: { list: new Set(), toggle(/** @type {string} */ name, /** @type {boolean} */ on) { on ? this.list.add(name) : this.list.delete(name); } } };
  const got = await shown({ answers: { places, music: page("music", ["music"]), daymap: page("daymap", ["one", "two"], { bar: "steps" }), overnight: page("overnight", ["night"]), ...more.answers }, parts: { box, places: true, goes: (/** @type {string} */ id, /** @type {boolean} */ aside) => void went.push([id, aside]), mail: () => void mails++, ...more.parts } });
  return { ...got, went, mails: () => mails, box };
}

test("a screen that's told the places draws them, with no notes beside, and one that isn't keeps the frame it had", async () => {
  const { view, open, box, put, show } = await placedShow();
  assert.deepEqual([view().places?.at, view().notes, box.classList.list.has("lk-on-places")], ["home", [], true]);
  await open("sky");
  assert.deepEqual([view().places?.at, view().places?.low.map((/** @type {any} */ one) => one.key)], ["day", ["tab:sky", "tab:moon", "page:overnight"]]);
  assert.equal(show.more(), "More about this");
  await put({ moment: "ringing", open: null, local: page("ringing", ["ringing"]) });
  assert.deepEqual([view().places ?? null, box.classList.list.has("lk-on-places"), show.placed()], [null, false, null], "a phone ringing takes the whole wall");
  const old = await shown({ answers: { places } });
  assert.deepEqual([old.view().places ?? null, old.show.placed()], [null, null]);
});

test("the same places are the same drawing, so a clock tick draws nothing new in the rows", async () => {
  const { view, put } = await placedShow();
  const first = view().places;
  await put({ clock: "18:25" });
  assert.equal(view().places, first);
});

test("guests arriving never see the places read before", async () => {
  const { view, put, show } = await placedShow();
  assert.notEqual(show.placed(), null);
  await put({ guest: true });
  assert.equal(view().places ?? null, null, "his places are never shown to them, and these say they're his");
});

test("a move lights where it's going at once, asks the hub once he's rested on it, and gives up if it never opens", async () => {
  const { view, went, clock, show, open, settle } = await placedShow();
  await open("sky");
  assert.equal(show.go("daymap", { aside: true, restMs: 200 }), true);
  assert.deepEqual([view().places.tiles.find((/** @type {any} */ one) => one.here)?.key, went], ["daymap", []]);
  show.go("sky", { aside: true, restMs: 200 });
  show.go("daymap", { aside: true, restMs: 200 });
  clock.pass(210);
  assert.deepEqual(went, [["daymap", true]], "passing over one never opens it");
  assert.equal(view().page.id, "sky", "what was up stays till the next one's here");
  await open("daymap");
  assert.deepEqual([view().places.tiles.find((/** @type {any} */ one) => one.here)?.key, view().places.steps], ["daymap", true]);
  show.go("sky", { aside: true });
  assert.deepEqual(went.at(-1), ["sky", true]);
  clock.pass(wantMs + 100);
  await settle();
  await open("daymap");
  assert.equal(view().places.tiles.find((/** @type {any} */ one) => one.here)?.key, "daymap");
  show.go("sky", { aside: true });
  show.unwant();
  assert.equal(view().places.tiles.find((/** @type {any} */ one) => one.here)?.key, "daymap", "the hub said no, so it goes straight back");
});

test("along the bottom, the tabs change here and the page beside them opens, and it stops at the ends", async () => {
  const { view, open, show, went, picked } = await placedShow();
  await open("sky");
  assert.equal(show.beside(-1), false);
  assert.equal(show.beside(1), true);
  assert.deepEqual([view().tab.id, picked.at(-1)], ["moon", ["sky", "moon"]]);
  assert.equal(show.beside(1), true);
  assert.deepEqual(went, [["overnight", true]]);
  await open("overnight");
  assert.equal(show.beside(-1), true, "and back to the page it sits beside");
  assert.deepEqual([went.at(-1), view().places.at, view().places.low.find((/** @type {any} */ one) => one.now)?.key], [["moon", true], "day", "tab:moon"], "lit at once, with the same places round it");
});

test("going to one tab of a page from the inbox keeps the places up while it opens", async () => {
  const { view, show, went, open } = await placedShow();
  await open("sky");
  show.go("health");
  assert.deepEqual([went.at(-1), view().places?.at, view().places.low.find((/** @type {any} */ one) => one.now)?.key], [["health", false], "day", "tab:sky"]);
});

test("the Wi-Fi code is the one drawing that isn't enlarged, since a phone has to read it", async () => {
  const code = page("settings", ["wifi"]);
  code.tabs[0].body = { ...code.tabs[0].body, draw: { kind: "code" } };
  const { box, open } = await placedShow({ answers: { settings: code } });
  assert.equal(box.classList.list.has("lk-on-code"), false);
  await open("settings");
  assert.equal(box.classList.list.has("lk-on-code"), true);
  await open("sky");
  assert.equal(box.classList.list.has("lk-on-code"), false);
});

test("pressing a place, a tile that leads away or the count does what each says", async () => {
  const { frames, went, mails, show } = await placedShow();
  const { acts } = frames.at(-1);
  acts.open("server");
  acts.open("play");
  acts.mail();
  assert.deepEqual([went, mails()], [[["server", false], ["music", true]], 1]);
  assert.deepEqual(show.words({ kind: "place", key: "play" }), { title: "Watch and play", choose: "Open", page: "music" });
  assert.equal(show.words({ kind: "mail", key: "mail" }).title, "Inbox");
});
