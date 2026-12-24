// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { featuresOf, pageReplies } from "./page-replies.js";
import { openPage, replied } from "./page-rig.js";
import { favouritesName, favouritesTone, isPageMap, mapBottom, mostFavourites, pageMapView } from "./wall-pages.js";
import { look, mostGroups, mostInGroup, starTone } from "./wall-look-settings.js";
import { lookTheme } from "./wall-look-pen.js";
import * as fixtures from "./wall-look-fixtures/settings.js";
import { drawn } from "./wall-look-fixtures/drawn.js";
import { mostStars, starLabel, starRequest, starredRows, starsFrom, starsPath } from "./wand.js";

/** @param {string} id @param {Record<string, unknown>} [more] */
const tile = (id, more = {}) => ({ id, title: `The ${id} page`, say: `show me the ${id}`, full: true, private: false, ...more });
const folders = [
  { id: "folderday", title: "Your day", say: "show me the day pages", count: 15, sections: ["Trains", "Weather", "Plans", "Mail", "Me", "Fun"].map((name) => ({ name, say: null, count: 2 })) },
  { id: "folderserver", title: "Server", say: null, count: 6, sections: ["Health", "Security", "Code"].map((name) => ({ name, say: null, count: 2 })) },
  { id: "folderjarvis", title: "Jarvis", say: null, count: 6, sections: [{ name: "Jarvis", say: null, count: 6 }] },
  { id: "folderhouse", title: "Around the house", say: null, count: 8, sections: ["Devices", "House", "Media", "Extras", "Workshop"].map((name) => ({ name, say: null, count: 2 })) },
  { id: "foldersettings", title: "Settings", say: null, count: 1, sections: [{ name: "Switches", say: null, count: 1 }] },
];
/** @param {Record<string, unknown>} [more] @returns {any} */
const top = (more = {}) => ({ kind: "pages", pages: [], guest: false, hidden: 0, folders, open: null, ...more });
const twelve = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k", "l"].map((letter) => tile(`page${letter}`));

test("with folders, starred pages are a Favourites panel before every folder, each a page's own tile, and nothing changes with none", () => {
  const map = top({ favourites: [tile("weather"), tile("server", { private: true })] });
  assert.equal(isPageMap(map), true);
  const view = pageMapView(map);
  assert.deepEqual(view.panels.map((panel) => panel.name), [favouritesName, "Your day", "Server", "Jarvis", "Around the house", "Settings"]);
  assert.deepEqual([view.panels[0].tone, view.panels[0].count, view.panels[0].tiles.map((one) => [one.id, one.title, one.say, one.status])], [favouritesTone, "2 pages", [["weather", "The weather page", "\u201cShow me the weather\u201d", "Full page"], ["server", "The server page", "\u201cShow me the server\u201d", "Full page \u00b7 hidden in guest mode"]]]);
  assert.deepEqual(view.panels.slice(1).map((panel) => panel.count), ["15 pages", "6 pages", "6 pages", "8 pages", "1 page"], "each folder keeps its own count");
  assert.deepEqual(pageMapView(top()).panels.map((panel) => panel.name), ["Your day", "Server", "Jarvis", "Around the house", "Settings"]);
  assert.equal(pageMapView(top()).summary, view.summary);
});

test("the most favourites there can be, beside every folder, still fit above the key", () => {
  const map = top({ favourites: twelve });
  assert.equal(twelve.length, mostFavourites);
  assert.equal(isPageMap(map), true);
  const view = pageMapView(map);
  assert.equal(view.panels[0].tiles.length, mostFavourites);
  assert.ok(Math.max(...view.panels.map((panel) => panel.y + panel.height)) <= mapBottom, String(Math.max(...view.panels.map((panel) => panel.y + panel.height))));
});

test("favourites are checked before they're drawn: only at the top, never empty, never too many, each a whole tile, and a star is only ever true", () => {
  const open = top({ open: "folderserver", pages: [tile("server", { section: "Health" })] });
  assert.equal(isPageMap(open), true);
  assert.equal(isPageMap({ ...open, pages: [tile("server", { section: "Health", favourite: true })] }), true);
  for (const bad of [
    top({ favourites: [] }),
    top({ favourites: [...twelve, tile("onemore")] }),
    top({ favourites: "weather" }),
    top({ favourites: [tile("../x")] }),
    top({ favourites: [tile("weather", { title: "" })] }),
    top({ favourites: [tile("weather", { full: "yes" })] }),
    top({ favourites: [tile("weather", { section: "Weather" })] }),
    top({ favourites: [null] }),
    { ...open, favourites: [tile("weather")] },
    { kind: "pages", pages: [tile("weather")], guest: false, hidden: 0, favourites: [tile("weather")] },
    { ...open, pages: [tile("server", { section: "Health", favourite: "yes" })] },
    { kind: "pages", pages: [tile("weather", { favourite: false })], guest: false, hidden: 0 },
  ]) assert.equal(isPageMap(bad), false, JSON.stringify(bad).slice(0, 140));
});

test("without folders, starred pages move to a Favourites panel at the front and aren't drawn twice", () => {
  const map = { kind: /** @type {const} */ ("pages"), pages: [tile("security", { favourite: /** @type {const} */ (true) }), tile("train", { favourite: /** @type {const} */ (true) }), tile("weather"), tile("server"), tile("how")], guest: false, hidden: 0 };
  assert.equal(isPageMap(map), true);
  const view = pageMapView(map);
  assert.deepEqual(view.panels.map((panel) => [panel.name, panel.tiles.map((one) => one.id)]), [[favouritesName, ["security", "train"]], ["Your day", ["weather"]], ["The server", ["server"]], ["Jarvis", ["how"]]]);
  assert.equal(view.summary, "5 pages \u00b7 5 full pages");
});

test("the new look takes a star on a page's name and draws that name in its group's colour; anything else for a star is turned down", () => {
  const cells = /** @type {any[]} */ (/** @type {any} */ (fixtures.full).tabs.find((/** @type {any} */ one) => one.id === "pages").body.draw.cells);
  assert.ok(cells.length <= mostGroups && cells.every((cell) => cell.pages.length <= mostInGroup));
  const starred = cells.map((cell, i) => (i === 1 ? { ...cell, pages: cell.pages.map((/** @type {any} */ page, /** @type {number} */ q) => (q === 0 ? { ...page, star: true } : page)) } : cell));
  assert.equal(look.fits("pages", { kind: "pages", cells: starred }), true);
  for (const star of [false, "yes", 1, null]) assert.equal(look.fits("pages", { kind: "pages", cells: cells.map((cell, i) => (i === 1 ? { ...cell, pages: [{ ...cell.pages[0], star }] } : cell)) }), false, String(star));
  assert.equal(starTone({ star: true }, { tone: "civic" }), "civic");
  for (const star of [undefined, false, "yes"]) assert.equal(starTone({ star }, { tone: "civic" }), lookTheme.ink);
  const page = { .../** @type {any} */ (fixtures.full), tabs: /** @type {any} */ (fixtures.full).tabs.map((/** @type {any} */ one) => (one.id === "pages" ? { ...one, body: { ...one.body, draw: { kind: "pages", cells: starred } } } : one)) };
  const plain = drawn(look, fixtures.full, "pages");
  const marked = drawn(look, page, "pages");
  assert.deepEqual(marked.spots, plain.spots, "a star moves no name and no place to touch");
});

test("the phone reads the favourites strictly: which rows have a star, and which are lit", () => {
  const good = { most: 12, read: true, starred: ["weather", "cutbutkept"], favourites: [{ id: "weather", title: "Weather" }], folders: [{ id: "folderday", title: "Your day", pages: [{ id: "train", title: "Your trains" }, { id: "weather", title: "Weather" }] }] };
  assert.deepEqual(starsFrom(good), { starred: ["weather", "cutbutkept"], can: ["weather", "cutbutkept", "train"], read: true });
  assert.equal(starsFrom({ ...good, read: false })?.read, false);
  assert.deepEqual(starsFrom({ starred: [], folders: [] }), { starred: [], can: [], read: true });
  for (const bad of [null, [], {}, { starred: [] }, { folders: [] }, { ...good, starred: "weather" }, { ...good, starred: ["Weather"] }, { ...good, starred: ["weather", "weather"] }, { ...good, starred: [4] }, { ...good, starred: Array.from({ length: mostStars + 1 }, (_, i) => `p${"a".repeat(i % 19)}${String.fromCharCode(97 + (i % 26))}`) }, { ...good, folders: [null] }, { ...good, folders: [{ pages: "train" }] }, { ...good, folders: [{ pages: [{ id: "../x" }] }] }, { ...good, folders: [{ pages: [null] }] }]) assert.equal(starsFrom(bad), null, JSON.stringify(bad)?.slice(0, 100));
});

test("starred rows come first on the phone in the order they were starred, and the star says what a tap will do", () => {
  const rows = [{ id: "train" }, { id: "weather" }, { id: "mail" }, { id: "sky" }];
  assert.deepEqual(starredRows(rows, ["sky", "gone", "weather"]).map((row) => row.id), ["sky", "weather", "train", "mail"]);
  assert.deepEqual(starredRows(rows, []), rows);
  assert.deepEqual([starLabel("Weather", false), starLabel("Weather", true)], ["Make Weather a favourite", "Take Weather off your favourites"]);
  assert.deepEqual(starRequest("weather", true), { path: starsPath, init: { method: "POST", headers: { "content-type": "application/json" }, body: '{"page":"weather","on":true}' } });
  assert.equal(starsPath, "/api/wall/favourites");
});

test("the star is a button of its own, 44px each way, beside the page's own button and never inside it", () => {
  const css = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  const rule = css.match(/\n\.wand-star \{([^}]*)\}/)?.[1] ?? "";
  assert.ok(Number(rule.match(/min-height: (\d+)px;/)?.[1]) >= 44 && Number(rule.match(/min-width: (\d+)px;/)?.[1]) >= 44, rule);
  const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.match(app, /row\.append\(button\);/);
  assert.match(app, /row\.append\(star\);/);
  assert.doesNotMatch(app, /button\.append\(star\)/);
});

/** @param {Record<string, any>} [replies] */
async function wandList(replies = {}) {
  const page = await openPage({ features: featuresOf({ wand: true, wall: true }), replies: { ...pageReplies(), ...replies } });
  await page.open("wall/wand");
  await page.settle();
  const rows = () => page.page.querySelectorAll("#wand-pages .wand-row").map((/** @type {any} */ row) => ({ page: row.querySelector(".wand-page")?.dataset.page, star: row.querySelector(".wand-star")?.getAttribute("aria-pressed") ?? null, label: row.querySelector(".wand-star")?.getAttribute("aria-label") ?? null }));
  const star = (/** @type {string} */ id) => page.page.querySelector(`#wand-pages [data-star="${id}"]`);
  return { page, rows, star };
}

test("on the phone each wall page has a star, the starred one first and lit; a tap stars it on the hub and the list redraws", async () => {
  const { page, rows, star } = await wandList({ "POST /api/wall/favourites": { page: "train", title: "Your trains", on: true, changed: true, favourites: 2 } });
  assert.deepEqual(rows(), [
    { page: "weather", star: "true", label: "Take The weather off your favourites" },
    { page: "train", star: "false", label: "Make Your trains a favourite" },
    { page: "mail", star: "false", label: "Make Your email a favourite" },
  ]);
  await page.click(star("train"));
  assert.deepEqual(page.asks.filter((ask) => ask.method === "POST" && ask.path === "/api/wall/favourites").map((ask) => ask.body), [{ page: "train", on: true }]);
  assert.deepEqual(rows().map((row) => [row.page, row.star]), [["weather", "true"], ["train", "true"], ["mail", "false"]]);
  page.replies["POST /api/wall/favourites"] = { page: "weather", title: "The weather", on: false, changed: true, favourites: 1 };
  await page.click(star("weather"));
  assert.deepEqual(page.asks.filter((ask) => ask.method === "POST" && ask.path === "/api/wall/favourites").at(-1)?.body, { page: "weather", on: false });
  assert.deepEqual(rows().map((row) => [row.page, row.star]), [["train", "true"], ["weather", "false"], ["mail", "false"]]);
  assert.equal(page.text("wand-send-status"), "");
});

test("a star the hub refuses stays as it was and says why; with no favourites to read the list is as it always was", async () => {
  const refused = await wandList({ "POST /api/wall/favourites": () => replied(409, { error: "The hub's in guest mode, so favourite pages aren't changed until that's off" }) });
  await refused.page.click(refused.star("train"));
  assert.deepEqual(refused.rows().map((row) => [row.page, row.star]), [["weather", "true"], ["train", "false"], ["mail", "false"]]);
  assert.equal(refused.page.text("wand-send-status"), "Couldn't make it a favourite: The hub's in guest mode, so favourite pages aren't changed until that's off.");

  const none = await wandList({ "/api/wall/favourites": () => replied(404, { error: "The wall is switched off" }) });
  assert.deepEqual(none.rows(), [{ page: "train", star: null, label: null }, { page: "weather", star: null, label: null }, { page: "mail", star: null, label: null }]);

  const odd = await wandList({ "/api/wall/favourites": { starred: "weather", folders: [] } });
  assert.deepEqual(odd.rows().map((row) => row.star), [null, null, null]);

  const more = await wandList({ "/api/wall/pages": { pages: [...pageReplies()["/api/wall/pages"].pages, { id: "folderday", title: "Your day", private: false }, { id: "kepta", title: "A page Jarvis made", private: false }] } });
  assert.deepEqual(more.rows().map((row) => [row.page, row.star]), [["weather", "true"], ["train", "false"], ["mail", "false"], ["folderday", null], ["kepta", null]], "a folder or a kept page is in the list but can't be starred");

  const unread = await wandList({ "/api/wall/favourites": { most: 12, read: false, starred: [], favourites: [], folders: pageReplies()["/api/wall/favourites"].folders } });
  assert.deepEqual(unread.rows().map((row) => row.star), [null, null, null]);
  assert.match(unread.page.text("wand-pages"), /Your favourites couldn't be read, so none can be picked just now\.$/);
});
