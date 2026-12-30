// @ts-check
import "./quick-clock.js";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { classed, happens, hubWith, kept, lib, studio, tap, Thing, wait } from "./pc-rig.js";

const [coding, server] = lib.starters;
const paid = { ...coding.build, budget: 123_400, parts: coding.build.parts.map((/** @type {any} */ one, /** @type {number} */ at) => (at === 0 ? { ...one, have: "bought", paid: 7_777 } : at === 1 ? { ...one, have: "owned" } : one)) };
const saved = { "0000000a": { name: "Attic tower", build: paid }, "0000000b": { name: "Shed box", build: server.build } };
const outside = { inside: false, tab: "build", moved: false };
const says = (/** @type {string} */ words) => (/** @type {Thing} */ one) => one.nodeName === "button" && (one.textContent === words || one.attributes["aria-label"] === words);
const starts = (/** @type {string} */ words) => (/** @type {Thing} */ one) => one.nodeName === "button" && one.textContent.startsWith(words);
const press = async (/** @type {Thing} */ root, /** @type {(one: Thing) => boolean} */ which) => {
  tap(root, which);
  await wait(30);
};
const all = (/** @type {Thing} */ root, /** @type {string} */ name) => {
  /** @type {Thing[]} */
  const found = [];
  root.find((one) => (classed(name)(one) && found.push(one), false));
  return found;
};
const text = (/** @type {Thing} */ root, /** @type {string} */ name) => root.find(classed(name))?.textContent ?? null;
const tab = (/** @type {Thing} */ root) => root.find((one) => one.attributes["aria-selected"] === "true")?.textContent ?? null;
const door = (/** @type {Thing} */ root) => root.find(classed("stu-door")) !== null;

/** @param {import("node:test").TestContext} t @param {string} first */
function mode(t, first) {
  const was = globalThis.fetch;
  const now = { mode: first };
  globalThis.fetch = /** @type {any} */ (async (/** @type {string} */ path) => (path === "/api/mode" ? { ok: true, status: 200, json: async () => now } : { ok: false, status: 404, json: async () => ({}) }));
  t.after(() => (globalThis.fetch = was));
  return now;
}

test("opened plainly it's the front page: his last build to carry on with, ready-made, lessons, empty, his others and the six studios", async (t) => {
  const root = await studio(t, { hub: hubWith(saved), start: outside });
  assert.equal(door(root), true);
  assert.equal(text(root, "stu-last-name"), "Attic tower");
  assert.ok(root.find(classed("stu-last-picture"))?.find(classed("pc-picture")) !== null, "drawn from the build itself");
  assert.deepEqual(all(/** @type {Thing} */ (root.find(classed("stu-last-ways"))), "stu-button").map((one) => one.textContent), ["Build", "Try it", "For real"]);
  assert.deepEqual(all(root, "stu-card-name").map((one) => one.textContent), ["Ready-made", "Lessons", "Empty"]);
  assert.deepEqual(all(root, "stu-piece-name").map((one) => one.textContent), ["Attic tower", "Shed box"]);
  assert.equal(all(root, "stu-strip-one").length, 6);
  assert.equal(root.find((one) => one.attributes["aria-label"] === "Back to the hub")?.attributes.href, "/#studios");
  await press(root, says("Try it"));
  assert.deepEqual([door(root), tab(root), text(root, "stu-title-words")], [false, "Try it", "Attic tower"]);
});

test("with nothing saved the front page has only the three ways in, and each goes where it says", async (t) => {
  const root = await studio(t, { hub: hubWith({}), start: outside });
  assert.deepEqual([root.find(classed("stu-last")), root.find(classed("stu-yours"))], [null, null]);
  await press(root, starts("Empty"));
  assert.deepEqual([door(root), tab(root), text(root, "stu-grip-words")], [false, "Build", "No parts yet"]);
  assert.match(root.textContent, /Start with the case: everything else goes inside it\./);
  await press(root, says("Back to the front page"));
  assert.equal(door(root), true);
  await press(root, starts("Ready-made"));
  assert.deepEqual(all(root, "pc-ready-one").map((one) => one.attributes["aria-label"]), lib.starters.map((/** @type {any} */ one) => `Open a copy of ${one.name}`));
  await press(root, says("Open a copy of Quiet home server"));
  assert.deepEqual([door(root), text(root, "stu-title-words")], [false, "Quiet home server"]);
  await press(root, says("Back to the front page"));
  await press(root, starts("Lessons"));
  assert.match(String(text(root, "pc-sheet")), /11/);
});

test("one asked for in the address opens straight inside, on what was asked for", async (t) => {
  const root = await studio(t, { hub: hubWith(saved), open: "0000000b" });
  assert.deepEqual([door(root), tab(root), text(root, "stu-title-words")], [false, "Build", "Shed box"]);
  const entry = readFileSync(new URL("./src/pc.tsx", import.meta.url), "utf8");
  assert.ok(entry.indexOf("placeAt(tabs, location)") < entry.indexOf("arrive(window)"), "the address is read before arrive drops it");
  assert.match(entry, /<Studio open=\{wanted\} start=\{start\}/);
});

test("the tabs keep one bench between them, and the front page brings back the tab he was last on", async (t) => {
  const root = await studio(t, { hub: hubWith(saved) });
  const bench = root.find(classed("pc-bench"));
  assert.ok(bench !== null);
  for (const [name, title] of [["Try it", "What happens"], ["For real", "2 of 8 got"], ["Build", "8 parts, 1 to look up"], ["For real", "2 of 8 got"]]) {
    await press(root, says(name));
    assert.deepEqual([tab(root), text(root, "stu-grip-words")], [name, title]);
    assert.equal(root.find(classed("pc-bench")), bench, "the very same bench");
  }
  await press(root, says("Back to the front page"));
  await press(root, says("Carry on with Attic tower"));
  assert.equal(tab(root), "For real");
});

test("the shelf on Build has a line for every part with what fits, what clashes and what's missing, and a tapped one gives its choices, sizes and price", async (t) => {
  mode(t, "home");
  const [tall] = coding.build.parts.filter((/** @type {any} */ one) => one.kind === "cooler");
  const build = { ...coding.build, parts: coding.build.parts.map((/** @type {any} */ one) => (one === tall ? { ...one, facts: { ...one.facts, heightMm: 400 } } : one)) };
  const root = await studio(t, { hub: hubWith({ "0000000a": { name: "Attic tower", build } }) });
  assert.match(String(text(root, "stu-grip-words")), /^8 parts, 1 clash$/);
  const rows = () => all(root, "pc-row-part").map((one) => one.textContent);
  assert.equal(rows().length, 10, "eight parts, the graphics card it hasn't got, and the cables");
  assert.ok(rows().some((one) => one === `Cooler${tall.name}Clashes`));
  assert.ok(rows().some((one) => /^Memory.+Fits$/.test(one)));
  assert.ok(rows().includes("GraphicsAdd"));
  await press(root, (one) => classed("pc-row-part")(one) && one.textContent.startsWith("Cooler"));
  const panel = /** @type {Thing} */ (root.find(classed("pc-panel")));
  assert.match(panel.textContent, /400 mm/);
  assert.ok(root.find(classed("pc-ring")) !== null, "and it's ringed on the bench");
  for (const words of ["Swap", "Move", "Remove"]) assert.ok(panel.find(says(words)) !== null, words);
  assert.match(String(text(panel, "pc-price")), /^price/);
  await press(root, says("Back to the parts"));
  assert.deepEqual([root.find(classed("pc-panel")), rows().length], [null, 10]);
});

test("cables are picked, plugged by themselves and put away from the shelf", async (t) => {
  const bare = { ...coding.build, plugs: [] };
  const root = await studio(t, { hub: hubWith({ "0000000a": { name: "Attic tower", build: bare } }) });
  await press(root, starts("Cables"));
  assert.equal(text(root, "stu-grip-words"), "Cables");
  await press(root, starts("Plug the obvious"));
  assert.ok(JSON.parse(kept.get("pc-unsaved") ?? "").build.plugs.length > 0);
  await press(root, says("Done with cables"));
  assert.match(String(text(root, "stu-grip-words")), /^8 parts/);
});

test("Try it says what happens as it's turned on, and a change to the build turns it off again", async (t) => {
  const root = await studio(t, { hub: hubWith(saved) });
  await press(root, says("Try it"));
  assert.equal(root.find(classed("pc-boot-stages")), null, "nothing's run until it's pressed");
  await press(root, says("Turn on"));
  for (let turn = 0; turn < 400 && !/^It starts/.test(String(text(root, "stu-grip-words"))); turn += 1) await wait(10);
  assert.match(String(text(root, "stu-grip-words")), /^It starts/);
  await press(root, says("Build"));
  await press(root, says("Try it"));
  assert.equal(text(root, "stu-grip-words"), "What happens");
});

test("For real ticks a part off, never wipes what he paid with a tap, and opens each build guide", async (t) => {
  const root = await studio(t, { hub: hubWith(saved) });
  await press(root, says("For real"));
  const ticks = () => all(root, "pc-cost-tick");
  assert.deepEqual(ticks().map((one) => one.attributes["aria-checked"]), ["true", "true", ...Array(6).fill("false")]);
  ticks()[2].fire("click");
  await wait(30);
  assert.equal(text(root, "stu-grip-words"), "3 of 8 got");
  ticks()[0].fire("click");
  await wait(30);
  assert.equal(JSON.parse(kept.get("pc-unsaved") ?? "").build.parts[0].paid, 7_777);
  ticks()[1].fire("click");
  await wait(30);
  assert.equal(text(root, "stu-grip-words"), "2 of 8 got", "one with nothing paid can be unticked");
  await press(root, starts("A quiet home server or NAS"));
  assert.match(String(text(root, "pc-sheet")), /A quiet home server or NAS/);
});

test("with guests here nothing of his shows anywhere: not his builds, their names or pictures, nor any money, on the front page, in the title or on the shelf", async (t) => {
  const now = mode(t, "guest");
  const root = await studio(t, { hub: hubWith(saved) });
  const his = /Attic tower|Shed box|£|1,?234|77\.77/;
  assert.equal(door(root), true, "what was open is his, so it's put away");
  assert.doesNotMatch(root.textContent, his);
  assert.deepEqual([root.find(classed("stu-last")), root.find(classed("stu-yours"))], [null, null]);
  await press(root, starts("Ready-made"));
  await press(root, says("Open a copy of Coding PC"));
  assert.equal(door(root), false, "a guest can look round a ready-made one");
  for (const name of ["Build", "Try it", "For real"]) {
    await press(root, says(name));
    assert.doesNotMatch(root.textContent.replace(root.find(classed("pc-cost"))?.textContent ?? "-", ""), his, name);
  }
  assert.match(String(root.find(classed("pc-cost"))?.attributes.class), /pc-cost-shut/);
  await press(root, classed("stu-title-button"));
  assert.equal(root.find(classed("stu-pieces")), null);
  for (const words of ["Your builds", "Rename", "On the wall"]) assert.equal(root.find(says(words)), null, words);
  await press(root, classed("stu-title-button"));
  await press(root, says("Build"));
  await press(root, (one) => classed("pc-row-part")(one) && one.textContent.startsWith("Board"));
  assert.equal(root.find(classed("pc-price")), null, "no price is even asked for");
  now.mode = "home";
  happens("visibilitychange");
  await wait(30);
  await press(root, says("Back to the front page"));
  assert.match(root.textContent, /Shed box/);
});

test("the parts drawer isn't shown to guests in the list a part is picked from", async (t) => {
  const was = globalThis.fetch;
  const now = { mode: "guest" };
  globalThis.fetch = /** @type {any} */ (async (/** @type {string} */ path) => (path === "/api/mode" ? { ok: true, status: 200, json: async () => now } : path.startsWith("/pc/opendb/") ? new Response(readFileSync(new URL(`.${path}`, import.meta.url))) : { ok: false, status: 404, json: async () => ({}) }));
  t.after(() => (globalThis.fetch = was));
  const root = await studio(t, { hub: hubWith({}, { drawer: async () => [{ id: "a", name: "Ryzen 5 5600G from the loft", count: 1, place: "Loft shelf" }] }), start: outside });
  await press(root, starts("Empty"));
  await press(root, (one) => classed("pc-row-part")(one) && one.textContent.startsWith("CPU"));
  await wait(200);
  assert.match(String(text(root, "pc-sheet")), /Search|Add one that isn't listed/);
  assert.doesNotMatch(root.textContent, /drawer|loft/);
  now.mode = "home";
  happens("visibilitychange");
  await wait(60);
  assert.match(String(text(root, "pc-sheet")), /From your parts drawer/);
});

test("before the hub has said whether guests are here, none of his names or numbers are on the page", async (t) => {
  const was = globalThis.fetch;
  /** @type {(value: any) => void} */
  let answer = () => undefined;
  globalThis.fetch = /** @type {any} */ ((/** @type {string} */ path) => (path === "/api/mode" ? new Promise((done) => (answer = done)) : Promise.resolve({ ok: false, status: 404, json: async () => ({}) })));
  t.after(() => (globalThis.fetch = was));
  for (const start of [outside, undefined]) {
    const root = await studio(t, { hub: hubWith(saved), ...(start === undefined ? {} : { start }) });
    assert.doesNotMatch(root.textContent, /Attic tower|Shed box|£|8 parts|got/);
    answer({ ok: true, status: 200, json: async () => ({ mode: "home" }) });
    await wait(30);
    assert.match(root.textContent, /Attic tower/);
  }
});

test("guests arriving shut whatever window of his was open", async (t) => {
  const now = mode(t, "home");
  const root = await studio(t, { hub: hubWith(saved) });
  await press(root, classed("stu-title-button"));
  await press(root, says("Your builds"));
  assert.match(String(text(root, "pc-sheet")), /Shed box/);
  now.mode = "guest";
  happens("visibilitychange");
  await wait(40);
  assert.deepEqual([root.find(classed("pc-sheet")), door(root)], [null, true]);
});

test("the front page and the list of builds are drawn flat, and the 3D view is fetched only when it's asked for", () => {
  const read = (/** @type {string} */ name) => readFileSync(new URL(`./src/pc/ui/${name}`, import.meta.url), "utf8");
  const shell = read("studio.tsx");
  assert.match(shell, /picture: <BuildPicture build=/);
  for (const name of ["studio.tsx", "bench-view.tsx", "ready-sheet.tsx", "build-shelf.tsx"]) assert.doesNotMatch(read(name), /from "[^"]*(?:pc3d-panel|scene3d|three)[^"]*"/, name);
  assert.equal(shell.split("<Pc3dLazy").length, 2);
  assert.match(shell, /\{solid \? <Pc3dLazy/);
});

test("Back goes one step at a time: a part being moved, a cable, the cables, the part picked, then the front page, with nothing left in hand there", async (t) => {
  const root = await studio(t, { hub: hubWith(saved) });
  const back = async () => {
    history.back();
    await wait(30);
  };
  const memory = (/** @type {Thing} */ one) => classed("pc-row-part")(one) && one.textContent.startsWith("Memory");
  await press(root, memory);
  await back();
  assert.deepEqual([root.find(classed("pc-panel")) === null, door(root)], [true, false], "the picked part closes first");
  await press(root, memory);
  await press(root, says("Move"));
  assert.equal(text(root, "stu-grip-words"), "Where it goes");
  await back();
  assert.deepEqual([root.find(classed("pc-hint")) === null, text(root, "stu-grip-words"), door(root)], [true, "8 parts, 1 to look up", false]);
  await press(root, starts("Cables"));
  await press(root, (one) => classed("pc-row-part")(one) && one.attributes["aria-pressed"] === "false");
  assert.ok(root.find(classed("pc-hint")) !== null);
  await back();
  assert.deepEqual([root.find(classed("pc-hint")) === null, text(root, "stu-grip-words")], [true, "Cables"]);
  await back();
  assert.deepEqual([text(root, "stu-grip-words"), door(root)], ["8 parts, 1 to look up", false]);
  await back();
  assert.equal(door(root), true);
  await press(root, says("Build"));
  await press(root, memory);
  await press(root, says("Back to the front page"));
  await press(root, says("Carry on with Attic tower"));
  assert.ok(root.find(classed("pc-panel")) === null);
});

test("a screen reader isn't told the name of his build while guests are here", async (t) => {
  mode(t, "guest");
  const root = await studio(t, { hub: hubWith(saved), open: "0000000c" });
  assert.equal(door(root), true);
  assert.doesNotMatch(root.textContent, /Attic tower/);
});

test("on the front page, why another build won't open is said at the top, not under everything", async (t) => {
  const down = async () => ({ ok: false, why: "offline", words: "the hub didn't answer" });
  const root = await studio(t, { hub: hubWith(saved, { save: down }) });
  await press(root, (one) => classed("pc-row-part")(one) && one.textContent.startsWith("Memory"));
  await press(root, says("Remove"));
  await press(root, says("Back to the front page"));
  await press(root, (one) => one.nodeName === "button" && classed("stu-card")(one) && one.textContent === "Shed box");
  await wait(60);
  assert.equal(door(root), true);
  assert.match(String(text(root, "stu-wrong")), /hasn't saved yet, so it's staying open/);
  assert.ok(root.find(classed("stu-note")) === null);
});

test("the 3D button stands in the right corner, clear of the monitor on the left, beside Fit and across from See it all", () => {
  const css = readFileSync(new URL("./pc.css", import.meta.url), "utf8");
  const rule = (/** @type {string} */ from, /** @type {string} */ name) => from.split(`\n\n${name} {`)[1]?.split("}")[0] ?? "";
  assert.match(rule(css, ".pc-solid"), /right: 12px;/);
  assert.doesNotMatch(rule(css, ".pc-solid"), /left:/);
  assert.match(rule(css, ".pc-stage:has(> .pc-solid) .pc-fit"), /right: 68px;/);
  assert.match(rule(readFileSync(new URL("./pc-3d.css", import.meta.url), "utf8"), ".pc-3d-reset"), /left: 12px;/);
});

test("with big text a part's kind stays one word and the readings on Try it wrap instead of losing their figures", () => {
  assert.match(readFileSync(new URL("./pc.css", import.meta.url), "utf8"), /\.pc-row-kind \{\n {2}flex: none;/);
  const dd = readFileSync(new URL("./pc-boot.css", import.meta.url), "utf8").split(".pc-boot-readings dd {")[1]?.split("}")[0] ?? "";
  assert.doesNotMatch(dd, /nowrap|ellipsis|hidden/);
});

test("a row of buttons slides rather than squashing their words into each other, as in a guide's jump row", () => {
  assert.match(readFileSync(new URL("./pc.css", import.meta.url), "utf8"), /\n\.pc-pill \{\n {2}flex: none;\n\}/);
});
