import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import type { Features } from "../../config.js";
import type { Caller } from "../../caller.js";
import { createTalkDesk, notMeOff, notMeWaiting, pickUpMs, seenMs } from "./desk.js";
import { markHeader, marksAsked, marksFromPhil, switchedOff, talk } from "./routes.js";

function buildApp(talkOn = true, lines?: string[]) {
  const clock = { at: 1_000_000 };
  let made = 0;
  const desk = createTalkDesk(() => `${(++made).toString(16).padStart(16, "0")}`);
  const app = Fastify(lines === undefined ? {} : { logger: { level: "info", stream: { write: (line: string) => void lines.push(line) } } });
  app.decorateRequest("caller", "none");
  const who: { presser: Caller } = { presser: "login" };
  app.addHook("onRequest", async (request) => void (request.caller = request.url === "/talk/not-me" || request.url === "/talk/status" || /^\/talk\/[0-9a-f]{16}$/.test(request.url) ? who.presser : "jarvis"));
  app.register(talk, { prefix: "/talk", features: { talk: talkOn } as Features, desk, now: () => clock.at, waitMs: 20 });
  return { app, clock, desk, who };
}

const press = (app: ReturnType<typeof Fastify>) => app.inject({ method: "POST", url: "/talk/not-me" });
const status = async (app: ReturnType<typeof Fastify>) => (await app.inject({ method: "GET", url: "/talk/status" })).json() as Record<string, unknown>;

test("without a Jarvis that takes marks, nothing changes: status has no notMe and a press is refused, saying what it needs", async () => {
  const { app, desk } = buildApp();
  assert.deepEqual(await status(app), { jarvis: false });
  assert.deepEqual([(await press(app)).statusCode, (await press(app)).json()], [409, { error: notMeOff }]);
  await app.inject({ method: "GET", url: "/talk/next" });
  await app.inject({ method: "GET", url: "/talk/next?taps=1" });
  assert.deepEqual(await status(app), { jarvis: true, taps: true });
  assert.equal((await press(app)).statusCode, 409);
  assert.equal(desk.take(1_000_000, true, true), null, "nothing waits");
  assert.deepEqual([marksAsked({ marks: "1" }), marksAsked({ marks: "yes" }), marksAsked({}), marksAsked(null)], [true, false, false, false]);
});

test("while Jarvis asks for marks the status says so, a press waits for him, and he takes it as a mark with no words in it", async () => {
  const lines: string[] = [];
  const { app, clock } = buildApp(true, lines);
  await app.inject({ method: "GET", url: "/talk/next?marks=1" });
  assert.deepEqual(await status(app), { jarvis: true, notMe: true });
  const pressed = await press(app);
  assert.equal(pressed.statusCode, 202);
  const id = pressed.json().id as string;
  assert.match(id, /^[0-9a-f]{16}$/);
  assert.deepEqual([(await press(app)).statusCode, (await press(app)).json()], [409, { error: notMeWaiting }], "one at a time");
  assert.equal((await app.inject({ method: "GET", url: "/talk/next" })).statusCode, 204, "a Jarvis that doesn't ask for marks is never handed one");
  assert.equal((await app.inject({ method: "GET", url: "/talk/next?taps=1" })).statusCode, 204);
  const next = await app.inject({ method: "GET", url: "/talk/next?marks=1" });
  assert.deepEqual([next.statusCode, next.headers["talk-id"], next.headers[markHeader], next.body, next.headers["cache-control"]], [200, id, "not-me", "", "no-store"]);
  assert.equal((await app.inject({ method: "GET", url: `/talk/${id}` })).json().state, "taken");
  assert.equal((await app.inject({ method: "POST", url: `/talk/${id}/reply`, payload: { text: "I've marked that as a false wake.", voice: false } })).statusCode, 200);
  const view = (await app.inject({ method: "GET", url: `/talk/${id}` })).json();
  assert.deepEqual([view.state, view.text], ["answered", "I've marked that as a false wake."]);
  assert.equal((await press(app)).statusCode, 202, "and the next press is taken");
  clock.at += seenMs + 1;
  assert.deepEqual(await status(app), { jarvis: false }, "once he stops asking, the button goes");
  assert.equal((await press(app)).statusCode, 409);
  const logged = lines.filter((line) => line.includes("that-wasn't-me"));
  assert.equal(logged.length, 2);
  assert.deepEqual(JSON.parse(logged[0]).talk, { id, notMe: true }, "the log holds the id and a fixed word");
});

test("a press comes from the phone's login or the hub's token, never Jarvis's, the wall's or another token's, and never with talking switched off", async () => {
  const { app, who } = buildApp();
  await app.inject({ method: "GET", url: "/talk/next?marks=1" });
  for (const caller of ["jarvis", "wall", "deckbuilder", "location", "none"] as Caller[]) {
    who.presser = caller;
    const refused = await press(app);
    assert.deepEqual([refused.statusCode, refused.json()], [403, marksFromPhil], caller);
  }
  who.presser = "hub";
  assert.equal((await press(app)).statusCode, 202);
  const off = buildApp(false);
  const refused = await press(off.app);
  assert.deepEqual([refused.statusCode, refused.json()], [404, switchedOff]);
});

test("a press Jarvis doesn't take within a minute fails like a recording would, saying so", async () => {
  const { app, clock } = buildApp();
  await app.inject({ method: "GET", url: "/talk/next?marks=1" });
  const id = (await press(app)).json().id as string;
  clock.at += pickUpMs + 1;
  const view = (await app.inject({ method: "GET", url: `/talk/${id}` })).json();
  assert.deepEqual([view.state, view.text], ["failed", "Jarvis didn't pick it up within a minute."]);
  assert.equal((await app.inject({ method: "GET", url: "/talk/next?marks=1" })).statusCode, 204);
});
