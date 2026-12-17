import assert from "node:assert/strict";
import { test } from "node:test";
import { findingsWords, researchWordIn } from "./research-words.js";

test("what did you find, and the ways of asking how the research is going, are his code's words, with or without Jarvis and fillers", () => {
  for (const said of ["what did you find", "Jarvis, what did you find?", "Hey Jarvis, what did you find out", "what have you found so far?", "How's the research going?", "is the research done yet", "OK Jarvis what did the research say", ...findingsWords]) assert.deepEqual(researchWordIn(said), { kind: "findings" }, said);
  for (const said of ["what did you find in my notes about the boiler", "research the best TV", "find my phone", "what did you say", "what did you find on the map"]) assert.equal(researchWordIn(said), null, said);
});
