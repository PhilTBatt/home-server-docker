// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";

/**
 * @param {string} file
 * @returns {Promise<any>}
 */
async function bundled(file) {
  const made = await build({ entryPoints: [new URL(file, import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", jsx: "automatic", jsxImportSource: "preact", absWorkingDir: new URL(".", import.meta.url).pathname });
  return import(`data:text/javascript;base64,${Buffer.from(made.outputFiles[0].text).toString("base64")}`);
}

const bench = await bundled("./src/pc/ui/bench-view.tsx");
const layout = await bundled("./src/pc/layout.ts");
const store = await bundled("./src/pc/store.ts");
const { starters } = await bundled("./src/pc/starters.ts");

const hub = readFileSync(new URL("./style.css", import.meta.url), "utf8");
const sheetNames = ["pc.css", "pc-sheets.css"];
const sheets = sheetNames.map((name) => ({ name, text: readFileSync(new URL(`./${name}`, import.meta.url), "utf8").replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "") }));
/** @type {Record<string, string>} */
const vars = Object.fromEntries([...(/:root\s*\{([^}]*)\}/.exec(hub)?.[1] ?? "").matchAll(/(--[a-z-]+):\s*(#[0-9a-f]{6})\b/gi)].map(([, name, value]) => [name, value]));
/** @param {string} value */
const colourOf = (value) => {
  const text = value.trim();
  const named = /^var\((--[a-z-]+)(?:,\s*(#[0-9a-f]{6}))?\)$/i.exec(text);
  if (named !== null) return vars[named[1]] ?? named[2] ?? null;
  return /^#[0-9a-f]{6}$/i.test(text) ? text : null;
};
/** @param {string} hex */
const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const channel = parseInt(hex.slice(at, at + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** @param {string} a @param {string} b */
const ratio = (a, b) => {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
};
const rules = sheets.flatMap(({ name, text }) => [...text.matchAll(/([^{}@]+)\{([^{}]*)\}/g)].map(([, selectors, body]) => ({ name, selector: selectors.trim().replace(/\s+/g, " "), body })));
/** @param {string} selector @param {string} what */
const prop = (selector, what) => colourOf(new RegExp(`(?:^|[^-])${what}:\\s*([^;]+)`).exec(rules.find((rule) => rule.selector.split(",").map((one) => one.trim()).includes(selector))?.body ?? "")?.[1] ?? "");

test("every text colour in the bench's stylesheets is at least 4.5:1 on what it sits on, on the dark theme", () => {
  const grounds = ["--ground", "--panel", "--raised", "--chosen"].map((name) => vars[name]);
  assert.equal(grounds.filter(Boolean).length, 4);
  let checked = 0;
  for (const rule of rules) {
    const colour = /(?:^|[^-])color:\s*([^;]+)/.exec(rule.body);
    if (colour === null) continue;
    const text = colourOf(colour[1]);
    if (text === null) continue;
    const own = /background(?:-color)?:\s*([^;]+)/.exec(rule.body);
    const behind = own !== null && colourOf(own[1]) !== null ? [colourOf(own[1])] : grounds;
    for (const ground of behind) assert.ok(ratio(text, /** @type {string} */ (ground)) >= 4.5, `${rule.name} ${rule.selector}: ${text} on ${ground} is ${ratio(text, /** @type {string} */ (ground)).toFixed(2)}:1`);
    checked += 1;
  }
  assert.ok(checked > 40, `${checked} text colours checked`);
});

test("words drawn on the bench are at least 4.5:1 on every part they're written on", () => {
  const ink = prop(".pc-svg text", "fill");
  assert.ok(ink !== null);
  for (const selector of [".pc-case-inside", ".pc-board-body", ".pc-card-body", ".pc-monitor-body", ".pc-gpu-body", ".pc-psu-body", ".pc-drive-body", ".pc-m2-body", ".pc-cooler-body", ".pc-tray-zone"]) {
    const ground = prop(selector, "fill");
    assert.ok(ground !== null, `${selector} has a fill`);
    assert.ok(ratio(/** @type {string} */ (ink), ground) >= 4.5, `${selector}: ${ratio(/** @type {string} */ (ink), ground).toFixed(2)}:1`);
  }
  for (const selector of [".pc-lit-box", ".pc-key-ring"]) assert.ok(prop(selector, "stroke") !== null, `${selector} is marked by its edge, not its fill alone`);
});

test("a screen reader hears the whole build, and the keyboard steps through exactly what can be tapped", () => {
  const one = starters[1].build;
  const drawn = layout.layoutOf(one);
  const parts = bench.spotsOf(one, drawn, null, []);
  assert.equal(parts.length, one.parts.length - 1, "every part but the case frame");
  for (const spot of parts) assert.match(spot.name, /^(CPU|CPU cooler|motherboard|memory|graphics card|drive|power supply|case fan) /);
  let state = store.openBuild(store.initialState(), { id: null, name: "x", rev: 0 }, one);
  state = store.hold(state, { kind: "storage", name: "Disk", ref: null, guess: false, facts: { type: "hdd", form: "3.5", m2Size: null, nvme: false, gb: 4000 }, have: "need" });
  const lit = store.litPlaces(one, state.hand, drawn.places.map((/** @type {any} */ place) => place.id));
  const spots = bench.spotsOf(one, drawn, state, lit);
  assert.deepEqual(spots.map((/** @type {any} */ spot) => spot.name), ["3.5-inch bay 3", "3.5-inch bay 4", "3.5-inch bay 5", "3.5-inch bay 6", "3.5-inch bay 7", "3.5-inch bay 8"]);
  state = store.pickCable(store.cablesOn(store.initialState(one), true), "sata-power");
  assert.deepEqual(bench.spotsOf(one, drawn, state, []).map((/** @type {any} */ spot) => spot.id), [], "both drives already have power");
  const source = readFileSync(new URL("./src/pc/ui/bench-view.tsx", import.meta.url), "utf8");
  assert.match(source, /aria-roledescription="PC case, side view"/);
  assert.match(source, /aria-label=\{summary\}/);
  assert.match(source, /<p class="pc-sr" aria-live="polite">/);
  assert.match(readFileSync(new URL("./src/pc/ui/studio.tsx", import.meta.url), "utf8"), /<p class="pc-sr" aria-live="polite">/);
  assert.match(readFileSync(new URL("./src/pc/ui/build-shelf.tsx", import.meta.url), "utf8"), /aria-label=\{`Add: \$\{shortKinds\[kind\]\}\$\{owned === "sure" \? ", one's in your drawer"/);
});

test("a tap in the hand goes to a lit place, says why at an unlit one, and zooms in when two lit ones are too close to tell", () => {
  const one = starters[0].build;
  const drawn = layout.layoutOf(one, { bench: true });
  let state = store.openBuild(store.initialState(), { id: null, name: "x", rev: 0 }, one);
  state = store.hold(state, { kind: "storage", name: "Disk", ref: null, guess: false, facts: { type: "ssd", form: "2.5", m2Size: null, nvme: false, gb: 500 }, have: "need" });
  const lit = store.litPlaces(one, state.hand, drawn.places.map((/** @type {any} */ place) => place.id));
  const bay = layout.middleOf(layout.placeBox(drawn, "bay25-2"));
  assert.deepEqual(bench.tapAt(one, drawn, state, lit, bay, 4), { tap: { what: "place", id: "bay25-2" } });
  assert.ok("zoom" in bench.tapAt(one, drawn, state, lit, { x: bay.x, y: bay.y + 11 }, 0.6), "between two bays, zoomed out");
  const said = bench.tapAt(one, drawn, state, lit, layout.middleOf(layout.placeBox(drawn, "m2-2")), 4);
  assert.equal(said.tap.what, "say");
  assert.match(said.tap.words, /M\.2 slot/);
});

test("a loose part's card still says what it is when the whole case is fitted on a phone", () => {
  const part = { id: "cooler", kind: "cooler", name: "Example tower cooler with a long name", at: null, guess: false };
  const drawn = bench.PartShape({ part, boxes: [{ x: 0, y: 0, ...layout.cardSize }], k: 0.41, onBench: true });
  const words = drawn.props.children.find((/** @type {any} */ one) => one?.type === "text");
  assert.equal(words?.props.children, "Cooler");
});
