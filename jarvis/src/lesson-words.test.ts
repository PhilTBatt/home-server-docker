import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { lessonNames, lessonWordIn, lessonWords } from "./lesson-words.js";

const at = (lesson: number, step: number, wall = false) => ({ kind: "lesson", lesson, step, ...(wall ? { wall: true } : {}) });

test("a lesson and its step are found however he puts them, in digits, words or as third and fourth", () => {
  const says: [string, ReturnType<typeof at>][] = [
    ["Take me to the workshop and show me, say, lesson 3 of electronics on step 4.", at(3, 4)],
    ["Jarvis, take me to the workshop and show me, say, lesson three of electronics on step four", at(3, 4)],
    ["Hey Jarvis, can you show me lesson 3, step 4, please?", at(3, 4)],
    ["go to step four of lesson three", at(3, 4)],
    ["Show me the fourth step of the third lesson.", at(3, 4)],
    ["take me to the 4th step of the 3rd electronics lesson", at(3, 4)],
    ["lesson three, step four", at(3, 4)],
    ["Lesson number 3, step number 4", at(3, 4)],
    ["electronics lesson 12 step 5", at(12, 5)],
    ["Open lesson twenty-one at step two in the circuit studio.", at(21, 2)],
    ["let's do lesson one", at(1, 1)],
    ["I want to see lesson seven", at(7, 1)],
    ["show us step 2 of the breadboard lesson", at(3, 2)],
    ["Show me the lesson on capacitors", at(5, 1)],
    ["open the button pad lesson at step 3", at(11, 3)],
    ["Show me lesson three on step for.", at(3, 4)],
    ["show me lesson for step three", at(4, 3)],
    ["take me to lesson to", at(2, 1)],
    ["Put lesson 3 step 4 on the wall.", at(3, 4, true)],
    ["show everyone lesson nine on the big screen", at(9, 1, true)],
    ["show me lesson 40", at(40, 1)],
    ["Show my mate lesson 3 step 4", at(3, 4)],
    ["let's have a look at lesson 3, step 4 again", at(3, 4)],
    ["Take us to the work shop and show him, for example, lesson 3, steps 4", at(3, 4)],
    ["walk me through lesson five", at(5, 1)],
    ["put lesson 3 on the projector", at(3, 1, true)],
    ["skip to step 4 of lesson 3", at(3, 4)],
    ["Can we do lesson two?", at(2, 1)],
    ["I'd like to see lesson two", at(2, 1)],
  ];
  for (const [said, found] of says) assert.deepEqual(lessonWordIn(said), found, said);
  for (const said of lessonWords) assert.equal(lessonWordIn(said)?.kind, "lesson", said);
});

test("a question, a no, another studio or anything he'd want an answer to is left for Claude", () => {
  for (const said of ["what's lesson three about", "how many steps are in lesson 3", "don't open lesson 3", "do not show me lesson 3", "have I finished lesson three", "explain lesson 3 step 4", "show me lesson 3 of the PC studio", "open PC lesson 2", "remind me to do lesson 3 tomorrow", "add lesson 3 to my list", "I learned my lesson", "lesson three", "that was a good first lesson", "show me step 4", "show me my lessons", "show me lesson zero", "show me lesson 0", "show me lesson 3 step 0", "show me the guitar lesson", "why is lesson 3 step 4 wrong", "close lesson 3", "Do you like lesson 3?", "Would you like to do lesson 3?", "do I start lesson 3 now", "can I skip lesson 3", "skip lesson 3", "I want to skip lesson 3", "see you at lesson 3", "Can you see lesson 3 on the wall?", "I can see lesson 3 on the wall", "you put lesson 3 on the wall", "give me a lesson on the Pico", "can you give me a lesson on transistors", `show me lesson 3 ${"please ".repeat(40)}step 4`]) assert.equal(lessonWordIn(said), null, said);
});

test("each lesson has a name he can say, and it's the hub's lesson of that number", () => {
  const lessons = JSON.parse(readFileSync(new URL("../../api/src/modules/guides/lesson-steps.json", import.meta.url), "utf8")) as { number: number; title: string }[];
  for (const { number, title } of lessons) {
    const plain = title.toLowerCase().replace(/[^a-z ]+/g, " ").replace(/ {2,}/g, " ");
    assert.ok([...lessonNames].some(([name, lesson]) => lesson === number && plain.includes(name)), title);
  }
  assert.ok([...lessonNames.values()].every((lesson) => lesson <= lessons.length));
});
