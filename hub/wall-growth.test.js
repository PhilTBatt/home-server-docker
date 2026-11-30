// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { cardWidths, cardsLeft, cardsWidth, baseline, cityDrawing, dayWords, growthDistricts, growthView, isGrowthPage, plates, shapes, sparePlots } from "./wall-growth.js";

const fixture = /** @type {import("./wall-growth.js").GrowthPage} */ (JSON.parse(`{"kind":"growth","stages":[{"step":1,"commit":"6449d61","date":"2026-08-25","commits":1,"records":0,"title":"The first plot","caption":"AdGuard and Homepage on an empty plot","built":[{"id":"adguard","district":"civic"},{"id":"homepage","district":"civic"}],"added":["adguard","homepage"]},{"step":2,"commit":"c6dc8e3","date":"2026-09-07","commits":8,"records":0,"title":"The media district","caption":"Jellyfin and its helpers, and Kuma's first watchtower","built":[{"id":"adguard","district":"civic"},{"id":"homepage","district":"civic"},{"id":"kuma","district":"watch"},{"id":"jellyfin","district":"media"},{"id":"qbittorrent","district":"media"},{"id":"prowlarr","district":"media"},{"id":"sonarr","district":"media"},{"id":"radarr","district":"media"},{"id":"byparr","district":"media"},{"id":"seerr","district":"media"}],"added":["kuma","jellyfin","qbittorrent","prowlarr","sonarr","radarr","byparr","seerr"]},{"step":3,"commit":"a8fd2f0","date":"2026-09-21","commits":12,"records":0,"title":"The gate","caption":"Caddy at the gate, and Beszel's watchtowers","built":[{"id":"adguard","district":"civic"},{"id":"homepage","district":"civic"},{"id":"kuma","district":"watch"},{"id":"jellyfin","district":"media"},{"id":"qbittorrent","district":"media"},{"id":"prowlarr","district":"media"},{"id":"sonarr","district":"media"},{"id":"radarr","district":"media"},{"id":"byparr","district":"media"},{"id":"seerr","district":"media"},{"id":"caddy","district":"civic"},{"id":"beszel","district":"watch"},{"id":"beszel-agent","district":"watch"}],"added":["caddy","beszel","beszel-agent"]},{"step":4,"commit":"9e1023a","date":"2026-11-14","commits":71,"records":3,"title":"The civic centre","caption":"The hub's own API, and the MCP server for Claude Code","built":[{"id":"adguard","district":"civic"},{"id":"homepage","district":"civic"},{"id":"kuma","district":"watch"},{"id":"jellyfin","district":"media"},{"id":"qbittorrent","district":"media"},{"id":"prowlarr","district":"media"},{"id":"sonarr","district":"media"},{"id":"radarr","district":"media"},{"id":"byparr","district":"media"},{"id":"seerr","district":"media"},{"id":"caddy","district":"civic"},{"id":"beszel","district":"watch"},{"id":"beszel-agent","district":"watch"},{"id":"api","district":"civic"},{"id":"mcp","district":"civic"}],"added":["api","mcp"]},{"step":5,"commit":"daa539f","date":"2026-11-21","commits":247,"records":40,"title":"The voice quarter","caption":"Jarvis's tower, his voices and his ears","built":[{"id":"adguard","district":"civic"},{"id":"homepage","district":"civic"},{"id":"kuma","district":"watch"},{"id":"jellyfin","district":"media"},{"id":"qbittorrent","district":"media"},{"id":"prowlarr","district":"media"},{"id":"sonarr","district":"media"},{"id":"radarr","district":"media"},{"id":"byparr","district":"media"},{"id":"seerr","district":"media"},{"id":"caddy","district":"civic"},{"id":"beszel","district":"watch"},{"id":"beszel-agent","district":"watch"},{"id":"api","district":"civic"},{"id":"mcp","district":"civic"},{"id":"jarvis","district":"voice"},{"id":"kokoro","district":"voice"},{"id":"piper","district":"voice"},{"id":"ears","district":"voice"},{"id":"whisper","district":"voice"},{"id":"openwakeword","district":"voice"}],"added":["jarvis","kokoro","piper","ears","whisper","openwakeword"]}],"now":{"date":"2026-11-30","buildings":[{"id":"caddy","district":"civic"},{"id":"api","district":"civic"},{"id":"homepage","district":"civic"},{"id":"mcp","district":"civic"},{"id":"adguard","district":"civic"},{"id":"jarvis","district":"voice"},{"id":"kokoro","district":"voice"},{"id":"piper","district":"voice"},{"id":"ears","district":"voice"},{"id":"whisper","district":"voice"},{"id":"openwakeword","district":"voice"},{"id":"jellyfin","district":"media"},{"id":"seerr","district":"media"},{"id":"qbittorrent","district":"media"},{"id":"sonarr","district":"media"},{"id":"radarr","district":"media"},{"id":"prowlarr","district":"media"},{"id":"byparr","district":"media"},{"id":"kuma","district":"watch"},{"id":"beszel","district":"watch"},{"id":"beszel-agent","district":"watch"}],"added":[],"gone":[],"districts":4,"records":145}}`));

/**
 * @param {string} points
 * @returns {number[][]}
 */
function corners(points) {
  return points.split(" ").map((one) => one.split(",").map(Number));
}

test("the page's details are taken only in the shape the hub sends", () => {
  assert.equal(isGrowthPage(fixture), true);
  const copy = () => JSON.parse(JSON.stringify(fixture));
  /** @type {((page: any) => void)[]} */
  const breaks = [
    (page) => (page.kind = "timeline"),
    (page) => (page.stages = []),
    (page) => (page.stages = Array.from({ length: 13 }, () => page.stages[0])),
    (page) => (page.stages[0].commit = "not a hash"),
    (page) => (page.stages[0].date = "2026-13-01"),
    (page) => (page.stages[0].title = ""),
    (page) => (page.stages[0].caption = "x".repeat(81)),
    (page) => (page.stages[0].built[0].district = "harbour"),
    (page) => (page.stages[0].built[0].id = "<b>"),
    (page) => (page.stages[0].added = ["Caddy"]),
    (page) => (page.stages[1].commits = -1),
    (page) => (page.now.date = "today"),
    (page) => (page.now.records = "145"),
    (page) => (page.now.gone = [1]),
    (page) => (page.now.buildings = Array.from({ length: 41 }, (_, i) => ({ id: `b${i}`, district: "civic" }))),
    (page) => delete page.now,
  ];
  for (const change of breaks) {
    const page = copy();
    change(page);
    assert.equal(isGrowthPage(page), false, String(change));
  }
  const unread = copy();
  unread.now.records = null;
  assert.equal(isGrowthPage(unread), true, "records it can't read are null");
  for (const value of [null, undefined, [], "growth", { kind: "growth" }]) assert.equal(isGrowthPage(value), false);
});

test("six cards, one per stage and today's, grow wider left to right and fit the wall, each city standing on the same line", () => {
  const view = growthView(fixture);
  assert.equal(view.cards.length, 6);
  assert.deepEqual(cardWidths(6), view.cards.map((card) => card.w));
  for (const [i, card] of view.cards.entries()) {
    if (i > 0) {
      assert.ok(card.w > view.cards[i - 1].w, "wider");
      assert.ok(card.x >= view.cards[i - 1].x + view.cards[i - 1].w + 10, "no overlap");
    }
    assert.equal(card.y + card.h, baseline, "same ground line");
    assert.ok(card.y >= 110, "below the title");
  }
  assert.equal(view.cards[0].x, cardsLeft);
  const end = view.cards[5].x + view.cards[5].w;
  assert.ok(end <= cardsLeft + cardsWidth + 3 && end <= 1250, String(end));
});

test("each card says its commit, its date, its name, what it added, and today's card says now", () => {
  const view = growthView(fixture);
  assert.deepEqual(view.cards.map((card) => [card.step, card.date, card.name, card.count, card.tone]), [
    ["Commit 1", "25 Aug 2026", "The first plot", "2 buildings, 2 new", "civic"],
    ["Commit 8", "7 Sep 2026", "The media district", "10 buildings, 8 new", "media"],
    ["Commit 12", "21 Sep 2026", "The gate", "13 buildings, 3 new", "watch"],
    ["Commit 71", "14 Nov 2026", "The civic centre", "15 buildings, 2 new", "civic"],
    ["Commit 247", "21 Nov 2026", "The voice quarter", "21 buildings, 6 new", "voice"],
    ["Now", "30 Nov 2026", "Today's city", "21 buildings", "now"],
  ]);
  assert.equal(view.cards[5].caption, "21 buildings in 4 districts");
  assert.equal(view.sub, "From 2 buildings to 21 buildings: every stage added something, nothing was knocked down");
  assert.equal(view.note, "Each stage is the commit where its buildings first appeared. The patches since 21 Nov built the hub's insides.");
  assert.deepEqual(view.stats, [{ value: "21", label: "buildings" }, { value: "4", label: "districts" }, { value: "145", label: "records" }]);
  assert.deepEqual(view.legend.map((one) => one.name), ["Civic centre", "Media district", "Watchtowers", "Voice quarter"]);
});

test("a container with no stage yet shows as new today, a dropped one is named as gone, and unread records leave their number out", () => {
  const page = JSON.parse(JSON.stringify(fixture));
  page.now.buildings = page.now.buildings.filter((/** @type {{ id: string }} */ one) => one.id !== "byparr").concat([{ id: "printer", district: "civic" }, { id: "lab-one", district: "watch" }]);
  page.now.added = ["printer", "lab-one"];
  page.now.gone = ["byparr"];
  page.now.records = null;
  const view = growthView(page);
  const today = view.cards[5];
  assert.equal(today.caption, "New since 21 Nov 2026: printer, lab-one. Gone: byparr");
  assert.equal(today.count, "22 buildings, 2 new");
  assert.deepEqual(today.buildings.filter((one) => one.fresh).map((one) => one.id).sort(), ["lab-one", "printer"]);
  assert.equal(view.sub, "From 2 buildings to 22 buildings: every stage added something, 1 knocked down since");
  assert.deepEqual(view.stats.map((stat) => stat.label), ["buildings", "districts"]);
});

test("buildings are drawn back to front, new ones marked, plates only for districts with a building, and Jarvis's light only on today's card", () => {
  const view = growthView(fixture);
  const first = view.cards[0];
  assert.deepEqual(first.buildings.map((one) => [one.id, one.fresh]), [["adguard", true], ["homepage", true]].sort((a, b) => (shapes[String(a[0])].fp.reduce((x, y) => x + y) - shapes[String(b[0])].fp.reduce((x, y) => x + y))));
  assert.deepEqual(first.plates.map((plate) => plate.district), ["civic"]);
  assert.equal(first.orb, null);
  const fifth = view.cards[4];
  assert.deepEqual(fifth.buildings.filter((one) => one.fresh).map((one) => one.id).sort(), ["ears", "jarvis", "kokoro", "openwakeword", "piper", "whisper"]);
  assert.equal(fifth.orb, null, "only today's card has a moving light");
  const today = view.cards[5];
  assert.deepEqual(today.plates.map((plate) => plate.district), growthDistricts);
  assert.equal(today.buildings.filter((one) => one.fresh).length, 0);
  assert.ok(today.orb !== null && today.orb.cy > 0 && today.orb.cx > 0 && today.orb.cx < today.w);
  const depth = (/** @type {string} */ id) => shapes[id].fp.reduce((x, y) => x + y);
  const order = today.buildings.map((one) => depth(one.id));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
});

test("every corner of every city sits inside its own card", () => {
  for (const card of growthView(fixture).cards) {
    for (const points of [card.land, ...card.plates.map((plate) => plate.points), ...card.buildings.flatMap((one) => [one.top, one.left, one.right])]) {
      for (const [x, y] of corners(points)) assert.ok(x >= 0 && x <= card.w && y >= 0 && y <= card.h, `${card.key} ${x},${y}`);
    }
  }
});

test("the layout knows every building on today's server, the plots sit inside their districts, and unknown buildings take a spare plot or are left out", () => {
  for (const one of fixture.now.buildings) assert.ok(shapes[one.id] !== undefined, one.id);
  for (const one of fixture.now.buildings) {
    const [x0, y0, x1, y1] = shapes[one.id].fp;
    const [p0, q0, p1, q1] = plates[one.district];
    assert.ok(x0 >= p0 && y0 >= q0 && x1 <= p1 && y1 <= q1, one.id);
  }
  const strangers = Array.from({ length: 6 }, (_, i) => ({ id: `new${i}`, district: "civic" }));
  const drawing = cityDrawing(258, strangers, ["new0"], false);
  assert.equal(drawing.buildings.length, sparePlots.length);
  assert.deepEqual(drawing.buildings.filter((one) => one.fresh).map((one) => one.id), ["new0"]);
});

test("dates are worded day, short month and year without the clock", () => {
  assert.equal(dayWords("2026-08-25"), "25 Aug 2026");
  assert.equal(dayWords("2026-12-01"), "1 Dec 2026");
});

test("the page has its own section, classes that start cg-, takes the whole wall, and draws only with Preact", () => {
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  const js = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  const css = readFileSync(new URL("./wall-growth.css", import.meta.url), "utf8");
  const section = /<section id="growth"[\s\S]*?<\/section>\n/.exec(html)?.[0] ?? "";
  for (const id of ["cg-by", "cg-sub", "cg-stage", "cg-note", "cg-bar"]) assert.ok(section.includes(`id="${id}"`), id);
  assert.ok(html.includes('<link rel="stylesheet" href="wall-growth.css">'));
  assert.ok(!/style=/.test(section), "no inline styles");
  for (const name of [...css.matchAll(/\.([a-z][a-z0-9-]*)/g)].map((one) => one[1])) assert.ok(name.startsWith("cg-") || ["stage", "system", "jarvis", "top", "clock", "middle", "morning", "quiet"].includes(name), name);
  const others = ["wall.css", "wall-sky.css", "wall-pong.css", "wall-low-power.css", "style.css"].map((file) => readFileSync(new URL(`./${file}`, import.meta.url), "utf8")).join("\n");
  assert.ok(!/\.cg-/.test(others), "no other stylesheet uses the cg- prefix");
  assert.match(js, /fullPages\.push\("cg-shown"\)/);
  assert.match(js, /stage\.classList\.toggle\("cg-shown", shown\)/);
  assert.match(js, /preactPages\.viewsFor\(state\.picture, "wall-growth-view"\)/);
  assert.match(js, /\|\| growthShown \|\| rememberShown\) \{/);
  assert.match(css, /\.cg-orb \{[^}]*animation: cg-glow/);
  assert.equal([...css.matchAll(/infinite/g)].length, 1, "one endless animation: Jarvis's light");
  for (const size of [...css.matchAll(/font-size: (\d+)px/g)].map((one) => Number(one[1]))) assert.ok(size >= 14, String(size));
});
