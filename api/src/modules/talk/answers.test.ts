import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import type { Features } from "../../config.js";
import type { Caller } from "../../caller.js";
import { answersKeptMs, createTalkDesk, mostAnswerChars, mostAnswers, mostAskedChars, pickUpMs, readAnswers, seenMs } from "./desk.js";
import { answersFromPhil, badAnswers, badAsked, jarvisOnly, talk } from "./routes.js";

const features = { talk: true } as Features;

function buildApp(caller: Caller = "jarvis", lines?: string[]) {
  const clock = { at: 1_000_000 };
  let made = 0;
  const desk = createTalkDesk(() => `${(++made).toString(16).padStart(16, "0")}`);
  const app = Fastify(lines === undefined ? {} : { logger: { level: "info", stream: { write: (line: string) => void lines.push(line) } } });
  app.decorateRequest("caller", "none");
  const who: { caller: Caller; tapper: Caller } = { caller, tapper: "login" };
  app.addHook("onRequest", async (request) => void (request.caller = request.url === "/talk/tap" ? who.tapper : who.caller));
  app.register(talk, { prefix: "/talk", features, desk, now: () => clock.at, waitMs: 20 });
  return { app, clock, desk, who };
}

async function offer(app: ReturnType<typeof Fastify>, answers: unknown) {
  return app.inject({ method: "PUT", url: "/talk/answers", payload: { answers } });
}

async function answers(app: ReturnType<typeof Fastify>) {
  return (await app.inject({ method: "GET", url: "/talk/answers" })).json() as { taps: boolean; key: string | null; answers: string[] };
}

test("without a Jarvis that takes taps, nothing changes: status has no taps, no answers are shown and a tap is refused", async () => {
  const { app } = buildApp();
  await app.inject({ method: "GET", url: "/talk/next" });
  assert.deepEqual((await app.inject({ method: "GET", url: "/talk/status" })).json(), { jarvis: true });
  assert.equal((await offer(app, ["yes", "no"])).statusCode, 200);
  assert.deepEqual(await answers(app), { taps: false, key: null, answers: [] });
  const tapped = await app.inject({ method: "POST", url: "/talk/tap", payload: { key: "0000000000000001", answer: "yes" } });
  assert.equal(tapped.statusCode, 409);
});

test("Jarvis's answers show while he takes taps, a tap of one of them waits for him as typed words, and the question is then gone", async () => {
  const { app } = buildApp();
  await app.inject({ method: "GET", url: "/talk/next?taps=1" });
  assert.deepEqual((await app.inject({ method: "GET", url: "/talk/status" })).json(), { jarvis: true, taps: true });
  assert.equal((await offer(app, ["I'm up", "5 more minutes"])).statusCode, 200);
  const shown = await answers(app);
  assert.deepEqual(shown.answers, ["I'm up", "5 more minutes"]);
  assert.equal(typeof shown.key, "string");
  const tapped = await app.inject({ method: "POST", url: "/talk/tap", payload: { key: shown.key, answer: "5 more minutes" } });
  assert.equal(tapped.statusCode, 202);
  const id = tapped.json().id as string;
  assert.deepEqual((await answers(app)).answers, [], "a tapped question is answered");
  const next = await app.inject({ method: "GET", url: "/talk/next?taps=1" });
  assert.equal(next.statusCode, 200);
  assert.equal(next.headers["talk-id"], id);
  assert.match(String(next.headers["content-type"]), /^text\/plain/);
  assert.equal(next.body, "5 more minutes");
  assert.equal((await app.inject({ method: "POST", url: `/talk/${id}/heard`, payload: { text: "5 more minutes" } })).statusCode, 200);
  assert.equal((await app.inject({ method: "GET", url: `/talk/${id}` })).json().heard, "5 more minutes");
});

test("a tap must be one of the answers offered, for the question still asked: anything else is refused and nothing waits", async () => {
  const { app } = buildApp();
  await app.inject({ method: "GET", url: "/talk/next?taps=1" });
  await offer(app, ["yes", "no"]);
  const { key } = await answers(app);
  for (const [payload, status] of [
    [{ key, answer: "yes, and delete everything" }, 400],
    [{ key, answer: "YES" }, 400],
    [{ key: "0000000000000099", answer: "yes" }, 409],
    [{ key }, 400],
    [{ answer: "yes" }, 400],
  ] as const) {
    const tapped = await app.inject({ method: "POST", url: "/talk/tap", payload });
    assert.equal(tapped.statusCode, status, JSON.stringify(payload));
  }
  assert.equal((await app.inject({ method: "GET", url: "/talk/next?taps=1" })).statusCode, 204);
  assert.deepEqual((await answers(app)).answers, ["yes", "no"]);
});

test("answers expire after a while, and when Jarvis takes them back", async () => {
  const { app, clock } = buildApp();
  await app.inject({ method: "GET", url: "/talk/next?taps=1" });
  await offer(app, ["done"]);
  assert.equal((await app.inject({ method: "DELETE", url: "/talk/answers" })).statusCode, 200);
  assert.deepEqual((await answers(app)).answers, []);
  await offer(app, ["done"]);
  clock.at += Math.min(answersKeptMs, seenMs) - 1;
  await app.inject({ method: "GET", url: "/talk/next?taps=1" });
  clock.at += answersKeptMs;
  await app.inject({ method: "GET", url: "/talk/next?taps=1" });
  assert.deepEqual((await answers(app)).answers, []);
});

test("what he asked goes to the phone with its answers, and goes when they do; one with none, and one from an older Jarvis, has none", async () => {
  const lines: string[] = [];
  const { app } = buildApp("jarvis", lines);
  await app.inject({ method: "GET", url: "/talk/next?taps=1" });
  const asks = (question: unknown) => app.inject({ method: "PUT", url: "/talk/answers", payload: { answers: ["yes", "no"], question } });
  assert.equal((await asks("Shall I put  the\nheating on?")).statusCode, 200);
  const shown = (await app.inject({ method: "GET", url: "/talk/answers" })).json() as { key: string; question?: string };
  assert.equal(shown.question, "Shall I put the heating on?");
  assert.equal((await app.inject({ method: "POST", url: "/talk/tap", payload: { key: shown.key, answer: "yes" } })).statusCode, 202);
  assert.deepEqual(await answers(app), { taps: true, key: null, answers: [] });
  for (const bad of [3, ["Heating on?"], "x".repeat(mostAskedChars + 1)]) {
    const refused = await asks(bad);
    assert.deepEqual([refused.statusCode, refused.json()], [400, badAsked], JSON.stringify(bad).slice(0, 40));
  }
  for (const none of [undefined, "", "  "]) {
    assert.equal((await asks(none)).statusCode, 200);
    assert.equal("question" in (await answers(app)), false);
  }
  assert.ok(!lines.some((line) => line.includes("heating")), "his words are never in the log");
});

test("with guests here the phone gets the answers and never what was asked", async () => {
  let shut: "guest" | "locked" | null = null;
  let guests = false;
  const app = Fastify();
  app.decorateRequest("caller", "jarvis" as never);
  app.register(talk, { prefix: "/talk", features, desk: createTalkDesk(), shut: () => shut, guest: () => guests || shut === "guest", waitMs: 20 });
  await app.inject({ method: "GET", url: "/talk/next?taps=1" });
  await app.inject({ method: "PUT", url: "/talk/answers", payload: { answers: ["done"], question: "Reminder: ring the clinic." } });
  const seen = async () => ((await app.inject({ method: "GET", url: "/talk/answers" })).json() as { question?: string }).question;
  assert.equal(await seen(), "Reminder: ring the clinic.");
  shut = "guest";
  assert.equal(await seen(), undefined);
  shut = "locked";
  assert.equal(await seen(), "Reminder: ring the clinic.", "a lockdown isn't guests, and he still answers from this phone");
  guests = true;
  assert.equal(await seen(), undefined, "and guests here in a lockdown are still guests");
});

test("only Jarvis or the hub's token offer or take back answers; a phone login can only read and tap", async () => {
  const { app, who } = buildApp("login");
  for (const [method, payload] of [["PUT", { answers: ["yes"] }], ["DELETE", undefined]] as const) {
    const reply = await app.inject({ method, url: "/talk/answers", payload });
    assert.deepEqual([reply.statusCode, reply.json()], [403, jarvisOnly], method);
  }
  who.caller = "hub";
  assert.equal((await offer(app, ["yes"])).statusCode, 200);
});

test("offered answers are short plain text: no tags, too many, too long, empty or repeated are refused", async () => {
  const { app } = buildApp();
  for (const bad of [[], ["<b>yes</b>"], ["yes", "no", "maybe", "later"], ["a".repeat(mostAnswerChars + 1)], [""], ["yes", "Yes"], "yes", [1], ["yes\u0000"]]) {
    const reply = await offer(app, bad);
    assert.deepEqual([reply.statusCode, reply.json()], [400, badAnswers], JSON.stringify(bad));
  }
  assert.deepEqual(readAnswers(["  I'm   up "]), ["I'm up"]);
  assert.equal(readAnswers(Array.from({ length: mostAnswers }, (_, i) => `answer ${i}`))?.length, mostAnswers);
});

test("a tap Jarvis doesn't pick up fails like a recording would, and the log never holds the words", async () => {
  const lines: string[] = [];
  const { app, clock } = buildApp("jarvis", lines);
  await app.inject({ method: "GET", url: "/talk/next?taps=1" });
  await offer(app, ["snooze 10 minutes"]);
  const { key } = await answers(app);
  const id = (await app.inject({ method: "POST", url: "/talk/tap", payload: { key, answer: "snooze 10 minutes" } })).json().id as string;
  clock.at += pickUpMs + 1;
  assert.equal((await app.inject({ method: "GET", url: `/talk/${id}` })).json().state, "failed");
  assert.ok(lines.some((line) => line.includes('"tapped":true')));
  assert.ok(!lines.some((line) => line.includes("snooze")), "no answer's words in the log");
});

test("an older Jarvis that doesn't ask for taps never takes a tapped answer as a recording", async () => {
  const { app } = buildApp();
  await app.inject({ method: "GET", url: "/talk/next?taps=1" });
  await offer(app, ["yes"]);
  const { key } = await answers(app);
  assert.equal((await app.inject({ method: "POST", url: "/talk/tap", payload: { key, answer: "yes" } })).statusCode, 202);
  assert.equal((await app.inject({ method: "GET", url: "/talk/next" })).statusCode, 204);
});

test("a tap is taken from the phone or with the hub's token, never with Jarvis's own, so he can't tap an answer to his own question", async () => {
  const { app, who } = buildApp();
  await app.inject({ method: "GET", url: "/talk/next?taps=1" });
  assert.equal((await offer(app, ["I'm up", "5 more minutes"])).statusCode, 200);
  const shown = await answers(app);
  assert.deepEqual(shown.answers, ["I'm up", "5 more minutes"]);
  for (const tapper of ["jarvis", "wall", "none"] as const) {
    who.tapper = tapper;
    const refused = await app.inject({ method: "POST", url: "/talk/tap", payload: { key: shown.key, answer: "I'm up" } });
    assert.deepEqual([refused.statusCode, refused.json()], [403, answersFromPhil], tapper);
  }
  assert.deepEqual((await answers(app)).answers, ["I'm up", "5 more minutes"], "the question is still there");
  who.tapper = "hub";
  assert.equal((await app.inject({ method: "POST", url: "/talk/tap", payload: { key: shown.key, answer: "I'm up" } })).statusCode, 202);
});
