// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { detailPages } from "./wall-cards.js";
import { boardLines, departuresView, isDeparturesPage } from "./wall-departures.js";
import { pageGroups } from "./wall-pages.js";

const now = Date.parse("2026-11-22T08:05:00.000Z");

/**
 * @param {Partial<import("./wall-departures.js").DeparturesPage>} fields
 * @returns {import("./wall-departures.js").DeparturesPage}
 */
function samplePage(fields = {}) {
  return {
    kind: "departures",
    state: "ok",
    station: "GGG",
    name: "Gamma",
    at: "2026-11-22T08:04:30.000Z",
    rows: [
      { due: "08:14", destination: "Delta", via: "via Epsilon", platform: "16", expected: "On time", cancelled: false },
      { due: "08:20", destination: "Zeta & Eta", via: null, platform: null, expected: "08:31", cancelled: false },
      { due: "08:25", destination: "Theta", via: null, platform: "2", expected: "Cancelled", cancelled: true },
      { due: "08:30", destination: "Iota", via: null, platform: "1", expected: "Delayed", cancelled: false },
      { due: "08:40", destination: "Kappa", via: null, platform: "4", expected: "08:40", cancelled: false },
    ],
    buses: 1,
    messages: 2,
    ...fields,
  };
}

test("the API's departures page is taken, and anything odd is refused", () => {
  assert.ok(isDeparturesPage(samplePage()));
  assert.ok(isDeparturesPage(samplePage({ state: "none", station: null, name: null, rows: [], buses: 0, messages: 0 })));
  for (const bad of [null, [], {}, samplePage({ kind: /** @type {"departures"} */ ("trains") }), samplePage({ state: /** @type {"ok"} */ ("maybe") }), samplePage({ station: "gg" }), samplePage({ at: "soon" }), samplePage({ name: "x".repeat(41) }), samplePage({ buses: -1 }), samplePage({ rows: [{ ...samplePage().rows[0], due: "8.14" }] }), samplePage({ rows: [{ ...samplePage().rows[0], destination: "x".repeat(81) }] }), samplePage({ rows: Array.from({ length: 11 }, () => samplePage().rows[0]) })]) assert.equal(isDeparturesPage(bad), false, JSON.stringify(bad).slice(0, 80));
});

test("each line is the time, where it's going and by where, the platform and the status as a station board words it", () => {
  const view = departuresView(samplePage(), now);
  assert.equal(view.title, "Gamma");
  assert.equal(view.clock, "08:05");
  assert.deepEqual(view.lines.map((line) => [line.time, line.destination, line.via, line.platform, line.status, line.late, line.cancelled]), [
    ["08:14", "Delta", "via Epsilon", "16", "On time", false, false],
    ["08:20", "Zeta & Eta", "", "", "Exp 08:31", true, false],
    ["08:25", "Theta", "", "2", "Cancelled", true, true],
    ["08:30", "Iota", "", "1", "Delayed", true, false],
    ["08:40", "Kappa", "", "4", "On time", false, false],
  ]);
  assert.equal(view.blanks, boardLines - 5, "empty lines keep the board's shape");
  assert.deepEqual(view.foot, ["2 notices on the board", "1 replacement bus"]);
  assert.deepEqual(departuresView(samplePage({ messages: 1, buses: 3 }), now).foot, ["1 notice on the board", "3 replacement buses"]);
  assert.deepEqual(departuresView(samplePage({ messages: 0, buses: 0 }), now).foot, []);
});

test("at most seven lines show, and a page with nothing to show says why in a line of its own", () => {
  const many = samplePage({ rows: Array.from({ length: 8 }, (_unused, i) => ({ ...samplePage().rows[0], due: `09:0${i}` })) });
  assert.equal(departuresView(many, now).lines.length, boardLines);
  assert.equal(departuresView(many, now).blanks, 0);
  const cases = /** @type {const} */ ([["none", "Say show me the board for a station"], ["failed", "No answer from National Rail"], ["busy", "Asked too often: back shortly"]]);
  for (const [state, words] of cases) {
    const view = departuresView(samplePage({ state, rows: [], name: null }), now);
    assert.deepEqual([view.empty, view.lines.length, view.blanks, view.foot], [words, 0, boardLines - 1, []], state);
  }
  assert.equal(departuresView(samplePage({ rows: [] }), now).empty, "No trains in the next two hours");
  assert.equal(departuresView(samplePage({ state: "failed", rows: [], name: null }), now).title, "GGG", "a board that failed is named by its code");
  assert.equal(departuresView(samplePage({ state: "none", station: null, rows: [], name: null }), now).title, "No station chosen", "never Departures twice");
});

test("hidden characters are taken out of the board's words, and the view redraws only when what's drawn changes", () => {
  const sneaky = samplePage({ name: "Gam\u200bma", rows: [{ ...samplePage().rows[0], destination: "Del\u202eta" }] });
  const view = departuresView(sneaky, now);
  assert.equal(view.title, "Gamma");
  assert.equal(view.lines[0].destination, "Delta");
  assert.equal(departuresView(samplePage({ at: "2026-11-22T08:04:59.000Z" }), now).key, departuresView(samplePage(), now).key);
  assert.notEqual(departuresView(samplePage(), now + 60_000).key, departuresView(samplePage(), now).key);
});

test("the page is a detail page in the Your day group, drawn only through Preact, with sbd- classes that clash with nothing else, big letters and the caption's band kept clear", () => {
  assert.ok(detailPages.includes("departures"));
  assert.ok(pageGroups.find((group) => group.name === "Your day")?.ids.includes("departures"));
  const others = ["wall.css", "style.css", "wall-city.css", "wall-mum.css", "wall-window.css", "wall-devices.css", "wall-diagnostics.css", "wall-dealwatch.css", "wall-football.css", "wall-low-power.css", "wall-goodnight.css", "wall-train.css", "wall-party.css", "wall-mission.css", "wall-morning.css"].map((name) => readFileSync(new URL(`./${name}`, import.meta.url), "utf8")).join("\n");
  assert.doesNotMatch(others, /\.sbd-/);
  const css = readFileSync(new URL("./wall-departures.css", import.meta.url), "utf8");
  const classes = [...css.matchAll(/\.([a-z][a-z0-9-]*)/g)].map((match) => match[1]).filter((name) => name !== "stage" && !["system", "jarvis", "top", "clock", "middle", "morning", "quiet", "ns-back"].includes(name));
  for (const name of classes) assert.match(name, /^sbd-/, name);
  for (const size of [...css.matchAll(/font-size: (\d+)px/g)].map((match) => Number(match[1]))) assert.ok(size >= 14, `${size}px`);
  const line = /\.sbd-line \{[^}]*font-size: (\d+)px/.exec(css);
  assert.ok(line !== null && Number(line[1]) >= 32, "the board's lines are readable across a room");
  const board = /\.sbd-board \{[^}]*top: (\d+)px;[^}]*height: (\d+)px;/.exec(css);
  assert.ok(board !== null && Number(board[1]) + Number(board[2]) <= 540, "the board ends above Jarvis's caption, which starts at 543px");
  const foot = /\.sbd-foot \{[^}]*left: (\d+)px;[^}]*width: (\d+)px;/.exec(css);
  assert.ok(foot !== null && Number(foot[1]) + Number(foot[2]) <= 390, "the notes under the board stay left of the caption");
  assert.match(css, /background: #000;/);
  assert.doesNotMatch(css, /@keyframes|animation: (?!map-in)/, "nothing moves but the page's way in");
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  assert.match(html, /<link rel="stylesheet" href="wall-departures.css">/);
  assert.match(html, /<section id="departures" class="sbd-page" aria-label="Departures" hidden>/);
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  assert.match(wall, /fullPages\.push\("sbd-shown"\);/, "a full page, so the remote's targets skip what's behind it");
  const body = wall.slice(wall.indexOf("function showDepartures("), wall.indexOf("function showLook("));
  assert.match(body, /preactPages\.viewsFor\(state\.picture, "wall-departures-view"\)/);
  assert.match(body, /if \(box\.dataset\.shown !== undefined && isDeparturesDrawer\(loaded\)\) loaded\.forgetDepartures\(byId\("sbd-scene"\)\);/);
  assert.match(wall, /\|\| departuresShown \|\|/);
});
