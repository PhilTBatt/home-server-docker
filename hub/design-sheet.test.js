// @ts-check
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { askFirstWords, askGoneWords, casesFolder, creditLine, guessRestWords, guessWords, isDesign, isDesignAsks, isDesignState, isSaid, makingWords, ndWords, no3dDesignWords, noJarvisWords, notRunningWords, progressWords, quickTapMs, readCases, readFits, readReady, remixChips, remixHonestWords, replaceWords, saysSize, screwNames, sizeLine, slideWaitMs, startsNew, unknownChangeOffWords, unknownChangeWords, unknownOffWords, unknownWords, waitingWords, writingWords } from "./design-sheet.js";
import { viewerHook } from "./modellib-card.js";
import { pageEvent } from "./page-dom.js";
import { featuresOf, pageReplies } from "./page-replies.js";
import { offline, openPage, replied } from "./page-rig.js";

const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
const source = readFileSync(new URL("./design-sheet.js", import.meta.url), "utf8");
const hostile = '<img src=x onerror="alert(1)">';
const params = [{ name: "width", label: "Width", value: 30, min: 10, max: 80, step: 1, unit: "mm" }, { name: "tilt", label: "Tilt", value: 15, min: 0, max: 45, step: 0.5, unit: "deg" }];
const design = { title: "Hall hook", request: "a hook for the hallway", params, rev: 1, ready: true, rendering: false, error: null, saved: null, triangles: 240, bytes: 12_084, file: "hall-hook.stl", remix: null, chips: [], share: true, shareWhy: null };
const idle = { guest: false, running: true, jarvis: true, today: 1, most: 20, work: null, failed: null, design: null };
const remix = { id: "000000aa", title: "Cable clip v3", author: "maker_one", licence: "CC BY-NC-ND", source: "https://www.printables.com/model/101-cable-clip-v3" };

/**
 * @param {Record<string, unknown>} [more]
 * @param {Record<string, boolean>} [features]
 */
async function workshop(more = {}, features = { models: true, modelDesign: true }) {
  const page = await openPage({ features, replies: { ...pageReplies(), "/api/design": idle, ...more } });
  await page.open("workshop/models");
  return page;
}

/**
 * @param {() => Promise<unknown>} made
 */
function viewer(made) {
  /** @type {Record<string, unknown>} */ (/** @type {unknown} */ (globalThis))[viewerHook] = made;
}

test("the designer's reply is taken as it is, and anything odd in it is refused whole", () => {
  assert.ok(isDesignState(idle));
  assert.ok(isDesignState({ ...idle, design, work: { id: "0123456789abcdef", kind: "change", state: "working", request: "taller" }, failed: { why: "too-slow", says: "It took too long" } }));
  assert.ok(isDesignState({ guest: true, running: null, jarvis: false, today: 0, most: 0, work: null, failed: null, design: null }));
  for (const bad of [null, {}, { ...idle, guest: true, design }, { ...idle, running: "yes" }, { ...idle, work: { id: "x", kind: "delete", state: "waiting", request: "x" } }, { ...idle, failed: { why: "x", says: "" } }, { ...idle, design: { ...design, file: "../../etc/passwd" } }, { ...idle, design: { ...design, file: "hook.exe" } }, { ...idle, design: { ...design, saved: "../x" } }, { ...idle, design: { ...design, params: [{ ...params[0], name: "width;x" }] } }, { ...idle, design: { ...design, params: [{ ...params[0], value: 500 }] } }, { ...idle, design: { ...design, params: [{ ...params[0], min: "0" }] } }, { ...idle, design: { ...design, remix: { ...remix, source: "javascript:alert(1)" } } }, { ...idle, design: { ...design, remix: { ...remix, id: "nope" } } }, { ...idle, design: { ...design, chips: [5] } }]) assert.equal(isDesignState(bad), false, JSON.stringify(bad).slice(0, 90));
  assert.deepEqual([{ ...design, unsaved: true }, { ...design, unsaved: "yes" }].map(isDesign), [true, false]);
  assert.ok(isDesign({ ...design, remix, chips: [ndWords], share: false, shareWhy: "its licence has no-derivatives" }));
});

test("progress reads plainly: nobody polling, waiting, writing, making, a failure and a designer that isn't running", () => {
  const work = { id: "0123456789abcdef", kind: /** @type {const} */ ("new"), state: /** @type {const} */ ("waiting"), request: "a hook" };
  assert.equal(progressWords({ ...idle, jarvis: false, work }), noJarvisWords);
  assert.match(noJarvisWords, /^Jarvis isn't running/);
  assert.equal(progressWords({ ...idle, work }), waitingWords);
  assert.equal(progressWords({ ...idle, work: { ...work, state: "working" } }), writingWords);
  assert.equal(progressWords({ ...idle, design: { ...design, rendering: true } }), makingWords);
  assert.equal(progressWords({ ...idle, failed: { why: "claude-failed", says: "Claude couldn't be reached for the design. Try again shortly" } }), "Claude couldn't be reached for the design. Try again shortly.");
  assert.equal(progressWords({ ...idle, running: false }), notRunningWords);
  assert.match(notRunningWords, /^The designer isn't running/);
  assert.equal(progressWords(idle), "");
  assert.deepEqual([sizeLine(params[0]), sizeLine(params[1], 22.5), sizeLine({ ...params[0], unit: "", label: "Holes" }, 4)], ["Width: 30 mm", "Tilt: 22.5°", "Holes: 4"]);
});

test("a remix's licence rules read the same on the phone as the hub's: no-derivatives is for your own use only, share-alike carries on, non-commercial is personal", () => {
  assert.deepEqual(remixChips("CC BY-ND"), ["No-derivatives licence: for your own use only, don't share it"]);
  assert.deepEqual(remixChips("CC BY-NC-ND"), [ndWords, "Non-commercial: personal printing only, nothing sold"]);
  assert.deepEqual(remixChips("CC BY-SA").slice(0, 1), ["Share-alike: this remix carries the same licence"]);
  assert.deepEqual(remixChips("CC BY-NC")[0], "Non-commercial: personal printing only, nothing sold");
  assert.deepEqual([remixChips("Your own"), remixChips("CC0")], [[], []]);
  const unknown = ["Licence not stated: keep it to yourself until you've checked its page"];
  assert.deepEqual([remixChips("licence not stated"), remixChips("see its page"), remixChips("Something else")], [unknown, unknown, unknown], "a licence the hub can't name is never called open source");
  for (const open of ["GPL", "LGPL", "BSD", "MIT"]) assert.deepEqual(remixChips(open), ["Open-source licence: keep its notice with this and anything made from it"], open);
  assert.match(remixChips("All rights reserved")[0], /don't share it$/);
  assert.match(remixChips("licence not stated")[0], /keep it to yourself/);
  const api = readFileSync(new URL("../api/src/modules/design/licence.ts", import.meta.url), "utf8");
  for (const words of [...remixChips("CC BY-NC-ND"), ...remixChips("CC BY-SA"), ...remixChips("SDFL"), ...remixChips("licence not stated"), ...remixChips("GPL")]) assert.ok(api.includes(`"${words}"`), words);
  assert.equal(creditLine(remix), "A remix of Cable clip v3 by maker_one (CC BY-NC-ND).");
});

test("the sheet is in the page with its request box, sliders' place, viewer, save and a real download link, and says honestly that OpenSCAD can't edit a model's file", () => {
  assert.match(html, /<dialog id="design-sheet" class="sheet" aria-labelledby="design-sheet-title">/);
  assert.match(html, /<textarea id="design-text" class="design-text" maxlength="400"/);
  assert.match(html, /<a id="design-download" class="button-link modellib-button" download>Download STL<\/a>/);
  assert.match(html, /OpenSCAD can't edit a model's file, so a change to one of your models is a new part designed from the sizes you give\./);
  assert.match(remixHonestWords, /^Claude can't see or change that model's file/);
  assert.doesNotMatch(html, /The designer isn't built yet/);
  assert.doesNotMatch(source, /innerHTML|insertAdjacentHTML|outerHTML/);
});

test("with asking Claude off, Make a part is still on Your models, and only what needs Claude is gone", async () => {
  const page = await workshop({}, { models: true });
  assert.deepEqual([page.shown("modellib-design"), page.text("modellib-design"), page.shown("models-design")], [true, "Make a part", false]);
  page.byId("modellib-rows").querySelectorAll("li")[0].querySelector("button").click();
  await page.settle();
  assert.deepEqual([page.shown("modellib-remix"), page.shown("modellib-reopen")], [false, false]);
});

test("asking from the models card opens the sheet with the search as the request, sends it, and shows who it's waiting for", async () => {
  /** @type {any[]} */
  const sent = [];
  let state = /** @type {any} */ (idle);
  const page = await workshop({
    "/api/design": () => state,
    "POST /api/design/say": { did: "unknown", claude: true },
    "POST /api/design/ask": (/** @type {any} */ ask) => {
      sent.push(ask.body);
      state = { ...idle, jarvis: false, today: 2, work: { id: "0123456789abcdef", kind: "new", state: "waiting", request: ask.body.request } };
      return replied(202, { work: "0123456789abcdef", waitSeconds: 90, jarvis: false });
    },
  });
  assert.equal(page.text("models-design"), "Ask Claude to design “cable clip”");
  page.byId("models-design").click();
  await page.settle();
  assert.deepEqual([page.shown("design-sheet"), page.byId("design-text").value, page.text("design-label"), page.shown("design-made")], [true, "cable clip", "What do you need?", false]);
  page.byId("design-text").value = "ab";
  page.byId("design-form").dispatchEvent(pageEvent("submit"));
  await page.settle();
  assert.deepEqual([sent, page.text("design-status")], [[], "Say what you need, in a few words."]);
  page.byId("design-text").value = "  a cable clip,\n 8 mm wide ";
  page.byId("design-form").dispatchEvent(pageEvent("submit"));
  await page.settle();
  assert.deepEqual([sent, page.text("design-unknown-says"), page.shown("design-claude"), page.byId("design-text").value], [[], unknownWords, true, "  a cable clip,\n 8 mm wide "], "nothing goes to Claude until he taps for it");
  page.byId("design-claude").click();
  page.byId("design-claude").click();
  await page.settle();
  assert.equal(page.shown("design-unknown"), false);
  assert.deepEqual(sent, [{ request: "a cable clip, 8 mm wide" }]);
  assert.deepEqual([page.text("design-progress"), page.byId("design-ask").disabled], [noJarvisWords, true]);
  state = { ...state, jarvis: true, work: { ...state.work, state: "working" } };
  await page.pass(2100);
  assert.equal(page.text("design-progress"), writingWords, "it asks again by itself while a request is out");
  state = { ...idle, today: 2, failed: { why: "bad-answer", says: `Claude's answer wasn't a design the hub could use: ${hostile}` } };
  await page.pass(2100);
  assert.equal(page.text("design-progress"), `Claude's answer wasn't a design the hub could use: ${hostile}.`);
  assert.equal(page.byId("design-progress").querySelectorAll("img").length, 0);
  const asked = page.asks.filter((/** @type {any} */ one) => one.path === "/api/design").length;
  await page.pass(6100);
  assert.equal(page.asks.filter((/** @type {any} */ one) => one.path === "/api/design").length, asked, "and stops asking once nothing is out");
});

test("a finished design shows in 3D with a slider for each size; letting go of one remakes it through the hub with no request to Claude, and a newer model is drawn in the same view", async () => {
  /** @type {any[]} */
  const sent = [];
  /** @type {string[]} */
  const drawnStl = [];
  let closed = 0;
  let state = /** @type {any} */ ({ ...idle, design });
  viewer(async () => ({ openModel: async (/** @type {any} */ _canvas, /** @type {any} */ asked, /** @type {any} */ _hooks, /** @type {any} */ get) => { drawnStl.push(`open ${asked.type} ${(await get()).status}`); return { viewer: { setStl: () => { drawnStl.push("set"); return true; } }, header: null, about: () => ({ size: `${drawnStl.length * 10} × 8 × 4 mm.`, fit: null }), close: () => void (closed += 1) }; }, sendThumb: async () => false }));
  const page = await workshop({
    "/api/design": () => state,
    "/api/design/stl": () => new Response(new Uint8Array(134), { status: 200 }),
    "POST /api/design/params": (/** @type {any} */ ask) => {
      sent.push(ask.body);
      state = { ...idle, design: { ...design, rev: 2, params: [{ ...params[0], value: ask.body.values.width }, params[1]] } };
      return replied(200, { design: state.design });
    },
  });
  page.byId("modellib-design").click();
  await page.settle();
  assert.deepEqual([page.shown("design-made"), page.text("design-name"), page.text("design-label"), page.text("design-ask"), page.shown("design-canvas"), drawnStl], [true, "Hall hook", "What should change?", "Change it", true, ["open stl 200"]]);
  const sliders = page.byId("design-sizes").querySelectorAll("input");
  assert.deepEqual(sliders.map((/** @type {any} */ one) => [one.type, one.min, one.max, one.step, one.value]), [["range", "10", "80", "1", "30"], ["range", "0", "45", "0.5", "15"]]);
  assert.deepEqual(page.byId("design-sizes").querySelectorAll("span").map((/** @type {any} */ one) => one.textContent), ["Width: 30 mm", "Tilt: 15°"]);
  assert.deepEqual([page.byId("design-download").getAttribute("href"), page.byId("design-download").getAttribute("download"), page.shown("design-download")], ["/api/design/stl", "hall-hook.stl", true]);
  assert.match(page.text("design-facts"), /^240 triangles, 12 KB · 1 of 20 designs asked of Claude today$/);
  sliders[0].value = "42";
  sliders[0].dispatchEvent(pageEvent("input"));
  assert.equal(page.byId("design-sizes").querySelectorAll("span")[0].textContent, "Width: 42 mm");
  assert.deepEqual(sent, [], "dragging sends nothing");
  sliders[0].value = "44";
  sliders[0].dispatchEvent(pageEvent("change"));
  await page.pass(slideWaitMs - 50);
  assert.deepEqual(sent, []);
  sliders[0].value = "45";
  sliders[0].dispatchEvent(pageEvent("change"));
  await page.pass(slideWaitMs + 50);
  assert.deepEqual(sent, [{ values: { width: 45 } }], "one request after the last release");
  assert.equal(page.asks.some((/** @type {any} */ one) => one.path.includes("/design/ask") || one.path.includes("/design/change")), false);
  assert.deepEqual([drawnStl, page.text("design-size")], [["open stl 200", "set"], "20 × 8 × 4 mm."], "the size follows the slider");
  page.byId("design-sheet").close();
  await page.settle();
  assert.equal(closed, 1, "closing the sheet lets the 3D view go");
});

test("OpenSCAD's failure is shown as plain text, a phone with no 3D still gets the file, and Save, Download and Close do what they say", async () => {
  /** @type {string[]} */
  const calls = [];
  let state = /** @type {any} */ ({ ...idle, design: { ...design, ready: false, error: `ERROR: Parser error in line 3\n${hostile}`, triangles: 0, bytes: 0 } });
  let reloaded = 0;
  viewer(async () => ({ openModel: async () => ({ failed: "no 3d", says: "" }), sendThumb: async () => false }));
  const page = await workshop({
    "/api/design": () => state,
    "/api/model-library": () => { reloaded += 1; return pageReplies()["/api/model-library"]; },
    "POST /api/design/save": () => { calls.push("save"); state = { ...idle, design: { ...design, saved: "000000ac" } }; return replied(201, { model: {}, design: state.design }); },
    "DELETE /api/design": () => { calls.push("close"); state = idle; return replied(200, { closed: true }); },
  });
  page.byId("modellib-design").click();
  await page.settle();
  assert.deepEqual([page.shown("design-error"), page.byId("design-error").textContent, page.byId("design-error").querySelectorAll("img").length, page.byId("design-save").disabled, page.shown("design-download"), page.shown("design-canvas")], [true, `ERROR: Parser error in line 3\n${hostile}`, 0, true, false, false]);
  state = { ...idle, design: { ...design, rendering: true } };
  page.byId("design-sheet").close();
  await page.settle();
  page.byId("modellib-design").click();
  await page.settle();
  assert.equal(page.byId("design-save").disabled, true, "while new sizes are being made the old shape can't be saved under them");
  state = { ...idle, design };
  page.byId("design-sheet").close();
  await page.settle();
  page.byId("modellib-design").click();
  await page.settle();
  assert.deepEqual([page.text("design-note"), page.shown("design-canvas"), page.shown("design-download"), page.byId("design-save").disabled], [no3dDesignWords, false, true, false]);
  const before = reloaded;
  page.byId("design-save").click();
  await page.settle();
  assert.deepEqual([calls, page.text("design-status"), page.text("design-save"), reloaded > before], [["save"], "Saved to your models, with its design so you can open and change it later.", "Save the change to my models", true]);
  assert.match(page.text("design-facts"), /In your models/);
  page.byId("design-close").click();
  await page.settle();
  assert.deepEqual([calls, page.shown("design-made"), page.text("design-ask")], [["save", "close"], false, "Make it"]);
});

test("Change this with Claude on a model's sheet starts a remix: it says honestly what Claude can't do, sends which model it goes with, and the remix shows its credit and its licence's rule", async () => {
  /** @type {any[]} */
  const sent = [];
  let state = /** @type {any} */ (idle);
  viewer(async () => ({ openModel: async () => ({ failed: "no 3d", says: "" }), sendThumb: async () => false }));
  const page = await workshop({
    "/api/design": () => state,
    "POST /api/design/ask": (/** @type {any} */ ask) => { sent.push(ask.body); state = { ...idle, design: { ...design, remix, chips: [ndWords], share: false, shareWhy: "the original's licence (CC BY-NC-ND) has no-derivatives, so a remix of it is for your own printing only and must not be shared" } }; return replied(202, { work: "0123456789abcdef", waitSeconds: 90, jarvis: true }); },
  });
  page.byId("modellib-rows").querySelectorAll("li")[0].querySelector("button").click();
  await page.settle();
  assert.deepEqual([page.shown("modellib-remix"), page.shown("modellib-reopen")], [true, false]);
  page.byId("modellib-remix").click();
  await page.pass(200, 10);
  assert.deepEqual([page.shown("design-sheet"), page.shown("modellib-sheet"), page.shown("design-from"), page.text("design-label")], [true, false, true, "What do you need, and which sizes matter?"]);
  assert.equal(page.text("design-from"), `To go with Cable clip v3 by maker_one. ${remixHonestWords}`);
  page.byId("design-text").value = "a spacer behind it, 4 mm thick";
  page.byId("design-form").dispatchEvent(pageEvent("submit"));
  await page.settle();
  assert.deepEqual(sent, [{ request: "a spacer behind it, 4 mm thick", from: "000000aa" }]);
  assert.deepEqual([page.byId("design-chips").querySelectorAll("li").map((/** @type {any} */ one) => one.textContent), page.shown("design-credit")], [[ndWords], true]);
  assert.match(page.text("design-credit"), /^A remix of Cable clip v3 by maker_one \(CC BY-NC-ND\)\. The hub won't share it: the original's licence/);
  assert.equal(page.shown("design-download"), true, "a download to his own device is his own use");
});

test("a designed model in Your models is badged, a remix shows its licence's rule on its sheet, and Open its design brings its sizes back", async () => {
  /** @type {any[]} */
  const sent = [];
  let state = /** @type {any} */ (idle);
  const library = /** @type {any} */ (pageReplies()["/api/model-library"]);
  const made = { ...library.models[1], id: "000000ac", title: "Hall hook, a remix of Cable clip v3", author: "maker_one", licence: "CC BY-NC-ND", origin: "designed", remixOf: "000000aa", ref: null };
  viewer(async () => ({ openModel: async () => ({ failed: "no 3d", says: "" }), sendThumb: async () => false }));
  const page = await workshop({
    "/api/model-library": { ...library, models: [made, ...library.models] },
    "/api/design": () => state,
    "POST /api/design/open": (/** @type {any} */ ask) => { sent.push(ask.body); state = { ...idle, design: { ...design, saved: "000000ac", remix } }; return replied(200, { design: state.design }); },
  });
  const rows = page.byId("modellib-rows").querySelectorAll("li");
  assert.match(rows[0].textContent, /Remix/);
  rows[0].querySelector("button").click();
  await page.settle();
  assert.deepEqual([page.shown("modellib-reopen"), page.shown("modellib-sheet-rules"), page.byId("modellib-sheet-rules").querySelectorAll("li")[0].textContent, page.text("modellib-sheet-by"), page.text("modellib-sheet-licence")], [true, true, ndWords, "By maker_one", "CC BY-NC-ND"]);
  page.byId("modellib-reopen").click();
  await page.pass(200, 10);
  assert.deepEqual([sent, page.shown("design-made"), page.text("design-name"), page.text("design-save")], [[{ model: "000000ac" }], true, "Hall hook", "Save the change to my models"]);
});

test("guest mode hides the designer's insides, and a hub that can't be read says so", async () => {
  const guest = await workshop({ "/api/design": { guest: true, running: null, jarvis: false, today: 0, most: 0, work: null, failed: null, design: null } });
  guest.byId("modellib-design").click();
  await guest.settle();
  assert.deepEqual([guest.shown("design-guest"), guest.shown("design-form"), guest.shown("design-made")], [true, false, false]);
  const odd = await workshop({ "/api/design": { nonsense: true } });
  odd.byId("modellib-design").click();
  await odd.settle();
  assert.equal(odd.text("design-status"), "Couldn't read the designer: the reply couldn't be read.");
  const off = await workshop({ "/api/design": () => replied(423, { error: "The hub is locked down, so nothing is designed and nothing goes to Claude" }) });
  off.byId("modellib-design").click();
  await off.settle();
  assert.equal(off.text("design-status"), "Couldn't read the designer: The hub is locked down, so nothing is designed and nothing goes to Claude.");
});

test("Start from a board case lists the repo's bundled OpenSCAD files when there are any, and sends the picked one to the hub as a starting design", async () => {
  assert.deepEqual(readCases([{ file: "pico-case.scad", title: "Pico 2 W case" }]), [{ file: "pico-case.scad", title: "Pico 2 W case" }]);
  for (const bad of [null, {}, [{ file: "../x.scad", title: "x" }], [{ file: "a.stl", title: "x" }], [{ file: "a.scad", title: "" }], [{ file: "a.scad", title: "x" }, { file: "a.scad", title: "y" }], Array.from({ length: 21 }, (_, index) => ({ file: `c${index}.scad`, title: "x" }))]) assert.deepEqual(readCases(bad), [], JSON.stringify(bad).slice(0, 60));
  const none = await workshop();
  none.byId("modellib-design").click();
  await none.settle();
  assert.equal(none.shown("design-starters"), false, "with no cases bundled, nothing is offered");
  /** @type {any[]} */
  const sent = [];
  const scad = "board_width = 51; // Board width\ncube([board_width, 21, 2]);\n";
  const page = await workshop({
    [`${casesFolder}/index.json`]: [{ file: "pico-case.scad", title: "Pico 2 W case" }],
    [`${casesFolder}/pico-case.scad`]: () => new Response(scad, { status: 200 }),
    "POST /api/design/starter": (/** @type {any} */ ask) => { sent.push(ask.body); return replied(200, { design }); },
  });
  page.byId("modellib-design").click();
  await page.settle();
  assert.deepEqual([page.shown("design-starters"), page.byId("design-starter").querySelectorAll("option").map((/** @type {any} */ one) => one.textContent)], [true, ["Pico 2 W case"]]);
  page.byId("design-starter").value = "pico-case.scad";
  page.byId("design-start").click();
  await page.settle();
  assert.deepEqual(sent, [{ title: "Pico 2 W case", scad }]);
});

test("if the repo has board case files, every one is listed in their index and every listed file is there, self-contained", () => {
  const folder = new URL(`.${casesFolder}/`, import.meta.url);
  if (!existsSync(folder)) return;
  const files = readdirSync(folder).filter((name) => name.endsWith(".scad")).sort();
  const index = existsSync(new URL("index.json", folder)) ? readCases(JSON.parse(readFileSync(new URL("index.json", folder), "utf8"))) : [];
  assert.deepEqual(index.map((one) => one.file).sort(), files, `hub${casesFolder}/index.json must list every .scad file beside it as { file, title }`);
  for (const file of files) assert.doesNotMatch(readFileSync(new URL(file, folder), "utf8"), /(^|[^A-Za-z0-9_$])(include|use)\s*<|(^|[^A-Za-z0-9_$])(import|surface)\s*\(/, file);
});

test("if the design that's open can't be closed, a part to go with a model isn't asked for in its place", async () => {
  viewer(async () => ({ openModel: async () => ({ failed: "no 3d", says: "" }), sendThumb: async () => false }));
  const page = await workshop({ "/api/design": { ...idle, design: { ...design, saved: "000000bb" } }, "DELETE /api/design": replied(500, { error: "The disk's full" }) });
  page.byId("modellib-rows").querySelectorAll("li")[0].querySelector("button").click();
  await page.settle();
  page.byId("modellib-remix").click();
  await page.pass(200, 10);
  assert.match(page.text("design-status"), /^Couldn't close the design that's open: The disk's full\. Nothing's been opened/);
  assert.equal(page.shown("design-from"), false);
});

test("a new model that couldn't be fetched takes the old one away, and the next one is shown again", async () => {
  let state = /** @type {any} */ ({ ...idle, design });
  let away = false;
  let opens = 0;
  viewer(async () => ({ openModel: async (/** @type {any} */ _canvas, /** @type {any} */ _asked, /** @type {any} */ _hooks, /** @type {any} */ get) => { await get(); opens += 1; return { viewer: { setStl: () => true }, header: null, about: () => ({ size: "", fit: null }), close: () => undefined }; }, sendThumb: async () => false }));
  const page = await workshop({
    "/api/design": () => state,
    "/api/design/stl": () => (away ? offline : new Response(new Uint8Array(134), { status: 200 })),
    "POST /api/design/params": (/** @type {any} */ ask) => {
      state = { ...idle, design: { ...state.design, rev: state.design.rev + 1, params: [{ ...params[0], value: ask.body.values.width }, params[1]] } };
      return replied(200, { design: state.design });
    },
  });
  page.byId("modellib-design").click();
  await page.settle();
  assert.equal(page.shown("design-canvas"), true);
  const slide = async (/** @type {string} */ to) => {
    const one = page.byId("design-sizes").querySelectorAll("input")[0];
    one.value = to;
    one.dispatchEvent(pageEvent("change"));
    await page.pass(slideWaitMs + 50);
  };
  away = true;
  await slide("45");
  assert.deepEqual([page.shown("design-canvas"), page.text("design-note")], [false, "The 3D view couldn't be loaded."]);
  away = false;
  await slide("50");
  assert.deepEqual([page.shown("design-canvas"), opens, page.text("design-note") === "The 3D view couldn't be loaded."], [true, 2, false]);
});

test("a size that couldn't be changed puts its slider back to the size the model really is", async () => {
  let away = false;
  viewer(async () => ({ openModel: async () => ({ viewer: { setStl: () => true }, header: null, about: () => ({ size: "", fit: null }), close: () => undefined }), sendThumb: async () => false }));
  const page = await workshop({ "/api/design": () => (away ? offline : { ...idle, design }), "POST /api/design/params": () => (away ? offline : replied(409, { error: "Busy" })) });
  page.byId("modellib-design").click();
  await page.settle();
  const slide = async () => {
    const one = page.byId("design-sizes").querySelectorAll("input")[0];
    one.value = "45";
    one.dispatchEvent(pageEvent("input"));
    one.dispatchEvent(pageEvent("change"));
    await page.pass(slideWaitMs + 50);
  };
  const said = () => [page.byId("design-sizes").querySelectorAll("input")[0].value, page.byId("design-sizes").querySelectorAll("span")[0].textContent, page.text("design-progress") === makingWords];
  await slide();
  assert.deepEqual([...said(), page.text("design-status")], ["30", "Width: 30 mm", false, "Couldn't change that size: Busy."]);
  away = true;
  await slide();
  assert.deepEqual(said(), ["30", "Width: 30 mm", false], "and with the hub out of reach too");
});

const asks = { title: "Phone stand", says: "How thick is your phone in its case?", label: "Phone thickness", unit: "mm", min: 6, max: 20 };
const known = { ...idle, claude: false, asks: null };
const spacer = { ...design, title: "Spacer", part: "spacer", check: ["Measure the screw first."], print: "Stands on its end, no supports.", unsaved: true };

/**
 * @param {any} page
 * @param {string} words
 */
async function type(page, words) {
  page.byId("design-text").value = words;
  page.byId("design-form").dispatchEvent(pageEvent("submit"));
  await page.settle();
}

/**
 * @param {any} state
 * @param {(ask: any, set: (next: any) => void) => unknown} said
 * @param {Record<string, unknown>} [more]
 */
async function knows(state, said, more = {}) {
  viewer(async () => ({ openModel: async () => ({ failed: "no 3d", says: "" }), sendThumb: async () => false }));
  let now = state;
  const set = (/** @type {any} */ next) => void (now = next);
  /** @type {any[]} */
  const sent = [];
  const page = await workshop({
    "/api/design": () => now,
    "POST /api/design/say": (/** @type {any} */ ask) => { sent.push(ask.body.request); return said(ask, set); },
    "POST /api/design/ready": (/** @type {any} */ ask) => { sent.push(`ready ${ask.body.id}`); now = { ...known, design: { ...spacer, title: `Ready ${ask.body.id}`, part: ask.body.id, rev: sent.length + 10 } }; return replied(200, { design: now.design }); },
    ...more,
  }, { models: true });
  page.byId("modellib-design").click();
  await page.settle();
  const chip = async (/** @type {string} */ title) => {
    page.byId("design-parts").querySelectorAll("button").find((/** @type {any} */ one) => one.textContent === title).click();
    await page.settle();
  };
  return { page, sent, set, chip };
}

test("the question, the ready parts and what came of a request are each read strictly", () => {
  assert.ok(isDesignState({ ...known, asks, design: spacer }));
  for (const bad of [{ ...known, claude: "on" }, { ...known, asks: { ...asks, unit: "inch" } }, { ...known, asks: { ...asks, min: 30 } }, { ...known, asks: { ...asks, says: "" } }, { ...known, guest: true, asks }, { ...known, design: { ...spacer, part: "../x" } }, { ...known, design: { ...spacer, check: [1] } }, { ...known, design: { ...spacer, check: ["a", "b", "c", "d", "e"] } }, { ...known, design: { ...spacer, print: "" } }]) assert.equal(isDesignState(bad), false, JSON.stringify(bad).slice(0, 200));
  assert.deepEqual([asks, null, { ...asks, max: "20" }].map(isDesignAsks), [true, false, false]);
  const parts = pageReplies()["/api/design/ready"].parts;
  assert.equal(readReady({ parts })?.length, 3);
  for (const bad of [null, { parts: "x" }, { parts: [{ ...parts[0], group: "toString" }] }, { parts: [parts[0], parts[0]] }, { parts: [{ ...parts[0], id: "A b" }] }, { parts: [{ ...parts[0], title: "" }] }]) assert.equal(readReady(bad), null, JSON.stringify(bad));
  assert.deepEqual([{ did: "made", says: "Made.", shown: null }, { did: "dropped", says: "OK." }, { did: "unknown", claude: false }, { did: "unknown" }, { did: "made" }, { did: "gone", says: "x" }, null].map(isSaid), [true, true, true, false, false, false, false]);
});

test("a request that starts something new is told apart from one that changes what's open", () => {
  const { parts } = /** @type {any} */ (pageReplies()["/api/design/ready"]);
  for (const words of ["a wall hook", "make me a phone stand", "I need another spacer", "can you make a wheel", "wheel 60 mm across", "spacer 20 mm tall", "Wall hooks please"]) assert.equal(startsNew(words, parts, "spacer"), true, words);
  for (const words of ["make it taller", "make the spacer taller", "a bit taller", "20 mm tall", "M4 instead", "make it 3 mm wider", "wheelbase wider"]) assert.equal(startsNew(words, parts, "spacer"), false, words);
  const named = parts.map((/** @type {any} */ one) => (one.id === "wheel" ? { ...one, names: ["wheel", "roller"] } : one));
  assert.deepEqual([startsNew("roller 20 mm wide", parts, "spacer"), startsNew("roller 20 mm wide", named, "spacer"), startsNew("the roller 20 mm wide", named, "wheel")], [false, true, false]);
  assert.equal(readReady({ parts: named })?.length, parts.length);
  for (const names of ["wheel", [5], ["<".repeat(61)], Array(21).fill("wheel")]) assert.equal(readReady({ parts: [{ ...parts[0], names }] }), null);
});

test("a part the hub knows is made from words alone with Claude switched off: what it guessed, what to check and how to print it all show, and the box is ready for a change", async () => {
  const { page, sent } = await knows(known, (_ask, set) => { set({ ...known, design: { ...spacer, check: ["Measure the screw first.", hostile] } }); return { did: "made", says: `A spacer 12 mm tall. ${hostile}`, shown: null }; });
  assert.deepEqual([page.text("design-label"), page.byId("design-text").placeholder, page.text("design-ask")], ["What do you need?", "A spacer 12 mm tall for an M3 screw", "Make it"]);
  page.byId("design-text").value = "a spacer 12 mm tall";
  for (let tap = 0; tap < 2; tap++) page.byId("design-form").dispatchEvent(pageEvent("submit"));
  assert.equal(page.text("design-progress"), makingWords);
  await page.settle();
  assert.deepEqual(sent, ["a spacer 12 mm tall"], "two quick taps ask once");
  assert.deepEqual([page.byId("design-says").textContent, page.text("design-name"), page.text("design-label"), page.text("design-ask"), page.byId("design-text").value], [`A spacer 12 mm tall. ${hostile}`, "Spacer", "What should change?", "Change it", ""]);
  assert.deepEqual([page.byId("design-check").querySelectorAll("li").map((/** @type {any} */ one) => one.textContent), page.text("design-print"), page.byId("design-sheet").querySelectorAll("img").length], [["Measure the screw first.", hostile], "Stands on its end, no supports.", 0]);
  assert.doesNotMatch(page.text("design-facts"), /Claude/, "no count of Claude's designs while he's switched off");
  assert.equal(page.asks.some((/** @type {any} */ one) => one.path === "/api/design/ask"), false);
});

test("the one question gets a number box in its own unit and range, an answer outside it isn't sent, and Just guess goes on without one", async () => {
  const { page, sent, set } = await knows({ ...known, asks }, (ask, put) => { put({ ...known, design: spacer }); return { did: "made", says: `Made: ${ask.body.request}.`, shown: null }; });
  const box = page.byId("design-number");
  assert.deepEqual([page.shown("design-asks"), page.text("design-asks-title"), page.text("design-asks-says"), box.min, box.max, page.text("design-range")], [true, "Phone stand", asks.says, "6", "20", "Between 6 and 20 mm"]);
  for (const wrong of ["", "5", "21", "x"]) {
    box.value = wrong;
    page.byId("design-asks").dispatchEvent(pageEvent("submit"));
    await page.settle();
    assert.deepEqual([sent, page.text("design-says")], [[], "Between 6 and 20 mm, please."], wrong);
  }
  box.value = "11.5";
  await page.back();
  page.byId("modellib-design").click();
  await page.settle();
  assert.equal(box.value, "11.5", "a half typed answer is still there");
  for (let tap = 0; tap < 2; tap++) page.byId("design-asks").dispatchEvent(pageEvent("submit"));
  await page.settle();
  assert.deepEqual([sent, page.shown("design-asks"), page.text("design-says")], [["11.5 mm"], false, "Made: 11.5 mm."]);
  set({ ...known, asks: { ...asks, unit: "deg", says: "What angle?" } });
  await page.back();
  page.byId("modellib-design").click();
  await page.settle();
  assert.equal(box.value, "", "the last question's answer isn't left in the next one's box");
  page.byId("design-guess").click();
  await page.settle();
  assert.deepEqual(sent, ["11.5 mm", guessWords]);
  set({ ...known, asks: { ...asks, unit: "", min: 1, max: 8, says: "How many?" } });
  await page.back();
  page.byId("modellib-design").click();
  await page.settle();
  box.value = "4";
  page.byId("design-asks").dispatchEvent(pageEvent("submit"));
  await page.settle();
  assert.equal(sent.at(-1), "4", "a count goes as it is, with no unit");
});

test("an answer the hub couldn't use says why and keeps the question up, with no second tap for what he's already agreed to", async () => {
  let turn = 0;
  const { page, sent } = await knows({ ...known, design: spacer }, (_ask, set) => {
    turn += 1;
    set({ ...known, design: spacer, asks });
    return turn === 1 ? { did: "asks", says: asks.says } : turn === 2 ? { did: "failed", says: "That won't work." } : { did: "asks", says: "I need just one number for that." };
  });
  await type(page, "a phone stand");
  await page.pass(quickTapMs + 50);
  await type(page, "a phone stand");
  assert.equal(page.text("design-says"), "", "the question isn't said twice");
  const answers = [];
  for (let one = 0; one < 2; one++) {
    page.byId("design-number").value = "12";
    page.byId("design-asks").dispatchEvent(pageEvent("submit"));
    await page.settle();
    answers.push(page.text("design-says"));
  }
  assert.deepEqual([sent.length, answers, page.shown("design-asks")], [3, ["That won't work.", "I need just one number for that."], true]);
});

test("a question that ran out says so, and isn't taken for a part the hub doesn't know", async () => {
  const { page } = await knows({ ...known, asks }, (_ask, set) => { set(known); return { did: "unknown", claude: true }; });
  page.byId("design-number").value = "11";
  page.byId("design-asks").dispatchEvent(pageEvent("submit"));
  await page.settle();
  assert.deepEqual([page.text("design-says"), page.shown("design-asks"), page.shown("design-unknown")], [askGoneWords, false, false]);
});

test("something the hub doesn't know: with Claude off it says so, keeps his words and shows the parts it does know", async () => {
  const { page } = await knows(known, () => ({ did: "unknown", claude: false }));
  page.byId("design-ready").open = false;
  await type(page, "a dragon");
  assert.deepEqual([page.text("design-unknown-says"), page.shown("design-claude"), page.byId("design-ready").open, page.byId("design-text").value], [unknownOffWords, false, true, "a dragon"]);
  const change = await knows({ ...known, design: spacer }, () => ({ did: "unknown", claude: false }));
  await type(change.page, "make it prettier");
  assert.equal(change.page.text("design-unknown-says"), unknownChangeOffWords);
  /** @type {any[]} */
  const changes = [];
  const asked = await knows({ ...known, claude: true, design: spacer }, () => ({ did: "unknown", claude: true }), { "POST /api/design/change": (/** @type {any} */ ask) => { changes.push(ask.body); return replied(202, {}); } });
  await type(asked.page, "make it prettier");
  assert.equal(asked.page.text("design-unknown-says"), unknownChangeWords);
  asked.page.byId("design-claude").click();
  await asked.page.settle();
  assert.deepEqual(changes, [{ request: "make it prettier" }]);
});

test("the ready parts are grouped, one tap opens one with its usual sizes, and looking at another needs no second tap until something's been changed", async () => {
  const { page, sent, set, chip } = await knows(known, () => ({ did: "failed", says: "x" }));
  assert.deepEqual([page.byId("design-ready").open, page.byId("design-parts").querySelectorAll("h3").map((/** @type {any} */ one) => one.textContent), page.byId("design-parts").querySelectorAll("button").map((/** @type {any} */ one) => one.textContent)], [true, ["Gadgets", "Room", "Robots"], ["Spacer", "Wall hook", "Wheel"]]);
  await chip("Spacer");
  assert.deepEqual([sent, page.text("design-name"), page.byId("design-ready").open], [["ready spacer"], "Ready spacer", false]);
  await chip("Wheel");
  assert.deepEqual([sent, page.text("design-name")], [["ready spacer", "ready wheel"], "Ready wheel"]);
  set({ ...known, design: { ...spacer, rev: 40 } });
  await page.back();
  page.byId("modellib-design").click();
  await page.settle();
  await chip("Wall hook");
  await chip("Wall hook");
  assert.deepEqual([sent.length, page.text("design-says")], [2, replaceWords("Spacer")], "a double tap isn't a yes");
  await page.pass(quickTapMs + 50);
  await chip("Wheel");
  assert.equal(sent.length, 2, "nor is a tap on a different one");
  await page.pass(quickTapMs + 50);
  await chip("Wheel");
  assert.deepEqual(sent.slice(2), ["ready wheel"]);
});

test("asking for something new over an unsaved design takes a second tap, a change to it doesn't, and the question that follows doesn't ask again", async () => {
  const { page, sent } = await knows({ ...known, design: spacer }, (ask, set) => {
    if (ask.body.request === "a phone stand") { set({ ...known, design: spacer, asks }); return { did: "asks", says: asks.says }; }
    return { did: "changed", says: "Done.", shown: null };
  });
  await type(page, "make it taller");
  assert.deepEqual([sent, page.text("design-says")], [["make it taller"], "Done."]);
  await type(page, "a phone stand");
  assert.deepEqual([sent.length, page.text("design-says"), page.byId("design-text").value], [1, replaceWords("Spacer"), "a phone stand"]);
  await page.pass(quickTapMs + 50);
  await type(page, "a phone stand");
  assert.deepEqual([sent.slice(1), page.shown("design-asks")], [["a phone stand"], true]);
  page.byId("design-guess").click();
  await page.settle();
  assert.deepEqual(sent.slice(2), [guessWords]);
  const saved = await knows({ ...known, design: { ...spacer, saved: "000000ac", unsaved: false } }, () => ({ did: "made", says: "Made.", shown: null }));
  await type(saved.page, "a wheel");
  assert.deepEqual(saved.sent, ["a wheel"], "one that's saved is in his models, so nothing's lost");
});

test("a request that failed, a hub that's away and a reply that can't be read each say so and keep his words", async () => {
  for (const [said, words] of /** @type {[any, string][]} */ ([[{ did: "failed", says: "The designer isn't running." }, "The designer isn't running."], [replied(409, { error: "The hub's in guest mode" }), "Couldn't make it: The hub's in guest mode."], [{ did: "odd" }, "Couldn't make it: the reply couldn't be read."]])) {
    const { page } = await knows(known, () => said);
    await type(page, "a spacer");
    assert.deepEqual([page.text("design-says"), page.byId("design-text").value, page.byId("design-ask").disabled], [words, "a spacer", false]);
  }
  const away = await knows(known, () => ({}), { "POST /api/design/say": offline, "POST /api/design/ready": offline });
  await type(away.page, "a spacer");
  assert.equal(away.page.text("design-says"), "Couldn't make it: the API couldn't be reached.");
  await away.chip("Spacer");
  assert.equal(away.page.text("design-says"), "Couldn't open Spacer: the API couldn't be reached.");
  const none = await knows(known, () => ({}), { "/api/design/ready": { parts: [] } });
  assert.equal(none.page.shown("design-ready"), false);
});

test("Your models says what's open when it was started by voice, opens it on a tap, and says nothing with nothing open, guests here or the hub locked", async () => {
  let state = /** @type {any} */ ({ ...known, design: { ...spacer, title: `Spacer ${hostile}` } });
  viewer(async () => ({ openModel: async () => ({ failed: "no 3d", says: "" }), sendThumb: async () => false }));
  const page = await workshop({ "/api/design": () => state }, { models: true });
  assert.equal(page.byId("modellib-now").textContent, `Open now: Spacer ${hostile}`);
  const reads = page.asks.filter((/** @type {any} */ one) => one.path === "/api/design").length;
  await page.pass(9_000);
  assert.equal(page.asks.filter((/** @type {any} */ one) => one.path === "/api/design").length, reads, "no clock of its own");
  page.byId("modellib-now").click();
  await page.settle();
  assert.deepEqual([page.shown("design-sheet"), page.shown("design-made")], [true, true]);
  state = known;
  await page.back();
  page.byId("modellib-design").click();
  await page.settle();
  assert.equal(page.byId("modellib-now").hidden, true, "it follows the sheet, with nothing else asked");
  const empty = await workshop({ "/api/design": known }, { models: true });
  assert.equal(empty.shown("modellib-now"), false);
  const guest = await workshop({ "/api/design": { ...known, design: spacer }, "/api/model-library": { guest: true, models: [], room: null } }, { models: true });
  assert.equal(guest.shown("modellib-now"), false);
  const locked = await workshop({ "/api/design": () => replied(423, { error: "Locked" }), "/api/model-library": () => replied(423, { error: "Locked" }) }, { models: true });
  assert.equal(locked.byId("modellib-now").hidden, true);
});

test("words the hub would make afresh always count as new, hyphens, joined names and a bare name too, and a change to one of Claude's designs that shares a part's name is still a change", () => {
  const { parts } = /** @type {any} */ (pageReplies()["/api/design/ready"]);
  for (const words of ["the spacer", "I'd like the spacer please", "now the spacer.", "the wall-hook 30 mm", "wallhook 30 mm"]) assert.equal(startsNew(words, parts, "spacer"), true, words);
  for (const words of ["the spacer 20 mm tall", "make the spacer taller"]) assert.equal(startsNew(words, parts, "spacer"), false, words);
  assert.deepEqual([startsNew("the wheel 60 mm across", parts, null), startsNew("make the wheel wider", parts, null), startsNew("give the wheel a rim", parts, null, true), startsNew("a wheel", parts, null, true)], [true, false, false, true]);
});

test("asking for something new over an open design is called a new part, not a change, and Claude isn't told it goes with the model before it", async () => {
  const saved = { ...spacer, saved: "000000ac", unsaved: false };
  const off = await knows({ ...known, design: saved }, () => ({ did: "unknown", claude: false }));
  await type(off.page, "a dragon");
  assert.deepEqual([off.page.text("design-unknown-says"), off.page.byId("design-ready").open], [unknownOffWords, true]);
  /** @type {any[]} */
  const asked = [];
  viewer(async () => ({ openModel: async () => ({ failed: "no 3d", says: "" }), sendThumb: async () => false }));
  let state = /** @type {any} */ ({ ...known, claude: true });
  const page = await workshop({ "/api/design": () => state, "POST /api/design/say": { did: "unknown", claude: true }, "POST /api/design/ask": (/** @type {any} */ ask) => { asked.push(ask.body); state = { ...state, design: saved }; return replied(202, {}); } }, { models: true, modelDesign: true });
  page.byId("modellib-rows").querySelectorAll("li")[0].querySelector("button").click();
  await page.settle();
  page.byId("modellib-remix").click();
  await page.pass(200, 10);
  assert.equal(page.shown("design-from"), true);
  await type(page, "a clip twice as wide");
  await type(page, "a dragon");
  assert.equal(page.text("design-unknown-says"), unknownWords);
  page.byId("design-claude").click();
  await page.settle();
  assert.deepEqual(asked, [{ request: "a clip twice as wide", from: "000000aa" }, { request: "a dragon" }]);
});

test("words typed while a question is up can't replace an unsaved design on one tap, and a change asked for then is told to wait its turn", async () => {
  const { page, sent } = await knows({ ...known, design: spacer, asks }, () => ({ did: "unknown", claude: false }));
  await type(page, "20 mm tall");
  assert.deepEqual([sent, page.text("design-says")], [[], replaceWords("Spacer")]);
  await page.pass(quickTapMs + 50);
  await type(page, "20 mm tall");
  assert.deepEqual([sent, page.text("design-says"), page.shown("design-unknown"), page.shown("design-asks")], [["20 mm tall"], askFirstWords, false, true]);
});

test("an answer to a question that has gone since isn't sent, so its number can't land on what's open", async () => {
  const { page, sent, set } = await knows({ ...known, asks }, () => ({ did: "failed", says: "Which size should be 11 mm?" }));
  set(known);
  page.byId("design-number").value = "11";
  page.byId("design-asks").dispatchEvent(pageEvent("submit"));
  await page.settle();
  assert.deepEqual([sent, page.text("design-says"), page.shown("design-asks"), page.byId("design-ask").disabled], [[], askGoneWords, false, false]);
});

test("a hub that goes away after making a part doesn't leave the buttons switched off", async () => {
  let away = false;
  const { page } = await knows(known, () => { away = true; return { did: "made", says: "Made.", shown: null }; }, { "/api/design": () => (away ? offline() : known) });
  await type(page, "a spacer");
  assert.deepEqual([page.byId("design-ask").disabled, page.text("design-progress")], [false, ""]);
});

test("an older answer that comes in late doesn't put the last part back", async () => {
  /** @type {((value: any) => void)[]} */
  const late = [];
  let slow = false;
  const { page, chip } = await knows(known, () => ({}), { "/api/design": () => (slow ? new Promise((done) => late.push(done)) : known) });
  slow = true;
  await page.back();
  page.byId("modellib-design").click();
  await page.settle();
  await chip("Wheel");
  assert.equal(late.length, 2);
  late[1]({ ...known, design: { ...spacer, title: "Wheel", part: "wheel", rev: 9 } });
  await page.settle();
  late[0]({ ...known, design: spacer });
  await page.settle();
  assert.equal(page.text("design-name"), "Wheel");
});

test("a slider let go just before another part is asked for changes the part it was on, needs a second tap to lose, and takes down words that are no longer true", async () => {
  /** @type {any[]} */
  const calls = [];
  const { page, sent, chip } = await knows(known, () => { calls.push("say"); return { did: "changed", says: "The tilt is now 20\u00b0.", shown: null }; }, { "POST /api/design/params": (/** @type {any} */ ask) => { calls.push(ask.body.values); return replied(200, { design: { ...spacer, rev: 30 } }); } });
  await chip("Spacer");
  const slide = () => {
    const [slider] = page.byId("design-sizes").querySelectorAll("input");
    slider.value = "44";
    slider.dispatchEvent(pageEvent("change"));
  };
  slide();
  await chip("Wheel");
  assert.deepEqual([sent, page.text("design-says")], [["ready spacer"], replaceWords("Ready spacer")]);
  await type(page, "make it taller");
  assert.deepEqual([calls, page.text("design-says")], [[{ width: 44 }, "say"], "The tilt is now 20\u00b0."]);
  slide();
  await page.pass(slideWaitMs + 50);
  assert.equal(page.text("design-says"), "");
});

test("a design started by voice isn't pushed down by the list of parts the first time the sheet's opened, the number box is named by its question, and what the hub doesn't know is read out", async () => {
  const { page } = await knows({ ...known, design: spacer, asks }, () => ({}));
  assert.equal(page.byId("design-ready").open, false);
  assert.equal(page.byId("design-number").getAttribute("aria-label"), null);
  assert.match(html, /<label id="design-asks-says" for="design-number">/);
  assert.match(html, /<p id="design-unknown-says" role="status">/);
});

test("a change to a part Claude designed goes to Claude as a change, though the hub knows a part of that name, and its sliders wait while something's being made", async () => {
  /** @type {any[]} */
  const sent = [];
  const put = (/** @type {string} */ path) => (/** @type {any} */ ask) => { sent.push([path, ask.body]); return replied(202, {}); };
  const { page } = await knows({ ...known, claude: true, design: { ...spacer, title: "Big wheel", part: null, saved: "000000ac", unsaved: false } }, () => ({ did: "unknown", claude: true }), { "POST /api/design/change": put("change"), "POST /api/design/ask": put("ask") });
  page.byId("design-text").value = "give the wheel a rim";
  page.byId("design-form").dispatchEvent(pageEvent("submit"));
  const sliders = page.byId("design-sizes").querySelectorAll("input");
  assert.deepEqual(sliders.map((/** @type {any} */ one) => one.disabled), [true, true]);
  await page.settle();
  assert.deepEqual([page.text("design-unknown-says"), page.byId("design-sizes").querySelectorAll("input").some((/** @type {any} */ one) => one.disabled)], [unknownChangeWords, false]);
  page.byId("design-claude").click();
  await page.settle();
  assert.deepEqual(sent, [["change", { request: "give the wheel a rim" }]]);
});

test("a long title with no spaces wraps on a narrow phone, and the words a screen reader waits for are never taken out of the page", () => {
  const css = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  for (const rule of [/^#modellib-now \{[^}]*overflow-wrap: anywhere;/m, /^\.design-name \{[^}]*overflow-wrap: anywhere;/m]) assert.match(css, rule);
  assert.doesNotMatch(css, /\.design-says:empty \{[^}]*display: none/);
});

test("what's open is only looked up while Your models is on the screen, and coming to it from the work log still finds it", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/design": { ...known, design: spacer } } });
  const reads = () => page.asks.filter((/** @type {any} */ one) => one.path === "/api/design").length;
  await page.open("workshop/log");
  await page.pass(6 * 60_000, 30_000);
  assert.equal(reads(), 0);
  await page.open("workshop/models");
  assert.deepEqual([reads() > 0, page.shown("modellib-now"), page.text("modellib-now")], [true, true, "Open now: Spacer"]);
});

const holeAsks = { title: "Spacer", says: "What screw goes through it?", label: "Screw hole", unit: "mm", min: 1.6, max: 12, screw: true };

test("a question about a screw has a button for each size that sends its name, and the number box under them says it's the hole", async () => {
  assert.deepEqual([{ ...asks, screw: true }, { ...asks, screw: false }, asks, { ...asks, screw: "yes" }, { ...asks, screw: null }].map(isDesignAsks), [true, true, true, false, false]);
  assert.equal(isDesignState({ ...known, asks: { ...asks, screw: 1 } }), false);
  const { page, sent, set } = await knows({ ...known, asks: holeAsks }, (_ask, put) => { put({ ...known, design: spacer }); return { did: "made", says: "Made.", shown: null }; });
  const buttons = page.byId("design-screws").querySelectorAll("button");
  assert.deepEqual([page.shown("design-screws"), buttons.map((/** @type {any} */ one) => one.textContent)], [true, ["M2", "M2.5", "M3", "M4", "M5"]]);
  assert.ok(html.indexOf('id="design-screws"') < html.indexOf('id="design-number"'));
  assert.equal(page.text("design-range"), "Or type the hole's size in millimetres, between 1.6 and 12. A 3 here is a 3 mm hole, not an M3 screw.");
  for (let tap = 0; tap < 2; tap++) buttons[2].click();
  assert.equal(buttons[0].disabled, true, "they wait while it's being made");
  await page.settle();
  assert.deepEqual([sent, page.shown("design-asks")], [["M3"], false]);
  for (const name of screwNames) {
    set({ ...known, asks: holeAsks });
    await page.back();
    page.byId("modellib-design").click();
    await page.settle();
    buttons.find((/** @type {any} */ one) => one.textContent === name).click();
    await page.settle();
  }
  assert.deepEqual(sent.slice(1), screwNames);
  set({ ...known, asks: holeAsks });
  await page.back();
  page.byId("modellib-design").click();
  await page.settle();
  page.byId("design-number").value = "3";
  page.byId("design-asks").dispatchEvent(pageEvent("submit"));
  await page.settle();
  assert.equal(sent.at(-1), "3 mm", "a typed 3 is the hole");
  const plain = await knows({ ...known, asks }, () => ({}));
  assert.deepEqual([plain.page.shown("design-screws"), plain.page.text("design-range")], [false, "Between 6 and 20 mm"], "an older hub sends no screw");
});

test("Guess the rest is beside Just guess and answers every question left at once", async () => {
  assert.match(html, /<button id="design-guess" type="button">Just guess<\/button>\s*<button id="design-guess-rest" type="button">Guess the rest<\/button>/);
  const { page, sent } = await knows({ ...known, asks }, (_ask, put) => { put({ ...known, design: spacer }); return { did: "made", says: "Made.", shown: null }; });
  for (let tap = 0; tap < 2; tap++) page.byId("design-guess-rest").click();
  assert.equal(page.byId("design-guess-rest").disabled, true);
  await page.settle();
  assert.deepEqual([sent, guessRestWords, page.text("design-says")], [["guess the rest"], "guess the rest", "Made."]);
});

test("questions that follow each other each start with an empty box, and what's next to do has the focus", async () => {
  const count = { ...asks, says: "How many holes?", label: "Holes", unit: "", min: 1, max: 6 };
  const then = [{ asks: holeAsks }, { asks: count }, { asks: count }, { asks: null, design: spacer }];
  const { page, sent } = await knows({ ...known, asks }, (_ask, put) => {
    const next = then[sent.length - 1];
    put({ ...known, ...next });
    return sent.length === 3 ? { did: "failed", says: "That's too many." } : next.asks === null ? { did: "made", says: "Made.", shown: null } : { did: "asks", says: next.asks.says };
  });
  const box = page.byId("design-number");
  const focused = () => page.byId("design-sheet").ownerDocument.activeElement?.id;
  const send = async (/** @type {string} */ value) => {
    box.value = value;
    page.byId("design-asks").dispatchEvent(pageEvent("submit"));
    await page.settle();
  };
  await send("99");
  assert.equal(focused(), "design-number", "a number out of range is put right where it is");
  await send("11");
  assert.deepEqual([box.value, focused(), page.text("design-asks-says"), page.text("design-says")], ["", "design-screws", holeAsks.says, ""], "the screw buttons, not the keyboard");
  box.value = "3.4";
  page.byId("design-screws").querySelectorAll("button")[3].click();
  await page.settle();
  assert.deepEqual([box.value, focused(), page.shown("design-screws")], ["", "design-number", false]);
  page.byId("design-answer").focus();
  await send("6");
  assert.deepEqual([box.value, focused(), page.text("design-says")], ["6", "design-number", "That's too many."], "the same question keeps what he typed");
  page.byId("design-guess-rest").focus();
  page.byId("design-guess-rest").click();
  await page.settle();
  assert.deepEqual([sent, box.value, focused()], [["11 mm", "M4", "6", "guess the rest"], "", "design-says"], "the last answer leaves him on what was made");
});

test("how big it is shows once: the check's line when it has one, the drawing's when it hasn't", async () => {
  assert.deepEqual([["62.1 by 85.6 by 60 mm"], ["Flat on the bed."], [], ["Measure it: 3 by 4 mm"]].map(saysSize), [true, false, false, false]);
  for (const [check, shown] of /** @type {[string[], boolean][]} */ ([[["62.1 by 85.6 by 60 mm", "Fits."], false], [["Fits."], true], [[], true]])) {
    let state = /** @type {any} */ ({ ...known, design: { ...spacer, check } });
    viewer(async () => ({ openModel: async () => ({ viewer: { setStl: () => true }, header: null, about: () => ({ size: "62 × 86 × 60 mm.", fit: null }), close: () => {} }), sendThumb: async () => false }));
    const page = await workshop({ "/api/design": () => state, "/api/design/stl": () => new Response(new Uint8Array(134), { status: 200 }), "POST /api/design/say": () => { state = { ...state, design: { ...state.design, rev: 2 } }; return { did: "changed", says: "Done.", shown: null }; } }, { models: true });
    page.byId("modellib-design").click();
    await page.settle();
    assert.deepEqual([page.shown("design-canvas"), page.shown("design-size")], [true, shown], JSON.stringify(check));
    await type(page, "make it taller");
    assert.equal(page.shown("design-size"), shown, `redrawn ${JSON.stringify(check)}`);
  }
});

test("Save the change waits until there's a change to save", async () => {
  const { page, set } = await knows({ ...known, design: { ...spacer, saved: "000000ac", unsaved: false } }, () => ({}));
  assert.equal(page.byId("design-save").disabled, true);
  set({ ...known, design: { ...spacer, saved: "000000ac", unsaved: true, rev: 2 } });
  await page.back();
  page.byId("modellib-design").click();
  await page.settle();
  assert.deepEqual([page.byId("design-save").disabled, page.text("design-save")], [false, "Save the change to my models"]);
});

test("guests aren't told how parts are designed", async () => {
  const guest = await workshop({ "/api/design": { ...known, guest: true, running: null } }, { models: true });
  guest.byId("modellib-design").click();
  await guest.settle();
  assert.deepEqual([guest.shown("design-guest"), guest.shown("design-about")], [true, false]);
  const { page } = await knows(known, () => ({}));
  assert.equal(page.shown("design-about"), true);
});

test("the screw buttons and Guess the rest are big enough for a thumb", () => {
  const css = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  assert.match(css, /^\.design-screws > button \{[^}]*min-width: 44px;[^}]*min-height: 44px;[^}]*white-space: nowrap;/m);
  assert.match(css, /^#design-guess,\n#design-guess-rest \{[^}]*flex: 1 1 auto;[^}]*white-space: nowrap;/m);
  assert.match(css, /^#design-guess-rest,\n(?:[^{}]*,\n)*[^{}]*\{\s*min-height: 44px;/m);
  assert.match(css, /^\.design-screws\[hidden\],/m);
});

test("sizes you've measured that fit the open part are one tap, and ones the sliders can't take aren't offered", async () => {
  const fits = [{ id: "0000000a", name: "Battery box", values: { width: 72 } }, { id: "0000000b", name: "Desk", values: { width: 900 } }, { id: "0000000c", name: "Odd", values: { lid: 5 } }];
  assert.deepEqual(readFits(fits, params).map((one) => one.name), ["Battery box"]);
  for (const bad of [undefined, {}, [null], [{ id: "x", name: "Box", values: {} }], [{ id: "x", name: "Box", values: { width: "9" } }]]) assert.deepEqual(readFits(bad, params), []);
  const sized = { ...design, rev: 2, params: [{ ...params[0], value: 72 }, params[1]] };
  const page = await workshop({ "/api/design": { ...idle, design, fits }, "POST /api/design/params": { design: sized } });
  await page.click("modellib-design");
  assert.equal(page.shown("design-fits"), true);
  const buttons = page.byId("design-fits-list").querySelectorAll("button");
  assert.deepEqual(buttons.map((/** @type {{ textContent: string }} */ one) => one.textContent), ["Battery box"]);
  await page.click(buttons[0]);
  assert.deepEqual(page.asks.filter((one) => one.path === "/api/design/params").map((one) => one.body), [{ values: { width: 72 } }]);
  assert.equal(page.text("design-says"), "Sized for your Battery box.");
  assert.ok(page.text("design-sizes").includes("Width: 72 mm"));
  const plain = await workshop({ "/api/design": { ...idle, design } });
  await plain.click("modellib-design");
  assert.equal(plain.shown("design-fits"), false);
});
