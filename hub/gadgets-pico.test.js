// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { build } from "esbuild";
import { buttonName, clipDrawing, goneFromSpotify, heardLine, isGadget, kindsEveryMs, listedButtons, litForMs, litLeastMs, liveStartMs, noNameSays, noPlaylistsSays, noTagsSays, nothingFittedSays, nothingSays, offered, picoTokenNote, playlistsEach, playlistsFrom, refFrom, refWords, saidForMs, sameSet, setWords, spareButtons, spotifyOffSays, tagsOf, tapOneSays, turnWords } from "./gadgets-card.js";
import { boardLine, buildLessons, codeEndedSays, codeLasts, guideLine, isHomeAddress, isPhoneCode, isPicoReply, isPicoSide, isUpdate, lampOffSays, lastHeard, lookAgainSays, notHeardSays, notSetUpSays, offSays, onForMs, phoneJoinedSays, programLine, readingsOffSays, restartSays, setupAsk, setupName, soonSays, stuckOneSays, stuckView, stuckWireSays, takenSoon, unsavedSays, updateView } from "./gadgets-pico.js";
import { drawnWide, leastTap, picoDrawing, plainTag } from "./gadgets-shapes.js";
import { pageEvent } from "./page-dom.js";
import { pageReplies } from "./page-replies.js";
import { offline, openPage, replied, silent } from "./page-rig.js";

const kinds = {
  kinds: [
    { id: "controller", name: "Controller", parts: ["screen"] },
    { id: "shortcuts", name: "Shortcut pad", parts: ["keypad", "dial", "oled", "buzz"] },
    { id: "roombox", name: "Room box", parts: ["sensors"] },
    { id: "test", name: "Test board", parts: ["run"] },
  ],
  parts: [
    { id: "screen", name: "Screen", kinds: ["controller"] },
    { id: "keypad", name: "Keypad", kinds: ["shortcuts", "test"] },
    { id: "dial", name: "Dial", kinds: ["shortcuts", "test"] },
    { id: "dialtwo", name: "Second dial", kinds: ["shortcuts", "test"] },
    { id: "oled", name: "Small screen", kinds: ["shortcuts", "test"] },
    { id: "buzz", name: "Buzz motor", kinds: ["shortcuts", "test"] },
    { id: "sensors", name: "Room sensors", kinds: ["roombox", "test"] },
    { id: "light", name: "Light", kinds: ["roombox", "test"] },
    { id: "tags", name: "Tag reader", kinds: ["roombox", "shortcuts", "test"] },
    { id: "run", name: "Run from the studio", kinds: ["test"] },
  ],
  options: [
    { id: "buzz", name: "Buzz once when a press worked and twice when it was refused", part: "buzz", start: true },
    { id: "shifted", name: "The small screen's picture sits two dots to one side (an SH1106 screen)", part: "oled", start: false },
  ],
  rootThere: true,
};

const api = (/** @type {string} */ name) => readFileSync(new URL(`../api/src/modules/gadgets/${name}`, import.meta.url), "utf8");
const listIn = (/** @type {string} */ file, /** @type {RegExp} */ found) => JSON.parse(found.exec(api(file))?.[1] ?? "[]");
const controllerButtons = listIn("defaults.ts", /export const controllerButtons = (\[[^\]]+\])/);
const legend = listIn("shortcut-defaults.ts", /export const keypadLegend = (\[[^\]]+\])/);
const keyOf = (/** @type {string} */ one) => `key-${/** @type {Record<string, string>} */ ({ "*": "star", "#": "hash" })[one] ?? one.toLowerCase()}`;
const shortcutButtons = [...legend.map(keyOf), "dial-1", "dial-2"];
const newest = "2d277845a096";
const older = "0123456789ab";
const added = "2026-12-13T19:00:00.000Z";
const at = "2026-12-14T08:05:00.000Z";
const now = Date.parse(at);
const base = { addedAt: added, tokenAt: "2026-12-13T19:10:00.000Z", heardAt: null, from: null, seen: [], changed: [], defaults: {}, inMenu: {}, names: [], buttons: {}, labels: {}, version: newest };
const quiet = { runs: null, heardAt: null, ready: false, allowed: 0, last: null, board: null };
const sticks = { left: { press: { move: "previous-page" } }, y: { press: { move: "home" }, hold: { move: "talk" } } };
const controller = { ...base, id: "controller-1", name: "Sofa controller", kind: "controller", parts: ["screen"], names: controllerButtons, buttons: sticks, defaults: sticks };
const dials = { "key-1": { press: { move: "open-page", with: "train" } }, "dial-1": { turn: { move: "lights-dim" }, press: { move: "lights-off" } }, "dial-2": { turn: { move: "music-volume" }, press: { move: "home" } } };
const deskPad = { ...base, id: "shortcuts-1", name: "Desk pad", kind: "shortcuts", parts: ["keypad", "dial", "oled", "buzz"], names: shortcutButtons, buttons: dials, defaults: dials, options: { buzz: true, shifted: false } };
const fob = "tag-3fa91c07be";
const card = "tag-0123456789";
const roomBox = { ...base, id: "roombox-1", name: "Room box", kind: "roombox", parts: ["sensors", "light", "tags"], seen: [fob], changed: [card], buttons: { [card]: { press: { move: "scene", with: "film" } } }, labels: { [fob]: "Tag be", [card]: "Tag 89" }, heardAt: at };
const testBoard = { ...base, id: "test-1", name: "Test board", kind: "test", parts: [] };
const updating = (/** @type {object} */ more) => ({ ...controller, update: { ...quiet, runs: older, heardAt: at, ready: true, ...more } });
const wifi = { name: "made-up wifi", password: "made up words", address: "192.168.50.2" };
const token = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNO_-";
const program = `import machine\nTOKEN = "${token}"\nWIFI_PASSWORD = "${wifi.password}"\n`;
const { "/api/gadgets": fromTheApi, "/api/gadgets/moves": table } = /** @type {any} */ (pageReplies());
const [pad] = fromTheApi.gadgets;
const dialMoves = [...table.moves, { id: "music-volume", name: "Music volume to", suits: ["press", "hold", "dial"], takes: "percent", group: "house", there: true }, { id: "music-playlist", name: "Play a playlist", suits: ["press", "hold"], takes: "playlist", group: "house", there: true }, { id: "quieter", name: "Jarvis quieter", suits: ["press", "dial"], group: "jarvis", there: true }];
const morning = `spotify:playlist:${"a1".repeat(11)}`;
const evening = `spotify:playlist:${"b2".repeat(11)}`;
const listOf = (/** @type {any[]} */ playlists, more = false) => ({ playlists, total: playlists.length, more });

const withThese = async (/** @type {any[]} */ gadgets, /** @type {Record<string, unknown>} */ more = {}, /** @type {Record<string, unknown>} */ features = { sensors: true }) => {
  const page = await openPage({ features, replies: { ...pageReplies(), "/api/gadgets": { ...fromTheApi, gadgets }, "/api/gadgets/moves": { ...table, moves: dialMoves }, ...more } });
  await page.open("gadgets");
  return page;
};
/** @typedef {Awaited<ReturnType<typeof openPage>>} Page */
const row = (/** @type {Page} */ page, place = 0) => page.byId("gadgets-list").children[place];
const act = (/** @type {any} */ one, /** @type {string} */ text) => one.querySelectorAll("button").find((/** @type {any} */ button) => button.textContent === text);
const acts = (/** @type {any} */ one) => one.querySelectorAll(".gp-acts button").map((/** @type {any} */ button) => button.textContent);
const drawnKey = (/** @type {any} */ one, /** @type {string} */ name) => one.querySelectorAll(".gp-key").find((/** @type {any} */ key) => key.getAttribute("aria-label").startsWith(`${name}:`));
const rowOf = (/** @type {any} */ one, /** @type {string} */ name) => one.querySelectorAll(".gg-cell").find((/** @type {any} */ button) => button.querySelector(".gg-cell-name").textContent === name);
const ticks = (/** @type {any} */ box) => box.querySelectorAll("label").map((/** @type {any} */ one) => [one.textContent, one.querySelector("input").checked]);
const sent = (/** @type {Page} */ page) => page.asks.filter((one) => one.method !== "GET").map((one) => [one.method, one.path, one.body]);
const send = async (/** @type {Page} */ page, /** @type {string} */ form) => {
  page.byId(form).requestSubmit();
  await page.settle();
};
const fill = (/** @type {Page} */ page, given = wifi) => {
  page.byId("gadgets-wifi-name").value = given.name;
  page.byId("gadgets-wifi-password").value = given.password;
  page.byId("gadgets-address").value = given.address;
};
const wifiNow = (/** @type {Page} */ page) => ["gadgets-wifi-name", "gadgets-wifi-password", "gadgets-address"].map((id) => page.byId(id).value).join("");
const shut = async (/** @type {Page} */ page) => {
  page.byId("gadgets-sheet").close();
  await page.settle();
};
const changed = async (/** @type {Page} */ page, /** @type {any} */ what) => {
  what.dispatchEvent(pageEvent("change"));
  await page.settle();
};

test("the kinds, parts and options these tests answer with are the hub's own, and only the hub's own shapes are taken", () => {
  const source = `${api("pico.ts")}${api("options.ts")}`;
  const words = (/** @type {string[]} */ list) => `[${list.map((one) => `"${one}"`).join(", ")}]`;
  const usual = /export const kindParts: .+ = \{(.+)\};/.exec(source)?.[1] ?? "";
  for (const kind of kinds.kinds) assert.ok(source.includes(`${kind.id}: "${kind.name}"`) && usual.includes(`${kind.id}: ${words(kind.parts)}`), kind.id);
  const lines = source.split("\n");
  for (const part of kinds.parts) assert.ok(lines.some((line) => line.includes(`{ id: "${part.id}", name: "${part.name}", files: [`) && line.includes(`], kinds: ${words(part.kinds)}`)), part.id);
  for (const option of kinds.options) assert.ok(source.includes(`{ id: "${option.id}", name: "${option.name}", part: "${option.part}", start: ${option.start} }`), option.id);
  assert.equal(isPicoReply(kinds), true);
  for (const odd of [null, {}, { ...kinds, rootThere: "yes" }, { ...kinds, kinds: [{ id: "Bad Id", name: "x", parts: [] }] }, { ...kinds, parts: [{ id: "screen", name: "a\u202eb", kinds: [] }] }, { ...kinds, options: [{ id: "buzz", name: "x", part: "buzz", start: 1 }] }, { ...kinds, kinds: "none" }]) assert.equal(isPicoReply(odd), false, JSON.stringify(odd)?.slice(0, 80));
  for (const good of [controller, deskPad, roomBox, testBoard, updating({ board: "Raspberry Pi Pico 2 W with RP2350", last: { what: "back", version: newest, at } }), pad]) assert.equal(isGadget(good), true, good.name);
  for (const bad of [{ parts: ["Screen!"] }, { version: "v2" }, { options: { buzz: "on" } }, { labels: { [fob]: "x".repeat(25) } }, { addedAt: "today" }, { update: { ...quiet, runs: "newest" } }]) assert.equal(isPicoSide(bad), false, JSON.stringify(bad));
  for (const bad of [null, { ...quiet, ready: 1 }, { ...quiet, allowed: -1 }, { ...quiet, board: "a\u0007b" }, { ...quiet, last: { what: "lost", version: newest, at } }, { ...quiet, heardAt: "now" }]) assert.equal(isUpdate(bad), false, JSON.stringify(bad));
});

test("the controller's and the pad's drawings have exactly the buttons the hub knows them by, with only what's fitted, in plain names, and the pad's keys are big enough to tap on the narrowest phone", () => {
  const drawnButtons = (/** @type {any} */ gadget) => picoDrawing(gadget).shapes.map((shape) => shape.button);
  assert.deepEqual([...drawnButtons(controller)].sort(), [...controllerButtons].sort());
  const whole = { ...deskPad, parts: ["keypad", "dial", "dialtwo", "oled", "tags"] };
  assert.deepEqual([...drawnButtons(whole)].sort(), [...shortcutButtons].sort());
  assert.deepEqual(drawnButtons({ ...deskPad, parts: ["keypad"] }), legend.map(keyOf), "in the order they're printed");
  assert.deepEqual(drawnButtons({ ...deskPad, parts: ["dial"] }), ["dial-1"]);
  const scale = 258 / drawnWide;
  for (const shape of picoDrawing(whole).shapes) for (const side of shape.tag === "circle" ? [2 * Number(shape.at.r)] : [Number(shape.at.width), Number(shape.at.height)]) assert.ok(side * scale >= leastTap, `${shape.button} is ${side * scale}px on a phone 320 px wide`);
  for (const [gadget, buttons] of /** @type {[any, string[]][]} */ ([[controller, controllerButtons], [deskPad, shortcutButtons]])) {
    const names = buttons.map((button) => buttonName(gadget.kind, button));
    assert.equal(new Set(names).size, buttons.length);
    for (const name of names) assert.doesNotMatch(name, /^Button /);
  }
  assert.deepEqual([buttonName("shortcuts", "key-star"), buttonName("shortcuts", "key-a"), buttonName("shortcuts", "dial-2"), buttonName("controller", "y"), buttonName("test", "key-5"), buttonName("test", "press"), buttonName("test", "knob")], ["Key *", "Key A", "Dial 2", "Bottom button (Y)", "Key 5", "Joystick, pressed in", "Button knob"]);
  assert.deepEqual([buttonName("roombox", fob, roomBox.labels), buttonName("roombox", fob, {}), buttonName("later", fob)], ["Tag be", plainTag, plainTag], "a tag's own name is never shown, even when the hub gave no label for it");
});

test("the room box is drawn with its sensors, lamp and reader, and anything else with no buttons is one plain board with what the hub says is fitted, so a kind the page has never heard of needs no change here", async () => {
  const letters = (/** @type {any} */ gadget, name = (/** @type {string} */ part) => `The ${part}`) => picoDrawing(gadget, name).still.flatMap((one) => (one.letter === undefined ? [] : [one.letter[0]]));
  assert.deepEqual([letters({ ...roomBox, parts: ["sensors"] }), letters({ ...roomBox, parts: ["light"] }), letters({ ...roomBox, parts: ["tags"] }), letters(roomBox)], [["Air", "Light", "Movement"], ["Lamp"], ["Tag reader"], ["Air", "Light", "Movement", "Lamp", "Tag reader"]]);
  assert.deepEqual([letters(testBoard), letters({ ...testBoard, parts: ["keypad", "tags"] }), letters({ ...controller, parts: [] }), letters({ ...roomBox, parts: ["sensors", "later"] })], [["Pico"], ["Pico", "The keypad", "The tags"], ["Pico"], ["Pico", "The sensors", "The later"]]);
  const many = { ...testBoard, kind: "never", parts: ["a", "b", "c", "d", "e"] };
  const plan = picoDrawing(many, (part) => (part === "c" ? "n".repeat(40) : "A longer name"));
  const [, , wide, tall] = plan.viewBox.split(" ").map(Number);
  for (const one of plan.still.filter((each) => each.tag === "rect")) assert.ok(Number(one.at.x) >= 0 && Number(one.at.x) + Number(one.at.width) <= wide && Number(one.at.y) + Number(one.at.height) <= tall, JSON.stringify(one.at));
  assert.equal([.../** @type {any} */ (plan.still.find((each) => each.letter?.[0].startsWith("nn"))).letter[0]].length, 30, "a long name is cut to fit its tile");
  for (const gadget of [controller, deskPad, roomBox, testBoard, many]) assert.match(picoDrawing(gadget).viewBox, new RegExp(`^0 0 ${drawnWide} \\d+$`));
  const fresh = { ...base, id: "shed-1", name: "Shed box", kind: "shed", parts: ["damp", "tags"], heardAt: at, seen: [fob], labels: { [fob]: "Tag be" }, update: { ...quiet, runs: older, heardAt: at, ready: true, board: "Raspberry Pi Pico W" } };
  const page = await withThese([fresh, { ...fresh, id: "shed-2", parts: [], seen: [], update: undefined }, { ...fresh, id: "shed-3", parts: ["damp"], seen: [], update: undefined }], { "/api/gadgets/pico": { ...kinds, sensors: true, boards: [], kinds: [...kinds.kinds, { id: "shed", name: "Shed box", parts: ["damp"], says: "How damp the shed is." }], parts: [...kinds.parts, { id: "damp", name: "Damp sensor", kinds: ["shed"], reads: true }] } });
  assert.deepEqual([acts(row(page)), acts(row(page, 1)), acts(row(page, 2))], [["Set it up again", "What's fitted", "New token", "Remove"], ["Set it up again", "What's fitted", "New token", "Remove"], ["Set it up again", "New token", "Remove"]], "with one thing to fit, and it fitted, there's nothing to change");
  assert.deepEqual([0, 1].map((one) => row(page, one).textContent.includes("What it reads is on House")), [true, false], "whichever part the hub says sends readings");
  assert.deepEqual([row(page).querySelector(".gg-name").textContent, row(page).querySelector(".gp-pad").getAttribute("aria-label"), row(page).querySelectorAll(".gp-key").length], ["Shed box", "A drawing of Shed box, with Damp sensor, Tag reader fitted", 0]);
  assert.ok(row(page).querySelectorAll(".gp-letter").some((/** @type {any} */ one) => one.textContent === "Damp sensor"));
  assert.match(row(page).textContent, new RegExp(`Runs version ${older}\\. It says it's a Raspberry Pi Pico W\\.`));
  assert.ok(act(row(page), "Update now") !== undefined && rowOf(row(page), "Tag be") !== undefined);
  assert.ok(row(page, 1).textContent.includes(nothingFittedSays));
  await page.click("gadgets-add");
  page.byId("gadgets-add-kind").value = "shed";
  await changed(page, page.byId("gadgets-add-kind"));
  assert.deepEqual([page.byId("gadgets-add-name").value, page.text("gadgets-add-about"), ticks(page.byId("gadgets-add-parts"))], ["Shed box", "How damp the shed is.", [["Damp sensor", true]]]);
  assert.equal(guideLine("shed"), guideLine("test"));
});

test("a Pico says it's on while it was heard in the last 90 seconds, and off or asleep after that, with when it was last heard, and a game pad's words are as they were", async () => {
  const heard = (/** @type {number} */ ago) => new Date(now - ago).toISOString();
  const says = (/** @type {number} */ ago) => heardLine(/** @type {any} */ ({ ...controller, update: { ...quiet, runs: newest, heardAt: heard(ago) } }), now);
  assert.equal(onForMs, 90_000, "it asks every 30 seconds, so three asks have to be missed");
  assert.deepEqual([says(0), says(89_999), says(90_000)], ["On. Heard just now", "On. Heard just now", "Off or asleep. Last heard 08:03"]);
  assert.equal(heardLine(/** @type {any} */ ({ ...roomBox, heardAt: "2026-12-13T21:05:00.000Z" }), now), "Off or asleep. Last heard 13 Dec, 21:05");
  assert.equal(heardLine({ ...pad, from: null, heardAt: heard(100_000) }, now), "Heard just now", "a pad is heard only when it's pressed, so it never says off");
  const page = await withThese([controller]);
  const line = () => row(page).querySelector(".gg-heard").textContent;
  assert.equal(line(), notHeardSays);
  page.replies["/api/gadgets"] = { ...fromTheApi, gadgets: [{ ...controller, update: { ...quiet, runs: newest, heardAt: at } }] };
  await page.pass(6_000);
  assert.equal(line(), "On. Heard just now");
  await page.pass(onForMs);
  assert.equal(line(), "Off or asleep. Last heard 08:05", "with nothing else on the page changed");
});

test("a new Pico's steps come before the file is made, for every kind that's a Pico: the drive's name says which file, a wrong one is ignored without a word, and the port is left on automatic", async () => {
  const page = await withThese([{ ...testBoard, parts: ["run"] }], { "POST /api/gadgets/test-1/setup": { id: "test-1", name: setupName, text: program, version: newest } });
  await page.click(act(row(page), "Set it up again"));
  assert.deepEqual([page.shown("gadgets-new-pico"), page.byId("gadgets-new-pico").open], [true, false], "folded, as it's once for each Pico");
  const steps = page.byId("gadgets-new-pico").querySelectorAll("li").map((/** @type {any} */ one) => one.textContent);
  assert.equal(steps.length, 5);
  for (const step of steps) assert.match(step, / Done when: /);
  assert.match(steps[0], /^Hold down BOOTSEL.*a drive called RPI-RP2 or RP2350 comes up/);
  assert.match(steps[1], /RPI-RP2 is a Pico WH: .*get RPI_PICO_W-20260824-v1\.29\.0\.uf2\. RP2350 is a Pico 2 W: .*get RPI_PICO2_W-20260824-v1\.29\.0\.uf2\./);
  assert.match(steps[2], /the drive goes away and stays away\. If it comes back, that was the other board's file, which a Pico ignores without a word/);
  assert.match(steps[3], /Configure interpreter\.\.\., pick MicroPython \(Raspberry Pi Pico\), leave the port on < Try to detect port automatically > and press OK/);
  assert.match(steps[4], /^Press Stop.*says MicroPython and Raspberry Pi Pico W \(or Pico 2 W\), then >>>\.$/);
  assert.deepEqual(page.byId("gadgets-new-pico").querySelectorAll("a").map((/** @type {any} */ link) => [link.getAttribute("href"), link.getAttribute("target"), link.getAttribute("rel")]), ["https://micropython.org/download/RPI_PICO_W/", "https://micropython.org/download/RPI_PICO2_W/", "https://thonny.org/"].map((href) => [href, "_blank", "noopener noreferrer"]));
  fill(page);
  await send(page, "gadgets-setup-form");
  assert.deepEqual([page.shown("gadgets-file"), page.text("gadgets-file-guide"), guideLine("test")], [true, "", ""], "a kind with no lesson of its own isn't sent to another's");
  assert.deepEqual([page.shown("gadgets-file-bare"), page.shown("gadgets-file-fit")], [false, false], "only a controller has a screen board to wait for");
});

test("a pad with one dial never lists the second, a dial that turned up all the same is listed, and tags are kept apart from buttons", () => {
  const listed = (/** @type {any} */ gadget) => listedButtons(gadget).includes("dial-2");
  assert.deepEqual([listed(deskPad), spareButtons(/** @type {any} */ (deskPad)).includes("dial-2"), listed({ ...deskPad, seen: ["dial-2"] }), listed({ ...deskPad, parts: [...deskPad.parts, "dialtwo"] })], [false, false, true, true]);
  assert.equal(spareButtons(/** @type {any} */ (deskPad)).length, 15, "the keys with nothing to do are the spare ones");
  assert.deepEqual([listedButtons(/** @type {any} */ (roomBox)), tagsOf(/** @type {any} */ (roomBox))], [[], [card, fob]]);
});

test("the long version named for each gadget is a lesson that's there, by its number and title", async () => {
  const built = await build({ entryPoints: [new URL("./src/circuits/lessons.ts", import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent" });
  const { lessons } = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
  for (const [kind, lesson] of Object.entries(buildLessons)) {
    assert.equal(lessons.find((/** @type {any} */ one) => one.title === lesson.title)?.number, lesson.number, kind);
    assert.ok(guideLine(kind).includes(`the build guide of lesson ${lesson.number} in the circuit studio, ${lesson.title}.`));
    const there = lessons.find((/** @type {any} */ one) => one.id === lesson.id);
    assert.deepEqual([there?.number, there?.guide !== undefined], [lesson.number, true], `${kind}: the link opens that lesson's guide`);
    if (kind === "controller") assert.deepEqual([/micropython\.org/, /BOOTSEL/, /\.uf2/, /Thonny/].map((step, one) => step.test(there?.guide?.setup[one] ?? "")), [true, true, true, true], "a new Pico's four steps come first there");
  }
});

test("Add a gadget asks the kind, a name and what's fitted, with the kind's own parts ticked to begin with, adds it, and goes straight on to setting it up", async () => {
  const page = await withThese([], { "POST /api/gadgets/pico": () => replied(409, { error: "There are already 16 gadgets, so remove one first" }) });
  assert.deepEqual([page.shown("gadgets-add"), page.shown("gadgets-empty"), page.shown("gadgets-empty-pico"), page.shown("gadgets-pico-off"), page.shown("gadgets-full")], [true, true, true, false, false]);
  await page.click("gadgets-add");
  assert.deepEqual([page.byId("gadgets-sheet").open, page.text("gadgets-sheet-title"), page.shown("gadgets-add-form"), page.shown("gadgets-form")], [true, "Add a gadget", true, false]);
  assert.deepEqual(page.byId("gadgets-add-kind").querySelectorAll("option").map((/** @type {any} */ one) => [one.value, one.textContent]), kinds.kinds.map((kind) => [kind.id, kind.name]));
  const pick = async (/** @type {string} */ kind) => {
    page.byId("gadgets-add-kind").value = kind;
    await changed(page, page.byId("gadgets-add-kind"));
  };
  assert.deepEqual([page.byId("gadgets-add-name").value, page.shown("gadgets-add-fitted"), ticks(page.byId("gadgets-add-parts"))], ["Controller", false, [["Screen", true]]], "with only one thing to fit there's nothing to ask");
  await pick("shortcuts");
  assert.equal(page.shown("gadgets-add-fitted"), true);
  assert.deepEqual([page.byId("gadgets-add-name").value, page.text("gadgets-add-about"), ticks(page.byId("gadgets-add-parts"))], ["Shortcut pad", "", [["Keypad", true], ["Dial", true], ["Second dial", false], ["Small screen", true], ["Buzz motor", true], ["Tag reader", false]]]);
  page.byId("gadgets-add-name").value = "  Desk   pad ";
  await pick("shortcuts");
  assert.equal(page.byId("gadgets-add-name").value, "  Desk   pad ", "a name he's typed is left alone");
  const boxes = page.byId("gadgets-add-parts").querySelectorAll("input");
  boxes[2].checked = true;
  boxes[4].checked = false;
  await send(page, "gadgets-add-form");
  assert.equal(page.text("gadgets-add-status"), "Couldn't add it: There are already 16 gadgets, so remove one first.");
  page.replies["POST /api/gadgets/pico"] = () => replied(201, { gadget: { id: "shortcuts-1", name: "Desk pad", kind: "shortcuts", addedAt: added, tokenAt: added, parts: ["keypad"], version: newest }, most: 16 });
  await send(page, "gadgets-add-form");
  assert.deepEqual(sent(page).at(-1), ["POST", "/api/gadgets/pico", { kind: "shortcuts", name: "Desk pad", parts: ["keypad", "dial", "dialtwo", "oled"] }]);
  assert.deepEqual([page.text("gadgets-sheet-title"), page.shown("gadgets-setup-form"), page.shown("gadgets-add-form"), page.shown("gadgets-setup-again")], ["Set up Desk pad", true, false, false]);
  await shut(page);
  await page.click("gadgets-add");
  await pick("shortcuts");
  for (const [at, tick] of [...page.byId("gadgets-add-parts").querySelectorAll("input")].entries()) tick.checked = at === 0 || at === 3;
  await send(page, "gadgets-add-form");
  assert.deepEqual(sent(page).at(-1), ["POST", "/api/gadgets/pico", { kind: "shortcuts", name: "Shortcut pad", parts: ["keypad", "oled"] }], "Keypad and Small screen alone are enough");
  assert.equal(page.shown("gadgets-setup-form"), true);
  await shut(page);
  await page.click("gadgets-add");
  page.byId("gadgets-add-name").value = " ";
  await send(page, "gadgets-add-form");
  assert.deepEqual([page.text("gadgets-add-status"), sent(page).length], ["Give it a name of up to 40 characters.", 3]);
  const full = await withThese([], { "/api/gadgets": { ...fromTheApi, most: 2, gadgets: [1, 2].map((one) => ({ ...controller, id: `controller-${one}` })) } });
  assert.deepEqual([full.shown("gadgets-add"), full.shown("gadgets-full")], [false, true]);
});

test("a gadget he was half way through naming is still there when he opens Add a gadget again, and once it's added the next one starts fresh", async () => {
  const page = await withThese([], { "POST /api/gadgets/pico": () => replied(201, { gadget: { id: "shortcuts-1", name: "Desk pad", kind: "shortcuts", addedAt: added, tokenAt: added, parts: ["keypad"], version: newest }, most: 16 }) });
  const now = () => [page.byId("gadgets-add-kind").value, page.byId("gadgets-add-name").value, page.text("gadgets-add-status")];
  await page.click("gadgets-add");
  page.byId("gadgets-add-kind").value = "shortcuts";
  await changed(page, page.byId("gadgets-add-kind"));
  page.byId("gadgets-add-name").value = "Desk pad";
  await shut(page);
  await page.click("gadgets-add");
  assert.deepEqual(now(), ["shortcuts", "Desk pad", "What you'd typed is still here. It isn't saved yet."]);
  await send(page, "gadgets-add-form");
  await shut(page);
  await page.click("gadgets-add");
  assert.deepEqual(now(), [kinds.kinds[0].id, kinds.kinds[0].name, ""]);
});

test("Set it up says plainly which one step on the server is missing, with the command README has, and carries on once it's there", async () => {
  const page = await withThese([{ ...controller, tokenAt: added }], { "/api/gadgets/pico": { ...kinds, rootThere: false } });
  assert.deepEqual([row(page).querySelector(".gg-heard").textContent, act(row(page), "Set it up").className, act(row(page), "New token")], [notSetUpSays, "primary gp-setup", undefined]);
  await page.click(act(row(page), "Set it up"));
  assert.deepEqual([page.shown("gadgets-setup-noroot"), page.shown("gadgets-setup-fields"), page.shown("gadgets-setup-go")], [true, false, false]);
  assert.match(page.text("gadgets-setup-noroot"), /certificate is missing/);
  const command = page.byId("gadgets-setup-noroot").querySelector(".gp-command").textContent;
  assert.ok(readFileSync(new URL("../README.md", import.meta.url), "utf8").includes(`\`${command}\``), "the same command as README");
  fill(page);
  await send(page, "gadgets-setup-form");
  assert.deepEqual(sent(page), [], "nothing is made until it's there");
  await page.click("gadgets-root-again");
  assert.deepEqual([page.text("gadgets-setup-status"), page.shown("gadgets-setup-noroot")], [lookAgainSays, true]);
  page.replies["/api/gadgets/pico"] = offline;
  await page.click("gadgets-root-again");
  assert.equal(page.text("gadgets-setup-status"), "Couldn't reach the API.");
  page.replies["/api/gadgets/pico"] = kinds;
  await page.click("gadgets-root-again");
  assert.deepEqual([page.text("gadgets-setup-status"), page.shown("gadgets-setup-noroot"), page.shown("gadgets-setup-fields")], ["", false, true]);
  page.replies["POST /api/gadgets/controller-1/setup"] = () => replied(409, { error: "The hub's root certificate isn't in the API's data folder yet" });
  page.replies["/api/gadgets/pico"] = { ...kinds, rootThere: false };
  fill(page);
  await send(page, "gadgets-setup-form");
  assert.deepEqual([page.text("gadgets-setup-status"), page.shown("gadgets-setup-noroot")], ["Couldn't make the file: The hub's root certificate isn't in the API's data folder yet.", true], "it went missing meanwhile");
  page.replies["/api/gadgets/pico"] = kinds;
  page.replies["POST /api/gadgets/controller-1/setup"] = { id: "controller-1", name: setupName, text: program, version: newest };
  await page.click("gadgets-root-again");
  fill(page);
  await send(page, "gadgets-setup-form");
  assert.equal(page.shown("gadgets-file"), true);
});

test("the Wi-Fi's name and password and the server's address are checked, sent once, forgotten at once, and the file is saved from the browser and gone when the sheet is shut", async () => {
  /** @type {Blob[]} */
  const kept = [];
  /** @type {string[]} */
  const dropped = [];
  const own = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
  URL.createObjectURL = (/** @type {any} */ blob) => `blob:https://hub.home/${kept.push(blob)}`;
  URL.revokeObjectURL = (/** @type {string} */ address) => void dropped.push(address);
  try {
    const page = await withThese([controller], { "POST /api/gadgets/controller-1/setup": { id: "controller-1", name: setupName, text: program, version: newest } });
    await page.click(act(row(page), "Set it up again"));
    assert.deepEqual([page.text("gadgets-sheet-title"), page.shown("gadgets-setup-again"), page.shown("gadgets-setup-noroot")], ["Set up Sofa controller", true, false]);
    assert.match(page.text("gadgets-setup-again"), /gives this gadget a new token\. The one it has now stops at once/);
    const masked = () => [page.byId("gadgets-wifi-password").classList.contains("gp-masked"), page.byId("gadgets-wifi-password").type, page.text("gadgets-wifi-show"), page.byId("gadgets-wifi-show").getAttribute("aria-pressed")];
    assert.deepEqual(masked(), [true, "password", "Show the password", "false"], "a browser that can't mask a plain box gets a password one");
    Object.defineProperty(globalThis, "CSS", { value: { supports: (/** @type {string} */ name) => name === "-webkit-text-security" }, configurable: true });
    await page.click("gadgets-wifi-show");
    assert.deepEqual(masked(), [false, "text", "Hide the password", "true"]);
    await page.click("gadgets-wifi-show");
    assert.deepEqual(masked(), [true, "text", "Show the password", "false"], "one that can never has a password box, so it never offers to save it");
    assert.match(readFileSync(new URL("./index.html", import.meta.url), "utf8"), /<input id="gadgets-wifi-password" class="gp-masked" type="text"/);
    assert.match(readFileSync(new URL("./style.css", import.meta.url), "utf8"), /\.gp-masked \{\n {2}-webkit-text-security: disc;\n\}/);
    fill(page, { ...wifi, address: "8.8.8.8" });
    await send(page, "gadgets-setup-form");
    assert.match(page.text("gadgets-setup-status"), /^The server's address is four numbers/);
    page.view.confirms = false;
    fill(page, { ...wifi, password: "" });
    await send(page, "gadgets-setup-form");
    assert.deepEqual([page.view.confirmed, sent(page)], [["No password? Leave it empty only if your Wi-Fi really has none."], []]);
    await page.click("gadgets-wifi-show");
    fill(page);
    await send(page, "gadgets-setup-form");
    assert.deepEqual(sent(page), [["POST", "/api/gadgets/controller-1/setup", { wifiName: wifi.name, wifiPassword: wifi.password, address: wifi.address }]]);
    assert.deepEqual([wifiNow(page), page.byId("gadgets-wifi-password").classList.contains("gp-masked")], ["", true], "nothing he typed is left in the form, and it's masked again");
    assert.deepEqual([page.shown("gadgets-file"), page.shown("gadgets-setup-form"), page.text("gadgets-file-guide")], [true, false, guideLine("controller")]);
    const guide = page.byId("gadgets-file-guide").querySelector("a");
    assert.deepEqual([guide.textContent, guide.getAttribute("href"), guide.target, guide.rel], ["the build guide of lesson 20 in the circuit studio, Build the controller", "circuits.html#guide/controller", "_blank", "noopener noreferrer"], "in a tab of its own, so the file isn't lost");
    const steps = page.byId("gadgets-file").querySelectorAll("li").map((/** @type {any} */ one) => one.textContent);
    const inOrder = [/^Plug the Pico into the laptop/, /Configure interpreter\.\.\., pick MicroPython \(Raspberry Pi Pico\), leave the port on < Try to detect port automatically >/, /open gadget-setup\.py from Downloads\. Don't run it yet\./, /^Press Stop, the red stop sign, on a new Pico too\..*is >>>\.$/, /^Straight away, press Run, .*soon starts that again\..*then Set up\. Restarting\.$/, /^Red words come next: PROBLEM IN THONNY'S BACK-END, with EOF in them\. That's normal.*If there's no wrote above them, the old program got in first: pull the lead out and in, press Stop in the first few seconds, then Run\. Once there is, close Thonny\./, /^Pull the Pico's lead out\. .*then plug the lead back in\./, /^Delete gadget-setup\.py/, /says Heard just now under its name\. If it says Update ready instead, tap Update now\.$/];
    assert.equal(steps.length, inOrder.length, "one order for a new Pico, one with a program on it and one set up again");
    steps.forEach((/** @type {string} */ step, /** @type {number} */ at) => {
      assert.match(step.trim(), inOrder[at]);
      assert.match(step, /Done when: /, "each says what to see");
    });
    assert.equal(/Connection lost|leave the Pico plugged in|leave the lead in/i.test(page.text("gadgets-file")), false, "what Thonny says after a Run that lost the Pico isn't that, and the lead does come out");
    assert.match(page.text("gadgets-file-trouble"), /^Still nothing after five minutes\? Shut Thonny, pull the Pico's lead out, plug it back in and watch .*it can't get on your Wi-Fi.*\(a controller says which on its screen\).*tap Set it up again/);
    assert.deepEqual([page.shown("gadgets-file-bare"), page.shown("gadgets-file-fit"), page.shown("gadgets-file-trouble")], [true, true, true], "a controller's screen board waits until the file has replaced whatever program was on the Pico");
    assert.equal(page.page.documentElement.textContent.includes(token), false, "the file is never drawn on the page");
    /** @type {any[]} */
    const links = [];
    const body = /** @type {any} */ (page.page).body;
    const append = body.append.bind(body);
    body.append = (/** @type {any[]} */ ...given) => {
      links.push(...given.map((one) => [one.tagName, one.href, one.download]));
      append(...given);
    };
    await page.click("gadgets-file-save");
    assert.deepEqual(links, [["A", "blob:https://hub.home/1", setupName]]);
    assert.equal(await kept[0].text(), program);
    assert.deepEqual([page.text("gadgets-file-saved"), dropped], [`Saved ${setupName} where this browser keeps its downloads.`, []]);
    await page.pass(11_000);
    assert.deepEqual(dropped, ["blob:https://hub.home/1"]);
    await shut(page);
    assert.equal(page.text("gadgets-status").includes(unsavedSays), false);
    await page.click("gadgets-file-save");
    assert.equal(kept.length, 1, "with the sheet shut the file is gone");
    page.view.confirms = true;
    await page.click(act(row(page), "Set it up again"));
    fill(page);
    await shut(page);
    assert.equal(wifiNow(page), "", "shutting the sheet forgets what was typed");
    await page.click(act(row(page), "Set it up again"));
    fill(page);
    await send(page, "gadgets-setup-form");
    await shut(page);
    assert.equal(page.text("gadgets-status"), `${unsavedSays} Tap Set it up again on Sofa controller.`);
    page.replies["POST /api/gadgets/controller-1/setup"] = { id: "controller-1", name: "../../evil.sh", text: program };
    await page.click(act(row(page), "Set it up again"));
    fill(page);
    await send(page, "gadgets-setup-form");
    assert.deepEqual([page.text("gadgets-setup-status"), page.shown("gadgets-file")], ["Couldn't make the file: the hub's reply wasn't one.", false]);
  } finally {
    URL.createObjectURL = own.create;
    URL.revokeObjectURL = own.revoke;
    Reflect.deleteProperty(globalThis, "CSS");
  }
});

test("what's typed for a set-up is checked in plain words before anything is sent", () => {
  assert.deepEqual(setupAsk(wifi.name, wifi.password, ` ${wifi.address} `), { wifiName: wifi.name, wifiPassword: wifi.password, address: wifi.address });
  assert.deepEqual(setupAsk("x", "", "10.0.0.2"), { wifiName: "x", wifiPassword: "", address: "10.0.0.2" });
  for (const [name, password, address] of [["", "12345678", wifi.address], ["n".repeat(33), "12345678", wifi.address], ["\u00e9".repeat(17), "12345678", wifi.address], ["a\u202eb", "12345678", wifi.address], ["x", "short", wifi.address], ["x", "p".repeat(64), wifi.address], ["x", "12345678", "hub.home"], ["x", "12345678", ""]]) assert.equal(typeof setupAsk(name, password, address), "string", `${name}|${password}|${address}`);
  assert.deepEqual(["10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.0.9"].map(isHomeAddress), [true, true, true, true]);
  assert.deepEqual(["172.32.0.1", "192.168.1", "192.168.01.2", "192.168.1.256", "100.64.0.1", "::1"].map(isHomeAddress), [false, false, false, false, false, false]);
});

test("when it was last heard is the later of a press and its own asking, and its version, its board and whether it's the newest are said", () => {
  assert.equal(lastHeard({ ...controller, heardAt: "2026-12-14T07:00:00.000Z", update: { ...quiet, heardAt: at } }), at);
  assert.equal(lastHeard({ ...controller, heardAt: at, update: { ...quiet, heardAt: "2026-12-14T07:00:00.000Z" } }), at);
  assert.equal(lastHeard(controller), null);
  assert.equal(programLine({ ...controller, tokenAt: added }, now), "");
  assert.equal(programLine(controller, now), `Its newest program is version ${newest}.`);
  assert.equal(programLine({ ...controller, update: { ...quiet, heardAt: at } }, now), `Its newest program is version ${newest}. It hasn't said which one it runs.`);
  assert.equal(programLine({ ...controller, update: { ...quiet, runs: newest, heardAt: at } }, now), `Runs version ${newest}, the newest.`);
  assert.equal(programLine({ ...controller, update: { ...quiet, runs: newest, heardAt: at, last: { what: "done", version: newest, at } } }, now), `Runs version ${newest}, the newest. Updated 08:05.`);
  assert.equal(programLine(/** @type {any} */ (updating({})), now), `Runs version ${older}.`);
  assert.deepEqual([boardLine(/** @type {any} */ (updating({ board: "Raspberry Pi Pico 2 W with RP2350; MicroPython 1.29.0" }))), boardLine(controller)], ["It says it's a Raspberry Pi Pico 2 W with RP2350; MicroPython 1.29.0.", ""]);
});

test("a key that's stuck down is named on the pad's row, with what to try, and one off a keypad that isn't fitted any more isn't", async () => {
  const boxes = (/** @type {any} */ one) => one.querySelectorAll(".gp-update").map((/** @type {any} */ box) => box.textContent);
  const set = { ...deskPad, heardAt: at };
  assert.deepEqual(boxes(row(await withThese([{ ...set, stuck: ["key-star"] }]))), [`Key * is stuck down${stuckOneSays}`]);
  assert.deepEqual(boxes(row(await withThese([set]))), []);
  assert.deepEqual(boxes(row(await withThese([{ ...set, parts: ["dial"], stuck: ["key-star"] }]))), []);
  assert.deepEqual(stuckView(["Key 1", "Key 5"]), { title: "Key 1 and Key 5 are stuck down", words: stuckOneSays });
  assert.deepEqual(stuckView(["Key 1", "Key 4", "Key 7", "Key *"]), { title: "Key 1, Key 4, Key 7 and Key * are stuck down", words: stuckWireSays });
  assert.equal(stuckView([]), null);
});

test("an update shows as ready with a button, starts only on his tap, then says it's waiting, done, or went back by itself", async () => {
  assert.equal(updateView(controller, now), null);
  assert.equal(updateView({ ...controller, update: { ...quiet, runs: newest, heardAt: at } }, now), null);
  const page = await withThese([updating({ board: "Raspberry Pi Pico 2 W" })], { "POST /api/gadgets/controller-1/update": { id: "controller-1", version: newest, allowed: 180 } });
  const box = () => row(page).querySelector(".gp-update");
  assert.deepEqual([box().querySelector(".gp-update-title").textContent, act(box(), "Update now").getAttribute("aria-label")], ["Update ready", "Update Sofa controller now"]);
  assert.match(box().textContent, /Nothing starts until you tap\./);
  assert.match(row(page).textContent, /It says it's a Raspberry Pi Pico 2 W\./);
  await page.pass(20_000);
  assert.deepEqual(sent(page), [], "looking at the page never starts one");
  page.replies["/api/gadgets"] = { ...fromTheApi, gadgets: [updating({ allowed: 150 })] };
  await page.click(act(box(), "Update now"));
  assert.deepEqual(sent(page), [["POST", "/api/gadgets/controller-1/update", null]]);
  assert.deepEqual([box().querySelector(".gp-update-title").textContent, box().querySelectorAll("button").length], ["Updating", 0]);
  assert.match(box().textContent, /It has 3 minutes left to start\./);
  page.replies["/api/gadgets"] = { ...fromTheApi, gadgets: [updating({ last: { what: "back", version: newest, at } })] };
  await page.pass(6_000);
  assert.deepEqual([box().querySelector(".gp-update-title").textContent, act(box(), "Update now") !== undefined], ["Update ready", true]);
  assert.match(box().textContent, /went back to the old one by itself \(08:05\)/);
  page.replies["POST /api/gadgets/controller-1/update"] = () => replied(409, { error: "There's no update waiting for that gadget" });
  await page.click(act(box(), "Update now"));
  assert.equal(page.text("gadgets-status"), "Couldn't start it: There's no update waiting for that gadget.");
  page.replies["/api/gadgets"] = { ...fromTheApi, gadgets: [{ ...controller, update: { ...quiet, runs: newest, heardAt: at, last: { what: "done", version: newest, at } } }] };
  await page.pass(6_000);
  assert.equal(box(), null);
  assert.match(row(page).textContent, new RegExp(`Runs version ${newest}, the newest\\. Updated 08:05\\.`));
});

test("what's fitted can be changed later, saying an update follows, and saving it as it was sends nothing", async () => {
  const page = await withThese([deskPad, { ...roomBox, tokenAt: added }, controller], { "PUT /api/gadgets/shortcuts-1/parts": { id: "shortcuts-1", parts: ["keypad"], version: newest }, "PUT /api/gadgets/roombox-1/parts": { id: "roombox-1", parts: [], version: newest } });
  assert.ok(row(page).textContent.includes("Fitted: Keypad, Dial, Small screen, Buzz motor."));
  await page.click(act(row(page), "What's fitted"));
  assert.deepEqual([page.text("gadgets-sheet-title"), ticks(page.byId("gadgets-fitted-parts"))], ["What's fitted on Desk pad", [["Keypad", true], ["Dial", true], ["Second dial", false], ["Small screen", true], ["Buzz motor", true], ["Tag reader", false]]]);
  assert.match(page.text("gadgets-fitted-form"), /so an update follows/);
  await send(page, "gadgets-fitted-form");
  assert.deepEqual([page.byId("gadgets-sheet").open, sent(page)], [false, []]);
  await page.click(act(row(page), "What's fitted"));
  page.byId("gadgets-fitted-parts").querySelectorAll("input")[2].checked = true;
  await send(page, "gadgets-fitted-form");
  assert.deepEqual(sent(page), [["PUT", "/api/gadgets/shortcuts-1/parts", { parts: ["keypad", "dial", "dialtwo", "oled", "buzz"] }]]);
  assert.match(page.text("gadgets-status"), /^Saved what's fitted on Desk pad\. .*an update follows: tap Update now when it says Update ready\.$/);
  await page.click(act(row(page, 1), "What's fitted"));
  page.byId("gadgets-fitted-parts").querySelectorAll("input")[0].checked = false;
  await send(page, "gadgets-fitted-form");
  assert.equal(page.text("gadgets-status"), "Saved what's fitted on Room box.", "one that's never been set up has no update to wait for");
  assert.deepEqual(acts(row(page, 2)).includes("What's fitted"), false, "a controller has only its screen to fit");
});

test("each gadget's options are the hub's own list for what's fitted, a tap sends the one, and a refusal puts the tick back", async () => {
  const page = await withThese([deskPad, controller], { "PUT /api/gadgets/shortcuts-1/options": { id: "shortcuts-1", options: { buzz: false, shifted: false } } });
  const rows = () => row(page).querySelectorAll(".gp-tick");
  assert.deepEqual(rows().map((/** @type {any} */ one) => [one.textContent, one.querySelector("input").checked]), kinds.options.map((option) => [option.name, option.start]));
  assert.equal(row(page, 1).querySelectorAll(".gp-tick").length, 0);
  const flip = async (/** @type {number} */ one, /** @type {boolean} */ on) => {
    const tick = rows()[one].querySelector("input");
    tick.checked = on;
    await changed(page, tick);
  };
  await flip(0, false);
  assert.deepEqual([sent(page), page.text("gadgets-status")], [[["PUT", "/api/gadgets/shortcuts-1/options", { buzz: false }]], `Saved for Desk pad. ${soonSays}`]);
  await flip(1, true);
  assert.equal(page.text("gadgets-status"), `Saved for Desk pad. ${restartSays}`, "the screen's option is only read as the pad starts");
  page.replies["PUT /api/gadgets/shortcuts-1/options"] = () => replied(500, { error: "The gadgets couldn't be saved" });
  await flip(1, true);
  assert.deepEqual([rows()[1].querySelector("input").checked, page.text("gadgets-status")], [false, "Couldn't change it: The gadgets couldn't be saved."]);
});

const following = { id: "shifted", name: "The small screen's picture sits two dots to one side (an SH1106 screen)", part: "follow", start: false };

test("a little screen has nothing to press and one option, which the desk pad's of the same name doesn't show twice, and it's picked up by itself", async () => {
  assert.ok(api("options.ts").includes(`{ id: "${following.id}", name: "${following.name}", part: "${following.part}", start: ${following.start} }`), "the hub's own line");
  const little = { ...base, id: "littlescreen-1", name: "Little screen", kind: "littlescreen", parts: ["follow"], options: { shifted: false }, heardAt: null, seen: [] };
  const page = await withThese([little, deskPad], { "/api/gadgets/pico": { ...kinds, kinds: [...kinds.kinds, { id: "littlescreen", name: "Little screen", parts: ["follow"], says: "What's on the wall." }], parts: [...kinds.parts, { id: "follow", name: "Screen that follows the wall", kinds: ["littlescreen"] }], options: [...kinds.options, following] }, "PUT /api/gadgets/littlescreen-1/options": { id: "littlescreen-1", options: { shifted: true } } });
  const options = (/** @type {number} */ at) => row(page, at).querySelectorAll(".gp-tick").map((/** @type {any} */ one) => one.textContent);
  assert.deepEqual([options(0), options(1)], [[following.name], kinds.options.map((option) => option.name)]);
  assert.equal(row(page).querySelectorAll(".gp-key").length, 0);
  assert.ok(row(page).querySelectorAll(".gp-letter").some((/** @type {any} */ one) => one.textContent.trim() === "Screen that follows the wall"));
  const tick = row(page).querySelector(".gp-tick").querySelector("input");
  tick.checked = true;
  await changed(page, tick);
  assert.equal(page.text("gadgets-status"), `Saved for Little screen. ${soonSays}`);
});

const clipButtons = listIn("defaults.ts", /export const clipButtons = (\[[^\]]+\])/);
const steering = { a: { press: { move: "home" } }, "dpad-up": { press: { move: "next-page" } } };
const clip = { ...base, id: "clipon-1", name: "Clip-on", kind: "clipon", parts: ["wire", "follow"], names: clipButtons, buttons: steering, defaults: steering, options: { shifted: false }, heardAt: null };

test("the controller's clip-on is drawn as the controller it sits on, with its buttons named as a game pad's are, and no way to move a stick, as only its buttons come down the wire", async () => {
  const plain = clipButtons.map((/** @type {string} */ one) => buttonName("clipon", one));
  assert.deepEqual(plain, clipButtons.map((/** @type {string} */ one) => buttonName("pad", one)));
  assert.deepEqual(clipDrawing.shapes.map((shape) => shape.button).sort(), [...clipButtons].sort());
  assert.deepEqual([listedButtons(/** @type {any} */ (clip)), listedButtons(/** @type {any} */ ({ ...clip, parts: ["follow"] }))], [["a", "dpad-up"], []], "its A is the wire's, not the 1.3 inch screen's button of the same name");
  const page = await withThese([clip], { "PUT /api/gadgets/clipon-1/buttons/a": {} });
  assert.deepEqual(row(page).querySelectorAll(".gp-key").map((/** @type {any} */ one) => one.getAttribute("aria-label").split(":")[0]).sort(), [...plain].sort());
  await page.click(row(page).querySelectorAll(".gp-key").find((/** @type {any} */ one) => one.getAttribute("aria-label").startsWith("A:")));
  assert.equal(page.text("gadgets-form-title"), "A");
  page.byId("gadgets-press").value = "next-page";
  await send(page, "gadgets-form");
  assert.deepEqual(sent(page).at(-1), ["PUT", "/api/gadgets/clipon-1/buttons/a", { press: { move: "next-page" } }]);
  const bare = await withThese([{ ...clip, parts: ["follow"] }]);
  assert.equal(row(bare).querySelectorAll(".gp-key").length, 0, "with the wire taken off its parts there's nothing to press");
});

test("the light grid's option says it's picked up by itself, as the face takes it from its next ask", () => {
  assert.ok(takenSoon.includes("rowslow"));
});

test("a dial's sheet has When it's turned as well, with only what suits a dial, and what does something is listed under the drawing with the rest in one shut fold", async () => {
  assert.deepEqual(offered(dialMoves, ["door"], "dial").map((move) => move.id), ["lights-dim", "louder", "music-volume", "quieter"]);
  assert.equal(setWords(dials["dial-1"], dialMoves, { pages: [], scenes: [] }), "Turn: Dim the lights \u00b7 Press: Lights off");
  assert.match(turnWords({ move: "gone" }, dialMoves), /no longer on the list/);
  assert.equal(sameSet(dials["dial-1"], { ...dials["dial-1"], turn: { move: "music-volume" } }), false);
  const page = await withThese([deskPad], { "PUT /api/gadgets/shortcuts-1/buttons/dial-1": {}, "DELETE /api/gadgets/shortcuts-1/buttons/dial-1": {} });
  const [list, spare] = [row(page).querySelector(".gg-list"), row(page).querySelector(".gg-spare")];
  assert.deepEqual([list.closest("details"), list.querySelectorAll(".gg-cell").length, spare.open, spare.querySelectorAll(".gg-cell").length], [null, 2, false, 15]);
  const drawn = (/** @type {string} */ name) => row(page).querySelectorAll(".gp-key").find((/** @type {any} */ one) => one.getAttribute("aria-label").startsWith(`${name}:`));
  await page.click(drawn("Key 1"));
  assert.deepEqual([page.text("gadgets-form-title"), page.text("gadgets-press-label"), page.shown("gadgets-turn-row"), page.shown("gadgets-hold-row")], ["Key 1", "Pressed", false, true]);
  await page.click(drawn("Dial 1"));
  assert.deepEqual([page.text("gadgets-form-title"), page.shown("gadgets-turn-row"), page.shown("gadgets-hold-row"), page.byId("gadgets-turn").value, page.byId("gadgets-press").value], ["Dial 1", true, true, "lights-dim", "lights-off"]);
  assert.equal(page.text("gadgets-usual"), "Default: Turn: Dim the lights \u00b7 Press: Lights off.");
  assert.deepEqual(page.byId("gadgets-turn").querySelectorAll("option").map((/** @type {any} */ one) => one.textContent), [nothingSays, "Dim the lights", "Music volume", "Jarvis's volume", "Jarvis's volume, the other way round"]);
  page.byId("gadgets-turn").value = "music-volume";
  await send(page, "gadgets-form");
  assert.deepEqual(sent(page).at(-1), ["PUT", "/api/gadgets/shortcuts-1/buttons/dial-1", { press: { move: "lights-off" }, turn: { move: "music-volume" } }]);
  assert.equal(page.text("gadgets-status"), "Dial 1 on Desk pad: Turn: Music volume \u00b7 Press: Lights off.");
  await page.click(drawn("Dial 1"));
  await send(page, "gadgets-form");
  assert.deepEqual(sent(page).at(-1)?.slice(0, 2), ["DELETE", "/api/gadgets/shortcuts-1/buttons/dial-1"], "set back to its default, it isn't kept as a change");
});

test("a move the hub says a kind may not have isn't offered to it, one already saved there is still shown, and saving it again is refused before it's sent", async () => {
  const moves = dialMoves.map((move) => (move.id === "talk" ? { ...move, notFor: ["test"] } : move));
  assert.deepEqual([offered(moves, [], "hold", "test"), offered(moves, [], "hold", "controller"), offered(moves, [], "hold")].map((list) => list.some((move) => move.id === "talk")), [false, true, true]);
  const tagged = dialMoves.map((move) => (move.id === "talk" ? { ...move, notFor: ["test", "tag"] } : move));
  assert.deepEqual([offered(tagged, [], "hold", "roombox", "tag-0123456789"), offered(tagged, [], "hold", "roombox", "key-1")].map((list) => list.some((move) => move.id === "talk")), [false, true], "a tag is never offered hold to talk");
  const bench = { ...testBoard, parts: ["keypad"], seen: ["key-1", "key-2"], changed: ["key-2"], buttons: { "key-2": { press: { move: "talk" } } } };
  const page = await withThese([bench, controller], { "/api/gadgets/moves": { ...table, moves } });
  const has = () => page.byId("gadgets-press").querySelectorAll("option").some((/** @type {any} */ one) => one.value === "talk");
  await page.click(rowOf(row(page), "Key 1"));
  assert.equal(has(), false);
  await shut(page);
  await page.click(rowOf(row(page), "Key 2"));
  assert.deepEqual([has(), page.byId("gadgets-press").value], [true, "talk"]);
  await send(page, "gadgets-form");
  assert.deepEqual([page.text("gadgets-form-status"), sent(page)], ["Pick something from the list.", []]);
  await shut(page);
  await page.click(drawnKey(row(page, 1), "Joystick left"));
  assert.equal(has(), true);
});

test("a tag shows by its short label only, lights the reader and its own row for a moment though it's let go at once, and its sheet has no hold", async () => {
  /** @type {((reply: unknown) => void)[]} */
  const waiting = [];
  const live = (/** @type {number} */ seq, /** @type {[string, string][]} */ presses) => ({ seq, presses: presses.map(([button, action], one) => ({ seq: seq - presses.length + one + 1, button, action, at })), heardAt: at });
  const page = await withThese([roomBox], { "/api/gadgets/roombox-1/live": () => new Promise((done) => waiting.push(done)), "PUT /api/gadgets/roombox-1/buttons/tag-3fa91c07be": {} });
  assert.deepEqual(row(page).querySelectorAll(".quiet-label").map((/** @type {any} */ one) => one.textContent), ["Its tags"]);
  assert.deepEqual(row(page).querySelectorAll(".gg-cell").map((/** @type {any} */ one) => [one.querySelector(".gg-cell-name").textContent, one.querySelector(".gg-cell-does").textContent]), [["Tag 89", "Set a room scene: film \u00b7 changed"], ["Tag be", nothingSays]]);
  await page.pass(liveStartMs + 1200);
  /** @type {(reply: unknown) => void} */ (waiting.shift())(replied(200, live(2, [[fob, "down"], [fob, "up"]])));
  await page.settle();
  const lit = () => row(page).querySelectorAll(".gp-lit").map((/** @type {any} */ one) => one.tagName.toLowerCase());
  assert.deepEqual([lit(), rowOf(row(page), "Tag be").classList.contains("gp-lit")], [["rect", "button"], true]);
  await page.pass(litForMs);
  assert.deepEqual(lit(), []);
  assert.equal(/tag-[0-9a-f]/.test(JSON.stringify([...page.byId("page-gadgets").querySelectorAll("*")].map((/** @type {any} */ one) => [one.children.length === 0 ? one.textContent : "", [...one.attributes.values()]]))), false, "its own name is nowhere on the page");
  await page.click(rowOf(row(page), "Tag be"));
  assert.deepEqual([page.text("gadgets-form-title"), page.text("gadgets-press-label"), page.shown("gadgets-hold-row"), page.shown("gadgets-turn-row")], ["Tag be", "Tapped", false, false]);
  page.byId("gadgets-press").value = "home";
  await send(page, "gadgets-form");
  assert.deepEqual([sent(page).at(-1), page.text("gadgets-status")], [["PUT", `/api/gadgets/roombox-1/buttons/${fob}`, { press: { move: "home" } }], "Tag be on Room box: Home."]);
  const none = await withThese([{ ...roomBox, seen: [], changed: [], buttons: {}, labels: {} }]);
  assert.ok(row(none).textContent.includes(noTagsSays));
});

test("a key tapped and let go in the same moment still lights long enough to see", async () => {
  /** @type {((reply: unknown) => void)[]} */
  const waiting = [];
  const page = await withThese([controller], { "/api/gadgets/controller-1/live": () => new Promise((done) => waiting.push(done)) });
  await page.pass(liveStartMs + 1200);
  /** @type {(reply: unknown) => void} */ (waiting.shift())(replied(200, { seq: 2, presses: [{ seq: 1, button: "a", action: "down", at }, { seq: 2, button: "a", action: "up", at }], heardAt: at }));
  await page.settle();
  const lit = () => row(page).querySelectorAll(".gp-lit").length;
  assert.equal(lit(), 2, "in the drawing and in the list");
  await page.pass(litLeastMs);
  assert.equal(lit(), 0);
});

test("a room box says where its readings are, or by name which switch they wait for", async () => {
  const page = await withThese([roomBox]);
  await page.click(act(row(page), "Remove"));
  assert.equal(page.view.confirmed[0], "Remove Room box? Its token stops working at once and its button changes are forgotten. So are its readings.");
  assert.ok(row(page).querySelectorAll("a").some((/** @type {any} */ one) => (one.getAttribute("href") ?? one.href) === "#room/sensors"));
  const off = await withThese([roomBox], {}, {});
  assert.ok(row(off).textContent.includes(readingsOffSays));
  assert.match(readingsOffSays, /set SENSORS to on in api\/\.env/);
  const told = await withThese([roomBox], { "/api/gadgets/pico": { ...kinds, sensors: false } });
  assert.ok(row(told).textContent.includes(readingsOffSays), "the hub's own word for it is the one that counts");
});

test("a gadget with the lamp fitted says where the lamp is, or by name which switch it waits for, and one without says nothing of it", async () => {
  const told = (/** @type {boolean} */ lights) => ({ "/api/gadgets/pico": { ...kinds, sensors: true, lights } });
  const page = await withThese([roomBox, { ...roomBox, id: "roombox-2", parts: ["sensors"] }], told(false));
  assert.match(lampOffSays, /set LIGHTS to on in api\/\.env on the server, then in ~\/docker run docker compose up -d --wait api\./);
  assert.deepEqual([0, 1].map((one) => row(page, one).textContent.includes(lampOffSays)), [true, false]);
  const links = () => row(page).querySelectorAll("a").map((/** @type {any} */ one) => one.getAttribute("href") ?? one.href);
  assert.deepEqual(links(), ["#room/sensors"]);
  Object.assign(page.replies, told(true));
  await page.pass(kindsEveryMs + 6_000);
  assert.deepEqual([row(page).textContent.includes(lampOffSays), links()], [false, ["#room/sensors", "#room/lights"]], "switched on while the page is open, the line changes with it");
  assert.equal(isPicoReply({ ...kinds, lights: "yes" }), false);
});

test("a sensor board set up the old way has the hub's own line and one button that adds it again as a gadget and opens its set-up; one with no kind has the line alone", async () => {
  const [room, frame, filament] = /** @type {any} */ (pageReplies()["/api/sensors"]).boards;
  const boards = [{ id: filament.id, name: filament.name, role: "filament", kind: "filamentbox", says: "No updates over Wi-Fi: add it again here to get them. It keeps working as it is." }, { id: frame.id, name: frame.name, role: "other", kind: null, says: "No updates over Wi-Fi." }];
  assert.equal(isPicoReply({ ...kinds, sensors: true, boards }), true);
  for (const bad of [{ boards: [{ ...boards[0], says: "" }] }, { boards: [{ ...boards[0], kind: 3 }] }, { boards: [{ ...boards[0], id: "Bad Id" }] }, { boards: "none" }, { sensors: "yes" }]) assert.equal(isPicoReply({ ...kinds, ...bad }), false, JSON.stringify(bad));
  const page = await withThese([], { "/api/gadgets/pico": { ...kinds, sensors: true, boards }, "POST /api/gadgets/pico": () => replied(409, { error: "That board is a gadget already" }) });
  const board = (/** @type {number} */ place) => page.byId("sensors-boards").children[place];
  assert.deepEqual([0, 1, 2].map((one) => [board(one).querySelector(".rl-name").textContent, acts(board(one))]), [[room.name, ["New token", "Remove"]], [frame.name, ["New token", "Remove"]], [filament.name, ["Add it again here", "New token", "Remove"]]]);
  assert.ok(board(2).textContent.includes(boards[0].says) && board(1).textContent.includes(boards[1].says) && !board(0).textContent.includes("No updates"));
  assert.equal(act(board(2), "Add it again here").getAttribute("aria-label"), `Add ${filament.name} again as a gadget`);
  await page.click(act(board(2), "Add it again here"));
  assert.deepEqual([page.text("sensors-status"), page.byId("gadgets-sheet").open], ["Couldn't add it: That board is a gadget already.", false]);
  const again = { ...base, id: filament.id, name: filament.name, kind: "filamentbox", parts: ["filament"], tokenAt: added };
  page.replies["POST /api/gadgets/pico"] = () => replied(201, { gadget: again, most: 16 });
  page.replies["/api/gadgets"] = { ...fromTheApi, gadgets: [again] };
  page.replies["/api/gadgets/pico"] = { ...kinds, sensors: true, boards: [boards[1]] };
  await page.click(act(board(2), "Add it again here"));
  assert.deepEqual(sent(page).at(-1), ["POST", "/api/gadgets/pico", { board: filament.id }]);
  assert.deepEqual([page.byId("gadgets-sheet").open, page.text("gadgets-sheet-title"), page.shown("gadgets-setup-fields")], [true, `Set up ${filament.name}`, true]);
  assert.deepEqual([page.byId("sensors-boards").children.length, row(page).querySelector(".gg-name").textContent], [2, filament.name], "it's a gadget now, so it's listed once");
});

test("a gadget set up but not heard from says so, New token explains where it goes, and Remove and Back to default are as they were", async () => {
  const page = await withThese([{ ...controller, changed: ["a"] }], { "POST /api/gadgets/controller-1/token": { gadget: {}, token }, "DELETE /api/gadgets/controller-1": {}, "DELETE /api/gadgets/controller-1/buttons": {} });
  assert.equal(row(page).querySelector(".gg-heard").textContent, notHeardSays);
  assert.deepEqual(acts(row(page)), ["Set it up again", "All buttons back to default", "New token", "Remove"]);
  await page.click(act(row(page), "New token"));
  assert.deepEqual([page.byId("gadgets-lines").value, page.text("gadgets-where")], [token, picoTokenNote]);
  await shut(page);
  await page.click(act(row(page), "All buttons back to default"));
  await page.click(act(row(page), "Remove"));
  assert.deepEqual(sent(page).map(([method, path]) => `${method} ${path}`), ["POST /api/gadgets/controller-1/token", "DELETE /api/gadgets/controller-1/buttons", "DELETE /api/gadgets/controller-1"]);
});

test("with Pico gadgets switched off the pad is as it was, the page says how they're switched on by name and asks no more than once a minute, and one left over can only be removed", async () => {
  const { parts: _parts, version: _version, ...left } = controller;
  const page = await withThese([pad, left], { "/api/gadgets/pico": () => replied(404, { error: "Pico gadgets are switched off: set PICO_GADGETS to on in api/.env" }) });
  assert.deepEqual([page.shown("gadgets-pico-off"), page.shown("gadgets-add"), page.shown("gadgets-empty-pico")], [true, false, false]);
  assert.match(page.text("gadgets-pico-off"), /set PICO_GADGETS to on in api\/\.env on the server, then in ~\/docker run docker compose up -d --wait api\./);
  assert.deepEqual([page.text("gadgets-load"), page.byId("gadgets-card").querySelector(".try-again")], ["", null], "a switch that's off is no failure");
  assert.deepEqual(acts(row(page)), ["All buttons back to default", "Remove"]);
  assert.deepEqual([row(page, 1).querySelector(".gg-heard").textContent, acts(row(page, 1)), row(page, 1).querySelectorAll(".gp-key").length], [offSays, ["Remove"], controllerButtons.length]);
  assert.deepEqual([row(page, 1).textContent.includes(tapOneSays), row(page, 1).textContent.includes("lights up here")], [true, false], "nothing lights up from one that's switched off");
  await page.pass(30_000);
  assert.equal(page.asked("/api/gadgets/pico"), 1);
  page.replies["/api/gadgets/pico"] = kinds;
  await page.pass(kindsEveryMs);
  assert.deepEqual([page.asked("/api/gadgets/pico"), page.shown("gadgets-add"), page.shown("gadgets-pico-off")], [2, true, false]);
  const fresh = await withThese([{ ...controller, tokenAt: added }]);
  assert.deepEqual([row(fresh).textContent.includes(tapOneSays), row(fresh).textContent.includes("lights up here")], [true, false], "nor from one that isn't set up");
});

test("guests see none of it and an open sheet shuts, a lockdown empties it, and a hub that can't be reached says so with Try again", async () => {
  const page = await withThese([roomBox, controller]);
  await page.click(act(row(page, 1), "Set it up again"));
  fill(page);
  page.replies["/api/gadgets"] = { guest: true, gadgets: [], kinds: ["pad"], most: 16, asking: null };
  page.replies["/api/sensors"] = { .../** @type {any} */ (pageReplies()["/api/sensors"]), boards: [], guest: true };
  await page.pass(6_000);
  assert.deepEqual([page.byId("gadgets-sheet").open, wifiNow(page), page.byId("gadgets-list").children.length, page.shown("gadgets-guest"), page.shown("gadgets-add"), page.shown("gadgets-pico-off")], [false, "", 0, true, false, false]);
  assert.equal(page.byId("page-gadgets").textContent.includes("Tag 89"), false);
  assert.deepEqual([page.shown("gadgets-boards"), page.byId("sensors-boards").children.length], [false, 0], "the boards go with them, though they're only read once a minute");
  const locked = await withThese([roomBox]);
  locked.replies["/api/gadgets"] = () => replied(423, { error: "The hub is locked down, so gadgets wait until that's undone" });
  await locked.pass(6_000);
  assert.deepEqual([locked.byId("gadgets-list").children.length, locked.shown("gadgets-add"), locked.shown("gadgets-boards")], [0, false, false]);
  assert.equal(locked.text("gadgets-load"), "Couldn't load the gadgets: The hub is locked down, so gadgets wait until that's undone.");
  const away = await withThese([controller], { "/api/gadgets/pico": offline });
  assert.deepEqual([away.text("gadgets-load"), away.byId("gadgets-list").children.length, away.shown("gadgets-add")], ["Couldn't reach the API.", 1, false], "the gadgets still show when only the kinds couldn't be read");
  away.replies["/api/gadgets/pico"] = kinds;
  await away.click(away.byId("gadgets-card").querySelector(".try-again"));
  await away.pass(6_000);
  assert.deepEqual([away.text("gadgets-load"), away.shown("gadgets-add"), away.byId("gadgets-card").querySelector(".try-again")], ["", true, null]);
});

test("Play a playlist asks which one from Spotify's own list, all of it, only once it's picked, with plain words when there's nothing to pick from", async () => {
  assert.deepEqual(playlistsFrom(listOf([{ uri: morning, name: "Morning" }, { uri: evening, name: "" }, { uri: "https://elsewhere.example", name: "x" }, { uri: `${morning}0`, name: "x" }], true)), { playlists: [{ id: morning, name: "Morning" }, { id: evening, name: noNameSays }], more: true });
  assert.equal(playlistsFrom({ playlists: "none" }), null);
  assert.deepEqual(refFrom("music-playlist", morning, "", dialMoves), { move: "music-playlist", with: morning });
  for (const odd of ["", "Morning", `spotify:album:${"a1".repeat(11)}`]) assert.equal(refFrom("music-playlist", odd, "", dialMoves), "Pick which playlist.");
  const words = (/** @type {any} */ playlists) => refWords({ move: "music-playlist", with: morning }, dialMoves, { pages: [], scenes: [], playlists });
  assert.deepEqual([words(null), words([{ id: morning, name: "Morning" }]), words([])], ["Play a playlist", "Play a playlist: Morning", `Play a playlist: ${goneFromSpotify}`]);
  const asked = /** @type {string[]} */ ([]);
  const page = await withThese([controller], { "/api/spotify/playlists": (/** @type {any} */ ask) => {
    asked.push(ask.path);
    return ask.path.endsWith("offset=0") ? listOf([{ uri: morning, name: "<b>Morning</b>" }], true) : listOf([{ uri: evening, name: "Evening" }]);
  }, "PUT /api/gadgets/controller-1/buttons/left": {} });
  const choose = async (/** @type {Page} */ on) => {
    await on.click(drawnKey(row(on), "Joystick left"));
    on.byId("gadgets-press").value = "music-playlist";
    await changed(on, on.byId("gadgets-press"));
  };
  await page.click(drawnKey(row(page), "Joystick left"));
  assert.deepEqual(asked, [], "Spotify isn't asked until it's wanted");
  await page.click("gadgets-form-shut");
  await choose(page);
  assert.deepEqual(asked, [`/api/spotify/playlists?limit=${playlistsEach}&offset=0`, `/api/spotify/playlists?limit=${playlistsEach}&offset=${playlistsEach}`]);
  assert.deepEqual([page.text("gadgets-press-choice-label"), page.byId("gadgets-press-choice").querySelectorAll("option").map((/** @type {any} */ one) => one.textContent), page.byId("gadgets-form").querySelectorAll("b").length], ["Which playlist", ["<b>Morning</b>", "Evening"], 0]);
  page.byId("gadgets-press-choice").value = evening;
  await send(page, "gadgets-form");
  assert.deepEqual(sent(page).at(-1), ["PUT", "/api/gadgets/controller-1/buttons/left", { press: { move: "music-playlist", with: evening } }]);
  for (const [reply, says] of /** @type {[any, string][]} */ ([[() => replied(404, { error: "Spotify is switched off" }), spotifyOffSays], [() => replied(409, { error: "Spotify isn't signed in: open the Spotify page on the hub (spotify.html) and sign in" }), "Spotify isn't signed in: open the Spotify page on the hub (spotify.html) and sign in"], [listOf([]), noPlaylistsSays], [offline, "Couldn't reach the API"]])) {
    const one = await withThese([controller], { "/api/spotify/playlists": reply });
    await choose(one);
    assert.deepEqual([one.text("gadgets-press-choice-label"), one.byId("gadgets-press-choice").querySelectorAll("option").length], [says, 0]);
    await send(one, "gadgets-form");
    assert.deepEqual([one.text("gadgets-form-status"), sent(one)], ["Pick which playlist.", []]);
  }
});

test("a saved playlist is shown by its name, or as gone when Spotify hasn't got it any more, and never by its address", async () => {
  const set = { ...controller, changed: ["left"], buttons: { ...sticks, left: { press: { move: "music-playlist", with: morning } } } };
  const note = (/** @type {Page} */ page) => `${drawnKey(row(page), "Joystick left").getAttribute("aria-label").replace("Joystick left: ", "")}${/ \u00b7 changed$/.exec(rowOf(row(page), "Joystick").querySelector(".gg-cell-does").textContent)?.[0] ?? ""}`;
  const page = await withThese([set], { "/api/spotify/playlists": listOf([{ uri: evening, name: "Evening" }]) });
  assert.equal(note(page), `Play a playlist: ${goneFromSpotify} \u00b7 changed`);
  await page.click(drawnKey(row(page), "Joystick left"));
  assert.deepEqual(page.byId("gadgets-press-choice").querySelectorAll("option").map((/** @type {any} */ one) => [one.value, one.textContent]), [[morning, goneFromSpotify], [evening, "Evening"]]);
  assert.equal(page.byId("gadgets-press-choice").value, morning);
  assert.equal(page.byId("page-gadgets").textContent.includes("spotify:"), false);
  assert.equal(note(await withThese([set], { "/api/spotify/playlists": listOf([{ uri: morning, name: "Morning" }]) })), "Play a playlist: Morning \u00b7 changed");
  assert.equal(note(await withThese([set], { "/api/spotify/playlists": () => replied(404, { error: "Spotify is switched off" }) })), "Play a playlist \u00b7 changed");
});

test("a second tap on Add it adds nothing more, however long the list takes to be read again", async () => {
  /** @type {((reply: unknown) => void)[]} */
  const waiting = [];
  const page = await withThese([], { "POST /api/gadgets/pico": () => replied(201, { gadget: { ...controller, tokenAt: added }, most: 16 }) });
  await page.click("gadgets-add");
  page.replies["/api/gadgets"] = () => new Promise((done) => waiting.push(done));
  await page.click("gadgets-add-go");
  assert.deepEqual([page.byId("gadgets-add-go").disabled, page.text("gadgets-add-status")], [true, "Added. Getting its set-up ready."]);
  await page.click("gadgets-add-go");
  assert.equal(sent(page).length, 1);
  for (const done of waiting.splice(0)) done(replied(200, { ...fromTheApi, gadgets: [{ ...controller, tokenAt: added }] }));
  await page.settle();
  assert.equal(page.text("gadgets-sheet-title"), "Set up Sofa controller");
  page.replies["/api/gadgets"] = { ...fromTheApi, gadgets: [] };
  await shut(page);
  await page.click("gadgets-add");
  assert.equal(page.byId("gadgets-add-go").disabled, false, "and it's there for the next one");
});

test("a page, a scene or a playlist he's just picked stays picked when a list that was on its way arrives", async () => {
  const late = async (/** @type {string} */ path, /** @type {any} */ set, /** @type {any} */ reply, /** @type {string} */ picked, prepare = async (/** @type {Page} */ _page) => {}) => {
    const page = await withThese([{ ...controller, buttons: { ...sticks, left: { press: set } } }]);
    await page.settle();
    await prepare(page);
    /** @type {((reply: unknown) => void)[]} */
    const waiting = [];
    page.replies[path] = () => new Promise((done) => waiting.push(done));
    await page.click(drawnKey(row(page), "Joystick left"));
    const box = page.byId("gadgets-press-choice");
    const other = page.page.createElement("option");
    other.value = picked;
    if (!box.querySelectorAll("option").some((/** @type {any} */ one) => one.value === picked)) box.append(other);
    box.value = picked;
    assert.ok(waiting.length > 0, path);
    for (const done of waiting.splice(0)) done(replied(200, reply));
    await page.settle();
    return box.value;
  };
  const replies = /** @type {any} */ (pageReplies());
  assert.equal(await late("/api/wall/pages", { move: "open-page", with: "train" }, replies["/api/wall/pages"], "weather"), "weather");
  assert.equal(await late("/api/scenes", { move: "scene", with: "film" }, { scenes: [{ id: "film", name: "film" }, { id: "gaming", name: "gaming" }] }, "gaming"), "gaming");
  const lists = listOf([{ uri: morning, name: "Morning" }, { uri: evening, name: "Evening" }]);
  assert.equal(await late("/api/spotify/playlists", { move: "music-playlist", with: morning }, lists, evening, async (page) => {
    page.replies["/api/spotify/playlists"] = lists;
    await page.pass(2 * (kindsEveryMs + 6_000));
  }), evening);
  const page = await withThese([{ ...controller, buttons: { ...sticks, left: { press: { move: "timer", with: 5 } } } }]);
  /** @type {((reply: unknown) => void)[]} */
  const waiting = [];
  page.replies["/api/wall/pages"] = () => new Promise((done) => waiting.push(done));
  await page.click(drawnKey(row(page), "Joystick left"));
  page.byId("gadgets-press-number").value = "25";
  for (const done of waiting.splice(0)) done(replied(200, replies["/api/wall/pages"]));
  await page.settle();
  assert.equal(page.byId("gadgets-press-number").value, "25");
});

test("a gadget shows at once though Spotify or the wall is slow to say what its buttons are set to, and the names go in when they come", async () => {
  const set = { ...controller, buttons: { ...sticks, left: { press: { move: "music-playlist", with: morning } }, right: { press: { move: "open-page", with: "train" } } } };
  const note = (/** @type {Page} */ page, /** @type {string} */ name) => drawnKey(row(page), name).getAttribute("aria-label").replace(`${name}: `, "");
  /** @type {((reply: unknown) => void)[]} */
  const waiting = [];
  const page = await withThese([set], { "/api/spotify/playlists": () => new Promise((done) => waiting.push(done)), "/api/wall/pages": silent });
  assert.deepEqual([note(page, "Joystick left"), note(page, "Joystick right")], ["Play a playlist", "Open a page: train"]);
  /** @type {(reply: unknown) => void} */ (waiting.shift())(replied(200, listOf([{ uri: morning, name: "Morning" }])));
  await page.settle();
  assert.equal(note(page, "Joystick left"), "Play a playlist: Morning");
});

test("what a tap did is said for a little while and then goes by itself", async () => {
  const page = await withThese([controller], { "DELETE /api/gadgets/controller-1": {} });
  await page.click(act(row(page), "Remove"));
  assert.equal(page.text("gadgets-status"), "Removed Sofa controller.");
  await page.pass(6_000);
  assert.equal(page.text("gadgets-status"), "Removed Sofa controller.");
  await page.pass(saidForMs + 6_000);
  assert.equal(page.text("gadgets-status"), "");
});

const phoneButtons = ["b1", "b2", "b3", "b4", "b5", "b6"];
const phoneSet = { b1: { press: { move: "lights-switch" } }, b5: { press: { move: "home" } } };
const oldPhone = { ...base, version: undefined, id: "oldphone-1", name: "Bench phone", kind: "oldphone", parts: ["page"], names: phoneButtons, buttons: phoneSet, defaults: phoneSet, options: { playing: false, jarvis: false } };
const phoneKinds = { ...kinds, kinds: [...kinds.kinds, { id: "oldphone", name: "Old phone or tablet", parts: ["page"], says: "An old phone's browser as a small screen with six buttons." }], parts: [...kinds.parts, { id: "page", name: "Its page", kinds: ["oldphone"] }], options: [...kinds.options, { id: "playing", name: "Show what's playing on Spotify, not the wall's page", part: "page", start: false }] };
const phoneCode = { id: "oldphone-1", code: "12345678", seconds: 600 };
const phonePage = (/** @type {any[]} */ gadgets, /** @type {Record<string, unknown>} */ more = {}) => withThese(gadgets, { "/api/gadgets/pico": phoneKinds, "POST /api/gadgets/oldphone-1/code": phoneCode, ...more });
const joinedAt = (/** @type {Page} */ page, /** @type {string} */ tokenAt) => (page.replies["/api/gadgets"] = { ...fromTheApi, gadgets: [{ ...oldPhone, tokenAt }] });

test("an old phone is drawn as a phone with six numbered buttons, each big enough to tap on the narrowest phone, and has no token, file or program of its own to see to", async () => {
  const plan = picoDrawing(oldPhone);
  assert.deepEqual(plan.shapes.map((shape) => [shape.button, shape.letter?.[0]]), phoneButtons.map((button, at) => [button, String(at + 1)]));
  for (const shape of plan.shapes) for (const side of [Number(shape.at.width), Number(shape.at.height)]) assert.ok(side * (258 / drawnWide) >= leastTap, `${shape.button} is ${side}`);
  for (const one of plan.shapes) for (const other of plan.shapes) if (one !== other) assert.ok(Math.abs(Number(one.at.x) - Number(other.at.x)) >= Number(one.at.width) || Math.abs(Number(one.at.y) - Number(other.at.y)) >= Number(one.at.height), "none on top of another");
  assert.deepEqual([buttonName("oldphone", "b3"), buttonName("test", "b3")], ["Button 3", "Button b3"]);
  const page = await phonePage([oldPhone], { "PUT /api/gadgets/oldphone-1/options": { id: "oldphone-1", options: { playing: true } } });
  assert.deepEqual([acts(row(page)), row(page).querySelectorAll(".gp-key").length, row(page).textContent.includes("version")], [["Set it up again", "Remove"], 6, false]);
  const tick = row(page).querySelector(".gp-tick").querySelector("input");
  tick.checked = true;
  await changed(page, tick);
  assert.equal(page.text("gadgets-status"), `Saved for Bench phone. ${soonSays}`);
  const empty = await phonePage([]);
  assert.match(empty.text("gadgets-empty-pico"), /an old phone or tablet, tap the plus\.$/);
  assert.equal(empty.byId("gadgets-add").getAttribute("aria-label"), "Add a gadget");
});

test("adding an old phone goes straight to its code, never the Wi-Fi form, with the code in two halves, how long it lasts, where to type it and what a certificate warning means", async () => {
  const page = await phonePage([], { "POST /api/gadgets/pico": () => {
    joinedAt(page, added);
    return replied(201, { gadget: { id: "oldphone-1", name: "Bench phone", kind: "oldphone", parts: ["page"] }, most: 16 });
  } });
  await page.click("gadgets-add");
  page.byId("gadgets-add-kind").value = "oldphone";
  await changed(page, page.byId("gadgets-add-kind"));
  assert.equal(page.shown("gadgets-add-fitted"), false, "nothing to fit");
  page.byId("gadgets-add-name").value = "Bench phone";
  await send(page, "gadgets-add-form");
  assert.deepEqual(sent(page), [["POST", "/api/gadgets/pico", { kind: "oldphone", name: "Bench phone", parts: ["page"] }], ["POST", "/api/gadgets/oldphone-1/code", null]]);
  assert.deepEqual([page.shown("gadgets-phone"), page.shown("gadgets-setup-form"), page.shown("gadgets-phone-code"), page.text("gadgets-phone-number"), page.text("gadgets-phone-lasts"), page.shown("gadgets-phone-old")], [true, false, true, "1234 5678", "It works once, and only for the next 10 minutes.", false]);
  const words = page.text("gadgets-phone-code");
  assert.match(words, /open https:\/\/hub\.home\/old\.html\. If it can't find that, open https:\/\/, then the server's own name, then \/old\.html instead/);
  assert.match(words, /can't tell the hub from something pretending to be it.*README, under The hub page on the phone.*nothing has checked who's answering\. Only do that on your own Wi-Fi/);
  await page.pass(6_000);
  assert.equal(page.shown("gadgets-phone-code"), true, "not joined while its token's the one it was added with");
  joinedAt(page, at);
  await page.pass(6_000);
  assert.deepEqual([page.text("gadgets-phone-status"), page.text("gadgets-phone-number"), page.shown("gadgets-phone-code"), page.shown("gadgets-phone-again")], [phoneJoinedSays, "", false, false]);
});

test("a new old phone the page couldn't read back at first isn't said to have joined when it turns up", async () => {
  const page = await phonePage([], { "POST /api/gadgets/pico": () => replied(201, { gadget: { id: "oldphone-1", name: "Bench phone", kind: "oldphone", parts: ["page"] }, most: 16 }) });
  await page.click("gadgets-add");
  page.byId("gadgets-add-kind").value = "oldphone";
  await changed(page, page.byId("gadgets-add-kind"));
  page.byId("gadgets-add-name").value = "Bench phone";
  await send(page, "gadgets-add-form");
  assert.equal(page.shown("gadgets-phone-code"), true);
  joinedAt(page, added);
  await page.pass(6_000);
  assert.equal(page.shown("gadgets-phone-code"), true);
  joinedAt(page, at);
  await page.pass(6_000);
  assert.equal(page.text("gadgets-phone-status"), phoneJoinedSays);
});

test("setting an old phone up again says the one that's on keeps working, a code that runs out goes with a way to ask for another, and shutting the sheet or guests arriving drops the code", async () => {
  const page = await phonePage([oldPhone], { "POST /api/gadgets/oldphone-1/code": { ...phoneCode, server: "made-up" } });
  const open = async () => page.click(act(row(page), "Set it up again"));
  await open();
  assert.match(page.text("gadgets-phone-old"), /keeps working until a new code is used/);
  assert.deepEqual([page.shown("gadgets-phone-old"), page.text("gadgets-phone-server")], [true, "https://made-up/old.html"]);
  await page.pass(600_000);
  assert.deepEqual([page.text("gadgets-phone-status"), page.text("gadgets-phone-number"), page.shown("gadgets-phone-again")], [codeEndedSays, "", true]);
  await page.click("gadgets-phone-again");
  assert.deepEqual([sent(page).filter(([, path]) => path === "/api/gadgets/oldphone-1/code").length, page.text("gadgets-phone-number"), page.text("gadgets-phone-status")], [2, "1234 5678", ""]);
  await shut(page);
  assert.equal(page.text("gadgets-phone-number"), "");
  joinedAt(page, at);
  await page.pass(6_000);
  assert.equal(page.text("gadgets-phone-status"), "", "nothing's said about a sheet that's shut");
  await open();
  assert.equal(page.text("gadgets-phone-number"), "1234 5678");
  page.replies["/api/gadgets"] = { ...fromTheApi, gadgets: [], guest: true };
  await page.pass(6_000);
  assert.deepEqual([page.byId("gadgets-sheet").open, page.text("gadgets-phone-number")], [false, ""]);
});

test("a code that can't be had says why with a way to try again, a reply that isn't a code is never shown, and one that comes back after the sheet's shut is dropped", async () => {
  const page = await phonePage([oldPhone], { "POST /api/gadgets/oldphone-1/code": () => replied(409, { error: "The hub's in guest mode" }) });
  await page.click(act(row(page), "Set it up again"));
  assert.deepEqual([page.text("gadgets-phone-status"), page.shown("gadgets-phone-code"), page.shown("gadgets-phone-again")], ["Couldn't get a code: The hub's in guest mode.", false, true]);
  page.replies["POST /api/gadgets/oldphone-1/code"] = { id: "oldphone-1", code: "12<b>", seconds: 600 };
  await page.click("gadgets-phone-again");
  assert.deepEqual([page.shown("gadgets-phone-code"), page.text("gadgets-phone-status")], [false, "Couldn't get a code: the hub's reply wasn't one."]);
  /** @type {(value: unknown) => void} */
  let answer = () => undefined;
  page.replies["POST /api/gadgets/oldphone-1/code"] = () => new Promise((resolve) => (answer = resolve));
  await page.click("gadgets-phone-again");
  await shut(page);
  answer(replied(200, phoneCode));
  await page.settle();
  assert.equal(page.text("gadgets-phone-number"), "");
  assert.deepEqual([codeLasts(600), codeLasts(90)], ["It works once, and only for the next 10 minutes.", "It works once, and only for the next minute."]);
  for (const odd of [null, { ...phoneCode, code: 12345678 }, { ...phoneCode, seconds: 0 }, { ...phoneCode, seconds: 1e9 }, { ...phoneCode, server: "a b" }]) assert.equal(isPhoneCode(odd), false, JSON.stringify(odd));
});
