import assert from "node:assert/strict";
import { test } from "node:test";
import { validXboxKey, xboxEveryMs, xboxHistoryEveryMs } from "./settings.js";

test("XBOX_API_KEY takes 16 to 200 printable characters with no spaces", () => {
  assert.ok(validXboxKey("test-xbox-key-0123456789abcdef"));
  for (const bad of ["", "short", "test xbox key 0123456789", "test-xbox-key-0123456789abcdef\n", "x".repeat(201), "test-xbox-key-0123456789\u00e9"]) assert.ok(!validXboxKey(bad), JSON.stringify(bad));
});

test("presence is read every 5 minutes, about 12 calls an hour, and the title history every 30", () => {
  assert.equal(xboxEveryMs, 300_000);
  assert.equal(xboxHistoryEveryMs, 1_800_000);
});
