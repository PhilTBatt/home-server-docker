// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { saveWaitMs } from "./half-typed.js";
import { PageElement, pageEvent } from "./page-dom.js";
import { featuresOf, pageReplies } from "./page-replies.js";
import { offline, openPage, replied } from "./page-rig.js";
import { sameEntryMs } from "./notebook-tab.js";
import { plainReminder } from "./email-page.js";
import { keyUntilSaved, newSaveKey, photoSave, saveAnswered, saveKeyHeader } from "./save-key.js";

/**
 * @param {() => unknown} ready
 */
async function until(ready) {
  for (let turn = 0; turn < 20_000 && !ready(); turn++) await new Promise((done) => setImmediate(done));
  assert.ok(ready(), "it never came");
}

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
  await page.back();
  page.replies["POST /api/parts"] = () => replied(201, { view: pageReplies()["/api/parts"] });
  await fresh();
  await send();
  assert.equal(page.text("parts-status"), "Added to the drawer.");
  const added = posts().at(-1)?.saveKey;
  await fresh();
  await send();
  assert.notEqual(posts().at(-1)?.saveKey, added, "the same again once the first was kept is another part");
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
  page.replies["POST /api/filament/spools"] = offline;
  const add = async (/** @type {string} */ name) => {
    if (page.byId("filament-sheet").open) await page.back();
    await page.click("filament-add");
    page.byId("filament-colour-name").value = name;
    await send();
    return posts().at(-1)?.saveKey;
  };
  const green = await add("Green");
  assert.equal(await add("Green"), green, "the same one sent again after the sheet was shut");
  assert.notEqual(await add("Blue"), green, "another one, though the first was never answered");
  page.replies["POST /api/filament/spools"] = () => replied(201, { spool, filament: stock });
  const kept = await add("Red");
  assert.equal(page.text("filament-status"), "Spool added.");
  assert.notEqual(await add("Red"), kept, "the same again once the first was kept is another");
});

/**
 * @param {Record<string, import("./page-rig.js").Reply>} replies
 */
async function logPage(replies) {
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), ...replies } });
  const drawing = { fillRect: () => {}, drawImage: () => {}, set fillStyle(/** @type {string} */ _colour) {} };
  const canvas = { getContext: () => drawing, toBlob: (/** @type {(blob: Blob) => void} */ done) => done(new Blob(["made smaller"], { type: "image/jpeg" })) };
  Object.assign(page.byId("worklog-canvas"), canvas);
  const make = page.page.createElement.bind(page.page);
  Object.assign(page.page, { createElement: (/** @type {string} */ tag) => (tag === "canvas" ? Object.assign(make(tag), canvas) : make(tag)) });
  Object.defineProperty(globalThis, "createImageBitmap", { configurable: true, writable: true, value: async () => ({ width: 800, height: 600, close: () => {} }) });
  await page.open("workshop/log");
  const photos = () => page.asks.filter((one) => one.method === "POST" && one.path.endsWith("/photos"));
  return {
    page,
    photos,
    open: async (/** @type {number} */ at) => {
      await page.click(page.byId("worklog-rows").querySelectorAll("button")[at]);
      await page.settle();
    },
    pick: async (/** @type {string} */ words) => {
      const before = photos().length;
      const input = page.byId("worklog-photo-file");
      input.files = [new File([words], "photo.jpg", { type: "image/jpeg" })];
      input.dispatchEvent(pageEvent("change"));
      await until(() => photos().length > before);
      await page.settle();
      return photos().at(-1);
    },
  };
}

test("a photo picked again after its answer was lost keeps its key, and another photo, another entry, or the same photo once it's been answered gets its own", async () => {
  const { page, open, pick } = await logPage({ "POST /api/workshop-log/0123456789ad/photos": offline, "POST /api/notebook/0123456789ab/photos": offline });
  await open(3);
  const first = await pick("a board");
  assert.deepEqual([first?.path, page.text("worklog-sheet-status")], ["/api/workshop-log/0123456789ad/photos", "Couldn't reach the API."]);
  assert.match(first?.saveKey ?? "", /^[0-9a-f]{32}$/);
  assert.equal((await pick("a board"))?.saveKey, first?.saveKey, "the same photo again: the same save");
  assert.notEqual((await pick("another board"))?.saveKey, first?.saveKey);
  page.replies["POST /api/workshop-log/0123456789ad/photos"] = () => replied(502, { error: "Bad gateway" });
  assert.equal((await pick("a board"))?.saveKey, first?.saveKey, "an answer that isn't a yes doesn't say it wasn't kept");
  page.replies["POST /api/workshop-log/0123456789ad/photos"] = () => replied(201, { photo: "0123456789ad-0000000a" });
  assert.equal((await pick("a board"))?.saveKey, first?.saveKey);
  assert.equal(page.text("worklog-sheet-status"), "Photo added.");
  assert.notEqual((await pick("a board"))?.saveKey, first?.saveKey, "the same photo added on purpose once the first was answered is another");
  await page.back();
  await open(1);
  const other = await pick("another board");
  assert.equal(other?.path, "/api/notebook/0123456789ab/photos");
  assert.equal(page.asks.filter((one) => one.saveKey === other?.saveKey).length, 1);
});

test("a photo that goes with something new in the Log has a key of its own, and added from the entry's own sheet after its answer was lost it's the same one", async () => {
  const { page, photos, open, pick } = await logPage({ "POST /api/notebook": () => replied(201, { entry: { id: "0123456789ab" } }), "POST /api/notebook/0123456789ab/photos": offline });
  await page.click("notebook-new");
  await page.click(/** @type {PageElement} */ (page.byId("notebook-form").querySelector('input[name="notebook-kind"][value="board"]')));
  page.byId("notebook-title").value = "Blink board";
  page.byId("notebook-photos").files = ["front", "back"].map((words) => new File([words], "photo.jpg", { type: "image/jpeg" }));
  page.byId("notebook-form").dispatchEvent(pageEvent("submit"));
  await until(() => page.text("worklog-status").startsWith("Saved."));
  await page.settle();
  const [front, back, ...more] = photos().map((one) => one.saveKey);
  assert.deepEqual([more.length, front === back], [0, false]);
  assert.match(front ?? "", /^[0-9a-f]{32}$/);
  assert.match(page.text("worklog-status"), /^Saved\. 0 of 2 photos kept\. \(the API couldn't be reached\)/);
  await open(1);
  assert.equal((await pick("back"))?.saveKey, back);
  assert.equal((await pick("front"))?.saveKey, front);
});

test("a photo's save goes by its bytes and where it goes, and one that can't be read is a save of its own", async () => {
  const one = await photoSave("/a", new Blob(["x"]));
  assert.deepEqual([await photoSave("/a", new Blob(["x"])) === one, await photoSave("/b", new Blob(["x"])) === one, await photoSave("/a", new Blob(["y"])) === one], [true, false, false]);
  const unread = /** @type {any} */ ({ arrayBuffer: async () => Promise.reject(new Error("gone")) });
  assert.notEqual(await photoSave("/a", unread), await photoSave("/a", unread));
  const key = keyUntilSaved(one);
  assert.equal(keyUntilSaved(one), key);
  saveAnswered(one);
  assert.notEqual(keyUntilSaved(one), key);
});

async function drawerPage() {
  const part = { ...pageReplies()["/api/parts"].parts[0], count: 5 };
  const view = () => ({ parts: [{ ...part }], kinds: 1, missing: 0, most: 500 });
  /** @type {Set<string>} */
  const counted = new Set();
  /** @type {("counted" | "never" | "answered" | "held")[]} */
  const ways = [];
  /** @type {(() => void)[]} */
  const held = [];
  const page = await openPage({
    features: featuresOf("all"),
    replies: {
      ...pageReplies(),
      "/api/parts": view,
      [`POST /api/parts/${part.id}/count`]: async (/** @type {any} */ ask) => {
        const way = ways.shift() ?? "answered";
        if (way === "never") return offline;
        if (way === "held") await new Promise((done) => held.push(() => done(undefined)));
        if (!counted.has(ask.saveKey)) part.count += ask.body.by;
        counted.add(ask.saveKey);
        return way === "counted" ? offline : { part: { ...part }, view: view() };
      },
    },
  });
  await page.open("parts");
  const press = (/** @type {number} */ by) => page.byId("parts-list").querySelector(".parts-buttons").children[by < 0 ? 0 : 1].click();
  const shown = () => [page.byId("parts-list").querySelector(".parts-detail").textContent.split(" ")[0], page.text("parts-status")];
  const keys = () => page.asks.filter((one) => one.path.endsWith("/count")).map((one) => one.saveKey);
  return { page, part, ways, held, press, shown, keys, tap: async (/** @type {number} */ by) => (press(by), await page.settle()) };
}

test("+ pressed again after its answer was lost is the same press, whether or not the hub had counted it, and once it's answered the next is a new one", async () => {
  for (const way of /** @type {const} */ (["counted", "never"])) {
    const { part, ways, shown, keys, tap } = await drawerPage();
    ways.push(way);
    await tap(1);
    assert.deepEqual([shown(), part.count], [["5", "Couldn't reach the API."], way === "counted" ? 6 : 5]);
    await tap(1);
    assert.deepEqual([shown(), part.count, keys()[1] === keys()[0]], [["6", ""], 6, true], way);
    await tap(1);
    assert.deepEqual([shown(), part.count, new Set(keys()).size], [["7", ""], 7, 2], way);
    assert.match(keys()[0] ?? "", /^[0-9a-f]{32}$/);
  }
});

test("two quick taps are two, sent one after the other, and pressed again after both were lost they're those two", async () => {
  const { page, part, ways, held, press, shown, keys, tap } = await drawerPage();
  ways.push("held");
  press(1);
  press(1);
  await page.settle();
  assert.deepEqual([keys().length, part.count], [1, 5], "the second waits for the first");
  held[0]();
  await page.settle();
  assert.deepEqual([shown(), part.count, new Set(keys()).size], [["7", ""], 7, 2]);
  ways.push("counted", "never");
  press(1);
  press(1);
  await page.settle();
  assert.deepEqual([part.count, new Set(keys()).size], [8, 4]);
  press(1);
  press(1);
  await page.settle();
  assert.deepEqual([shown(), part.count, new Set(keys()).size], [["9", ""], 9, 4]);
  ways.push("counted");
  await tap(1);
  await tap(-1);
  assert.deepEqual([shown(), part.count], [["9", ""], 9], "a - after a lost + is its own press");
});

test("once the drawer's been read again the screen says what was counted, so a + after that is a new one, and one never answered is given up on after 10 seconds", async () => {
  const { page, part, ways, shown, keys, tap } = await drawerPage();
  ways.push("counted");
  await tap(1);
  await page.pass(6 * 60_000, 60_000);
  assert.deepEqual(shown(), ["6", ""]);
  await tap(1);
  assert.deepEqual([shown(), part.count, new Set(keys()).size], [["7", ""], 7, 2]);
  page.replies[`POST /api/parts/${part.id}/count`] = (/** @type {any} */ _ask, /** @type {AbortSignal} */ signal) => new Promise((_done, stop) => signal?.addEventListener("abort", () => stop(signal.reason)));
  await tap(1);
  await page.pass(10_000);
  assert.deepEqual(shown(), ["7", "Couldn't reach the API."]);
});

test("words shared again after their answer was lost keep their key, on the same page or a new one within 12 hours, and once they're kept the same words are a new share", async () => {
  const html = readFileSync(new URL("./share.html", import.meta.url), "utf8");
  /** @type {Map<string, string>} */
  const kept = new Map();
  const localStorage = { getItem: (/** @type {string} */ name) => kept.get(name) ?? null, setItem: (/** @type {string} */ name, /** @type {string} */ value) => void kept.set(name, value), removeItem: (/** @type {string} */ name) => void kept.delete(name) };
  const share = async (/** @type {string} */ text, /** @type {import("./page-rig.js").Reply} */ reply, /** @type {object} */ around = { localStorage }) => {
    const page = await openPage({ html, script: "share.js", search: `?text=${encodeURIComponent(text)}`, features: { shared: true }, replies: { "POST /api/shared": reply }, around: { ...around } });
    await page.settle();
    const keep = async () => {
      const sent = () => page.asks.filter((one) => one.method === "POST");
      const before = sent().length;
      await page.click("share-keep");
      await until(() => sent().length > before);
      await page.settle();
      return sent().at(-1)?.saveKey;
    };
    return { page, keep };
  };
  const good = () => replied(201, { item: {} });
  const first = await share("Red LEDs and a switch", offline);
  const key = await first.keep();
  assert.match(key ?? "", /^[0-9a-f]{32}$/);
  assert.match(first.page.text("share-message"), /^Couldn't reach the hub\. It may not have been kept: tap again,/, "its answer was lost, so it never says it wasn't kept");
  assert.equal(await first.keep(), key, "Keep pressed again");
  assert.ok(![...kept.values()].join("").includes("LEDs"), "the words themselves aren't left on the phone");
  const other = await (await share("Something else", offline)).keep();
  assert.notEqual(other, key);
  const second = await share("Red LEDs and a switch", good);
  assert.equal(await second.keep(), key, "shared again from the other app, as it says to");
  assert.equal(second.page.text("share-message"), "Kept. It's on the hub page under Shared things.");
  assert.notEqual(await (await share("Red LEDs and a switch", good)).keep(), key, "the same words once they were kept are a new share");
  const late = await share("Something else", good);
  assert.equal(await late.keep(), other);
  assert.equal(kept.size, 0, "nothing's left once it's all been answered");
  await (await share("Something else", offline)).keep();
  const [name, list] = [...kept.entries()][0];
  const held = JSON.parse(list);
  kept.set(name, JSON.stringify([{ ...held[0], at: held[0].at - 12 * 60 * 60_000 }]));
  assert.notEqual(await (await share("Something else", good)).keep(), held[0].key, "the same words another day are another share");
  const shut = { localStorage: { getItem: () => { throw new Error("shut"); }, setItem: () => { throw new Error("shut"); }, removeItem: () => { throw new Error("shut"); } } };
  const blocked = await share("Red LEDs", offline, shut);
  const only = await blocked.keep();
  assert.match(only ?? "", /^[0-9a-f]{32}$/);
  assert.equal(await blocked.keep(), only, "a browser that keeps nothing still has one key for the page");
});

test("a reminder pressed again after its answer was lost keeps its key, and one for another email, another time, or set again once it's answered is a new one", async () => {
  /** @type {(string | null)[]} */
  const keys = [];
  let there = false;
  const was = globalThis.fetch;
  globalThis.fetch = /** @type {typeof fetch} */ (async (_path, init) => {
    keys.push(new Headers(init?.headers).get("save-key"));
    if (!there) throw new TypeError("fetch failed");
    return new Response("{}");
  });
  try {
    const at = "2026-12-26T09:00:00.000Z";
    assert.equal(await plainReminder(at, "a-m1"), false);
    await plainReminder(at, "a-m2");
    await plainReminder("2026-12-27T09:00:00.000Z", "a-m1");
    there = true;
    assert.equal(await plainReminder(at, "a-m1"), true);
    await plainReminder(at, "a-m1");
  } finally {
    globalThis.fetch = was;
  }
  assert.match(keys[0] ?? "", /^[0-9a-f]{32}$/);
  assert.deepEqual([keys[3] === keys[0], new Set(keys).size], [true, 4]);
});

test("Remind me about a print, asked again after its answer was lost, keeps its key until it's set", async () => {
  const replies = pageReplies();
  const suggest = { startAt: "2026-12-15T06:30:00.000Z", startClock: "06:30", doneAt: "2026-12-15T08:01:00.000Z", doneClock: "08:01", why: "up", line: "Start at 06:30 and it's done at 08:01, when you're up" };
  const timing = { minutes: 91, doneAt: "2026-12-15T05:00:00.000Z", doneClock: "05:00", lands: "asleep", line: "Done about 05:00, while you're asleep", overnight: true, suggest, quiet: null };
  const idle = { ...replies["/api/printer"], can: { ...replies["/api/printer"].can, start: { state: "works", why: null } }, printer: { ...replies["/api/printer"].printer, state: "idle", word: "Idle" } };
  const page = await openPage({ features: { printer: true, reminders: true }, replies: { ...replies, "/api/printer": idle, "/api/printer/timing": timing, "POST /api/reminders": offline } });
  await page.open("workshop/print");
  const remind = async () => {
    page.byId("printer-files").querySelector(".printer-plate-print")?.click();
    await page.settle();
    page.byId("printer-timing-remind").onclick();
    await page.settle();
    return page.asks.findLast((one) => one.method === "POST" && one.path === "/api/reminders")?.saveKey;
  };
  const first = await remind();
  assert.match(first ?? "", /^[0-9a-f]{32}$/);
  assert.equal(page.text("printer-status"), "Couldn't reach the API.");
  page.replies["POST /api/reminders"] = { id: "0000000a" };
  assert.equal(await remind(), first);
  assert.match(page.text("printer-status"), /^I'll remind you at 06:30\./);
  assert.notEqual(await remind(), first);
});

test("the share page comes to an end when the hub never answers, opening or keeping, and can be tapped again", async () => {
  const html = readFileSync(new URL("./share.html", import.meta.url), "utf8");
  const hangs = (/** @type {unknown} */ _ask, /** @type {AbortSignal | null | undefined} */ signal) => new Promise((_done, refuse) => signal?.addEventListener("abort", () => refuse(signal.reason)));
  const around = { localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} } };
  const shut = await openPage({ html, script: "share.js", search: "?text=Red%20LEDs", replies: { "/api/system/features": hangs }, around });
  await shut.settle();
  const opening = shut.text("share-message");
  await shut.pass(saveWaitMs);
  assert.notEqual(shut.text("share-message"), opening);
  assert.match(shut.text("share-message"), /[Cc]ouldn't/);
  const page = await openPage({ html, script: "share.js", search: "?text=Red%20LEDs", features: { shared: true }, replies: { "POST /api/shared": hangs }, around });
  await page.settle();
  await page.click("share-keep");
  await until(() => page.asks.some((one) => one.method === "POST"));
  await page.pass(saveWaitMs);
  assert.match(page.text("share-message"), /^Couldn't reach the hub\. It may not have been kept: tap again,/);
  assert.equal(page.byId("share-keep").disabled, false);
});

test("a photo for the Log that's never answered is given up on after a minute, and one picked for the next thing while it's going stays picked", async () => {
  const hangs = (/** @type {unknown} */ _ask, /** @type {AbortSignal | null | undefined} */ signal) => new Promise((_done, refuse) => signal?.addEventListener("abort", () => refuse(signal.reason)));
  const { page, photos, open, pick } = await logPage({ "POST /api/notebook": () => replied(201, { entry: { id: "0123456789ab" } }), "POST /api/notebook/0123456789ab/photos": hangs });
  await page.click("notebook-new");
  await page.click(/** @type {PageElement} */ (page.byId("notebook-form").querySelector('input[name="notebook-kind"][value="board"]')));
  page.byId("notebook-title").value = "Blink board";
  /** @type {any} */ (page.byId("notebook-brain")).checked = false;
  page.byId("notebook-photos").files = [new File(["front"], "photo.jpg", { type: "image/jpeg" })];
  page.byId("notebook-form").dispatchEvent(pageEvent("submit"));
  await until(() => photos().length === 1);
  const next = [new File(["next"], "photo.jpg", { type: "image/jpeg" })];
  page.byId("notebook-photos").files = next;
  await page.pass(saveWaitMs * 2);
  assert.equal(page.text("worklog-status"), "", "a photo's bigger, so it has longer");
  await page.pass(saveWaitMs + 1_000);
  assert.equal(page.text("worklog-status"), "Saved. 0 of 1 photo kept. (the API couldn't be reached)");
  assert.deepEqual([page.byId("notebook-photos").files, page.byId("notebook-sheet").open], [next, true]);
  await page.back();
  page.replies["POST /api/workshop-log/0123456789ab/photos"] = hangs;
  await open(1);
  await pick("front");
  await page.pass(saveWaitMs * 2);
  assert.equal(page.text("worklog-sheet-status"), "Adding the photo…", "one added from its own sheet has as long");
  await page.pass(saveWaitMs + 1_000);
  assert.equal(page.text("worklog-sheet-status"), "Couldn't reach the API.");
});
