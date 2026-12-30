// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { inSightMs, tapAnswersMs } from "./answer-in-sight.js";
import { pageEvent } from "./page-dom.js";
import { featuresOf, pageReplies } from "./page-replies.js";
import { openPage, replied } from "./page-rig.js";

const box = (/** @type {number} */ top) => () => ({ top, bottom: top + 18, height: 18, left: 0, right: 300, width: 300 });

test("the answer to a tap that lands below the fold is held above the bar for a few seconds, and one he can see is left where it is", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "POST /api/printer/pause": replied(503, { error: "The printer isn't connected" }) }, around: { innerHeight: 800 } });
  page.page.querySelector(".bottom").getBoundingClientRect = () => ({ top: 720, bottom: 800, height: 80, left: 0, right: 400, width: 400 });
  await page.open("workshop/print");
  const line = page.byId("printer-status");
  line.getBoundingClientRect = box(1800);
  await page.click("printer-pause");
  assert.deepEqual([page.text("printer-status"), line.classList.contains("answer-held"), line.style.bottom], ["Couldn't pause it: The printer isn't connected.", true, "88px"]);
  await page.pass(inSightMs);
  assert.deepEqual([line.classList.contains("answer-held"), line.style.bottom, page.text("printer-status")], [false, "", "Couldn't pause it: The printer isn't connected."], "then it's back in its place, still there to read");
  line.getBoundingClientRect = box(300);
  await page.click("printer-pause");
  assert.equal(line.classList.contains("answer-held"), false);
  line.getBoundingClientRect = box(710);
  await page.click("printer-pause");
  assert.equal(line.classList.contains("answer-held"), true, "one under the bar at the bottom can't be read either");
});

test("a line that changes by itself, long after a tap, is never held over what he's reading", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies(), around: { innerHeight: 800 } });
  await page.open("parts");
  const line = page.byId("parts-status");
  line.getBoundingClientRect = box(2400);
  await page.pass(tapAnswersMs + 31_000);
  page.replies["/api/parts"] = replied(500, { error: "Away" });
  await page.pass(31_000);
  assert.deepEqual([page.text("parts-status"), line.classList.contains("answer-held")], ["Couldn't load the parts drawer: Away.", false]);
  page.replies["POST /api/parts/00000001/count"] = replied(500, { error: "The disk's full" });
  await page.click(page.byId("parts-list").querySelectorAll("button")[4]);
  assert.equal(line.classList.contains("answer-held"), true);
});

test("held, it's stuck to the bottom of the page, over the card", () => {
  const rule = /^\.answer-held \{([^}]*)\}/m.exec(readFileSync(new URL("./style.css", import.meta.url), "utf8"))?.[1] ?? "";
  assert.match(rule, /position: sticky;/);
  assert.match(rule, /z-index: 3;/);
  assert.match(rule, /background: var\(--panel\);/);
  assert.match(rule, /backdrop-filter: blur\(16px\);/, "what's under it doesn't show through its words");
});

test("only a card's own answer is held: not a sheet's, not a line that only shows something, not one that's been emptied, and never two at once", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies(), around: { innerHeight: 800 } });
  page.page.querySelector(".bottom").getBoundingClientRect = () => ({ top: 720, bottom: 800, height: 80, left: 0, right: 400, width: 400 });
  await page.open("parts");
  const say = async (/** @type {string} */ id, /** @type {string} */ words) => {
    page.byId(id).getBoundingClientRect = box(1800);
    page.byId(id).textContent = words;
    await page.settle();
  };
  const held = () => [...page.page.querySelectorAll(".answer-held")].map((/** @type {any} */ one) => one.id);
  await page.click("parts-new");
  await say("parts-form-status", "Give it a name.");
  assert.deepEqual(held(), [], "a sheet shows its own");
  await page.back();
  const showing = page.byId("page-parts").querySelectorAll("p[aria-live]").find((/** @type {any} */ one) => !one.id.endsWith("-status"));
  if (showing !== undefined) await say(showing.id, "Something new to show");
  assert.deepEqual(held(), []);
  await say("parts-status", "Saved.");
  assert.deepEqual([held(), page.byId("parts-status").style.bottom], [["parts-status"], "88px"]);
  await say("parts-status", "");
  assert.deepEqual([held(), page.byId("parts-status").style.bottom], [[], ""], "there's nothing left to hold");
  await say("parts-status", "Saved.");
  await say("parts-status", "Saved again.");
  assert.deepEqual(held(), ["parts-status"]);
  page.byId("parts-status").getBoundingClientRect = box(-40);
  await page.pass(inSightMs);
  page.byId("parts-status").textContent = "Above the top.";
  await page.settle();
  assert.deepEqual(held(), ["parts-status"], "one that's gone off the top can't be read either");
  await page.open("workshop/filament");
  await say("filament-status", "Spool added.");
  assert.deepEqual(held(), ["filament-status"], "the newest answer's the one that's held");
});

test("picking something counts as a tap", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies(), around: { innerHeight: 800 } });
  await page.open("workshop/print");
  await page.pass(tapAnswersMs + 1_000);
  const line = page.byId("printer-status");
  line.getBoundingClientRect = box(1800);
  page.byId("printer-speed").dispatchEvent(pageEvent("change"));
  await page.settle();
  line.textContent = "Speed set.";
  await page.settle();
  assert.equal(line.classList.contains("answer-held"), true);
});

test("on House, why a light or a scene couldn't be set is held where he can read it", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "POST /api/lights/set": replied(500, { error: "The strip's away" }), "POST /api/scenes/gaming/set": replied(500, { error: "The room's away" }) }, around: { innerHeight: 800 } });
  await page.open("room/lights");
  for (const id of ["lights-status", "scenes-status"]) page.byId(id).getBoundingClientRect = box(1800);
  await page.click("lights-all-off");
  assert.deepEqual([page.text("lights-status"), page.byId("lights-status").classList.contains("answer-held")], ["Couldn't set it: The strip's away.", true]);
  await page.click(page.byId("scenes-list").children[0].querySelectorAll("button")[0]);
  assert.deepEqual([page.text("scenes-status"), page.byId("scenes-status").classList.contains("answer-held")], ["Couldn't set it: The room's away.", true]);
});
