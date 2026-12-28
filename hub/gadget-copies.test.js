// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("the hub's and the API's gadget format is the same file, byte for byte", () => {
  const hub = readFileSync(new URL("./src/gadget/format.ts", import.meta.url));
  const api = readFileSync(new URL("../api/src/modules/gadgetstudio/format.ts", import.meta.url));
  assert.ok(hub.length > 0);
  assert.ok(hub.equals(api), "hub/src/gadget/format.ts and api/src/modules/gadgetstudio/format.ts differ: copy the hub's over the API's");
});

test("the format imports nothing and uses no DOM or Node API, so the phone and the API read a gadget the same way", () => {
  const source = readFileSync(new URL("./src/gadget/format.ts", import.meta.url), "utf8");
  assert.doesNotMatch(source, /^import /m);
  assert.doesNotMatch(source, /\b(document|window|process|Buffer|require|globalThis|fetch|localStorage|eval|Function)\b/);
});
