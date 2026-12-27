import { randomBytes } from "node:crypto";
import { buttonMay } from "./button-may.js";
import type { CircuitGate } from "./circuit-tools.js";

export const pressedNote = "answered with a button on a controller";

export type PressedAnswer = "yes" | "no";
export type PressOutcome = "done" | "late" | "refused";
export type ButtonQuestion = { id: string; may(): boolean; pressed: Promise<PressedAnswer>; shut(): Promise<PressedAnswer | null> };
export type ButtonYes = {
  may(tool: string, input: unknown): boolean;
  open(tool: string, input: unknown): ButtonQuestion;
  press(what: PressedAnswer, id: string, tell: (outcome: PressOutcome) => Promise<boolean>): Promise<void>;
};

type Open = { may(): boolean; taken: Promise<PressedAnswer | null> | null; answer(given: PressedAnswer): void };

export function createButtonYes(gate: Pick<CircuitGate, "asks"> | undefined, newId: () => string = () => randomBytes(8).toString("hex")): ButtonYes {
  const questions = new Map<string, Open>();
  const may = (tool: string, input: unknown) => gate?.asks() === false && buttonMay(tool, input);
  return {
    may,
    open(tool, input) {
      const id = newId();
      let answer: (given: PressedAnswer) => void = () => undefined;
      const pressed = new Promise<PressedAnswer>((resolve) => (answer = resolve));
      const question: Open = { may: () => may(tool, input), taken: null, answer };
      questions.set(id, question);
      return {
        id,
        may: question.may,
        pressed,
        shut() {
          questions.delete(id);
          return question.taken ?? Promise.resolve(null);
        },
      };
    },
    async press(what, id, tell) {
      const question = questions.get(id);
      if (question === undefined || question.taken !== null) return void (await tell("late"));
      if (what === "yes" && !question.may()) return void (await tell("refused"));
      question.taken = tell("done").then(
        (took) => (took ? what : null),
        () => null,
      );
      if ((await question.taken) === null) question.taken = null;
      else {
        questions.delete(id);
        question.answer(what);
      }
    },
  };
}

export async function orPressed(question: ButtonQuestion | undefined, signal: AbortSignal, ask: (signal: AbortSignal) => Promise<string | null>, note: () => void): Promise<string | null> {
  if (question === undefined) return ask(signal);
  const both = new AbortController();
  const stop = () => both.abort();
  signal.addEventListener("abort", stop, { once: true });
  if (signal.aborted) stop();
  try {
    const asked = ask(both.signal);
    const first = await Promise.race([asked.then(() => null), question.pressed]);
    const given = first ?? (await question.shut());
    if (given === null) return await asked;
    both.abort();
    await asked.catch(() => null);
    if (!signal.aborted) note();
    return given;
  } finally {
    both.abort();
    void question.shut();
    signal.removeEventListener("abort", stop);
  }
}
