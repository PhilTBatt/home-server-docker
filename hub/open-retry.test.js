// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { openGaveUp, openRetry, openRetryMs, openRetrying } from "./open-retry.js";

test("a page that can't reach the hub as it opens says so and tries again a few times, further apart, then says how to try again", () => {
  assert.deepEqual(openRetryMs, [1_000, 3_000, 8_000, 15_000]);
  assert.deepEqual(openRetry(0), { wait: 1_000, says: openRetrying });
  assert.deepEqual(openRetry(3), { wait: 15_000, says: openRetrying });
  assert.deepEqual(openRetry(4), { wait: null, says: openGaveUp });
  for (const odd of [-1, 1.5, Number.NaN, Infinity]) assert.deepEqual(openRetry(odd), { wait: null, says: openGaveUp });
  assert.doesNotMatch(openRetrying + openGaveUp, /[{}<>]/);
});

test("the phone page's first check is the one that retries, and the two sign-in pages say they couldn't reach the hub instead of staying on Loading", () => {
  const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  const check = app.slice(app.indexOf("async function checkLogin("), app.indexOf('loginForm.addEventListener("submit"'));
  assert.match(check, /async function checkLogin\(tries = 0\) \{\n  \/\*\* @type \{Response\} \*\/\n  let response;\n  try \{\n    const early = takeEarly\("\/api\/health"\);\n    response = early === null \? await fetch\("\/api\/health", \{ signal: within\(openWaitMs\) \}\) : await earlyWithin\(early, fromCopy\(window\) \? copyOpenMs : openWaitMs\)\.then\(\(got\) => got \?\? Promise\.reject\(new Error\("no answer"\)\)\);\n    if \(response\.status === 502 \|\| response\.status === 504\) throw new Error\("the hub is away"\);\n  \} catch \{\n    dropEarly\(\);\n    if \(await openKept\(\)\) return;\n    const again = openRetry\(tries\);\n    message\.textContent = again\.says;\n    if \(again\.wait !== null\) setTimeout\(\(\) => void checkLogin\(tries \+ 1\), again\.wait\);\n    return;\n  \}\n/);
  assert.match(app, /\nvoid checkLogin\(\);\n?$/);
  const google = readFileSync(new URL("./google.js", import.meta.url), "utf8");
  const spotify = readFileSync(new URL("./spotify.js", import.meta.url), "utf8");
  assert.match(google, /\nvoid loadStatus\(\)\.catch\(unreached\);\n/);
  assert.match(spotify, /  void finish\(address\)\.catch\(unreached\);\n\} else \{\n  void loadStatus\(\)\.catch\(unreached\);\n\}/);
  for (const page of [google, spotify]) assert.match(page, /function unreached\(\) \{\n  message\.textContent = openGaveUp;\n\}/);
});
