// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { build } from "esbuild";
import { places } from "./wall-look-fixtures/places.js";
import { placesView } from "./wall-look-seats.js";
import { barWide, panelSizes } from "./wall-look.js";
import { isLookDrawer } from "./wall-preact.js";

/** @typedef {{ type: any, key?: string, props: Record<string, any> }} Node */
/** @typedef {{ tag: string, props: Record<string, any>, inside: Tree[], text: string }} Tree */

/** @param {string} id @param {string} name @param {any} [body] */
const tabbed = (id, name, body = {}) => ({ id, name, body: { state: "ok", tone: "watch", kick: name, big: name, sub: "", rows: [], draw: null, ...body } });
const full = {
  home: { kind: "look", id: "home", title: "Home", under: "Tuesday evening", bar: "tabs", at: "", opens: "next", guest: false, tabs: [tabbed("next", "Five-a-side", { kick: "Next, 19:00", big: "Leave in 16 min", sub: "It’s dry till nine.", rows: [["Coming", "9 of 10"], ["Ends", "20:00"], ["Last week", "won 7–5"]] }), tabbed("outside", "Outside"), tabbed("train", "Train"), tabbed("server", "Server"), tabbed("print", "Print")] },
  notes: [{ tone: "bad", what: "An app’s stopped", since: "Since 17:52" }, { tone: "next", what: "Bins go out tonight", since: "Green one" }],
};

const built = await build({ entryPoints: [new URL("./src/wall-look-view.tsx", import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
const views = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);

/** @param {any} node @returns {Tree[]} */
function tree(node) {
  if (Array.isArray(node)) return node.flatMap(tree);
  if (node === null || node === undefined || typeof node === "boolean") return [];
  if (typeof node === "string" || typeof node === "number") return [{ tag: "#text", props: {}, inside: [], text: String(node) }];
  const one = /** @type {Node} */ (node);
  if (typeof one.type === "function") return tree(one.type(one.props));
  const inside = tree(one.props.children);
  return [{ tag: String(one.type), props: one.props, inside, text: inside.map((child) => child.text).join("") }];
}

/** @param {Tree[]} trees @param {string} name @returns {Tree[]} */
function all(trees, name) {
  return trees.flatMap((one) => [...(String(one.props.class ?? "").split(" ").includes(name) ? [one] : []), ...all(one.inside, name)]);
}

/** @param {any} [more] */
function view(more = {}) {
  const page = full.home;
  return { page, tab: page.tabs[0], body: page.tabs[0].body, clock: "18:24", more: false, flip: false, notes: [], caption: null, moves: true, dim: false, bare: false, wordsKey: "a", picked: null, ...more };
}

const acts = { tab: () => undefined, more: () => undefined };
const drawn = (/** @type {any} */ more) => tree(views.Frame({ view: view(more), acts }));

test("the frame is the drawer the wall looks for", () => {
  assert.equal(isLookDrawer(views), true);
  assert.equal(isLookDrawer({}), false);
});

test("told the same thing again it draws nothing, and anything new, or a frame put away and back, is drawn", () => {
  let writes = 0;
  /** @returns {any} */
  const node = () => {
    /** @type {any} */
    const one = { childNodes: [], style: { setProperty: () => void writes++ }, nodeType: 1, localName: "div", ownerDocument: null, addEventListener() {}, setAttribute: () => void writes++, removeAttribute: () => void writes++, insertBefore: (/** @type {any} */ child) => (writes++, one.childNodes.push(child), (child.parentNode = one), child), removeChild: () => void writes++, remove: () => void writes++ };
    return one;
  };
  const had = /** @type {any} */ (globalThis).document;
  /** @type {any} */ (globalThis).document = { createElement: node, createElementNS: node, createTextNode: (/** @type {string} */ data) => ({ nodeType: 3, data }) };
  try {
    const holder = node();
    holder.ownerDocument = /** @type {any} */ (globalThis).document;
    const wrote = (/** @type {() => void} */ run) => {
      writes = 0;
      run();
      return writes > 0;
    };
    const one = view();
    let built = 0;
    const counted = (/** @type {any} */ more) => Object.defineProperty({ ...one, ...more }, "page", { enumerable: true, get: () => (built++, one.page) });
    const draws = (/** @type {any} */ more) => {
      built = 0;
      views.drawFrame(holder, counted(more), acts);
      return built > 4;
    };
    assert.equal(wrote(() => views.drawFrame(holder, one, acts)), true);
    assert.deepEqual([draws({}), draws({ notes: [] }), draws({ clock: "18:25" }), draws({ clock: "18:25" }), draws({ clock: "18:25", caption: { text: "Hi", colour: "#fff" } })], [false, false, true, false, true]);
    views.forgetFrame(holder);
    assert.equal(draws({ clock: "18:25", caption: { text: "Hi", colour: "#fff" } }), true);
  } finally {
    /** @type {any} */ (globalThis).document = had;
  }
});

test("the title, the line under it, the clock, the panel and the tabs are real words and buttons", () => {
  const frame = drawn({});
  assert.deepEqual(["lk-title", "lk-under", "lk-clock", "lk-kick", "lk-big", "lk-sub"].map((name) => all(frame, name)[0].text), ["Home", "Tuesday evening", "18:24", "Next, 19:00", "Leave in 16 min", "It’s dry till nine."]);
  const tabs = all(frame, "lk-tab");
  assert.deepEqual(tabs.map((one) => [one.tag, one.text, one.props["data-lk"]]), full.home.tabs.map((/** @type {any} */ tab) => ["button", tab.name, `tab:${tab.id}`]));
  assert.deepEqual(tabs.map((one) => one.props["aria-current"]), ["page", undefined, undefined, undefined, undefined]);
  assert.equal(all(frame, "lk-row").length, 0);
  assert.equal(all(frame, "lk-more")[0].text, "Tell me more");
});

test("Tell me more shows the rows and says how to put them away, and isn't there with nothing more to tell", () => {
  const open = drawn({ more: true });
  assert.deepEqual(all(open, "lk-row").map((one) => one.inside.map((part) => part.text)), [["Coming", "9 of 10"], ["Ends", "20:00"], ["Last week", "won 7–5"]]);
  assert.equal(all(open, "lk-more")[0].text, "That’ll do");
  assert.equal(all(drawn({ body: { ...full.home.tabs[0].body, rows: [] } }), "lk-more").length, 0);
});

test("a page's own button turns it over, with its other words, and a picked thing's words go in the panel", () => {
  const flip = { on: "What’s blocked?", off: "Put it back", words: { kick: "Blocked", big: "1 in 5", sub: "", rows: [["Most", "ads"]] } };
  const body = { ...full.home.tabs[0].body, flip };
  assert.equal(all(drawn({ body }), "lk-more")[0].text, "What’s blocked?");
  const over = drawn({ body, flip: true });
  assert.deepEqual([all(over, "lk-more")[0].text, all(over, "lk-big")[0].text, all(over, "lk-row").length], ["Put it back", "1 in 5", 1]);
  assert.equal(all(drawn({ picked: { kick: "", big: "Three", sub: "", rows: [] } }), "lk-big")[0].text, "Three");
});

test("a step page has a bar of any length, each a button, with the ones reached lit", () => {
  for (const n of [2, 7, 32, 40]) {
    const tabs = Array.from({ length: n }, (_, i) => ({ id: `s${i}`, name: `Step ${i}`, body: full.home.tabs[0].body }));
    const at = Math.min(3, n - 1);
    const steps = drawn({ page: { ...full.home, bar: "steps", tabs }, tab: tabs[at] });
    assert.equal(all(steps, "lk-step").length, n);
    assert.equal(all(steps, "lk-reached").length, at + 1);
    assert.equal(all(steps, "lk-now")[0].props["aria-label"], `Step ${at}`);
    assert.ok(all(steps, "lk-step").every((one) => parseFloat(one.props.style.left) >= -0.01 && parseFloat(one.props.style.left) + parseFloat(one.props.style.width) <= barWide + 0.01));
    assert.equal(all(all(steps, "lk-panel"), "lk-more").length, 1, "its button is in the panel, clear of the bar");
  }
});

test("a panel too full for its room gets smaller letters and closer lines, only when its rows are open", () => {
  const long = { ...full.home.tabs[0].body, big: "White: answer", sub: "White wire from j19, which is GP17, to e39, the receiver’s white lead. That is its answer.", rows: [["Pin 22", "GP17 in code"], ["Find it", "19th from the USB, j side"], ["Next", "Green: receiver"]] };
  const page = { ...full.home, bar: "steps", tabs: [full.home.tabs[0], full.home.tabs[1]] };
  const size = (/** @type {any} */ frame) => parseFloat(all(frame, "lk-big")[0].props.style.fontSize);
  const shut = drawn({ page, body: long }), open = drawn({ page, body: long, more: true });
  assert.deepEqual([all(shut, "lk-tight").length, size(shut)], [0, 80]);
  assert.equal(all(open, "lk-tight").length, 1);
  assert.ok(size(open) < 80);
  assert.equal(all(drawn({ page, more: true }), "lk-tight").length, 0, "one that fits keeps its size");
});

test("a page with one tab has only its button, a moment that's over in seconds shows its rows at once with nothing to press, and one with no words has no panel", () => {
  const single = { ...full.home, tabs: [full.home.tabs[0]] };
  const alone = drawn({ page: single });
  assert.deepEqual([all(alone, "lk-tab").length, all(alone, "lk-more").length, all(alone, "lk-row").length], [0, 1, 0]);
  const step = drawn({ page: { ...single, bar: "steps" } });
  assert.deepEqual([all(step, "lk-step").length, all(step, "lk-more").length], [0, 1]);
  for (const bar of ["tabs", "steps"]) {
    const brief = drawn({ page: { ...full.home, bar }, bare: true });
    assert.deepEqual([all(brief, "lk-tab").length + all(brief, "lk-step").length, all(brief, "lk-more").length, all(brief, "lk-row").length], [0, 0, 3]);
  }
  assert.equal(all(drawn({ body: { ...full.home.tabs[0].body, kick: "", big: "" } }), "lk-panel").length, 0);
});

test("notes, his words and a forecast's credit are there when they're given, his words above everything but the title and clock", () => {
  const frame = drawn({ notes: full.notes, caption: { text: "Dry, sir.", colour: "#5FD8F0", hint: "Say “yes”" }, body: { ...full.home.tabs[0].body, credit: "Forecast: somebody" } });
  assert.deepEqual(all(frame, "lk-note").map((one) => one.inside.map((part) => part.text)), [["An app’s stopped", "Since 17:52"], ["Bins go out tonight", "Green one"]]);
  assert.equal(all(frame, "lk-caption-text")[0].text, "Dry, sir.Say “yes”");
  assert.equal(all(frame, "lk-credit")[0].text, "Forecast: somebody");
  assert.equal(all(frame, "lk-asks").length, 0);
  const whole = drawn({ notes: [{ ...full.notes[0], what: `Ring the dentist ${"and ask ".repeat(12)}`.trim(), since: "At 18:40" }, full.notes[0], full.notes[0]] });
  assert.match(all(whole, "lk-note-long")[0].text, /^Ring the dentist .*and askAt 18:40$/);
  assert.equal(all(whole, "lk-note").length, 3, "two the same are both there");
  assert.equal(all(drawn({ caption: { text: "Shall I?", colour: "#5FD8F0", hint: null, asks: true } }), "lk-asks").length, 1, "a question he's waiting on has the bigger box");
  assert.equal(all(frame, "lk-wide").length, 0, "the title gives his words room");
  assert.equal(all(drawn({}), "lk-wide").length, 1);
});

test("tabs whose names are too long for the bar give way, but never the one that's up or the button, so nothing's pushed off the screen", () => {
  const css = readFileSync(new URL("./wall-look.css", import.meta.url), "utf8");
  const rule = (/** @type {string} */ name) => [...css.matchAll(new RegExp(`^${name.replaceAll(".", "\\.")} \\{\\n([^}]*)\\}`, "gm"))].map((one) => one[1]).join("");
  for (const part of ["flex: 0 1 auto;", "min-width: 0;", "overflow: hidden;", "text-overflow: ellipsis;"]) assert.ok(rule(".lk-tab").includes(part), part);
  assert.match(rule(".lk-tab.lk-now"), /flex-shrink: 0;/);
  assert.match(rule(".lk-more"), /flex: none;/);
});

test("a row whose name leaves no room for its value is still a row, and never holds the wall up", () => {
  const sizes = panelSizes({ kick: "One", big: "Two", sub: "Three", rows: [] }, [["A name as long as the hub may ever send", "and a value with it"]], { steps: false, button: false });
  assert.equal(sizes.tight, false);
});

const placed = (/** @type {any} */ up = {}, /** @type {any} */ more = {}) => drawn({ places: placesView(places, { id: "home", tabs: [{ id: "next", name: "Five-a-side" }, { id: "outside", name: "Outside" }], tab: "next", steps: false, tone: "", ...up }), ...more });
const keys = (/** @type {Tree[]} */ trees) => all(trees, "lk-tile").map((one) => one.props["data-lk"]);

test("with places it's a row of them on top, four tiles and its tabs along the bottom, with no title, notes or bar of its own", () => {
  const one = placed({}, { notes: full.notes });
  assert.deepEqual(all(one, "lk-seat").map((seat) => seat.props["data-lk"]), ["place:home", "place:day", "place:play", "place:server", "place:settings", "tab:next", "tab:outside"]);
  assert.deepEqual(keys(one), ["page:music", "page:server"]);
  assert.deepEqual(all(one, "lk-now").map((seat) => seat.props["data-lk"]), ["place:home", "tab:next"]);
  for (const gone of ["lk-title", "lk-notes", "lk-note", "lk-bar"]) assert.deepEqual(all(one, gone), [], gone);
  assert.equal(all(one, "lk-mail")[0].props["data-lk"], "mail");
  assert.match(String(all(one, "lk-mail")[0].props["aria-label"]), /12/);
});

test("the little i is a button that says what it does, lights when it's open, and isn't there with nothing more to tell", () => {
  const [about] = all(placed(), "lk-about");
  assert.deepEqual([about.tag, about.props["data-lk"], about.props["aria-label"], about.props["aria-pressed"]], ["button", "more", "More about this", false]);
  assert.equal(all(placed({}, { more: true }), "lk-lit").length, 1);
  const bare = { ...full.home.tabs[0].body, rows: [] };
  assert.deepEqual(all(placed({}, { body: bare }), "lk-about"), []);
  assert.doesNotMatch(placed({}, { more: true }).map((one) => one.text).join(" "), /Tell me more|That’ll do/);
});

test("only the tile that's up moves, one that leads somewhere else has its corner, and the one that's up is lit", () => {
  const home = placed();
  assert.equal(all(home, "lk-corner").length, 2);
  const day = placed({ id: "sky", tabs: [{ id: "sky", name: "Tonight" }], tab: "sky" });
  assert.deepEqual([all(day, "lk-here").map((one) => one.props["data-lk"]), all(day, "lk-corner").length], [["page:sky"], 1]);
  const lives = (/** @type {Tree[]} */ trees) => all(trees, "lk-tile").filter((one) => one.inside.some((inner) => inner.props["data-lives"] === "yes")).map((one) => one.props["data-lk"]);
  assert.deepEqual([lives(home), lives(day)], [[], ["page:sky"]]);
});

test("a press on a place, a tile, a tab and the count each go to what they say", () => {
  /** @type {string[]} */
  const did = [];
  const on = { tab: (/** @type {string} */ id) => did.push(`tab ${id}`), more: () => did.push("more"), open: (/** @type {string} */ id) => did.push(`open ${id}`), mail: () => did.push("mail") };
  const one = tree(views.Frame({ view: view({ places: placesView(places, { id: "sky", tabs: [{ id: "sky", name: "Tonight" }, { id: "moon", name: "The moon" }], tab: "sky", steps: false, tone: "" }) }), acts: on }));
  const press = (/** @type {string} */ name, /** @type {string} */ key) => all(one, name).find((it) => it.props["data-lk"] === key)?.props.onClick();
  press("lk-seat", "place:play");
  press("lk-seat", "tab:moon");
  press("lk-seat", "page:overnight");
  press("lk-tile", "page:daymap");
  press("lk-mail", "mail");
  press("lk-about", "more");
  assert.deepEqual(did, ["open play", "tab moon", "open overnight", "open daymap", "mail", "more"]);
});
