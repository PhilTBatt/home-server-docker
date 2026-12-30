// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { buttonFor, buttonLines, canPick, closest, firstSpot, freshSteps, hintsFor, isControls, isMenu, litQuery, menuRows, mostLit, mostSaid, nearest, newScreenId, remoteCodes, remoteKeys, rowBeside, saidShort, screenQuery, scrolledTo, stepDos, targetOf, usualBy, ways } from "./wall-controls.js";
import { neverStarred } from "./wall-controls-show.js";

const wallJs = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
const css = readFileSync(new URL("./wall-controls.css", import.meta.url), "utf8");
const steps = readFileSync(new URL("../api/src/modules/controls/steps.ts", import.meta.url), "utf8");

/** @param {string} kind @param {string} key @param {number} left @param {number} top @param {number} [width] @param {number} [height] */
const at = (kind, key, left, top, width = 100, height = 50) => ({ kind, key, box: { left, top, width, height } });
const bar = ["next", "train", "server"].map((key, i) => at("tab", key, 64 + i * 160, 632, 150, 53));
const more = at("more", "more", 1038, 632, 178, 53);
const drawn = [at("spot", "out", 920, 130, 170, 210), at("spot", "print", 1090, 130, 170, 210), at("spot", "city", 920, 370, 170, 210), at("spot", "tram", 1090, 370, 170, 210)];
const home = [...drawn, ...bar, more];
const from = (/** @type {string} */ key, /** @type {import("./wall-controls.js").Way} */ way, list = home) => nearest(list, /** @type {any} */ (list.find((one) => one.key === key)), way)?.key ?? null;

test("a direction moves to the nearest thing that way, the straight one first, and to nothing at the edge", () => {
  assert.deepEqual([from("next", "right"), from("train", "right"), from("server", "right"), from("more", "right")], ["train", "server", "more", null]);
  assert.deepEqual([from("more", "left"), from("next", "left"), from("next", "down")], ["server", null, null]);
  assert.deepEqual([from("out", "right"), from("out", "down"), from("tram", "left"), from("tram", "up")], ["print", "city", "city", "print"]);
  assert.deepEqual([from("city", "down"), from("tram", "down"), from("more", "up")], ["more", "more", "tram"]);
  assert.equal(from("next", "up"), "city", "from the tabs up into the drawing, though nothing is straight above");
  const near = [at("spot", "a", 100, 100), at("spot", "aside", 210, 158), at("spot", "level", 420, 100)];
  assert.equal(from("a", "right", near), "level", "one in the same row beats one that's closer but a row down");
});

test("wherever the things on a page are, four directions reach every one of them from the first", () => {
  const crowd = Array.from({ length: 60 }, (_, i) => at("spot", `dot${i}`, 480 + (i % 12) * 14.7, 540 + Math.floor(i / 12) * 14, 32, 29));
  const mixed = [at("spot", "big", 480, 120, 560, 420), at("spot", "small", 700, 560, 40, 20), at("spot", "far", 1200, 90, 30, 30), ...bar, more];
  for (const list of [home, crowd, mixed, [...crowd, ...bar, more]]) {
    const first = /** @type {any} */ (firstSpot(list, { tab: null, tabs: list.filter((one) => one.kind === "tab").length }));
    const reached = new Set([first.key]);
    const queue = [first];
    for (let one = queue.shift(); one !== undefined; one = queue.shift()) {
      for (const way of ways) {
        const next = nearest(list, one, way);
        if (next !== null && !reached.has(next.key)) reached.add(next.key) && queue.push(next);
      }
    }
    assert.deepEqual(list.filter((one) => !reached.has(one.key)).map((one) => one.key), []);
  }
});

test("the thing nearest a place is by its middle, and there's none in an empty page", () => {
  assert.equal(closest(home, { left: 900, top: 380, width: 100, height: 100 })?.key, "city");
  assert.equal(closest([], { left: 0, top: 0, width: 1, height: 1 }), null);
});

test("the highlight starts on the tab that's up, or on the first thing in a drawing with no tabs, and a page with nothing has none", () => {
  assert.equal(firstSpot(home, { tab: "train", tabs: 3 })?.key, "train");
  assert.equal(firstSpot([...drawn, bar[0], more], { tab: "next", tabs: 1 })?.key, "out");
  assert.equal(firstSpot([more], { tab: null, tabs: 0 })?.key, "more");
  assert.equal(firstSpot([], { tab: null, tabs: 0 }), null);
  assert.equal(targetOf(home, { kind: "spot", key: "train" }), null, "a tab and a thing in the drawing with one name are two things");
});

const view = (/** @type {any} */ extra = {}) => ({ boot: "k3", n: 4, lead: true, ...extra });
const step = (/** @type {number} */ n, /** @type {any} */ extra = {}) => ({ n, do: "right", agoMs: 20, ...extra });

test("what the hub sends is taken only in its exact shape", () => {
  for (const good of [view(), view({ steps: [step(4)] }), view({ steps: [step(4, { do: "used", name: "Lamp on", away: true })], by: usualBy }), view({ by: null }), view({ ask: { id: "a1", can: false } }), view({ by: { kind: "pad", buttons: {}, names: { x: "Tell me more" } } })]) assert.equal(isControls(good), true, JSON.stringify(good));
  for (const bad of [null, [], "on", {}, view({ n: -1 }), view({ lead: "yes" }), view({ boot: 4 }), view({ steps: [step(4, { do: "unlock" })] }), view({ steps: Array(33).fill(step(4)) }), view({ steps: [step(4, { name: "x".repeat(81) })] }), view({ by: { kind: "pad" } }), view({ by: { kind: "pad", buttons: { a: { press: 4 } } } }), view({ ask: { id: "a1" } }), view({ ask: "a1" })]) assert.equal(isControls(bad), false, JSON.stringify(bad));
  const listed = /stepDos = [^[]*\[([^\]]+)\]/.exec(steps)?.[1] ?? /export type StepDo = ([^;]+);/.exec(steps)?.[1] ?? "";
  assert.deepEqual([...listed.matchAll(/"([a-z]+)"/g)].map((one) => one[1]).sort(), [...stepDos].sort(), "the hub's own list of what a press can be");
});

test("each press is done once, by the screen that's told to, and never one from before the page opened or the hub started again", () => {
  const sent = view({ n: 6, steps: [step(6, { do: "choose" }), step(5), step(4)] });
  assert.deepEqual(freshSteps(null, sent), [], "a page that has just opened does nothing with old presses");
  assert.deepEqual(freshSteps({ boot: "k3", n: 4 }, sent).map((one) => one.n), [5, 6], "in the order they were pressed");
  assert.deepEqual(freshSteps({ boot: "k3", n: 6 }, sent), []);
  assert.deepEqual(freshSteps({ boot: "k2", n: 1 }, sent), []);
  assert.deepEqual(freshSteps({ boot: "k3", n: 4 }, { ...sent, lead: false }), [], "another screen has them");
});

test("the strip says what the buttons do here, by his own buttons, and leaves out what would do nothing", () => {
  const all = { device: /** @type {const} */ ("pad"), by: null, choose: "Open", back: "Back", more: "Tell me more", all: true, menu: true };
  assert.deepEqual(hintsFor(all).map((one) => `${one.glyph} ${one.label}`), ["A Open", "B Back", "X Tell me more", "Y More", "☰ Menu"]);
  assert.deepEqual(hintsFor({ ...all, choose: null, back: null, more: null }).map((one) => one.glyph), ["Y", "☰"]);
  const swapped = { kind: "pad", buttons: { b: { press: "pick" }, a: { press: "close" }, y: { press: "music-next" } } };
  assert.deepEqual(hintsFor({ ...all, by: swapped }).map((one) => `${one.glyph} ${one.label}`), ["B Open", "A Back"]);
  assert.deepEqual(hintsFor({ ...all, device: "remote" }).map((one) => one.glyph), ["OK", "Back", "◀"]);
  assert.deepEqual(hintsFor({ ...all, device: "touch" }).map((one) => one.glyph), ["Tap", "Back"]);
  assert.equal(buttonFor(swapped, ["menu"]), null);
});

test("what every button does lists his own buttons in the order they're on the pad, holds and all", () => {
  const by = { kind: "pad", buttons: { rt: { press: "talk", hold: "talk" }, b: { press: "close", hold: "home" }, y: { press: "music-next" }, xbox: { press: "gone" }, ...Object.fromEntries(["dpad", "stick"].flatMap((part) => ways.map((way) => [`${part}-${way}`, { press: `menu-${way}` }]))), "rstick-left": { press: "previous-page" } }, names: { "music-next": "Next song" } };
  /** @type {Record<string, string>} */
  const here = { close: "Back", home: "Go Home", talk: "Hold to talk to Jarvis", "previous-page": "Previous page" };
  assert.deepEqual(buttonLines(by, (move) => here[move] ?? null).map((one) => `${one.glyph}: ${one.says}`), ["D-pad or Left stick: Move the highlight", "Right stick: Left: Previous page", "B: Back; held, go Home", "Y: Next song", "RT: Hold to talk to Jarvis"]);
});

const item = (/** @type {string} */ id, /** @type {any} */ extra = {}) => ({ id, title: id, do: { open: id }, ...extra });
const menu = { sections: [{ id: "favourites", title: "Favourites", tone: "next", items: [item("server", { star: true })] }, { id: "pages", title: "Every page", tone: "civic", items: [item("home", { do: { home: true } }), item("train", { group: "Trains" }), item("departures", { group: "Trains" }), item("weather", { group: "weather" })] }, { id: "music", title: "Music", tone: "media", items: [item("next", { do: { run: "music-next" } })] }] };

test("the menu has his favourites first, then what can be looked into, with the pages under their folders", () => {
  assert.equal(isMenu(menu), true);
  for (const bad of [null, {}, { sections: [{ id: "pages" }] }, { sections: [{ id: "x", title: "X", tone: "next", items: [item("a", { do: { fetch: "/api" } })] }] }]) assert.equal(isMenu(bad), false);
  assert.deepEqual(menuRows(menu, null).map((row) => `${row.kind} ${row.id}`), ["item server", "section pages", "section music"]);
  assert.deepEqual(menuRows(menu, "pages").map((row) => `${row.kind} ${row.title}`), ["item home", "heading Trains", "item train", "item departures", "item weather"]);
  assert.deepEqual(menuRows(menu, "gone"), []);
  const rows = menuRows(menu, "pages");
  assert.deepEqual([rowBeside(rows, "home", 1), rowBeside(rows, "train", -1), rowBeside(rows, "weather", 1), rowBeside(rows, "nothere", 1), rowBeside([], null, 1)], ["train", "home", "home", "home", null], "headings are stepped over, and it goes round");
  assert.equal(rows.filter(canPick).length, 4);
});

test("a page called the same as its group is under that group's heading with the rest, and on its own needs none", () => {
  const pages = [item("home", { title: "Home", group: "Home" }), item("daymap", { title: "Your day", group: "Your day" }), item("calendar", { group: "Your day" }), item("settings", { title: "Settings", group: "Settings" })];
  assert.deepEqual(menuRows({ sections: [{ id: "pages", title: "Every page", tone: "civic", items: pages }] }, "pages").map((row) => `${row.kind} ${row.title}`), ["item Home", "heading Your day", "item Your day", "item calendar", "item Settings"]);
});

test("a long name across the top of a sheet goes onto a second line and is never cut", () => {
  const rule = /\n\.ct-title \{([^}]*)\}/.exec(css)?.[1] ?? "";
  assert.match(rule, /overflow-wrap: anywhere/);
  assert.doesNotMatch(rule, /nowrap|ellipsis/);
});

test("the pages a press never offers to keep are the ones the hub never keeps", () => {
  const listed = /export const cardOnlyPages[^=]*= \[([^\]]*)\]/.exec(readFileSync(new URL("../api/src/modules/wall/pages.ts", import.meta.url), "utf8"));
  assert.deepEqual(neverStarred, [...(listed?.[1] ?? "").matchAll(/"([a-z]+)"/g)].map(([, id]) => id));
});

test("a long menu scrolls only as far as it must to keep what's picked in sight with a row beyond it", () => {
  assert.deepEqual([scrolledTo(0, 50, 500, 1_000, 0), scrolledTo(300, 50, 500, 1_000, 0), scrolledTo(450, 50, 500, 1_000, 0), scrolledTo(950, 50, 500, 1_000, 0), scrolledTo(300, 50, 500, 1_000, 500), scrolledTo(100, 50, 500, 300, 80)], [0, 0, 50, 500, 250, 0]);
});

test("the remote's keys and its coloured ones each have one thing to do, by name or by the TV's own number", () => {
  assert.deepEqual(["ArrowUp", "Enter", "GoBack", "ColorF0Red"].map((key) => remoteKeys[key]), ["up", "choose", "back", "menu"]);
  assert.deepEqual([461, 403].map((code) => remoteCodes[code]), ["back", "menu"], "webOS sends Back as 461 with no name");
  for (const word of [...Object.values(remoteKeys), ...Object.values(remoteCodes)]) assert.ok(/** @type {readonly string[]} */ (stepDos).includes(word), word);
});

test("a screen tells the hub only its made-up name, the last press it did and what it has up", () => {
  assert.match(newScreenId(), /^[a-z0-9]{12}$/);
  assert.equal(newScreenId(() => 0), "aaaaaaaaaaaa");
  const none = { step: null, usedMs: null, drawer: null, on: null, ask: null };
  assert.equal(screenQuery("abc", none, false), "&screen=abc");
  assert.equal(screenQuery("abc", { step: 4, usedMs: 20, drawer: "menu", on: "page-a b", ask: "q1" }, true), "&screen=abc&step=4&hidden=yes&used=20&drawer=menu&on=page-a%20b&ask=q1");
  assert.doesNotMatch(wallJs, /localStorage[^\n]*screenName/);
});

test("what's highlighted goes with the screen's name, in words or as a page's name, short enough for an address and never half a letter", () => {
  const none = { step: null, usedMs: null, drawer: null, on: null, ask: null };
  assert.equal(screenQuery("abc", { ...none, lit: null }, false), "&screen=abc");
  assert.equal(screenQuery("abc", { ...none, lit: { words: "Tomorrow & after" } }, false), "&screen=abc&lit=Tomorrow%20%26%20after");
  assert.equal(screenQuery("abc", { ...none, lit: { page: "weather" } }, false), "&screen=abc&litpage=weather");
  assert.equal(decodeURIComponent(litQuery({ words: "\u{1F600}".repeat(60) })), `&lit=${"\u{1F600}".repeat(mostLit)}`);
});

test("words on the strip are one short line", () => {
  assert.equal(saidShort("  Nothing\n that   way "), "Nothing that way");
  assert.equal(saidShort("x".repeat(200)).length, mostSaid);
});

test("the highlight is bright, ringed twice, moves by being slid and never laid out again, holds still when asked to, and uses nothing the TV's browser is too old for", () => {
  const ring = /\.ct-ring \{([^}]*)\}/.exec(css)?.[1] ?? "";
  assert.match(ring, /border: \d+px solid #fff;/);
  assert.match(ring, /outline: \d+px solid #ffc857;/);
  assert.match(ring, /transition: transform [\d.]+s ease-out;/, "never its size too, which lays the page out again on every frame");
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.doesNotMatch(css, /@container|@starting-style|anchor\(|:has\(|text-wrap: pretty|interpolate-size|field-sizing|linear\(0/, "webOS 25 is Chromium 120");
  assert.doesNotMatch(css, /backdrop-filter|filter: blur/, "nothing that costs a slow screen a frame");
});

test("nothing in the drawer's own look brings it back once it's shut", () => {
  const shows = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, , body]) => /(?:^|[\s;])display:/.test(body) && !/display:\s*none/.test(body)).flatMap(([, names]) => names.split(",").map((name) => name.trim()));
  assert.ok(shows.includes(".ct-drawer"));
  assert.deepEqual(shows.filter((name) => /\.ct-(?:drawer|ring|shade|strip)(?:[.:[][^ ]*)$/.test(name) && !name.includes(":not([hidden])")), []);
});

test("the mouse's click reaches the drawing only on the wall's own screen, never on the phone's copy or while a hold there talks, and leaves the page's buttons to their own", () => {
  const from = wallJs.indexOf('byId("look").addEventListener("click"');
  const listener = wallJs.slice(from, wallJs.indexOf("\n});", from));
  assert.ok(from > 0);
  assert.match(listener, /if \(touching \|\| document\.body\.classList\.contains\("wcast-talk"\)\) return;/);
  assert.match(listener, /event\.target\.closest\("button"\) !== null\) return;/);
  assert.match(listener, /controls\.click\(/);
  assert.doesNotMatch(listener, /fetch|newLook\.tap/);
  assert.match(wallJs, /function controlTargets\(\) \{\n {2}if \(!login\.hidden \|\| !setup\.hidden\) return \[\];/);
});
