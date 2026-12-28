// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { pageEvent } from "./page-dom.js";
import { offline, openPage, replied } from "./page-rig.js";
import { draftsFrom, groupWords, groupsOf, isGuestView, isReviewView, noteToSend, offWords, pageNow, pileName, pileWords, positionWords, progressWords, refusedWords, reviewNoteMost, todoText } from "./page-review-view.js";

const page = (/** @type {Partial<import("./page-review-view.js").ReviewPage>} */ more = {}) => ({ id: "weather", title: "The weather", folder: "Your day", about: "The weather: the forecast for today and the next few days.", say: "what's the weather doing", pile: null, note: null, at: null, off: false, ...more });
const counts = { all: 63, unsorted: 63, finished: 0, needsWork: 0, binned: 0 };
const fromTheApi = { pages: [page({ id: "train", title: "Your trains" }), page()], counts, showing: null, noteMost: 200 };

test("the hub's answer, as GET /page-review gives it, is read, guest mode's is told apart, and odd answers are refused before anything is drawn", () => {
  assert.ok(isReviewView(fromTheApi));
  assert.ok(isReviewView({ ...fromTheApi, showing: { id: "train", position: 1 } }));
  assert.ok(isReviewView({ ...fromTheApi, pages: [page({ pile: "needs work", note: "labels overlap", at: "2026-12-14T09:00:00.000Z" }), page({ id: "sets", about: null, say: null, folder: null, off: true, pile: "finished" })] }));
  assert.ok(isGuestView({ guest: true, pages: [], counts: null }));
  assert.ok(!isGuestView(fromTheApi));
  assert.ok(!isReviewView({ guest: true, pages: [], counts: null }));
  for (const odd of [null, [], {}, { ...fromTheApi, pages: "x" }, { ...fromTheApi, pages: [page({ id: "../x" })] }, { ...fromTheApi, pages: [page({ title: "" })] }, { ...fromTheApi, pages: [page({ pile: "burned" })] }, { ...fromTheApi, pages: [{ ...page(), off: "no" }] }, { ...fromTheApi, pages: [page({ note: "n".repeat(801) })] }, { ...fromTheApi, counts: { ...counts, binned: -1 } }, { ...fromTheApi, counts: null }, { ...fromTheApi, showing: { id: 4, position: 1 } }, { ...fromTheApi, showing: undefined }, { ...fromTheApi, noteMost: "200" }]) {
    assert.equal(isReviewView(odd), false, JSON.stringify(odd).slice(0, 80));
  }
});

test("the progress line counts what's sorted, and names the piles only when they hold something", () => {
  assert.equal(progressWords(counts), "0 of 63 sorted");
  assert.equal(progressWords({ all: 61, unsorted: 38, finished: 17, needsWork: 4, binned: 2 }), "23 of 61 sorted, 4 need work, 2 binned");
  assert.equal(progressWords({ all: 61, unsorted: 59, finished: 1, needsWork: 1, binned: 0 }), "2 of 61 sorted, 1 needs work");
});

test("the pages are grouped by pile, not reviewed first, each group named with its count, and empty groups stay", () => {
  const groups = groupsOf([page({ id: "a" }), page({ id: "b", pile: "finished" }), page({ id: "c", pile: "needs work", note: "x" }), page({ id: "d" }), page({ id: "e", pile: "binned" })]);
  assert.deepEqual(groups.map((group) => [group.key, groupWords(group), group.pages.map((one) => one.id)]), [["unsorted", "Not reviewed (2)", ["a", "d"]], ["needs work", "Needs work (1)", ["c"]], ["finished", "Finished (1)", ["b"]], ["binned", "Binned (1)", ["e"]]]);
  assert.deepEqual(groupsOf([]).map(groupWords), ["Not reviewed (0)", "Needs work (0)", "Finished (0)", "Binned (0)"]);
  assert.deepEqual([pileName(null), pileName("finished"), pileName("needs work"), pileName("binned")], ["Not reviewed", "Finished", "Needs work", "Binned"]);
});

test("the page at the top is the one tapped here, else the one the hub last showed, with where it sits and what pile it's in", () => {
  const view = { ...fromTheApi, showing: { id: "weather", position: 2 } };
  assert.equal(pageNow(fromTheApi, null), null);
  assert.equal(pageNow(view, null)?.id, "weather");
  assert.equal(pageNow(view, "train")?.id, "train");
  assert.equal(pageNow(view, "gone"), null);
  assert.equal(positionWords(view, view.pages[1]), "Page 2 of 2, in Your day");
  assert.equal(positionWords(view, page({ id: "train", folder: null, off: true })), "Page 1 of 2. Switched off, so it can be sorted but not shown");
  assert.deepEqual([pileWords(page()), pileWords(page({ pile: "finished" })), pileWords(page({ pile: "needs work" })), pileWords(page({ pile: "needs work", note: "labels overlap" }))], ["Not reviewed", "Finished", "Needs work, with no note yet", "Needs work: labels overlap"]);
  assert.match(pileWords(page({ pile: "binned" })), /^Binned: not opened on the wall/);
  assert.ok(isReviewView({ ...fromTheApi, pages: [page({ pile: "binned" })] }));
});

test("the to-do list is copied as one line a page, oldest first, the page's short name then its note", () => {
  const pages = [page({ pile: "needs work", note: "labels overlap at night", at: "2026-12-14T10:00:00.000Z" }), page({ id: "train", pile: "needs work", at: "2026-12-13T10:00:00.000Z" }), page({ id: "server", pile: "finished", at: "2026-12-12T10:00:00.000Z" }), page({ id: "sky" })];
  assert.equal(todoText(pages), "- train\n- weather: labels overlap at night");
  assert.equal(todoText([page()]), "");
});

test("a typed note is tidied before it's sent, an empty one is sent as none, and the box takes no more than the hub keeps", () => {
  assert.deepEqual([noteToSend("  labels   overlap\n at night "), noteToSend("  \n "), noteToSend("")], ["labels overlap at night", null, null]);
  assert.equal(reviewNoteMost, 200);
  assert.match(readFileSync(new URL("./page-review.html", import.meta.url), "utf8"), /<textarea id="pr-note" maxlength="200"/);
});

test("a refusal is shown in the hub's own words, a login and a restarting hub in plain ones", () => {
  assert.equal(refusedWords({ error: "That was the last page. Next unsorted goes round to any you skipped" }, 409), "That was the last page. Next unsorted goes round to any you skipped.");
  assert.equal(refusedWords(null, 401), "Log in on the hub page first, then come back.");
  assert.equal(refusedWords("<html>", 502), "The hub isn't answering just now. It may be restarting, so try again in a minute.");
  assert.equal(refusedWords({ error: 5 }, 500), "The hub replied 500.");
});

test("the page draws with textContent only, checks the hub's answer before using it, has no inline script or style, asks only the page review's routes, and the phone links to it only when the hub says it's on", () => {
  const script = readFileSync(new URL("./page-review.js", import.meta.url), "utf8");
  assert.doesNotMatch(script, /innerHTML|insertAdjacentHTML|outerHTML|document\.write/);
  assert.deepEqual([...script.matchAll(/fetch\(([^,)]*)/g)].map(([, asked]) => asked), ['"/api/page-review"', "`/api/page-review${path}`"]);
  assert.match(script, /if \(!isReviewView\(reply\)\) \{\n      message\.textContent = /, "the answer is checked before it's kept");
  assert.match(script, /if \(isGuestView\(reply\)\) \{\n      message\.textContent = guestWords;\n      all\.hidden = true;/, "guest mode is one line and no buttons");
  const html = readFileSync(new URL("./page-review.html", import.meta.url), "utf8");
  assert.match(html, /<script type="module" src="page-review\.js"><\/script>/);
  assert.doesNotMatch(html, /<script(?! type="module" src="page-review\.js")/);
  assert.doesNotMatch(html, / style="| on[a-z]+="|<style/);
  assert.match(html, /<div id="pr-all" hidden>/, "nothing shows until the hub has answered");
  const css = readFileSync(new URL("./page-review.css", import.meta.url), "utf8");
  assert.match(css, /\.page-review-page \.pr-row button \{[^}]*min-height: 48px;/, "the buttons are big enough to tap");
  const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.match(app, /pageReviewLink\.hidden = features\.pageReview !== true;/);
  const index = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  assert.match(html, /<button id="pr-bin" type="button">Bin<\/button>/);
  assert.match(script, /void send\("POST", "\/pile", \{ pile: "binned", page: now\.id \}\);/, "the Bin button sorts the page into the binned pile");
  assert.match(index, /<p id="page-review-link" hidden><a class="row door" href="page-review\.html">/);
  assert.doesNotMatch(index, /page-review\.js/, "its own page, not a card on the main one");
});

/** @param {any} more */
const opened = (more = {}) => openPage({ html: readFileSync(new URL("./page-review.html", import.meta.url), "utf8"), script: "page-review.js", ...more });
/** @param {string} id @param {string | null} pile @param {string | null} [note] */
const onePage = (id, pile, note = null) => ({ id, title: `The ${id} page`, folder: null, about: "What it's for", say: null, pile, note, at: null, off: false });
/** @param {string | null} up @param {any[]} pages */
const viewOf = (up, pages) => ({ pages, counts: { all: pages.length, unsorted: 0, finished: 0, needsWork: pages.length, binned: 0 }, showing: up === null ? null : { id: up, position: 1 }, noteMost: 200 });

test("a note being typed isn't lost when another page is opened, the login runs out or the page is loaded again; saved, it's done with", async () => {
  /** @type {Map<string, string>} */
  const kept = new Map();
  const around = { sessionStorage: { getItem: (/** @type {string} */ key) => kept.get(key) ?? null, setItem: (/** @type {string} */ key, /** @type {string} */ value) => void kept.set(key, value) } };
  const pages = [onePage("weather", "needs work", "An old note"), onePage("trains", "needs work")];
  const hub = { up: "weather" };
  const replies = { "/api/page-review": () => viewOf(hub.up, pages), "POST /api/page-review/show": () => ((hub.up = hub.up === "weather" ? "trains" : "weather"), {}), "POST /api/page-review/pile": (/** @type {any} */ ask) => ((pages[0] = { ...pages[0], note: ask.body.note ?? pages[0].note }), {}) };
  const page = await opened({ replies, around });
  await page.click("pr-needs");
  assert.equal(page.byId("pr-note").value, "An old note");
  page.byId("pr-note").value = "The clock is too small";
  page.byId("pr-note").dispatchEvent(pageEvent("input"));
  await page.click("pr-next");
  assert.deepEqual([page.text("pr-title"), page.shown("pr-note-form")], ["The trains page", false]);
  await page.click("pr-back");
  assert.deepEqual([page.text("pr-title"), page.shown("pr-note-form"), page.byId("pr-note").value], ["The weather page", true, "The clock is too small"]);
  await page.click("pr-needs");
  assert.equal(page.byId("pr-note").value, "The clock is too small", "a second tap on Needs work doesn't put the old note back over it");
  page.replies["POST /api/page-review/pile"] = () => replied(401, { error: "no" });
  page.replies["/api/page-review"] = () => replied(401, { error: "no" });
  page.byId("pr-note-form").requestSubmit();
  await page.settle();
  assert.equal(page.text("pr-message"), "Log in on the hub page first, then come back.");
  const again = await opened({ replies, around });
  assert.deepEqual([again.shown("pr-note-form"), again.byId("pr-note").value], [true, "The clock is too small"]);
  again.byId("pr-note-form").requestSubmit();
  await again.settle();
  assert.deepEqual([again.text("pr-status"), again.shown("pr-note-form"), pages[0].note], ["Saved.", false, "The clock is too small"]);
  const last = await opened({ replies, around });
  assert.equal(last.shown("pr-note-form"), false);
  await last.click("pr-needs");
  for (const text of ["The clock is too small now", "The clock is too small"]) {
    last.byId("pr-note").value = text;
    last.byId("pr-note").dispatchEvent(pageEvent("input"));
  }
  assert.equal((await opened({ replies, around })).shown("pr-note-form"), false, "one put back as it was has nothing to save");
  assert.deepEqual([draftsFrom("{"), draftsFrom(null), draftsFrom('{"a":4,"b":"","c":"x"}')], [{}, {}, { c: "x" }]);
  assert.equal(draftsFrom(JSON.stringify({ a: "x".repeat(reviewNoteMost + 50) })).a.length, reviewNoteMost, "no longer than the hub takes");
});

test("a browser that keeps nothing between pages still opens the review and takes a note", async () => {
  const no = () => {
    throw new Error("The operation is insecure");
  };
  const page = await opened({ replies: { "/api/page-review": viewOf("weather", [onePage("weather", "needs work")]), "POST /api/page-review/pile": {} }, around: { sessionStorage: { getItem: no, setItem: no } } });
  await page.click("pr-needs");
  page.byId("pr-note").value = "The clock is too small";
  page.byId("pr-note").dispatchEvent(pageEvent("input"));
  page.byId("pr-note-form").requestSubmit();
  await page.settle();
  assert.equal(page.text("pr-status"), "Saved.");
});

test("with no wall the page says what to set, where, and to restart the hub", async () => {
  const page = await opened({ replies: { "/api/page-review": () => replied(404, { error: "Page review is switched off" }) } });
  assert.deepEqual([page.text("pr-message"), page.shown("pr-all")], [offWords, false]);
  assert.match(offWords, /Set WALL_TOKEN in the hub's settings file on the server, then restart the hub/);
});

/** @param {string} mode */
const inMode = (mode) => ({ mode, since: "2026-12-14T08:00:00.000Z", until: null, by: "phone", held: 0 });

test("Settings, Switches and the page review go as guests come while they're open, and come back by themselves with what he'd typed", async () => {
  const row = { id: "office-days", name: "office days", value: "Tue and Wed", set: true, where: "Here.", link: null };
  const change = { key: "REMINDERS", name: "reminders", value: "on", given: true, on: true, flip: null, say: null, tap: false, warning: null };
  const side = { on: 1, off: 0, groups: [{ id: "day", name: "Your day", about: "The morning", on: 1, off: 0, rows: [change] }] };
  const weather = { id: "weather", title: "The weather page", folder: null, about: "What it's for", say: null, pile: "needs work", note: null, at: null, off: false };
  const shut = () => replied(403, { error: "The hub's in guest mode, so its settings aren't shown until that's off" });
  const each = {
    settings: { path: "/api/settings/general", good: { groups: [{ id: "day", name: "Your day", about: "The days", rows: [row] }] }, guests: shut, all: "settings-all", message: "settings-message", typed: "settings-query", words: "office" },
    switches: { path: "/api/settings", good: { flipping: "on", tapping: false, hub: side, jarvis: null }, guests: shut, all: "switches-all", message: "switches-message", typed: "switches-query", words: "remind" },
    "page-review": { path: "/api/page-review", good: { pages: [weather], counts: { all: 1, unsorted: 0, finished: 0, needsWork: 1, binned: 0 }, showing: { id: "weather", position: 1 }, noteMost: 200 }, guests: { guest: true, pages: [], counts: null }, all: "pr-all", message: "pr-message", typed: null, words: "" },
  };
  for (const [name, one] of Object.entries(each)) {
    const page = await openPage({ html: readFileSync(new URL(`./${name}.html`, import.meta.url), "utf8"), script: `${name}.js`, replies: { [one.path]: one.good, "/api/mode": inMode("normal") } });
    const says = () => [page.shown(one.all), /guest mode/.test(page.text(one.message))];
    if (one.typed !== null) page.byId(one.typed).value = one.words;
    assert.deepEqual(says(), [true, false], name);
    Object.assign(page.replies, { [one.path]: one.guests, "/api/mode": inMode("guest") });
    await page.pass(11_000, 1_000);
    assert.deepEqual(says(), [false, true], `${name} with guests here`);
    page.replies["/api/mode"] = offline;
    await page.pass(11_000, 1_000);
    assert.deepEqual(says(), [false, true], `${name} with no signal says nothing new`);
    Object.assign(page.replies, { [one.path]: one.good, "/api/mode": inMode("normal") });
    await page.pass(11_000, 1_000);
    assert.deepEqual([...says(), one.typed === null ? "" : page.byId(one.typed).value], [true, false, one.words], `${name} once they've gone`);
  }
});
