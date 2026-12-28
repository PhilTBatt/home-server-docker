import assert from "node:assert/strict";
import { createServer } from "node:http";
import { test } from "node:test";
import { systemFor } from "./chat.js";
import { hubDesk } from "./phone.js";
import { morningAnswerIn } from "./morning.js";
import { reminderAnswerIn } from "./reminders.js";
import { answersIn, answersMarker, askedIn, createMarkStrip, createTapAnswers, hubAnswers, morningAnswers, mostAnswerChars, mostAnswers, mostAskedChars, plainAnswer, reminderAnswers, stripAnswers, tapAnswersNote, tapAnswersRule, withTapAnswers, type AnswersHub } from "./tap-answers.js";

const asked = "Shall I set it for 7?";

function pieces(text: string, size: number): string[] {
  const out: string[] = [];
  for (let at = 0; at < text.length; at += size) out.push(text.slice(at, at + size));
  return out;
}

function streamed(text: string, size: number): { shown: string; answers: string[] } {
  const strip = createMarkStrip();
  let shown = "";
  for (const piece of pieces(text, size)) shown += strip.push(piece);
  const end = strip.end();
  return { shown: shown + end.text, answers: end.answers };
}

test("the marked last line is taken off however the answer arrives, a letter at a time or all at once, and becomes the answers", () => {
  const text = `${asked}\n${answersMarker} yes | 5 more minutes | no]]`;
  for (const size of [1, 2, 3, 5, 7, 11, text.length]) {
    const got = streamed(text, size);
    assert.equal(got.shown, `${asked}\n`, `in pieces of ${size}`);
    assert.deepEqual(got.answers, ["yes", "5 more minutes", "no"], `in pieces of ${size}`);
  }
});

test("a malformed or unfinished marker is never shown: no closing brackets, other spacing and case, on the same line, or cut off at the end", () => {
  const cases: [string, string, string[]][] = [
    [`${asked}\n[[answers: yes | no`, `${asked}\n`, ["yes", "no"]],
    [`${asked}\n[[ ANSWERS - yes | no ]]\n`, `${asked}\n`, ["yes", "no"]],
    [`${asked} [[answers: yes|no]]`, `${asked} `, ["yes", "no"]],
    [`${asked}\n[[answers`, `${asked}\n`, []],
    [`${asked}\n[[ans`, `${asked}\n`, []],
    [`${asked}\n[[answers: ]]`, `${asked}\n`, []],
    [`${asked}\n[[answers: yes]]\nAnd one more thing.`, `${asked}\nAnd one more thing.`, ["yes"]],
  ];
  for (const [text, shown, answers] of cases) {
    for (const size of [1, 4, text.length]) {
      const got = streamed(text, size);
      assert.equal(got.shown, shown, `${JSON.stringify(text)} in pieces of ${size}`);
      assert.deepEqual(got.answers, answers, `${JSON.stringify(text)} in pieces of ${size}`);
      assert.doesNotMatch(got.shown, /answers|\[\[/i);
    }
  }
});

test("ordinary brackets and text pass through untouched", () => {
  for (const text of ["Use [1] and [2].", "Arrays look like [a, b].", "It ends with a bracket [", "Two [[ brackets but no marker", "Answers: there are three."]) {
    for (const size of [1, 3, text.length]) assert.equal(streamed(text, size).shown, text, `${JSON.stringify(text)} in pieces of ${size}`);
    assert.deepEqual(stripAnswers(text), { text, answers: [] });
  }
});

test("answers are capped in count and length, deduplicated, and plain text only: no tags, no marks, no invisible characters", () => {
  const got = answersIn(`${answersMarker} <b>yes</b> | Yes | no way, this answer is far far far too long for a button | **maybe** | later]]`);
  assert.ok(got.length <= mostAnswers);
  for (const one of got) {
    assert.ok(one.length <= mostAnswerChars, one);
    assert.doesNotMatch(one, /[<>*\u200b-\u200f\u2028\u2029\ufeff]/);
  }
  assert.equal(got[0], "b yes b", "a tag's marks are taken out, never kept as markup");
  assert.deepEqual(answersIn(`${answersMarker} yes | YES | Yes]]`), ["yes"]);
  assert.equal(plainAnswer("<img src=x onerror=alert(1)>"), "img src x onerror alert 1");
  assert.equal(plainAnswer("yes\u200b please"), "yes please");
  assert.equal(plainAnswer("I’m up"), "I'm up");
});

test("an answer built to stall the tidy is tidied in a moment, and marks at an answer's ends come off as they did before", () => {
  const tidied: [string, string][] = [
    ["", ""],
    ["yes", "yes"],
    [" - yes, please! - ", "yes, please!"],
    ["Rock & roll &", "Rock & roll"],
    ["'tis so'", "tis so"],
    ["no way!?", "no way!?"],
    ["!? no way", "no way"],
    ["5 more minutes, ", "5 more minutes"],
    ["été -", "été"],
    ["a.", "a."],
    ["a&'-, ", "a"],
    ["&&&", ""],
    ["...", ""],
    [",.!?&'-", ""],
  ];
  for (const [answer, plain] of tidied) assert.equal(plainAnswer(answer), plain, JSON.stringify(answer));
  assert.deepEqual(answersIn(`${answersMarker} yes & | - no - | maybe...]]`), ["yes", "no", "maybe..."]);
  assert.deepEqual(answersIn(`${answersMarker} & | - | ' ]]`), []);
  const started = performance.now();
  assert.deepEqual(stripAnswers(`Shall I?\n${answersMarker} yes | x${"&".repeat(300_000)}x | no]]`), { text: "Shall I?\n", answers: ["yes", `x${"&".repeat(mostAnswerChars - 1)}`, "no"] });
  const took = performance.now() - started;
  assert.ok(took < 2_000, `${Math.round(took)} ms; an answer of 300,000 ampersands took the old pattern over 20 seconds`);
});

test("Claude is told about the line only with the switch on, and the rule names the exact marker his code strips", () => {
  const parts = { persona: null, facts: null, spoken: false, notes: [], clock: false };
  assert.equal(systemFor("Base.", parts), "Base.");
  assert.equal(systemFor("Base.", { ...parts, tapAnswers: false }), "Base.");
  assert.ok(systemFor("Base.", { ...parts, tapAnswers: true }).endsWith(tapAnswersRule));
  assert.equal(withTapAnswers("Base.", false), "Base.");
  assert.ok(tapAnswersRule.includes(answersMarker));
  const example = tapAnswersRule.slice(tapAnswersRule.indexOf(answersMarker), tapAnswersRule.indexOf("]]") + 2);
  assert.deepEqual(stripAnswers(`Hi?\n${example}`), { text: "Hi?\n", answers: ["yes", "5 more minutes", "no"] });
});

test("his own code's answers are words his code acts on", () => {
  for (const one of morningAnswers) assert.notEqual(morningAnswerIn(one), null, one);
  for (const one of reminderAnswers) assert.notEqual(reminderAnswerIn(one), null, one);
});

function fakeHub(fail = false) {
  const calls: string[] = [];
  const hub: AnswersHub = {
    offer: async (answers) => {
      calls.push(`offer ${answers.join(" | ")}`);
      if (fail) throw new Error("the hub said: no");
    },
    clear: async () => {
      calls.push("clear");
      if (fail) throw new Error("the hub said: no");
    },
  };
  return { hub, calls };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 5));

test("offering tells the hub and the wall, clearing takes them away, and only his own code's answers count as his own", async () => {
  const { hub, calls } = fakeHub();
  const wall: (readonly string[] | null)[] = [];
  const taps = createTapAnswers({ hub, wall: (list) => void wall.push(list) });
  taps.offer(morningAnswers, "code");
  assert.equal(taps.own("I'm up"), true);
  assert.equal(taps.own("  i'm   UP "), true);
  assert.equal(taps.own("something else"), false);
  taps.offer(["yes", "no"], "claude", false);
  assert.equal(taps.own("yes"), false, "Claude's answers are never his own code's");
  taps.clear();
  taps.clear();
  assert.equal(taps.own("yes"), false);
  await flush();
  assert.deepEqual(calls, ["offer I'm up | 5 more minutes", "offer yes | no", "clear"]);
  assert.deepEqual(wall, [["I'm up", "5 more minutes"], null]);
  taps.close();
});

test("what he said goes to the hub with the answers, whole when it's short and only its last sentences when it isn't", async () => {
  const sent: string[] = [];
  const taps = createTapAnswers({ hub: { offer: async (_answers, _signal, question) => void sent.push(question ?? "none"), clear: async () => {} } });
  taps.offer(["yes", "no"], "claude", true, "It's 4 degrees.\nShall I put the heating on?\n");
  taps.offer(["yes", "no"], "claude");
  await flush();
  assert.deepEqual(sent, ["It's 4 degrees. Shall I put the heating on?", ""]);
  taps.close();
  const long = `${"The first thing on your list is long. ".repeat(20)}Shall I read the rest?`;
  const asked = askedIn(long);
  assert.ok(asked.length <= mostAskedChars && asked.endsWith("long. Shall I read the rest?") && asked.startsWith("The first"), asked);
  const one = askedIn(`${"word ".repeat(100)}yes?`);
  assert.ok(one.length <= mostAskedChars && one.startsWith("\u2026word ") && one.endsWith("word yes?"), one);
  assert.equal(askedIn("Shall we start with the kitchen", 16), "\u2026the kitchen", "never cut in the middle of a word");
});

test("answers expire after a while, from the hub, the wall and his own check", async () => {
  let at = 0;
  const { hub, calls } = fakeHub();
  const wall: (readonly string[] | null)[] = [];
  const taps = createTapAnswers({ hub, wall: (list) => void wall.push(list), ms: 20, now: () => at });
  taps.offer(["done"], "code");
  at = 21;
  assert.equal(taps.own("done"), false);
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.deepEqual(calls, ["offer done", "clear"]);
  assert.deepEqual(wall, [["done"], null]);
  taps.close();
});

test("an offer with nothing usable left clears instead, and a hub that fails is noted once until it answers again", async () => {
  const { hub, calls } = fakeHub(true);
  const notes: string[] = [];
  const taps = createTapAnswers({ hub, note: (line) => void notes.push(line) });
  taps.offer(["yes"], "claude");
  taps.offer(["<>", "  "], "claude");
  await flush();
  assert.deepEqual(calls, ["offer yes", "clear"]);
  assert.deepEqual(notes, [tapAnswersNote("the hub said: no")]);
  taps.close();
});

test("the hub client puts the answers and deletes them, with his token", async () => {
  const seen: string[] = [];
  const server = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk) => (body += chunk));
    request.on("end", () => {
      seen.push(`${request.method} ${request.url} ${request.headers.authorization} ${body}`);
      response.writeHead(request.method === "PUT" && body.includes("refuse") ? 400 : 200, { "content-type": "application/json" });
      response.end(JSON.stringify(body.includes("refuse") ? { error: "answers must be a list" } : { done: true }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const port = typeof address === "object" && address !== null ? address.port : 0;
  try {
    const hub = hubAnswers("token-made-up", `http://127.0.0.1:${port}`);
    await hub.offer(["yes", "no"], new AbortController().signal);
    await hub.clear(new AbortController().signal);
    await hub.offer(["yes"], new AbortController().signal, "Heating on?");
    assert.equal(seen.pop(), 'PUT /talk/answers Bearer token-made-up {"answers":["yes"],"question":"Heating on?"}');
    await assert.rejects(hub.offer(["refuse"], new AbortController().signal), /answers must be a list/);
    assert.deepEqual(seen.slice(0, 2), ['PUT /talk/answers Bearer token-made-up {"answers":["yes","no"]}', "DELETE /talk/answers Bearer token-made-up "]);
  } finally {
    server.close();
  }
});

test("the phone desk asks for taps only when they're on, and reads a tapped answer as typed words, tidied and cut short", async () => {
  const urls: string[] = [];
  const server = createServer((request, response) => {
    urls.push(request.url ?? "");
    response.writeHead(200, { "content-type": "text/plain; charset=utf-8", "talk-id": "00000000000000c3" });
    response.end(`  yes\u0000 please  ${"x".repeat(300)}`);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const url = `http://127.0.0.1:${typeof address === "object" && address !== null ? address.port : 0}`;
  try {
    const tapped = await hubDesk("token-made-up", url, true).next(new AbortController().signal);
    assert.equal(tapped.request?.id, "00000000000000c3");
    assert.equal(tapped.request?.typed?.startsWith("yes please x"), true);
    assert.ok((tapped.request?.typed?.length ?? 0) <= 200);
    const old = await hubDesk("token-made-up", url).next(new AbortController().signal);
    assert.equal(old.request, null, "without taps on, text from the hub is never taken as words");
    assert.deepEqual(urls, ["/talk/next?taps=1", "/talk/next"]);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
