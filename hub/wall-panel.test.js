// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { panelBeside, panelLines, panelRows } from "./wall-panel.js";

const section = (/** @type {string} */ id, count = 1) => ({ id, title: id, tone: "next", items: Array.from({ length: count }, (_, i) => ({ id: `${id}-${i}`, title: id, do: { run: id } })) });
/** @type {any} */
const menu = { sections: ["favourites", "pages", "music", "lights", "scenes", "timer", "nunchuk"].map((id) => section(id)) };
/** @type {any} */
const mail = { count: 4, bad: true, rows: [{ tone: "bad", name: "An app’s stopped", line: "Since 17:52", open: "server", act: "The server" }, { tone: "next", name: "Green bin", line: "Tonight" }], more: 2, says: { lights: "40%", music: "Nothing on", timer: "Not on" } };
const now = { guest: false, asks: true, failed: false };

test("what needs him comes first and opens its page, then the rest, then every part of the menu, none lost", () => {
  const rows = panelRows(menu, mail, now);
  assert.deepEqual(rows.map((row) => row.id), ["need-0", "need-1", "more-mail", "lights", "music", "timer", "ask", "favourites", "pages", "scenes", "nunchuk", "here"]);
  assert.deepEqual(rows.slice(0, 3).map((row) => [row.kind, row.go, row.kind === "item" ? row.item.do : null]), [["item", "The server", { open: "server" }], ["note", undefined, null], ["item", "See them", { open: "inbox" }]]);
  assert.deepEqual(rows.filter((row) => row.kind === "section").map((row) => row.id).sort(), menu.sections.map((/** @type {any} */ one) => one.id).sort());
  assert.equal(rows.find((row) => row.id === "lights")?.line, "40%");
});

test("nothing on a row restarts or ticks anything off: every one only opens a page or a part of the menu", () => {
  for (const row of panelRows(menu, mail, now)) if (row.kind === "item") assert.deepEqual(Object.keys(row.item.do), ["open"], row.id);
});

test("with nothing waiting it says so, guests see no inbox, and with no menu yet what needs him is still there", () => {
  const clear = panelRows(menu, { ...mail, count: 0, rows: [], more: 0 }, now);
  assert.deepEqual([clear[0].title, clear[1].id], ["All clear", "lights"]);
  assert.deepEqual(panelRows(menu, mail, { ...now, guest: true }).filter((row) => row.need === true || row.id === "more-mail"), []);
  assert.deepEqual(panelRows(null, mail, now).map((row) => row.id), ["need-0", "need-1", "more-mail", "wait"]);
  assert.match(panelRows(null, mail, { ...now, failed: true })[3].title, /isn't answering/);
  assert.equal(panelRows({ sections: [{ ...menu.sections[0], items: [] }] }, mail, { ...now, asks: false }).some((row) => row.id === "favourites" || row.id === "ask"), false);
});

test("up and down go line by line in the same column, left and right only along a line, and nothing falls off an end", () => {
  const rows = panelRows(menu, mail, now);
  assert.deepEqual(panelLines(rows).map((line) => line.length), [1, 1, 4, 4, 1]);
  const go = (/** @type {string | null} */ at, /** @type {("up" | "down" | "left" | "right")[]} */ ...ways) => ways.reduce((/** @type {string | null} */ from, way) => panelBeside(rows, from, way), at);
  assert.equal(go(null, "down"), "need-0");
  assert.equal(go("need-0", "down", "down"), "lights");
  assert.equal(go("lights", "right", "right", "down"), "scenes");
  assert.equal(go("scenes", "down", "down", "right"), "here");
  assert.equal(go("lights", "left", "up", "right", "up", "up"), "need-0");
  assert.equal(panelBeside([], null, "up"), null);
});

test("the row for the rest says whether they need him too, or are only good to know", () => {
  const more = (/** @type {any} */ now2) => panelRows(menu, { ...mail, ...now2 }, now).find((row) => row.id === "more-mail")?.title;
  assert.deepEqual([more({ count: 4 }), more({ count: 2 })], ["2 more in your inbox", "2 more, just so you know"]);
});

test("the small tiles start a line of their own on the screen as they do for the stick, with fewer than four big ones too", () => {
  const rows = panelRows({ sections: menu.sections.filter((one) => one.id !== "lights") }, mail, now);
  const lines = panelLines(rows);
  assert.equal(lines.findIndex((line) => line.some((row) => row.id === "pages")), lines.findIndex((line) => line.some((row) => row.id === "ask")) + 1);
  assert.match(readFileSync(new URL("wall-controls.css", import.meta.url), "utf8"), /\.ct-panel \.ct-band-1 \+ \.ct-band-2 \{\n  grid-column: 1 \/ span 1;\n\}/);
});
