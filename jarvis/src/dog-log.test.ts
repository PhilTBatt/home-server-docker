import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { codeWordIn, hubOffNote } from "./code-words.js";
import { askDogs, dogCodeWords, dogLogOffNote, logDogs, readDogView, spokenDogs, type DogView } from "./dog-log.js";
import { dogWordFor } from "./dog-words.js";

const now = new Date("2026-11-29T12:00:00.000Z");
const none = { last: null, by: null, today: 0 };

test("the dog words are matched only while they're on, as statements or questions, whatever's around them", () => {
  assert.equal(codeWordIn("I've fed the dogs."), null, "off by default");
  const said: Array<[string, { what: "fed" | "walked"; asked: boolean }]> = [
    ["Jarvis, I've fed the dogs.", { what: "fed", asked: false }],
    ["I have just fed the dogs, thanks", { what: "fed", asked: false }],
    ["The dogs have been fed.", { what: "fed", asked: false }],
    ["Okay Jarvis, the dogs have had their dinner.", { what: "fed", asked: false }],
    ["I've walked the dogs.", { what: "walked", asked: false }],
    ["We took the dogs out for a walk.", { what: "walked", asked: false }],
    ["The dogs have been walked", { what: "walked", asked: false }],
    ["Has anyone fed the dogs?", { what: "fed", asked: true }],
    ["have the dogs been fed yet", { what: "fed", asked: true }],
    ["Did anyone feed the dogs this morning?", { what: "fed", asked: true }],
    ["When were the dogs last fed?", { what: "fed", asked: true }],
    ["Has anyone walked the dogs today?", { what: "walked", asked: true }],
    ["Have the dogs been out?", { what: "walked", asked: true }],
    ["When did the dogs last go out?", { what: "walked", asked: true }],
  ];
  for (const [words, word] of said) assert.deepEqual(codeWordIn(words, false, false, false, null, true), { kind: "dogs", ...word }, words);
  for (const words of ["I've fed the dogs?", "What should I feed the dogs?", "Should I walk the dogs?", "The dogs are out", "I fed the cat.", "Tell me about dogs."]) assert.equal(codeWordIn(words, false, false, false, null, true), null, words);
  assert.deepEqual(dogWordFor("dogs fed", false), { what: "fed", asked: false });
});

test("the reply says today's time, how many times today, or the last day it was done, in London time, and how it was logged as a note", () => {
  const view = (fed: DogView["fed"], walked: DogView["walked"] = none): DogView => ({ day: "2026-11-29", fed, walked });
  assert.deepEqual(spokenDogs("fed", view({ last: "2026-11-29T08:05:00.000Z", by: "phone", today: 1 }), now), { say: "Yes, the dogs were fed at 08:05.", note: "logged from the phone" });
  assert.deepEqual(spokenDogs("fed", view({ last: "2026-11-29T11:00:00.000Z", by: "voice", today: 2 }), now), { say: "Yes, the dogs were fed at 11:00, 2 times today.", note: "logged by voice" });
  assert.deepEqual(spokenDogs("walked", view(none, { last: "2026-11-28T18:30:00.000Z", by: "phone", today: 0 }), now), { say: "Not today. They were last walked yesterday at 18:30.", note: "logged from the phone" });
  assert.deepEqual(spokenDogs("walked", view(none, { last: "2026-11-24T18:30:00.000Z", by: "phone", today: 0 }), now).say, "Not today. They were last walked on Tuesday at 18:30.");
  assert.deepEqual(spokenDogs("fed", view(none), now), { say: "Nobody's logged feeding the dogs this past week.", note: "the dog log only knows what's been logged" });
  assert.equal(spokenDogs("fed", view({ last: "2026-07-01T23:30:00.000Z", by: "phone", today: 1 }), new Date("2026-07-02T09:00:00.000Z")).say, "Yes, the dogs were fed at 00:30.", "summer time");
});

test("yesterday and the weekday come from London's dates, and the same weekday a week back is a week ago", () => {
  const view = (walked: DogView["walked"]): DogView => ({ day: "2026-03-29", fed: none, walked });
  const afterSpring = new Date("2026-03-29T23:30:00.000Z");
  assert.equal(spokenDogs("walked", view({ last: "2026-03-28T23:45:00.000Z", by: "phone", today: 0 }), afterSpring).say, "Not today. They were last walked on Saturday at 23:45.", "two London days back across the clocks going forward");
  const afterAutumn = new Date("2026-10-26T00:30:00.000Z");
  assert.equal(spokenDogs("walked", view({ last: "2026-10-25T00:10:00.000Z", by: "phone", today: 0 }), afterAutumn).say, "Not today. They were last walked yesterday at 01:10.", "a London day back though more than 24 hours");
  assert.equal(spokenDogs("walked", view({ last: "2026-11-22T18:30:00.000Z", by: "phone", today: 0 }), now).say, "Not today. They were last walked a week ago at 18:30.");
});

test("the hub's view is read strictly", () => {
  const good = { day: "2026-11-29", fed: none, walked: { last: "2026-11-29T08:00:00.000Z", by: "voice", today: 1 }, recent: [] };
  assert.deepEqual(readDogView(good), { day: "2026-11-29", fed: none, walked: good.walked });
  for (const bad of [{}, { ...good, day: "today" }, { ...good, fed: { last: "soon", by: null, today: 0 } }, { ...good, fed: { last: null, by: "dad", today: 0 } }, { ...good, fed: { last: null, by: null, today: -1 } }]) assert.equal(readDogView(bad), null);
});

async function standIn(answer: (request: IncomingMessage, body: string) => [number, unknown]) {
  const seen: string[] = [];
  const server = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk) => (body += chunk));
    request.on("end", () => {
      seen.push(`${request.method} ${request.url} ${request.headers.authorization} ${body}`);
      const [status, reply] = answer(request, body);
      response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(reply));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { url, seen, close: () => new Promise<void>((resolve) => server.close(() => resolve())) };
}

test("logging posts what and by voice with the hub's token, and says what the hub answered", async () => {
  let status = 201;
  let off = "The dog log is switched off";
  const hub = await standIn(() => [status, status === 404 ? { error: off } : status === 500 ? { error: "The dog log couldn't be saved" } : { logged: status === 201 }]);
  const signal = new AbortController().signal;
  try {
    assert.deepEqual(await logDogs("t0k", "fed", signal, hub.url), { say: "Noted, the dogs have been fed." });
    assert.deepEqual(hub.seen, ['POST /dogs Bearer t0k {"what":"fed","by":"voice"}']);
    status = 200;
    assert.deepEqual(await logDogs("t0k", "walked", signal, hub.url), { say: "I'd already noted that." });
    status = 404;
    assert.deepEqual(await logDogs("t0k", "walked", signal, hub.url), { say: "I couldn't note that the dogs were walked. That's switched off in the hub.", note: dogLogOffNote });
    off = "The dog log is switched off: set DOG_LOG to on in api/.env";
    assert.equal((await logDogs("t0k", "walked", signal, hub.url)).note, dogLogOffNote, "an older hub's words are understood too");
    status = 500;
    assert.deepEqual(await logDogs("t0k", "fed", signal, hub.url), { say: "I couldn't note that the dogs were fed. The hub gave an error.", note: "the hub said: The dog log couldn't be saved" });
  } finally {
    await hub.close();
  }
  assert.deepEqual(await logDogs(null, "fed", signal), { say: "I couldn't note that the dogs were fed. My hub tools are off.", note: hubOffNote });
});

test("asking reads GET /dogs and answers from it, and a bad reply or a switched-off log says so", async () => {
  let reply: [number, unknown] = [200, { day: "2026-11-29", fed: { last: "2026-11-29T08:05:00.000Z", by: "phone", today: 1 }, walked: none, recent: [] }];
  const hub = await standIn(() => reply);
  const signal = new AbortController().signal;
  try {
    assert.deepEqual(await askDogs("t0k", "fed", signal, hub.url, () => now), { say: "Yes, the dogs were fed at 08:05.", note: "logged from the phone" });
    assert.deepEqual(hub.seen, ["GET /dogs Bearer t0k "]);
    reply = [200, { day: "2026-11-29" }];
    assert.deepEqual(await askDogs("t0k", "fed", signal, hub.url, () => now), { say: "I couldn't check the dog log. The hub's answer made no sense.", note: "the hub's reply wasn't a dog log" });
    for (const error of ["The dog log is switched off", "The dog log is switched off: set DOG_LOG to on in api/.env"]) {
      reply = [404, { error }];
      assert.deepEqual(await askDogs("t0k", "walked", signal, hub.url, () => now), { say: "I couldn't check the dog log. That's switched off in the hub.", note: dogLogOffNote }, error);
    }
  } finally {
    await hub.close();
  }
});

test("the words he takes as the dog log being off are the hub's own", () => {
  const hubs = /dogLogOff = \{ error: "([^"]+)" \}/.exec(readFileSync(new URL("../../api/src/modules/dogs/routes.ts", import.meta.url), "utf8"))?.[1];
  assert.equal(hubs, "The dog log is switched off");
});

test("the code words are wired only while the hub says it has the dog log", () => {
  assert.deepEqual(dogCodeWords(false, "t0k"), {});
  assert.equal(typeof dogCodeWords(true, "t0k").dogs, "function");
});
