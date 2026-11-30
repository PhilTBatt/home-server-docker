// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";
import { cityView } from "./wall-city.js";

/**
 * @typedef {{ tag: string, class: string, label?: string, hidden?: string, style?: Record<string, string>, text?: string, children?: Tree[] }} Tree
 * @typedef {{ type: unknown, props: Record<string, unknown> }} Node
 */

/** @returns {Promise<{ CityScene: (props: { view: import("./wall-city.js").CityView }) => Node, drawCity: unknown, forgetCity: unknown }>} */
async function views() {
  const built = await build({ entryPoints: [new URL("./src/wall-city-view.tsx", import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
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
  if (typeof one.props.style === "object" && one.props.style !== null) out.style = /** @type {Record<string, string>} */ (one.props.style);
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

const ids = ["caddy", "api", "homepage", "mcp", "adguard", "jarvis", "kokoro", "piper", "ears", "whisper", "openwakeword", "jellyfin", "seerr", "qbittorrent", "sonarr", "radarr", "prowlarr", "byparr", "kuma", "beszel", "beszel-agent", "rail data", "eBay"];

/**
 * @param {Record<string, string>} states
 * @returns {import("./wall-city.js").CityMap}
 */
function map(states = {}) {
  return {
    kind: "server",
    host: "your-server",
    nodes: ids.map((id) => ({ id, group: "front", x: 10, y: 10, size: 10, fx: "plain", side: "right", note: "", state: states[id] ?? "ok" })),
    links: [{ from: "jarvis", to: "kokoro", packets: true, outside: false }, { from: "ears", to: "whisper", packets: true, outside: false }, { from: "sonarr", to: "prowlarr", packets: false, outside: false }],
    chips: [{ text: "<b>Everything</b> looks fine.", tone: "good" }],
    watched: 21,
    city: { use: ids.map((id) => ({ id, mb: 200, cpu: 20 })), disk: 61 },
  };
}

const animated = (/** @type {Tree} */ one) => /(^| )(cy-orb|cy-beam|cy-packet|cy-car|cy-sign|cy-beacon)( |$)/.test(one.class) && !/cy-s-off/.test(one.class) || /(^| )cy-marquee cy-open/.test(one.class);

test("the city draws every building, label and sign from the view, with positions in px and the page's words as text", async () => {
  const { CityScene } = await views();
  const view = cityView(map({ seerr: "problem", radarr: "warn" }), { speaking: false, standby: false });
  const all = flat(tree(CityScene({ view })));
  const of = (/** @type {string} */ name) => all.filter((one) => one.class.split(" ").includes(name));
  assert.equal(all[0].class, "cy-scene");
  assert.equal(of("cy-building").length, 22, "twenty buildings and the gate's two pillars");
  assert.equal(of("cy-label").length, 19);
  assert.deepEqual(of("cy-sign").map((one) => one.text), ["Problem", "Back in a moment"]);
  assert.equal(of("cy-headline")[0].text, view.headline);
  assert.equal(of("cy-chip")[0].text, "<b>Everything</b> looks fine.", "words go in as text");
  assert.ok(of("cy-boat").every((one) => typeof one.label === "string"));
  for (const one of all) {
    if (one.style === undefined) continue;
    assert.equal(typeof one.style, "object", "the style prop only ever as an object");
    for (const key of ["left", "top", "width", "height"]) if (key in one.style) assert.match(String(one.style[key]), /^-?\d+(\.\d+)?px$/, `${one.class} ${key}`);
  }
});

test("the moving layers on the page are exactly the ones the view counts", async () => {
  const { CityScene } = await views();
  for (const [states, speaking] of /** @type {[Record<string, string>, boolean][]} */ ([[{}, false], [{}, true], [{ seerr: "problem", jellyfin: "off", kuma: "warn" }, false], [{ jarvis: "off", caddy: "problem" }, true]])) {
    const view = cityView(map(states), { speaking, standby: false });
    const moving = flat(tree(CityScene({ view }))).filter(animated).length;
    assert.equal(moving, view.moving, JSON.stringify(states));
  }
});

test("the speaking city dims the Voice quarter, and standby draws only the sleeping city", async () => {
  const { CityScene } = await views();
  assert.equal(flat(tree(CityScene({ view: cityView(map(), { speaking: true, standby: false }) })))[0].class, "cy-scene cy-speaking");
  const asleep = flat(tree(CityScene({ view: cityView(null, { speaking: false, standby: true }) })));
  assert.equal(asleep[0].class, "cy-scene cy-asleep");
  assert.equal(asleep.filter((one) => one.text !== undefined).length, 0, "no words at all on standby");
  assert.equal(asleep.filter(animated).length, 0);
  const css = readFileSync(new URL("./wall-city.css", import.meta.url), "utf8");
  assert.match(css, /\.cy-speaking \.cy-l-voice:not\(\.cy-b-kokoro\) \{\n  opacity: 0\.35;/);
  assert.match(css, /\.cy-standby \.cy-scene \{\n  opacity: 0\.32;/);
});

test("the view file exports its draw and forget functions and never writes markup", async () => {
  const { drawCity, forgetCity } = await views();
  assert.equal(typeof drawCity, "function");
  assert.equal(typeof forgetCity, "function");
  const source = readFileSync(new URL("./src/wall-city-view.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(source, /dangerouslySetInnerHTML|innerHTML|eval\(|new Function|className/);
  assert.doesNotMatch(source, /style="/);
});
