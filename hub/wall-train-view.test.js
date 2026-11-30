// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";
import { leavePageView, trainPageView } from "./wall-train.js";

/**
 * @typedef {{ tag: string, class: string, label?: string, hidden?: string, style?: Record<string, string>, text?: string, children?: Tree[] }} Tree
 * @typedef {{ type: unknown, props: Record<string, unknown> }} Node
 * @typedef {{ LeavePage: (props: { view: import("./wall-train.js").LeavePageView }) => Node, TrainPage: (props: { view: import("./wall-train.js").TrainPageView, by: string }) => Node, TrainRow: (props: { row: import("./wall-train.js").RowView }) => Node, drawLeave: unknown, forgetLeave: unknown, drawTrains: unknown, forgetTrains: unknown }} Views
 */

/** @returns {Promise<Views>} */
async function views() {
  const built = await build({ entryPoints: [new URL("./src/wall-train-view.tsx", import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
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
  if (one.props.style !== undefined) out.style = /** @type {Record<string, string>} */ (one.props.style);
  if (children.length === 1 && children[0].tag === "#text") out.text = children[0].text;
  else if (children.length > 0) out.children = children;
  return [out];
}

/**
 * @param {Tree[]} trees
 * @returns {Tree[]}
 */
function all(trees) {
  return trees.flatMap((one) => [one, ...all(one.children ?? [])]);
}

/**
 * @param {Tree} one
 * @returns {string}
 */
function words(one) {
  return (one.text ?? "") + (one.children ?? []).map(words).join("");
}

const change = { arrives: "07:24", leaves: "07:33", expected: "On time", platform: "15", minutes: 9, bus: false, platformWas: null, arrivesWas: null };
/**
 * @param {string} leaves
 * @param {Partial<import("./wall-train.js").TrainRowMore>} [more]
 * @returns {import("./wall-train.js").TrainRowMore}
 */
const row = (leaves, more = {}) => ({ leaves, expected: "On time", late: false, cancelled: false, bus: false, platform: "1", destination: null, arrives: "08:21", arrivesExpected: "On time", change, tight: false, platformWas: null, changeWas: null, tightChange: null, fallback: { ...change, leaves: "07:51", platform: "16", minutes: 27, reaches: "08:44" }, ...more });
/** @type {import("./wall-train.js").TrainDetailsMore} */
const details = { kind: "trains", from: "Northgate", via: "Midtown", to: "Southfield", updates: 0, walk: 4, rows: [row("07:14", { platform: "2", platformWas: "1", change: { ...change, minutes: 4, platformWas: "12" } }), row("07:29", { expected: "07:31" }), row("07:44", { cancelled: true, expected: "Cancelled", change: null })] };
const leave = { kind: /** @type {const} */ ("leave"), usual: "07:14", train: "07:14", expected: "07:20", late: 6, platform: "2", leaveAt: "07:04", plannedLeaveAt: "06:58", lastCall: "07:08", due: "2026-12-01T07:04:00.000Z", walk: 12, spare: 4, usualCancelled: false, board: /** @type {const} */ ("live") };

test("the views file exports the four drawing functions the wall's guard asks for", async () => {
  const loaded = await views();
  for (const name of ["drawLeave", "forgetLeave", "drawTrains", "forgetTrains"]) assert.equal(typeof loaded[/** @type {"drawLeave"} */ (name)], "function", name);
});

test("the trains page draws every row with its change at the board's station, the moves, the tight badge and an empty tram slot", async () => {
  const { TrainPage } = await views();
  const view = trainPageView(details, { checkedAt: "07:21", focus: "07:14", guest: false });
  const drawn = all(tree(TrainPage({ view, by: "You asked" })));
  const rows = drawn.filter((one) => one.class.startsWith("tn-row "));
  assert.equal(rows.length, 3);
  assert.deepEqual(rows.map((one) => one.class), ["tn-row t-good tn-focus", "tn-row t-warm", "tn-row t-warm"]);
  assert.deepEqual(rows.map((one) => words(one)), [
    "07:14On timePlatform 2was 108:21Tight · 4 minChange at Midtown: 07:24 to 07:33, platform 15 (4 min)was platform 12",
    "07:2907:312 min latePlatform 108:21OK · 9 minChange at Midtown: 07:24 to 07:33, platform 15 (9 min)",
    "07:44CancelledPlatform 108:21",
  ]);
  assert.equal(drawn.filter((one) => one.class === "tn-tram").length, 0, "the tram slot stays empty until trams come");
  assert.deepEqual(drawn.filter((one) => one.class.startsWith("tn-badge s-")).map((one) => one.text), ["Tight · 4 min", "Tight · 4 min", "OK · 9 min", "OK", "Tight", "Short"]);
  const journey = drawn.find((one) => one.class.startsWith("tn-journey"));
  assert.equal(journey?.class, "tn-journey tn-risk");
  assert.deepEqual(drawn.filter((one) => one.class === "tn-stop-name").map((one) => one.text), ["Northgate", "Midtown · change trains", "Southfield"]);
  assert.deepEqual(drawn.find((one) => one.class === "tn-bar-fill s-tight")?.style, { width: "26.7%" });
  assert.deepEqual(drawn.find((one) => one.class === "tn-bar-mark")?.style, { left: "26.7%" });
  assert.equal(drawn.find((one) => one.class === "tn-fallback") === undefined ? "" : words(/** @type {Tree} */ (drawn.find((one) => one.class === "tn-fallback"))), "07:51platform 16arrive 08:44");
});

test("with a tram for a row, it takes the row's own slot", async () => {
  const { TrainRow } = await views();
  const view = trainPageView(details, { checkedAt: "", focus: null, guest: false });
  const drawn = all(tree(TrainRow({ row: { ...view.rows[0], tram: "Tram 07:40 · 8 min walk" } })));
  assert.deepEqual(drawn.filter((one) => one.class === "tn-tram").map((one) => one.text), ["Tram 07:40 · 8 min walk"]);
});

test("the leave page draws sixty ticks, lights what's left, puts the head where the time is, and adds the late card", async () => {
  const { LeavePage } = await views();
  const view = leavePageView(leave, details, { now: Date.parse("2026-12-01T06:59:00Z"), clock: "06:59" });
  const drawn = all(tree(LeavePage({ view })));
  const ticks = drawn.filter((one) => one.class.startsWith("ln-tick"));
  assert.equal(ticks.length, 60);
  assert.equal(ticks.filter((one) => one.class.includes("ln-lit")).length, view.ring.lit);
  assert.equal(view.ring.lit, 15);
  assert.ok(ticks.slice(45).every((one) => one.class.includes("ln-lit")) && ticks.slice(0, 45).every((one) => !one.class.includes("ln-lit")));
  assert.deepEqual(drawn.find((one) => one.class === "ln-arm ln-head-arm")?.style, { transform: "rotate(270deg)" });
  assert.equal(drawn.find((one) => one.class === "ln-big")?.text, "5");
  assert.deepEqual(drawn.filter((one) => one.class === "ln-line").map((one) => one.text), ["Leave by 07:04", "12 min walk to Northgate"]);
  const late = drawn.find((one) => one.class === "ln-late");
  assert.ok(late !== undefined);
  assert.equal(drawn.find((one) => one.class === "ln-late-head")?.text, "The train's 6 min late, so the ring steps back");
  assert.match(String(drawn.find((one) => one.class === "ln-small-back")?.style?.background), /^conic-gradient\(transparent 0deg [\d.]+deg, #ff9f5a [\d.]+deg [\d.]+deg, transparent [\d.]+deg 360deg\)$/);
  assert.equal(drawn.filter((one) => one.class.startsWith("tn-row ")).length, 1);
  assert.equal(drawn.find((one) => one.class === "ln-card-title")?.text, "07:14 from Northgate");
});

test("every style is an object with units, never a string, and every class is the pages' own", async () => {
  const { LeavePage, TrainPage } = await views();
  const drawn = all([...tree(LeavePage({ view: leavePageView(leave, details, { now: Date.parse("2026-12-01T06:59:00Z"), clock: "06:59" }) })), ...tree(TrainPage({ view: trainPageView(details, { checkedAt: "", focus: null, guest: false }), by: "" }))]);
  for (const one of drawn) {
    if (one.style !== undefined) {
      assert.equal(typeof one.style, "object");
      for (const value of Object.values(one.style)) assert.match(value, /deg|%|px|\)/);
    }
    for (const name of one.class.split(" ").filter((part) => part !== "")) assert.match(name, /^(ln-|tn-|t-(good|warm|muted)$|s-(ok|tight|short|muted)$)/, name);
  }
});
