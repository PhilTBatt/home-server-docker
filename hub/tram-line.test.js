import assert from "node:assert/strict";
import { test } from "node:test";
import { isTramLeg, leaveWithTram, tramLine } from "./tram-line.js";

const tram = { leaves: "08:52", inMinutes: 20, destination: "Example Quay", platform: null, catch: 9, tight: false };

test("a journey with a tram says when it leaves and the minutes to change", () => {
  assert.equal(tramLine({ leaves: "07:14", tram }), "Then the 08:52 tram: 9 min to change");
  assert.equal(tramLine({ leaves: "07:14", tram: { ...tram, platform: "B" } }), "Then the 08:52 tram, platform B: 9 min to change");
});

test("a tight tram says so, and a journey whose tram isn't on the board yet says that", () => {
  assert.equal(tramLine({ tram: { ...tram, catch: 4, tight: true } }), "Then the 08:52 tram: only 4 min to change, so hurry");
  assert.equal(tramLine({ tram: null }), "Tram: none on the board yet");
});

test("a cancelled train, or one with no connection at all, gets no tram line, while a tight connection still does", () => {
  assert.equal(tramLine({ cancelled: true, best: null, tight: null, tram: null }), null);
  assert.equal(tramLine({ cancelled: true, best: {}, tight: null, tram }), null);
  assert.equal(tramLine({ cancelled: false, best: null, tight: null, tram: null }), null);
  assert.equal(tramLine({ cancelled: false, best: null, tight: {}, tram }), "Then the 08:52 tram: 9 min to change");
  assert.equal(tramLine({ cancelled: false, best: {}, tight: null, tram: null }), "Tram: none on the board yet");
});

test("with trams off there's no tram part, so the card is as it was, and a tram that isn't one is left out", () => {
  assert.equal(tramLine({ leaves: "07:14" }), null);
  assert.equal(tramLine(null), null);
  for (const bad of [{ ...tram, leaves: "8:52" }, { ...tram, catch: -1 }, { ...tram, catch: 1.5 }, { ...tram, tight: "no" }, { ...tram, platform: "x".repeat(11) }, [], "08:52"]) {
    assert.equal(isTramLeg(bad), false);
    assert.equal(tramLine({ tram: bad }), null);
  }
});

test("the leave line gets the tram only when there is one", () => {
  assert.equal(leaveWithTram("Leave at 07:05 for the 07:14", { tram }), "Leave at 07:05 for the 07:14, then the 08:52 tram");
  assert.equal(leaveWithTram("Leave at 07:05 for the 07:14", { tram: null }), "Leave at 07:05 for the 07:14");
  assert.equal(leaveWithTram("Leave at 07:05 for the 07:14", {}), "Leave at 07:05 for the 07:14");
  assert.equal(leaveWithTram(null, { tram }), null);
});
