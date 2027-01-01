import { createShow, planOf, type Show } from "./circuits/lesson-show.js";
import { createRunController } from "./circuits/ui/run-controller.js";

export function startLesson(lesson: number, step: number): Show | null {
  const plan = planOf(lesson, step);
  return plan === null ? null : createShow(plan, (circuit) => createRunController(circuit));
}
