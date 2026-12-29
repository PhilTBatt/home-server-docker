// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { words } from "./circuits-first-start-bench.js";
import { bench, files } from "./circuits-pico-bench.js";

test("whatever the trouble and however long the Wi-Fi's name, the words fit the screen; with two Wi-Fis it doesn't speak until both have been tried, and names the one that's wrong", () => {
  const run = bench(words, { "st7789.py": files.boardShared["st7789.py"], "screen_says.py": files.boardShared["screen_says.py"] });
  assert.equal(run.until(() => run.state.ended, 60), true, run.state.text);
  assert.equal(run.state.error, null, run.state.text);
  const [fits, trying, neither, neitherNew, phone, home, spaced] = run.lines();
  assert.match(fits, /^tall (?:\d\d|1\d\d|2[0-3]\d|240) wide True$/);
  assert.equal(trying, 'No Wi-Fi|"HOME-NET"|Trying to join it.', "away from home the first one's never there, so that alone is no trouble");
  assert.equal(neither, 'No Wi-Fi|called|"HOME-NET"|"Phone"|Is either one on,|and near enough?');
  assert.equal(neitherNew, 'No Wi-Fi|called|"HOME-NET"|"Phone"|Names right? If|not, tap Set it up|again.');
  assert.ok(phone.startsWith('Wrong|password for|"Phone"|') && home.startsWith('Wrong|password for|"HOME-NET"|'), `${phone}\n${home}`);
  assert.ok(spaced.includes('"HOME-NET "'), "a space a phone's keyboard put on the end can be seen");
});
