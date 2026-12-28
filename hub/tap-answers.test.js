// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { answerButtons, answerList, askedWords, readTapAnswers, sayHint, tapBody } from "./tap-answers.js";

/**
 * @returns {{ doc: Document, made: Record<string, unknown>[] }}
 */
function fakeDocument() {
  /** @type {Record<string, unknown>[]} */
  const made = [];
  const doc = {
    createElement() {
      /** @type {Record<string, unknown>} */
      const element = {
        listeners: /** @type {(() => void)[]} */ ([]),
        addEventListener(/** @type {string} */ _kind, /** @type {() => void} */ listener) {
          /** @type {(() => void)[]} */ (element.listeners).push(listener);
        },
      };
      Object.defineProperty(element, "innerHTML", {
        set() {
          element.markup = true;
        },
      });
      made.push(element);
      return element;
    },
  };
  return { doc: /** @type {Document} */ (/** @type {unknown} */ (doc)), made };
}

test("each answer becomes a button whose words are text, never markup, and tapping it sends that answer", () => {
  const { doc, made } = fakeDocument();
  /** @type {string[]} */
  const tapped = [];
  const buttons = answerButtons(doc, ["<b>no</b>", "<img src=x onerror=alert(1)>", "5 more minutes"], (answer) => tapped.push(answer));
  assert.equal(buttons.length, 3);
  assert.deepEqual(
    made.map((one) => one.textContent),
    ["<b>no</b>", "<img src=x onerror=alert(1)>", "5 more minutes"],
  );
  assert.ok(made.every((one) => one.markup !== true && one.type === "button"), "no button's words are ever set as HTML");
  for (const one of made) for (const listener of /** @type {(() => void)[]} */ (one.listeners)) listener();
  assert.deepEqual(tapped, ["<b>no</b>", "<img src=x onerror=alert(1)>", "5 more minutes"]);
  assert.equal(tapBody("k1", "yes"), '{"key":"k1","answer":"yes"}');
});

test("the hub's answers are read only when they're the right shape, and none are shown without a key or with taps off", () => {
  assert.deepEqual(readTapAnswers({ taps: true, key: "k1", answers: ["yes", "no"] }), { taps: true, key: "k1", answers: ["yes", "no"] });
  assert.deepEqual(readTapAnswers({ taps: true, key: null, answers: [] }), { taps: true, key: null, answers: [] });
  assert.deepEqual(readTapAnswers({ taps: false, key: "k1", answers: ["yes"] }), { taps: false, key: null, answers: [] });
  for (const bad of [null, [], "yes", { taps: "yes", key: "k1", answers: [] }, { taps: true, key: 3, answers: [] }, { taps: true, key: "k1", answers: ["a", "b", "c", "d"] }, { taps: true, key: "k1", answers: [""] }, { taps: true, key: "k1", answers: ["x".repeat(41)] }]) assert.equal(readTapAnswers(bad), null, JSON.stringify(bad));
  assert.deepEqual(answerList(["  I'm   up "]), ["I'm up"]);
});

test("what he asked comes with the answers when the hub has it, and isn't said twice under an answer that ends in it", () => {
  assert.deepEqual(readTapAnswers({ taps: true, key: "k1", answers: ["yes"], question: "Heating on?" }), { taps: true, key: "k1", answers: ["yes"], question: "Heating on?" });
  for (const question of [undefined, null, 3, "  ", ["Heating on?"]]) assert.deepEqual(readTapAnswers({ taps: true, key: "k1", answers: ["yes"], question }), { taps: true, key: "k1", answers: ["yes"] }, JSON.stringify(question));
  assert.equal(askedWords("Heating on?", null), "Heating on?");
  assert.equal(askedWords("Heating on?", "Marked."), "Heating on?", "an old answer above it isn't the question");
  assert.equal(askedWords("Heating on?", "It's 4 degrees.\n\nHeating  on?\n"), "");
  assert.equal(askedWords("\u2026so cold. Heating on?", "It's been so cold. Heating on?"), "", "one cut at its start is still the end of what's there");
  assert.equal(askedWords(null, "Heating on?"), "");
});

test("the wall says the answers as a hint while Jarvis is running and offering some, and nothing otherwise", () => {
  assert.equal(sayHint({ running: true, answers: ["I'm up", "5 more minutes"] }), "say: “I'm up” or “5 more minutes”");
  assert.equal(sayHint({ running: true, answers: ["yes"] }), "say: “yes”");
  for (const jarvis of [null, { running: false, answers: ["yes"] }, { running: true }, { running: true, answers: [] }, { running: true, answers: "yes" }, { running: true, answers: [3] }]) assert.equal(sayHint(jarvis), null, JSON.stringify(jarvis));
});
