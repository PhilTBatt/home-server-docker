// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";
import { goodnightView } from "./wall-goodnight.js";

const now = Date.parse("2026-11-24T23:12:00.000Z");

/**
 * @param {Partial<import("./wall-goodnight.js").GoodnightPage>} fields
 * @returns {import("./wall-goodnight.js").GoodnightPage}
 */
function samplePage(fields = {}) {
  return {
    kind: "goodnight",
    at: "2026-11-24T23:12:00.000Z",
    guest: false,
    today: {
      date: "2026-11-24",
      weekday: "Tuesday",
      office: true,
      items: [
        { time: "07:14", title: "07:14 train", note: "3 min late", kind: "train", done: true },
        { time: "10:30", title: "Standup", note: "15 min", kind: "event", done: true },
        { time: "17:30", title: "Five-a-side", note: "1 hour", kind: "event", done: true },
        { time: "19:00", title: "Bins out", note: "Reminder, done", kind: "reminder", done: true },
      ],
      more: 1,
    },
    tomorrow: {
      date: "2026-11-25",
      weekday: "Wednesday",
      office: false,
      items: [
        { time: "08:15", title: "Call the vet", note: "Reminder", kind: "reminder", done: false },
        { time: "10:30", title: "Standup", note: "15 min", kind: "event", done: false },
      ],
      more: 0,
      afternoon: { items: [{ time: "14:00", title: "Planning", note: "1 hour", kind: "event", done: false }], more: 0, freeFrom: "15:00" },
      first: "08:15",
    },
    wake: "07:30",
    line: "Night. Tomorrow's a home day, nothing before 08:15.",
    sources: { calendar: "ok", office: "ok", reminders: "ok", trains: "ok" },
    ...fields,
  };
}

/**
 * @typedef {{ tag: string, props: Record<string, unknown>, text: string, children: Tree[] }} Tree
 * @typedef {{ type: unknown, props: Record<string, unknown> }} Node
 */

/** @returns {Promise<{ GoodnightScene: (props: { view: import("./wall-goodnight.js").GoodnightView }) => Node, drawGoodnight: unknown, forgetGoodnight: unknown }>} */
async function views() {
  const built = await build({ entryPoints: [new URL("./src/wall-goodnight-view.tsx", import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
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
 * @param {import("./wall-goodnight.js").GoodnightPage} page
 */
async function scene(page) {
  const { GoodnightScene } = await views();
  return tree(GoodnightScene({ view: goodnightView(page, now) }));
}

test("the views file draws and forgets the page, as the wall's guard expects", async () => {
  const loaded = await views();
  assert.equal(typeof loaded.drawGoodnight, "function");
  assert.equal(typeof loaded.forgetGoodnight, "function");
});

test("the page shows what was said, the time under the moon, the line, both tides' heads and every card with its words", async () => {
  const drawn = await scene(samplePage());
  assert.equal(withClass(drawn, "gn-said")[0].text, "\u201cGoodnight\u201d");
  assert.equal(withClass(drawn, "gn-clock")[0].text, "23:12");
  assert.equal(withClass(drawn, "gn-night")[0].text, "Tuesday night · sleep well");
  assert.equal(withClass(drawn, "gn-line")[0].text, samplePage().line);
  assert.deepEqual(withClass(drawn, "gn-kicker").map((one) => one.text), ["Today's tide, going out", "Tomorrow's tide, coming in"]);
  assert.deepEqual(withClass(drawn, "gn-day").map((one) => one.text), ["Tuesday · office day · 1 more", "Wednesday · home day"]);
  assert.deepEqual(withClass(drawn, "gn-card-title").map((one) => one.text), ["07:14 train", "10:30 Standup", "17:30 Five-a-side", "19:00 Bins out", "08:15 Call the vet", "10:30 Standup", "Afternoon"]);
  assert.deepEqual(withClass(drawn, "gn-card-line").map((one) => one.text), ["3 min late", "15 min · done", "1 hour · done", "Reminder, done", "Reminder", "15 min", "14:00 Planning · 1 hour", "Free after 15:00"]);
  assert.equal(withClass(drawn, "gn-today").length, 4);
  assert.equal(withClass(drawn, "gn-tomorrow").length, 3);
  assert.equal(withClass(drawn, "gn-done").length, 4);
  assert.equal(withClass(drawn, "gn-wake-time")[0].text, "07:30");
  assert.equal(withClass(drawn, "gn-wake-kicker")[0].text, "Bedtime ends");
  assert.equal(withClass(drawn, "gn-tether").length, 7);
  assert.equal(withClass(drawn, "gn-buoy").length, 7);
  assert.equal(all(drawn).filter((node) => node.props.role === "img").length, 3, "the moon, the lamp and Jarvis are named for a screen reader");
});

test("the moving layers drawn are the ones the view counts, and fewer without the lamp", async () => {
  const drawn = await scene(samplePage());
  assert.equal(withClass(drawn, "gn-move").length, goodnightView(samplePage(), now).moving);
  const noLamp = await scene(samplePage({ wake: null }));
  assert.equal(withClass(noLamp, "gn-move").length, goodnightView(samplePage({ wake: null }), now).moving);
  assert.equal(withClass(noLamp, "gn-lamp").length, 0);
});

test("in guest mode there are no cards, no tethers, no lamp and no private words", async () => {
  const page = samplePage({ guest: true, line: "Goodnight. Sleep well.", today: { ...samplePage().today, more: 0, office: null }, tomorrow: { ...samplePage().tomorrow, office: null, first: null } });
  const drawn = await scene(page);
  assert.equal(withClass(drawn, "gn-card").length, 0);
  assert.equal(withClass(drawn, "gn-tether").length, 0);
  assert.equal(withClass(drawn, "gn-lamp").length, 0);
  assert.equal(withClass(drawn, "gn-guest").length, 1);
  const text = all(drawn).map((node) => node.text).join(" ");
  for (const words of ["Standup", "Bins", "vet", "office day", "home day", "07:30"]) assert.ok(!text.includes(words), words);
  assert.deepEqual(withClass(drawn, "gn-day").map((one) => one.text), ["Tuesday · Private while guests are here", "Wednesday"]);
});

test("every style is an object of pixel strings, never a string, and words go in only as text", async () => {
  const page = samplePage();
  const drawn = all(await scene({ ...page, today: { ...page.today, items: [{ ...page.today.items[0], title: "<b>x</b>" }] } }));
  for (const node of drawn) {
    assert.ok(!("dangerouslySetInnerHTML" in node.props), node.tag);
    assert.ok(!("className" in node.props), node.tag);
    if (node.props.style === undefined) continue;
    assert.equal(typeof node.props.style, "object", node.tag);
    for (const value of Object.values(/** @type {Record<string, unknown>} */ (node.props.style))) assert.match(String(value), /^-?\d+(?:\.\d+)?px$/);
  }
  assert.ok(drawn.some((node) => node.text === "<b>x</b>"), "a title is text");
});
