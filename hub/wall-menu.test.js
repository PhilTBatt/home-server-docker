// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";
import { bubbleAround, bubbleFor } from "./wall-cards.js";
import { look } from "./wall-look-settings.js";
import { lookScale, spotTargets } from "./wall-look.js";
import { isPad, menuSpots, menuTiles, moreQuery, moreWord, padAims, padBubblePad, padHolds, padKeepMs, padKey, padShown, padSpot, padSteps, refusedFrom, refusedMostChars, refusedMostMs, refusedNow } from "./wall-menu.js";
import { pageMapView } from "./wall-pages.js";

const wallJs = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
const wallCss = readFileSync(new URL("./wall.css", import.meta.url), "utf8");
const lowCss = readFileSync(new URL("./wall-low-power.css", import.meta.url), "utf8");
const menuJs = readFileSync(new URL("./wall-menu.js", import.meta.url), "utf8");
const apiTv = readFileSync(new URL("../api/src/modules/gadgets/tv-moves.ts", import.meta.url), "utf8");

test("what the hub says about the pad is taken only in its exact shape", () => {
  for (const good of [{ at: null, pick: 0, more: 0 }, { at: "train", pick: 3, more: 12 }, { at: "folderday", pick: 0, more: 1 }]) assert.equal(isPad(good), true, JSON.stringify(good));
  for (const bad of [null, undefined, "pad", [], {}, { at: null, pick: 0 }, { at: null, pick: 0, more: 0, extra: 1 }, { at: "Train", pick: 0, more: 0 }, { at: "page-train", pick: 0, more: 0 }, { at: "<b>", pick: 0, more: 0 }, { at: 4, pick: 0, more: 0 }, { at: null, pick: -1, more: 0 }, { at: null, pick: 1.5, more: 0 }, { at: null, pick: "1", more: 0 }, { at: null, pick: 0, more: null }, { at: "a".repeat(21), pick: 0, more: 0 }]) assert.equal(isPad(bad), false, JSON.stringify(bad));
});

test("a pick or a Tell me more is done once, when its count goes up, and never for the first thing a screen hears or after the hub restarts", () => {
  const at = (pick = 0, more = 0) => ({ at: null, pick, more });
  assert.deepEqual(padSteps(null, at(7, 7)), { pick: false, more: 0 }, "a screen that has just loaded does nothing with what's already happened");
  assert.deepEqual(padSteps(at(7, 7), null), { pick: false, more: 0 });
  assert.deepEqual(padSteps(at(1, 1), at(1, 1)), { pick: false, more: 0 });
  assert.deepEqual(padSteps(at(1, 1), at(2, 1)), { pick: true, more: 0 });
  assert.deepEqual(padSteps(at(1, 1), at(1, 2)), { pick: false, more: 1 });
  assert.deepEqual(padSteps(at(1, 1), at(4, 3)), { pick: true, more: 0 }, "two Tell me mores between looks cancel out, as they would on the screen");
  assert.deepEqual(padSteps(at(1, 1), at(1, 4)), { pick: false, more: 1 });
  assert.deepEqual(padSteps(at(9, 9), at(0, 0)), { pick: false, more: 0 }, "the hub starting again counts from nothing, and nothing is done");
});

const cells = [
  { name: "Home", tone: "next", pages: [{ name: "Home", open: "home" }] },
  { name: "Trains", tone: "civic", pages: [{ name: "Trains", open: "train" }, { name: "Departures", open: "departures" }] },
  { name: "Settings", tone: "stone", pages: [{ name: "Settings", open: "settings" }] },
];

test("in the new look the highlight sits on the page's own name in Every page: the same spot the drawing gives, added to the targets only while the pad's menu is on it", () => {
  const spots = /** @type {NonNullable<typeof look.spots>} */ (look.spots)(/** @type {any} */ ({ draw: { kind: "pages", cells } }));
  assert.equal(spots.length, 4);
  assert.deepEqual(menuSpots(null, spots, [], lookScale), []);
  assert.deepEqual(menuSpots("nothere", spots, [], lookScale), []);
  const [target] = menuSpots("departures", spots, [], lookScale);
  assert.deepEqual(target, spotTargets(spots.filter((spot) => spot.open === "departures"))[0], "the same box the look's own targets would have");
  assert.equal(target.key, padKey("departures"));
  assert.deepEqual(menuSpots("departures", spots, [target], lookScale), [], "it's never listed twice, so the phone's own drawing of the wall keeps one");
  assert.deepEqual(menuSpots("train", [{ key: "page-train", box: [0, 0, 10, 10], tab: "train" }], [], lookScale), [], "only a spot that opens that page counts");
  const all = cells.flatMap((cell) => cell.pages).flatMap((page) => menuSpots(page.open, spots, [], lookScale));
  const centres = all.map((one) => padSpot(one.key.slice(5), all));
  assert.equal(new Set(centres.map((one) => `${one?.x},${one?.y}`)).size, 4, "every entry has its own place");
  for (const [i, one] of all.entries()) {
    const spot = /** @type {{ x: number, y: number }} */ (centres[i]);
    assert.equal(bubbleFor(spot, all.map((other) => other.box)), i, "the wall's own pointer, put there, reaches that entry and no other");
    const ring = bubbleAround(one.box, padBubblePad);
    assert.ok(ring.width >= 200 && ring.height >= 32, `the ring is ${ring.width} by ${ring.height}, big enough to see from the sofa`);
    assert.ok(ring.left >= 0 && ring.top >= 0 && ring.left + ring.width <= 1280 && ring.top + ring.height <= 720);
  }
});

test("in the old look the highlight sits on a page's tile, or on a folder's whole panel while the folders are showing", () => {
  const map = { kind: /** @type {const} */ ("pages"), guest: false, hidden: 0, open: null, pages: [], folders: [{ id: "folderday", title: "Your day", say: "my day", count: 3, sections: [{ name: "Trains", say: "trains", count: 2 }, { name: "Weather", say: "weather", count: 1 }] }, { id: "folderserver", title: "The server", say: "server", count: 1, sections: [{ name: "Health", say: "health", count: 1 }] }] };
  const view = pageMapView(map);
  const tiles = view.panels.flatMap((panel) => panel.tiles.map((tile, i) => ({ id: tile.id, box: { left: panel.x + 10 + i * 100, top: panel.y + 50, width: 90, height: 58 }, panel: { left: panel.x, top: panel.y, width: 592, height: panel.height } })));
  assert.deepEqual(tiles.map((tile) => tile.id), ["folderday0", "folderday1", "folderserver0"]);
  assert.deepEqual(menuTiles("folderday", tiles), [{ kind: "spot", key: "page-folderday", box: tiles[0].panel }]);
  assert.deepEqual(menuTiles("folderserver", tiles), [{ kind: "spot", key: "page-folderserver", box: tiles[2].panel }]);
  assert.deepEqual(menuTiles("folder", tiles), [], "part of a folder's name isn't that folder");
  assert.deepEqual(menuTiles(null, tiles), []);
  const inside = [{ id: "train", box: { left: 40, top: 130, width: 180, height: 58 }, panel: { left: 32, top: 83, width: 592, height: 200 } }, { id: "trainrun", box: { left: 230, top: 130, width: 180, height: 58 }, panel: { left: 32, top: 83, width: 592, height: 200 } }];
  assert.deepEqual(menuTiles("train", inside), [{ kind: "spot", key: "page-train", box: inside[0].box }], "a page's own tile, not the panel and not a page whose name starts the same");
  assert.deepEqual(menuTiles("trainrun", inside), [{ kind: "spot", key: "page-trainrun", box: inside[1].box }]);
  assert.deepEqual(menuTiles("weather", inside), []);
  assert.deepEqual(padSpot("train", menuTiles("train", inside)), { x: 130, y: 159 });
  assert.equal(padSpot("train", []), null);
  assert.equal(padSpot(null, menuTiles("train", inside)), null);
});

test("the pointer is put on the highlight when it moves, and kept alive while the menu's up without redrawing every tick", () => {
  const spot = { x: 100, y: 200 };
  assert.equal(padAims(null, spot, 0, 10), false);
  assert.equal(padAims(spot, { x: 90, y: 200 }, 0, 10), true);
  assert.equal(padAims(spot, { ...spot }, 1_000, 1_500), false);
  assert.equal(padAims(spot, { ...spot }, 1_000, 1_000 + padKeepMs), true);
  assert.equal(padAims(spot, { ...spot }, -Infinity, 0), true);
  const idle = Number(/export const pointerIdleMs = ([\d_]+);/.exec(readFileSync(new URL("./wall-cards.js", import.meta.url), "utf8"))?.[1].replace(/_/g, ""));
  assert.ok(padKeepMs + 1_000 < idle, "kept alive well inside the time the pointer takes to fade, with the wall's one-second tick");
});

test("while the pad's ring is up the TV remote's arrows leave it where it is, so one thing moves the ring, and with no ring they move the pointer as before", () => {
  for (const key of ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]) assert.deepEqual([padHolds(true, key), padHolds(false, key)], [true, false], key);
  for (const key of ["Enter", "Escape", "Backspace", "a", " ", "GoBack"]) assert.equal(padHolds(true, key), false, `${key} is still the remote's`);
  assert.match(wallJs, /  if \(padHolds\(padShown\(padNow\.at, targets\(\)\), event\.key\)\) \{\n    event\.preventDefault\(\);\n    return true;\n  \}\n  const moved = movePointer\(/, "the arrows are held before the pointer is moved");
  assert.ok(wallJs.indexOf("if (newLook.key(event.key, showing))") < wallJs.indexOf("if (padHolds(padShown(padNow.at, targets()), event.key))"), "the new look's own keys, the tabs among them, still come first");
});

test("the arrows and the pointer are the pad's only while this screen draws its ring: a map closed here by the remote's Back gives them straight back, though the hub still has the ring up", () => {
  const tiles = [{ id: "train", box: { left: 100, top: 100, width: 60, height: 40 }, panel: null }];
  const mapUp = menuTiles("train", tiles);
  const mapShut = [{ kind: "item", key: "page-train", box: tiles[0].box }];
  assert.deepEqual([padShown("train", mapUp), padShown("train", mapShut), padShown("train", []), padShown(null, mapUp)], [true, false, false, false]);
  for (const key of ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]) assert.deepEqual([padHolds(padShown("train", mapUp), key), padHolds(padShown("train", []), key)], [true, false], key);
  assert.match(wallJs, /function showPad\(\) \{\n  stage\.classList\.toggle\("pad-on", padShown\(padNow\.at, targets\(\)\)\);\n\}/, "the thick ring and the hidden pointer follow the same question");
  assert.match(wallJs, /function aimPad\(now\) \{\n  showPad\(\);/, "asked again on every tick, which a Back on the remote runs at once");
  assert.doesNotMatch(wallJs, /"pad-on", padNow\.at/);
  assert.doesNotMatch(wallJs, /padHolds\(padNow\.at/);
});

test("a screen says whether the page it has up draws a Tell me more as one of two fixed words, only in the new look, and asks again when that changes", () => {
  assert.deepEqual([moreWord(true, [{ kind: "tab" }, { kind: "more" }]), moreWord(true, [{ kind: "tab" }]), moreWord(true, []), moreWord(false, [{ kind: "more" }])], ["yes", "no", "no", null]);
  assert.deepEqual([moreQuery("yes"), moreQuery("no"), moreQuery(null), moreQuery(/** @type {never} */ ("<b>"))], ["&more=yes", "&more=no", "", ""]);
  assert.match(wallJs, /if \(moreWord\(newLook\.covers\(\), targets\(\)\) !== moreTold\.word\) moreTold\.again\.abort\(\);\n  aimPad\(now\);/, "the tick drops a read that said the wrong thing");
  assert.match(wallJs, /if \(again\.signal\.aborted\) continue;\n      state\.jarvisFailures\+\+;/, "and a read dropped for that is asked again at once, never counted as the hub failing");
  assert.doesNotMatch(wallJs, /AbortSignal\.any/);
});

test("every tile of the old map carries its page's name for the highlight to find, written as an attribute and never as markup", async () => {
  const built = await build({ entryPoints: [new URL("./src/wall-pages-view.tsx", import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
  const { PageMapPanels } = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
  /** @param {any} node @returns {string[]} */
  const ids = (node) => {
    if (Array.isArray(node)) return node.flatMap(ids);
    if (node === null || typeof node !== "object") return [];
    if (typeof node.type === "function") return ids(node.type(node.props));
    return [...(typeof node.props["data-pm"] === "string" ? [node.props["data-pm"]] : []), ...ids(node.props.children)];
  };
  const view = pageMapView({ kind: "pages", guest: false, hidden: 0, pages: [{ id: "train", title: "Trains", say: "trains", full: true, private: false }, { id: "server", title: "Server", say: null, full: true, private: true }] });
  assert.deepEqual(ids(PageMapPanels({ view })).sort(), ["server", "train"]);
});

test("the wall has one highlight and one picker: the pad's goes through targets(), the pointer's own bubble and openReached, and all the screen ever tells the hub is a yes or no about Tell me more", () => {
  assert.match(wallJs, /list\.push\(\.\.\.menuSpots\(padNow\.at, newLook\.show\.stage\?\.spots\(\) \?\? \[\], list, lookScale\)\);/);
  assert.match(wallJs, /if \(stage\.classList\.contains\("listed"\)\) list\.push\(\.\.\.menuTiles\(padNow\.at, /);
  assert.match(wallJs, /const spot = padSpot\(padNow\.at, targets\(\)\);/);
  assert.match(wallJs, /if \(did\.pick && pointerShown\(pages\.movedAt, now\) && login\.hidden && setup\.hidden\) openReached\(now\);/);
  assert.match(wallJs, /if \(did\.more > 0 && targets\(\)\.some\(\(one\) => one\.kind === "more"\)\) newLook\.tap\(\{ kind: "more", key: "more" \}\);/);
  assert.match(wallJs, /aimPad\(now\);\n  drawPointer\(now\);/);
  assert.match(wallJs, /takePages\(jarvis\);\n      followPad\(/);
  assert.doesNotMatch(menuJs, /fetch\(|document\.|window\.|innerHTML|localStorage/);
  assert.doesNotMatch(wallJs, /api\/gadgets/);
  assert.match(wallJs, /fetch\(`\/api\/wall\/jarvis\?after=\$\{state\.seq\}&private=\$\{encodeURIComponent\(pages\.privateNow\.join\(","\)\)\}\$\{moreQuery\(moreTold\.word\)\}`, /, "the yes or no rides on the read the screen already makes");
  assert.equal((wallJs.match(/moreQuery\(/g) ?? []).length, 1);
  assert.doesNotMatch(wallJs, /method: "(POST|PUT|DELETE)"[^\n]*(pad|more)/i);
  assert.match(apiTv, /export type PadView = \{ at: string \| null; pick: number; more: number \} & RefusedView;/, "the shape the screen checks is the one the hub sends");
});

test("the highlight is thick, bright and ringed twice so it shows on any page from across the room, moves fast, and holds still on a low-power screen", () => {
  const rule = /** @param {string} selector @param {string} [css] */ (selector, css = wallCss) => new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\{([^}]*)\\}`).exec(css)?.[1] ?? "";
  const on = rule(".stage.pad-on .bubble");
  assert.match(on, /border: 3px solid #fff;/);
  assert.match(on, /box-shadow: 0 0 0 3px var\(--accent\), 0 0 22px 4px var\(--accent\);/);
  assert.match(on, /background: rgba\(255, 255, 255, 0\.16\);/);
  assert.match(on, /transition: left 0\.12s ease, top 0\.12s ease/);
  assert.match(rule(".stage.pad-on .bubble.on"), /animation: pad-pulse 1\.4s ease-in-out infinite;/);
  assert.match(rule("body.low-power .stage.pad-on .bubble.on", lowCss), /animation: none;/);
  assert.match(rule("body.low-power .stage.pad-on .bubble", lowCss), /transition: none;/);
  assert.match(wallCss, /\.stage\.pad-on \.pointer,\n\.stage\.pad-on \.trail,\n\.stage\.pad-on \.fit-chip \{\n  display: none;\n\}/);
  assert.doesNotMatch(wallCss.slice(wallCss.indexOf(".stage.pad-on"), wallCss.indexOf("@keyframes pad-pulse") + 400), /color-mix|:has\(|@container|inset:/, "nothing newer than the rest of the wall's styles use");
});

const apiWords = readFileSync(new URL("../api/src/modules/gadgets/refused-words.ts", import.meta.url), "utf8");
const lookCss = readFileSync(new URL("./wall-look.css", import.meta.url), "utf8");
const wallHtml = readFileSync(new URL("./wall.html", import.meta.url), "utf8");

test("a refused press's words come with the pad in one exact shape, no longer than the hub sends and no longer lived than its three seconds", () => {
  const pad = { at: null, pick: 0, more: 0 };
  const said = "Hold to talk is switched off";
  assert.equal(isPad({ ...pad, refused: { said, leftMs: 3_000 } }), true);
  for (const refused of [null, undefined, said, {}, { said }, { said, leftMs: 3_001 }, { said, leftMs: -1 }, { said, leftMs: 1.5 }, { said: "", leftMs: 5 }, { said: "x".repeat(refusedMostChars + 1), leftMs: 5 }, { said, leftMs: 5, more: 1 }]) assert.equal(isPad({ ...pad, refused }), false, JSON.stringify(refused));
  assert.equal(Number(/export const refusedShownMs = ([\d_]+);/.exec(apiWords)?.[1].replace(/_/g, "")), refusedMostMs);
  assert.match(apiWords, /export type RefusedView = \{ refused\?: \{ said: string; leftMs: number \} \};/);
});

test("the words are up for as long as the hub says is left, on a screen that was already on or has just loaded, and never in a lockdown", () => {
  const pad = { at: null, pick: 0, more: 0 };
  const up = refusedFrom({ ...pad, refused: { said: "No", leftMs: 1_200 } }, 5_000);
  assert.deepEqual(up, { said: "No", until: 6_200 });
  assert.deepEqual([refusedNow(up, 5_000, false), refusedNow(up, 6_199, false), refusedNow(up, 6_200, false), refusedNow(up, 5_000, true), refusedNow(null, 5_000, false)], ["No", "No", "", "", ""]);
  assert.deepEqual([refusedFrom(pad, 5_000), refusedFrom(null, 5_000)], [null, null], "a read with none takes them down");
  assert.match(wallJs, /  padNow\.refused = refusedFrom\(next, now\);/);
  assert.match(wallJs, /const words = refusedNow\(padNow\.refused, now, lockedDown\(state\.picture\) \|\| lockedDown\(state\.jarvis\)\);/);
  assert.match(wallJs, /setTimeout\(\(\) => showRefused\(Date\.now\(\)\), padNow\.refused\.until - now\);/, "taken down on time, not at the next tick");
  assert.match(wallJs, /drawPointer\(now\);\n  showRefused\(now\);/);
});

test("the words are plain text, big enough for across the room, over both looks, and nothing about them moves", () => {
  assert.match(wallHtml, /<p id="pad-said" class="pad-said" role="status" hidden><\/p>/);
  assert.match(wallJs, /const box = byId\("pad-said"\);\n  setText\(box, words\);/);
  const rule = /\.pad-said \{([^}]*)\}/.exec(wallCss)?.[1] ?? "";
  assert.ok(Number(/font-size: (\d+)px;/.exec(rule)?.[1]) >= 32, "32 of the wall's 720 lines, near 3 cm on a 43 inch TV");
  assert.ok(Number(/z-index: (\d+);/.exec(rule)?.[1]) > 45, "over the new look and its notes");
  assert.doesNotMatch(rule, /transition|animation/, "so there's nothing for a low-power screen to stop");
  assert.match(wallCss, /\.pad-said\[hidden\] \{\n  display: none;\n\}/);
  assert.match(lookCss, /#stage\.lk-on > :not\(#look\)[^{]*:not\(\.pad-said\)[^{]*\{\n  display: none !important;/);
});
