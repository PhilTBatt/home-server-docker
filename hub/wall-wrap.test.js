// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { toldApart, wideOf, wrapped, wrappedNames } from "./wall-wrap.js";

const fit = { px: 15, room: 224, most: 3 };

test("a line is never wider than its room, whatever the letters, and no letter is lost", () => {
  const names = ["card-game", "a-really-long-project-name-that-goes-on-and-on-until-sixty-xx", "SupercalifragilisticexpialidociousLedMatrixControllerFirmware1", "w".repeat(60), "M".repeat(60), "i".repeat(60), "caf\u00e9-\u00fcber-na\u00efve-".repeat(3), "\u{1f600}".repeat(20), "two words and a few more of them in a row", "-", "a_b.c/d"];
  for (const name of names) {
    const lines = wrapped(name, fit);
    for (const line of lines) assert.ok(wideOf(line, fit.px) <= fit.room, `${name}: ${line}`);
    assert.equal(lines.join("").replace(/\s/g, ""), name.replace(/\s/g, ""), name);
  }
  assert.deepEqual(wrapped("card-game", fit), ["card-game"]);
  assert.deepEqual(wrapped("a-really-long-project-name-here", fit), ["a-really-long-project-name-", "here"], "it breaks after a dash, not part way through a word");
  assert.deepEqual(wrapped("", fit), []);
});

test("60 letters with no spaces fit three lines whole", () => {
  for (const name of ["a-really-long-project-name-that-goes-on-and-on-until-sixty-xx", "SupercalifragilisticexpialidociousLedMatrixControllerFirm", "abcdefghijklmnopqrstuvwxyz".repeat(3).slice(0, 60)]) {
    const [lines] = wrappedNames([name], fit);
    assert.ok(lines.length <= 3, `${lines.length}: ${lines.join(" / ")}`);
    assert.equal(lines.join(""), name);
  }
});

test("names too long to show whole are cut so each can still be told from the others", () => {
  const start = "a-hundred-letter-name-a-hundred-letter-name-a-hu";
  const end = "-and-the-same-ending-for-each".repeat(3);
  const many = Array.from({ length: 12 }, (_, i) => `${start}${String(i).padStart(2, "0")}${end}`.slice(0, 100));
  const shown = wrappedNames(many, fit).map((lines) => lines.join(""));
  assert.equal(new Set(shown).size, 12, shown.join("\n"));
  shown.forEach((one, i) => assert.ok(one.includes(String(i).padStart(2, "0")), one));
  for (const lines of wrappedNames(many, fit)) assert.ok(lines.length <= 3);
  const ends = wrappedNames(["x".repeat(90) + "1", "x".repeat(90) + "2"], fit).map((lines) => lines.join(""));
  assert.ok(ends[0].endsWith("1") && ends[1].endsWith("2"), "a cut name keeps its start and its end");
  assert.deepEqual(toldApart(["same", "same"], () => true), ["same", "same"]);
});
