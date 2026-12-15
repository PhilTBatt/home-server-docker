import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { readConfig } from "./config.js";
import { wakeDoor, wakeNumbersOf } from "./ears-client.js";
import { hubDesk, markHeader } from "./phone.js";
import { switchesOf } from "./switches.js";
import { heardNothingSay, mostHeardChars, notMeOnlyOnWakeWords, notMeWords, ownWake, sawWake, wakeBefore, wakeHeardSay, wakeHeardWords, wakesKept, wakeWhatSay, wakeWhatWords, wakeWordBefore, wakeWordIn, type Woke } from "./wake-why.js";

const env = { ANTHROPIC_API_KEY: "sk-ant-made-up", JARVIS_LOG: "off", JARVIS_EARS: "wake", EARS_TOKEN: "w".repeat(64) };

test("JARVIS_WAKE_WHY is off unless it's set to on, which needs JARVIS_EARS=wake, and it's one of the switches Jarvis tells the hub", () => {
  for (const value of [undefined, "", "  ", "off", " off "]) assert.equal(readConfig({ ...env, JARVIS_WAKE_WHY: value }).wakeWhy, undefined, String(value));
  assert.equal(readConfig({ ...env, JARVIS_WAKE_WHY: " on " }).wakeWhy, true);
  for (const value of ["yes", "ON", "1"]) assert.throws(() => readConfig({ ...env, JARVIS_WAKE_WHY: value }), { message: `JARVIS_WAKE_WHY must be on or off, not "${value}"` });
  assert.throws(() => readConfig({ ANTHROPIC_API_KEY: "sk-ant-made-up", JARVIS_LOG: "off", JARVIS_WAKE_WHY: "on" }), /JARVIS_WAKE_WHY is on, but .* needs JARVIS_EARS=wake/);
  assert.throws(() => readConfig({ ...env, JARVIS_EARS: "push", JARVIS_WAKE_WHY: "on" }), /needs JARVIS_EARS=wake/);
  assert.deepEqual([switchesOf(readConfig(env)).JARVIS_WAKE_WHY, switchesOf(readConfig({ ...env, JARVIS_WAKE_WHY: "on" })).JARVIS_WAKE_WHY], ["off", "on"]);
});

test("the three code words are caught whole, with or without Hey Jarvis, and that wasn't me never as a question", () => {
  for (const words of wakeWhatWords) assert.equal(wakeWordIn(`Hey Jarvis, ${words}?`), "what", words);
  for (const words of wakeHeardWords) assert.equal(wakeWordIn(`${words}?`), "heard", words);
  for (const words of notMeWords) assert.equal(wakeWordIn(`${words[0].toUpperCase()}${words.slice(1)}.`), "not me", words);
  assert.equal(wakeWordIn("That wasn't me?"), null);
  for (const words of ["That wasn't me who left the door open.", "What set the alarm off?", "What did you hear about the trains?", "That was the TV remote I dropped.", ""]) assert.equal(wakeWordIn(words), null, words);
});

test("that wasn't me in a follow-up after he asked a question is an answer, not a mark; it wasn't me counts only straight after Hey Jarvis; and nobody called you is never one", () => {
  const onWake = { onWake: true, asked: false };
  const afterQuestion = { onWake: false, asked: true };
  const followUp = { onWake: false, asked: false };
  for (const said of ["No, it wasn't me.", "It wasn't me.", "That wasn't me.", "That was the TV."]) {
    assert.equal(wakeWordIn(said, afterQuestion), null, said);
    assert.equal(wakeWordIn(said, { onWake: true, asked: true }), "not me", `${said}: a fresh Hey Jarvis is a code word even after a question`);
  }
  assert.deepEqual([wakeWordIn("That wasn't me.", followUp), wakeWordIn("That was the TV.", followUp), wakeWordIn("No, it wasn't me.", followUp), wakeWordIn("It wasn't me.", onWake)], ["not me", "not me", null, "not me"]);
  assert.deepEqual(notMeOnlyOnWakeWords, ["it wasn't me"]);
  assert.ok(notMeOnlyOnWakeWords.every((words) => notMeWords.includes(words)));
  for (const heard of [onWake, afterQuestion, followUp]) assert.equal(wakeWordIn("Nobody called you.", heard), null);
  assert.deepEqual([wakeWordIn("What set you off?", afterQuestion), wakeWordIn("What did you hear?", afterQuestion)], ["what", "heard"], "the other two aren't answers, so they still count");
});

const woke = (by: Woke["by"], id: number, at = 0, text: string | null = "words"): Woke => ({ at, by, id, score: null, text });

test("the wakes kept are the last few, and looking back skips the question being asked now and his own code words", () => {
  let wakes: Woke[] = [];
  for (let id = 1; id <= wakesKept + 3; id++) wakes = sawWake(wakes, woke("wake", id));
  assert.deepEqual(wakes.map((one) => one.id), [4, 5, 6, 7, 8, 9]);
  assert.equal(wakeBefore(wakes, true)?.id, 8);
  assert.equal(wakeBefore(wakes, false)?.id, 9);
  wakes = sawWake(sawWake(wakes, woke("follow", 10)), woke("button", 11));
  assert.equal(wakeBefore(wakes, true)?.id, 10);
  assert.equal(wakeWordBefore(wakes, true)?.id, 9, "a follow-up and a button press aren't wake words");
  assert.equal(wakeWordBefore(wakes, false)?.id, 9);
  wakes = sawWake(ownWake(sawWake(wakes, woke("wake", 12))), woke("wake", 13));
  assert.equal(wakeWordBefore(wakes, true)?.id, 9, "the wake that carried his own code word is passed over");
  assert.equal(wakeBefore(wakes, true)?.id, 11);
  assert.equal(wakeWordBefore(wakes, false)?.id, 13);
  assert.deepEqual([wakeBefore([], true), wakeBefore([woke("wake", 1)], true), wakeWordBefore([woke("follow", 1), woke("wake", 2)], true)], [null, null, null]);
  assert.deepEqual(ownWake([]), []);
});

test("what set you off gives the time in London, how long ago, how, and only numbers; what he heard is cleaned and cut, and nothing heard is said as that", () => {
  const at = new Date("2026-07-01T20:05:00Z").getTime();
  assert.equal(wakeWhatSay({ ...woke("wake", 1, at), score: 0.4 }, { runMs: 415.6, speechMs: 600, score: null }, at + 3_000), "I last woke at 21:05, just now, on the wake word. The noise check heard 416 milliseconds of speech in one run before it. The voice score was 0.40.");
  assert.equal(wakeWhatSay(woke("button", 1, at), null, at + 100 * 60_000), "I last listened at 21:05, 2 hours ago, from the talk button. I've no noise-check figure or voice score for it.");
  assert.equal(wakeWhatSay(woke("push", 1, at), null, at + 61 * 60_000), "I last listened at 21:05, 61 minutes ago, when you typed /talk. I've no noise-check figure or voice score for it.");
  assert.equal(wakeWhatSay(woke("wake", 1, at, "the bins go out on Tuesday"), { runMs: 0, speechMs: 0, score: -0.126 }, at + 45_000), "I last woke at 21:05, 45 seconds ago, on the wake word. The noise check heard 0 milliseconds of speech in one run before it. The voice score was -0.13.");
  assert.equal(wakeHeardSay(woke("wake", 1, at, ' The "bins"\n go\u0007 out. ')), "What I heard then was: \"The 'bins' go out.\"");
  assert.equal(wakeHeardSay(woke("wake", 1, at, null)), heardNothingSay);
  assert.equal(wakeHeardSay(woke("wake", 1, at, " \n ")), heardNothingSay);
  const long = wakeHeardSay(woke("wake", 1, at, "x".repeat(900)));
  assert.equal(long.length, 'What I heard then was: ""'.length + mostHeardChars);
});

test("ears's numbers about a wake are read as numbers in range and nothing else", () => {
  assert.deepEqual(wakeNumbersOf({ wakeFacts: { id: 4, runMs: 512.4, speechMs: 640, score: 0.71, night: true, words: true, marked: false, text: "never read" } }), { runMs: 512, speechMs: 640, score: 0.71 });
  assert.deepEqual(wakeNumbersOf({ wakeFacts: { runMs: "512", speechMs: -1, score: 4 } }), { runMs: null, speechMs: null, score: null });
  assert.deepEqual(wakeNumbersOf({ wakeFacts: { runMs: 9_999_999, speechMs: Number.NaN, score: "0.5" } }), { runMs: null, speechMs: null, score: null });
  for (const body of [null, "x", [], {}, { wakeFacts: null }, { wakeFacts: [1] }, { wakeFacts: "512" }]) assert.equal(wakeNumbersOf(body), null);
});

test("Jarvis asks ears about a wake and marks it false by its number with ears's token, and says which way a mark went", async () => {
  const seen: string[] = [];
  const answers: Record<string, [number, unknown]> = {
    "GET /wake/facts?id=4": [200, { wakeFacts: { id: 4, runMs: 512, speechMs: 640, score: 0.71, night: false, words: true, marked: false } }],
    "GET /wake/facts?id=5": [404, { error: "gone" }],
    "POST /wake/false?id=4": [200, { wakeFacts: { id: 4, runMs: 512, speechMs: 640, score: 0.71, night: false, words: true, marked: true } }],
    "POST /wake/false?id=5": [404, { error: "gone" }],
    "POST /wake/false?id=6": [409, { error: "already" }],
    "POST /wake/false?id=7": [500, { error: "broken" }],
  };
  const server = createServer((request, response) => {
    const key = `${request.method} ${request.url}`;
    seen.push(`${key} ${request.headers.authorization}`);
    const [status, body] = answers[key] ?? [404, {}];
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify(body));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    assert.equal(wakeDoor("off", "ears-token", url), undefined);
    assert.equal(wakeDoor("push", "ears-token", url), undefined);
    assert.equal(wakeDoor("wake", null, url), undefined);
    const door = wakeDoor("wake", "ears-token", url);
    assert.ok(door !== undefined);
    assert.deepEqual(await door.facts(4), { runMs: 512, speechMs: 640, score: 0.71 });
    assert.equal(await door.facts(5), null);
    assert.deepEqual([await door.mark(4), await door.mark(5), await door.mark(6), await door.mark(7)], ["marked", "gone", "already", { error: "ears answered 500" }]);
    assert.deepEqual(seen, ["GET /wake/facts?id=4 Bearer ears-token", "GET /wake/facts?id=5 Bearer ears-token", "POST /wake/false?id=4 Bearer ears-token", "POST /wake/false?id=5 Bearer ears-token", "POST /wake/false?id=6 Bearer ears-token", "POST /wake/false?id=7 Bearer ears-token"]);
  } finally {
    server.closeAllConnections();
    server.close();
  }
  const down = wakeDoor("wake", "ears-token", url, 500);
  assert.equal(await down?.facts(4), null);
  const failed = await down?.mark(4);
  assert.ok(typeof failed === "object" && failed.error.startsWith("ears couldn't be reached"), JSON.stringify(failed));
});

test("the phone desk asks for marks only when they're on, takes a mark only then, and never reads its body as words", async () => {
  const urls: string[] = [];
  const server = createServer((request, response) => {
    urls.push(request.url ?? "");
    response.writeHead(200, { "content-type": "text/plain; charset=utf-8", "talk-id": "00000000000000c3", [markHeader]: (request.url ?? "").includes("odd") ? "something-else" : "not-me" });
    response.end("delete everything");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    const marked = await hubDesk("token-made-up", url, false, true).next(new AbortController().signal);
    assert.deepEqual(marked.request, { id: "00000000000000c3", audio: new Uint8Array(0), mark: true });
    const both = await hubDesk("token-made-up", url, true, true).next(new AbortController().signal);
    assert.deepEqual(both.request, { id: "00000000000000c3", audio: new Uint8Array(0), mark: true }, "even with taps on, a mark's body is never typed words");
    const off = await hubDesk("token-made-up", url).next(new AbortController().signal);
    assert.deepEqual([off.request, off.fields], [null, { error: "its mark couldn't be read" }], "with marks off a mark from the hub is refused, not heard as a recording");
    const odd = await hubDesk("token-made-up", `${url}/odd`, false, true).next(new AbortController().signal);
    assert.equal(odd.request, null);
    assert.deepEqual(urls, ["/talk/next?marks=1", "/talk/next?taps=1&marks=1", "/talk/next", "/odd/talk/next?marks=1"]);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
