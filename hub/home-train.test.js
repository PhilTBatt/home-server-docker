// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { homeTrainWords, isHomeRide } from "./home-train.js";
import { pageReplies } from "./page-replies.js";
import { offline, openPage, replied } from "./page-rig.js";

const train = { leaves: "17:14", expected: "17:14", late: 0, delayed: false, cancelled: false, bus: false, platform: "3", platformWas: null, leaveBy: null, getsIn: "17:52", minutes: 38 };
const late = { ...train, leaves: "17:29", expected: "17:36", late: 7, platform: null, getsIn: null };
const at = 17 * 60 + 10;

test("each train home says how it's running, where from and when it gets in", () => {
  assert.equal(homeTrainWords(train, at), "On time, platform 3, gets in 17:52");
  assert.equal(homeTrainWords(train, at + 6), "Just left, platform 3, gets in 17:52");
  assert.equal(homeTrainWords(late, at), "Expected 17:36");
  assert.equal(homeTrainWords(late, at + 25), "Expected 17:36", "a late one hasn't left till its new time");
  assert.equal(homeTrainWords({ ...late, late: null, expected: null }, at), "No live time");
  assert.equal(homeTrainWords({ ...late, delayed: true, expected: null, bus: true }, at), "Delayed, replacement bus");
  assert.equal(homeTrainWords({ ...train, leaves: "00:05", expected: "00:05" }, 23 * 60 + 55), "On time, platform 3, gets in 17:52", "after midnight is still to come");
});

test("only the hub's own shape is drawn", () => {
  assert.equal(isHomeRide({ trains: [train], on: null }), true);
  for (const odd of [null, [], { trains: null, on: null }, { trains: [{ ...train, leaves: "soon" }], on: null }, { trains: [], on: 4 }, { trains: [null], on: null }]) assert.equal(isHomeRide(odd), false);
});

/**
 * @param {unknown} home
 */
async function travel(home) {
  const page = await openPage({ features: { trains: true }, replies: { ...pageReplies(), "/api/trains/home": home } });
  await page.open("travel");
  await page.settle();
  return page;
}

/** @param {Awaited<ReturnType<typeof openPage>>} page */
const buttons = (page) => page.byId("train-home-list").querySelectorAll("button");

test("one tap on a train home sets it, and the same button takes it back", async () => {
  let on = /** @type {string | null} */ (null);
  const sent = /** @type {unknown[]} */ ([]);
  const page = await travel((/** @type {any} */ asked) => {
    if (asked?.method === "POST") sent.push((on = asked.body.leaves));
    return replied(200, { trains: [train, late], on });
  });
  assert.equal(page.shown("train-home"), true);
  assert.deepEqual(buttons(page).map((/** @type {any} */ one) => one.getAttribute("aria-label")), ["I\u2019m on the 17:14", "I\u2019m on the 17:29"]);
  buttons(page)[1].click();
  await page.settle();
  assert.deepEqual([sent, buttons(page).map((/** @type {any} */ one) => one.textContent)], [["17:29"], ["I\u2019m on this", "Not on it"]]);
  assert.match(page.byId("train-home-say").textContent, /on the 17:29/);
  buttons(page)[1].click();
  await page.settle();
  assert.deepEqual([sent, on], [["17:29", null], null]);
});

test("a tap that didn't take says so, and the buttons can be pressed again", async () => {
  const page = await travel((/** @type {any} */ asked) => (asked?.method === "POST" ? replied(409, { error: "gone" }) : replied(200, { trains: [train], on: null })));
  buttons(page)[0].click();
  await page.settle();
  assert.match(page.byId("train-home-note").textContent, /gone from the board/);
  assert.equal(buttons(page)[0].disabled, false);
});

test("a tap with no signal says so where he can see it, and a refresh during a tap leaves nothing stuck", async () => {
  let answer = /** @type {(reply: unknown) => void} */ (() => {});
  let how = "lost";
  const page = await travel((/** @type {any} */ asked) => (asked?.method !== "POST" ? replied(200, { trains: [train], on: null }) : how === "lost" ? offline : new Promise((done) => (answer = done))));
  buttons(page)[0].click();
  await page.settle();
  assert.deepEqual([page.shown("train-home-note"), page.byId("train-home-note").textContent, buttons(page)[0].disabled], [true, "Couldn\u2019t reach the hub, so that isn\u2019t set.", false]);
  how = "slow";
  buttons(page)[0].click();
  await page.pass(3 * 60_000, 60_000);
  answer(replied(500, { error: "broke" }));
  await page.settle();
  assert.deepEqual([page.byId("train-home-note").textContent, buttons(page)[0].disabled], ["Couldn\u2019t set that: the hub replied 500.", false]);
});

test("with no trains home, or with them switched off, there's nothing there", async () => {
  assert.equal((await travel({ trains: [], on: null })).shown("train-home"), false);
  assert.equal((await travel(replied(404, { error: "off" }))).shown("train-home"), false);
});

test("guests arriving take his trains home off the page at once, and Home never asks for them", async () => {
  let mode = "normal";
  let guest = false;
  const page = await openPage({ features: { trains: true, modes: true }, replies: { ...pageReplies(), "/api/mode": () => replied(200, { mode, since: "2026-12-14T08:00:00.000Z", until: null, by: "phone", held: 0, spotify: false }), "/api/trains/home": () => replied(200, guest ? { trains: [], on: null } : { trains: [train], on: "17:14" }) } });
  await page.settle();
  assert.equal(page.asked("/api/trains/home"), 0);
  await page.open("travel");
  await page.settle();
  assert.equal(page.shown("train-home"), true);
  mode = "guest";
  guest = true;
  await page.pass(60_000, 10_000);
  await page.settle();
  assert.deepEqual([page.shown("train-home"), page.byId("train-home-list").children.length], [false, 0]);
});
