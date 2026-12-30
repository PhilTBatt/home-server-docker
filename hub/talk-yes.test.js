// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { compileFunction } from "node:vm";
import { answerBody, lateAnswerNote, refusedNote, statusWith } from "./talk-yes.js";

const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
const css = readFileSync(new URL("./style.css", import.meta.url), "utf8");
const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");

/**
 * @param {string} start
 * @returns {string}
 */
function functionSource(start) {
  const from = app.indexOf(start);
  assert.ok(from !== -1, `app.js has ${start}`);
  const end = app.indexOf("\n}\n", from);
  assert.ok(end !== -1);
  return app.slice(from, end + 2);
}

/**
 * @typedef {{ status: number, body: unknown } | "unreachable"} Answer
 */

/**
 * @param {Answer[]} answers
 */
function page(answers) {
  /** @type {{ url: string, body: string }[]} */
  const sent = [];
  const talking = { id: /** @type {string | null} */ ("00000000000000a1"), asks: 0, late: "" };
  const element = () => ({ hidden: false, disabled: false, textContent: "" });
  const parts = { talkHeard: element(), talkAnswer: element(), talkAsking: element(), talkQuestion: element(), talkYes: element(), talkNo: element(), talkStatus: element() };
  /**
   * @param {string} url
   * @param {{ body: string }} init
   */
  const fetch = async (url, init) => {
    sent.push({ url, body: init.body });
    const next = answers.shift();
    if (next === undefined || next === "unreachable") throw new Error("offline");
    return { ok: next.status >= 200 && next.status < 300, status: next.status, json: async () => next.body };
  };
  const names = ["talking", "talkHeard", "talkAnswer", "talkAsking", "talkQuestion", "talkYes", "talkNo", "talkStatus", "fetch", "answerBody", "refusedNote", "statusWith", "voicePieces"];
  const made = compileFunction(`${functionSource("function showTalkView(view) {")}\n${functionSource("async function answerTalk(yes) {")}\nreturn { showTalkView, answerTalk };`, names);
  /** @type {{ showTalkView: (view: Record<string, unknown>) => void, answerTalk: (yes: boolean) => Promise<void> }} */
  const { showTalkView, answerTalk } = made(talking, parts.talkHeard, parts.talkAnswer, parts.talkAsking, parts.talkQuestion, parts.talkYes, parts.talkNo, parts.talkStatus, fetch, answerBody, refusedNote, statusWith, () => 0);
  /**
   * @param {number} asks
   * @param {string | null} question
   */
  const view = (asks, question) => ({ id: talking.id, state: question === null ? "heard" : "asking", heard: "two things", text: null, question, asks, voiceComing: false, voice: false, voices: 0 });
  return { sent, talking, parts, showTalkView, answerTalk, view };
}

test("an answer is sent with the number of the question it was shown for", () => {
  assert.equal(answerBody(true, 2), '{"yes":true,"asks":2}');
  assert.equal(answerBody(false, 1), '{"yes":false,"asks":1}');
});

test("the page answers with the number of the question on screen, and a Yes for a question that has gone is not counted: it looks again and shows what Jarvis is asking now", async () => {
  const { sent, talking, parts, showTalkView, answerTalk, view } = page([{ status: 409, body: { error: "That question has moved on: look again at what Jarvis is asking" } }, { status: 200, body: { done: true } }]);
  showTalkView(view(1, "Cancel the reminder?"));
  assert.deepEqual([parts.talkQuestion.textContent, talking.asks, parts.talkYes.disabled, parts.talkAsking.hidden], ["Cancel the reminder?", 1, false, false]);
  await answerTalk(true);
  assert.deepEqual(sent, [{ url: "/api/talk/00000000000000a1/answer", body: '{"yes":true,"asks":1}' }]);
  assert.equal(parts.talkStatus.textContent, lateAnswerNote, "a plain line, not an error");
  assert.deepEqual([parts.talkYes.disabled, parts.talkNo.disabled], [true, true], "nothing can be tapped until it has looked again");
  assert.equal(talking.asks, 0, "it forgets which question it showed, so the next look shows whatever is asked now");
  showTalkView(view(2, "Update the jellyfin container?"));
  assert.deepEqual([parts.talkQuestion.textContent, talking.asks, parts.talkYes.disabled, parts.talkNo.disabled], ["Update the jellyfin container?", 2, false, false]);
  assert.equal(parts.talkStatus.textContent, `${lateAnswerNote} Jarvis needs a yes or no first:`);
  await answerTalk(false);
  assert.equal(sent[1].body, '{"yes":false,"asks":2}');
  assert.deepEqual([parts.talkStatus.textContent, parts.talkAsking.hidden, talking.late], ["Told him no.", true, ""]);
});

test("when Jarvis has taken his question back, the buttons go at the next look and a Yes already on its way is not counted", async () => {
  const { talking, parts, showTalkView, answerTalk, view } = page([{ status: 409, body: { error: "Jarvis isn't asking anything about that now" } }]);
  showTalkView(view(1, "Cancel the reminder?"));
  await answerTalk(true);
  showTalkView(view(1, null));
  assert.equal(parts.talkAsking.hidden, true);
  assert.equal(parts.talkStatus.textContent, `${lateAnswerNote} Jarvis is thinking...`);
  showTalkView({ ...view(1, null), state: "answered", text: "Left it as it is." });
  assert.equal(parts.talkStatus.textContent, "", "the line goes once he has answered");
  assert.equal(talking.asks, 0);
});

test("an answer the hub couldn't take, or that never reached it, leaves the same question to answer again after the next look, with why", async () => {
  const refused = page([{ status: 500, body: null }]);
  refused.showTalkView(refused.view(1, "Cancel the reminder?"));
  await refused.answerTalk(true);
  assert.equal(refused.parts.talkStatus.textContent, "Couldn't send your answer: the API replied 500.");
  refused.showTalkView(refused.view(1, "Cancel the reminder?"));
  assert.deepEqual([refused.parts.talkYes.disabled, refused.talking.asks], [false, 1]);
  const offline = page(["unreachable"]);
  offline.showTalkView(offline.view(3, "Cancel the reminder?"));
  await offline.answerTalk(true);
  assert.equal(offline.parts.talkStatus.textContent, "Couldn't reach the API, so your answer may not have got there.");
  offline.showTalkView(offline.view(3, "Cancel the reminder?"));
  assert.deepEqual([offline.parts.talkYes.disabled, offline.talking.asks], [false, 3]);
  const closed = page([{ status: 409, body: null }]);
  closed.showTalkView(closed.view(1, "Cancel the reminder?"));
  const answering = closed.answerTalk(true);
  closed.talking.id = null;
  await answering;
  assert.deepEqual([closed.talking.late, closed.talking.asks], ["", 1], "a sheet that was closed meanwhile is left alone");
  const gone = page(["unreachable"]);
  gone.showTalkView(gone.view(1, "Cancel the reminder?"));
  const failing = gone.answerTalk(true);
  gone.talking.id = null;
  await failing;
  assert.deepEqual([gone.talking.late, gone.talking.asks], ["", 1], "and so is one closed before the hub couldn't be reached");
});

test("what the page says when an answer is refused", () => {
  assert.equal(refusedNote(409, { error: "anything" }), lateAnswerNote);
  assert.equal(refusedNote(400, { error: "asks must be the number" }), "Couldn't send your answer: asks must be the number.");
  assert.equal(refusedNote(403, null), "Couldn't send your answer: the API replied 403.");
  assert.equal(refusedNote(500, ["x"]), "Couldn't send your answer: the API replied 500.");
  assert.equal(statusWith("", "asking", "Jarvis needs a yes or no first:"), "Jarvis needs a yes or no first:");
  assert.equal(statusWith(lateAnswerNote, "asking", "Jarvis needs a yes or no first:"), `${lateAnswerNote} Jarvis needs a yes or no first:`);
  assert.equal(statusWith(lateAnswerNote, "answered", ""), "");
  assert.equal(statusWith(lateAnswerNote, "failed", "Jarvis couldn't answer."), "Jarvis couldn't answer.");
  assert.equal(statusWith(lateAnswerNote, "heard", ""), lateAnswerNote);
});

test("the question is shown whole: it wraps, the sheet scrolls, nothing clips it, and Yes and No come after its last word", () => {
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selectors, body]) => ({ selectors: selectors.split(",").map((one) => one.trim()), body }));
  /** @param {string} selector */
  const bodyOf = (selector) => rules.filter((rule) => rule.selectors.includes(selector)).map((rule) => rule.body).join("\n");
  assert.match(bodyOf("#talk-question"), /overflow-wrap:\s*anywhere;/, "a long word with no spaces wraps instead of running off the side");
  assert.match(bodyOf(".talk-sheet"), /overflow-y:\s*auto;/, "a question taller than the sheet scrolls");
  for (const selector of ["#talk-question", ".talk-asking"]) assert.doesNotMatch(bodyOf(selector), /overflow(-[xy])?:\s*(hidden|clip)|text-overflow|line-clamp|max-height|white-space:\s*nowrap/, selector);
  assert.doesNotMatch(bodyOf(".talk-sheet"), /overflow(-[xy])?:\s*(hidden|clip)/);
  const asking = html.slice(html.indexOf('<div id="talk-asking"'));
  assert.ok(asking.indexOf('id="talk-question"') < asking.indexOf('id="talk-yes"') && asking.indexOf('id="talk-yes"') < asking.indexOf('id="talk-no"'));
  assert.match(app, /talkQuestion\.textContent = view\.question \?\? "";/, "as text, never markup");
});

test("the talk sheet's That wasn't me button starts hidden, shows only while the hub says Jarvis takes it, and posts with no words", () => {
  const sheet = html.slice(html.indexOf('<section id="talk-sheet"'), html.indexOf('<section id="now-playing"'));
  assert.match(sheet, /<button id="talk-not-me" type="button" hidden><svg [^>]*>.*?<\/svg><span>That wasn't me<\/span><\/button>/, "in the sheet that exists, not a card of its own");
  assert.match(app, /talkNotMe\.hidden = !\(running && isObject\(got\.reply\) && got\.reply\.notMe === true\);/);
  assert.equal(app.split("talkNotMe.hidden").length, 2, "nothing else shows it");
  assert.match(app, /fetch\("\/api\/talk\/not-me", \{ method: "POST" \}\)/, "the press carries nothing but itself");
  assert.match(app, /talkNotMe\.addEventListener\("click", sendNotMe\);/);
});
