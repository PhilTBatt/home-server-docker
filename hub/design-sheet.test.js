// @ts-check
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { casesFolder, creditLine, isDesign, isDesignState, makingWords, ndWords, no3dDesignWords, noJarvisWords, notRunningWords, progressWords, readCases, remixChips, remixHonestWords, sizeLine, slideWaitMs, waitingWords, writingWords } from "./design-sheet.js";
import { viewerHook } from "./modellib-card.js";
import { pageEvent } from "./page-dom.js";
import { pageReplies } from "./page-replies.js";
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

test("with the designer off there's no way in: no button on Your models, none on a model's sheet", async () => {
  const page = await workshop({}, { models: true });
  assert.deepEqual([page.shown("modellib-design"), page.shown("models-design")], [false, false]);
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
    "POST /api/design/ask": (/** @type {any} */ ask) => {
      sent.push(ask.body);
      state = { ...idle, jarvis: false, today: 2, work: { id: "0123456789abcdef", kind: "new", state: "waiting", request: ask.body.request } };
      return replied(202, { work: "0123456789abcdef", waitSeconds: 90, jarvis: false });
    },
  });
  assert.equal(page.text("models-design"), "Ask Claude to design “cable clip”");
  page.byId("models-design").click();
  await page.settle();
  assert.deepEqual([page.shown("design-sheet"), page.byId("design-text").value, page.text("design-label"), page.shown("design-made")], [true, "cable clip", "What should Claude design?", false]);
  page.byId("design-text").value = "ab";
  page.byId("design-form").dispatchEvent(pageEvent("submit"));
  await page.settle();
  assert.deepEqual([sent, page.text("design-status")], [[], "Say what to design, in a few words."]);
  page.byId("design-text").value = "  a cable clip,\n 8 mm wide ";
  page.byId("design-form").dispatchEvent(pageEvent("submit"));
  await page.settle();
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
  assert.deepEqual([page.shown("design-made"), page.text("design-name"), page.text("design-label"), page.text("design-ask"), page.shown("design-canvas"), drawnStl], [true, "Hall hook", "What should change?", "Ask Claude to change it", true, ["open stl 200"]]);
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
  assert.deepEqual([calls, page.shown("design-made"), page.text("design-ask")], [["save", "close"], false, "Ask Claude"]);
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
