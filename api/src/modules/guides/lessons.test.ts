import assert from "node:assert/strict";
import { test } from "node:test";
import { fromWalk } from "../bench/from-walk.js";
import { stripOf } from "../circuits/model.js";
import { guides } from "./guides.js";
import { isLesson, lessonAsked, lessonGuide, lessonOpening, lessonSteps, mostLesson, mostLessonStep, readLessonAsk } from "./lessons.js";
import { createWalk } from "./walk.js";

test("every step of every lesson opens on the wall by its number, with its own board drawn and its words whole", () => {
  assert.equal(lessonSteps.length, 21);
  for (const [at, lesson] of lessonSteps.entries()) {
    assert.equal(lesson.number, at + 1);
    assert.ok(lesson.number <= mostLesson && lesson.steps.length <= mostLessonStep);
    lesson.steps.forEach((step, index) => {
      const asked = lessonAsked({ lesson: lesson.number, step: index + 1 });
      assert.ok("guide" in asked);
      const walk = createWalk();
      const moved = walk.beginGuide(asked.guide, { index, say: lessonOpening(asked.guide, index + 1) });
      const where = `lesson ${lesson.number} step ${index + 1}`;
      assert.deepEqual([moved?.view.step, moved?.view.of, moved?.view.say, moved?.view.board, moved?.view.need], [index + 1, lesson.steps.length, step.say, null, null], where);
      assert.equal(moved?.say, `${asked.guide.title}. Step ${index + 1} of ${lesson.steps.length}. ${step.say}`);
      const board = lesson.boards[step.board];
      assert.deepEqual(walk.circuit(), board, where);
      const bench = fromWalk(walk.place() as NonNullable<ReturnType<typeof walk.place>>);
      assert.deepEqual(bench?.draw, { by: "circuit", circuit: board, frame: null }, where);
      assert.deepEqual(bench?.steps.map((one) => one.parts), lesson.steps.map((one, other) => (other === index && one.part !== null ? [one.part] : [])), `${where}: only the part this step is about is picked out`);
      for (const wire of board?.wires ?? []) assert.ok(stripOf(wire.from) !== undefined, where);
    });
  }
});

test("saying next goes on to the next step's board, and back returns to the one before", () => {
  const asked = lessonAsked({ lesson: 3, step: 4 });
  assert.ok("guide" in asked);
  const walk = createWalk();
  walk.beginGuide(asked.guide, { index: 3 });
  const steps = lessonSteps[2]?.steps ?? [];
  const next = walk.move("next");
  assert.ok(next !== null && "view" in next);
  assert.deepEqual([next.view?.step, walk.circuit()], [5, lessonSteps[2]?.boards[steps[4]?.board ?? -1]]);
  walk.move("back");
  assert.deepEqual([walk.open()?.step, walk.circuit()], [4, lessonSteps[2]?.boards[steps[3]?.board ?? -1]]);
  const where = walk.move("where");
  assert.ok(where !== null && "say" in where);
  assert.equal(where.say, "Lesson 3: Reading a breadboard, step 4 of 5.");
});

test("a lesson or step that isn't there says how many there are", () => {
  assert.deepEqual(lessonAsked({ lesson: 22, step: 1 }), { error: "There's no lesson 22. They go from 1 to 21" });
  assert.deepEqual(lessonAsked({ lesson: 3, step: 6 }), { error: "Lesson 3 has 5 steps, so there's no step 6" });
  assert.deepEqual([lessonGuide("lesson-22"), lessonGuide("lesson-03"), lessonGuide("door")], [null, null, null]);
});

test("only two whole numbers in range, and nothing else, ask for a lesson", () => {
  assert.deepEqual(readLessonAsk({ lesson: 3, step: 4 }), { lesson: 3, step: 4 });
  for (const odd of [null, [], "3", {}, { lesson: 3 }, { lesson: "3", step: 4 }, { lesson: 0, step: 1 }, { lesson: 3, step: 0 }, { lesson: 3, step: 1.5 }, { lesson: 100, step: 1 }, { lesson: 3, step: 100 }, { lesson: 3, step: 4, by: "x" }]) assert.equal(readLessonAsk(odd), null, JSON.stringify(odd));
});

test("a lesson's name is its own, short enough for the wall, and never a build guide's", () => {
  for (const lesson of lessonSteps) {
    const guide = lessonGuide(`lesson-${lesson.number}`);
    assert.ok(guide !== null && guide.title.startsWith(`Lesson ${lesson.number}: `) && guide.title.length <= 60, lesson.title);
    assert.equal(guide.circuit?.code, "");
  }
  assert.deepEqual([isLesson("lesson-3"), isLesson("lesson-"), isLesson("lesson-3x"), isLesson(null)], [true, false, false, false]);
  assert.equal(guides.some((guide) => isLesson(guide.id)), false);
});
