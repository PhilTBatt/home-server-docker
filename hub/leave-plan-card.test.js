// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chosenView, dayWordNow, isPlacesReply, isPlanReply, londonDay, planAskOf, planView } from "./leave-plan-card.js";
import { pageReplies } from "./page-replies.js";
import { offline, openPage } from "./page-rig.js";

/** @returns {import("./leave-plan-card.js").PlanReply} */
function sample() {
  return {
    place: "Work",
    day: "2026-03-10",
    dayWord: "today",
    arrive: "09:00",
    found: true,
    why: null,
    leaveHome: "07:16",
    steps: [
      { at: "07:16", kind: "leave", text: "Leave home: 12 minutes to walk, then 5 minutes to spare" },
      { at: "07:28", kind: "station", text: "At Alpha Central" },
      { at: "07:33", kind: "train", text: "The 07:33 to Hotel Halt, platform 1" },
      { at: "07:42", kind: "change", text: "Change at Bravo Junction: 5 minutes (you need 5), tight" },
      { at: "07:47", kind: "train", text: "The 07:35 to Echo Bridge, platform 5, expected 07:47" },
      { at: "08:00", kind: "off", text: "Into Golf Lane" },
      { at: "08:40", kind: "tram", text: "The scheduled 08:40 tram from Example Square towards Far End: 40 minutes to change (you need 8)" },
      { at: "08:55", kind: "stop", text: "At Example Quay" },
      { at: "08:59", kind: "arrive", text: "At Work after a 4-minute walk, 1 minute early" },
    ],
    nudge: { settable: true, why: null, train: "07:33", set: false, chosen: null },
    credit: "Train times from Realtime Trains (realtimetrains.co.uk)",
    standIn: true,
    tram: { stale: false },
  };
}

test("a plan reads as one headline, the steps in order, and what the nudge can do with it, saying the trams are scheduled (the credit already says when the trains are made up)", () => {
  const view = planView(sample());
  assert.equal(view.head, "Leave at 07:16 for Work by 09:00 today");
  assert.deepEqual(view.lines.map((line) => line.kind), ["leave", "station", "train", "change", "train", "off", "tram", "stop", "arrive"]);
  assert.equal(view.nudge, "The leave-now nudge can follow the 07:33 today instead of your usual train.");
  assert.deepEqual([view.canSet, view.setLabel], [true, "Buzz me for the 07:33"]);
  assert.equal(view.note, "Trams are TfGM's timetable, not live.");
  assert.match(planView({ ...sample(), tram: { stale: true } }).note, /over two weeks old/);
  const set = planView({ ...sample(), nudge: { settable: true, why: null, train: "07:33", set: true, chosen: "07:33" } });
  assert.deepEqual([set.nudge, set.canSet], ["The leave-now nudge is set to the 07:33 today.", false]);
  const refused = planView({ ...sample(), dayWord: "tomorrow", nudge: { settable: false, why: "The leave-now nudge only runs on office days in TRAIN_ALERT_DAYS, and that day isn't one", train: "07:33", set: false, chosen: null } });
  assert.deepEqual([refused.head, refused.canSet], ["Leave at 07:16 for Work by 09:00 tomorrow", false]);
  assert.match(refused.nudge, /^The nudge can't take it: The leave-now nudge only runs on office days/);
  const none = planView({ ...sample(), found: false, why: "No scheduled tram gets to Example Quay by then", leaveHome: null, steps: [] });
  assert.deepEqual([none.head, none.lines, none.nudge, none.canSet], ["Work by 09:00 today: nothing found", [], "No scheduled tram gets to Example Quay by then", false]);
  const other = planView({ ...sample(), nudge: { settable: true, why: null, train: "07:48", set: false, chosen: "07:33" } });
  assert.match(other.nudge, /instead of the 07:33/);
});

test("replies are checked before drawing: places, chosen days, plan fields and step kinds", () => {
  assert.equal(isPlanReply(sample()), true);
  for (const bad of [{ ...sample(), leaveHome: "7:16" }, { ...sample(), steps: [{ at: "07:16", kind: "teleport", text: "x" }] }, { ...sample(), nudge: { settable: "yes" } }, { ...sample(), found: true, steps: [] }, { ...sample(), dayWord: "monday" }, null]) assert.equal(isPlanReply(bad), false, JSON.stringify(bad)?.slice(0, 60));
  assert.equal(isPlacesReply({ places: [{ name: "Work", stop: "Example Quay", walk: 4 }], chosen: [{ day: "2026-03-10", train: "07:33" }] }), true);
  for (const bad of [{ places: [] }, { places: [{ name: "Work" }], chosen: [] }, { places: [], chosen: [{ day: "2026-03-10", train: "7:33" }] }]) assert.equal(isPlacesReply(bad), false, JSON.stringify(bad));
});

test("the ask needs a place and a time; the chosen days each get their own way back to the usual train; today is London's day", () => {
  assert.deepEqual(planAskOf({ place: "Work", arrive: "09:00", tomorrow: true }), { place: "Work", arrive: "09:00", day: "tomorrow" });
  assert.equal(planAskOf({ place: "", arrive: "09:00", tomorrow: false }), "Pick a place.");
  assert.equal(planAskOf({ place: "Work", arrive: "", tomorrow: false }), "Pick when you need to be there.");
  assert.deepEqual(chosenView([], "2026-03-10"), { empty: "The nudge follows your usual train.", rows: [] });
  assert.deepEqual(chosenView([{ day: "2026-03-10", train: "07:33" }, { day: "2026-03-11", train: "07:48" }], "2026-03-10"), { empty: "", rows: [{ day: "today", text: "Today: the nudge follows the 07:33." }, { day: "tomorrow", text: "Tomorrow: the nudge follows the 07:48." }] });
  assert.equal(londonDay(new Date("2026-07-01T23:30:00Z")), "2026-07-02", "half eleven UTC in summer is already tomorrow in London");
});

test("the card is on the Home tab, hidden until the hub says it's on, with its classes all lpl-", () => {
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  assert.match(html, /<section id="lpl-card" class="stack" aria-labelledby="lpl-heading" hidden>/);
  const css = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  const ours = css.slice(css.indexOf(".lpl-form"));
  assert.ok([...ours.matchAll(/^\.([a-z0-9-]+)/gm)].every((match) => match[1].startsWith("lpl-")));
  const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.match(app, /showLeavePlan\(features\.leavePlan === true\);/);
});

test("Buzz me sets the plan that's on the screen, not one asked for since that never came", async () => {
  const page = await openPage({ features: { trains: true, leavePlan: true }, replies: { ...pageReplies(), "/api/leave-plan": { places: [{ name: "Work", stop: "Alpha", walk: 4 }, { name: "Gym", stop: "Beta", walk: 2 }], chosen: [] }, "/api/leave-plan/when": sample(), "POST /api/leave-plan/set": { plan: { ...sample(), nudge: { ...sample().nudge, set: true } } } } });
  await page.open("travel/plan");
  page.byId("lpl-place").value = "Work";
  page.byId("lpl-form").requestSubmit();
  await page.settle();
  assert.equal(page.text("lpl-set"), "Buzz me for the 07:33");
  page.byId("lpl-place").value = "Gym";
  page.replies["/api/leave-plan/when"] = offline;
  page.byId("lpl-form").requestSubmit();
  await page.settle();
  assert.deepEqual([page.text("lpl-status"), page.text("lpl-head")], ["The hub didn't answer.", "Leave at 07:16 for Work by 09:00 today"]);
  await page.click("lpl-set");
  assert.deepEqual(page.asks.filter((one) => one.path === "/api/leave-plan/set").map((one) => one.body.place), ["Work"]);
});

test("a hub that never answers is given up on, so nothing says it's working for good", async () => {
  const hung = (/** @type {unknown} */ _ask, /** @type {AbortSignal | undefined} */ signal) => new Promise((_, fail) => signal?.addEventListener("abort", () => fail(signal.reason)));
  const page = await openPage({ features: { trains: true, leavePlan: true, trainExplorer: true, trainShare: true }, replies: { ...pageReplies(), "/api/leave-plan": { places: [{ name: "Work", stop: "Alpha", walk: 4 }], chosen: [] }, "/api/leave-plan/when": hung, "/api/train-explorer/run": hung, "/api/train-share/link": hung } });
  await page.click("tsh-share");
  await page.open("travel/plan");
  page.byId("lpl-place").value = "Work";
  page.byId("lpl-form").requestSubmit();
  page.byId("txc-from").value = "Alpha";
  page.byId("txc-at").value = "08:33";
  page.byId("txc-form").requestSubmit();
  await page.settle();
  assert.deepEqual([page.text("lpl-status").slice(0, 14), page.text("txc-status"), page.text("tsh-status")], ["Working it out", "Asking...", "Finding your train..."]);
  await page.pass(61_000, 5_000);
  assert.deepEqual(["lpl-status", "txc-status", "tsh-status"].map((id) => page.text(id)), Array(3).fill("The hub didn't answer."));
  assert.equal(page.byId("tsh-share").disabled, false);
});

test("a plan that comes after a newer one was asked for isn't shown as its answer", async () => {
  /** @type {((reply: unknown) => void)[]} */
  const waiting = [];
  const page = await openPage({ features: { trains: true, leavePlan: true }, replies: { ...pageReplies(), "/api/leave-plan": { places: [{ name: "Work", stop: "Alpha", walk: 4 }, { name: "Gym", stop: "Beta", walk: 2 }], chosen: [] }, "/api/leave-plan/when": () => new Promise((done) => waiting.push(done)) } });
  await page.open("travel/plan");
  for (const place of ["Work", "Gym"]) {
    page.byId("lpl-place").value = place;
    page.byId("lpl-form").requestSubmit();
    await page.settle();
  }
  waiting[0](sample());
  await page.settle();
  assert.deepEqual([page.shown("lpl-found"), page.text("lpl-status").slice(0, 14)], [false, "Working it out"]);
});

test("a day said before midnight is still that day after it, or is gone", () => {
  assert.equal(dayWordNow("tomorrow", "2026-12-14", "2026-12-14"), "tomorrow");
  assert.equal(dayWordNow("tomorrow", "2026-12-31", "2027-01-01"), "today");
  assert.equal(dayWordNow("today", "2026-12-14", "2026-12-15"), null);
  assert.equal(dayWordNow("tomorrow", "2026-12-14", "2026-12-16"), null);
});

test("tomorrow's plan set after midnight is set for the day it was worked out for, and today's isn't set for the next day", async () => {
  const chosen = [{ day: "2026-12-14", train: "07:33" }, { day: "2026-12-15", train: "07:48" }];
  const page = await openPage({ features: { trains: true, leavePlan: true }, replies: { ...pageReplies(), "/api/leave-plan": { places: [{ name: "Work", stop: "Alpha", walk: 4 }], chosen }, "/api/leave-plan/when": { ...sample(), dayWord: "tomorrow" }, "POST /api/leave-plan/set": {}, "POST /api/leave-plan/clear": {} } });
  const days = (/** @type {string} */ path) => page.asks.filter((one) => one.path === path).map((one) => one.body.day);
  await page.open("travel/plan");
  const [first, second] = page.byId("lpl-chosen").querySelectorAll("button");
  page.byId("lpl-place").value = "Work";
  page.byId("lpl-tomorrow").checked = true;
  page.byId("lpl-form").requestSubmit();
  await page.settle();
  page.replies["/api/leave-plan"] = offline;
  await page.pass(16 * 3_600_000, 4 * 3_600_000);
  await page.click("lpl-set");
  assert.deepEqual(days("/api/leave-plan/set"), ["today"]);
  await page.click(second);
  await page.click(first);
  assert.deepEqual(days("/api/leave-plan/clear"), ["today"], "a day that's gone clears nothing");
  await page.pass(24 * 3_600_000, 4 * 3_600_000);
  await page.click("lpl-set");
  assert.deepEqual([days("/api/leave-plan/set"), page.text("lpl-status")], [["today"], "That plan was for a day that's gone. Work it out again."]);
});
