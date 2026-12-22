// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { isModelResult, isModelsFound, isModelsReply, makerWorldWords, modelAsk, modelFacts, modelsEmptyWords, modelsNoneWords, printTime, shortCount, sourceNotes, sourcesIn } from "./models-card.js";
import { pageEvent } from "./page-dom.js";
import { pageReplies } from "./page-replies.js";
import { offline, openPage, replied } from "./page-rig.js";
import { cardOn, guestCards, pages } from "./sections.js";

const reply = /** @type {import("./models-card.js").ModelsReply} */ (pageReplies()["/api/models"]);
const found = /** @type {import("./models-card.js").ModelsFound} */ (reply.found);
const [clip, comb, snap] = found.results;
const hostile = '<img src=x onerror="alert(1)">';
const source = readFileSync(new URL("./models-card.js", import.meta.url), "utf8");
const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");

/**
 * @param {Record<string, unknown>} [more]
 * @param {Record<string, boolean>} [features]
 */
async function workshop(more = {}, features = { models: true }) {
  const page = await openPage({ features, replies: { ...pageReplies(), ...more } });
  await page.open("workshop");
  return page;
}

/**
 * @param {Awaited<ReturnType<typeof workshop>>} page
 * @returns {any[]}
 */
function rows(page) {
  return page.byId("models-results").querySelectorAll("li");
}

test("the hub's reply is taken as it is, and anything odd in it is refused whole: a link is only ever to the site its badge names", () => {
  assert.ok(isModelsReply(reply));
  assert.ok(isModelsReply({ guest: true, thingiverse: false, found: null }));
  for (const bad of [null, {}, { guest: true, thingiverse: false, found }, { guest: false, thingiverse: "yes", found: null }, { guest: false, thingiverse: true, found: { ...found, results: [clip, clip] } }, { guest: false, thingiverse: true, found: { ...found, sources: { ...found.sources, makerworld: { search: "https://evil.example/", links: 0 } } } }]) assert.equal(isModelsReply(bad), false, JSON.stringify(bad)?.slice(0, 80));
  for (const bad of [{ ...clip, link: "https://evil.example/model/101" }, { ...clip, link: "javascript:alert(1)" }, { ...clip, link: "https://www.thingiverse.com/thing:101" }, { ...clip, link: `${clip.link}" onclick="x` }, { ...clip, ref: "printables-0" }, { ...clip, ref: "thingiverse-101" }, { ...clip, source: "elsewhere" }, { ...clip, picture: "https://evil.example/a.png" }, { ...clip, picture: "../etc" }, { ...clip, title: "" }, { ...clip, title: "x".repeat(81) }, { ...clip, likes: -1 }, { ...clip, likes: "many" }, { ...snap, link: "https://makerworld.com.evil.example/x" }]) assert.equal(isModelResult(bad), false, JSON.stringify(bad).slice(0, 120));
  assert.ok(isModelsFound(found));
});

test("what's typed is tidied and capped, counts are short, a print time reads as hours and minutes and gaps are simply left out", () => {
  assert.deepEqual(modelAsk("  a  cable   clip "), { query: "a cable clip" });
  assert.equal(modelAsk("  "), "Type what to look for.");
  assert.equal(modelAsk("x".repeat(81)), "Keep it to 80 characters.");
  assert.deepEqual([shortCount(7), shortCount(999), shortCount(1240), shortCount(15300), shortCount(2_400_000)], ["7", "999", "1.2k", "15k", "2.4m"]);
  assert.deepEqual([printTime(45), printTime(120), printTime(95)], ["45 min", "2 h", "1 h 35 min"]);
  assert.equal(modelFacts(clip), "1.2k likes · 15k downloads · 1 h 35 min · 12 g");
  assert.equal(modelFacts(comb), "");
  assert.deepEqual(sourcesIn(found), ["printables", "makerworld"]);
  assert.deepEqual(sourceNotes(found), ["Thingiverse put a bot check in front of its API, so the hub leaves it alone."]);
});

test("Models is a card on the Workshop page, there only while the switch is on, hidden from guests, with a sheet of its own", () => {
  const page = pages.find((one) => one.id === "workshop");
  assert.deepEqual(page?.views[0].cards, ["printlist-card", "printer-card", "modellib-card", "models-card", "upkeep-card", "filament-card", "worklog-card"]);
  assert.deepEqual([cardOn("models-card", {}), cardOn("models-card", { models: true })], [false, true]);
  assert.ok(guestCards.includes("models-card"));
  assert.match(html, /<dialog id="model-sheet" class="sheet" aria-labelledby="model-sheet-title">/);
  assert.match(html, /<a id="models-makerworld" class="button-link" target="_blank" rel="noopener noreferrer">/);
  assert.match(html, /<a id="model-sheet-open" class="button-link primary" target="_blank" rel="noopener noreferrer">/);
  assert.ok(html.includes(makerWorldWords));
});

test("the last search is shown as cards of plain text: picture from the hub only, title, author, licence chip, numbers and a source badge", async () => {
  const page = await workshop({ "/api/models": { ...reply, found: { ...found, results: [{ ...clip, title: hostile, author: hostile }, comb, snap] } } });
  assert.equal(page.shown("models-card"), true);
  assert.equal(page.text("models-count"), "3 for “cable clip”");
  assert.deepEqual(rows(page).map((one) => one.querySelector(".models-title").textContent), [hostile, "Desk cable comb", "Snap cable clip"]);
  assert.deepEqual(rows(page).map((one) => one.querySelector(".models-by").textContent), [`By ${hostile}`, "Author not given", "Author not given"]);
  assert.deepEqual(rows(page).map((one) => one.querySelector(".models-licence").textContent), ["CC BY-NC", "licence not stated", "see its page"]);
  assert.deepEqual(rows(page).map((one) => one.querySelector(".models-source").textContent), ["Printables", "Printables", "MakerWorld"]);
  assert.deepEqual(rows(page).map((one) => one.querySelector(".models-facts")?.textContent ?? null), ["1.2k likes · 15k downloads · 1 h 35 min · 12 g", null, null]);
  assert.deepEqual(rows(page).map((one) => one.querySelector("img")?.getAttribute("src") ?? one.querySelector("img")?.src ?? null), ["/api/models/pictures/0123456789abcdef0123456789abcdef", null, null]);
  assert.deepEqual(rows(page).map((one) => one.querySelectorAll("*").filter((/** @type {any} */ each) => !["BUTTON", "SPAN", "IMG"].includes(each.tagName)).length), [0, 0, 0], "nothing from outside becomes an element");
  assert.equal(page.text("models-notes"), "Thingiverse put a bot check in front of its API, so the hub leaves it alone.");
  assert.equal(page.shown("models-extras"), true);
  assert.equal(page.byId("models-makerworld").href, "https://makerworld.com/en/search/models?keyword=cable%20clip");
  assert.equal(page.text("models-design"), "Ask Claude to design “cable clip”");
  assert.doesNotMatch(source, /innerHTML|insertAdjacentHTML|outerHTML/);
  assert.doesNotMatch(source, /https:\/\/(media|api)\./, "the page never asks a model site for anything itself");
});

test("the source chips filter the cards, and searching sends only the words and shows what came back", async () => {
  /** @type {unknown[]} */
  const sent = [];
  const page = await workshop({
    "POST /api/models/search": (/** @type {any} */ ask) => {
      sent.push(ask.body);
      return replied(200, { found: { ...found, query: ask.body.query, results: [comb], sources: { ...found.sources, thingiverse: { state: "off", says: "Thingiverse needs a token" } } } });
    },
  });
  const chips = () => page.byId("models-filters").querySelectorAll("button");
  assert.deepEqual(chips().map((/** @type {any} */ one) => [one.textContent, one.getAttribute("aria-pressed")]), [["All", "true"], ["Printables", "false"], ["MakerWorld", "false"]]);
  chips()[2].click();
  assert.deepEqual(rows(page).map((one) => one.querySelector(".models-title").textContent), ["Snap cable clip"]);
  assert.equal(chips()[2].getAttribute("aria-pressed"), "true");
  chips()[0].click();
  assert.equal(rows(page).length, 3);
  page.byId("models-text").value = "  desk  comb ";
  page.byId("models-form").dispatchEvent(pageEvent("submit"));
  await page.settle();
  assert.deepEqual(sent, [{ query: "desk comb" }]);
  assert.deepEqual([page.text("models-count"), rows(page).length, page.shown("models-filters"), page.shown("models-notes"), page.text("models-status")], ["1 for “desk comb”", 1, false, false, ""]);
  page.byId("models-text").value = " ";
  page.byId("models-form").dispatchEvent(pageEvent("submit"));
  await page.settle();
  assert.deepEqual([sent.length, page.text("models-status")], [1, "Type what to look for."]);
});

test("a card opens a sheet with its details, a link to its own site and a button that puts it on the print list linked to the model", async () => {
  /** @type {{ path: string, body: unknown }[]} */
  const sent = [];
  const page = await workshop({
    "/api/models/details/printables-101": { model: { ...clip, about: hostile, licenceMeans: "Credit the author with the title, the link and the licence. Personal printing only, nothing sold.", makes: 3, pieces: 1, pictures: [], files: 2 } },
    "POST /api/print-list": (/** @type {any} */ ask) => {
      sent.push({ path: "add", body: ask.body });
      return replied(201, { item: { id: "0000000e", text: ask.body.text, at: found.at, note: null, done: null, model: null }, items: 4, again: false });
    },
    "PUT /api/print-list/0000000e/model": (/** @type {any} */ ask) => {
      sent.push({ path: "link", body: ask.body });
      return replied(200, { item: {} });
    },
  });
  rows(page)[0].querySelector("button").click();
  await page.settle();
  assert.equal(page.byId("model-sheet").open, true);
  assert.deepEqual([page.text("model-sheet-title"), page.text("model-sheet-by"), page.text("model-sheet-licence"), page.text("model-sheet-facts"), page.text("model-sheet-about")], ["Cable clip v3", "By maker_one, on Printables", "CC BY-NC", "1.2k likes · 15k downloads · 1 h 35 min · 12 g", hostile]);
  assert.match(page.text("model-sheet-means"), /Personal printing only/);
  assert.deepEqual([page.byId("model-sheet-open").href, page.text("model-sheet-open")], ["https://www.printables.com/model/101-cable-clip-v3", "Open on Printables"]);
  assert.match(page.text("model-sheet-how"), /signed in, then share the file to Home Hub/);
  page.byId("model-sheet-add").click();
  await page.settle();
  assert.deepEqual(sent, [{ path: "add", body: { text: "Cable clip v3" } }, { path: "link", body: { id: "printables-101", title: "Cable clip v3" } }]);
  assert.equal(page.text("model-sheet-status"), "On the print list, linked to this model.");
  page.byId("model-sheet").close();
  rows(page)[2].querySelector("button").click();
  await page.settle();
  assert.deepEqual([page.text("model-sheet-by"), page.byId("model-sheet-open").href, page.text("model-sheet-open")], ["On MakerWorld", "https://makerworld.com/en/models/55-snap-cable-clip", "Open on MakerWorld"]);
  assert.match(page.text("model-sheet-how"), /never opens MakerWorld itself/);
});

test("with the designer off, the design button is hidden and adding it to the print list as a design to ask for still works and says so", async () => {
  /** @type {unknown[]} */
  const sent = [];
  const page = await workshop({ "POST /api/print-list": (/** @type {any} */ ask) => { sent.push(ask.body); return replied(201, { item: { id: "0000000f", text: ask.body.text, at: found.at, note: null, done: null, model: null }, items: 4, again: false }); } });
  assert.deepEqual([page.shown("models-design"), page.shown("models-design-about"), page.shown("models-design-list")], [false, false, true]);
  page.byId("models-design-list").click();
  await page.settle();
  assert.deepEqual(sent, [{ text: "design: cable clip" }]);
  assert.equal(page.text("models-status"), "On the print list, as a design to ask Claude for.");
});

test("nothing searched yet, nothing found, a refused search, guest mode and the switch off each say what they are", async () => {
  const fresh = await workshop({ "/api/models": { ...reply, found: null }, "POST /api/models/search": () => replied(409, { error: "The hub's in guest mode, so models aren't searched or shown until that's off" }) });
  assert.deepEqual([fresh.shown("models-empty"), fresh.text("models-empty"), fresh.shown("models-extras"), rows(fresh).length], [true, modelsEmptyWords, false, 0]);
  fresh.byId("models-text").value = "hook";
  fresh.byId("models-form").dispatchEvent(pageEvent("submit"));
  await fresh.settle();
  assert.equal(fresh.text("models-status"), "Couldn't search: The hub's in guest mode, so models aren't searched or shown until that's off.");
  const none = await workshop({ "/api/models": { ...reply, found: { ...found, results: [] } } });
  assert.deepEqual([none.shown("models-empty"), none.text("models-empty"), none.shown("models-extras")], [true, modelsNoneWords, true]);
  const guest = await workshop({ "/api/models": { guest: true, thingiverse: false, found: null } });
  assert.deepEqual([guest.shown("models-guest"), guest.shown("models-form"), guest.shown("models-empty"), guest.shown("models-extras")], [true, false, false, false]);
  const off = await workshop({}, {});
  assert.equal(off.shown("models-card"), false);
});

test("a search that can't be read says so with Try again and reads when it's back", async () => {
  for (const [answer, words] of /** @type {const} */ ([[offline, "Couldn't reach the API."], [() => replied(423, { error: "The hub's locked down, so models aren't searched or shown until that's undone" }), "Couldn't load the models: The hub's locked down, so models aren't searched or shown until that's undone."], [() => replied(200, { found: [] }), "Couldn't read the API's reply."]])) {
    const page = await workshop({ "/api/models": answer });
    assert.equal(page.text("models-status"), words);
    const again = page.byId("models-card").querySelector(".try-again");
    assert.ok(again !== null, "Try again is offered");
    page.replies["/api/models"] = reply;
    again.click();
    await page.settle();
    assert.deepEqual([page.text("models-status"), rows(page).length], ["", 3]);
  }
});
