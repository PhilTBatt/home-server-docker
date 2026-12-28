// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const studio = readFileSync(new URL("./src/pc/ui/studio.tsx", import.meta.url), "utf8");
const lessonsCss = readFileSync(new URL("./pc-lessons.css", import.meta.url), "utf8");
const css = readFileSync(new URL("./pc.css", import.meta.url), "utf8");
const page = readFileSync(new URL("./pc.html", import.meta.url), "utf8");

/** @param {string} from @param {string} to */
function between(from, to) {
  const start = studio.indexOf(from);
  assert.ok(start >= 0, from);
  return studio.slice(start, studio.indexOf(to, start));
}

test("a lesson's build is never saved: saving only ever sends his own build, and the copy, the timer and the 5 s look all stand still while a lesson is open", () => {
  const save = between("const saveNow = useCallback(", "saving.current = saveNow;");
  assert.match(save, /const before = sendingNow\(stateNow\(\), newSaveKey\);/, "the save reads his own build, not the bench's lesson");
  assert.match(studio, /const stateNow = \(\): StudioState => \{\n\s+let seen = hisNow\(\);\n\s+setHis\(\(state\) => \(seen = state\)\);/, "which is his own even while a lesson's up");
  assert.doesNotMatch(save, /setState\(/, "and writes back to his own build, wherever it is");
  assert.match(studio, /if \(!learning\) keepIn\(keepKey, toKeep\(state\)\);/);
  assert.match(studio, /if \(readOnly \|\| !dirty \|\| learning\) return;/);
  assert.match(between("const look = window.setInterval(", "}, lookEveryMs);"), /^const look = window\.setInterval\(async \(\) => \{\n\s+if \(own\.current !== null\) return;/);
  for (const name of ["onOpen", "onStarter", "onCopy"]) assert.match(between(`const ${name} = `, "\n    });"), /during\(async \(\) => \{\n\s+if \(lessons\.learning !== null\) lessons\.leave\(\);\n\s+if \(!\(await settle\(\)\)\) return;/, `${name} leaves the lesson before it settles his build`);
});

test("the lessons are reached from the ⋯ menu, the saved sheet, the welcome card, the name while learning, and pc.html#lessons; the strip sits between the tabs and the bench", () => {
  assert.match(studio, /onLessons=\{\(\) => \{\n\s+setMenu\(false\);\n\s+lessons\.open\(\);/);
  assert.match(studio, /<BuildsSheet current=\{hisNow\(\)\.doc\} learning=\{lessons\.status\} onLessons=/);
  assert.match(studio, /onClick=\{\(\) => lessons\.open\(\)\}>\n\s+Lessons/);
  assert.match(studio, /if \(lessons\.learning !== null\) return lessons\.open\(\);/);
  assert.ok(studio.indexOf("{lessons.strip}") > studio.indexOf('<nav class="pc-tabs"') && studio.indexOf("{lessons.strip}") < studio.indexOf('<div ref={stage} class="pc-stage">'));
  assert.match(studio, /\{lessons\.sheets\}/);
  assert.match(studio, /learning \? ` \$\{learningClass\}` : ""/);
});

test("sideways, the tabs run over the lesson column and the bench, so every row of the grid has one name per column", () => {
  const sideways = lessonsCss.slice(lessonsCss.indexOf("@media (orientation: landscape) and (max-height: 540px)"));
  const areas = /grid-template-areas: ("[^"]+") ("[^"]+");/.exec(sideways);
  assert.ok(areas !== null);
  assert.deepEqual([areas[1], areas[2]], ['"top tabs tabs tray"', '"top lesson stage tray"']);
  assert.match(sideways, /grid-template-columns: auto auto minmax\(0, 1fr\) auto;/);
  assert.match(sideways, /grid-template-rows: auto minmax\(0, 1fr\);/);
  const plain = css.slice(css.indexOf("@media (orientation: landscape) and (max-height: 540px)"));
  assert.match(plain, /grid-template-areas: "top tabs tray" "top stage tray";/, "the studio's own sideways grid it builds on");
  assert.ok(page.indexOf("pc-lessons.css") > page.indexOf('href="pc.css"'), "the lessons' grid comes after the studio's");
});

test("the 3D tab follows the bench, and the photo check is a ⋯ item only when its switch is on", () => {
  assert.match(studio, /fills: true,\n\s+render: \(props\) => <BenchView[^\n]+\n\s+\},\n\s+pc3dView,\n/);
  assert.match(studio, /const allSheets: readonly PcSheet\[\] = photoOn \? \[\.\.\.givenSheets, \{ id: "photo", name: "Is my build right\?"/);
  assert.match(studio, /extras=\{allSheets\.filter\(/);
  assert.match(studio, /\(allSheets\.find\(\(one\) => `extra:\$\{one\.id\}` === sheet\)/);
});

test("a button with a line under its name wraps that line, so none of it is cut off on a phone", () => {
  const rule = (/** @type {string} */ name) => css.slice(css.indexOf(`\n${name} {`), css.indexOf("}", css.indexOf(`\n${name} {`)));
  assert.match(rule(".pc-pill"), /white-space: nowrap;/);
  assert.match(rule(".pc-tall"), /white-space: normal;/);
  assert.ok(css.indexOf("\n.pc-tall {") > css.indexOf("\n.pc-pill {"), "the later rule wins");
});
