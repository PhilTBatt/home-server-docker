// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { readLeads } from "./app-leads.js";
import { lookHome, lookPlaces } from "./app-look-replies.js";
import { saidFor, trainSaid } from "./app-tops.js";
import { featuresOf, pageReplies } from "./page-replies.js";
import { openPage } from "./page-rig.js";
import { pageOf, tabIds } from "./sections.js";

const leg = { leaves: "08:31", expected: "On time", platform: "2", cancelled: false };
const later = { ...leg, leaves: "08:47" };
const leave = /** @type {any} */ ({ state: "waiting", usual: "08:31", train: "08:31", expected: null, platform: "2", usualCancelled: false, leaveAt: "08:17", stoppedBy: null });
const now = 8 * 60 + 5;

test("the train's words count down to leaving, then say to go, then that he's on his way, and else name the next one that runs", () => {
  const read = { to: "City", via: null, legs: [leg, later], leave };
  assert.deepEqual(trainSaid(read, now), { kick: "Leave in", big: "12 min", sub: "For the 08:31 to City, platform 2, on time.", facts: [["Leave by", "08:17"], ["After that", "08:47"]] });
  assert.equal(trainSaid({ ...read, leave: { ...leave, state: "sent" } }, now)?.big, "Time to go");
  assert.equal(trainSaid({ ...read, leave: { ...leave, state: "stopped", stoppedBy: "tap" } }, now)?.kick, "On your way");
  assert.deepEqual(trainSaid({ ...read, leave: null, legs: [{ ...leg, cancelled: true }, { ...later, expected: "08:52", platform: null }] }, now), { kick: "Next train", big: "08:47", sub: "To City, expected 08:52.", facts: [["After that", "08:31, cancelled"]] });
  for (const none of [null, undefined, { locked: true }, { to: "City", legs: [] }]) assert.equal(trainSaid(none, now), null);
});

test("every place says something at its top with nothing read, and what's live once it is, red only when something's wrong", () => {
  const deps = { view: () => null, seen: () => undefined, playing: () => null, now: () => Date.parse("2026-12-14T08:05:00Z") };
  const empty = readLeads(null, null);
  for (const id of tabIds) {
    const said = saidFor(id, { ...deps, leads: () => empty });
    assert.ok(said.big !== "" && (id === "home" || said.sub !== ""), id);
    assert.equal(said.bad, false, id);
  }
  const full = { ...deps, leads: () => readLeads(lookPlaces, lookHome) };
  assert.deepEqual([saidFor("home", full).kick, saidFor("home", full).big], ["Monday 14 December", "08:31"]);
  assert.deepEqual([saidFor("day", full).kick, saidFor("day", full).big, saidFor("day", full).sub], ["Next, 09:30", "Stand-up", "In 42 min. Two more after it."]);
  assert.deepEqual([saidFor("room", full).big, saidFor("room", full).sub], ["20\u00b0", "Lights: 40%"]);
  assert.deepEqual([saidFor("more", full).big, saidFor("more", full).bad, saidFor("more", full).art], ["Jellyfin's stopped", true, "serverbad"]);
  assert.deepEqual([saidFor("workshop", full).big, saidFor("workshop", full).bad], ["Workshop", false], "a page the wall couldn't read isn't passed on as news");
  assert.deepEqual([saidFor("jarvis", { ...full, view: () => "inbox" }).big, saidFor("jarvis", { ...full, view: () => "say" }).big], ["2 for you", "Anything here"]);
  const song = { name: "A song title", by: "An artist", on: true };
  assert.deepEqual([saidFor("media", { ...full, playing: () => song }).kick, saidFor("media", { ...full, playing: () => ({ ...song, on: false }) }).kick], ["Now playing", "Paused"]);
});

test("each place has one top with its name for a screen reader, which opens and shuts with a press and shuts when he leaves", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/wall/look/places": lookPlaces, "/api/wall/look/home": lookHome } });
  assert.deepEqual(page.page.querySelectorAll("[data-top]").map((one) => [one.dataset.top, one.querySelectorAll("h1").length, one.querySelectorAll(".top-press").length]).sort(), [...tabIds].sort().map((id) => [id, 1, 1]));
  for (const id of tabIds.slice(1)) assert.equal(page.page.querySelector(`[data-top="${id}"] h1`)?.textContent, pageOf(id)?.name);
  await page.click("tab-button-more");
  const top = /** @type {any} */ (page.page.querySelector('[data-top="more"]'));
  const press = top.querySelector(".top-press");
  assert.deepEqual([top.querySelector(".top-big").textContent, top.classList.contains("is-bad")], ["Jellyfin's stopped", true]);
  await page.click(press);
  assert.deepEqual([press.getAttribute("aria-expanded"), top.classList.contains("is-open")], ["true", true]);
  await page.click(press);
  assert.equal(press.getAttribute("aria-expanded"), "false");
  await page.click(press);
  await page.click("tab-button-home");
  assert.equal(press.getAttribute("aria-expanded"), "false");
});

test("the train on Travel can be moved with the arrow keys once the picture's open, and says where it is", async () => {
  const best = { leaves: "09:10", expected: "On time", platform: "4", arrives: "09:30", arrivesExpected: "On time", change: 8, bus: false };
  const trains = { from: "Home", via: "Middle", to: "City", walk: 3, journeys: [{ ...leg, bus: false, reason: null, arrives: "09:02", arrivesExpected: "On time", best, tight: null, fallback: null }], messages: [] };
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/trains": trains } });
  await page.click("tab-button-travel");
  await page.settle();
  const top = /** @type {any} */ (page.page.querySelector('[data-top="travel"]'));
  const train = top.querySelector(".top-train");
  assert.deepEqual([train.getAttribute("role"), Number(train.tabIndex)], ["slider", -1]);
  await page.click(top.querySelector(".top-press"));
  assert.equal(Number(train.tabIndex), 0);
  const { pageEvent } = await import("./page-dom.js");
  for (let press = 0; press < 40; press++) train.dispatchEvent(pageEvent("keydown", { key: "ArrowRight" }));
  assert.deepEqual([top.querySelector(".top-big").textContent, train.getAttribute("aria-valuenow"), train.getAttribute("aria-valuetext")], ["City", "100", "09:30, City"]);
});

test("a train kept from before the signal went says how old it is", () => {
  const deps = { view: () => null, playing: () => null, now: () => Date.parse("2026-12-14T08:05:00Z"), leads: () => readLeads(null, null) };
  const read = { to: "City", via: null, legs: [leg], leave: null };
  assert.equal(saidFor("travel", { ...deps, seen: () => ({ read }) }).sub, "To City, platform 2, on time.");
  assert.match(saidFor("travel", { ...deps, seen: () => ({ read, at: "2026-12-14T07:30:00Z" }) }).sub, /^As of 07:30\. To City/);
});

test("a shut top is drawn once and rests, however often the page is read again, and an open one moves until it's left alone", async () => {
  const page = await openPage({ motion: "on", features: featuresOf("all"), replies: { ...pageReplies(), "/api/wall/look/places": lookPlaces, "/api/wall/look/home": lookHome } });
  /** @type {((at: number) => void)[]} */
  const frames = [];
  let count = 0;
  const glass = /** @type {any} */ (globalThis);
  glass.requestAnimationFrame = (/** @type {(at: number) => void} */ step) => frames.push(step);
  const run = async () => {
    count = 0;
    for (let turn = 0; turn < 60; turn++) {
      await new Promise((done) => setImmediate(done));
      for (const step of frames.splice(0)) {
        count += 1;
        step(performance.now());
      }
    }
    return count;
  };
  try {
    await page.click("tab-button-more");
    await run();
    await page.pass(31_000);
    assert.ok((await run()) < 25, `${count} frames with nobody touching it`);
    await page.click(page.page.querySelector('[data-top="more"] .top-press'));
    assert.ok((await run()) > 50, `${count} frames with it open`);
  } finally {
    delete glass.requestAnimationFrame;
  }
});
