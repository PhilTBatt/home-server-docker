// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { openKey, readCounts, readStarted, reopenedFor, detailEvery, detailPages, detailKeptMs, detailsDue, detailsShown, guestUnseen, isTrainDetails, minutesLate, nextDetails, trainRowView, trainView, bubbleAround, bubbleFor, byLine, cardFor, cornerStep, framesASecond, fromHub, isPageView, itemBox, movePointer, nextCorner, openHere, pageLeftMs, pageLengthMs, pageShownMs, pointerIdleMs, pointerShown, privateOf, stageSize, stillOpen, trailOf, wordsRoom, wordsWidth } from "./wall-cards.js";

/** @type {import("./wall-cards.js").OpenPage} */
const page = { id: "server", title: "The server", by: "words", ageMs: 0 };

/**
 * @param {Partial<import("./wall-cards.js").OpenPage>} fields
 * @param {number} seenAt
 * @returns {import("./wall-cards.js").Opened}
 */
function opened(fields = {}, seenAt = 0) {
  return { page: { ...page, ...fields }, seenAt, here: fields.by === "here" };
}

/**
 * @param {Partial<import("./wall-cards.js").PageView>} fields
 * @returns {import("./wall-cards.js").PageView}
 */
function view(fields = {}) {
  return { page: null, opens: 0, backs: 0, privateNow: [], ...fields };
}

/**
 * @param {Partial<import("./wall-logic.js").WallPicture>} fields
 * @returns {import("./wall-logic.js").WallPicture}
 */
function picture(fields = {}) {
  return { at: "2026-11-28T08:00:00.000Z", clock: "08:00", day: "Saturday morning", phase: "morning", mode: "normal", modeUntil: null, speaking: "wobble", items: [], train: null, timers: [], playing: null, ...fields };
}

const deals = { key: "deals", label: "Deals", value: "2 deals", note: "ends tomorrow", colour: "accent", needs: false };

test("a page shows for two minutes from when it was opened, counting the time since the screen heard", () => {
  assert.equal(pageShownMs, 120_000);
  assert.equal(pageLeftMs(opened({}, 1000), 1000), 120_000);
  assert.equal(pageLeftMs(opened({ ageMs: 30_000 }, 1000), 31_000), 60_000);
  assert.equal(pageLeftMs(opened({ ageMs: 100_000 }, 0), 25_000), 0);
  assert.equal(pageLeftMs(null, 0), 0);
  assert.equal(pageLeftMs(opened({}, 5000), 1000), 120_000, "a clock that goes back counts as no time passing");
  const one = opened();
  assert.equal(stillOpen(one, 119_999), one);
  assert.equal(stillOpen(one, 120_000), null);
});

test("a page the hub opened for its own length lasts that long, and its bar is out of that length", () => {
  assert.equal(pageLengthMs(opened({ shownMs: 30_000 })), 30_000);
  assert.equal(pageLengthMs(opened()), pageShownMs);
  assert.equal(pageLengthMs(null), pageShownMs);
  assert.equal(pageLeftMs(opened({ shownMs: 600_000 }, 0), 300_000), 300_000);
  assert.equal(pageLeftMs(opened({ shownMs: 30_000, ageMs: 10_000 }, 0), 5_000), 15_000);
  assert.equal(stillOpen(opened({ shownMs: 600_000 }, 0), 300_000) !== null, true, "still open long after two minutes");
  assert.equal(stillOpen(opened({ shownMs: 30_000 }, 0), 30_000), null);
  assert.ok(isPageView(view({ page: { id: "server", title: "The server", by: "words", ageMs: 0, shownMs: 600_000 } })));
  for (const shownMs of [0, -1, 43_200_001, Number.NaN, Number.POSITIVE_INFINITY, /** @type {never} */ ("30000")]) assert.equal(isPageView(view({ page: { id: "server", title: "The server", by: "words", ageMs: 0, shownMs } })), false, String(shownMs));
});

test("what the hub says is checked before it's used", () => {
  assert.ok(isPageView(view()));
  assert.ok(isPageView(view({ page: { id: "server", title: "The server", by: "jarvis", ageMs: 10 } })));
  assert.ok(isPageView(view({ page: { id: "server", title: "The server", by: "wand", ageMs: 10 } })), "a page the phone's wand opened");
  for (const bad of [null, {}, { ...view(), opens: "1" }, { ...view(), privateNow: [3] }, { ...view(), privateNow: undefined }, view({ page: /** @type {never} */ ({ id: "server", title: "x", by: "here", ageMs: 0 }) }), view({ page: /** @type {never} */ ({ id: "server", title: "x", by: "words", ageMs: -1 }) }), view({ page: /** @type {never} */ ({ id: "server", by: "words", ageMs: 0 }) })]) assert.equal(isPageView(bad), false, JSON.stringify(bad));
});

test("which pages are private is taken from what the hub says even when the rest of it is refused, so the screen never asks with an old list", () => {
  const badPage = { ...view({ page: /** @type {never} */ ({ id: "server", title: "x", by: "words", ageMs: -1 }) }), privateNow: ["deals"] };
  assert.equal(isPageView(badPage), false);
  assert.deepEqual(privateOf(badPage, []), ["deals"]);
  for (const bad of [null, {}, { privateNow: [3] }, { privateNow: "deals" }]) assert.deepEqual(privateOf(bad, ["kept"]), ["kept"], JSON.stringify(bad));
});

test("a page the hub opens shows at once, even over one opened here, and a repeat of the same opening doesn't restart it", () => {
  const hubPage = { id: "backup", title: "The backup", by: /** @type {const} */ ("words"), ageMs: 0 };
  const first = fromHub(null, view({ page: hubPage, opens: 1 }), { opens: null, backs: null }, 1000);
  assert.deepEqual(first.opened, { page: hubPage, seenAt: 1000, here: false }, "one already open when the screen starts shows too");
  const again = fromHub(first.opened, view({ page: { ...hubPage, ageMs: 20_000 }, opens: 1 }), first.seen, 21_000);
  assert.equal(pageLeftMs(again.opened, 21_000), 100_000);
  const mine = /** @type {import("./wall-cards.js").Opened} */ (openHere(deals, [], 30_000));
  const kept = fromHub(mine, view({ page: { ...hubPage, ageMs: 30_000 }, opens: 1 }), again.seen, 31_000);
  assert.equal(kept.opened, mine, "the hub's older page doesn't take over one opened here");
  const newer = fromHub(mine, view({ page: { ...hubPage, id: "server", ageMs: 0 }, opens: 2 }), kept.seen, 32_000);
  assert.equal(newer.opened?.page.id, "server");
});

test("a page the hub keeps up for longer stays up here for as long, and one it has said nothing new about keeps its time", () => {
  const hubPage = { id: "bench", title: "The workbench", by: /** @type {const} */ ("wand"), ageMs: 0 };
  const first = fromHub(null, view({ page: hubPage, opens: 1 }), { opens: null, backs: null }, 1000);
  const same = fromHub(first.opened, view({ page: { ...hubPage, ageMs: 19_500 }, opens: 1 }), first.seen, 21_000);
  assert.equal(same.opened, first.opened);
  const longer = fromHub(first.opened, view({ page: { ...hubPage, ageMs: 100_000, shownMs: 220_000 }, opens: 1 }), first.seen, 101_000);
  assert.deepEqual([pageLeftMs(longer.opened, 101_000), openKey(longer.opened)], [120_000, openKey(first.opened)], "it's the same opening, only longer");
  const answer = fromHub(null, view({ page: { ...hubPage, id: "server", shownMs: 20_000 }, opens: 2 }), longer.seen, 200_000);
  const tab = fromHub(answer.opened, view({ page: { ...hubPage, id: "server", ageMs: 0 }, opens: 2 }), answer.seen, 215_000);
  assert.equal(pageLeftMs(tab.opened, 215_000), 120_000, "a tab picked gives a short one the usual two minutes");
});

test("back closes whatever's open, the hub's or one opened here, and the hub's page closing closes only its own", () => {
  const mine = /** @type {import("./wall-cards.js").Opened} */ (openHere(deals, [], 0));
  assert.equal(fromHub(mine, view({ backs: 1 }), { opens: 0, backs: 0 }, 10).opened, null);
  assert.equal(fromHub(mine, view(), { opens: 0, backs: 0 }, 10).opened, mine, "nothing open on the hub doesn't close one opened here");
  const hubs = opened({ id: "alerts", by: "jarvis" });
  assert.equal(fromHub(hubs, view(), { opens: 1, backs: 0 }, 10).opened, null, "the hub's page timing out or being hidden closes it");
  const both = fromHub(hubs, view({ page: { id: "server", title: "The server", by: "words", ageMs: 0 }, opens: 2, backs: 1 }), { opens: 1, backs: 0 }, 10);
  assert.equal(both.opened?.page.id, "server", "a back and a new opening together leave the new one");
  assert.deepEqual(both.seen, { opens: 2, backs: 1 });
});

test("a page opened here closes when guest mode makes it private, and a private one can't be opened here in guest mode", () => {
  const mine = /** @type {import("./wall-cards.js").Opened} */ (openHere(deals, [], 0));
  assert.deepEqual(mine, { page: { id: "deals", title: "Deals", by: "here", ageMs: 0 }, seenAt: 0, here: true });
  assert.equal(fromHub(mine, view({ privateNow: ["deals"] }), { opens: 0, backs: 0 }, 10).opened, null);
  assert.equal(openHere(deals, ["deals"], 0), null);
  assert.ok(openHere(deals, ["server"], 0) !== null);
});

test("a page's card is made from what the wall already shows, under the item's own name, saying who opened it", () => {
  const items = [
    { key: "server", label: "Server", value: "11/12", note: "disk needs a look", colour: "yellow", needs: false },
    { key: "reminder", label: "Reminder", value: "19:30", note: "Take the bins out", colour: "yellow", needs: false },
    { key: "music", label: "Now playing", value: "Song", note: "Band", colour: "accent", needs: false },
    { key: "train", label: "Next train", value: "07:14", note: "on time · plat 2", colour: "accent", needs: false },
  ];
  const shown = picture({ items, train: { leaves: "07:14", expected: "On time", platform: "2", to: "Midtown", cancelled: false, late: false, inMinutes: 20 } });
  assert.deepEqual(cardFor(page, shown, 0), { kind: "Server", title: "11/12", facts: ["disk needs a look"], colour: "yellow", empty: false, by: "You asked" });
  assert.deepEqual(cardFor({ ...page, id: "reminder", title: "Reminders", by: "jarvis" }, shown, 0), { kind: "Reminder", title: "Take the bins out", facts: ["19:30"], colour: "yellow", empty: false, by: "Jarvis" });
  assert.deepEqual(cardFor({ ...page, id: "music", title: "Now playing", by: "here" }, shown, 0), { kind: "Now playing", title: "Song", facts: ["Band"], colour: "accent", empty: false, by: "" });
  assert.deepEqual(cardFor({ ...page, id: "train", title: "Your next train" }, shown, 5 * 60_000), { kind: "Next train", title: "07:14 to Midtown", facts: ["On time", "Platform 2", "Leaves in 15 minutes"], colour: "accent", empty: false, by: "You asked" });
  assert.deepEqual(["words", "jarvis", "wand", "here"].map((by) => byLine(/** @type {"words"} */ (by))), ["You asked", "Jarvis", "From your phone", ""]);
});

test("a page with nothing on the wall behind it says so, under the page's title, rather than showing an empty card", () => {
  const empty = { kind: "Deals", title: "Nothing to show", facts: ["It may be switched off on the hub, or there's nothing right now."], colour: "grey", empty: true, by: "You asked" };
  assert.deepEqual(cardFor({ ...page, id: "deals", title: "Deals" }, picture(), 0), empty);
  assert.deepEqual(cardFor({ ...page, id: "deals", title: "Deals" }, null, 0), empty);
  const none = picture({ items: [{ key: "reminder", label: "Reminder", value: "none", note: "nothing coming up", colour: "grey", needs: false }] });
  assert.deepEqual(cardFor({ ...page, id: "reminder", title: "Reminders" }, none, 0).title, "none");
});

test("a page drawn only from its details, like the switches, says it's reading them until they come, never that there's nothing", () => {
  assert.deepEqual(cardFor({ ...page, id: "switches", title: "The switches" }, picture(), 0), { kind: "The switches", title: "Reading the switches", facts: ["If this stays, the hub couldn't be read just now."], colour: "grey", empty: true, by: "You asked" });
  assert.equal(cardFor({ ...page, id: "switches", title: "The switches" }, null, 0).title, "Nothing to show", "with no picture at all, the hub can't be read");
});

test("each item's box, for the pointer, covers its dot and its words on whichever side they sit", () => {
  assert.deepEqual(itemBox(1000, 300, "right"), { left: 990, top: 272, width: 234, height: 76 });
  assert.deepEqual(itemBox(300, 300, "left"), { left: 76, top: 272, width: 234, height: 76 });
  assert.deepEqual(itemBox(640, 130, "top"), { left: 540, top: 42, width: 200, height: 94 });
  assert.deepEqual(itemBox(640, 620, "bottom"), { left: 540, top: 614, width: 200, height: 92 });
  for (const side of /** @type {const} */ (["right", "left", "top", "bottom"])) {
    const box = itemBox(500, 400, side);
    assert.ok(500 >= box.left && 500 <= box.left + box.width && 400 >= box.top && 400 <= box.top + box.height, `${side} covers the dot`);
  }
  assert.deepEqual(bubbleAround({ left: 100, top: 100, width: 50, height: 20 }), { left: 86, top: 86, width: 78, height: 48 });
});

test("the pointer's bubble goes to the nearest thing within reach, and to nothing when there's nothing near", () => {
  const boxes = [
    { left: 100, top: 100, width: 40, height: 20 },
    { left: 150, top: 100, width: 40, height: 20 },
    { left: 700, top: 40, width: 500, height: 400 },
  ];
  assert.equal(bubbleFor({ x: 110, y: 110 }, boxes), 0);
  assert.equal(bubbleFor({ x: 160, y: 110 }, boxes), 1);
  assert.equal(bubbleFor({ x: 145, y: 110 }, boxes), 0, "between two, the nearer centre wins");
  assert.equal(bubbleFor({ x: 90, y: 90 }, boxes), 0, "a little outside still reaches it");
  assert.equal(bubbleFor({ x: 50, y: 50 }, boxes), null);
  assert.equal(bubbleFor({ x: 900, y: 200 }, boxes), 2, "a card is reached anywhere on it");
  assert.equal(bubbleFor({ x: 90, y: 90 }, boxes, 0), null);
});

test("the trail keeps the last few points of the last half second", () => {
  const points = Array.from({ length: 10 }, (_, i) => ({ x: i, y: i, at: 1000 + i * 50 }));
  assert.deepEqual(trailOf(points, 1450).map((point) => point.x), [4, 5, 6, 7, 8, 9]);
  assert.deepEqual(trailOf(points, 2000), []);
});

test("the remote's arrows move the pointer, faster when held and finer with Shift, and never off the wall", () => {
  assert.deepEqual(movePointer({ x: 640, y: 360 }, "ArrowRight", { repeat: false, shift: false }), { x: 670, y: 360 });
  assert.deepEqual(movePointer({ x: 640, y: 360 }, "ArrowUp", { repeat: true, shift: false }), { x: 640, y: 300 });
  assert.deepEqual(movePointer({ x: 640, y: 360 }, "ArrowLeft", { repeat: true, shift: true }), { x: 630, y: 360 });
  assert.deepEqual(movePointer({ x: 10, y: 710 }, "ArrowLeft", { repeat: true, shift: false }), { x: 0, y: 710 });
  assert.deepEqual(movePointer({ x: 1270, y: 710 }, "ArrowDown", { repeat: false, shift: false }), { x: 1270, y: 720 });
  assert.equal(movePointer({ x: 0, y: 0 }, "Enter", { repeat: false, shift: false }), null);
});

test("the pointer shows while it's being moved and fades after a while", () => {
  assert.equal(pointerShown(0, pointerIdleMs - 1), true);
  assert.equal(pointerShown(0, pointerIdleMs), false);
  assert.equal(pointerShown(-Infinity, 0), false, "before it's ever moved");
});

test("with a remote, OK picks each corner in turn and then the save button, and held arrows go faster", () => {
  assert.equal(nextCorner(null), 0);
  assert.deepEqual([0, 1, 2].map(nextCorner), [1, 2, 3]);
  assert.equal(nextCorner(3), "save");
  assert.deepEqual([cornerStep(false, false), cornerStep(true, false), cornerStep(false, true), cornerStep(true, true)], [1, 8, 10, 10]);
});

test("the debug counter counts the frames drawn in the last second", () => {
  assert.equal(framesASecond([0, 100, 500, 999, 1000, 1500], 1500), 3, "a frame exactly a second ago is out");
  assert.equal(framesASecond([], 0), 0);
});

/**
 * @param {Partial<import("./wall-cards.js").TrainRow>} fields
 * @returns {import("./wall-cards.js").TrainRow}
 */
function row(fields = {}) {
  return { leaves: "07:14", expected: "On time", late: false, cancelled: false, bus: false, platform: null, destination: null, arrives: "08:21", arrivesExpected: "On time", change: { arrives: "07:24", leaves: "07:33", expected: "On time", platform: "15", minutes: 9, bus: false }, tight: false, ...fields };
}

test("each train row shows its times, how late, and the change at the station between on a line of its own", () => {
  assert.deepEqual(trainRowView(row(), "Midtown"), { leaves: "07:14", leavesWas: null, arrives: "08:21", arrivesWas: null, platform: "", status: "On time", tone: "good", second: "Change at Midtown: 07:24 to 07:33, platform 15 (9 min)" });
  const late = trainRowView(row({ leaves: "07:44", expected: "07:51", late: true, arrives: "08:52", arrivesExpected: "08:59", change: { arrives: "08:01", leaves: "08:10", expected: "08:12", platform: "16", minutes: 9, bus: false } }), "Midtown");
  assert.deepEqual([late.leaves, late.leavesWas, late.arrives, late.arrivesWas, late.status, late.tone, late.second], ["07:51", "07:44", "08:59", "08:52", "7 min late", "warm", "Change at Midtown: 08:01 to 08:12, platform 16 (9 min)"]);
  assert.equal(trainRowView(row({ tight: true }), "Midtown").second, "Change at Midtown: 07:24 to 07:33, platform 15 (9 min). An earlier one if you run");
  assert.deepEqual([trainRowView(row({ change: { arrives: null, leaves: "07:33", expected: "On time", platform: null, minutes: null, bus: true } }), "Midtown").second], ["Change at Midtown: 07:33, by bus"]);
});

test("with trams on, a row gets the tram after the train on a line of its own, tight ones say so, none yet says so, a cancelled train gets none, and with trams off there's no tram part", () => {
  assert.equal(trainRowView(row({ tram: { leaves: "08:31", platform: null, minutes: 10, tight: false } }), "Midtown").tram, "Tram 08:31 (10 min)");
  assert.equal(trainRowView(row({ tram: { leaves: "08:25", platform: "B", minutes: 4, tight: true } }), "Midtown").tram, "Tram 08:25, platform B (4 min, tight)");
  assert.equal(trainRowView(row({ tram: null }), "Midtown").tram, "Tram: none on the board yet");
  assert.equal(trainRowView(row({ tram: null, tramScheduled: true }), "Midtown").tram, "Tram: no scheduled tram");
  assert.equal(trainRowView(row({ tram: { leaves: "08:31", platform: null, minutes: 10, tight: false, scheduled: true } }), "Midtown").tram, "Tram 08:31 (10 min, scheduled)");
  assert.equal(trainRowView(row({ tram: { leaves: "08:25", platform: null, minutes: 4, tight: true, scheduled: true } }), "Midtown").tram, "Tram 08:25 (4 min, tight, scheduled)");
  assert.equal("tram" in trainRowView(row({ cancelled: true, tram: null }), "Midtown"), false);
  assert.equal("tram" in trainRowView(row(), "Midtown"), false);
  const details = { kind: "trains", from: "Northgate", via: "Midtown", to: "Southend", rows: [row({ tram: { leaves: "08:31", platform: null, minutes: 10, tight: false } })], updates: 0 };
  assert.ok(isTrainDetails(details));
  assert.ok(isTrainDetails({ ...details, rows: [row({ tram: null })] }));
  for (const tram of [{ leaves: "08:31" }, { leaves: "08:31", platform: null, minutes: "10", tight: false }, "08:31"]) assert.equal(isTrainDetails({ ...details, rows: [{ ...row(), tram }] }), false);
});

test("a cancelled, delayed, bus or unknown train says so, and a plain board's row says where it's going", () => {
  const cancelled = trainRowView(row({ expected: "Cancelled", cancelled: true, change: null, arrives: null, arrivesExpected: null }), "Midtown");
  assert.deepEqual([cancelled.status, cancelled.tone, cancelled.second, cancelled.arrives], ["Cancelled", "warm", "", ""]);
  assert.deepEqual([trainRowView(row({ expected: "Delayed" }), "Midtown").status, trainRowView(row({ expected: "No time yet" }), "Midtown").tone, trainRowView(row({ bus: true }), "Midtown").status], ["Delayed", "muted", "On time, by bus"]);
  const plain = trainRowView(row({ change: null, arrives: null, arrivesExpected: null, platform: "2", destination: "Midtown" }), null);
  assert.deepEqual([plain.platform, plain.second, plain.arrives], ["2", "To Midtown", ""]);
  assert.equal(trainRowView(row({ change: null }), "Midtown").second, "No connection on the board yet");
  assert.equal(trainRowView(row({ expected: "Cancelled", cancelled: true, bus: true }), "Midtown").status, "Cancelled", "a cancelled bus is just cancelled");
});

test("a page's details are kept for a minute through a failed read, dropped at once when the hub says there are none or they're private, and never shown for another page or once old", () => {
  const empty = { id: null, details: null, at: "", goodAt: -Infinity };
  const good = nextDetails(empty, "train", { details: { kind: "trains" }, at: "2026-11-30T07:00:00.000Z" }, 1_000);
  assert.deepEqual(good, { id: "train", details: { kind: "trains" }, at: "2026-11-30T07:00:00.000Z", goodAt: 1_000 });
  assert.deepEqual(nextDetails(good, "train", undefined, 1_000 + detailKeptMs - 1), good, "a failed read keeps the last good ones a while");
  assert.deepEqual(nextDetails(good, "train", undefined, 1_000 + detailKeptMs), { id: "train", details: null, at: "", goodAt: -Infinity }, "but not for ever");
  assert.deepEqual(nextDetails(good, "train", null, 2_000).details, null, "a 403 or 404 drops them at once");
  assert.deepEqual(nextDetails(good, "server", undefined, 2_000).details, null, "a failed read for another page doesn't borrow them");
  assert.deepEqual([detailsShown(good, "train", 1_000 + detailKeptMs), detailsShown(good, "train", 1_000 + detailKeptMs + 1), detailsShown(good, "server", 2_000)], [{ kind: "trains" }, null, null], "old rows aren't shown when a card opens again later");
});

test("minutes late counts across midnight, and anything that isn't two clock times isn't counted", () => {
  assert.equal(minutesLate("07:44", "07:51"), 7);
  assert.equal(minutesLate("23:58", "00:03"), 5);
  assert.equal(minutesLate("07:44", "07:44"), 0);
  assert.equal(minutesLate("07:44", "07:40"), null, "early, or a time from before, isn't late");
  assert.equal(minutesLate("07:44", "Delayed"), null);
});

test("the train card's heading, its line under, and what an empty board says", () => {
  /** @type {import("./wall-cards.js").TrainDetails} */
  const details = { kind: "trains", from: "Northgate", via: "Midtown", to: "Southfield", rows: [row()], updates: 2 };
  const view = trainView(details, "07:02");
  assert.deepEqual([view.title, view.sub, view.empty, view.rows.length, view.plain], ["Northgate → Southfield", "Change at Midtown · 2 updates on the board · checked 07:02", null, 1, false]);
  assert.equal(trainView({ ...details, updates: 1 }, "").sub, "Change at Midtown · 1 update on the board");
  assert.equal(trainView({ ...details, rows: Array.from({ length: 6 }, () => row()) }, "").rows.length, 4, "at most four rows fit the card");
  const empty = trainView({ ...details, via: null, rows: [], updates: 0 }, "07:02");
  assert.deepEqual([empty.sub, empty.empty, empty.plain], ["checked 07:02", "Nothing on the board right now. It only looks about two hours ahead.", true]);
});

test("the train details are checked before the page uses them", () => {
  /** @type {import("./wall-cards.js").TrainDetails} */
  const details = { kind: "trains", from: "A", via: null, to: "B", rows: [row()], updates: 0 };
  assert.ok(isTrainDetails(details));
  for (const bad of [null, { ...details, kind: "server" }, { ...details, rows: "x" }, { ...details, rows: [{ ...row(), leaves: 7 }] }, { ...details, rows: [{ ...row(), change: { leaves: "07:33" } }] }, { ...details, updates: "2" }]) assert.equal(isTrainDetails(bad), false, JSON.stringify(bad));
});

test("when the picture turns to guest, details read in another mode stop showing at once, on every page, and are read again", () => {
  const held = { ...nextDetails({ id: null, details: null, at: "", goodAt: -Infinity }, "github", { details: { repos: ["private"] }, at: "2026-11-30T07:00:00.000Z" }, 1_000), madeIn: "normal" };
  const dropped = guestUnseen(held, "guest");
  assert.equal(detailsShown(dropped, "github", 1_001), null, "nothing private is left to draw before the next read");
  assert.equal(detailsDue({ ...dropped, fetchedAt: 1_000, mode: "normal" }, "github", 1_001, "guest"), true, "and it's read again straight away");
  assert.equal(guestUnseen(held, "normal"), held, "out of guest, nothing changes");
  assert.equal(guestUnseen(held, null), held);
  const inGuest = { ...held, madeIn: "guest" };
  assert.equal(guestUnseen(inGuest, "guest"), inGuest, "details read in guest mode stay");
  assert.equal(detailsShown(guestUnseen({ ...held, id: "health", madeIn: undefined }, "guest"), "health", 1_001), null, "details from before anything recorded a mode don't stay either");
});

test("the wall drops them before it draws a page, and remembers which mode each read was made in", () => {
  const js = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  const follow = js.slice(js.indexOf("function followDetails("), js.indexOf("function showMorning("));
  assert.ok(follow.indexOf("guestUnseen(detail, mode)") > -1 && follow.indexOf("guestUnseen(detail, mode)") < follow.indexOf("return;"), "before it decides whether a page is open");
  const read = js.slice(js.indexOf("async function readDetails("), js.indexOf("function followDetails("));
  assert.match(read, /nextDetails\(detail, id, got, Date\.now\(\)\), \{ fetchedAt: Date\.now\(\), madeIn: got === undefined \? detail\.madeIn : mode \}/);
  const taken = js.slice(js.indexOf("      state.picture = picture;"));
  assert.ok(taken.startsWith("      state.picture = picture;\n      Object.assign(detail, guestUnseen(detail, picture.mode));"), "as soon as a new picture is taken");
  const render = js.slice(js.indexOf("  followDetails(now);"));
  assert.ok(render.indexOf("followDetails(now);") < render.indexOf("showCard(now);"), "and before the open page is drawn");
});

test("an open page's details are read again every 30 seconds, and the phone's every 3, so found it shows soon", () => {
  assert.deepEqual([detailEvery("train"), detailEvery("today"), detailEvery("phone")], [30_000, 30_000, 3_000]);
});

test("the train explorer's page is read every 3 seconds like the phone's, so a train put up while it's open shows at once; the explorer keeps Realtime Trains' read a minute", () => {
  assert.equal(detailEvery("trainrun"), 3_000);
  assert.ok(detailPages.includes("trainrun"));
});

test("details are read again when they're old, for another page, or the mode has changed", () => {
  const held = { id: "network", fetchedAt: 1_000, mode: "normal" };
  assert.equal(detailsDue(held, "network", 2_000, "normal"), false);
  assert.equal(detailsDue(held, "network", 2_000, "guest"), true);
  assert.equal(detailsDue(held, "network", 2_000, null), true);
  assert.equal(detailsDue(held, "health", 2_000, "normal"), true);
  assert.equal(detailsDue(held, "network", 31_000, "normal"), true);
  assert.equal(detailsDue({ ...held, id: "phone" }, "phone", 4_000, "normal"), true);
});

test("an orbit item's words never reach past the stage's edges, whichever side they hang", () => {
  for (let x = 0; x <= stageSize.width; x += 10) {
    const left = wordsRoom(x, "left");
    const right = wordsRoom(x, "right");
    assert.ok(left >= 0 && left <= wordsWidth && right >= 0 && right <= wordsWidth);
    if (x - 24 - left < 0 && left > 0) assert.fail(`left words at ${x} start at ${x - 24 - left}`);
    if (x + 24 + right > stageSize.width && right > 0) assert.fail(`right words at ${x} end at ${x + 24 + right}`);
  }
  assert.equal(wordsRoom(200, "left"), 168);
  assert.equal(wordsRoom(259, "left"), wordsWidth);
  assert.equal(wordsRoom(1080, "right"), 168);
  assert.equal(wordsRoom(640, "top"), wordsWidth);
  assert.equal(wordsRoom(640, "bottom"), wordsWidth);
  assert.equal(itemBox(200, 375, "left").left, 200 - 24 - wordsWidth);
});

test("the wall sizes each item's words by the room its slot has, and the song title is clipped inside them", () => {
  const wallSource = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  const wallStyle = readFileSync(new URL("./wall.css", import.meta.url), "utf8");
  assert.match(wallSource, /element\.style\.setProperty\("--words-room", `\$\{wordsRoom\(slot\.x, slot\.side\)\}px`\);/);
  assert.match(wallStyle, /\n\.words \{[^}]*width: var\(--words-room, 200px\);/);
  assert.match(wallStyle, /\n\.item-value \{[^}]*max-width: 100%;/);
  assert.match(wallStyle, /\n\.item-note \{[^}]*max-width: 100%;/);
});

test("every page the wall reads details for is a name the hub knows, as a page, a tab or an old name, and every page whose details come only while it's open has them read here, cards from Claude aside", () => {
  const pages = readFileSync(new URL("../api/src/modules/wall/pages.ts", import.meta.url), "utf8");
  const tabs = readFileSync(new URL("../api/src/modules/wall/tabs.ts", import.meta.url), "utf8");
  const ids = [...pages.matchAll(/\{ id: "([a-z]+)", title: "/g), ...tabs.matchAll(/\{ (?:page: "[a-z]+", )?id: "([a-z]+)", /g)].map((found) => found[1]);
  ids.push(/export const phoneMoment = "([a-z]+)"/.exec(tabs)?.[1] ?? "");
  /** @param {string} name */
  const listed = (name) => [...(new RegExp(`export const ${name}: readonly string\\[\\] = \\[([^\\]]*)\\]`).exec(pages)?.[1] ?? "").matchAll(/"([a-z]+)"/g)].map((found) => found[1]);
  const openOnly = listed("openOnlyPages");
  const cardOnly = listed("cardOnlyPages");
  assert.ok(ids.length > 0 && openOnly.length > 0 && cardOnly.length > 0, "the lists were found");
  assert.equal(new Set(detailPages).size, detailPages.length);
  assert.deepEqual(detailPages.filter((id) => !ids.includes(id)), []);
  assert.deepEqual(openOnly.filter((id) => !cardOnly.includes(id) && !detailPages.includes(id)), []);
});

test("the same page opened again is due at once, whatever its timer says, and a page that hasn't moved waits for its timer", () => {
  const first = { page: { id: "map", title: "Folders", by: /** @type {"wand"} */ ("wand"), ageMs: 0 }, seenAt: 1_000, here: false };
  const second = { ...first, seenAt: 9_000 };
  const held = { id: "map", openFor: openKey(first), fetchedAt: 8_500, mode: null, details: {} };
  assert.equal(detailsDue(held, "map", 9_100, null), false, "by the timer alone it would wait");
  assert.equal(reopenedFor(held, "map", first), false);
  assert.equal(reopenedFor(held, "map", second), true, "another folder is another open");
  assert.equal(reopenedFor(held, "map", { ...first, page: { ...first.page, shownMs: 600_000 } }), false, "holding a page up longer isn't a new open");
  assert.equal(reopenedFor(held, "map", null), false, "the morning's trains have no open page");
  assert.equal(reopenedFor({ ...held, id: "train" }, "map", second), false, "another page's details are due by id already");
  assert.equal(openKey(null), "");
  assert.notEqual(openKey(first), openKey(second));
});

test("an answer asked for before the page moved is dropped, and only the newest read counts", () => {
  const held = { reads: 0, asking: false, askingFor: "" };
  Object.assign(held, readStarted(held, "map|map@1000"));
  const old = held.reads;
  assert.deepEqual(held, { reads: 1, asking: true, askingFor: "map|map@1000" });
  Object.assign(held, readStarted(held, "map|map@9000"));
  assert.equal(readCounts(held, old), false, "the first read's answer is ignored");
  assert.equal(readCounts(held, held.reads), true);
});

test("the wall asks again at once for a page opened again, without waiting for a read in flight, and drops that read's answer", () => {
  const js = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  const follow = js.slice(js.indexOf("function followDetails("), js.indexOf("function followRetry("));
  assert.match(follow, /if \(detail\.asking && detail\.askingFor === want\) return;\n  if \(reopenedFor\(detail, id, pages\.opened\)\) return void readDetails\(id, mode, want\);/);
  assert.ok(!/\|\| detail\.asking\) return;/.test(follow), "a read for another page no longer holds this one up");
  const read = js.slice(js.indexOf("async function readDetails("), js.indexOf("function followDetails("));
  assert.equal(read.match(/if \(!readCounts\(detail, read\)\) return;/g)?.length, 3, "after the reply, after its body and after a failure");
  assert.match(read, /finally \{\n    if \(readCounts\(detail, read\)\) detail\.asking = false;/);
  assert.ok(!read.includes("details: null"), "the old drawing stays until the new one comes");
});
