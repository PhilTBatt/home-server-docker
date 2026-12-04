// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";
import { trainRunView } from "./wall-trainrun.js";

/**
 * @param {string} name
 * @param {Partial<import("./wall-trainrun.js").PageStop>} [fields]
 * @returns {import("./wall-trainrun.js").PageStop}
 */
function stop(name, fields = {}) {
  return { name, arrive: "08:40", depart: "08:41", expected: "08:41", late: 0, actual: false, platform: "1", confirmed: false, changed: false, usual: null, cancelled: false, asked: null, ...fields };
}

/**
 * @param {Partial<import("./wall-trainrun.js").TrainRunPage>} [fields]
 * @returns {import("./wall-trainrun.js").TrainRunPage}
 */
function samplePage(fields = {}) {
  return {
    kind: "trainrun",
    state: "ok",
    why: null,
    standIn: true,
    train: { headcode: "2A57", departs: "08:33", from: "Alpha Central", to: "Echo Bridge", destination: "Hotel Halt", cancelled: false, late: 1 },
    stops: [
      stop("Alpha Central", { arrive: null, depart: "08:33", expected: "08:34", late: 1, actual: true, confirmed: true, asked: "from" }),
      stop("Bravo Junction", { arrive: "08:42", depart: "08:43", expected: "08:44", late: 1, actual: true, platform: "2", confirmed: true }),
      stop("Charlie Parkway", { arrive: "08:50", depart: "08:51", expected: "08:52", late: 1 }),
      stop("Delta Road", { arrive: "08:57", depart: "08:58", expected: "08:59", late: 1, usual: "2" }),
      stop("Echo Bridge", { arrive: "09:06", depart: "09:07", expected: "09:07", late: 1, platform: "3", asked: "to" }),
      stop("Hotel Halt", { arrive: "09:14", depart: null, expected: null, late: null, cancelled: true }),
    ],
    where: { kind: "between", stop: 1, next: 2, fraction: 0.5, reported: true, words: "Between Bravo Junction and Charlie Parkway" },
    weather: { text: "Raining when you get in at 09:07, 7°C", note: "From home's forecast: the hub doesn't know where stations are yet", wet: true, credit: "Weather data by Open-Meteo.com" },
    reasons: 1,
    credit: "Made-up trains from the hub's stand-in for Realtime Trains",
    ...fields,
  };
}

/**
 * @typedef {{ tag: string, props: Record<string, unknown>, text: string, children: Tree[] }} Tree
 * @typedef {{ type: unknown, props: Record<string, unknown> }} Node
 */

/** @returns {Promise<{ TrainRunScene: (props: { view: import("./wall-trainrun.js").TrainRunView }) => Node, drawTrainRun: unknown, forgetTrainRun: unknown }>} */
async function views() {
  const built = await build({ entryPoints: [new URL("./src/wall-trainrun-view.tsx", import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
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
 * @param {import("./wall-trainrun.js").TrainRunPage} page
 */
async function scene(page) {
  const { TrainRunScene } = await views();
  return tree(TrainRunScene({ view: trainRunView(page) }));
}

test("the views file draws and forgets the page, as the wall's guard expects", async () => {
  const loaded = await views();
  assert.equal(typeof loaded.drawTrainRun, "function");
  assert.equal(typeof loaded.forgetTrainRun, "function");
});

test("the page draws the train, a row a stop with its times and platform, the line, the dot where it is, the three boxes and the credits", async () => {
  const drawn = await scene(samplePage());
  assert.equal(withClass(drawn, "tx-kicker")[0].text, "The 08:33 from Alpha Central");
  assert.equal(withClass(drawn, "tx-title")[0].text, "to Hotel Halt");
  assert.deepEqual(withClass(drawn, "tx-chip").map((one) => one.text), ["2A57", "1 min late", "1 reason given", "Stand-in trains"]);
  assert.deepEqual(withClass(drawn, "tx-name").map((one) => one.text), ["Alpha Central", "Bravo Junction", "Charlie Parkway", "Delta Road", "Echo Bridge", "Hotel Halt"]);
  assert.deepEqual(withClass(drawn, "tx-expected").map((one) => one.text), ["08:34", "08:44", "08:52", "08:59", "09:07", "cancelled"]);
  assert.deepEqual(withClass(drawn, "tx-platform-note").map((one) => one.text), ["not yet confirmed", "usually 2", "not yet confirmed", "not yet confirmed"]);
  assert.equal(withClass(drawn, "tx-past").length, 2);
  assert.deepEqual(withClass(drawn, "tx-asked").map((one) => withClass([one], "tx-name")[0].text), ["Alpha Central", "Echo Bridge"]);
  assert.equal(withClass(drawn, "tx-cancelled").length, 1);
  assert.equal(withClass(drawn, "tx-line").length, 1);
  const dot = withClass(drawn, "tx-dot");
  assert.equal(dot.length, 1, "one dot, the one moving layer");
  assert.deepEqual(dot[0].props.style, { top: `${trainRunView(samplePage()).dot?.y}px` });
  assert.deepEqual(withClass(drawn, "tx-box-kicker").map((one) => one.text), ["Where it is", "Platform", "When you get in"]);
  assert.deepEqual(withClass(drawn, "tx-box-big").map((one) => one.text), ["1", "09:07"]);
  assert.equal(withClass(drawn, "tx-wet")[0].text, "Raining when you get in at 09:07, 7°C");
  assert.deepEqual(withClass(drawn, "tx-credit").map((one) => one.text), ["Made-up trains from the hub's stand-in for Realtime Trains", "Weather data by Open-Meteo.com"]);
  assert.equal(withClass(drawn, "tx-more").length, 0);
});

test("with nothing asked the page draws only its hint and no list, and a long run says how many stops are below", async () => {
  const none = await scene(samplePage({ state: "none", train: null, stops: [], where: null, weather: null, reasons: 0, credit: null }));
  assert.match(withClass(none, "tx-hint")[0].text, /show me the 08:33 from/);
  assert.equal(withClass(none, "tx-row").length, 0);
  assert.equal(withClass(none, "tx-dot").length, 0);
  const stops = Array.from({ length: 20 }, (_, i) => ({ ...samplePage().stops[2], name: `Stop ${i}`, asked: /** @type {null} */ (null) }));
  const long = await scene(samplePage({ stops, where: { kind: "waiting", stop: 0, next: null, fraction: 0, reported: false, words: "Not left Stop 0 yet" } }));
  assert.equal(withClass(long, "tx-row").length, 12);
  assert.equal(withClass(long, "tx-more")[0].text, "8 more stops below");
});

test("every style is an object of pixel strings, never a string, and words go in only as text", async () => {
  const page = samplePage();
  const drawn = all(await scene({ ...page, stops: page.stops.map((one, i) => (i === 0 ? { ...one, name: "<b>x</b>" } : one)) }));
  assert.ok(withClass(drawn, "tx-name").some((one) => one.text === "<b>x</b>"));
  for (const node of drawn) {
    assert.ok(!("dangerouslySetInnerHTML" in node.props), node.tag);
    assert.ok(!("className" in node.props), node.tag);
    if (node.props.style === undefined) continue;
    assert.equal(typeof node.props.style, "object", node.tag);
    for (const value of Object.values(/** @type {Record<string, unknown>} */ (node.props.style))) assert.match(String(value), /^-?\d+(?:\.\d+)?px$/);
  }
});
