// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";
import { devicesMapView } from "./wall-devices-map.js";
import { sweepView } from "./wall-explorer-sweep.js";

/**
 * @typedef {{ tag: string, class: string, label?: string, style?: Record<string, string>, text?: string, children?: Tree[] }} Tree
 * @typedef {{ type: unknown, props: Record<string, unknown> }} Node
 */

/**
 * @param {string} name
 * @returns {Promise<Record<string, (props: { view: unknown }) => Node>>}
 */
async function views(name) {
  const built = await build({ entryPoints: [new URL(`./src/${name}.tsx`, import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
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

/**
 * @param {Tree[]} all
 * @param {string} name
 * @returns {Tree[]}
 */
function withClass(all, name) {
  return all.filter((one) => one.class.split(" ").includes(name));
}

const now = Date.parse("2026-11-30T19:40:00.000Z");
const hours = (/** @type {number[]} */ lit) => Array.from({ length: 24 }, (_, hour) => (lit.includes(hour) ? "1" : "0")).join("");

/**
 * @param {string} id
 * @param {Partial<import("./wall-devices.js").Device>} extra
 * @returns {import("./wall-devices.js").Device}
 */
function device(id, extra) {
  return { id, name: "Unnamed device", named: false, kind: "other", online: true, firstSeen: "2026-11-01T08:00:00.000Z", lastSeen: "2026-11-30T19:35:00.000Z", today: hours([18, 19]), days: [], ip: "192.168.1.20", mac: "00:1a:2b:00:11:33", random: false, ...extra };
}

/** @type {import("./wall-devices.js").DevicesPage} */
const devicesPage = {
  kind: "devices",
  guest: false,
  scout: { state: "ok", why: null, at: "2026-11-30T19:38:00.000Z", ping: "ok", pingWhy: null, answered: 4, others: [] },
  counts: { known: 5, online: 4, newToday: 1, named: 3 },
  devices: [
    device("aaaaaaaaaaa1", { name: "My phone", named: true, kind: "phone" }),
    device("aaaaaaaaaaa2", { name: "<img src=x>", named: true, kind: "tv" }),
    device("aaaaaaaaaaa3", { name: "Printer", named: true, kind: "printer", online: false, lastSeen: "2026-11-27T19:40:00.000Z", today: hours([]) }),
    device("aaaaaaaaaaa4", { kind: "speaker", firstSeen: "2026-11-30T19:02:00.000Z", today: hours([19]) }),
    device("aaaaaaaaaaa5", { name: "Laptop 192.168.1.44", kind: "computer" }),
  ],
};

/**
 * @param {Partial<import("./wall-explorer.js").HeardDevice>} extra
 * @returns {import("./wall-explorer.js").HeardDevice}
 */
function heard(extra) {
  return { deviceId: "aaaaaaaaaaa2", name: "Living room TV", named: true, kind: "tv", ip: "192.168.1.30", uses: ["cast", "tv"], note: "Could cast to it.", services: [{ from: "mdns", type: "_googlecast._tcp", what: "Cast", use: "cast", name: "", detail: "" }], ...extra };
}

const look = { state: /** @type {"ok"} */ ("ok"), why: null, at: "2026-11-30T19:00:00.000Z", asked: 6, heard: 3, cut: false };
/** @type {import("./wall-explorer.js").ExplorerPage} */
const explorerPage = { kind: "explorer", guest: false, everyMinutes: 60, lastLooked: "2026-11-30T19:00:00.000Z", looks: { mdns: look, ssdp: look }, counts: { devices: 3, services: 3, couldUse: 2 }, devices: [heard({}), heard({ deviceId: "aaaaaaaaaaa3", name: "Speaker 10.0.0.9", uses: ["speaker"] }), heard({ deviceId: null, name: "Smart plug", uses: ["other"] })], more: 0 };

test("the devices map draws every device's dot and label, the links, the house, the new card and the footer, words as text", async () => {
  const { DevicesMap } = await views("wall-devices-view");
  const view = devicesMapView(devicesPage, { now });
  const all = flat(tree(DevicesMap({ view })));
  assert.equal(withClass(all, "dm-node").length, view.nodes.length);
  assert.equal(withClass(all, "dm-label").length, view.nodes.length);
  assert.equal(withClass(all, "dm-link").length, view.nodes.length);
  assert.equal(withClass(all, "dm-house-line").length, 1);
  assert.deepEqual(withClass(all, "dm-name").map((one) => one.text), view.nodes.map((node) => node.name));
  assert.ok(withClass(all, "dm-name").some((one) => one.text === "<img src=x>"), "a name goes in as text");
  assert.deepEqual(withClass(all, "dm-new").map((one) => one.label), ["New on the network"]);
  assert.equal(withClass(all, "dm-new-line")[0].text, "New · first seen 19:02 · not named yet");
  assert.deepEqual([withClass(all, "dm-here")[0].text, withClass(all, "dm-away")[0].text], ["4 here", "1 away"]);
  assert.equal(withClass(all, "dm-note")[0].text, view.note);
  const label = withClass(all, "dm-label")[0];
  const node = view.nodes[0];
  assert.deepEqual(label.style, { left: `${node.x - 80}px`, top: `${node.above ? node.y - node.size / 2 - 4 : node.y + node.size / 2 + 4}px` });
  for (const one of all) for (const value of Object.values(one.style ?? {})) assert.equal(typeof value, "string", "every style value is a string with its unit");
});

test("the moving layers drawn are the ones the view counts, and a still view draws none", async () => {
  const { DevicesMap } = await views("wall-devices-view");
  const moving = (/** @type {Tree[]} */ all) => withClass(all, "dm-packet").length + withClass(all, "dm-wave").length + withClass(all, "dm-ring").length;
  const view = devicesMapView(devicesPage, { now });
  assert.equal(moving(flat(tree(DevicesMap({ view })))), view.moving);
  assert.equal(view.moving, 5);
  const still = devicesMapView(devicesPage, { now, still: true });
  assert.equal(moving(flat(tree(DevicesMap({ view: still })))), 0);
});

test("in guest mode the map draws no addresses, times or day strips", async () => {
  const { DevicesMap } = await views("wall-devices-view");
  const all = flat(tree(DevicesMap({ view: devicesMapView({ ...devicesPage, guest: true }, { now }) })));
  const shown = JSON.stringify(all);
  assert.doesNotMatch(shown, /192\.168|00:1a:2b|first seen/);
  assert.equal(withClass(all, "dm-strip").length, 0);
  assert.equal(withClass(all, "dm-new").length, 0);
  assert.ok(withClass(all, "dm-name").some((one) => one.text === "Laptop"));
});

test("the sweep draws its rings, the beam, a blip and tag per device, and the report after it", async () => {
  const { Sweep } = await views("wall-explorer-view");
  const view = sweepView(explorerPage, { now });
  const all = flat(tree(Sweep({ view })));
  assert.equal(withClass(all, "es-ring").length, 3);
  assert.equal(withClass(all, "es-blip").length, 3);
  assert.deepEqual(withClass(all, "es-row-name").map((one) => one.text), ["Living room TV", "Speaker 10.0.0.9", "Smart plug"]);
  assert.equal(withClass(all, "es-use").length, 2);
  assert.equal(withClass(all, "es-heading")[0].text, "Found 3 things that answer");
  assert.equal(withClass(all, "es-status")[0].children?.at(-1)?.text, "Swept · 3 answered");
  const beam = withClass(all, "es-beam")[0];
  assert.deepEqual([beam.style?.animationIterationCount, beam.style?.animationDuration], ["4", "16s"]);
  assert.ok(withClass(all, "es-blip").every((one) => one.style?.animationIterationCount === "4"));
  assert.equal(withClass(all, "es-blip").length + withClass(all, "es-beam").length, view.moving);
});

test("a still sweep draws the beam and blips without animation, and guest mode strips addresses from names", async () => {
  const { Sweep } = await views("wall-explorer-view");
  const still = flat(tree(Sweep({ view: sweepView(explorerPage, { now, still: true }) })));
  assert.ok([...withClass(still, "es-beam"), ...withClass(still, "es-blip")].every((one) => one.class.includes("es-still") && !Object.keys(one.style ?? {}).some((key) => key.startsWith("animation"))));
  const guest = flat(tree(Sweep({ view: sweepView(explorerPage, { now, guestNow: true }) })));
  assert.deepEqual(withClass(guest, "es-row-name").map((one) => one.text), ["Living room TV", "Speaker", "Smart plug"]);
  assert.doesNotMatch(JSON.stringify(guest), /10\.0\.0\.9/);
});

test("the sources put words in only as text and export a draw and a forget for each page", () => {
  for (const [name, draw, forget] of [["wall-devices-view", "drawDevicesMap", "forgetDevicesMap"], ["wall-explorer-view", "drawSweep", "forgetSweep"]]) {
    const source = readFileSync(new URL(`./src/${name}.tsx`, import.meta.url), "utf8");
    assert.doesNotMatch(source, /dangerouslySetInnerHTML|innerHTML|eval\(|new Function|className/);
    assert.match(source, new RegExp(`export function ${draw}\\(box: HTMLElement`));
    assert.match(source, new RegExp(`export function ${forget}\\(box: HTMLElement\\): void`));
  }
});
