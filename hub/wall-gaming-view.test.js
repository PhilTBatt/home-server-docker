// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";
import { friendsView, gamingView, playTimeR9View, sparkR9View } from "./wall-gaming.js";

/**
 * @typedef {{ tag: string, class: string, label?: string, style?: Record<string, string>, text?: string, children?: Tree[] }} Tree
 * @typedef {{ type: unknown, props: Record<string, unknown> }} Node
 * @typedef {(props: Record<string, unknown>) => Node} Part
 */

/** @returns {Promise<{ Gaming: Part, Corner: Part, Friends: Part, PlayTime: Part, Spark: Part, drawGaming: unknown, forgetGaming: unknown, drawPlayTime: unknown, forgetPlayTime: unknown, drawSpark: unknown, forgetSpark: unknown }>} */
async function views() {
  const built = await build({ entryPoints: [new URL("./src/wall-gaming-view.tsx", import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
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
  if (typeof one.props.style === "object" && one.props.style !== null) out.style = /** @type {Record<string, string>} */ (one.props.style);
  if (children.length > 0 && children.every((child) => child.tag === "#text")) out.text = children.map((child) => child.text).join("");
  else if (children.length > 0) out.children = children.map((child) => (child.tag === "#text" ? { ...child, class: "" } : child));
  return [out];
}

/**
 * @param {Tree[]} trees
 * @returns {Tree[]}
 */
function flat(trees) {
  return trees.flatMap((one) => [one, ...flat(one.children ?? [])]);
}

/**
 * @param {Tree[]} trees
 * @param {string} name
 * @returns {string[]}
 */
function texts(trees, name) {
  /** @param {Tree} one @returns {string} */
  const words = (one) => (one.text ?? "") + (one.children ?? []).map(words).join("");
  return flat(trees).filter((one) => one.class.split(" ").includes(name)).map(words);
}

const now = Date.parse("2026-11-30T21:00:00.000Z");
/** @type {import("./wall-game.js").WallGame} */
const game = { platform: "steam", name: "Test Fortress", since: "2026-11-30T19:18:00.000Z" };
const friends = { on: 3, off: 5, stars: [{ platform: /** @type {"steam"} */ ("steam"), name: "Player One", state: /** @type {"online"} */ ("online"), game: "Test Fortress", same: true }, { platform: /** @type {"xbox"} */ ("xbox"), name: "Player Two", state: /** @type {"away"} */ ("away"), game: null, same: false }] };

test("the views file has the six draw and forget functions the wall's guard asks for", async () => {
  const got = await views();
  for (const name of ["drawGaming", "forgetGaming", "drawPlayTime", "forgetPlayTime", "drawSpark", "forgetSpark"]) assert.equal(typeof got[/** @type {"drawGaming"} */ (name)], "function", name);
});

test("gaming mode: the corner card as GameTime look A, and friends as stars round Jarvis as GamingMode2 look A, names as text", async () => {
  const { Gaming } = await views();
  const drawn = tree(Gaming({ view: gamingView(game, { title: "Harbour Light", by: "The Stand-ins" }, friends, { now, still: false }) }));
  assert.equal(drawn[0].class, "g9-wall");
  assert.deepEqual(texts(drawn, "g9-name"), ["Test Fortress"]);
  assert.deepEqual(texts(drawn, "g9-length"), ["1 h 42 min"]);
  assert.deepEqual(texts(drawn, "g9-song"), ["Harbour Light · The Stand-ins"]);
  assert.deepEqual(texts(drawn, "g9-platform"), ["Steam"]);
  assert.deepEqual(texts(drawn, "g9-count"), ["3 on, 5 off"]);
  assert.deepEqual(texts(drawn, "g9-who"), ["Player One", "Player Two"]);
  assert.deepEqual(texts(drawn, "g9-what"), ["Test Fortress", "Away"]);
  assert.deepEqual(texts(drawn, "g9-also"), ["same game as you"]);
  const stars = flat(drawn).filter((one) => one.class.startsWith("g9-star"));
  assert.deepEqual(stars.map((one) => one.class), ["g9-star g9-steam g9-side-left g9-same", "g9-star g9-xbox g9-side-right"]);
  const first = friendsView(friends).stars[0];
  assert.deepEqual(stars[0].style, { left: `${first.x}px`, top: `${first.y}px` });
  assert.equal(flat(drawn).filter((one) => one.class === "g9-link").length, 1, "a line to Jarvis only for the same game");
  const still = tree(Gaming({ view: gamingView(game, null, friends, { now, still: true }) }));
  assert.equal(still[0].class, "g9-wall g9-still");
  const alone = tree(Gaming({ view: gamingView(game, null, undefined, { now, still: false }) }));
  assert.equal(flat(alone).some((one) => one.class.startsWith("g9-star") || one.class === "g9-online"), false, "no friends, no stars");
});

test("play time as the PlayTime board: the total, the comparison, each game's bars with units, eight weeks, private", async () => {
  const { PlayTime } = await views();
  /** @type {import("./wall-playtime.js").PlayTimePage} */
  const page = { kind: "playtime", at: "2026-11-30T21:00:00.000Z", week: { start: "2026-11-30", minutes: 130, games: [{ platform: "steam", id: "1", name: "Test Fortress", minutes: 100, lastWeek: 50 }, { platform: "xbox", id: "2", name: "Made-up Racer", minutes: 30, lastWeek: 0 }] }, lastWeek: { start: "2026-11-23", minutes: 50 }, weeks: Array.from({ length: 8 }, (_, n) => ({ start: new Date(Date.UTC(2026, 9, 5 + n * 7)).toISOString().slice(0, 10), minutes: n * 10 })), playing: null, check: [], kept: { sessions: 1, from: null } };
  const drawn = tree(PlayTime({ view: playTimeR9View(page, "You asked") }));
  assert.deepEqual(texts(drawn, "g9-by"), ["You asked"]);
  assert.deepEqual(texts(drawn, "g9-private"), ["Private · not for guests"]);
  assert.deepEqual(texts(drawn, "g9-big"), ["2h 10min"]);
  assert.deepEqual(texts(drawn, "g9-versus"), ["1 h 20 min more than last week"]);
  assert.deepEqual(texts(drawn, "g9-game"), ["Test Fortress", "Made-up Racer"]);
  assert.deepEqual(texts(drawn, "g9-now"), ["1 h 40 min", "30 min"]);
  assert.deepEqual(texts(drawn, "g9-was"), ["last week 50 min", "new this week"]);
  const bars = flat(drawn).filter((one) => one.class === "g9-now-bar" || one.class === "g9-last-bar" || one.class === "g9-mark");
  for (const bar of bars) for (const value of Object.values(bar.style ?? {})) assert.match(value, /^\d+%$/);
  assert.equal(flat(drawn).filter((one) => one.class.startsWith("g9-week")).length, 16);
});

test("the spark's card: a cup, the kicker with the game, the achievement's name", async () => {
  const { Spark } = await views();
  const drawn = tree(Spark({ view: sparkR9View({ seq: 2, platform: "xbox", game: "Made-up Racer", name: "First Lap" }, { guestNow: false }) }));
  assert.equal(drawn[0].class, "g9-spark g9-xbox");
  assert.deepEqual(texts(drawn, "g9-spark-kicker"), ["Achievement · Made-up Racer"]);
  assert.deepEqual(texts(drawn, "g9-spark-name"), ["First Lap"]);
});
