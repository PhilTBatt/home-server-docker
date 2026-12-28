// @ts-check
import assert from "node:assert/strict";
import { saveWaitMs } from "./half-typed.js";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { creditWords, fileProblem, fileWords, isLibraryModel, isLibraryReply, libraryEmptyWords, libraryMatch, no3dNoPictureWords, no3dWords, sizeWords, viewerHook, look3dWords } from "./modellib-card.js";
import { pageEvent } from "./page-dom.js";
import { pageReplies } from "./page-replies.js";
import { offline, openPage, replied } from "./page-rig.js";
import { cardOn, guestCards, pages } from "./sections.js";

const reply = /** @type {import("./modellib-card.js").LibraryReply} */ (pageReplies()["/api/model-library"]);
const [clip, hook] = reply.models;
const hostile = '<img src=x onerror="alert(1)">';
const source = readFileSync(new URL("./modellib-card.js", import.meta.url), "utf8");
const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");

/**
 * @param {Record<string, unknown>} [more]
 * @param {Record<string, boolean>} [features]
 */
async function workshop(more = {}, features = { models: true }) {
  const page = await openPage({ features, replies: { ...pageReplies(), ...more } });
  await page.open("workshop/models");
  return page;
}

/**
 * @param {Awaited<ReturnType<typeof workshop>>} page
 * @returns {any[]}
 */
function rows(page) {
  return page.byId("modellib-rows").querySelectorAll("li");
}

test("the hub's reply is taken as it is, and anything odd in it is refused whole: a source is only ever an https link", () => {
  assert.ok(isLibraryReply(reply));
  assert.ok(isLibraryReply({ guest: true, models: [], room: null }));
  for (const bad of [null, {}, { guest: true, models: [clip] }, { guest: false, models: [clip, clip] }, { guest: false, models: {} }]) assert.equal(isLibraryReply(bad), false);
  for (const bad of [{ ...clip, id: "../etc" }, { ...clip, source: "javascript:alert(1)" }, { ...clip, source: "http://www.printables.com/model/1" }, { ...clip, source: 'https://x.example/"onclick="y' }, { ...clip, title: "" }, { ...clip, type: "step" }, { ...clip, picture: "https://evil.example/a.png" }, { ...clip, plates: ["one"] }, { ...clip, ref: "Has Spaces" }, { ...clip, bytes: 0 }]) assert.equal(isLibraryModel(bad), false, JSON.stringify(bad).slice(0, 100));
});

test("a model's credit, file line and size read plainly, a file that isn't a model or is too big is stopped before it's sent, and a print-list link finds its model by id or by where it came from", () => {
  assert.deepEqual([creditWords(clip), creditWords(hook), creditWords({ ...hook, origin: "shared" })], ["By maker_one", "Your own", "Author not given"]);
  assert.deepEqual([fileWords(clip), fileWords(hook), fileWords({ ...clip, sliced: true, plates: [1] })], ["3MF · 2.3 MB · 2 plates", "STL · 82 KB", "Sliced 3MF · 2.3 MB"]);
  assert.deepEqual([sizeWords(10), sizeWords(2048), sizeWords(5 * 1024 * 1024)], ["1 KB", "2 KB", "5.0 MB"]);
  assert.deepEqual([fileProblem({ name: "clip.3MF", size: 10 }), fileProblem({ name: "clip.gcode.3mf", size: 10 }), fileProblem({ name: "hook.stl", size: 10 })], [null, null, null]);
  assert.match(fileProblem({ name: "notes.pdf", size: 10 }) ?? "", /neither/);
  assert.match(fileProblem({ name: "big.stl", size: 101 * 1024 * 1024 }) ?? "", /over 100 MB/);
  assert.match(fileProblem({ name: "none.stl", size: 0 }) ?? "", /empty/);
  assert.deepEqual([libraryMatch(reply.models, "000000ab")?.title, libraryMatch(reply.models, "printables-101")?.id, libraryMatch(reply.models, "printables-999")], ["my hook", "000000aa", null]);
});

test("Your models is a card on the Workshop page with nothing switched on, hidden from guests, with a file picker for 3MF and STL and a sheet of its own", () => {
  const page = pages.find((one) => one.id === "workshop");
  assert.deepEqual(page?.views.find((view) => view.id === "models")?.cards, ["modellib-card", "models-card"]);
  assert.equal(cardOn("modellib-card", {}), true);
  assert.ok(guestCards.includes("modellib-card"));
  assert.match(html, /<input id="modellib-file" class="modellib-file" type="file" accept="\.3mf,\.stl,model\/3mf,model\/stl,application\/octet-stream">/);
  assert.match(html, /<dialog id="modellib-sheet" class="sheet" aria-labelledby="modellib-sheet-title">/);
  assert.match(html, /<a id="modellib-sheet-source" class="modellib-source" target="_blank" rel="noopener noreferrer" hidden>/);
  assert.ok(html.includes(libraryEmptyWords));
  assert.doesNotMatch(source, /innerHTML|insertAdjacentHTML|outerHTML/);
  assert.match(source, /import\("\.\/dist\/model-viewer\.js"\)/, "three is only loaded when a model is opened in 3D");
});

test("each model shows its picture from the hub, its title, who made it and its licence, as plain text", async () => {
  const page = await workshop({ "/api/model-library": { ...reply, models: [{ ...clip, title: hostile, author: hostile }, hook, { ...clip, id: "000000ac", sliced: true, ref: null }] } }, {});
  assert.equal(page.shown("modellib-card"), true);
  assert.equal(page.text("modellib-count"), "3 models, 2.4 MB");
  assert.deepEqual(rows(page).map((one) => one.querySelector(".models-title").textContent), [hostile, "my hook", "Cable clip v3"]);
  assert.deepEqual(rows(page).map((one) => one.querySelector(".models-by").textContent), [`By ${hostile}`, "Your own", "By maker_one"]);
  assert.deepEqual(rows(page).map((one) => one.querySelector(".models-licence")?.textContent ?? null), ["CC BY-NC", null, "CC BY-NC"], "one of his own says so once");
  assert.deepEqual(rows(page).map((one) => one.querySelector(".models-source")?.textContent ?? null), [null, null, "Sliced"]);
  assert.deepEqual(rows(page).map((one) => one.querySelector("img")?.src ?? one.querySelector(".models-no-picture")?.textContent), ["/api/model-library/000000aa/picture", "STL", "/api/model-library/000000ac/picture"]);
  assert.deepEqual(rows(page).map((one) => one.querySelectorAll("*").filter((/** @type {any} */ each) => !["BUTTON", "SPAN", "IMG"].includes(each.tagName)).length), [0, 0, 0]);
  assert.deepEqual([page.shown("modellib-empty"), page.shown("modellib-guest"), page.shown("modellib-add"), page.shown("modellib-full")], [false, false, true, false]);
});

test("a model's sheet says who made it and under what licence with a link to its page, and ties it to a found model or back to your own", async () => {
  /** @type {{ path: string, body: unknown }[]} */
  const sent = [];
  const page = await workshop({
    "PUT /api/model-library/000000ab/details": (/** @type {any} */ ask) => {
      sent.push({ path: "details", body: ask.body });
      return replied(200, { model: ask.body.ref === null ? hook : { ...hook, title: "Cable clip v3", author: "maker_one", licence: "CC BY-NC", source: clip.source, ref: ask.body.ref, origin: "found" } });
    },
  });
  rows(page)[0].querySelector("button").click();
  assert.equal(page.byId("modellib-sheet").open, true);
  assert.deepEqual([page.text("modellib-sheet-title"), page.text("modellib-sheet-by"), page.text("modellib-sheet-licence"), page.text("modellib-sheet-file"), page.byId("modellib-sheet-source").href, page.shown("modellib-sheet-source"), page.byId("modellib-sheet-picture").src], ["Cable clip v3", "By maker_one", "CC BY-NC", "3MF · 2.3 MB · 2 plates", "https://www.printables.com/model/101-cable-clip-v3", true, "/api/model-library/000000aa/picture"]);
  page.byId("modellib-sheet").close();
  await page.pass(5);
  rows(page)[1].querySelector("button").click();
  assert.deepEqual([page.text("modellib-sheet-by"), page.shown("modellib-sheet-terms"), page.shown("modellib-sheet-source"), page.shown("modellib-sheet-picture")], ["Your own", false, false, false]);
  const which = page.byId("modellib-which");
  assert.deepEqual(which.querySelectorAll("option").map((/** @type {any} */ one) => [one.value, one.textContent]), [["", "My own"], ["printables-101", "Cable clip v3 (Printables)"], ["printables-102", "Desk cable comb (Printables)"], ["makerworld-55", "Snap cable clip (MakerWorld)"]]);
  which.value = "printables-101";
  page.byId("modellib-save").click();
  await page.settle();
  assert.deepEqual(sent, [{ path: "details", body: { ref: "printables-101" } }]);
  assert.deepEqual([page.text("modellib-sheet-status"), page.text("modellib-sheet-by"), page.text("modellib-sheet-licence")], ["Saved, with its author and licence.", "By maker_one", "CC BY-NC"]);
  which.value = "";
  page.byId("modellib-save").click();
  await page.settle();
  assert.deepEqual([sent[1], page.text("modellib-sheet-status")], [{ path: "details", body: { ref: null } }, "Saved as your own."]);
});

test("See it in 3D loads the viewer only then; a phone that can't draw 3D gets the picture and a plain sentence, and one that can gets its first picture made and kept", async () => {
  /** @type {any[]} */
  const calls = [];
  const hooks = /** @type {Record<string, unknown>} */ (/** @type {unknown} */ (globalThis));
  const viewerLoader = { set load(/** @type {() => Promise<unknown>} */ made) { hooks[viewerHook] = made; } };
  try {
    const page = await workshop();
    viewerLoader.load = async () => ({ openModel: async (/** @type {any} */ _canvas, /** @type {any} */ asked) => { calls.push(asked); return { failed: "no 3d", says: "" }; }, sendThumb: async () => false });
    rows(page)[0].querySelector("button").click();
    assert.equal(calls.length, 0, "nothing is loaded until it's asked for");
    page.byId("modellib-3d").click();
    await page.settle();
    assert.deepEqual(calls, [{ id: "000000aa", type: "3mf", plate: null, colour: "#e2572b" }], "it's drawn in its filament's colour");
    assert.deepEqual([page.text("modellib-sheet-note"), page.shown("modellib-canvas"), page.shown("modellib-sheet-picture")], [no3dWords, false, true]);
    page.byId("modellib-sheet").close();
    await page.settle();
    rows(page)[1].querySelector("button").click();
    page.byId("modellib-3d").click();
    await page.settle();
    assert.equal(page.text("modellib-sheet-note"), no3dNoPictureWords);
    page.byId("modellib-sheet").close();
    await page.settle();
    let closed = 0;
    /** @type {string[]} */
    const thumbs = [];
    let said = (/** @type {string} */ _words) => {};
    viewerLoader.load = async () => ({
      openModel: async (/** @type {any} */ _canvas, /** @type {any} */ asked, /** @type {any} */ how) => {
        calls.push(asked);
        said = how.said;
        return { viewer: {}, header: asked.type === "stl" ? null : { plates: [1, 2], plate: asked.plate ?? 1 }, about: () => (asked.type === "stl" ? { size: "84 × 56 × 24 mm.", fit: null } : { size: "300 × 24 × 80 mm.", fit: "It's 300 mm long." }), close: () => void (closed += 1) };
      },
      sendThumb: async (/** @type {any} */ _viewer, /** @type {string} */ id) => { thumbs.push(id); return true; },
    });
    rows(page)[1].querySelector("button").click();
    page.byId("modellib-3d").click();
    await page.settle();
    assert.deepEqual([page.shown("modellib-canvas"), page.shown("modellib-plate"), thumbs], [true, false, ["000000ab"]]);
    assert.equal(page.text("modellib-sheet-note"), look3dWords);
    assert.deepEqual([page.text("modellib-sheet-size"), page.shown("modellib-sheet-size"), page.byId("modellib-sheet-size").classList.contains("is-too-big")], ["84 × 56 × 24 mm.", true, false]);
    said("42.3 mm between them.");
    assert.equal(page.text("modellib-sheet-note"), "42.3 mm between them.");
    said("");
    assert.equal(page.text("modellib-sheet-note"), look3dWords);
    page.replies["PUT /api/model-library/000000ab/details"] = (/** @type {any} */ _ask) => replied(200, { model: { ...hook, title: "Renamed" } });
    await page.click("modellib-save");
    said("12 mm between them.");
    assert.deepEqual([page.text("modellib-sheet-title"), page.text("modellib-sheet-note")], ["Renamed", "12 mm between them."], "it goes on measuring once he's said which model it is");
    page.byId("modellib-sheet").close();
    await page.settle();
    assert.equal(closed, 1, "closing the sheet lets the 3D view go");
    assert.equal(page.shown("modellib-sheet-size"), false);
    rows(page)[0].querySelector("button").click();
    page.byId("modellib-3d").click();
    await page.settle();
    assert.deepEqual([page.shown("modellib-plate"), thumbs.length], [true, 1]);
    assert.deepEqual([page.text("modellib-sheet-size"), page.byId("modellib-sheet-size").classList.contains("is-too-big")], ["300 × 24 × 80 mm. It's 300 mm long.", true]);
    page.byId("modellib-plate").click();
    await page.settle();
    assert.deepEqual(calls.at(-1), { id: "000000aa", type: "3mf", plate: 2, colour: "#e2572b" });
    assert.equal(closed, 2);
    page.byId("modellib-sheet").close();
    await page.settle();
    /** @type {((value: unknown) => void)[]} */
    const landing = [];
    let shut = 0;
    viewerLoader.load = async () => ({ openModel: () => new Promise((done) => landing.push(done)), sendThumb: async () => false });
    const drawn = { viewer: {}, header: null, about: () => ({ size: "", fit: null }), close: () => void (shut += 1) };
    rows(page)[0].querySelector("button").click();
    page.byId("modellib-3d").click();
    await page.settle();
    page.byId("modellib-sheet").close();
    await page.settle();
    rows(page)[0].querySelector("button").click();
    landing[0](drawn);
    await page.settle();
    assert.deepEqual([shut, page.shown("modellib-sheet-picture"), page.shown("modellib-canvas"), page.byId("modellib-3d").disabled], [1, true, false, false], "one that lands after he's left and come back is let go, and it can be asked for again");
    page.byId("modellib-3d").click();
    await page.settle();
    landing[1](drawn);
    await page.settle();
    assert.equal(page.shown("modellib-canvas"), true);
    viewerLoader.load = async () => { throw new Error("no such file"); };
    page.byId("modellib-sheet").close();
    await page.settle();
    rows(page)[0].querySelector("button").click();
    page.byId("modellib-3d").click();
    await page.settle();
    assert.equal(page.text("modellib-sheet-note"), "The 3D view couldn't be loaded.");
  } finally {
    delete hooks[viewerHook];
  }
});

test("a model goes to the wall, onto the print list linked to itself, and is deleted only on a second tap", async () => {
  /** @type {{ path: string, body: unknown }[]} */
  const sent = [];
  const page = await workshop({
    "POST /api/bench/show": (/** @type {any} */ ask) => { sent.push({ path: "bench", body: ask.body }); return replied(200, { shown: true, wall: "opened", say: "It's on the wall." }); },
    "POST /api/print-list": (/** @type {any} */ ask) => { sent.push({ path: "add", body: ask.body }); return replied(201, { item: { id: "0000000e" }, items: 4, again: false }); },
    "PUT /api/print-list/0000000e/model": (/** @type {any} */ ask) => { sent.push({ path: "link", body: ask.body }); return replied(200, { item: {} }); },
    "DELETE /api/model-library/000000aa": () => { sent.push({ path: "delete", body: null }); return replied(200, { removed: true }); },
  });
  rows(page)[0].querySelector("button").click();
  assert.equal(page.shown("modellib-turn"), false, "nothing to turn until it's on the wall");
  page.byId("modellib-wall").click();
  await page.settle();
  assert.deepEqual(sent, [{ path: "bench", body: { what: "model", id: "000000aa" } }]);
  assert.equal(page.shown("modellib-turn"), true);
  assert.match(page.text("modellib-sheet-status"), /^On the wall\./);
  page.byId("modellib-list").click();
  await page.settle();
  assert.deepEqual(sent.slice(1), [{ path: "add", body: { text: "Cable clip v3" } }, { path: "link", body: { id: "000000aa", title: "Cable clip v3" } }]);
  assert.equal(page.text("modellib-sheet-status"), "On the print list, linked to this model.");
  page.byId("modellib-delete").click();
  await page.settle();
  assert.deepEqual([sent.length, page.text("modellib-delete")], [3, "Tap again to delete it for good"]);
  page.byId("modellib-delete").click();
  await page.settle();
  assert.deepEqual([sent.at(-1), page.byId("modellib-sheet").open, page.text("modellib-status")], [{ path: "delete", body: null }, false, "Deleted."]);
});

test("a thing on the print list that's linked to a model in the library shows its picture and opens it", async () => {
  const list = pageReplies()["/api/print-list"];
  const page = await workshop({ "/api/print-list": { ...list, items: [{ ...list.items[0], model: { id: "printables-101", title: "Cable clip v3" } }, { ...list.items[1], model: { id: "000000ab", title: "my hook" } }, { ...list.items[2], model: { id: "printables-555", title: "Not in the library" } }] } });
  await page.open("workshop/print");
  const items = page.byId("printlist-rows").querySelectorAll("li");
  const links = items.map((/** @type {any} */ one) => one.querySelector(".printlist-model"));
  assert.deepEqual(links.map((/** @type {any} */ one) => (one === null ? null : [one.querySelector("img")?.src ?? null, one.getAttribute("aria-label")])), [["/api/model-library/000000aa/picture", "Open the model for A hook for the hallway"], [null, "Open the model for Cable clips"], null]);
  links[0].click();
  assert.deepEqual([page.byId("modellib-sheet").open, page.text("modellib-sheet-title"), page.text("modellib-sheet-licence")], [true, "Cable clip v3", "CC BY-NC"]);
});

test("the print list's Open its model works from the Print tab with the Models tab never opened", async () => {
  const list = pageReplies()["/api/print-list"];
  const page = await openPage({ features: { models: true }, replies: { ...pageReplies(), "/api/print-list": { ...list, items: [{ ...list.items[0], model: { id: "printables-101", title: "Cable clip v3" } }] } } });
  await page.open("workshop/print");
  await page.settle();
  assert.equal(page.byId("view-workshop-models").hidden, true);
  page.byId("printlist-rows").querySelectorAll("li")[0].querySelector(".printlist-model").click();
  await page.settle();
  assert.deepEqual([page.byId("modellib-sheet").open, page.text("modellib-sheet-title")], [true, "Cable clip v3"]);
});

test("no models, guest mode, a full library and a list that can't be read each say what they are", async () => {
  const empty = await workshop({ "/api/model-library": { ...reply, models: [] } });
  assert.deepEqual([empty.shown("modellib-empty"), empty.text("modellib-empty"), empty.text("modellib-count")], [true, libraryEmptyWords, ""]);
  const guest = await workshop({ "/api/model-library": { guest: true, models: [], room: null } });
  assert.deepEqual([guest.shown("modellib-guest"), guest.shown("modellib-add"), guest.shown("modellib-empty")], [true, false, false]);
  const full = await workshop({ "/api/model-library": { ...reply, room: { ...reply.room, full: true } } });
  assert.equal(full.shown("modellib-full"), true);
  for (const [answer, words] of /** @type {const} */ ([[offline, "Couldn't reach the API."], [() => replied(423, { error: "The hub's locked down, so the model library isn't read or changed until that's undone" }), "Couldn't load your models: The hub's locked down, so the model library isn't read or changed until that's undone."], [() => replied(200, { models: [{}] }), "Couldn't read the API's reply."]])) {
    const page = await workshop({ "/api/model-library": answer });
    assert.equal(page.text("modellib-status"), words);
    const again = page.byId("modellib-card").querySelector(".try-again");
    assert.ok(again !== null, "Try again is offered");
    page.replies["/api/model-library"] = reply;
    again.click();
    await page.settle();
    assert.deepEqual([page.text("modellib-status"), rows(page).length], ["", 2]);
  }
});

test("a sliced file the printer side refused says why under the picker, and only one it took is called ready for the printer", async () => {
  const refusal = "That file was sliced for another printer, not an A1: slice it again with the A1 chosen";
  for (const [printer, says] of /** @type {const} */ ([[{ ready: true }, "Kept. It's a sliced file, so it's marked as ready for the printer."], [{ ready: false, line: refusal }, `Kept. It's a sliced file, but it's kept as a model only and isn't ready to print. ${refusal}.`]])) {
    const page = await workshop({ "/api/model-library": reply, "POST /api/model-library/upload": replied(201, { model: { ...clip, sliced: true }, printer }) });
    const picker = page.byId("modellib-file");
    picker.files = [new File([new Uint8Array(8)], "Bracket.gcode.3mf")];
    picker.dispatchEvent(pageEvent("change"));
    await page.settle();
    assert.equal(page.text("modellib-status"), says);
  }
});

test("a slow answer about one model never lands on another's sheet, and shutting the sheet meanwhile still links it on the print list", async () => {
  /** @type {(response: Response) => void} */
  let answer = () => {};
  const slow = () => new Promise((done) => (answer = done));
  const item = pageReplies()["/api/print-list"].items[0];
  const page = await workshop({ "/api/model-library": reply, "POST /api/print-list": slow, [`PUT /api/print-list/${item.id}/model`]: { item } });
  const open = (/** @type {number} */ index) => page.click(rows(page)[index].querySelector("button"));
  await open(0);
  await page.click("modellib-list");
  page.byId("modellib-sheet").close();
  await page.settle();
  await open(1);
  answer(replied(201, { item }));
  await page.settle();
  assert.deepEqual([page.text("modellib-sheet-status"), page.text("modellib-status")], ["", `${reply.models[0].title}: On the print list, linked to this model.`]);
  assert.deepEqual(page.asks.findLast((one) => one.method === "PUT")?.body, { id: reply.models[0].id, title: reply.models[0].title });
  page.replies[`DELETE /api/model-library/${reply.models[1].id}`] = slow;
  await page.click("modellib-delete");
  await page.click("modellib-delete");
  page.byId("modellib-sheet").close();
  await page.settle();
  await open(0);
  answer(replied(200, {}));
  await page.settle();
  assert.equal(page.byId("modellib-sheet").open, true, "deleting one doesn't shut the other");
});

test("a model that's finished sending opens its sheet only if he's still there with nothing else open", async () => {
  /** @type {(response: Response) => void} */
  let answer = () => {};
  const page = await workshop({ "/api/model-library": reply, "POST /api/model-library/upload": () => new Promise((done) => (answer = done)) });
  const picker = page.byId("modellib-file");
  const send = async () => {
    picker.files = [new File([new Uint8Array(8)], "Bracket.stl")];
    picker.dispatchEvent(pageEvent("change"));
    await page.settle();
  };
  await send();
  await page.open("workshop/log");
  await page.click("notebook-new");
  answer(replied(201, { model: clip }));
  await page.settle();
  assert.deepEqual([page.byId("modellib-sheet").open, page.byId("notebook-sheet").open], [false, true]);
  await page.back();
  await page.open("workshop/models");
  await send();
  answer(replied(201, { model: clip }));
  await page.settle();
  assert.equal(page.byId("modellib-sheet").open, true);
});

const hangs = (/** @type {unknown} */ _ask, /** @type {AbortSignal | null | undefined} */ signal) => new Promise((_done, refuse) => signal?.addEventListener("abort", () => refuse(signal.reason)));

test("saving which model it is, putting it on the wall and deleting it each end if the hub never answers, and a big file is never cut off", async () => {
  const page = await workshop({ "/api/model-library": reply, [`PUT /api/model-library/${clip.id}/details`]: hangs, "POST /api/bench/show": hangs, [`DELETE /api/model-library/${clip.id}`]: hangs, "POST /api/model-library/upload": hangs });
  await page.click(rows(page)[0].querySelector("button"));
  for (const [button, says] of [["modellib-save", "Couldn't save that"], ["modellib-wall", "Couldn't put it on the wall"], ["modellib-delete", "Couldn't delete it"]]) {
    await page.click(button);
    if (button === "modellib-delete") await page.click(button);
    await page.pass(saveWaitMs);
    assert.match(page.text("modellib-sheet-status"), new RegExp(`^${says}: `), button);
  }
  await page.back();
  const picker = page.byId("modellib-file");
  picker.files = [new File([new Uint8Array(8)], "Bracket.stl")];
  picker.dispatchEvent(pageEvent("change"));
  await page.settle();
  const going = page.text("modellib-status");
  await page.pass(saveWaitMs * 3);
  assert.equal(page.text("modellib-status"), going, "a slow file is still on its way");
});

test("what came of saving a model or showing it is said by its name once another one's open, or its sheet is shut", async () => {
  /** @type {(response: Response) => void} */
  let answer = () => {};
  const slow = () => new Promise((done) => (answer = done));
  const page = await workshop({ "/api/model-library": reply, [`PUT /api/model-library/${clip.id}/details`]: slow, "POST /api/bench/show": slow });
  const open = (/** @type {number} */ index) => page.click(rows(page)[index].querySelector("button"));
  await open(0);
  await page.click("modellib-save");
  await page.back();
  await open(1);
  answer(replied(200, { model: { ...clip, title: "Cable clip v4" } }));
  await page.settle();
  assert.deepEqual([page.text("modellib-sheet-title"), page.text("modellib-sheet-status"), page.text("modellib-status")], [hook.title, "", "Cable clip v4: Saved, with its author and licence."]);
  await page.back();
  await open(0);
  await page.click("modellib-wall");
  await page.back();
  answer(replied(200, { wall: "opened" }));
  await page.settle();
  assert.deepEqual([page.text("modellib-status"), page.byId("modellib-turn").hasAttribute("hidden")], [`${clip.title}: It's on the wall.`, true], "nothing to turn it with is left on a shut sheet");
});

test("a lockdown shuts the designer and Put it together too", async () => {
  for (const sheet of ["design-sheet", "pieces-sheet"]) {
    const page = await workshop({ "/api/model-library": reply });
    page.byId(sheet).showModal();
    page.replies["/api/model-library"] = () => replied(423, { error: "The hub's locked down" });
    await page.pass(61_000);
    assert.equal(page.byId(sheet).open, false, sheet);
  }
});

test("a model that's finished sending doesn't open its sheet on another page, nor over another sheet on its own", async () => {
  /** @type {(response: Response) => void} */
  let answer = () => {};
  for (const away of [async (/** @type {any} */ page) => page.open("workshop/log"), async (/** @type {any} */ page) => page.click(rows(page)[1].querySelector("button"))]) {
    const page = await workshop({ "/api/model-library": reply, "POST /api/model-library/upload": () => new Promise((done) => (answer = done)) });
    const picker = page.byId("modellib-file");
    picker.files = [new File([new Uint8Array(8)], "Bracket.stl")];
    picker.dispatchEvent(pageEvent("change"));
    await page.settle();
    await away(page);
    const title = page.text("modellib-sheet-title");
    const open = page.byId("modellib-sheet").open;
    answer(replied(201, { model: clip }));
    await page.settle();
    assert.deepEqual([page.byId("modellib-sheet").open, page.text("modellib-sheet-title")], [open, title]);
  }
});
