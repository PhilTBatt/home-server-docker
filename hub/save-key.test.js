// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PageElement, pageEvent } from "./page-dom.js";
import { featuresOf, pageReplies } from "./page-replies.js";
import { offline, openPage, replied } from "./page-rig.js";
import { sameEntryMs } from "./notebook-tab.js";
import { newSaveKey, saveKeyHeader } from "./save-key.js";

const lost = (/** @type {unknown[]} */ kept) => (/** @type {import("./page-rig.js").Ask} */ ask) => {
  kept.push(ask.body);
  return offline;
};

test("a save's key is in the hub's own shape, under the name the hub reads, and new every time", () => {
  const hub = readFileSync(new URL("../api/src/sent-again.ts", import.meta.url), "utf8");
  assert.equal(/^export const saveKeyHeader = "([a-z-]+)";$/m.exec(hub)?.[1], saveKeyHeader.toLowerCase());
  const shape = /typeof given !== "string" \|\| !\/(\^\[0-9a-f\]\{32\}\$)\/\.test\(given\)/.exec(hub)?.[1] ?? "no pattern found";
  const keys = Array.from({ length: 200 }, () => newSaveKey());
  assert.equal(new Set(keys).size, 200);
  for (const key of keys) assert.match(key, new RegExp(shape));
});

test("Log something keeps its key while its answer hasn't come, so saving again is the same entry, and the next thing logged is a new one", async () => {
  /** @type {unknown[]} */
  const kept = [];
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "POST /api/notebook": lost(kept) } });
  await page.open("workshop/log");
  const posts = () => page.asks.filter((one) => one.method === "POST" && one.path === "/api/notebook");
  const send = async () => {
    page.byId("notebook-form").dispatchEvent(pageEvent("submit"));
    await page.settle();
  };
  await page.click("notebook-new");
  await page.click(/** @type {PageElement} */ (page.byId("notebook-form").querySelector('input[name="notebook-kind"][value="board"]')));
  page.byId("notebook-title").value = "Blink board";
  page.byId("notebook-notes").value = "Dim";
  await send();
  assert.equal(page.text("notebook-form-status"), "Couldn't reach the API. What you've typed is still here.");
  page.byId("notebook-notes").value = "Dim, 220 ohms";
  await send();
  assert.equal(kept.length, 2);
  assert.equal(posts()[0].saveKey, posts()[1].saveKey, "put right and saved again without leaving the sheet: the same entry");
  /** @type {any} */ (page.byId("notebook-sheet")).close();
  await page.settle();
  await page.click("notebook-new");
  await send();
  assert.equal(posts()[2].saveKey, posts()[0].saveKey, "the same words, sent again after the sheet was shut: the same entry");
  /** @type {any} */ (page.byId("notebook-sheet")).close();
  await page.settle();
  await page.click("notebook-new");
  page.byId("notebook-title").value = "Doorbell board";
  await send();
  assert.notEqual(posts()[3].saveKey, posts()[0].saveKey, "other words, once the sheet was shut: an entry of its own, so nothing already kept is written over");
  page.replies["POST /api/notebook"] = () => replied(201, { entry: { id: "0123456789ab" } });
  /** @type {any} */ (page.byId("notebook-brain")).checked = false;
  await send();
  assert.equal(posts()[4].saveKey, posts()[3].saveKey);
  assert.equal(page.text("worklog-status"), "Saved.");
  await page.click("notebook-new");
  await page.click(/** @type {PageElement} */ (page.byId("notebook-form").querySelector('input[name="notebook-kind"][value="board"]')));
  page.byId("notebook-title").value = "Doorbell board";
  page.byId("notebook-notes").value = "Dim, 220 ohms";
  await send();
  assert.deepEqual(posts()[5].body, posts()[4].body);
  assert.notEqual(posts()[5].saveKey, posts()[4].saveKey, "the same words logged again once the first was answered are a new entry");
  page.replies["POST /api/notebook"] = offline;
  const later = async (/** @type {number} */ ms) => {
    /** @type {any} */ (page.byId("notebook-sheet")).close();
    await page.pass(ms, 60 * 60_000);
    await page.click("notebook-new");
    await send();
    return posts().at(-1)?.saveKey;
  };
  await page.click("notebook-new");
  await page.click(/** @type {PageElement} */ (page.byId("notebook-form").querySelector('input[name="notebook-kind"][value="board"]')));
  page.byId("notebook-title").value = "Benchy";
  await send();
  const monday = posts().at(-1)?.saveKey;
  assert.equal(await later(sameEntryMs - 60 * 60_000), monday);
  assert.notEqual(await later(sameEntryMs + 60 * 60_000), monday, "the same words another day are another entry");
});

test("a new part keeps its key until its form is opened again, and a change to one has none", async () => {
  /** @type {unknown[]} */
  const kept = [];
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "POST /api/parts": lost(kept) } });
  await page.open("parts");
  const posts = () => page.asks.filter((one) => one.path.startsWith("/api/parts") && one.method !== "GET");
  const send = async () => {
    page.byId("parts-form").dispatchEvent(pageEvent("submit"));
    await page.settle();
  };
  const fresh = async () => {
    await page.click("parts-new");
    page.byId("parts-name").value = "LED red";
  };
  await fresh();
  await send();
  page.byId("parts-count").value = "20";
  await send();
  assert.equal(kept.length, 2);
  assert.match(posts()[0].saveKey ?? "", /^[0-9a-f]{32}$/);
  assert.equal(posts()[1].saveKey, posts()[0].saveKey);
  await fresh();
  await send();
  assert.notEqual(posts()[2].saveKey, posts()[0].saveKey);
  /** @type {any} */ (page.byId("parts-sheet")).close();
  await page.settle();
  await page.click(/** @type {PageElement} */ (page.byId("parts-list").querySelectorAll("button").at(-1)));
  await send();
  assert.deepEqual([posts()[3].method, posts()[3].saveKey], ["PATCH", undefined]);
});

test("a new spool keeps its key until it's kept and put where it goes, so losing either answer never makes two", async () => {
  const spool = { id: "0000000a", on: null, boxed: true };
  const stock = { damaged: false, deals: false, lowGrams: 250, spools: [], positions: [{ at: "external", label: "the spool holder", type: null, colour: null, printerPercent: null, active: false, spool: null, suggest: null }], uncounted: [], box: null, types: [] };
  const page = await openPage({ features: { ...featuresOf("few"), printer: true }, replies: { ...pageReplies(), "/api/filament": stock, "POST /api/filament/spools": offline } });
  await page.open("workshop/filament");
  const posts = () => page.asks.filter((one) => one.method === "POST" && one.path.startsWith("/api/filament"));
  const send = async () => {
    page.byId("filament-form").dispatchEvent(pageEvent("submit"));
    await page.settle();
  };
  await page.click("filament-add");
  page.byId("filament-colour-name").value = "White";
  page.byId("filament-where").value = "external";
  await send();
  assert.deepEqual([page.text("filament-sheet-status"), posts().length], ["Couldn't reach the API.", 1]);
  page.replies["POST /api/filament/spools"] = () => replied(201, { spool, filament: stock });
  page.replies["POST /api/filament/spools/0000000a/on"] = offline;
  await send();
  assert.deepEqual([page.text("filament-sheet-status"), posts().map((one) => one.path)], ["Couldn't reach the API.", ["/api/filament/spools", "/api/filament/spools", "/api/filament/spools/0000000a/on"]]);
  page.replies["POST /api/filament/spools"] = () => replied(201, { spool: { ...spool, on: "external", boxed: false }, filament: stock });
  page.replies["POST /api/filament/spools/0000000a/box"] = offline;
  page.byId("filament-where").value = "box";
  await send();
  assert.deepEqual(posts().at(-1), { method: "POST", path: "/api/filament/spools/0000000a/box", body: { boxed: true } }, "it was put on the printer though the answer was lost, so picking the box moves it");
  page.replies["POST /api/filament/spools/0000000a/box"] = () => replied(200, { spool, filament: stock });
  await send();
  assert.equal(page.text("filament-status"), "Spool added.");
  const keys = posts().filter((one) => one.path === "/api/filament/spools").map((one) => one.saveKey);
  assert.equal(keys.length, 4);
  assert.equal(new Set(keys).size, 1);
  assert.match(keys[0] ?? "", /^[0-9a-f]{32}$/);
  await page.click("filament-add");
  page.byId("filament-colour-name").value = "White";
  await send();
  assert.notEqual(posts().at(-1)?.saveKey, keys[0], "a second spool just like the first is a spool of its own");
});
