import assert from "node:assert/strict";
import { createServer } from "node:http";
import { test, type TestContext } from "node:test";
import type { AgentSession, AnswerListener } from "./agent.js";
import type { ToolOutcome } from "./brain-tools.js";
import { createBuildWalk, lessonOnPhoneSay } from "./build-walk.js";
import { runChat, type ChatDeps } from "./chat.js";
import { phoneWordNoSay } from "./phone-words.js";
import type { PhoneDesk, PhoneEvent, PhoneRequest } from "./phone.js";
import { createPhraseTool, sdkPhraseTool } from "./phrase-tool.js";
import { changesThings, wayOf } from "./phrase-ways.js";
import type { WakeEvent } from "./wake.js";

const asSaid = "Take me to the workshop and show me, say, lesson 3 of electronics on step 4.";
const pause = () => new Promise((resolve) => setTimeout(resolve, 60));

function channel<T>() {
  const waiting: T[] = [];
  let over = false;
  let wake = () => {};
  async function* read(): AsyncGenerator<T> {
    for (;;) {
      while (waiting.length === 0 && !over) await new Promise<void>((resolve) => (wake = resolve));
      const next = waiting.shift();
      if (next === undefined) return;
      yield next;
    }
  }
  return { items: read(), push: (item: T) => void (waiting.push(item), wake()), close: () => void ((over = true), wake()) };
}

async function until(done: () => boolean) {
  for (let tries = 0; tries < 200 && !done(); tries++) await pause();
  await pause();
}

async function lessonChat(t: TestContext, how: { yes?: "yes" | "no"; phrases?: string[] } = {}) {
  const hub: unknown[] = [];
  const server = createServer((request, response) => {
    let text = "";
    request.on("data", (chunk) => (text += String(chunk)));
    request.on("end", () => {
      hub.push(text === "" ? `${request.method} ${request.url}` : [`${request.method} ${request.url}`, JSON.parse(text)]);
      response.writeHead(request.method === "GET" ? 200 : 201, { "content-type": "application/json" });
      response.end(JSON.stringify(request.method === "GET" ? { title: "Lesson 3: Reading a breadboard", steps: [{}, {}, {}, {}, {}] } : { say: "Lesson 3, step 4.", open: { guide: "lesson-3", key: 1, board: null } }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const url = `http://127.0.0.1:${typeof address === "object" && address !== null ? address.port : 0}`;
  const asked: string[] = [];
  const questions: string[] = [];
  const replies: unknown[][] = [];
  const outcomes: ToolOutcome[] = [];
  let output = "";
  const tool = createPhraseTool("", wayOf, changesThings);
  const session: AgentSession = {
    async ask(question: string, listener: AnswerListener = {}) {
      asked.push(question);
      for (const phrase of asked.length === 1 ? (how.phrases ?? []) : []) {
        listener.tool?.(sdkPhraseTool, { phrase });
        outcomes.push(await tool.run({ phrase }));
      }
      listener.text?.("Here you go.");
      return { text: "Here you go.", firstWordsMs: 1, totalMs: 2 };
    },
    readyMs: () => null,
    costUsd: () => 0,
    stoppedReason: () => null,
    close: () => {},
  };
  const lines = channel<string>();
  const wake = channel<WakeEvent>();
  const phoneEvents = channel<PhoneEvent>();
  let waiting: PhoneRequest | null = null;
  const desk: PhoneDesk = { next: async () => assert.fail("unused"), heard: async () => {}, reply: async (_id, text, _voice, _signal, opens) => void replies.push([text, opens]), failed: async (_id, text) => void replies.push(["failed", text]), ask: async (_id, question) => void questions.push(question), answer: async () => how.yes ?? "yes", withdraw: async () => {}, voice: async () => {}, voiceDone: async () => {}, noVoice: async () => {} };
  const closing = new AbortController();
  const deps: ChatDeps = {
    lines: lines.items,
    session,
    write: (text) => void (output += text),
    prompt: () => {},
    questionTimeoutMs: 1000,
    wake: wake.items,
    closing: closing.signal,
    talk: { check: async () => "", start: async () => ({ ok: true, id: 1 }), send: async () => ({ ok: false, why: "unused" }), drop: async () => null },
    buildWalk: createBuildWalk("test-token-0123456789", { url }),
    phraseTool: tool,
    email: async () => ({ say: "Nothing new.", private: true }),
    phoneWords: true,
    phone: { mode: async () => "normal", news: { events: phoneEvents.items, take: () => { const taken = waiting; waiting = null; return taken; } }, desk, hear: async () => "", voice: null },
  };
  const running = runChat(deps);
  let id = 0;
  t.after(async () => {
    closing.abort();
    for (const one of [lines, wake, phoneEvents]) one.close();
    server.closeAllConnections();
    server.close();
    await running;
  });
  return {
    hub, asked, questions, replies, outcomes, output: () => output,
    async say(text: string) {
      id++;
      wake.push({ kind: "wake", id });
      await pause();
      wake.push({ kind: "done", id, answer: { status: 200, state: "idle", reason: null, error: null, seconds: null, last: { seconds: 3, reason: "quiet", text, textProblem: null } }, textMs: 1 });
      await pause();
    },
    async fromPhone(text: string) {
      waiting = { id: "00000000000000a1", audio: new Uint8Array(0), typed: text };
      phoneEvents.push({ kind: "phone" });
      await pause();
    },
  };
}

const limit = { timeout: 20_000 };
const onWall = ["POST /guides/open", { lesson: 3, step: 4 }];

test("said in the room, his own sentence puts that lesson's step on the wall without Claude", limit, async (t) => {
  const chat = await lessonChat(t);
  await chat.say(asSaid);
  await until(() => chat.hub.length > 0 && chat.output().includes("Lesson 3, step 4."));
  assert.deepEqual([chat.hub, chat.asked, chat.output().includes("Lesson 3, step 4.")], [[onWall], [], true]);
});

test("said to the phone it opens on the phone with no question, and only that answer carries it", limit, async (t) => {
  const chat = await lessonChat(t);
  await chat.fromPhone(asSaid);
  await until(() => chat.replies.length > 0);
  assert.deepEqual([chat.hub, chat.asked, chat.questions], [["GET /guides/lesson-3"], [], []]);
  assert.deepEqual(chat.replies, [[`Lesson 3: Reading a breadboard, step 4 of 5. ${lessonOnPhoneSay}`, { lesson: 3, step: 4 }]]);
  await chat.fromPhone("What's a resistor for?");
  await until(() => chat.replies.length > 1);
  assert.deepEqual(chat.replies[1], ["Here you go.", undefined]);
});

test("said to the phone with on the wall, it's the wall's, after a yes", limit, async (t) => {
  const chat = await lessonChat(t);
  await chat.fromPhone("Put lesson 3 step 4 on the wall.");
  await until(() => chat.replies.length > 0);
  assert.deepEqual([chat.hub, chat.replies], [[onWall], [["Lesson 3, step 4.", undefined]]]);
  assert.match(chat.questions[0] ?? "", /open lesson 3 at step 4 on the wall\?$/);
  const no = await lessonChat(t, { yes: "no" });
  await no.fromPhone("Put lesson 3 step 4 on the wall.");
  await until(() => no.replies.length > 0);
  assert.deepEqual([no.hub, no.replies], [[], [[phoneWordNoSay, undefined]]]);
});

test("words the phrase doesn't know go to Claude, who can use it: on the wall from the room, and on the phone from the phone", limit, async (t) => {
  const room = await lessonChat(t, { phrases: ["show me lesson 3 step 4"] });
  await room.say("I fancy showing my mate that breadboard thing, the fourth bit.");
  await until(() => room.outcomes.length > 0);
  assert.deepEqual([room.hub, room.asked.length, room.outcomes[0]?.isError], [[onWall], 1, false]);
  const phone = await lessonChat(t, { phrases: ["show me lesson 3 step 4"] });
  await phone.fromPhone("I fancy showing my mate that breadboard thing, the fourth bit.");
  await until(() => phone.replies.length > 0);
  assert.deepEqual([phone.hub, phone.replies], [["GET /guides/lesson-3"], [["Here you go.", { lesson: 3, step: 4 }]]]);
});

test("when Claude opens a lesson and reads the email in one answer, the phone still gets the lesson", limit, async (t) => {
  const chat = await lessonChat(t, { phrases: ["show me lesson 3 step 4", "anything important in my email"] });
  await chat.fromPhone("Get my breadboard thing up, the fourth bit, and then the usual morning question.");
  await until(() => chat.replies.length > 0);
  assert.deepEqual(chat.replies, [["Here you go.\n\nNothing new.", { lesson: 3, step: 4 }]]);
});
