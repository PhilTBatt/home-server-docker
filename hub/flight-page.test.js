// @ts-check
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { build } from "esbuild";
import { pages } from "./sections.js";

const here = new URL("./", import.meta.url);
const read = (/** @type {string} */ name) => readFileSync(new URL(name, here), "utf8");
const html = read("flight.html");
const css = read("flight.css");
const inside = (/** @type {string} */ folder) => readdirSync(new URL(folder, here)).filter((name) => /\.tsx?$/.test(name)).map((name) => `${folder}${name}`);
const own = ["src/flight.tsx", "src/flight-worker.tsx", ...inside("src/flight/"), ...inside("src/flight/ui/")];
const holding = (/** @type {RegExp} */ what) => own.filter((name) => what.test(read(name)));

const built = await build({ stdin: { contents: 'export * from "./home-panel.tsx"; export * from "./numbers.tsx"; export * from "./saved-panel.tsx"; export * from "./chart.tsx"; export * from "./craft-sheet.tsx"; export * from "./replay.tsx"; export * from "./marks.tsx";', resolveDir: new URL("./src/flight/ui/", here).pathname, loader: "tsx" }, bundle: true, format: "esm", write: false, logLevel: "silent", jsx: "automatic", jsxImportSource: "preact", absWorkingDir: here.pathname });
const P = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);

/** @param {any} node @returns {string} */
function wordsIn(node) {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node !== "object") return `${node}`;
  if (Array.isArray(node)) return node.map(wordsIn).join(" ");
  return wordsIn(typeof node.type === "function" ? node.type(node.props) : node.props?.children);
}
/** @param {any} node @param {string} type @returns {any[]} */
function find(node, type) {
  if (node === null || node === undefined || typeof node !== "object") return [];
  if (Array.isArray(node)) return node.flatMap((one) => find(one, type));
  if (typeof node.type === "function") return find(node.type(node.props), type);
  return [...(node.type === type ? [node] : []), ...find(node.props?.children, type)];
}

test("the page loads only the hub's own files, with no inline script or style, and has a way back if it isn't built", () => {
  assert.doesNotMatch(html, /<style|\sstyle=|\son[a-z]+=|javascript:|<!--/i);
  assert.deepEqual([...html.matchAll(/<script\b([^>]*)>/g)].map(([, one]) => one.trim()), ['type="module" src="dist/flight.js"']);
  for (const [, url] of html.matchAll(/(?:src|href)="([^"]+)"/g)) assert.doesNotMatch(url, /^(?:[a-z]+:)?\/\//i, url);
  assert.match(html, /<a href="\/#workshop">Back to the app<\/a>/);
  for (const [, id] of read("src/flight.tsx").matchAll(/getElementById\("([^"]+)"\)/g)) assert.ok(html.includes(`id="${id}"`), id);
  for (const name of own) assert.doesNotMatch(read(name).replaceAll('"video/*"', ""), /(^|[^:"'`\\])\/\/(?!\/)|\/\*|console\.|https?:\/\/|dangerouslySetInnerHTML|innerHTML|\sstyle=/m, name);
  const tile = pages.find((one) => one.file === "flight.html");
  assert.deepEqual([tile?.place, tile?.needs], ["workshop", undefined], "its tile is always there");
});

test("every class of its own starts fl-, has a style, and what he taps is at least 44 px tall", () => {
  for (const [, selector] of css.matchAll(/([^{}]+)\{[^{}]*\}/g)) for (const [, name] of selector.matchAll(/\.([a-zA-Z][\w-]*)/g)) assert.match(name, /^(fl-|segment)/, selector);
  for (const name of readdirSync(here).filter((one) => one.endsWith(".css") && one !== "flight.css")) assert.doesNotMatch(read(name), /\.fl-/, name);
  const styles = css + read("benchcam.css") + read("circuits.css") + read("style.css");
  const used = new Set(own.flatMap((name) => [...read(name).matchAll(/["` ]((?:fl|bc)-[a-z][a-z-]*[a-z])(?=["` ])/g)].map(([, one]) => one)));
  for (const loose of ["fl-app", "fl-waiting", "fl-tone"]) used.delete(loose);
  assert.ok(used.size > 40);
  for (const name of used) assert.ok(styles.includes(`.${name}`), `${name} has a style`);
  for (const [, variable] of css.matchAll(/var\((--[a-z-]+)/g)) assert.ok(read("style.css").includes(`${variable}:`) || read("circuits.css").includes(`${variable}:`), variable);
  for (const name of ["fl-chip", "fl-pick", "fl-open"]) assert.ok(Number(new RegExp(`\\.${name}[^{}]*\\{[^}]*min-height: (\\d+)px`).exec(css)?.[1]) >= 44, name);
  for (const name of own) for (const [tag] of read(name).matchAll(/<button\b[^>]*>/g)) assert.match(tag, /type="(button|submit)"/, name);
  assert.doesNotMatch(css, /animation|transition/);
});

test("the video never leaves the device: one file talks to the hub, and only numbers and the cut film go", () => {
  assert.deepEqual(holding(/\bfetch\b/), ["src/flight/hub.ts"]);
  assert.deepEqual(holding(/["`]\/api\//), ["src/flight/hub.ts"]);
  assert.deepEqual(holding(/sendBeacon|XMLHttpRequest|EventSource|WebSocket|RTCPeerConnection|FormData|indexedDB|caches\.|eval\(|new Function|importScripts|getUserMedia|MediaRecorder|<video|toDataURL/), []);
  assert.deepEqual(holding(/localStorage/), ["src/flight/ui/flight-page.tsx"], "and that only remembers which glider was picked");
  assert.deepEqual([...read("src/flight/hub.ts").matchAll(/body: ((?:JSON|packed)[^\n]*?) \}/g)].map(([, one]) => one), ["JSON.stringify(body)", "packed(film) as Uint8Array<ArrayBuffer>"]);
  assert.deepEqual(holding(/\.saveFilm\(/), ["src/flight/saver.ts"], "the film goes only from there, once its flight is saved");
});

const sums = { distance: 2.4, air: 0.6, speed: 4.1, angle: 2, release: 1.5, top: 1.6, glide: 1.6, steepest: 45, dropAt: 0.2, landSpeed: 5, spread: 0.1 };
const flight = (/** @type {string} */ id, /** @type {object} */ more = {}) => ({ id, savedAt: "2027-01-01T12:01:00.000Z", at: "2027-01-01T12:00:00.000Z", craft: null, craftId: null, note: "", view: "side", launch: { by: "hand", pull: null, angle: null }, fps: 30, landing: 0, film: null, sums, path: [[0, 0, 1.5, null, 1], [0.2, 0.8, 1.5, null, -3], [0.6, 2.4, 0, null, -60]], ...more });
const craft = { id: "c1", name: "Small paper glider", length: 220, span: 275, weight: null, balance: null, note: "" };
const nothing = () => undefined;
const home = (/** @type {object} */ more) => P.HomePanel({ kept: { crafts: [], flights: [] }, trouble: null, craftId: null, picked: [], onCraft: nothing, onEdit: nothing, onFile: nothing, onOpen: nothing, onPick: nothing, onCompare: nothing, ...more });

test("the first screen says when it's fetching, when there's nothing yet, when the hub won't answer and when the list is damaged", () => {
  assert.match(wordsIn(home({ kept: null })), /Getting them/);
  assert.match(wordsIn(home({})), /None yet/);
  assert.doesNotMatch(wordsIn(home({ kept: null, trouble: "Gone." })), /Getting them|None yet/);
  assert.match(wordsIn(home({ kept: null, trouble: "Gone." })), /Gone\./);
  assert.match(wordsIn(home({ kept: { crafts: [], flights: [], damaged: true } })), /damaged/);
  const inputs = find(home({}), "input");
  assert.deepEqual(inputs.map((one) => [one.props.accept, one.props.capture]), [["video/*", "environment"], ["video/*", undefined]]);
});

test("the best is the picked glider's own, and two flights can be picked to go side by side, not three", () => {
  const flights = [flight("a", { craftId: "c1" }), flight("b", { sums: { ...sums, distance: 9 } }), flight("c")];
  const kept = { crafts: [craft], flights };
  assert.match(wordsIn(home({ kept })), /Best 9\.00 m/);
  assert.match(wordsIn(home({ kept, craftId: "c1" })), /Best 2\.40 m/);
  const two = home({ kept, picked: ["a", "b"] });
  assert.deepEqual(find(two, "button").filter((one) => one.props["aria-pressed"] !== undefined).map((one) => [one.props["aria-pressed"], one.props.disabled]), [[true, false], [true, false], [false, true]]);
  assert.match(wordsIn(two), /Put them side by side/);
  assert.doesNotMatch(wordsIn(home({ kept, picked: ["a"] })), /Put them side by side/);
});

test("the numbers say how sure they are, and a flight filmed from behind never claims an angle or a drop", () => {
  const from = (/** @type {object} */ one, /** @type {string} */ view) => wordsIn(P.Numbers({ sums: one, view, path: flight("a").path })).replace(/\s+/g, " ");
  assert.match(from(sums, "side"), /2\.40 m.*give or take 0\.1 m/);
  assert.match(from(sums, "side"), /The nose dropped 0\.20 s in, 0\.8 m out/);
  assert.doesNotMatch(from({ ...sums, angle: null, dropAt: null, steepest: null, landSpeed: null }, "behind"), /nose|never|°/i);
  const compared = wordsIn(P.Compared({ flights: [flight("a"), flight("b", { view: "behind", sums: { ...sums, dropAt: null } })] }));
  assert.match(compared, /Too close to call/);
  assert.match(compared, /can't tell/);
});

test("a size typed in is one the hub takes, or it's marked and can't be saved", () => {
  assert.deepEqual([P.readSize("", "mm"), P.readSize("220,55", "mm"), P.readSize("0.5", "mm"), P.readSize("0.5", "g"), P.readSize("abc", "g"), P.readSize("5001", "mm")], [null, 220.6, "odd", 0.5, "odd", "odd"]);
  assert.deepEqual([P.readCm("75", P.mostLanding), P.readCm("501", P.mostLanding), P.readCm("501"), P.readCm("-1")], [75, null, 501, null]);
});

test("All at once spreads out the pictures of the thing, and skips the ones where it wasn't seen", () => {
  const frames = Array.from({ length: 20 }, (_, n) => ({ seconds: n / 30, x: n < 3 ? NaN : n / 20, y: 0.5, jpeg: new Uint8Array() }));
  const film = { width: 640, height: 360, frames };
  const shown = P.spaced(film);
  assert.equal(shown[0], 3);
  assert.ok(shown.length > 4 && shown.length < 12, String(shown));
  assert.deepEqual([P.frameAt(film, -1), P.frameAt(film, 0.1), P.frameAt(film, 9)], [0, 3, 19]);
});
