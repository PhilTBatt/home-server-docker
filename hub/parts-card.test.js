// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { damagedWords, filtered, isPart, isPartsView, noneFitsWords, partBody, partDetail, pickCode, summaryText, unreadWords } from "./parts-card.js";

const fixture = {"parts":[{"id":"00000002","name":"ESP32 board","code":null,"count":2,"want":null,"place":null,"deal":null,"added":"2026-11-30T12:00:00.000Z","changed":"2026-11-30T12:00:00.000Z","missing":false},{"id":"00000001","name":"LED red 5mm","code":"5012345678900","count":3,"want":10,"place":"A3","deal":{"words":"red led 5mm","most":2.5},"added":"2026-11-30T12:00:00.000Z","changed":"2026-11-30T12:00:00.000Z","missing":true}],"kinds":2,"missing":1,"most":500,"sizes":[{"id":"0000000a","name":"Battery box","long":73,"wide":62,"thick":21,"across":null,"changed":"2026-11-30T12:00:00.000Z","says":"73 by 62 by 21 mm"},{"id":"0000000b","name":"ESP32 board","long":55,"wide":28,"thick":null,"across":null,"changed":"2026-11-30T12:00:00.000Z","says":"55 mm long and 28 mm wide"}]};

test("the API's real answer to GET /parts is taken", () => {
  assert.ok(isPartsView(fixture));
  assert.ok(isPartsView({ parts: [], kinds: 0, missing: 0, most: 500 }));
});

test("the API's real answer to POST /parts/lookup is taken as a part", () => {
  const lookup = {"part":{"id":"00000001","name":"LED red","code":"5012345678900","count":3,"want":10,"place":null,"deal":null,"added":"2026-11-30T12:00:00.000Z","changed":"2026-11-30T12:00:00.000Z","missing":true}};
  assert.ok(isPart(lookup.part));
});

test("anything else is refused", () => {
  const one = fixture.parts[1];
  const bad = [null, [], {}, { ...fixture, parts: null }, { ...fixture, kinds: -1 }, { ...fixture, missing: 1.5 }, { ...fixture, parts: [{ ...one, id: "../x" }] }, { ...fixture, parts: [{ ...one, name: "" }] }, { ...fixture, parts: [{ ...one, count: -1 }] }, { ...fixture, parts: [{ ...one, want: 0 }] }, { ...fixture, parts: [{ ...one, deal: { words: "x", most: -2 } }] }, { ...fixture, parts: [{ ...one, missing: "yes" }] }, { ...fixture, parts: [{ ...one, code: "x".repeat(49) }] }];
  for (const reply of bad) assert.equal(isPartsView(reply), false, JSON.stringify(reply));
});

test("the summary and each part's line say how many, the aim, the place and whether it's missing and watched", () => {
  if (!isPartsView(fixture)) throw new Error("fixture");
  assert.equal(summaryText(fixture), "2 kinds of part, 1 missing.");
  assert.equal(summaryText({ parts: [], kinds: 0, missing: 0, most: 500 }), "Nothing in the drawer yet. Scan or type a part's code, or add one by hand.");
  assert.equal(summaryText({ ...fixture, kinds: 1, missing: 0 }), "1 kind of part, none missing.");
  assert.deepEqual(fixture.parts.map((one) => partDetail(one)), ["2", "3 of 10 · A3 · missing, watched for deals"]);
  assert.equal(partDetail({ ...fixture.parts[1], deal: null }), "3 of 10 · A3 · missing");
  assert.equal(partDetail(fixture.parts[0], "55 mm long and 28 mm wide"), "2 · 55 mm long and 28 mm wide");
});

test("the list filters on every word, in the name, code or place, whatever the case", () => {
  if (!isPartsView(fixture)) throw new Error("fixture");
  assert.deepEqual(filtered(fixture.parts, "").map((one) => one.id), ["00000002", "00000001"]);
  assert.deepEqual(filtered(fixture.parts, " led  a3 ").map((one) => one.id), ["00000001"]);
  assert.deepEqual(filtered(fixture.parts, "5012345").map((one) => one.id), ["00000001"]);
  assert.deepEqual(filtered(fixture.parts, "esp32 a3"), []);
});

test("a scan gives the first barcode the hub would take, and never one with spaces, a link's ? or too long", () => {
  assert.equal(pickCode([{ rawValue: "https://example.com/?q=1" }, { rawValue: " 5012345678900 " }]), "5012345678900");
  assert.equal(pickCode([{ rawValue: "two words" }, { rawValue: "x".repeat(49) }, { rawValue: "" }]), null);
  assert.equal(pickCode([]), null);
});

test("the form makes the body the API takes, and says plainly what's wrong otherwise", () => {
  const base = { name: " LED  red ", code: "", count: "3", want: "", place: "", words: "", most: "" };
  assert.deepEqual(partBody(base, true), { body: { name: "LED red", count: 3, want: null, place: null, deal: null } });
  assert.deepEqual(partBody(base, false), { body: { name: "LED red", count: 3, want: null, place: null, deal: null, code: null } }, "editing with the code emptied clears it");
  assert.deepEqual(partBody({ ...base, code: "ABC-1", want: "10", place: "A3", words: "red led", most: "2.50" }, true), { body: { name: "LED red", count: 3, want: 10, place: "A3", deal: { words: "red led", most: 2.5 }, code: "ABC-1" } });
  assert.deepEqual(partBody({ ...base, count: "" }, true), { body: { name: "LED red", count: 0, want: null, place: null, deal: null } });
  for (const [change, words] of [[{ name: "" }, /name/], [{ name: "<b>" }, /name/], [{ code: "a b" }, /code/], [{ count: "-1" }, /How many/], [{ count: "1.5" }, /How many/], [{ want: "0" }, /Keep at least/], [{ place: "x".repeat(21) }, /kept/], [{ words: "led*" }, /Deal words/], [{ words: "led", most: "1.234" }, /Top price/], [{ most: "2" }, /needs deal words/]]) {
    const made = partBody({ ...base, ...change }, true);
    assert.ok("problem" in made && words.test(made.problem), JSON.stringify(change));
  }
});

test("a top price of 19.99 goes in, and one finer than a penny doesn't", () => {
  const base = { name: "LED", code: "", count: "3", want: "10", place: "", words: "red led", most: "" };
  for (const most of ["19.99", "0.07", "1.15", "4.35", "99999.99"]) assert.deepEqual(/** @type {any} */ (partBody({ ...base, most }, true)).body.deal, { words: "red led", most: Number(most) });
  for (const most of ["19.999", "0.001"]) assert.match(/** @type {any} */ (partBody({ ...base, most }, true)).problem, /Top price/);
});

test("an empty drawer has no search box, and it's there once there's a part to find", async () => {
  const { openPage } = await import("./page-rig.js");
  const { featuresOf, pageReplies } = await import("./page-replies.js");
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/parts": { parts: [], kinds: 0, missing: 0, most: 500 } } });
  await page.open("parts");
  const box = () => [page.shown("parts-filter-label"), page.shown("parts-filter")];
  assert.deepEqual(box(), [false, false]);
  page.replies["/api/parts"] = pageReplies()["/api/parts"];
  await page.pass(6 * 60_000, 60_000);
  assert.deepEqual(box(), [true, true]);
});

test("a drawer that couldn't be read stops saying it's loading, and one whose list is damaged says so instead of looking empty", async () => {
  const { offline, openPage, replied } = await import("./page-rig.js");
  const { featuresOf, pageReplies } = await import("./page-replies.js");
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/parts": replied(500, { error: "The disk's full" }) } });
  await page.open("parts");
  assert.deepEqual([page.text("parts-summary"), page.text("parts-status"), page.shown("parts-filter")], [unreadWords, "Couldn't load the parts drawer: The disk's full.", false]);
  page.replies["/api/parts"] = { parts: [], kinds: 0, missing: 0, most: 500, damaged: true };
  await page.pass(31_000);
  assert.deepEqual([page.text("parts-summary"), page.text("parts-status")], [damagedWords, ""]);
  assert.match(damagedWords, / api\/data\/parts\.json on the server/, "where the file is on the server, not inside the container");
  assert.equal(isPartsView({ parts: [], kinds: 0, missing: 0, most: 500, damaged: "yes" }), false);
  page.replies["/api/parts"] = pageReplies()["/api/parts"];
  await page.pass(31_000);
  const summary = page.text("parts-summary");
  page.replies["/api/parts"] = offline;
  await page.pass(31_000);
  assert.deepEqual([page.text("parts-summary"), page.text("parts-status")], [summary, "Couldn't reach the API."], "one that's been read stays, with why it isn't newer");
  assert.match(readFileSync(new URL("./index.html", import.meta.url), "utf8"), /<label id="parts-filter-label" for="parts-filter" class="unseen" hidden>/);
});

test("saving a part's name never puts back an old count, and a count he changed there is sent after any tap still going", async () => {
  const { openPage } = await import("./page-rig.js");
  const { featuresOf, pageReplies } = await import("./page-replies.js");
  /** @type {string[]} */
  const order = [];
  /** @type {any[]} */
  const sent = [];
  /** @type {(() => void) | null} */
  let counted = null;
  const drawer = { ...fixture, parts: [{ ...fixture.parts[0], count: 5 }] };
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/parts": drawer, "POST /api/parts/00000002/count": () => new Promise((done) => (counted = () => (order.push("count"), done({ view: { ...drawer, parts: [{ ...drawer.parts[0], count: 6 }] } })))), "PATCH /api/parts/00000002": (/** @type {any} */ ask) => (order.push("save"), sent.push(ask.body), { view: drawer }) } });
  await page.open("parts");
  const buttons = () => page.byId("parts-list").querySelectorAll("button");
  await page.click(buttons()[1]);
  await page.click(buttons()[2]);
  page.byId("parts-name").value = "ESP32 dev board";
  await page.click("parts-save");
  /** @type {any} */ (counted)();
  await page.settle();
  assert.deepEqual(order, ["count", "save"]);
  assert.deepEqual([sent[0].name, "count" in sent[0]], ["ESP32 dev board", false]);
  await page.click(buttons()[2]);
  page.byId("parts-count").value = "9";
  await page.click("parts-save");
  assert.equal(sent[1].count, 9);
});

test("Scan tapped twice opens one camera", async () => {
  const { openPage } = await import("./page-rig.js");
  const { featuresOf, pageReplies } = await import("./page-replies.js");
  let cameras = 0;
  class Detector {
    static async getSupportedFormats() {
      return ["ean_13"];
    }
    async detect() {
      return [];
    }
  }
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies(), around: { BarcodeDetector: Detector, navigator: { vibrate: () => true, mediaDevices: { getUserMedia: async () => ((cameras += 1), { getTracks: () => [] }) } } } });
  await page.open("parts");
  page.byId("parts-camera").play = async () => {};
  page.byId("parts-scan").click();
  page.byId("parts-scan").click();
  await page.settle();
  assert.equal(cameras, 1);
});

test("a search nothing fits says so, and typing clears what was said before but never why the drawer couldn't be read", async () => {
  const { offline, openPage } = await import("./page-rig.js");
  const { pageEvent } = await import("./page-dom.js");
  const { featuresOf, pageReplies } = await import("./page-replies.js");
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  await page.open("parts");
  const type = (/** @type {string} */ words) => {
    /** @type {any} */ (page.byId("parts-filter")).value = words;
    page.byId("parts-filter").dispatchEvent(pageEvent("input", {}));
  };
  page.byId("parts-status").textContent = "Couldn't look it up: it's busy.";
  type("zzzz");
  assert.deepEqual([page.text("parts-none"), page.text("parts-status"), page.byId("parts-list").children.length], [noneFitsWords, "", 0]);
  type("");
  assert.equal(page.text("parts-none"), "");
  assert.ok(page.byId("parts-list").children.length > 0);
  page.replies["/api/parts"] = offline;
  await page.pass(6 * 60_000, 60_000);
  type("zzzz");
  assert.deepEqual([page.text("parts-none"), page.text("parts-status")], [noneFitsWords, "Couldn't reach the API."]);
});
