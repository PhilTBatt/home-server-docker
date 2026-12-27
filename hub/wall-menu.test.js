// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { moreQuery, moreWord, refusedFrom, refusedMostChars, refusedMostMs } from "./wall-menu.js";

const wallJs = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
const apiWords = readFileSync(new URL("../api/src/modules/gadgets/refused-words.ts", import.meta.url), "utf8");

test("a screen says whether the page it has up draws a Tell me more as one of two fixed words, only in the new look, and asks again when that changes", () => {
  assert.deepEqual([moreWord(true, [{ kind: "tab" }, { kind: "more" }]), moreWord(true, [{ kind: "tab" }]), moreWord(true, []), moreWord(false, [{ kind: "more" }])], ["yes", "no", "no", null]);
  assert.deepEqual([moreQuery("yes"), moreQuery("no"), moreQuery(null), moreQuery(/** @type {never} */ ("<b>"))], ["&more=yes", "&more=no", "", ""]);
  assert.match(wallJs, /if \(moreWord\(newLook\.covers\(\), targets\(\)\) !== moreTold\.word\) moreTold\.again\.abort\(\);/, "the tick drops a read that said the wrong thing");
  assert.match(wallJs, /if \(again\.signal\.aborted\) continue;\n      state\.jarvisFailures\+\+;/, "and a read dropped for that is asked again at once, never counted as the hub failing");
  assert.doesNotMatch(wallJs, /AbortSignal\.any/);
});

test("a refused press's words come with the pad in one exact shape, no longer than the hub sends and no longer lived than its three seconds", () => {
  const pad = { at: null, pick: 0, more: 0 };
  const said = "Hold to talk is switched off";
  assert.deepEqual(refusedFrom({ ...pad, refused: { said, leftMs: 3_000 } }), { said, leftMs: 3_000 });
  for (const refused of [null, undefined, said, {}, { said }, { said, leftMs: 3_001 }, { said, leftMs: -1 }, { said, leftMs: 1.5 }, { said: "", leftMs: 5 }, { said: "x".repeat(refusedMostChars + 1), leftMs: 5 }, { said, leftMs: 5, more: 1 }]) assert.equal(refusedFrom({ ...pad, refused }), null, JSON.stringify(refused));
  for (const odd of [null, undefined, "pad", 4, []]) assert.equal(refusedFrom(odd), null);
  assert.equal(Number(/export const refusedShownMs = ([\d_]+);/.exec(apiWords)?.[1].replace(/_/g, "")), refusedMostMs);
  assert.match(apiWords, /export type RefusedView = \{ refused\?: \{ said: string; leftMs: number \} \};/);
});
