// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { pageEvent } from "./page-dom.js";
import { featuresOf, pageReplies } from "./page-replies.js";
import { offline, openPage, replied } from "./page-rig.js";
import { noSizesWords, notASizeWords, readSizes, sizeOf, sizesDamagedWords, sizesFirst, sizeTyped } from "./parts-sizes.js";

const box = { id: "0000000a", name: "Battery box", says: "73 by 62 by 21 mm" };
const mug = { id: "0000000c", name: "Mug", says: "80 mm wide" };

/**
 * @param {Record<string, unknown>} [more]
 */
async function drawer(more = {}) {
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), ...more } });
  await page.open("parts");
  return page;
}

/**
 * @param {Awaited<ReturnType<typeof drawer>>} page
 * @param {string} words
 */
async function type(page, words) {
  page.byId("parts-size-text").value = words;
  page.byId("parts-size-form").dispatchEvent(pageEvent("submit"));
  await page.settle();
}

const said = (/** @type {Awaited<ReturnType<typeof drawer>>} */ page) => page.asks.filter((one) => one.path === "/api/parts/sizes/say").at(-1)?.body;

test("the hub's sizes are taken, and anything odd in them is refused whole", () => {
  assert.deepEqual(readSizes([{ ...box, long: 73 }]), [box]);
  assert.deepEqual(readSizes([]), []);
  for (const bad of [undefined, {}, [null], [{ ...box, id: "../x" }], [{ ...box, name: "" }], [{ ...box, says: 5 }], [{ ...box, name: "x".repeat(41) }]]) assert.equal(readSizes(bad), null);
  assert.equal(sizeOf([box], "battery BOX"), box);
  assert.deepEqual([sizeTyped("Mug", null), sizeTyped("Battery box", box)], ["Mug: ", "Battery box: 73 by 62 by 21 mm"]);
});

test("the drawer shows each measured thing, and a part with a size says it on its own line", async () => {
  const page = await drawer();
  assert.equal(page.byId("parts-sizes").hidden, false);
  assert.deepEqual(page.byId("parts-sizes-list").querySelectorAll(".parts-name").map((/** @type {{ textContent: string }} */ one) => one.textContent), ["Battery box", "ESP32 board"]);
  assert.ok(page.byId("parts-list").textContent.includes("2 · 55 mm long and 28 mm wide"));
  const { sizes: _, ...older } = pageReplies()["/api/parts"];
  const before = await drawer({ "/api/parts": older });
  assert.equal(before.byId("parts-sizes").hidden, true, "an older hub has no sizes to show");
});

test("nothing saved yet says what it's for, and a file that can't be read says so and takes nothing", async () => {
  const view = pageReplies()["/api/parts"];
  const empty = await drawer({ "/api/parts": { ...view, sizes: [] } });
  assert.equal(empty.byId("parts-sizes-note").textContent, noSizesWords);
  const damaged = await drawer({ "/api/parts": { ...view, sizes: [], sizesDamaged: true } });
  assert.equal(damaged.byId("parts-sizes-note").textContent, sizesDamagedWords);
  assert.equal(damaged.byId("parts-size-form").hidden, true);
});

test("a long list shows the first few until See all is tapped", async () => {
  const sizes = Array.from({ length: sizesFirst + 3 }, (_, index) => ({ ...mug, id: index.toString(16).padStart(8, "0"), name: `Thing ${index}` }));
  const page = await drawer({ "/api/parts": { ...pageReplies()["/api/parts"], sizes } });
  assert.equal(page.byId("parts-sizes-list").querySelectorAll("li").length, sizesFirst);
  await page.click("parts-sizes-all");
  assert.equal(page.byId("parts-sizes-list").querySelectorAll("li").length, sizes.length);
});

test("one line saves a thing, the box empties, and words that aren't a size stay there to be put right", async () => {
  const page = await drawer({ "POST /api/parts/sizes/say": { did: "saved", says: "Saved: Mug, 80 mm wide.", size: mug, sizes: [box, mug] } });
  await type(page, "Mug 8 cm wide");
  assert.deepEqual(said(page), { request: "Mug 8 cm wide" });
  assert.deepEqual([page.byId("parts-size-status").textContent, page.byId("parts-size-text").value], ["Saved: Mug, 80 mm wide.", ""]);
  assert.ok(page.byId("parts-sizes-list").textContent.includes("80 mm wide"));
  const odd = await drawer({ "POST /api/parts/sizes/say": { did: "unknown", sizes: [box] } });
  await type(odd, "the blue one");
  assert.deepEqual([odd.byId("parts-size-status").textContent, odd.byId("parts-size-text").value], [notASizeWords, "the blue one"]);
});

test("Change puts the thing in the box and replaces its whole size, and a different name typed there doesn't", async () => {
  const page = await drawer({ "POST /api/parts/sizes/say": { did: "saved", says: "Saved.", size: box, sizes: [box] } });
  const change = () => page.byId("parts-sizes-list").querySelectorAll("button")[0];
  await page.click(change());
  assert.equal(page.byId("parts-size-text").value, "Battery box: 73 by 62 by 21 mm");
  await type(page, "Battery box: 70 mm long");
  assert.deepEqual(said(page), { request: "Battery box: 70 mm long", whole: true });
  await page.click(change());
  await type(page, "Mug 8 cm wide");
  assert.deepEqual(said(page), { request: "Mug 8 cm wide" });
});

test("a part's sheet has its size, which opens it in the box", async () => {
  const page = await drawer();
  await page.click(page.byId("parts-list").querySelectorAll("button")[2]);
  assert.equal(page.byId("parts-size-go").textContent, "Its size: 55 mm long and 28 mm wide");
  await page.click("parts-size-go");
  assert.equal(page.byId("parts-sheet").open, false);
  assert.equal(page.byId("parts-size-text").value, "ESP32 board: 55 mm long and 28 mm wide");
  await page.click("parts-new");
  assert.equal(page.byId("parts-size-go").hidden, true, "a part that isn't in the drawer yet has no size to add");
});

test("Forget asks first, then takes it off, and a hub that can't be reached or refuses says so and keeps it", async () => {
  const page = await drawer({ "DELETE /api/parts/sizes/0000000a": { sizes: [] } });
  const forget = () => page.byId("parts-sizes-list").querySelectorAll("button")[1];
  for (const sure of [false, true]) {
    Object.defineProperty(globalThis, "confirm", { value: () => sure, configurable: true, writable: true });
    await page.click(forget());
    assert.equal(page.asked("/api/parts/sizes/0000000a", "DELETE"), sure ? 1 : 0);
  }
  assert.equal(page.byId("parts-size-status").textContent, "Forgotten: Battery box, which was 73 by 62 by 21 mm.");
  assert.equal(page.byId("parts-sizes-note").textContent, noSizesWords);
  const down = await drawer({ "POST /api/parts/sizes/say": offline });
  await type(down, "Mug 8 cm wide");
  assert.deepEqual([down.byId("parts-size-status").textContent, down.byId("parts-size-text").value], ["Couldn't reach the API.", "Mug 8 cm wide"]);
  const full = await drawer({ "POST /api/parts/sizes/say": replied(409, { error: "The hub holds 300 sizes at most: forget one first" }) });
  await type(full, "Mug 8 cm wide");
  assert.match(full.byId("parts-size-status").textContent, /300 sizes at most/);
});
