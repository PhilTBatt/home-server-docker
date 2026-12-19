import assert from "node:assert/strict";
import { existsSync, statSync } from "node:fs";
import { test } from "node:test";
import { quizParts, quizQuestions } from "./quiz-questions.js";
import { quizLength } from "./quiz.js";

const repo = new URL("../../", import.meta.url);
const quizSources = ["docs/decisions/", "jarvis/", "mcp/"];

test("every question has its part, question, answer, why and file, each filled in, short enough to say, and on one line", () => {
  assert.ok(quizQuestions.length >= 150, `${quizQuestions.length} questions`);
  for (const [at, question] of quizQuestions.entries()) {
    assert.deepEqual(Object.keys(question).sort(), ["answer", "ask", "file", "part", "why"], `question ${at + 1}`);
    for (const [name, most] of [["ask", 200], ["answer", 420], ["why", 300], ["file", 160]] as const) {
      const text = question[name];
      assert.ok(typeof text === "string" && text.trim() === text && text !== "" && text.length <= most, `question ${at + 1}'s ${name}: ${text}`);
      assert.doesNotMatch(text, /[\n\r\t<>]|\s{2}/, `question ${at + 1}'s ${name}`);
    }
    assert.match(question.ask, /\?$/, `question ${at + 1} is asked as a question`);
  }
  const asks = quizQuestions.map((question) => question.ask.toLowerCase());
  assert.equal(new Set(asks.map((ask, at) => `${quizQuestions[at].file} ${ask}`)).size, asks.length, "no question is there twice");
});

test("every question's part is one of the known parts, and every part offered has at least a quiz's worth of questions", () => {
  const known = new Set(quizParts.map((part) => part.id));
  assert.equal(known.size, quizParts.length);
  for (const question of quizQuestions) assert.ok(known.has(question.part), `${question.ask}: no part ${question.part}`);
  for (const part of quizParts) {
    const count = quizQuestions.filter((question) => question.part === part.id).length;
    assert.ok(count >= quizLength, `${part.id} has ${count} questions, and a quiz asks ${quizLength}`);
    assert.ok(part.words.length > 0 && part.words.every((word) => word === word.toLowerCase() && !/^(?:the|my|your|our) /.test(word)), part.id);
  }
  assert.ok(quizParts.length >= quizLength, "a quiz on the whole server takes one question from each of five parts");
  const words = quizParts.flatMap((part) => part.words);
  assert.equal(new Set(words).size, words.length, "no word names two parts");
});

test("every question's file is still in the repo, in a folder the Jarvis suite is sent, so a question whose file has gone fails here and on the server", () => {
  const gone = quizQuestions.filter((question) => !existsSync(new URL(question.file, repo)) || !statSync(new URL(question.file, repo)).isFile()).map((question) => `${question.file} (${question.ask})`);
  assert.deepEqual(gone, [], "a question's file has gone: rewrite the question from the file that replaced it, or take it out");
  const outside = quizQuestions.filter((question) => !quizSources.some((folder) => question.file.startsWith(folder)) || question.file.includes("..")).map((question) => question.file);
  assert.deepEqual(outside, [], `quiz files come only from ${quizSources.join(", ")}: the Jarvis suite on the server gets no others`);
});

const realNames = /\b(?:Phil|London|Leeds|Manchester|Salford|Bradford|Wakefield|Huddersfield|Halifax|Harrogate|York|Sheffield|Liverpool|Birmingham|Bristol|Newcastle|Nottingham|Leicester|Glasgow|Edinburgh|Cardiff|Belfast|Metrolink|TfGM|Northern|TransPennine|Avanti)\b/i;

test("no question's ask, answer or why names Phil, a real city or a train or tram operator, since the repo is public", () => {
  for (const question of quizQuestions) for (const text of [question.ask, question.answer, question.why]) assert.doesNotMatch(text, realNames, text);
  assert.match("the London time", realNames, "the check catches a city it lists");
});
