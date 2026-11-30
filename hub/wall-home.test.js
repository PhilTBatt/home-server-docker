// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { arrivedOf, mostArrivals } from "./wall-home.js";
import { restingNow, signKey } from "./wall-standby.js";

const fixture = {"at":"2026-11-29T15:35:44.152Z","clock":"15:35","day":"Sunday afternoon","phase":"daytime","mode":null,"modeUntil":null,"speaking":"wobble","remote":false,"wand":false,"weatherTop":"off","standby":20,"notes":null,"music":null,"items":[{"key":"server","label":"Server","value":"0/0","note":"all good","colour":"mint","needs":false},{"key":"backup","label":"Backup","value":"never","note":"not run yet","colour":"grey","needs":false},{"key":"alerts","label":"Alerts","value":"0","note":"nothing waiting","colour":"grey","needs":false}],"train":null,"timers":[],"playing":null,"morning":null,"arrived":2};

/**
 * @param {number | null} arrived
 * @returns {import("./wall-standby.js").Signs}
 */
function signs(arrived) {
  return { jarvisSeq: 4, activity: "waiting", opened: null, movedAt: -Infinity, mode: "normal", playing: null, morningOn: false, timerSoon: false, fitting: false, arrived };
}

test("the API's real picture with WHO_HOME=on gives its count of arrivals", () => {
  assert.equal(arrivedOf(fixture), 2);
});

test("a picture without arrived, or with a bad one, gives none", () => {
  const { arrived: _gone, ...off } = fixture;
  assert.equal(arrivedOf(off), null);
  for (const bad of [-1, 1.5, "2", null, true, Number.NaN, Infinity, mostArrivals + 1]) assert.equal(arrivedOf({ ...fixture, arrived: bad }), null, String(bad));
  assert.equal(arrivedOf(null), null);
  assert.equal(arrivedOf("x"), null);
});

test("a new arrival is a sign someone's there, so the resting wall wakes, and the same count isn't", () => {
  assert.notEqual(signKey(signs(3)), signKey(signs(2)));
  assert.equal(signKey(signs(2)), signKey(signs(2)));
  const { arrived: _none, ...before } = signs(null);
  assert.equal(signKey(before), signKey(signs(null)), "with it off the signs are as before");
  const resting = { minutes: 20, lastSignAt: 0, now: 30 * 60_000, signs: signs(2) };
  assert.equal(restingNow(resting), true);
  assert.equal(restingNow({ ...resting, lastSignAt: resting.now }), false, "the arrival's sign resets the quiet minutes");
});

test("in away mode a new arrival wakes the wall for a short while, then it rests again, and the first count seen or a lower one doesn't", async () => {
  const { arrivalWakeMs, arrivedNow, wakeLook } = await import("./wall-home.js");
  const { modeLook, restMinutes, restsNow } = await import("./wall-modes.js");
  const away = modeLook({ ...fixture, mode: "away", modeLooks: { held: 0, sessions: null } });
  assert.equal(away.rest, true);
  assert.equal(arrivedNow(null, 2), false, "the first picture's count is no arrival");
  assert.equal(arrivedNow(2, 2), false);
  assert.equal(arrivedNow(2, null), false);
  assert.equal(arrivedNow(3, 0), false, "the API restarted");
  assert.equal(arrivedNow(2, 3), true);
  const arrivedAt = 100_000;
  /** @param {number} now */
  const rests = (now) => {
    const look = wakeLook(away, arrivedAt, now);
    return restsNow(restingNow({ minutes: restMinutes(20, look), lastSignAt: arrivedAt, now, signs: signs(3) }), look, false);
  };
  assert.equal(rests(arrivedAt), false, "awake as he comes in");
  assert.equal(rests(arrivedAt + arrivalWakeMs - 1), false);
  assert.equal(rests(arrivedAt + arrivalWakeMs), true, "away rests again after the short wake");
  assert.equal(wakeLook(away, -Infinity, arrivedAt), away, "no arrival, no change");
  const normal = modeLook({ ...fixture, mode: "normal", modeLooks: { held: 0, sessions: null } });
  assert.equal(wakeLook(normal, arrivedAt, arrivedAt), normal, "other modes rest by the quiet minutes as before");
  const js = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  assert.match(js, /if \(arrivedNow\(state\.arrivedSeen, signs\.arrived\)\) state\.arrivedAt = now;/);
  assert.match(js, /const restLook = wakeLook\(look, state\.arrivedAt, now\);/);
  assert.match(js, /restsNow\(restingNow\(\{ minutes: restMinutes\(picture\?\.standby \?\? null, restLook\), lastSignAt: state\.signAt, now, signs \}\), restLook, /);
});
