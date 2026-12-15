// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { groupWords, groupsOf, isGuestView, isReviewView, noteToSend, pageNow, pileName, pileWords, positionWords, progressWords, refusedWords, reviewNoteMost, todoText } from "./page-review-view.js";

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
  assert.match(index, /<p id="page-review-link" hidden><a class="sign-in-link" href="page-review\.html">/);
  assert.doesNotMatch(index, /page-review\.js/, "its own page, not a card on the main one");
});
