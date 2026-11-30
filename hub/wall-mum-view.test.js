// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";
import { guestBadge, handOverLine, mumView } from "./wall-mum.js";

/**
 * @param {Partial<import("./wall-mum.js").MumPage>} fields
 * @returns {import("./wall-mum.js").MumPage}
 */
function samplePage(fields = {}) {
  return {
    kind: "mum",
    stops: [
      { id: "hello", from: 0, to: 8, title: "Hello", line: "Hello! I'm Jarvis. I was built right here at home. Want to see what I can do?", big: null, small: null, dots: 0 },
      { id: "weather", from: 8, to: 18, title: "The weather", line: "5 degrees outside, and raining. Rain is likely from 11:00.", big: "5°", small: "outside now", dots: 0 },
      { id: "house", from: 18, to: 30, title: "The house", line: "Every light is a thing on the home network.", big: "23", small: "things on the network now", dots: 16 },
      { id: "server", from: 30, to: 42, title: "The server", line: "This is my home. 12 helpers orbit it.", big: "12", small: "helpers running", dots: 12 },
      { id: "music", from: 42, to: 52, title: "The music", line: "I can play music on the speakers here, any song you like.", big: null, small: null, dots: 0 },
      { id: "fact", from: 52, to: 60, title: "A fun fact", line: "This house blocked 1,284 ads and trackers in the last day.", big: "1,284", small: "ads and trackers blocked", dots: 0 },
    ],
    seconds: 60,
    say: ["show me the weather", "show me every device", "show me the server"],
    credit: "Weather data by Open-Meteo.com",
    ...fields,
  };
}

/**
 * @typedef {{ tag: string, props: Record<string, unknown>, text: string, children: Tree[] }} Tree
 * @typedef {{ type: unknown, props: Record<string, unknown> }} Node
 */

/** @returns {Promise<{ ShowMumScene: (props: { view: import("./wall-mum.js").MumView }) => Node, drawMum: unknown, forgetMum: unknown }>} */
async function views() {
  const built = await build({ entryPoints: [new URL("./src/wall-mum-view.tsx", import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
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

/**
 * @param {Tree[]} nodes
 * @param {string} name
 * @returns {Tree[]}
 */
function withClass(nodes, name) {
  return all(nodes).filter((node) => String(node.props.class ?? "").split(" ").includes(name));
}

/**
 * @param {import("./wall-mum.js").MumPage} page
 * @param {number} seconds
 */
async function scene(page, seconds) {
  const { ShowMumScene } = await views();
  return tree(ShowMumScene({ view: mumView(page, seconds * 1000) }));
}

test("the views file draws and forgets the tour, as the wall's guard expects", async () => {
  const loaded = await views();
  assert.equal(typeof loaded.drawMum, "function");
  assert.equal(typeof loaded.forgetMum, "function");
});

test("the tour shows what was said, the guest-safe badge, the stop that's on, the strip of stops and the things to say", async () => {
  const drawn = await scene(samplePage(), 0);
  assert.equal(withClass(drawn, "sm-said")[0].text, "“Show mum what you can do”");
  assert.equal(withClass(drawn, "sm-badge-title")[0].text, "Guest-safe");
  assert.equal(withClass(drawn, "sm-badge-sub")[0].text, guestBadge);
  assert.equal(withClass(drawn, "sm-kicker")[0].text, "Hello");
  assert.equal(withClass(drawn, "sm-line")[0].text, samplePage().stops[0].line);
  assert.equal(withClass(drawn, "sm-breathe").length, 1, "Jarvis breathes while he says hello");
  assert.deepEqual(withClass(drawn, "sm-chip-title").map((one) => one.text), ["Hello", "The weather", "The house", "The server", "The music", "A fun fact"]);
  assert.equal(withClass(drawn, "sm-now").length, 1);
  assert.deepEqual(withClass(drawn, "sm-say-one").map((one) => one.text), ["“Show me the weather”", "“Show me every device”", "“Show me the server”", "“Back” to stop"]);
  assert.equal(withClass(drawn, "sm-total")[0].text, "A 1:00 tour");
  assert.equal(withClass(drawn, "sm-credit")[0].text, "Weather data by Open-Meteo.com");
});

test("each stop draws its own glance, with only one moving at a time", async () => {
  const weather = await scene(samplePage(), 10);
  assert.equal(withClass(weather, "sm-big")[0].text, "5°");
  assert.equal(withClass(weather, "sm-pic-small")[0].text, "outside now");
  const house = await scene(samplePage(), 20);
  assert.equal(withClass(house, "sm-twinkle").length, 16);
  assert.equal(withClass(house, "sm-pic-count")[0].text, "23");
  assert.equal(withClass(house, "sm-pic-small")[0].text, "things on the network now");
  const server = await scene(samplePage(), 35);
  assert.equal(withClass(server, "sm-spin-slow").length, 1);
  assert.equal(withClass(server, "sm-dot").length, 12);
  assert.equal(withClass(server, "sm-twinkle").length, 0);
  const music = await scene(samplePage(), 45);
  assert.equal(withClass(music, "sm-spin").length, 1);
  const fact = await scene(samplePage(), 55);
  assert.equal(withClass(fact, "sm-big")[0].text, "1,284");
  for (const drawn of [weather, house, server, music, fact]) assert.equal(withClass(drawn, "sm-breathe").length + withClass(drawn, "sm-spin").length + withClass(drawn, "sm-spin-slow").length + (withClass(drawn, "sm-twinkle").length > 0 ? 1 : 0), drawn === weather || drawn === fact ? 0 : 1);
});

test("at the end it hands over to them", async () => {
  const drawn = await scene(samplePage(), 70);
  assert.equal(withClass(drawn, "sm-done").length, 1);
  assert.equal(withClass(drawn, "sm-kicker")[0].text, "Over to you");
  assert.equal(withClass(drawn, "sm-line")[0].text, handOverLine);
  assert.equal(withClass(drawn, "sm-now").length, 0);
  assert.equal(withClass(drawn, "sm-past").length, 6);
});

test("every style is an object of pixel or second strings, never a string, and words go in only as text", async () => {
  const page = samplePage();
  const drawn = all(await scene({ ...page, stops: page.stops.map((one, i) => (i === 0 ? { ...one, line: "<b>x</b>" } : one)) }, 0)).concat(all(await scene(page, 20)));
  for (const node of drawn) {
    assert.ok(!("dangerouslySetInnerHTML" in node.props), node.tag);
    assert.ok(!("className" in node.props), node.tag);
    if (node.props.style === undefined) continue;
    assert.equal(typeof node.props.style, "object", node.tag);
    for (const value of Object.values(/** @type {Record<string, unknown>} */ (node.props.style))) assert.match(String(value), /^-?\d+(?:\.\d+)?(?:px|s)$/);
  }
  assert.ok(drawn.some((node) => node.text === "<b>x</b>"), "a line is text");
});
