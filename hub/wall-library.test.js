// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";
import { appsOf, countsWords, libraryView, minutesWords, most, posterUrl, readLibraryPage, rowShelves, titleView } from "./wall-library.js";
import { isLibraryDrawer } from "./wall-preact.js";

const film = "aaaaaaaabbbbccccddddeeeeeeeeeeee";
const series = "9999999988887777666655555555555f";
const episode = "1111111122223333444455555555555a";

/** @param {string} id @param {string} title @param {Record<string, unknown>} more */
function item(id, title, more = {}) {
  return { id, title, kind: "film", series: null, season: null, episode: null, year: 2024, poster: `jellyfin-item-${id}`, progress: null, minutesLeft: null, played: false, ...more };
}

const sessions = [
  { id: "5e55105e55105e55105e55105e551050", device: "Projector", client: "Jellyfin Android TV", obeys: true, ignoredLately: false, playing: null },
  { id: "0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b", device: "Phone", client: "Jellyfin Web", obeys: false, ignoredLately: false, playing: null },
];

function shelves() {
  return {
    kind: "library",
    look: "shelves",
    shelves: {
      kind: "library",
      source: /** @type {{ state: string, why: string | null }} */ ({ state: "ok", why: null }),
      counts: { films: 312, shows: 48 },
      shelves: [
        { id: "continue", name: "Continue watching", kind: "continue", total: null, items: [item(episode, "The Far Lamp", { kind: "episode", series: "Lanterns of the Ninth Sea", season: 2, episode: 6, minutesLeft: 18, progress: 0.25, poster: `jellyfin-item-${series}` }), item(film, "The Glass Orchard", { minutesLeft: 62, progress: 0.5 })] },
        { id: "again", name: "Watch again", kind: "again", total: null, items: [item(film, "The Glass Orchard", { played: true })] },
        { id: "newest", name: "New in the library", kind: "newest", total: null, items: Array.from({ length: 16 }, (_, i) => item(`${String(i).padStart(2, "0")}${"a".repeat(30)}`, `Film ${i}`)) },
        { id: "genre-1", name: "Fantasy", kind: "genre", total: 14, items: [item(series, "Lanterns of the Ninth Sea", { kind: "series", year: 2023 })] },
        { id: "library-cccccccccccccccccccccccccccccccc", name: "Films", kind: "library", total: 312, items: [] },
      ],
      sessions,
      youtube: { state: "off", why: null },
    },
  };
}

function titled() {
  return {
    kind: "library",
    look: "title",
    counts: { films: 312, shows: 48 },
    title: {
      kind: "title", id: series, title: "Lanterns of the Ninth Sea", type: "series", year: 2023, overview: "A made-up series.", genres: ["Anime", "Fantasy", "Drama"], poster: `jellyfin-item-${series}`, minutes: null, progress: null, played: false,
      seasons: [
        { number: 1, name: "Season 1", episodes: [{ id: "1111111122223333444455555555555b", title: "Harbour Light", season: 1, episode: 1, minutes: 24, progress: null, played: true }] },
        { number: 2, name: "Season 2", episodes: Array.from({ length: 12 }, (_, i) => ({ id: `${String(i).padStart(2, "0")}${"b".repeat(30)}`, title: `Part ${i + 1}`, season: 2, episode: i + 1, minutes: 24, progress: null, played: i < 5 })) },
      ],
      next: { id: `05${"b".repeat(30)}`, title: "Part 6", season: 2, episode: 6, fromMinutes: 6 },
      sessions,
    },
  };
}

test("the shelves look: three to carry on with, then the newest across the wall and two shelves side by side, in a fixed order", () => {
  const page = readLibraryPage(shelves());
  assert.ok(page !== null && page.look === "shelves");
  const view = libraryView(page);
  assert.ok(view.look === "shelves");
  assert.equal(view.counts, "312 films · 48 shows");
  assert.deepEqual(view.continued.map((tile) => [tile.title, tile.sub, tile.progress]), [["Lanterns of the Ninth Sea", "S2 E6 · 18 min left", 0.25], ["The Glass Orchard", "Film · 1 h 02 left", 0.5]]);
  assert.deepEqual(view.rows.map((row) => [row.name, row.width, row.tiles.length, row.aside]), [["New in the library", "wide", most.wide, "added to Jellyfin"], ["Fantasy", "half", 1, "14 in the library"], ["Watch again", "half", 1, ""]]);
  assert.equal(view.rows[0].tiles[0].picture.url, `/api/library/poster/jellyfin-item-00${"a".repeat(30)}`);
  assert.equal(view.note, "Lanterns of the Ninth Sea is waiting, ready to play on Projector.");
  assert.deepEqual([view.problem, view.empty], ["", ""]);
});

test("a guest's page has nothing to carry on with and says so plainly; a failed read says why", () => {
  const guest = shelves();
  guest.shelves.shelves = guest.shelves.shelves.filter((shelf) => shelf.kind !== "continue" && shelf.kind !== "again");
  guest.shelves.sessions = [];
  const page = readLibraryPage(guest);
  assert.ok(page !== null);
  const view = libraryView(page);
  assert.ok(view.look === "shelves");
  assert.equal(view.note, "Ask for a title by name to open it.");
  const failed = shelves();
  failed.shelves.source = { state: "failed", why: "couldn't reach Jellyfin" };
  failed.shelves.shelves = [];
  const failedView = libraryView(/** @type {import("./wall-library.js").LibraryPage} */ (readLibraryPage(failed)));
  assert.ok(failedView.look === "shelves");
  assert.equal(failedView.problem, "Jellyfin couldn't be read: couldn't reach Jellyfin");
  assert.equal(failedView.empty, "");
});

test("the title look: the season to carry on with, the episode marked, and each open app with whether it can take it", () => {
  const page = readLibraryPage(titled());
  assert.ok(page !== null && page.look === "title");
  const view = libraryView(page);
  assert.ok(view.look === "title");
  assert.deepEqual([view.kicker, view.meta, view.nextLine], ["Anime · Fantasy · in your library", "2023 · 2 seasons · 13 episodes", "S2 E6 \u00b7 Part 6, from 6 min in"]);
  assert.equal(view.season?.name, "Season 2");
  assert.equal(view.season?.watched, "5 of 12 watched");
  assert.equal(view.season?.episodes.length, most.episodes);
  assert.deepEqual(view.season?.episodes.filter((one) => one.next).map((one) => one.n), ["6"]);
  assert.equal(view.season?.episodes[0].n, "4", "the list starts two before the next episode");
  assert.deepEqual(view.apps, [{ name: "Projector", word: "ready", ready: true }, { name: "Phone", word: "doesn't take remote play", ready: false }]);
  assert.equal(view.note, "S2 E6, from 6 min in. Say “play it on Projector” and it starts there.");
});

test("an app that ignored the last play says so, and with no app that can take it the page says that", () => {
  assert.deepEqual(appsOf([{ ...sessions[0], ignoredLately: true }]), [{ name: "Projector", word: "didn't start last time", ready: false }]);
  const page = titled();
  page.title.sessions = [];
  const view = titleView(/** @type {import("./wall-library.js").Title} */ (/** @type {{ look: "title", title: import("./wall-library.js").Title }} */ (readLibraryPage(page)).title), { films: null, shows: null });
  assert.match(view.note, /No open Jellyfin app can take it right now\.$/);
  assert.equal(view.counts, "");
});

test("anything odd from the hub is dropped, never drawn: wrong kinds, hidden characters, other sites' pictures", () => {
  assert.equal(readLibraryPage(null), null);
  assert.equal(readLibraryPage({ kind: "media" }), null);
  assert.equal(readLibraryPage({ kind: "library", look: "other" }), null);
  const odd = shelves();
  odd.shelves.shelves[2].items = [item(film, "Fine"), item(film, "Bad\u202eone"), item(film, "Kind", { kind: "game" }), item("../x", "Path"), item(film, "Pic", { poster: "https://elsewhere.example/x.png" })];
  const page = readLibraryPage(odd);
  assert.ok(page !== null && page.look === "shelves");
  const newest = page.shelves.shelves.find((shelf) => shelf.kind === "newest");
  assert.deepEqual(newest?.items.map((one) => [one.title, one.poster]), [["Fine", `jellyfin-item-${film}`], ["Pic", null]]);
  assert.equal(posterUrl("sonarr-series-1"), null);
  assert.equal(posterUrl("youtube-video-abcdefghijk"), "/api/library/poster/youtube-video-abcdefghijk");
});

test("small words: counts, minutes and which shelves make the rows", () => {
  assert.equal(countsWords({ films: 1, shows: null }), "1 film");
  assert.deepEqual([minutesWords(5), minutesWords(60), minutesWords(125)], ["5 min", "1 h", "2 h 05"]);
  assert.deepEqual(rowShelves([{ id: "again", name: "a", kind: "again", total: null, items: [item(film, "x")] }, { id: "youtube", name: "y", kind: "youtube", total: null, items: [item("abcdefghijk", "v")] }]).map((shelf) => shelf.kind), ["youtube", "again"]);
});

/**
 * @typedef {{ tag: string, class: string, text?: string, children?: Tree[], style?: Record<string, string> }} Tree
 * @typedef {{ type: unknown, props: Record<string, unknown> }} Node
 */

/** @returns {Promise<{ LibraryPage: (props: { view: import("./wall-library.js").LibraryView }) => Node, drawLibrary: unknown, forgetLibrary: unknown }>} */
async function views() {
  const built = await build({ entryPoints: [new URL("./src/wall-library-view.tsx", import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

/**
 * @param {unknown} node
 * @returns {Tree[]}
 */
function tree(node) {
  if (Array.isArray(node)) return node.flatMap(tree);
  if (node === null || node === undefined || typeof node === "boolean") return [];
  if (typeof node === "string" || typeof node === "number") return [{ tag: "#text", class: "", text: String(node) }];
  const one = /** @type {Node} */ (node);
  if (typeof one.type === "function") return tree(one.type(one.props));
  if (one.type === undefined || typeof one.type !== "string") return tree(one.props.children);
  const children = tree(one.props.children);
  /** @type {Tree} */
  const out = { tag: one.type, class: String(one.props.class ?? "") };
  if (typeof one.props.style === "object" && one.props.style !== null) out.style = /** @type {Record<string, string>} */ (one.props.style);
  if (one.type === "img") out.text = String(one.props.src);
  if (children.length === 1 && children[0].tag === "#text") out.text = children[0].text;
  else if (children.length > 0) out.children = children;
  return [out];
}

/**
 * @param {Tree[]} trees
 * @returns {Tree[]}
 */
function flat(trees) {
  return trees.flatMap((one) => [one, ...flat(one.children ?? [])]);
}

test("the Preact page draws every shelf and tile with the hub's own pictures, words as text, and the views file passes the wall's guard", async () => {
  const loaded = await views();
  assert.equal(isLibraryDrawer(loaded), true);
  for (const bad of [null, {}, { drawLibrary: () => {} }, { forgetLibrary: () => {} }]) assert.equal(isLibraryDrawer(bad), false);
  const view = libraryView(/** @type {import("./wall-library.js").LibraryPage} */ (readLibraryPage(shelves())));
  const drawn = flat(tree(loaded.LibraryPage({ view })));
  assert.equal(drawn.filter((one) => one.class === "lb-card").length, 2);
  assert.equal(drawn.filter((one) => (one.class === "lb-tile" || one.class.startsWith("lb-tile ")) && one.tag === "div").length, most.wide + 2);
  assert.ok(drawn.filter((one) => one.tag === "img").every((one) => one.text?.startsWith("/api/library/poster/")));
  assert.deepEqual(drawn.find((one) => one.class === "lb-fill")?.style, { width: "25%" });
  assert.ok(drawn.every((one) => one.style === undefined || Object.values(one.style).every((value) => typeof value === "string")), "styles are objects of strings with units, never a string");
  const titleDrawn = flat(tree(loaded.LibraryPage({ view: libraryView(/** @type {import("./wall-library.js").LibraryPage} */ (readLibraryPage(titled()))) })));
  assert.equal(titleDrawn.find((one) => one.tag === "h2")?.text, "Lanterns of the Ninth Sea");
  assert.equal(titleDrawn.filter((one) => one.class.startsWith("lb-app ") || one.class === "lb-app").length, 2);
  assert.equal(titleDrawn.filter((one) => one.class.includes("lb-next") && one.tag === "li").length, 1);
});

test("titles go in as text, never markup, and every class the page uses is the library's own and styled", async () => {
  const loaded = await views();
  const page = shelves();
  page.shelves.shelves[2].items[0].title = "<img src=x onerror=alert(1)>";
  const drawn = JSON.stringify(tree(loaded.LibraryPage({ view: libraryView(/** @type {import("./wall-library.js").LibraryPage} */ (readLibraryPage(page))) })));
  assert.ok(drawn.includes('"text":"<img src=x onerror=alert(1)>"'));
  const source = readFileSync(new URL("./src/wall-library-view.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(source, /dangerouslySetInnerHTML|innerHTML|eval\(|new Function|style="/);
  const css = readFileSync(new URL("./wall.css", import.meta.url), "utf8");
  const used = new Set([...source.matchAll(/lb-[a-z-]+/g)].map((match) => match[0]).filter((name) => !name.endsWith("-")));
  for (const name of used) if (name !== "lb-tone") assert.ok(css.includes(`.${name}`), `${name} is styled in wall.css`);
  const others = ["style.css", "wall-low-power.css", "wall-sky.css", "wall-pong.css", "pong.css"].map((file) => readFileSync(new URL(`./${file}`, import.meta.url), "utf8")).join("\n");
  assert.doesNotMatch(others, /\.lb-/, "no other style sheet uses the library's prefix");
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  for (const id of ["library", "lb-by", "lb-counts", "lb-box", "lb-problem", "lb-note", "lb-left"]) assert.match(html, new RegExp(`id="${id}"`), id);
});
