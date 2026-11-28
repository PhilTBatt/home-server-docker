// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { agoOf, clockOf, isPhonePage, phoneView } from "./wall-phone.js";

/**
 * @param {Partial<import("./wall-phone.js").PhonePage>} [over]
 * @returns {import("./wall-phone.js").PhonePage}
 */
function page(over = {}) {
  return { kind: "phone", ring: "repeat", limit: 30, ringing: { ms: 14_200, sends: 3, failed: 0 }, last: { how: "found", seconds: 41, minutesAgo: 125 }, ...over };
}

test("the phone page is checked before it's drawn", () => {
  assert.equal(isPhonePage(page()), true);
  const good = page();
  for (const bad of [
    null,
    { ...good, kind: "today" },
    { ...good, ring: "loud" },
    { ...good, limit: 0 },
    { ...good, ringing: { ms: 30_001, sends: 1, failed: 0 } },
    { ...good, ringing: { ms: 1.5, sends: 1, failed: 0 } },
    { ...good, ringing: { ms: 1, sends: -1, failed: 0 } },
    { ...good, last: { how: "lost", seconds: 1, minutesAgo: 0 } },
    { ...good, last: { how: "found", seconds: 1.5, minutesAgo: 0 } },
    { ...good, last: { how: "found", seconds: 1, minutesAgo: -1 } },
  ]) assert.equal(isPhonePage(bad), false, JSON.stringify(bad));
  assert.equal(isPhonePage({ ...good, ringing: null, last: null }), true);
  assert.equal(isPhonePage({ ...good, ring: "once", ringing: null, last: { how: "once", seconds: null, minutesAgo: 3 } }), true);
});

test("times read as minutes and seconds, and how long ago in plain words", () => {
  assert.deepEqual([clockOf(0), clockOf(14), clockOf(61), clockOf(120)], ["0:00", "0:14", "1:01", "2:00"]);
  assert.deepEqual([agoOf(0), agoOf(1), agoOf(59), agoOf(60), agoOf(125)], ["just now", "1 minute ago", "59 minutes ago", "1 hour ago", "2 hours ago"]);
});

test("while it rings, the time counts on from the last read, never past its limit, with how to stop it and how the last one ended", () => {
  const view = phoneView(page(), 3_400);
  assert.deepEqual(view, {
    title: "Ringing your phone",
    big: "0:17",
    sub: "so far, of 0:30",
    steps: [{ text: "Sent to your phone", state: "done" }, { text: "Sent 3 times, again every 5 seconds", state: "now" }],
    hint: "Say \u201cfound it\u201d to stop",
    last: "Last time: found in 0:41, 2 hours ago",
    ringing: true,
    note: "The hub can\u2019t hear your phone, so there\u2019s no distance to it yet: how it could be measured is in the plan. The API forgets the last ring when it restarts.",
  });
  assert.equal(phoneView(page(), 60_000).big, "0:30");
  assert.equal(phoneView(page(), -5_000).big, "0:14", "a wall clock behind the read doesn't count back");
  assert.equal(phoneView(page(), 800).big, "0:15", "the read's milliseconds count, so the next second comes on time");
  const clear = phoneView(page({ ring: "clear", ringing: { ms: 2_000, sends: 1, failed: 2 }, last: null }), 0);
  assert.equal(clear.title, "Finding your phone", "sent once and left showing, so it doesn't say it's still ringing");
  assert.deepEqual(clear.steps.map((step) => [step.text, step.state]), [["Sent to your phone", "done"], ["Waiting for \u201cfound it\u201d, or its time", "now"], ["2 didn\u2019t get through", "warn"]]);
  assert.equal(clear.last, null);
  assert.equal(phoneView(page({ ringing: { ms: 0, sends: 1, failed: 0 } }), 0).steps[1].text, "Sent once, again every 5 seconds");
});

test("after it rings, the page says how it ended: found, its time up, or sent once", () => {
  const found = phoneView(page({ ringing: null, last: { how: "found", seconds: 23, minutesAgo: 0 } }), 0);
  assert.deepEqual([found.title, found.big, found.sub, found.hint, found.ringing], ["Found it", "0:23", "to find it, just now", null, false]);
  assert.deepEqual(found.steps.map((step) => step.state), ["done", "done"]);
  const time = phoneView(page({ ringing: null, last: { how: "time", seconds: 30, minutesAgo: 5 } }), 0);
  assert.deepEqual([time.title, time.big, time.sub, time.hint], ["Time\u2019s up, not found", "0:30", "and it wasn\u2019t found, 5 minutes ago", "Say \u201cfind my phone\u201d to ring it again"]);
  assert.deepEqual(time.steps.map((step) => [step.text, step.state]), [["Sent to your phone", "done"], ["Its time ran out", "todo"]]);
  const once = phoneView(page({ ring: "once", ringing: null, last: { how: "once", seconds: null, minutesAgo: 1 } }), 0);
  assert.deepEqual([once.title, once.big, once.sub, once.hint, once.steps.length], ["Sent to your phone", "Once", "it rings once, 1 minute ago", null, 1]);
  const none = phoneView(page({ ringing: null, last: null }), 0);
  assert.deepEqual([none.title, none.big, none.sub, none.steps, none.hint], ["Your phone hasn\u2019t been rung", "", "since the API last started", [], "Say \u201cfind my phone\u201d to ring it"]);
});
