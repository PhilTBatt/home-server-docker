// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";
import { liveUnread } from "./room-live.js";
import { Thing } from "./studio-dom.js";

const css = readFileSync(new URL("./room.css", import.meta.url), "utf8");
const room = { width: 420, depth: 360, height: 250 };
const thing = (/** @type {string} */ id, /** @type {string} */ kind, /** @type {string} */ name) => ({ id, kind, name, x: 200, y: 100, z: 0, width: 60, depth: 40, height: 50, turn: 0 });
const items = [thing("i1", "screen", "TV"), thing("i2", "box", "Server"), thing("i3", "desk", "")];
const night = { light: 0, top: "#0a1230", bottom: "#1a2448", stars: true, words: "Night" };
const on = { guest: false, at: "2027-01-01T20:00:00.000Z", sky: night, tv: { state: "on", title: "Weather", under: "" }, server: null, printer: null };
const layout = { id: "0a1b2c3d", name: "Now", by: "app", current: true, shown: true, items: items.map((one) => ({ ...one, outside: false })), devices: [], projector: null, beam: null, beamWhy: null };
const full = { kind: "room", guest: false, room, current: layout.id, shown: layout.id, layouts: [layout], devices: { state: "off", list: [] }, counts: { layouts: 1, drafts: 0 }, looks: { room: null, layouts: {} } };
const none = { ...full, room: null, current: null, shown: null, layouts: [], counts: { layouts: 0, drafts: 0 } };
/** @type {{ page: unknown, live: unknown, liveStatus: number, looksStatus: number }} */
const hub = { page: none, live: on, liveStatus: 200, looksStatus: 200 };
/** @type {{ method: string, path: string, body: any }[]} */
const asks = [];
/** @type {{ hold: Promise<void> | null, key: string | null }} */
const sent = { hold: null, key: null };
/** @type {import("./room-twin.js").SceneView[]} */
const drawn = [];
/** @type {(() => void)[]} */
const looks = [];
const app = new Thing("main");
const scene = { onRender() {}, draw: (/** @type {any} */ view) => drawn.push(view), resize() {}, dispose() {}, labels: () => [], pick: () => null, floorAt: () => null, zoomBy() {}, orbitBy() {} };
Object.assign(document, { hidden: false, getElementById: (/** @type {string} */ id) => (id === "rp-app" ? app : null) });
Object.assign(window, { setInterval: (/** @type {() => void} */ run) => looks.push(run) });
Object.assign(globalThis, {
  pretendRoom: scene,
  fetch: async (/** @type {string} */ address, /** @type {RequestInit} */ init = {}) => {
    const path = address.replace("/api/room-twin", "");
    const method = init.method ?? "GET";
    asks.push({ method, path, body: init.body === undefined ? null : JSON.parse(String(init.body)) });
    const answer = (/** @type {number} */ status, /** @type {unknown} */ json) => ({ ok: status < 300, status, json: async () => json });
    if (path === "/live" && sent.hold !== null) await sent.hold;
    if (path === "/import") sent.key = new Headers(init.headers).get("save-key");
    if (path === "/live") return answer(hub.liveStatus, hub.live);
    if (path === "/gadgets") return answer(404, {});
    if (path === "/looks") return answer(hub.looksStatus, hub.looksStatus < 300 ? { ok: true } : { error: "The colours couldn't be saved" });
    if (path === "/import") {
      hub.page = full;
      return answer(200, { ok: true, id: layout.id });
    }
    return answer(200, hub.page);
  },
});
const wait = (ms = 30) => new Promise((done) => setTimeout(done, ms));
const made = await build({ entryPoints: [new URL("./src/room-twin.tsx", import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname, plugins: [{ name: "pretend-scene", setup: (one) => (one.onResolve({ filter: /room-scene\.js$/ }, () => ({ path: "scene", namespace: "pretend" })), one.onLoad({ filter: /.*/, namespace: "pretend" }, () => ({ contents: "export const createRoomScene = () => globalThis.pretendRoom;", loader: "js" }))) }] });
await import(`data:text/javascript;base64,${Buffer.from(made.outputFiles[0].text).toString("base64")}`);
await wait(60);

const words = () => app.textContent;
const find = (/** @type {string} */ name, /** @type {string} */ text) => /** @type {Thing} */ (app.find((one) => one.localName === name && one.textContent.startsWith(text)));
const tap = async (/** @type {string} */ text) => {
  const button = find("button", text);
  assert.ok(button, text);
  button.fire("click");
  await wait();
};
const byType = (/** @type {string} */ type, label = "") => /** @type {any} */ (app.find((one) => one.localName === "input" && (one.attributes.type ?? /** @type {any} */ (one).type) === type && (label === "" || one.parentNode?.textContent === label)));
const look = async () => {
  for (const run of looks) run();
  await wait();
};

test("an empty hub offers a file first and measuring beside it, and says plainly when the file isn't one", async () => {
  assert.ok(words().indexOf("Put in a room from a file") < words().indexOf("Or measure it by hand") && words().includes("Put in a room from a file"), words());
  const input = byType("file");
  input.files = [{ size: 10, text: async () => '{"kind":"x"}' }];
  input.fire("change");
  await wait();
  assert.match(words(), /That isn't a room file\./);
  assert.equal(asks.some((one) => one.method === "POST"), false);
  input.files = [{ size: 300 * 1024, text: async () => assert.fail("too big to be opened") }];
  input.fire("change");
  await wait();
  assert.match(words(), /too big to be a room/);
});

test("a good file shows what's in it, goes only when asked, and its room is then the page", async () => {
  const file = { kind: "home-hub-room", v: 1, room, looks: null, layouts: [{ name: "Now", items, colours: {} }], current: 0 };
  const input = byType("file");
  input.files = [{ size: 900, text: async () => JSON.stringify(file) }];
  input.fire("change");
  await wait();
  assert.match(words(), /1 layout, 4\.2 by 3\.6 m/);
  assert.equal(asks.some((one) => one.path === "/import"), false);
  await tap("Put it in");
  assert.deepEqual(asks.find((one) => one.path === "/import"), { method: "POST", path: "/import", body: file });
  assert.match(sent.key ?? "", /^[0-9a-f]{32}$/);
  assert.match(words(), /Put in: 1 layout, 4\.2 by 3\.6 m\./);
  assert.ok(app.find((one) => one.localName === "canvas"));
});

test("a live thing's panel leads with what it's doing and its door, and one with nothing behind it says how to make it live", async () => {
  assert.deepEqual(drawn.at(-1)?.boxes.map((box) => box.live?.is ?? null), ["tv", null, null]);
  await tap("TV");
  const panel = /** @type {Thing} */ (app.find((one) => one.attributes["aria-label"] === "The picked item"));
  assert.match(panel.textContent, /^TVOn\. The wall is showing Weather\.Open the TV's buttonsMove or change it/);
  assert.equal(find("a", "Open the TV's buttons").attributes.href, "/#wall/screens");
  await tap("Server");
  assert.match(words(), /The hub can't see how the server is doing\./);
  assert.equal(find("a", "Open"), null);
});

test("the same answer again draws nothing, and one that can't be read is never shown as still on", async () => {
  const before = drawn.length;
  hub.live = { ...on, at: "2027-01-01T20:00:10.000Z" };
  await look();
  assert.equal(drawn.length, before);
  hub.liveStatus = 500;
  await look();
  assert.ok(words().includes(liveUnread));
  assert.doesNotMatch(words(), /on, Weather/);
  assert.deepEqual(drawn.at(-1)?.boxes[0].live, { is: "tv", state: "unknown", title: "", under: "" });
  assert.equal(drawn.at(-1)?.sky?.stars, true, "one missed read at night isn't daylight");
  hub.liveStatus = 200;
  await look();
  assert.match(words(), /on, Weather/);
  Object.assign(document, { hidden: true });
  const asked = asks.length;
  await look();
  assert.equal(asks.length, asked, "nothing's asked while the page is out of sight");
  Object.assign(document, { hidden: false });
});

test("a read that hangs isn't dropped for a newer one, so when it fails the page says so", async () => {
  let fail = () => {};
  sent.hold = new Promise((_, no) => (fail = () => no(new Error("timed out"))));
  const asked = asks.length;
  await look();
  await look();
  assert.equal(asks.slice(asked).filter((one) => one.path === "/live").length, 1);
  fail();
  await wait();
  assert.ok(words().includes(liveUnread));
  sent.hold = null;
  await look();
  assert.match(words(), /on, Weather/);
});

test("a colour is drawn at once and saved by itself, and one the hub refuses goes back", async () => {
  const paint = async (/** @type {string} */ label, /** @type {string} */ colour) => {
    const input = byType("color", label);
    assert.ok(input, label);
    input.value = colour;
    input.fire("change");
    await wait();
  };
  await paint("Colour", "#8a2233");
  assert.deepEqual(asks.findLast((one) => one.path === "/looks"), { method: "PUT", path: "/looks", body: { layout: layout.id, item: "i2", colour: "#8a2233" } });
  assert.equal(drawn.at(-1)?.boxes[1].colour, "#8a2233");
  await paint("Floor", "#224466");
  assert.deepEqual(asks.findLast((one) => one.path === "/looks")?.body, { room: { floor: "#224466", walls: "#c3c7d1", ceiling: "#eeece7" } });
  assert.equal(drawn.at(-1)?.looks?.floor, "#224466");
  await tap("Usual colours");
  assert.deepEqual(asks.findLast((one) => one.path === "/looks")?.body, { room: null });
  hub.looksStatus = 500;
  await paint("Colour", "#00ff00");
  assert.match(words(), /The colours couldn't be saved\. That colour wasn't saved\./);
  assert.equal(drawn.at(-1)?.boxes[1].colour, null, "what the hub has");
});

test("everything new to tap is at least 44px, and no words are small", () => {
  const rule = (/** @type {string} */ name) => new RegExp(`(?:^|\\n)${name.replaceAll(".", "\\.")} \\{([^}]*)\\}`).exec(css)?.[1] ?? "";
  for (const name of [".rp-colour", ".rp-chip", ".rp-door"]) assert.match(rule(name), /min-height: 44px;/, name);
  assert.match(rule(".rp-colour input"), /width: 44px;\n {2}height: 44px;/);
  for (const size of css.match(/font-size:\s*([\d.]+)rem/g) ?? []) assert.ok(Number(size.replace(/[^\d.]/g, "")) * 16 >= 12, size);
});
