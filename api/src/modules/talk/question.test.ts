import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import Fastify from "fastify";
import type { Caller } from "../../caller.js";
import type { Features } from "../../config.js";
import { askMs, createTalkDesk, mostQuestionChars } from "./desk.js";
import { movedOn, questionTooLong, talk, unknownId, whichQuestion, withdrawnByJarvis } from "./routes.js";

const features = { talk: true } as Features;
const second = Buffer.alloc(32_000, 1);

const jarvisSide = /^(GET \/talk\/next|GET \/talk\/\w+\/answer|POST \/talk\/\w+\/(heard|reply|failed|ask|withdraw|voice|voice-done|no-voice))(\?|$)/;

function buildApp(lines?: string[]) {
  const clock = { at: 1_000_000 };
  let made = 0;
  const desk = createTalkDesk(() => `${(++made).toString(16).padStart(16, "0")}`);
  const app = Fastify(lines === undefined ? {} : { logger: { level: "info", stream: { write: (line: string) => void lines.push(line) } } });
  const who: { caller: Caller | undefined } = { caller: undefined };
  app.decorateRequest("caller", "none");
  app.addHook("onRequest", async (request) => void (request.caller = request.headers["x-test-caller"] === "jarvis" ? "jarvis" : (who.caller ?? (jarvisSide.test(`${request.method} ${request.url}`) ? "jarvis" : "login"))));
  app.register(talk, { prefix: "/talk", features, desk, now: () => clock.at, waitMs: 20 });
  return { app, clock, desk, who };
}

type App = ReturnType<typeof Fastify>;

async function taken(app: App): Promise<string> {
  assert.equal((await app.inject({ method: "GET", url: "/talk/next" })).statusCode, 204);
  const sent = await app.inject({ method: "POST", url: "/talk", headers: { "content-type": "application/octet-stream" }, payload: second });
  assert.equal(sent.statusCode, 202);
  assert.equal((await app.inject({ method: "GET", url: "/talk/next" })).statusCode, 200);
  return sent.json().id as string;
}

const ask = (app: App, id: string, question: string) => app.inject({ method: "POST", url: `/talk/${id}/ask`, headers: { "x-test-caller": "jarvis" }, payload: { question } });
const answer = (app: App, id: string, payload: unknown) => app.inject({ method: "POST", url: `/talk/${id}/answer`, payload: payload as Record<string, unknown> });
const view = async (app: App, id: string) => (await app.inject({ method: "GET", url: `/talk/${id}` })).json() as { state: string; question: string | null; asks: number };
const got = async (app: App, id: string) => (await app.inject({ method: "GET", url: `/talk/${id}/answer`, headers: { "x-test-caller": "jarvis" } })).json() as { answer: string | null };

test("a yes or no only answers the question it says it's for: one for an earlier question is refused, and the page is told to look again", async () => {
  const { app, clock } = buildApp();
  const id = await taken(app);
  assert.equal((await ask(app, id, "Cancel the reminder?")).statusCode, 200);
  assert.equal((await view(app, id)).asks, 1);
  clock.at += askMs + 1;
  assert.equal((await view(app, id)).state, "heard", "the first question went unanswered");
  assert.equal((await ask(app, id, "Update the jellyfin container?")).statusCode, 200);
  assert.deepEqual(await view(app, id), { ...(await view(app, id)), state: "asking", question: "Update the jellyfin container?", asks: 2 });
  for (const yes of [true, false]) {
    const late = await answer(app, id, { yes, asks: 1 });
    assert.deepEqual([late.statusCode, late.json()], [409, movedOn], "a late answer to the first question");
  }
  const early = await answer(app, id, { yes: true, asks: 3 });
  assert.deepEqual([early.statusCode, early.json()], [409, movedOn], "nor one for a question not asked yet");
  assert.deepEqual(await got(app, id), { answer: null }, "so Jarvis is handed nothing for the second question");
  assert.deepEqual([(await view(app, id)).state, (await view(app, id)).question], ["asking", "Update the jellyfin container?"], "and it's still there to answer");
  assert.deepEqual((await answer(app, id, { yes: true, asks: 2 })).json(), { done: true });
  assert.deepEqual(await got(app, id), { answer: "yes" });
  await app.close();
});

test("the phone is told when a controller's button may say yes to the question, and only while it's asked: nothing said, or an older Jarvis, means it may not", async () => {
  const { app } = buildApp();
  const id = await taken(app);
  const asked = (payload: Record<string, unknown>) => app.inject({ method: "POST", url: `/talk/${id}/ask`, headers: { "x-test-caller": "jarvis" }, payload });
  assert.equal((await asked({ question: "Scan the library?", button: "yes" })).statusCode, 400);
  assert.equal((await asked({ question: "Scan the library?", button: true })).statusCode, 200);
  assert.equal(((await view(app, id)) as { button?: boolean }).button, true);
  await answer(app, id, { yes: true, asks: 1 });
  assert.equal("button" in (await view(app, id)), false, "gone with the question");
  for (const payload of [{ question: "Open the door?", button: false }, { question: "Open the door?" }]) {
    assert.equal((await asked(payload)).statusCode, 200);
    assert.equal("button" in (await view(app, id)), false, JSON.stringify(payload));
    await answer(app, id, { yes: false, asks: (await view(app, id)).asks });
  }
  await app.close();
});

test("an answer that doesn't say which question it's for is refused, as an old copy of the page would send it, and nothing is answered", async () => {
  const { app } = buildApp();
  const id = await taken(app);
  await ask(app, id, "Stop the download?");
  for (const payload of [{ yes: true }, { yes: false }, { yes: true, asks: "1" }, { yes: true, asks: null }, { yes: true, asks: 0 }, { yes: true, asks: -1 }, { yes: true, asks: 1.5 }, { yes: true, asks: [1] }, { yes: true, asks: true }]) {
    const refused = await answer(app, id, payload);
    assert.deepEqual([refused.statusCode, refused.json()], [400, whichQuestion], JSON.stringify(payload));
  }
  assert.deepEqual(await got(app, id), { answer: null });
  assert.equal((await view(app, id)).state, "asking", "the question is still there for a page that says which it's answering");
  assert.deepEqual((await answer(app, id, { yes: false, asks: 1 })).json(), { done: true });
  assert.deepEqual(await got(app, id), { answer: "no" });
  await app.close();
});

test("Jarvis takes back a question he's given up on, so the phone stops showing it and a late answer is refused", async () => {
  const lines: string[] = [];
  const { app, who } = buildApp(lines);
  const id = await taken(app);
  who.caller = "jarvis";
  const idle = await app.inject({ method: "POST", url: `/talk/${id}/withdraw`, payload: {} });
  assert.deepEqual([idle.statusCode, idle.json()], [409, { error: "Jarvis isn't asking anything about that now" }], "there's nothing to take back before he asks");
  await ask(app, id, "Cancel the secret reminder?");
  for (const caller of ["login", "wall", "deckbuilder", "location", "none"] as const) {
    who.caller = caller;
    const refused = await app.inject({ method: "POST", url: `/talk/${id}/withdraw`, payload: {} });
    assert.deepEqual([refused.statusCode, refused.json()], [403, withdrawnByJarvis], caller);
  }
  assert.equal((await view(app, id)).state, "asking");
  who.caller = "jarvis";
  assert.deepEqual((await app.inject({ method: "POST", url: `/talk/${id}/withdraw`, payload: {} })).json(), { done: true });
  assert.deepEqual(await view(app, id), { ...(await view(app, id)), state: "heard", question: null, asks: 1 });
  who.caller = "login";
  const late = await answer(app, id, { yes: true, asks: 1 });
  assert.deepEqual([late.statusCode, late.json()], [409, { error: "Jarvis isn't asking anything about that now" }]);
  assert.deepEqual(await got(app, id), { answer: null });
  who.caller = "hub";
  await ask(app, id, "Update the jellyfin container?");
  assert.equal((await view(app, id)).asks, 2, "the next question gets the next number");
  assert.deepEqual((await app.inject({ method: "POST", url: `/talk/${id}/withdraw`, payload: {} })).json(), { done: true }, "the hub's own token may too: with JARVIS_API_TOKEN unset it's what Jarvis uses");
  const unknown = await app.inject({ method: "POST", url: "/talk/00000000000000ff/withdraw", payload: {} });
  assert.deepEqual([unknown.statusCode, unknown.json()], [404, unknownId]);
  const logged = lines.filter((line) => line.includes("took back"));
  assert.equal(logged.length, 2);
  assert.deepEqual(JSON.parse(logged[0]).talk, { id });
  assert.ok(!lines.join("\n").includes("secret") && !lines.join("\n").includes("jellyfin"), "the log holds the id, never a question's words");
  await app.close();
});

test(`a question is shown whole or not asked: up to ${mostQuestionChars} characters is kept in full, and a longer one is refused, never stored cut short`, async () => {
  const lines: string[] = [];
  const { app, who } = buildApp(lines);
  const id = await taken(app);
  who.caller = "jarvis";
  const whole = `${"a".repeat(mostQuestionChars - 4)} end`;
  assert.equal(whole.length, mostQuestionChars);
  const over = `${"b".repeat(mostQuestionChars - 3)} end`;
  const refused = await ask(app, id, over);
  assert.deepEqual([refused.statusCode, refused.json()], [413, questionTooLong]);
  assert.deepEqual(await view(app, id), { ...(await view(app, id)), state: "taken", question: null, asks: 0 }, "nothing of it is kept, and no question is counted");
  who.caller = "login";
  assert.equal((await answer(app, id, { yes: true, asks: 1 })).statusCode, 409, "so there's nothing to say yes to");
  who.caller = "jarvis";
  assert.equal((await ask(app, id, whole)).statusCode, 200);
  assert.equal((await view(app, id)).question, whole, "the longest question allowed reaches the phone with its end");
  who.caller = "login";
  await answer(app, id, { yes: false, asks: 1 });
  who.caller = "jarvis";
  const padded = `  ${"c".repeat(mostQuestionChars - 4)}\u0000\u0001\u0002end  `;
  assert.ok(padded.length > mostQuestionChars);
  assert.equal((await ask(app, id, padded)).statusCode, 200, "the length that counts is the tidied one the phone would show");
  assert.equal((await view(app, id)).question, `${"c".repeat(mostQuestionChars - 4)} end`);
  assert.ok(!lines.join("\n").includes("bbbb") && !lines.join("\n").includes("aaaa"), "the log never holds a question's words, asked or refused");
  assert.match(questionTooLong.error, new RegExp(`at most ${mostQuestionChars} characters`));
  await app.close();
});

test("the desk itself refuses rather than cuts, and an answer needs the current question's number", () => {
  const desk = createTalkDesk(() => "00000000000000a1");
  desk.take(0);
  const added = desk.add(second, 0);
  assert.ok("id" in added);
  desk.take(1);
  assert.equal(desk.ask(added.id, "x".repeat(mostQuestionChars + 1), 2), "too long");
  assert.equal(desk.ask(added.id, `${"x".repeat(mostQuestionChars)}\u{1f996}`, 2), "too long", "an emoji over the end isn't dropped to make it fit");
  assert.equal(desk.view(added.id, 2)?.state, "taken");
  assert.equal(desk.ask("00000000000000ff", "x".repeat(mostQuestionChars + 1), 2), "unknown");
  assert.equal(desk.ask(added.id, "First?", 3), "done");
  assert.equal(desk.ask(added.id, "x".repeat(mostQuestionChars + 1), 4), "wrong state");
  assert.equal(desk.withdraw(added.id, 5), "done");
  assert.equal(desk.withdraw(added.id, 5), "wrong state");
  assert.equal(desk.ask(added.id, "Second?", 6), "done");
  assert.equal(desk.answer(added.id, true, 1, 7), "moved on");
  assert.deepEqual(desk.answerFor(added.id, 7), { answer: null });
  assert.equal(desk.answer(added.id, true, 2, 8), "done");
  assert.deepEqual(desk.answerFor(added.id, 8), { answer: "yes" });
  assert.equal(desk.answer(added.id, true, 2, 9), "wrong state");
});

test("Jarvis's own limit on a question for the phone is the hub's, so he never sends one the hub would refuse and the hub never shows less than he checked", () => {
  const source = readFileSync(new URL("../../../../jarvis/src/hub-tools.ts", import.meta.url), "utf8");
  const found = /^export const mostPhoneQuestion = (\d+);$/m.exec(source);
  assert.ok(found !== null, "jarvis/src/hub-tools.ts has mostPhoneQuestion as a plain number");
  assert.equal(Number(found[1]), mostQuestionChars);
});
