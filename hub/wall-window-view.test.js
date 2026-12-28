// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";
import { footprints, windowView } from "./wall-window.js";


const ids = Object.keys(footprints);
const districtOf = (/** @type {string} */ id) => (["caddy", "adguard", "api", "mcp", "homepage"].includes(id) ? "civic" : ["openwakeword", "ears", "whisper", "jarvis", "kokoro", "piper", "speech"].includes(id) ? "voice" : ["beszel-agent", "kuma", "beszel"].includes(id) ? "watch" : "media");

/**
 * @param {Partial<import("./wall-window.js").WindowPage>} fields
 * @returns {import("./wall-window.js").WindowPage}
 */
function samplePage(fields = {}) {
  return {
    kind: "window",
    at: "2026-12-01T21:40:00.000Z",
    clock: "21:40",
    day: "Tue",
    dark: "night",
    sunset: "15:39",
    moon: { az: 230, alt: 32, lit: 0.78, phase: "waxing gibbous", direction: "south-west", up: true, rises: null, sets: "2026-12-02T03:00:00.000Z" },
    planets: [{ name: "Jupiter", az: 140, alt: 38, mag: -2.5, direction: "south-east", up: true }],
    stars: [
      [120, 30, 0.1, 4],
      [150, 50, 1.6, 2],
      [200, 20, 2.4, 1],
      [250, 60, 3.9, 3],
      [100, 10, 4.4, 0],
    ],
    lines: [[120, 30, 150, 50]],
    buildings: ids.map((id) => ({ id, district: districtOf(id), state: "up", cpu: 30 })),
    up: 22,
    watched: true,
    weather: { temp: 5, sky: "clear", coldest: 3, frost: false, credit: "Weather data by Open-Meteo.com" },
    planes: null,
    credit: "Sky worked out on the hub \u00b7 stars: Yale Bright Star Catalogue \u00b7 lines: d3-celestial",
    ...fields,
  };
}

/**
 * @typedef {{ tag: string, props: Record<string, unknown>, text: string, children: Tree[] }} Tree
 * @typedef {{ type: unknown, props: Record<string, unknown> }} Node
 */

/** @returns {Promise<{ CityWindowScene: (props: { view: import("./wall-window.js").WindowView }) => Node, drawWindow: unknown, forgetWindow: unknown }>} */
async function views() {
  const built = await build({ entryPoints: [new URL("./src/wall-window-view.tsx", import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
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
 * @param {import("./wall-window.js").WindowPage} page
 */
async function scene(page) {
  const { CityWindowScene } = await views();
  return tree(CityWindowScene({ view: windowView(page) }));
}

test("the views file draws and forgets the window, as the wall's guard expects", async () => {
  const loaded = await views();
  assert.equal(typeof loaded.drawWindow, "function");
  assert.equal(typeof loaded.forgetWindow, "function");
});

test("the window shows the time, the city's 22 buildings with their names, tonight's sky and the strip under it", async () => {
  const drawn = await scene(samplePage());
  assert.equal(withClass(drawn, "cw-clock")[0].text, "Tue \u00b7 21:40");
  assert.equal(withClass(drawn, "cw-title")[0].text, "The window over the city");
  assert.equal(withClass(drawn, "cw-building").length, 22);
  assert.deepEqual(withClass(drawn, "cw-label-name").map((one) => one.text).sort(), samplePage().buildings.map((one) => one.id).sort());
  assert.equal(withClass(drawn, "cw-stars")[0].children.length, 5);
  assert.equal(withClass(drawn, "cw-moon").length, 1);
  assert.deepEqual(withClass(drawn, "cw-sky-name").map((one) => one.text), ["Jupiter"]);
  assert.deepEqual(withClass(drawn, "cw-tonight-part").map((one) => one.text), ["5\u00b0", "clear", "all 22 up"]);
  assert.deepEqual(withClass(drawn, "cw-district").map((one) => `${one.text}${one.children[0].text}`), ["Civic centre \u00b7 5", "Voice quarter \u00b7 7", "Media district \u00b7 7", "Watchtowers \u00b7 3"]);
  assert.equal(withClass(drawn, "cw-credit")[0].text, `${samplePage().credit} \u00b7 Weather data by Open-Meteo.com`);
});

test("frost shows on the roofs, the towers' lanterns and the glass only when it's near freezing, with no ivy or moss", async () => {
  const warm = await scene(samplePage());
  assert.equal(withClass(warm, "cw-rime").length, 0);
  assert.equal(withClass(warm, "cw-frosted").length, 0);
  assert.equal(withClass(warm, "cw-frosty").length, 0);
  const cold = await scene(samplePage({ weather: { temp: 0, sky: "clear", coldest: -3, frost: true, credit: "Weather data by Open-Meteo.com" } }));
  assert.equal(withClass(cold, "cw-rime").length, 4, "four frosted corners of the glass");
  assert.equal(withClass(cold, "cw-frosted").length, 20, "18 roofs and two lanterns");
  assert.equal(withClass(cold, "cw-rime-line").length, 2, "the gate and the shield");
  assert.equal(withClass(cold, "cw-frosty").length, 1);
  assert.equal(withClass(cold, "cw-frost-line")[0].text, "Frost tonight \u00b7 down to \u22123\u00b0");
  assert.equal(withClass(warm, "cw-frost-line").length, 0);
  assert.ok(!JSON.stringify(cold).includes("ivy") && !JSON.stringify(cold).includes("moss"));
});

test("planes have a slot, empty until their source sends them", async () => {
  assert.equal(withClass(await scene(samplePage()), "cw-plane").length, 0);
  const flying = await scene(samplePage({ planes: [{ az: 180, alt: 37.5, label: "Flight 1347" }] }));
  const plane = withClass(flying, "cw-plane");
  assert.equal(plane.length, 1);
  assert.deepEqual(plane[0].props.style, { left: "600px", top: "198px" });
  assert.equal(withClass(flying, "cw-plane-label")[0].text, "Flight 1347");
});

test("a building that needs a look is marked and says so, and the moving layers follow what's up", async () => {
  const page = samplePage();
  const buildings = page.buildings.map((one) => (one.id === "jarvis" || one.id === "kuma" ? { ...one, state: "problem" } : one));
  const drawn = await scene({ ...page, buildings, up: 20 });
  assert.equal(withClass(drawn, "cw-s-problem").length, 4, "two buildings and their two labels");
  assert.deepEqual(withClass(drawn, "cw-label-sub").map((one) => one.text), ["needs a look", "needs a look"]);
  assert.equal(withClass(drawn, "cw-orb").length, 0, "no glowing ring over a Jarvis that's down");
  const crowd = await scene({ ...page, buildings: buildings.map((one) => ({ ...one, state: "problem" })), up: 0 });
  assert.ok(withClass(crowd, "cw-leads")[0].children.length > 0, "a name pushed up has a line to its building");
  assert.equal(withClass(drawn, "cw-beam").length, 1);
});

test("every style is an object of pixel strings, never a string, and words go in only as text", async () => {
  const drawn = all(await scene(samplePage({ planes: [{ az: 180, alt: 20, label: "<b>x</b>" }] })));
  for (const node of drawn) {
    assert.ok(!("dangerouslySetInnerHTML" in node.props), node.tag);
    assert.ok(!("className" in node.props), node.tag);
    if (node.props.style === undefined) continue;
    assert.equal(typeof node.props.style, "object", node.tag);
    for (const value of Object.values(/** @type {Record<string, unknown>} */ (node.props.style))) assert.match(String(value), /^-?\d+(?:\.\d+)?px$/);
  }
  assert.ok(drawn.some((node) => node.text === "<b>x</b>"), "a label is text");
});

test("in daylight the sky is drawn empty, with the words saying so", async () => {
  const drawn = await scene(samplePage({ dark: "day" }));
  assert.equal(withClass(drawn, "cw-stars")[0].children.length, 0);
  assert.equal(withClass(drawn, "cw-twinkle").length, 0);
  assert.equal(withClass(drawn, "cw-day").length, 1);
  assert.match(withClass(drawn, "cw-sub")[0].text, /^daylight/);
  assert.equal(withClass(drawn, "cw-tonight-kicker")[0].text, "Now", "what's under the window is now's, whatever the hour");
});
