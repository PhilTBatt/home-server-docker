// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { readLeads } from "./app-leads.js";
import { lookHome, lookPlaces } from "./app-look-replies.js";
import { actionWide, elseWords, low, lowFor, lowOnItsSide, saidFor, trainSaid } from "./app-tops.js";
import { pageEvent } from "./page-dom.js";
import { featuresOf, pageReplies } from "./page-replies.js";
import { offline, openPage } from "./page-rig.js";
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
  const deps = { view: () => null, seen: () => undefined, playing: () => null, messages: () => 0, now: () => Date.parse("2026-12-14T08:05:00Z") };
  const empty = readLeads(null, null);
  for (const id of tabIds) {
    const said = saidFor(id, { ...deps, leads: () => empty });
    assert.ok(said.big !== "" && (id === "home" || said.sub !== ""), id);
    assert.equal(said.bad, false, id);
  }
  const full = { ...deps, leads: () => readLeads(lookPlaces, lookHome) };
  assert.deepEqual([saidFor("home", full).kick, saidFor("home", full).big], ["Next train", "08:31"]);
  assert.deepEqual([saidFor("day", full).kick, saidFor("day", full).big, saidFor("day", full).sub], ["Next, 09:30", "Stand-up", "In 42 min. Two more after it."]);
  assert.deepEqual([saidFor("room", full).big, saidFor("room", full).sub], ["20\u00b0", "Lights: 40%"]);
  assert.deepEqual([saidFor("more", full).big, saidFor("more", full).bad, saidFor("more", full).art], ["Jellyfin's stopped", true, "serverbad"]);
  assert.deepEqual([saidFor("workshop", full).big, saidFor("workshop", full).bad], ["Workshop", false], "a page the wall couldn't read isn't passed on as news");
  assert.deepEqual([saidFor("jarvis", { ...full, view: () => "inbox" }).big, saidFor("jarvis", { ...full, view: () => "say" }).big], ["2 for you", "Anything here"]);
  const song = { name: "A song title", by: "An artist", on: true };
  assert.deepEqual([saidFor("media", { ...full, playing: () => song }).kick, saidFor("media", { ...full, playing: () => ({ ...song, on: false }) }).kick], ["Now playing", "Paused"]);
});

test("Home's top never puts the date over a time, which would read as the clock: a train is named, and the date is there for anything else", () => {
  const read = { to: "City", via: null, legs: [leg], leave: null };
  const deps = { view: () => null, playing: () => null, messages: () => 0, now: () => Date.parse("2026-12-14T08:05:00Z"), leads: () => readLeads(lookPlaces, lookHome) };
  const said = saidFor("home", { ...deps, seen: () => ({ read }) });
  assert.deepEqual([said.kick, said.big, said.sub], ["Next train", "08:31", "To City, platform 2, on time."]);
  const leaving = saidFor("home", { ...deps, seen: () => ({ read: { ...read, leave } }) });
  assert.deepEqual([leaving.kick, leaving.big], ["Leave in", "12 min"]);
  assert.equal(saidFor("home", { ...deps, seen: () => undefined, leads: () => ({ ...readLeads(lookPlaces, lookHome), opens: "server" }) }).kick, "Monday 14 December");
});

test("the inbox's top counts the messages waiting, and never says there's nothing else while there are some or before they've been read", async () => {
  assert.deepEqual([elseWords(0, 0), elseWords(0, 1), elseWords(0, 2), elseWords(3, 2), elseWords(3, null), elseWords(0, null)], ["Nothing else to know.", "And 1 message.", "And 2 messages.", "And 2 messages, 3 good to know.", "And 3 good to know.", ""]);
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/wall/look/places": lookPlaces, "/api/wall/look/home": lookHome } });
  await page.click("bar-inbox");
  await page.settle();
  assert.equal(page.page.querySelector('[data-top="jarvis"] .top-sub')?.textContent, "And 3 messages, 1 good to know.");
});

test("a shut top's words end before the picture starts, and the picture makes room for a round button", () => {
  const look = readFileSync(new URL("./app-look.css", import.meta.url), "utf8");
  const [, share, less] = /\n\.top-said \{[^}]*\n  width: calc\((\d+)% - (\d+)px\);/.exec(look) ?? [];
  const left = Number(/\n\.top-said \{[^}]*\n  left: (\d+)px;/.exec(look)?.[1]);
  const tops = readFileSync(new URL("./app-tops.js", import.meta.url), "utf8");
  const starts = Number(/left: mix\(wide \* ([\d.]+), /.exec(tops)?.[1]) * 100;
  assert.ok(Number(share) <= starts && Number(less) > left, "the words stop short of it");
  assert.match(tops, /wide: mix\(wide \* 0\.44 - beside, /);
  const round = Number(/\n\.round \{[^}]*\n  width: (\d+)px;/.exec(readFileSync(new URL("./style.css", import.meta.url), "utf8"))?.[1]);
  assert.ok(actionWide >= round);
  assert.match(tops, /querySelector\("\.page-action:not\(\[hidden\], \.ws-new-at\)"\) === null \? 0 : actionWide;/, "the button to start a project is under the words, so the picture isn't moved for it");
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
  const deps = { view: () => null, playing: () => null, messages: () => 0, now: () => Date.parse("2026-12-14T08:05:00Z"), leads: () => readLeads(null, null) };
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

test("a shut top's picture is drawn even when the browser's time for a frame is from just before it was asked for, and a scroll doesn't draw it again", async () => {
  /** @type {(() => void)[]} */
  const frames = [];
  const glass = /** @type {any} */ (globalThis);
  glass.requestAnimationFrame = (/** @type {(at: number) => void} */ step) => {
    const at = performance.now() - 16;
    frames.push(() => step(at));
  };
  try {
    const page = await openPage({ motion: "on", hash: "#more", features: featuresOf("all"), replies: { ...pageReplies(), "/api/wall/look/places": lookPlaces, "/api/wall/look/home": lookHome } });
    let drawn = 0;
    const top = /** @type {any} */ (page.page.querySelector('[data-top="more"]'));
    top.box = { left: 0, top: 0, width: 380, height: low };
    top.querySelector(".top-scene").getContext = () => {
      drawn += 1;
      return null;
    };
    const run = async () => {
      await page.settle();
      const waiting = frames.splice(0);
      for (const step of waiting) step();
      return waiting.length;
    };
    await run();
    assert.equal(drawn, 1);
    page.page.dispatchEvent(pageEvent("scroll"));
    assert.equal(await run(), 1);
    assert.equal(drawn, 1);
  } finally {
    delete glass.requestAnimationFrame;
  }
});

test("Travel's top is drawn again once its train line has loaded, and a picture opened with motion off is drawn open", async () => {
  const glass = /** @type {any} */ (globalThis);
  glass.requestAnimationFrame = (/** @type {(at: number) => void} */ step) => step(performance.now() - 16);
  try {
    const best = { leaves: "09:10", expected: "On time", platform: "4", arrives: "09:30", arrivesExpected: "On time", change: 8, bus: false };
    const trains = { from: "Home", via: "Middle", to: "City", walk: 3, journeys: [{ ...leg, bus: false, reason: null, arrives: "09:02", arrivesExpected: "On time", best, tight: null, fallback: null }], messages: [] };
    const page = await openPage({ motion: "reduced", features: featuresOf("all"), replies: { ...pageReplies(), "/api/trains": trains } });
    const top = /** @type {any} */ (page.page.querySelector('[data-top="travel"]'));
    top.box = { left: 0, top: 0, width: 380, height: low };
    /** @type {string[]} */
    const by = [];
    top.querySelector(".top-scene").getContext = () => {
      by.push(/drawTrack/.test(new Error().stack ?? "") ? "line" : "picture");
      return null;
    };
    await page.click("tab-button-travel");
    await page.settle();
    assert.equal(by.at(-1), "line");
    by.length = 0;
    await page.click(top.querySelector(".top-press"));
    await page.settle();
    assert.deepEqual(by, ["line"]);
  } finally {
    delete glass.requestAnimationFrame;
  }
});

test("House's top names only what's showing there", async () => {
  const deps = { view: () => null, seen: () => undefined, playing: () => null, leads: () => readLeads(null, null) };
  const sub = (/** @type {string[]} */ ...cards) => saidFor("room", { ...deps, on: (card) => cards.includes(card) }).sub;
  assert.equal(sub("gadgets-card", "guide-card"), "Gadgets and build walk-throughs");
  assert.equal(sub("lights-card", "door-card", "guide-card"), "Lights, the door and build walk-throughs");
  const live = saidFor("room", { ...deps, leads: () => readLeads(lookPlaces, lookHome), on: () => true });
  assert.deepEqual([live.big, live.sub], ["20\u00b0", "Lights: 40%"], "the room's own reading comes first");
  const page = await openPage({ features: featuresOf("none"), replies: pageReplies() });
  await page.click("tab-button-room");
  await page.settle();
  assert.equal(page.page.querySelector('[data-top="room"] .top-sub')?.textContent, "Gadgets and build walk-throughs");
});

test("a shut top grows with bigger text so its words never run into the card below, and is shorter with the phone on its side", async () => {
  assert.deepEqual([lowFor(78, false), lowFor(132, false), lowFor(170.4, false)], [low, low, 181]);
  assert.deepEqual([lowFor(78, true), lowFor(110, true)], [lowOnItsSide, 120]);
  const css = readFileSync(new URL("./app-look.css", import.meta.url), "utf8");
  assert.match(css, new RegExp(`@media \\(max-height: 500px\\) \\{\\n  \\[data-top\\] \\{\\n    --high: ${lowOnItsSide}px;`));
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  const top = /** @type {HTMLElement} */ (page.page.querySelector('[data-top="more"]'));
  Object.defineProperty(top.querySelector(".top-said"), "offsetHeight", { configurable: true, value: 190 });
  let tall = "";
  Object.defineProperty(top.style, "setProperty", { configurable: true, value: (/** @type {string} */ name, /** @type {string} */ value) => { if (name === "--high") tall = value; } });
  await page.click("tab-button-more");
  await page.settle();
  assert.equal(tall, "200px");
});

test("the Server page's top stops saying how the server is once the hub's gone, and says it again soon after it's back", async () => {
  const replies = { ...pageReplies(), "/api/wall/look/places": lookPlaces, "/api/wall/look/home": lookHome };
  const page = await openPage({ features: featuresOf("all"), replies });
  await page.open("more");
  const top = () => page.page.querySelector('[data-top="more"]')?.textContent ?? "";
  const well = top();
  assert.ok(well.includes("The server"), well);
  for (const path of Object.keys(page.replies)) page.replies[path] = offline;
  await page.pass(10_000);
  assert.equal(top(), well, "one miss changes nothing");
  await page.pass(10_000);
  assert.ok(!top().includes("The server"), top());
  Object.assign(page.replies, replies);
  await page.pass(11_000);
  assert.equal(top(), well);
});
