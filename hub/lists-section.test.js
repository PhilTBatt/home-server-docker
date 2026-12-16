// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { countWords, isListName, isListsReply, listAsk, listRowsShown, listTextMost, listTitle, rowsShown } from "./lists-section.js";
import { wiringProblems } from "./card-wiring.js";

const item = { id: "0000000a", text: "Oat milk", at: "2026-12-14T09:00:00.000Z" };
const fromTheApi = { most: { lists: 5, items: 50, text: 80 }, lists: [{ name: "shopping", items: [item] }, { name: "to do", items: [{ ...item, id: "0000000b", text: "Fix the gate" }] }] };

test("the API's lists, as GET /lists gives them, are read, guest mode's empty reply too, and odd replies are refused", () => {
  assert.ok(isListsReply(fromTheApi));
  assert.ok(isListsReply({ ...fromTheApi, lists: [{ name: "shopping", items: [] }] }));
  assert.ok(isListsReply({ ...fromTheApi, lists: [], guest: true }));
  const many = (/** @type {number} */ count) => Array.from({ length: count }, (_, n) => ({ ...item, id: n.toString(16).padStart(8, "0") }));
  assert.ok(isListsReply({ lists: [{ name: "shopping", items: many(50) }] }));
  for (const odd of [null, [], {}, { lists: "x" }, { lists: [], guest: "yes" }, { lists: [{ name: "Shopping", items: [] }] }, { lists: [{ name: "../x", items: [] }] }, { lists: [{ name: "shopping" }] }, { lists: [{ name: "shopping", items: [{ ...item, id: "X" }] }] }, { lists: [{ name: "shopping", items: [{ ...item, text: "" }] }] }, { lists: [{ name: "shopping", items: [{ ...item, text: 5 }] }] }, { lists: [{ name: "shopping", items: [{ ...item, text: "x".repeat(listTextMost + 1) }] }] }, { lists: [{ name: "shopping", items: many(51) }] }, { lists: [{ name: "shopping", items: [] }, { name: "shopping", items: [] }] }, { lists: Array.from({ length: 6 }, (_, n) => ({ name: `list ${n}`, items: [] })) }]) {
    assert.equal(isListsReply(odd), false, JSON.stringify(odd).slice(0, 80));
  }
  assert.deepEqual([isListName("to do"), isListName("a b c d"), isListName("x".repeat(25)), isListName(5)], [true, false, false, false]);
});

test("a list is titled by its name, counted in plain words, and what's typed is tidied and kept to 80 characters before anything is sent", () => {
  assert.deepEqual([listTitle("shopping"), listTitle("to do")], ["Shopping list", "To do list"]);
  assert.deepEqual([countWords(0), countWords(1), countWords(12)], ["Nothing on it", "1 thing", "12 things"]);
  assert.deepEqual(listAsk("  oat   milk "), { text: "oat milk" });
  assert.equal(listAsk("   "), "Type what to add.");
  assert.equal(listAsk("x".repeat(81)), "Keep it to 80 characters.");
  assert.deepEqual(listAsk("\u{1f95b}".repeat(80)), { text: "\u{1f95b}".repeat(80) }, "counted by character, as the hub does");
});

test("a long list shows its first 8 with a button for the rest, so the card stays short near the top of the page", () => {
  assert.equal(listRowsShown, 8);
  assert.deepEqual(rowsShown(0, false), { rows: 0, more: null });
  assert.deepEqual(rowsShown(8, false), { rows: 8, more: null });
  assert.deepEqual(rowsShown(9, false), { rows: 8, more: "Show all 9" });
  assert.deepEqual(rowsShown(50, false), { rows: 8, more: "Show all 50" });
  assert.deepEqual(rowsShown(50, true), { rows: 50, more: "Show fewer" });
  assert.deepEqual(rowsShown(8, true), { rows: 8, more: null });
});

test("words go in only as text, clearing asks first, and the section sits in the Reminders card on the Home tab, not a card of its own", () => {
  const code = readFileSync(new URL("./lists-section.js", import.meta.url), "utf8");
  assert.ok(!/innerHTML|insertAdjacentHTML|outerHTML/.test(code));
  assert.match(code, /if \(!isListsReply\(reply\)\) \{\n\s+sayLoad\(status, "Couldn't read the API's reply\."\);\n\s+return;/);
  assert.match(code, /if \(!window\.confirm\(`Clear the \$\{list\.name\} list\? \$\{countWords\(list\.items\.length\)\} will go\.`\)\) return;/);
  assert.match(code, /encodeURIComponent\(name\)/);
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  for (const id of ["lists-section", "lists-guest", "lists-all", "lists-form", "lists-text", "lists-add", "lists-which", "lists-which-label", "lists-status"]) assert.match(html, new RegExp(`id="${id}"`), id);
  assert.match(html, /id="lists-text" maxlength="80"/);
  assert.match(html, /<div id="lists-section" class="lists-section" hidden>/);
  const card = html.slice(html.indexOf('<section id="reminders-card"'), html.indexOf("</section>", html.indexOf('<section id="reminders-card"')));
  assert.ok(card.includes('id="lists-section"') && card.includes('id="lists-status"'), "inside the Reminders card");
  assert.ok(!html.includes('id="lists-card"'));
  const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.match(app, /remindersCard\.hidden = features\.reminders !== true && features\.lists !== true;/);
  assert.match(app, /showListsSection\(features\.lists === true, features\.reminders === true\);/);
  assert.deepEqual(wiringProblems("reminders-card", "lists", "loadLists", "lists"), []);
});

test("everything you tap is at least 44 pixels: the tick, the clear button, the box and its button", () => {
  const css = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  const rule = (/** @type {string} */ selector) => css.slice(css.indexOf(`\n${selector} {`), css.indexOf("}", css.indexOf(`\n${selector} {`)));
  assert.match(rule(".lists-tick"), /min-width: 44px;\n\s+min-height: 44px;/);
  assert.match(rule(".lists-form[hidden]"), /display: none;/, "the box really goes in guest mode, though the form is a flex box");
  assert.match(rule(".lists-clear"), /min-height: 44px;/);
  assert.match(rule(".lists-add-row > input"), /min-height: 44px;/);
  assert.match(rule(".lists-add-row > button,\n.lists-form > select"), /min-height: 44px;/);
});
