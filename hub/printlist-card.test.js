// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { saveWaitMs } from "./half-typed.js";
import { iconNames } from "./icons.js";
import { pageEvent } from "./page-dom.js";
import { pageReplies } from "./page-replies.js";
import { offline, openPage, replied } from "./page-rig.js";
import { isPrintItem, isPrintListReply, printAsk, printCount, printEmptyWords, printOrder, printSmall } from "./printlist-card.js";
import { cardOn, guestCards, pages, tiles } from "./sections.js";

const list = /** @type {import("./printlist-card.js").PrintListReply} */ (pageReplies()["/api/print-list"]);
const [hook, clips, stand] = list.items;
const hostile = '<img src=x onerror="alert(1)">';
const source = readFileSync(new URL("./printlist-card.js", import.meta.url), "utf8");

/**
 * @param {Record<string, unknown>} [more]
 */
async function workshop(more = {}) {
  const page = await openPage({ features: {}, replies: { ...pageReplies(), ...more } });
  await page.open("workshop/print");
  return page;
}

/**
 * @param {Awaited<ReturnType<typeof workshop>>} page
 * @returns {string[]}
 */
function rows(page) {
  return page.byId("printlist-rows").querySelectorAll("li").map((/** @type {any} */ one) => one.querySelector(".printlist-what").textContent);
}

test("the hub's reply is taken as it is, and anything odd in it is refused whole", () => {
  assert.ok(isPrintListReply(list));
  assert.ok(isPrintListReply({ items: [], guest: true }));
  for (const bad of [null, {}, { items: {} }, { items: [], guest: "yes" }, { items: [hook, hook] }, { items: [{ ...hook, id: "nope" }] }, { items: [{ ...hook, text: "" }] }, { items: [{ ...hook, text: "x".repeat(81) }] }, { items: [{ ...hook, note: 4 }] }, { items: [{ ...hook, done: "then" }] }, { items: [{ ...hook, done: true }] }, { items: [{ ...hook, model: { id: "Not Ok", title: "x" } }] }, { items: [{ ...hook, model: { id: "ok", title: "" } }] }, { items: [{ ...hook, model: "ok" }] }, { items: Array.from({ length: 101 }, () => hook) }]) assert.equal(isPrintListReply(bad), false, JSON.stringify(bad)?.slice(0, 90));
  assert.equal(isPrintItem({ ...hook, model: undefined }), false);
});

test("what's typed is tidied and capped before it's sent, the count says what's left and made, and made things go last", () => {
  assert.deepEqual(printAsk("  a hook   for the hallway "), { text: "a hook for the hallway" });
  assert.equal(printAsk("   "), "Type what to print.");
  assert.equal(printAsk("x".repeat(81)), "Keep it to 80 characters.");
  assert.deepEqual([printCount([]), printCount([hook]), printCount(list.items), printCount([stand])], ["", "1 to print", "2 to print, 1 made", "Nothing left to print, 1 made"]);
  assert.deepEqual(printOrder([stand, hook, clips]).map((one) => one.id), [hook.id, clips.id, stand.id]);
  assert.deepEqual([printSmall(hook), printSmall(clips), printSmall({ ...hook, note: null })], ["the wide one", "Model: Cable clip v3", ""]);
  assert.match(printSmall(stand), /^Made \d{1,2} [A-Z][a-z]{2}$/);
});

test("Workshop is a place of its own, never a tile on Home, and To print is the first card on its Print tab, there with nothing switched on", () => {
  const page = pages.find((one) => one.id === "workshop");
  assert.deepEqual([page?.tab, page?.place, page?.name, page?.views[1].id, page?.views[1].cards[0], page?.file], ["workshop", "tab", "Workshop", "print", "printlist-card", undefined]);
  assert.ok(iconNames.includes(page?.icon ?? ""));
  for (const name of ["printer", "cube", "bulb", "door", "thermometer", "spool", "wrench"]) assert.ok(iconNames.includes(name), name);
  assert.ok(!tiles.some((tile) => tile.page === "workshop" || tile.cards.includes("printlist-card")));
  assert.equal(cardOn("printlist-card", {}), true);
  assert.ok(guestCards.includes("printlist-card"));
});

test("the page shows what's to print as plain text, with its note, its model and when it was made", async () => {
  const page = await workshop({ "/api/print-list": { ...list, items: [{ ...hook, text: hostile, note: hostile }, { ...clips, model: { id: "cable-clip-3", title: hostile } }, stand] } });
  assert.equal(page.shown("printlist-card"), true);
  assert.equal(page.text("printlist-heading"), "To print");
  assert.equal(page.text("printlist-count"), "2 to print, 1 made");
  assert.deepEqual(rows(page), [hostile, "Cable clips", "Phone stand"]);
  const items = page.byId("printlist-rows").querySelectorAll("li");
  assert.deepEqual(items.map((/** @type {any} */ one) => one.querySelectorAll("*").filter((/** @type {any} */ each) => !["BUTTON", "SPAN"].includes(each.tagName)).length), [0, 0, 0], "nothing typed becomes an element");
  assert.deepEqual(items.map((/** @type {any} */ one) => one.querySelector(".printlist-more")?.textContent ?? null), [hostile, `Model: ${hostile}`, items[2].querySelector(".printlist-more").textContent]);
  assert.deepEqual(items.map((/** @type {any} */ one) => one.className), ["lists-row", "lists-row", "lists-row printlist-made"]);
  assert.deepEqual(items[0].querySelectorAll("button").map((/** @type {any} */ one) => one.getAttribute("aria-label")), [`Tick ${hostile} as made`, `Remove ${hostile}`]);
  assert.equal(items[2].querySelector("button").getAttribute("aria-label"), "Put Phone stand back to print");
  assert.deepEqual([page.shown("printlist-empty"), page.shown("printlist-guest"), page.shown("printlist-form")], [false, false, true]);
  assert.doesNotMatch(source, /innerHTML|insertAdjacentHTML|outerHTML/);
});

test("adding sends only the words, ticking and putting back send done, removing deletes, and each reads the list again", async () => {
  /** @type {{ method: string, path: string, body: unknown }[]} */
  const sent = [];
  let items = [...list.items];
  const page = await workshop({
    "/api/print-list": () => replied(200, { ...list, items }),
    "POST /api/print-list": (/** @type {any} */ ask) => {
      sent.push({ method: "POST", path: "/api/print-list", body: ask.body });
      items = [...items, { id: "0000000d", text: ask.body.text, at: hook.at, note: null, done: null, model: null }];
      return replied(201, { item: items.at(-1), items: items.length, again: false });
    },
    [`POST /api/print-list/${hook.id}/done`]: (/** @type {any} */ ask) => {
      sent.push({ method: "POST", path: "done", body: ask.body });
      items = items.map((one) => (one.id === hook.id ? { ...one, done: ask.body.done ? stand.done : null } : one));
      return replied(200, { item: items[0] });
    },
    [`DELETE /api/print-list/${clips.id}`]: () => {
      sent.push({ method: "DELETE", path: clips.id, body: null });
      items = items.filter((one) => one.id !== clips.id);
      return replied(200, { removed: true });
    },
  });
  page.byId("printlist-text").value = "  a  vase ";
  page.byId("printlist-form").dispatchEvent(pageEvent("submit"));
  await page.settle();
  assert.deepEqual(sent, [{ method: "POST", path: "/api/print-list", body: { text: "a vase" } }]);
  assert.deepEqual([page.text("printlist-status"), page.byId("printlist-text").value, rows(page)], ["Added.", "", ["A hook for the hallway", "Cable clips", "a vase", "Phone stand"]]);
  page.byId("printlist-rows").querySelectorAll("li")[0].querySelector("button").click();
  await page.settle();
  assert.deepEqual([sent[1], page.text("printlist-status"), rows(page)], [{ method: "POST", path: "done", body: { done: true } }, "Ticked as made.", ["Cable clips", "a vase", "A hook for the hallway", "Phone stand"]]);
  page.byId("printlist-rows").querySelectorAll("li")[2].querySelector("button").click();
  await page.settle();
  assert.deepEqual([sent[2], page.text("printlist-status"), rows(page)[0]], [{ method: "POST", path: "done", body: { done: false } }, "Back on the list.", "A hook for the hallway"]);
  page.byId("printlist-rows").querySelectorAll("li")[1].querySelectorAll("button")[1].click();
  await page.settle();
  assert.deepEqual([sent[3], page.text("printlist-status"), rows(page)], [{ method: "DELETE", path: clips.id, body: null }, "Removed.", ["A hook for the hallway", "a vase", "Phone stand"]]);
  page.byId("printlist-text").value = "   ";
  page.byId("printlist-form").dispatchEvent(pageEvent("submit"));
  await page.settle();
  assert.deepEqual([sent.length, page.text("printlist-status")], [4, "Type what to print."]);
});

test("the cross on the print list asks first, by name, and a no leaves the thing where it was", async () => {
  const page = await workshop({ [`DELETE /api/print-list/${hook.id}`]: () => replied(200, { removed: true }) });
  const cross = () => page.byId("printlist-rows").querySelectorAll("li")[0].querySelector(".printlist-remove");
  page.view.confirms = false;
  cross().click();
  await page.settle();
  assert.deepEqual(page.view.confirmed, ["Take A hook for the hallway off the print list? It can't be put back."]);
  assert.deepEqual([page.asks.filter((one) => one.method === "DELETE").length, rows(page)[0], cross().disabled], [0, "A hook for the hallway", false]);
  page.view.confirms = true;
  cross().click();
  await page.settle();
  assert.deepEqual(page.asks.filter((one) => one.method === "DELETE").map((one) => one.path), [`/api/print-list/${hook.id}`]);
});

test("an empty list says so, a refused change says why in the hub's words, and guest mode hides the list and the box", async () => {
  const empty = await workshop({ "/api/print-list": { ...list, items: [] }, "POST /api/print-list": () => replied(409, { error: "The print list is full" }) });
  assert.deepEqual([empty.shown("printlist-empty"), empty.text("printlist-empty"), empty.text("printlist-count"), rows(empty)], [true, printEmptyWords, "", []]);
  empty.byId("printlist-text").value = "one more";
  empty.byId("printlist-form").dispatchEvent(pageEvent("submit"));
  await empty.settle();
  assert.deepEqual([empty.text("printlist-status"), empty.byId("printlist-text").value], ["Couldn't add it: The print list is full.", "one more"]);
  const guest = await workshop({ "/api/print-list": { ...list, items: [], guest: true } });
  assert.deepEqual([guest.shown("printlist-guest"), guest.shown("printlist-form"), guest.shown("printlist-empty"), rows(guest)], [true, false, false, []]);
});

test("a list that can't be read says so with Try again, keeps the page's tile, and reads when it's back", async () => {
  for (const [reply, words] of /** @type {const} */ ([[offline, "Couldn't reach the API."], [() => replied(500, { error: "The print list couldn't be read just now, so nothing was changed" }), "Couldn't load the print list: The print list couldn't be read just now, so nothing was changed."], [() => replied(200, { items: [{ id: "x" }] }), "Couldn't read the API's reply."]])) {
    const page = await workshop({ "/api/print-list": reply });
    assert.equal(page.shown("printlist-card"), true);
    assert.equal(page.text("printlist-status"), words);
    const again = page.byId("printlist-card").querySelector(".try-again");
    assert.ok(again !== null, "Try again is offered");
    page.replies["/api/print-list"] = list;
    again.click();
    await page.settle();
    assert.deepEqual([page.text("printlist-status"), rows(page).length, page.byId("printlist-card").querySelector(".try-again")], ["", 3, null]);
  }
});

test("adding, ticking and removing each end if the hub never answers, and what's typed since for the next one stays", async () => {
  const hangs = (/** @type {unknown} */ _ask, /** @type {AbortSignal | null | undefined} */ signal) => new Promise((_done, refuse) => signal?.addEventListener("abort", () => refuse(signal.reason)));
  const { items } = pageReplies()["/api/print-list"];
  const page = await openPage({ features: {}, replies: { ...pageReplies(), "POST /api/print-list": hangs, [`POST /api/print-list/${items[0].id}/done`]: hangs, [`DELETE /api/print-list/${items[0].id}`]: hangs } });
  await page.open("workshop/print");
  const add = async (/** @type {string} */ words) => {
    page.byId("printlist-text").value = words;
    page.byId("printlist-form").dispatchEvent(pageEvent("submit"));
    await page.settle();
  };
  await add("A hook");
  await page.pass(saveWaitMs);
  assert.deepEqual([page.text("printlist-status"), page.byId("printlist-add").disabled, page.byId("printlist-text").value], ["Couldn't reach the API.", false, "A hook"]);
  const buttons = () => page.byId("printlist-rows").children[0].querySelectorAll("button");
  for (const at of [0, buttons().length - 1]) {
    page.byId("printlist-status").textContent = "";
    const button = buttons()[at];
    await page.click(button);
    assert.equal(button.disabled, true);
    await page.pass(saveWaitMs);
    assert.equal(page.text("printlist-status"), "Couldn't reach the API.");
  }
  /** @type {(response: Response) => void} */
  let answer = () => {};
  page.replies["POST /api/print-list"] = () => new Promise((done) => (answer = done));
  await add("A hook");
  page.byId("printlist-text").value = "A shelf bracket";
  answer(replied(201, { item: items[0] }));
  await page.settle();
  assert.deepEqual([page.byId("printlist-text").value, page.text("printlist-status")], ["A shelf bracket", "Added."]);
});

test("a tick or a cross that's lost with the signal can be pressed again", async () => {
  const page = await workshop({ [`POST /api/print-list/${hook.id}/done`]: offline, [`DELETE /api/print-list/${hook.id}`]: offline });
  page.replies["/api/print-list"] = offline;
  const buttons = page.byId("printlist-rows").children[0].querySelectorAll("button");
  for (const button of [buttons[0], buttons[buttons.length - 1]]) {
    button.click();
    assert.equal(button.disabled, true);
    await page.settle();
    assert.deepEqual([page.text("printlist-status"), button.disabled], ["Couldn't reach the API.", false]);
  }
});
