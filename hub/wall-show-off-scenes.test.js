// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";
import { frameSeconds, offView, overLine } from "./wall-show-off.js";

const now = Date.parse("2026-12-18T17:30:00Z");
/** @type {import("./wall-show-off.js").CityBuilding[]} */
const buildings = [{ id: "adguard", district: "civic" }, { id: "jarvis", district: "voice" }];
/** @type {import("./wall-show-off.js").OffPage} */
const page = {
  kind: "showoff",
  stops: [
    { id: "hello", from: 0, to: 7, part: "looks", title: "Hello", line: "Hello, I'm Jarvis.", big: null, small: null },
    { id: "galaxy", from: 7, to: 20, part: "looks", title: "My memory", line: "This is my memory.", big: "1,399", small: "notes in my memory", clusters: [{ count: 30, recent: 2 }] },
    { id: "city", from: 20, to: 32, part: "looks", title: "Where I live", line: "This is my city.", big: "lots", small: "programs", buildings },
    { id: "built", from: 32, to: 62, part: "built", title: "How I was built", line: "This is how I was built.", big: null, small: null, frames: [{ day: "2026-08-25", title: "The first plot", buildings: buildings.slice(0, 1), added: ["adguard"], days: 1, commits: 1, patches: 0, tests: null, records: 0 }, { day: "2026-12-18", title: "Today", buildings, added: ["jarvis"], days: 116, commits: 723, patches: 345, tests: 11574, records: 270 }] },
    { id: "month", from: 62, to: 78, part: "use", title: "What I'm for", line: "This is what I do.", big: null, small: null, tiles: [{ id: "answers", value: 1284, label: "questions answered", when: "in the last month" }, { id: "bins", value: 4, label: "bin nights remembered", when: "since 18 December" }] },
    { id: "live", from: 78, to: 93, part: "use", title: "Live right now", line: "And this is live.", big: null, small: null, board: { name: "Example Central", at: "2026-12-18T17:30:00Z", rows: [{ due: "17:33", destination: "Edinburgh", platform: "4", expected: "On time", cancelled: false }, { due: "17:45", destination: "Leeds", platform: null, expected: "Cancelled", cancelled: true }] } },
  ],
  seconds: 93,
  say: ["show me the stars", "show me how you work"],
  credit: null,
};

/**
 * @typedef {{ tag: string, props: Record<string, unknown>, text: string, children: Tree[] }} Tree
 * @typedef {{ type: unknown, props: Record<string, unknown> }} Node
 */

/**
 * @param {string} entry
 * @returns {Promise<Record<string, unknown>>}
 */
async function bundled(entry) {
  const built = await build({ entryPoints: [new URL(`./src/${entry}`, import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

/**
 * @param {unknown} node
 * @returns {Tree[]}
 */
function tree(node) {
  if (Array.isArray(node)) return node.flatMap(tree);
  if (node === null || node === undefined || typeof node === "boolean") return [];
  if (typeof node === "string" || typeof node === "number") return [{ tag: "#text", props: {}, text: String(node), children: [] }];
  const one = /** @type {Node} */ (node);
  if (typeof one.type === "function") return tree(one.type(one.props));
  if (one.type === undefined || typeof one.type !== "string") return tree(one.props.children);
  const children = tree(one.props.children);
  const { children: _, ...props } = one.props;
  return [{ tag: one.type, props, text: children.filter((child) => child.tag === "#text").map((child) => child.text).join(""), children: children.filter((child) => child.tag !== "#text") }];
}

/**
 * @param {Tree[]} nodes
 * @returns {Tree[]}
 */
function all(nodes) {
  return nodes.flatMap((node) => [node, ...all(node.children)]);
}

const { ShowOffScene } = /** @type {{ ShowOffScene: (props: { view: import("./wall-show-off.js").OffView }) => Node }} */ (await bundled("wall-show-off-scenes.tsx"));

/** @param {number} seconds */
function drawn(seconds) {
  const nodes = all(tree(ShowOffScene({ view: offView(page, seconds * 1000, now) })));
  const named = (/** @type {string} */ name) => nodes.filter((node) => String(node.props.class ?? "").split(" ").includes(name));
  return { nodes, named, text: (/** @type {string} */ name) => named(name).map((node) => node.text), counts: (/** @type {string} */ name) => named(name).map((node) => node.props["data-to"]) };
}

test("each stop has its title, its line and its picture", () => {
  const galaxy = drawn(10);
  assert.deepEqual([galaxy.text("shw-kicker"), galaxy.text("shw-line"), galaxy.counts("shw-big-n"), galaxy.text("shw-big-label")], [["My memory"], ["This is my memory."], [1399], ["notes in my memory"]]);
  assert.equal(galaxy.named("shw-galaxy-disc")[0].tag, "canvas");
  const city = drawn(25);
  assert.deepEqual(city.text("shw-big-n"), ["lots"], "a big word that isn't a number is shown as it is");
  assert.equal(city.named("shw-b").length, 2);
  assert.equal(city.named("shw-orb").length, 1);
  assert.equal(drawn(3).named("shw-me").length, 1);
});

test("the city and its counters change a step at a time, with a number nobody knew then held back", () => {
  const start = drawn(32 + frameSeconds / 2);
  assert.deepEqual([start.text("shw-date"), start.text("shw-stage"), start.named("shw-b").length, start.named("shw-new").length], [["25 August 2026"], ["The first plot"], 1, 1]);
  assert.deepEqual(start.counts("shw-counter-n"), [1, 1, 0, undefined, 0]);
  assert.equal(start.named("shw-unknown").length, 1);
  assert.equal(start.text("shw-counter-n")[3], "\u2013", "tests nobody counted are a dash, never 0 tests");
  const end = drawn(60);
  assert.deepEqual([end.text("shw-stage"), end.named("shw-b").length, end.counts("shw-counter-n"), end.named("shw-unknown").length], [["Today"], 2, [116, 723, 345, 11574, 270], 0]);
  assert.deepEqual(end.text("shw-counter-label"), ["days", "commits", "patches", "tests", "decisions written down"]);
});

test("the month's tiles, the live board and over to you read as written", () => {
  const month = drawn(70);
  assert.deepEqual([month.counts("shw-tile-n"), month.text("shw-tile-label"), month.text("shw-tile-when")], [[1284, 4], ["questions answered", "bin nights remembered"], ["in the last month", "since 18 December"]]);
  assert.equal(month.named("shw-tiles-2").length, 1);
  const live = drawn(85);
  assert.deepEqual([live.text("shw-board-name"), live.text("shw-dest"), live.text("shw-plat"), live.text("shw-status"), live.named("shw-late").length], [["Example Central"], ["Edinburgh", "Leeds"], ["Plat 4", ""], ["On time", "Cancelled"], 1]);
  const over = drawn(100);
  assert.deepEqual([over.text("shw-line"), over.text("shw-say-one")], [[overLine], ["“Show me the stars”", "“Show me how you work”"]]);
  assert.deepEqual(over.text("shw-part"), ["What I am", "How I was built", "What I'm for"]);
});

test("the stop before is drawn fading, hidden from a screen reader, then goes", () => {
  const changing = drawn(20.5);
  assert.deepEqual(changing.named("shw-scene").map((node) => [String(node.props.class).includes("shw-going"), node.props["aria-hidden"]]), [[true, "true"], [false, undefined]]);
  assert.equal(drawn(23).named("shw-scene").length, 1);
});

test("numbers count up to exactly what they should say, from wherever they were, and land at once with motion off", async () => {
  const { countTo, shownAt, stillNow } = /** @type {{ countTo: (element: unknown, to: number) => void, shownAt: (from: number, to: number, part: number) => number, stillNow: () => boolean }} */ (await bundled("wall-show-off-paint.ts"));
  assert.deepEqual([shownAt(0, 723, 0), shownAt(247, 723, 1), shownAt(247, 723, 1.4)], [0, 723, 723]);
  assert.ok(shownAt(0, 723, 0.5) > 361 && shownAt(0, 723, 0.5) < 723);
  /** @type {((at: number) => void)[]} */
  const frames = [];
  let low = false;
  let reduced = false;
  Object.assign(globalThis, { document: { body: { classList: { contains: () => low } } }, window: { matchMedia: () => ({ matches: reduced }) }, requestAnimationFrame: (/** @type {(at: number) => void} */ step) => frames.push(step), cancelAnimationFrame: (/** @type {number} */ id) => void (frames[id - 1] = () => {}) });
  const element = { textContent: "", isConnected: true };
  countTo(element, 1234);
  assert.equal(element.textContent, "0");
  for (let at = 0; frames.length > 0 && at < 5000; at += 100) frames.splice(0).forEach((step) => step(at));
  assert.equal(element.textContent, "1,234");
  countTo(element, 1234);
  assert.equal(frames.length, 0, "the same number again is left alone");
  for (const set of [() => (low = true), () => ((low = false), (reduced = true))]) {
    set();
    assert.equal(stillNow(), true);
    const still = { textContent: "", isConnected: true };
    countTo(still, 99);
    assert.deepEqual([still.textContent, frames.length], ["99", 0]);
  }
});

test("Show mum's own drawer draws it, so there's one tour on the wall", () => {
  const source = readFileSync(new URL("./src/wall-mum-view.tsx", import.meta.url), "utf8");
  assert.match(source, /render\("tour" in view \? <ShowOffScene view=\{view\} \/> : <ShowMumScene view=\{view\} \/>, box\);/);
});
