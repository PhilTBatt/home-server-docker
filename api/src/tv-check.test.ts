import assert from "node:assert/strict";
import { test } from "node:test";
import { checkFrom } from "./tv-check.js";

test("the check reads the TVs from the hub's own settings, and with no LG TV there it says what to add and calls nothing", async () => {
  const lines: string[] = [];
  assert.equal(await checkFrom({ PROJECTOR_TVS: "den@192.168.1.33" }, "", (line) => void lines.push(line)), false);
  assert.equal(await checkFrom({}, "", (line) => void lines.push(line)), false);
  assert.equal(await checkFrom({ PROJECTOR_TVS: "lg:bedroom@8.8.8.8" }, "", (line) => void lines.push(line)), false);
  assert.match(lines[0], /^No LG TV is set up\. Add lg:/);
  assert.equal(lines[1], lines[0]);
  assert.match(lines[2], /^PROJECTOR_TVS in api\/\.env can't be read/);
  assert.doesNotMatch(lines[2], /8\.8\.8\.8/);
});
