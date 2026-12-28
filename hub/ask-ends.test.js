// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { endOf, readMostMs, sendMostMs } from "./ask-ends.js";
import { featuresOf, pageReplies } from "./page-replies.js";
import { offline, openPage, replied, silent } from "./page-rig.js";

const opening = ["/api/health", "/api/system/features", "/api/mode", "/api/lockdown"];

function silentHub() {
  const replies = pageReplies();
  return Object.fromEntries(Object.entries(replies).map(([path, reply]) => [path, opening.includes(path) ? reply : silent]));
}

/**
 * @param {Awaited<ReturnType<typeof openPage>>} page
 * @returns {string[]}
 */
function stillLoading(page) {
  return page.page.querySelectorAll("p, li, span").filter((one) => /^(Loading|Checking)\b/.test(one.textContent.trim()) && one.children.length === 0 && page.shown(one)).map((one) => one.textContent);
}

test("a read of the hub's ends by itself, a save is given longer, and one with an end of its own or a file to send is left alone", () => {
  assert.deepEqual([endOf("/api/bins", undefined), endOf("/api/bins", { cache: "no-store" }), endOf("/api/lists", { method: "POST", body: "{}" }), endOf("/api/lists/x", { method: "DELETE" })], [readMostMs, readMostMs, sendMostMs, sendMostMs]);
  assert.equal(endOf("/api/talk", { method: "POST", body: new ArrayBuffer(4) }), sendMostMs);
  assert.deepEqual([endOf("/api/bins", { signal: new AbortController().signal }), endOf("/api/model-library", { method: "POST", body: new Blob(["x"]) }), endOf("app.js", undefined), endOf(new URL("https://hub.home/api/bins"), undefined)], [null, null, null, null]);
});

test("a hub that takes the connection and never answers: every tile and card stops saying it's loading, says it couldn't be read, and comes right by itself", async () => {
  const good = pageReplies();
  const page = await openPage({ features: featuresOf("all"), replies: silentHub() });
  assert.ok(stillLoading(page).length >= 6, "Home's tiles are waiting");
  await page.pass(readMostMs + 1_000);
  assert.deepEqual(stillLoading(page), [], "Home");
  assert.ok(page.page.querySelectorAll(".tile").some((one) => one.textContent.includes("Couldn't read the hub")));
  /** @type {string[]} */
  const stuck = [];
  await page.tour(async (where) => {
    let still = stillLoading(page);
    for (let looked = 0; still.length > 0 && looked < 14; looked++) {
      await page.pass(5_000);
      const now = stillLoading(page);
      still = still.filter((text) => now.includes(text));
    }
    for (const text of still) stuck.push(`${where}: ${text}`);
  });
  assert.deepEqual(stuck, []);
  Object.assign(page.replies, good);
  await page.open("lists/reminders");
  await page.pass(61_000);
  assert.doesNotMatch(page.text("reminders-status"), /Couldn't/);
});

test("the same card is never read twice at once, so a slow read that fails is said and not hidden by the next one", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/lights": silent } });
  await page.open("room/lights");
  page.forget();
  await page.pass(readMostMs - 1_000);
  assert.equal(page.asked("/api/lights"), 0, "the first is still out");
  await page.pass(5_000);
  assert.match(page.text("lights-load"), /Couldn't reach the API/);
  assert.ok(page.byId("lights-card").querySelector(".try-again") !== null);
});

test("a page that has nothing to show yet says it's loading, and stops as its answer lands, is refused or never comes", async () => {
  const good = pageReplies();
  for (const [where, card, path] of [["calendar", "calendar-card", "/api/calendar"], ["calendar/email", "mail-card", "/api/mail"], ["weather", "here-card", "/api/forecast/here"], ["lists/countdowns", "countdowns-card", "/api/countdowns"], ["day/play", "playtime-card", "/api/playtime"], ["privacy", "privacy", "/api/privacy"]]) {
    const lines = (/** @type {Awaited<ReturnType<typeof openPage>>} */ page) => page.page.querySelectorAll(".card-loading").filter((one) => page.shown(one)).map((one) => one.textContent);
    /** @type {(reply: unknown) => void} */
    let answer = () => {};
    const waits = { [path]: () => new Promise((done) => (answer = done)) };
    const page = await openPage({ features: featuresOf("all"), hash: `#${where}`, replies: { ...good, "/api/email": () => replied(404, { error: "off" }), ...waits } });
    await page.pass(100);
    assert.deepEqual([where, lines(page)], [where, ["Loading..."]]);
    answer(typeof good[path] === "function" ? replied(200, {}) : good[path]);
    await page.settle();
    assert.deepEqual([where, lines(page)], [where, []]);
    assert.equal(page.shown(card), true, where);
  }
  const off = await openPage({ features: featuresOf("all"), hash: "#weather", replies: { ...good, "/api/forecast/here": silent } });
  assert.equal(off.page.querySelectorAll("#page-weather .card-loading").length, 1);
  await off.pass(6_000);
  assert.equal(off.page.querySelectorAll("#page-weather .card-loading").length, 0);
  assert.equal(off.page.querySelectorAll("#page-home .card-loading").length, 0, "Home is as it was");
});

test("one missed read of the projects as the app opens never takes Code away: it's there with Try again, and only the hub saying it's off does", async () => {
  const good = pageReplies();
  const codes = (/** @type {Awaited<ReturnType<typeof openPage>>} */ page) => page.page.querySelectorAll("#segments-projects .segment").some((one) => one.textContent === "Code");
  const missed = await openPage({ features: featuresOf("all"), hash: "#projects/list", replies: { ...good, "/api/projects": offline } });
  await missed.pass(1_000);
  assert.deepEqual([codes(missed), missed.view.location.hash, missed.text("projects-status")], [true, "#projects/list", "Couldn't reach the API."]);
  const off = await openPage({ features: featuresOf("all"), replies: { ...good, "/api/projects": () => replied(404, { error: "switched off" }) } });
  await off.open("projects");
  assert.equal(codes(off), false);
});
