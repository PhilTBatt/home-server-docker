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

test("the lessons are reached from the front page, the list under the name, For real and pc.html#lessons; the strip sits at the top of the shelf on Build and above the rest on the other tabs", () => {
  assert.match(studio, /id: "lessons", name: "Lessons", line: [^\n]+ onOpen: \(\) => lessons\.open\(\) \}/);
  assert.match(studio, /id: "lessons", name: "Lessons", icon: <LessonsIcon \/>, onPick: \(\) => lessons\.open\(\) \}/);
  assert.match(studio, /onLessons=\{\(\) => lessons\.open\(\)\}/);
  assert.match(studio, /<>\{lessons\.strip\}\{hintRow\}<\/>/);
  assert.equal(studio.split("{lessons.above}").length, 3);
  assert.match(studio, /\{lessons\.sheets\}/);
});

test("a lesson's strip scrolls in its own room at the top of the shelf, so the bench and the parts are never pushed off a short screen", () => {
  assert.match(lessonsCss, /\n?\.pc-lesson \{[^}]*max-height: 34dvh;/);
  assert.match(lessonsCss, /\n\.pc-lesson-body \{[^}]*overflow-y: auto;/);
  assert.match(lessonsCss, /\n\.pc-lesson-above > \.pc-lesson \{\n {2}max-height: none;/, "in the other tabs it scrolls with the rest");
  assert.ok(page.indexOf("pc-lessons.css") > page.indexOf('href="pc.css"'), "the lessons' rules come after the studio's");
});

test("the 3D view is laid over the bench only when it's asked for, and the photo check is in the list only when its switch is on", () => {
  assert.match(studio, /\{solid \? <Pc3dLazy build=\{state\.build\} \/> : null\}/);
  assert.match(studio, /const \[solid, setSolid\] = useState\(false\);/);
  assert.match(studio, /const allSheets: readonly PcSheet\[\] = photoOn \? \[\.\.\.givenSheets, \{ id: "photo", name: "Is my build right\?"/);
  assert.match(studio, /his \? allSheets\.filter\(/);
  assert.match(studio, /onPhoto=\{photoOn && his \?/);
  assert.match(studio, /\(allSheets\.find\(\(one\) => `extra:\$\{one\.id\}` === sheet\)/);
});

test("a button with a line under its name wraps that line, so none of it is cut off on a phone", () => {
  const rule = (/** @type {string} */ name) => css.slice(css.indexOf(`\n${name} {`), css.indexOf("}", css.indexOf(`\n${name} {`)));
  assert.match(css, /\n\.pc-pill,\n\.pc-action \{[^}]*white-space: nowrap;/);
  assert.match(rule(".pc-ready-about"), /padding: /);
  assert.doesNotMatch(rule(".pc-ready-about"), /nowrap|ellipsis|overflow: hidden/);
  assert.doesNotMatch(rule(".pc-ready-one"), /nowrap/);
});
