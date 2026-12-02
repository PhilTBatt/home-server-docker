// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";
import { partyView } from "./wall-party.js";

/**
 * @typedef {{ tag: string, class: string, label?: string, hidden?: string, text?: string, children?: Tree[] }} Tree
 * @typedef {{ type: unknown, props: Record<string, unknown> }} Node
 */

/** @returns {Promise<{ PartyScene: (props: { view: import("./wall-party.js").PartyView }) => Node }>} */
async function views() {
  const built = await build({ entryPoints: [new URL("./src/wall-party-view.tsx", import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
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
  if (typeof one.props["aria-label"] === "string") out.label = one.props["aria-label"];
  if (typeof one.props["aria-hidden"] === "string") out.hidden = one.props["aria-hidden"];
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

const now = Date.parse("2026-11-28T20:22:00.000Z");
/** @type {import("./wall-party.js").PartyPage} */
const page = {
  kind: "party",
  at: "2026-11-28T20:22:00.000Z",
  on: true,
  since: "2026-11-28T19:30:00.000Z",
  guests: 4,
  food: { at: "2026-11-28T20:40:00.000Z", minutes: 18 },
  playing: { name: "Rocket League", since: "2026-11-28T20:00:00.000Z" },
  tonight: [{ name: "Rocket League", plays: 2, minutes: 40 }],
  bracket: { game: null, name: "The bracket", players: 2, rounds: 1, matches: [{ round: 1, match: 1, a: "Sam", b: "Jo", winner: "Jo", next: false, final: true }], champion: "Jo" },
  mostPlayed: [{ name: "Rocket League", plays: 7 }],
  games: 3,
  votes: { count: 1, needed: 2 },
  songs: 12,
  skipped: 0,
  music: { playing: { song: "Neon Harbour", by: "Paper Satellites", playing: true, progressMs: 134_000, durationMs: 220_000 }, next: [{ song: "Two", by: "Someone" }], problem: null },
};

test("the scene is the pill, games and up next on the left, the record in the middle and tonight on the right", async () => {
  const { PartyScene } = await views();
  const drawn = tree(PartyScene({ view: partyView(page, now) }));
  assert.deepEqual(drawn.map((one) => one.class), ["pz-pill", "pz-left", "pz-record pz-live", "pz-right"]);
  assert.equal(drawn[0].text, "Saturday · 20:22 · 4 in");
  const all = flat(drawn);
  const text = (/** @type {string} */ name) => all.filter((one) => one.class === name).map((one) => one.text);
  assert.deepEqual(text("pz-game"), ["Rocket League"]);
  assert.deepEqual(text("pz-song-big"), ["Neon Harbour"]);
  assert.deepEqual(text("pz-song-name"), ["Two"]);
  assert.deepEqual(text("pz-food-big"), ["18"]);
  assert.deepEqual(text("pz-champion"), ["Champion: Jo"]);
  assert.deepEqual(all.filter((one) => one.class === "pz-groove pz-groove-inner pz-pulse").length, 1, "the one moving layer while it plays");
  assert.deepEqual(all.filter((one) => one.hidden === "true").map((one) => one.class), ["pz-groove pz-groove-outer", "pz-groove pz-groove-inner pz-pulse", "pz-bar"]);
});

test("a paused song doesn't pulse, and Spotify off says so in the record", async () => {
  const { PartyScene } = await views();
  const off = flat(tree(PartyScene({ view: partyView({ ...page, music: null }, now) })));
  assert.ok(!off.some((one) => one.class.includes("pz-pulse")));
  assert.deepEqual(off.filter((one) => one.class === "pz-quiet pz-record-note").map((one) => one.text), ["Spotify is switched off on the hub"]);
});

test("names go in as text, never markup, and the view's source sets no style string or HTML", async () => {
  const { PartyScene } = await views();
  const shown = JSON.stringify(tree(PartyScene({ view: partyView({ ...page, playing: { name: "<img src=x onerror=alert(1)>", since: page.since ?? "" } }, now) })));
  assert.ok(shown.includes('"text":"<img src=x onerror=alert(1)>"'));
  const source = readFileSync(new URL("./src/wall-party-view.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(source, /dangerouslySetInnerHTML|innerHTML|eval\(|new Function|style="/);
  assert.match(source, /style=\{\{ transform: `scaleX\(\$\{music\.share\}\)` \}\}/, "the one style is an object, set through element.style");
});

test("the wall draws the party only through Preact, keyed by the drawing path, and takes it down when the page closes", () => {
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  const body = wall.slice(wall.indexOf("function showParty("), wall.indexOf("function showNotebook("));
  assert.match(body, /const views = preactPages\.viewsFor\(state\.picture, "wall-party-view"\);/);
  assert.match(body, /const key = `\$\{drawer === null \? "plain" : "preact"\} \$\{JSON\.stringify\(view\)\}`;/);
  assert.match(body, /loaded\.forgetParty\(scene\)/);
  assert.match(body, /stage\.classList\.toggle\("pz-shown", shown\)/);
});
