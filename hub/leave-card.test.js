import assert from "node:assert/strict";
import { test } from "node:test";
import { isLeaveView, leaveLine, onMyWayShown, onMyWayStep, wantsOnMyWay } from "./leave-card.js";

const real = { state: "waiting", day: "2026-12-01", usual: "07:14", train: "07:14", expected: "07:17", platform: "2", usualCancelled: false, leaveAt: "07:05", lastCall: null, stoppedBy: null, board: "live" };

test("the API's GET /trains/leave reply is accepted, and odd ones are refused", () => {
  assert.equal(isLeaveView(real), true);
  for (const bad of [null, [], "x", { ...real, state: "gone" }, { ...real, usual: "7:14" }, { ...real, train: 714 }, { ...real, platform: "x".repeat(11) }, { ...real, usualCancelled: "no" }, { ...real, stoppedBy: "bus" }, { ...real, leaveAt: undefined }]) assert.equal(isLeaveView(bad), false, JSON.stringify(bad));
});

test("the card says when to leave, then that it's time, and that he's on his way; nothing on other days or once the train's gone", () => {
  const early = new Date("2026-12-01T07:04:59.000Z");
  assert.equal(leaveLine(real, early), "Leave at 07:05 for the 07:14, expected 07:17");
  assert.equal(leaveLine({ ...real, bus: true }, early), "Leave at 07:05 for the 07:14, a replacement bus, expected 07:17");
  assert.equal(leaveLine({ ...real, lastCall: "07:09" }, new Date("2026-12-01T07:05:00.000Z")), "Time to go for the 07:14, expected 07:17, last call 07:09", "the time has come, whether or not the phone could be told");
  assert.equal(leaveLine(real, new Date("2026-07-01T06:04:00.000Z")), "Leave at 07:05 for the 07:14, expected 07:17", "London's clock, in summer too");
  assert.equal(leaveLine(real, new Date("2026-07-01T06:05:00.000Z")), "Time to go for the 07:14, expected 07:17");
  assert.equal(leaveLine({ ...real, expected: "07:29", train: "07:29", usualCancelled: true, leaveAt: "07:13" }, early), "The 07:14 is cancelled. Leave at 07:13 for the 07:29");
  assert.equal(leaveLine({ ...real, expected: "07:29", train: "07:29", slowBus: "07:14", leaveAt: "07:13" }, early), "The 07:14 is a bus and gets in no sooner. Leave at 07:13 for the 07:29");
  assert.equal(leaveLine({ ...real, state: "sent", expected: "07:14", lastCall: "07:02" }), "Time to go for the 07:14, last call 07:02");
  assert.equal(leaveLine({ ...real, state: "stopped", stoppedBy: "tap" }, early), "On your way");
  assert.equal(leaveLine({ ...real, state: "stopped", stoppedBy: "tap" }, new Date("2026-12-01T10:14:00.000Z")), "On your way", "three hours after his train is still the way there");
  assert.equal(leaveLine({ ...real, state: "stopped", stoppedBy: "tap" }, new Date("2026-12-01T10:15:00.000Z")), null, "he isn't on his way all day");
  assert.equal(leaveLine({ ...real, state: "stopped", stoppedBy: "home" }, early), "On your way: your phone left the Wi-Fi");
  assert.equal(leaveLine({ ...real, state: "done" }), null);
  assert.equal(leaveLine({ ...real, state: "off today" }), null);
  assert.deepEqual(["waiting", "sent", "stopped", "done", "off today"].map((state) => onMyWayShown({ ...real, state: /** @type {any} */ (state) })), [true, true, false, false, false]);
});

test("only the notification's own address asks for On my way", () => {
  assert.equal(wantsOnMyWay("#on-my-way"), true);
  for (const hash of ["", "#home", "#on-my-way-now", "#ON-MY-WAY"]) assert.equal(wantsOnMyWay(hash), false, hash);
});

test("the notification's On my way, opening an app that's already open, sends at once when logged in, after logging in otherwise, and nothing for other addresses", () => {
  assert.equal(onMyWayStep("#on-my-way", true), "send");
  assert.equal(onMyWayStep("#on-my-way", false), "later");
  assert.equal(onMyWayStep("#home", true), null);
  assert.equal(onMyWayStep("", false), null);
});
