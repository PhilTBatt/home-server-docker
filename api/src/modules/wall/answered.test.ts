import assert from "node:assert/strict";
import { test } from "node:test";
import { answeredKeptMs, createAnswered } from "./answered.js";

test("one whole number is kept for a few hours, and anything else is refused", () => {
  const answered = createAnswered();
  assert.equal(answered.view(0), null);
  assert.deepEqual(answered.tell({ answered: 412 }, 1000), { answered: 412 });
  for (const bad of [null, [], "412", 412, {}, { answered: "412" }, { answered: -1 }, { answered: 1.5 }, { answered: 1_000_001 }, { answered: 1, words: "what he asked" }]) assert.ok("refused" in answered.tell(bad, 2000), JSON.stringify(bad));
  assert.equal(answered.view(1000 + answeredKeptMs), 412);
  assert.equal(answered.view(1001 + answeredKeptMs), null);
  assert.equal(answered.view(0), null);
});
