import assert from "node:assert/strict";
import { test } from "node:test";
import { activeMs, createWand, tapClaimMs, fireflyTitle, flickNeedsPage, gestureKeptMs, gestureKinds, gestureWrong, itemTitles, mostGestures, mostGesturesPerSecond, mostMovesPerSecond, moreTitle, mailTitle, mostScreens, moveWrong, pageOfPointing, pointingKeptMs, readGesture, readMove, readPointing, spotTitle, stepTitle, titleOf, twistNeedsTurns } from "./wand.js";
import { resolvePage } from "../wall/pages.js";

test("a move is exactly a whole seq from 0 and x and y from -1 to 1, and nothing else", () => {
  assert.deepEqual(readMove({ seq: 0, x: -1, y: 1 }), { seq: 0, x: -1, y: 1 });
  assert.deepEqual(readMove({ seq: 41, x: 0.25, y: -0 }), { seq: 41, x: 0.25, y: 0 });
  for (const body of [null, [], "x", { seq: 1, x: 0 }, { seq: 1, x: 0, y: 0, z: 0 }, { seq: -1, x: 0, y: 0 }, { seq: 1.5, x: 0, y: 0 }, { seq: "1", x: 0, y: 0 }, { seq: 2 ** 53, x: 0, y: 0 }, { seq: 1, x: 1.01, y: 0 }, { seq: 1, x: 0, y: -1.01 }, { seq: 1, x: Number.NaN, y: 0 }, { seq: 1, x: Infinity, y: 0 }, { seq: 1, x: "0", y: 0 }]) {
    assert.deepEqual(readMove(body), { refused: moveWrong }, JSON.stringify(body));
  }
});

test("a gesture is one of the six kinds, with a page only on a flick up and turns only on a twist", () => {
  for (const kind of ["tap", "flick-down", "hold-start", "hold-end"]) assert.deepEqual(readGesture({ seq: 3, kind }), { seq: 3, kind });
  assert.deepEqual(gestureKinds, ["tap", "flick-up", "flick-down", "twist", "hold-start", "hold-end"]);
  assert.deepEqual(readGesture({ seq: 4, kind: "flick-up", page: "server" }), { seq: 4, kind: "flick-up", page: "server" });
  assert.deepEqual(readGesture({ seq: 5, kind: "twist", turns: -0.25 }), { seq: 5, kind: "twist", turns: -0.25 });
  assert.deepEqual(readGesture({ seq: 4, kind: "flick-up" }), { refused: flickNeedsPage });
  assert.deepEqual(readGesture({ seq: 4, kind: "flick-up", page: "nowhere" }), { refused: flickNeedsPage });
  assert.deepEqual(readGesture({ seq: 4, kind: "flick-up", page: "canvas" }), { refused: flickNeedsPage }, "the card page opens only for a card, never by its name");
  assert.deepEqual(readGesture({ seq: 5, kind: "twist" }), { refused: twistNeedsTurns });
  assert.deepEqual(readGesture({ seq: 5, kind: "twist", turns: 1.5 }), { refused: twistNeedsTurns });
  for (const body of [null, { seq: 1 }, { seq: 1, kind: "wave" }, { seq: 1, kind: "Tap" }, { seq: -1, kind: "tap" }, { seq: 1, kind: "tap", page: "server" }, { seq: 1, kind: "tap", turns: 0.5 }, { seq: 1, kind: "flick-up", page: "server", turns: 0.1 }, { seq: 1, kind: "twist", turns: 0.1, page: "server" }, { seq: 1, kind: "hold-start", extra: true }]) {
    assert.deepEqual(readGesture(body), { refused: gestureWrong }, JSON.stringify(body));
  }
});

test("what the wall points at is a known item, a page's card, a firefly by number or none, and anything else is wrong", () => {
  assert.deepEqual(readPointing("card:server"), { kind: "card", key: "server" });
  assert.deepEqual(readPointing("item:music"), { kind: "item", key: "music" });
  assert.deepEqual(readPointing("firefly:11"), { kind: "firefly", key: "11" });
  assert.equal(readPointing("none"), null);
  assert.equal(readPointing("none:"), null);
  for (const text of ["", "card:", "card:nowhere", "item:jellyfin", "firefly:12", "firefly:01", "fit:fit", "card:Server", "card:server:x", `card:${"a".repeat(33)}`, "item:music ", "none:x"]) assert.equal(readPointing(text), "wrong", text);
});

test("a tab, a page's button and a thing in a drawing can be pointed at, and only a tab says which", () => {
  assert.deepEqual(readPointing("tab:memory"), { kind: "tab", key: "memory" });
  assert.deepEqual(readPointing("spot:spot"), { kind: "spot", key: "spot" });
  assert.deepEqual(readPointing("more:more"), { kind: "more", key: "more" });
  for (const text of ["tab:", "tab:Memory", "tab:a b", "spot:wednesday", "more:less", `tab:${"a".repeat(33)}`]) assert.equal(readPointing(text), "wrong", text);
  assert.equal(titleOf({ kind: "tab", key: "memory" }), "Memory");
  assert.deepEqual([titleOf({ kind: "tab", key: "server" }), titleOf({ kind: "tab", key: "server" }, true)], ["The city", "Server"], "Home has a tab of its own by that name");
  assert.equal(titleOf({ kind: "tab", key: "print" }), "Print");
  assert.equal(titleOf({ kind: "tab", key: "step-4" }), stepTitle, "words a screen sends are never shown");
  assert.deepEqual([titleOf({ kind: "spot", key: "spot" }), titleOf({ kind: "more", key: "more" })], [spotTitle, moreTitle]);
  assert.equal(pageOfPointing({ kind: "tab", key: "memory" }), "memory", "so a private one is hidden from guests like its page");
  for (const pointing of [{ kind: "tab", key: "outside" }, { kind: "spot", key: "spot" }, { kind: "more", key: "more" }] as const) assert.equal(pageOfPointing(pointing), null);
});

test("a place, one of its tiles and the inbox can be pointed at, and a private page's tile is hidden from guests like the page", () => {
  assert.deepEqual([readPointing("place:play"), readPointing("page:music"), readPointing("mail:mail")], [{ kind: "place", key: "play" }, { kind: "page", key: "music" }, { kind: "mail", key: "mail" }]);
  for (const text of ["place:shed", "place:music", "page:nowhere", "mail:inbox"]) assert.equal(readPointing(text), "wrong", text);
  assert.deepEqual([titleOf({ kind: "place", key: "play" }), titleOf({ kind: "page", key: "music" }), titleOf({ kind: "mail", key: "mail" })], ["Watch and play", "Now playing", mailTitle]);
  assert.deepEqual([pageOfPointing({ kind: "page", key: "music" }), pageOfPointing({ kind: "place", key: "play" }), pageOfPointing({ kind: "mail", key: "mail" })], ["music", null, null]);
});

test("a pointing's title is fixed by the hub, never sent by a screen, and only cards and items name a page", () => {
  assert.equal(titleOf({ kind: "card", key: "server" }), "The server");
  assert.equal(titleOf({ kind: "item", key: "reminder" }), "Reminder");
  assert.equal(titleOf({ kind: "firefly", key: "3" }), fireflyTitle);
  for (const [key, title] of Object.entries(itemTitles)) {
    assert.ok(resolvePage(key) !== null, `${key} still opens something`);
    assert.ok(title.length <= 80);
  }
  assert.equal(pageOfPointing({ kind: "item", key: "train" }), "train");
  assert.equal(pageOfPointing({ kind: "card", key: "brain" }), "brain");
  assert.equal(pageOfPointing({ kind: "firefly", key: "2" }), null);
  assert.equal(pageOfPointing(null), null);
});

test("only the newest move is kept, an older or repeated seq is ignored, and a fresh start is taken once the wand has gone quiet", () => {
  const wand = createWand();
  assert.deepEqual(wand.view(-1, 0), { seq: 0, at: null, x: 0, y: 0, active: false, gestures: [] });
  assert.deepEqual(wand.move({ seq: 10, x: 0.5, y: -0.5 }, 1_000), { seq: 1, kept: true });
  assert.deepEqual(wand.move({ seq: 9, x: 0.9, y: 0.9 }, 1_010), { seq: 1, kept: false });
  assert.deepEqual(wand.move({ seq: 10, x: 0.9, y: 0.9 }, 1_020), { seq: 1, kept: false });
  assert.deepEqual(wand.view(-1, 1_030), { seq: 1, at: new Date(1_000).toISOString(), x: 0.5, y: -0.5, active: true, gestures: [] });
  assert.deepEqual(wand.move({ seq: 11, x: 0.1, y: 0.2 }, 1_040), { seq: 2, kept: true });
  assert.equal(wand.view(-1, 1_040 + activeMs - 1).active, true);
  assert.equal(wand.view(-1, 1_040 + activeMs).active, false);
  assert.deepEqual(wand.move({ seq: 1, x: -0.3, y: 0 }, 1_040 + activeMs), { seq: 3, kept: true }, "a reloaded phone counting from 1 again is taken");
  assert.deepEqual(wand.tally(), { moves: 3, stale: 2, refused: 0, gestures: {} });
  assert.deepEqual(wand.tally(), { moves: 0, stale: 0, refused: 0, gestures: {} });
  wand.close();
});

test("up to 60 moves in any second are taken and more are refused, and they're taken again a second later", () => {
  const wand = createWand();
  for (let i = 0; i < mostMovesPerSecond; i++) assert.notEqual(wand.move({ seq: i, x: 0, y: 0 }, 5_000 + i * 10), "busy");
  assert.equal(wand.move({ seq: 100, x: 0, y: 0 }, 5_599), "busy");
  assert.equal(wand.view(-1, 5_599).seq, mostMovesPerSecond);
  assert.notEqual(wand.move({ seq: 101, x: 0, y: 0 }, 6_000), "busy");
  assert.equal(wand.tally().refused, 1);
  wand.close();
});

test("gestures are kept 10 seconds and the last 20, given after the seq a screen saw, and a repeated one is ignored", () => {
  const wand = createWand();
  assert.deepEqual(wand.gesture({ seq: 1, kind: "tap" }, 0), { seq: 1, kept: true });
  assert.deepEqual(wand.gesture({ seq: 1, kind: "tap" }, 10), { seq: 1, kept: false }, "a retry of the same gesture isn't done twice");
  assert.deepEqual(wand.gesture({ seq: 2, kind: "twist", turns: 0.5 }, 20), { seq: 2, kept: true });
  assert.deepEqual(wand.gesture({ seq: 3, kind: "flick-up", page: "server" }, 30), { seq: 3, kept: true });
  assert.deepEqual(wand.view(1, 40).gestures, [{ seq: 2, kind: "twist", turns: 0.5 }, { seq: 3, kind: "flick-up", page: "server" }]);
  assert.deepEqual(wand.view(3, 40).gestures, []);
  assert.deepEqual(wand.view(99, 40).gestures.map((one) => one.seq), [1, 2, 3], "a screen that saw a seq from before a restart gets everything kept");
  assert.deepEqual(wand.view(-1, gestureKeptMs + 15).gestures.map((one) => one.seq), [2, 3]);
  assert.deepEqual(wand.view(-1, gestureKeptMs + 30).gestures, []);
  const many = createWand();
  for (let i = 0; i < 30; i++) many.gesture({ seq: i, kind: "hold-start" }, i * 200);
  const kept = many.view(-1, 29 * 200).gestures;
  assert.equal(kept.length, mostGestures);
  assert.equal(kept[0].seq, 11);
  assert.deepEqual(many.tally().gestures, { "hold-start": 30 });
  wand.close();
  many.close();
});

test("a tap sets off one thing, once, on the first screen to ask, and only while it's new; no other gesture does", () => {
  const wand = createWand();
  assert.equal(wand.claimTap(1_000), "no");
  wand.gesture({ seq: 1, kind: "flick-down" }, 1_000);
  assert.equal(wand.claimTap(1_001), "no");
  wand.gesture({ seq: 2, kind: "tap" }, 2_000);
  assert.deepEqual([wand.claimTap(2_100), wand.claimTap(2_200)], ["yes", "already"], "two screens draw the same tap");
  assert.equal(wand.claimTap(2_001 + tapClaimMs), "already", "a screen that draws it late too");
  wand.gesture({ seq: 2, kind: "tap" }, 2_300);
  assert.equal(wand.claimTap(2_400), "already", "the same tap sent twice is one");
  wand.gesture({ seq: 3, kind: "tap" }, 9_000);
  assert.equal(wand.claimTap(9_001 + tapClaimMs), "no", "too late");
  wand.close();
});

test("up to 10 gestures a second are taken and more are refused", () => {
  const wand = createWand();
  for (let i = 0; i < mostGesturesPerSecond; i++) assert.notEqual(wand.gesture({ seq: i, kind: "tap" }, i), "busy");
  assert.equal(wand.gesture({ seq: 50, kind: "tap" }, 500), "busy");
  assert.notEqual(wand.gesture({ seq: 51, kind: "tap" }, 1_000), "busy");
  wand.close();
});

test("the newest pointing from any screen is kept for 10 seconds, with at most four screens remembered", () => {
  const wand = createWand();
  assert.equal(wand.pointed(0), null);
  wand.point("wall", { kind: "card", key: "server" }, 0);
  wand.point("tv", { kind: "item", key: "music" }, 100);
  assert.deepEqual(wand.pointed(200), { kind: "item", key: "music" });
  wand.point("wall", { kind: "firefly", key: "1" }, 300);
  assert.deepEqual(wand.pointed(300), { kind: "firefly", key: "1" });
  assert.deepEqual(wand.pointed(300 + pointingKeptMs - 1), { kind: "firefly", key: "1" });
  assert.equal(wand.pointed(300 + pointingKeptMs), null);
  wand.point("wall", null, 400);
  assert.equal(wand.pointed(500), null, "pointing at nothing is kept too");
  for (let i = 0; i < mostScreens + 2; i++) wand.point(`s${i}`, { kind: "card", key: "deals" }, 1_000 + i);
  wand.point("s0", { kind: "card", key: "train" }, 900);
  assert.deepEqual(wand.pointed(1_100), { kind: "card", key: "deals" });
  wand.close();
});

test("a waiting screen is woken by a move, and again when the wand goes quiet", async () => {
  const wand = createWand({ activeMs: 30 });
  const signal = new AbortController().signal;
  const started = Date.now();
  const woken = wand.waitForChange(0, 5_000, signal);
  setTimeout(() => wand.move({ seq: 1, x: 0, y: 0 }, Date.now()), 10);
  await woken;
  assert.equal(wand.seq(), 1);
  await wand.waitForChange(1, 5_000, signal);
  assert.equal(wand.seq(), 2, "going quiet is a change a screen hears about");
  assert.ok(Date.now() - started < 1_000);
  wand.close();
});
