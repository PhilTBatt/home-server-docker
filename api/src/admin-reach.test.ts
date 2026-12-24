import assert from "node:assert/strict";
import { test } from "node:test";
import { readAdminReach } from "./config.js";

test("who can open the admin pages is only ever one of Caddy's two words, and anything else is not known, never guessed", () => {
  assert.deepEqual(["lan", "tailnet"].map(readAdminReach), ["lan", "tailnet"]);
  for (const odd of [undefined, "", "Tailnet", "tailnet ", "wan", "on"]) assert.equal(readAdminReach(odd), null, String(odd));
});
