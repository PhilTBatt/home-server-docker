// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { connectionsFitFive, connectionsView, expiryText, isConnectionsPage, meterOf, readConnectionsPage, timesText, whenText } from "./wall-connections.js";

const fixture = JSON.parse('{"kind":"connections","guest":false,"at":"2026-11-30T08:02:00.000Z","since":"2026-11-30T08:00:00.000Z","summary":"1 of 3 connections that are on isn\'t working: Gamma. Beta needs a look: a limit nearly used or a key near expiry.","counts":{"on":3,"ok":1,"failing":1,"waiting":1,"off":1,"needsLook":2},"rows":[{"id":"gamma","name":"Gamma","state":"failing","switches":["GAMMA"],"lastOkAt":"2026-11-30T08:01:00.000Z","lastFailedAt":"2026-11-30T08:02:00.000Z","lastFailure":"it didn\'t answer in time","limit":null,"expiry":null,"needsLook":true},{"id":"beta","name":"Beta","state":"waiting","switches":["BETA"],"lastOkAt":null,"lastFailedAt":null,"lastFailure":null,"limit":null,"expiry":{"daysLeft":10,"overdue":false,"near":true},"needsLook":true},{"id":"alpha","name":"Alpha","state":"ok","switches":["ALPHA"],"lastOkAt":"2026-11-30T08:00:00.000Z","lastFailedAt":null,"lastFailure":null,"limit":{"most":150,"per":"hour","used":40,"near":false},"expiry":null,"needsLook":false},{"id":"delta","name":"Delta","state":"off","switches":["DELTA"],"lastOkAt":null,"lastFailedAt":null,"lastFailure":null,"limit":null,"expiry":null,"needsLook":false}]}');

test("the API's real connections page is accepted and drawn as one tile each: failing first, its reason, a limit as a meter, a key's expiry and its switch", () => {
  const page = readConnectionsPage(fixture);
  assert.ok(page !== null);
  const view = connectionsView(page);
  assert.deepEqual(view.tiles.map((tile) => [tile.id, tile.stateWords, tile.times, tile.why, tile.meter, tile.expiry, tile.expiryNear, tile.switches, tile.look]), [
    ["gamma", "Not working", "Last worked 08:01, last failed 08:02", "It didn't answer in time", null, "", false, "Switch: GAMMA", true],
    ["beta", "Not asked yet", "Not asked since the hub started", "", null, "Key expires in 10 days", true, "Switch: BETA", true],
    ["alpha", "Working", "Last worked 08:00", "", { text: "40 of 150 this hour", share: 40 / 150, near: false }, "", false, "Switch: ALPHA", false],
    ["delta", "Switched off", "", "", null, "", false, "Switch: DELTA", false],
  ]);
  assert.equal(view.summary, "1 of 3 connections that are on isn't working: Gamma. Beta needs a look: a limit nearly used or a key near expiry.");
  assert.equal(view.tone, "failing");
  assert.equal(view.guest, "");
  assert.equal(view.note, "Counts and times since the hub started at 08:00, kept in memory only. Keys are never shown.");
});

test("the tone is ok when everything on works, look when one needs a look, and off when nothing is on", () => {
  const page = /** @type {import("./wall-connections.js").ConnectionsPage} */ (fixture);
  const counts = { on: 2, ok: 2, failing: 0, waiting: 0, off: 0, needsLook: 0 };
  assert.equal(connectionsView({ ...page, counts }).tone, "ok");
  assert.equal(connectionsView({ ...page, counts: { ...counts, needsLook: 1 } }).tone, "look");
  assert.equal(connectionsView({ ...page, counts: { ...counts, on: 0, ok: 0 } }).tone, "off");
});

test("times read in London's time, with the day when it isn't today; expiry and limits in plain words", () => {
  assert.equal(whenText("2026-11-30T08:05:00.000Z", "2026-11-30T09:00:00.000Z"), "08:05");
  assert.equal(whenText("2026-07-01T08:05:00.000Z", "2026-07-01T09:00:00.000Z"), "09:05", "summer time");
  assert.equal(whenText("2026-11-29T22:00:00.000Z", "2026-11-30T09:00:00.000Z"), "29 Nov, 22:00");
  const row = { id: "a", name: "A", state: /** @type {const} */ ("failing"), switches: ["A"], lastOkAt: null, lastFailedAt: "2026-11-30T08:00:00.000Z", lastFailure: null, limit: null, expiry: null, needsLook: true };
  assert.equal(timesText(row, "2026-11-30T09:00:00.000Z"), "Last failed 08:00");
  assert.equal(expiryText({ daysLeft: -3, overdue: true, near: true }), "Key expired");
  assert.equal(expiryText({ daysLeft: 0, overdue: false, near: true }), "Key expires today");
  assert.equal(expiryText({ daysLeft: 1, overdue: false, near: true }), "Key expires tomorrow");
  assert.deepEqual(meterOf({ most: 360, per: "day", used: 400, near: true }), { text: "400 of 360 this day", share: 1, near: true });
  const two = connectionsView({ ...fixture, rows: [{ ...fixture.rows[0], switches: ["TRAINS", "TRAIN_ALERTS"] }] });
  assert.equal(two.tiles[0].switches, "Switches: TRAINS, TRAIN_ALERTS");
});

test("in guest mode the page is empty and says it's private", () => {
  const page = readConnectionsPage({ kind: "connections", guest: true, at: null, since: null, summary: "", counts: null, rows: [] });
  assert.ok(page !== null);
  assert.deepEqual(connectionsView(page), { tiles: [], summary: "", tone: "off", guest: "Private while guests are here", note: "" });
});

test("bad input is refused: rows in guest mode, odd states, ids, switches, numbers and times, hidden characters, repeats", () => {
  const row = fixture.rows[0];
  const bad = [
    { ...fixture, kind: "mail" },
    { ...fixture, guest: true },
    { ...fixture, rows: [{ ...row, state: "broken" }] },
    { ...fixture, rows: [{ ...row, id: "Gamma" }] },
    { ...fixture, rows: [{ ...row, switches: [] }] },
    { ...fixture, rows: [{ ...row, switches: ["gamma"] }] },
    { ...fixture, rows: [{ ...row, lastOkAt: "yesterday" }] },
    { ...fixture, rows: [{ ...row, lastFailure: "fine\u202e" }] },
    { ...fixture, rows: [{ ...row, name: "x".repeat(41) }] },
    { ...fixture, rows: [{ ...row, limit: { most: 0, per: "hour", used: 0, near: false } }] },
    { ...fixture, rows: [{ ...row, limit: { most: 10, per: "week", used: 0, near: false } }] },
    { ...fixture, rows: [{ ...row, expiry: { daysLeft: 1.5, overdue: false, near: true } }] },
    { ...fixture, rows: [row, row] },
    { ...fixture, counts: { ...fixture.counts, on: -1 } },
    { ...fixture, summary: "x".repeat(301) },
  ];
  for (const [i, one] of bad.entries()) assert.equal(isConnectionsPage(one), false, String(i));
  assert.equal(readConnectionsPage(null), null);
});

test("the connections page is a full page on the wall, under The server, wired with its own cn- class names, drawn by Preact only, and still with reduced motion", async () => {
  const { readFileSync } = await import("node:fs");
  const { detailPages } = await import("./wall-cards.js");
  const { pageGroups } = await import("./wall-pages.js");
  assert.ok(detailPages.includes("connections"));
  assert.ok(pageGroups.find((group) => group.name === "The server")?.ids.includes("connections"));
  const folder = new URL(".", import.meta.url).pathname;
  const js = readFileSync(`${folder}wall.js`, "utf8");
  const css = readFileSync(`${folder}wall.css`, "utf8");
  const html = readFileSync(`${folder}wall.html`, "utf8");
  const tsx = readFileSync(`${folder}src/wall-connections-view.tsx`, "utf8");
  assert.match(js, /export const fullPages = \[[^\]]*"cn-shown"/);
  assert.match(js, /stage\.classList\.toggle\("cn-shown", shown\)/);
  assert.equal(connectionsFitFive, 15);
  assert.match(js, /byId\("cn-tiles"\)\.classList\.toggle\("cn-many", view\.tiles\.length > connectionsFitFive\)/, "more than 15 connections go to six columns, so three rows still fit");
  assert.match(css, /\.cn-tiles\.cn-many \{\n\s*grid-template-columns: repeat\(6, minmax\(0, 1fr\)\);/);
  const section = /<section id="connections"[\s\S]*?<span class="cn-time"[^\n]*\n\s*<\/section>\n/.exec(html)?.[0] ?? "";
  assert.ok(section.length > 0);
  for (const name of section.match(/class="([^"]+)"/g) ?? []) for (const one of name.slice(7, -1).split(" ")) assert.match(one, /^cn-/, one);
  for (const name of tsx.match(/class=\{?[`"][^`"]*/g) ?? []) for (const one of name.replace(/^class=\{?[`"]/, "").replace(/\$\{[^}]*\}?/g, "").split(" ").filter((word) => word !== "")) assert.match(one, /^cn-/, one);
  const madeIn = js.slice(js.indexOf("function showConnections"), js.indexOf("function showMail"));
  assert.ok(madeIn.length > 0);
  assert.doesNotMatch(madeIn, /made\(|innerHTML|srcdoc|https?:|setAttribute\("style"/, "the plain code draws no tiles: they're Preact's");
  assert.doesNotMatch(tsx, /dangerouslySetInnerHTML|style=["`]/);
  assert.doesNotMatch(css.slice(0, css.indexOf(".cn-page {")), /\.cn-|cn-shown/, "nothing else in wall.css uses the cn- prefix");
  assert.doesNotMatch(readFileSync(`${folder}style.css`, "utf8"), /\.cn-/, "nor the phone's");
  assert.match(css.slice(css.indexOf(".cn-page {")), /@media \(prefers-reduced-motion: reduce\) \{\n\s*\.cn-page \{\n\s*animation: none;/);
  assert.doesNotMatch(css.slice(css.indexOf(".cn-page {")), /animation: (?!map-in|none)|infinite/, "no moving layers but the page's own fade in");
  for (const size of css.slice(css.indexOf(".cn-page {")).matchAll(/font-size: (\d+)px/g)) assert.ok(Number(size[1]) >= 14, size[0]);
});
