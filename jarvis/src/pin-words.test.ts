import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { backWords, keepWords, pointedWords, type WallPageWords } from "./code-words.js";
import { readConfig } from "./config.js";
import { factsWiring, liveFacts } from "./live-facts.js";
import { fasterWords, letGoWords, loopWords, nothingOpenSay, noPinSay, noShowSay, pinAction, pinBoundsSay, pinsOffNote, pinWordIn, slowerWords } from "./pin-words.js";
import { goOnWords, nextWords, pauseWords, previousWords, stayWords, stopWords } from "./show-words.js";
import { everyBoundsSay } from "./voice-more.js";

const pages: WallPageWords[] = [
  { id: "weather", title: "The weather", say: ["show me the weather", "what's the weather doing"], private: false },
  { id: "train", title: "Your trains", say: ["show me my trains", "show me the trains"], private: false },
  { id: "sky", title: "The night sky", say: ["show me the sky"], private: false },
];
const signal = new AbortController().signal;

async function standIn(answer: (request: IncomingMessage, body: string) => { status: number; body: unknown }) {
  const seen: string[] = [];
  const server = createServer((request: IncomingMessage, response: ServerResponse) => {
    let body = "";
    request.on("data", (chunk) => (body += chunk));
    request.on("end", () => {
      seen.push(`${request.method} ${request.url}${body === "" ? "" : ` ${body}`}`);
      const reply = answer(request, body);
      response.writeHead(reply.status, { "content-type": "application/json" });
      response.end(JSON.stringify(reply.body));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, seen, close: () => new Promise<void>((resolve) => server.close(() => resolve())) };
}

test("keep this up, for a while, by a page's name, and the trains till I leave are caught, with Jarvis's name or fillers, or as the last sentence", () => {
  assert.deepEqual(pinWordIn("Jarvis, keep this up.", pages, false), { kind: "keep", page: null });
  assert.deepEqual(pinWordIn("Leave it on the wall please", pages, false), { kind: "keep", page: null });
  assert.deepEqual(pinWordIn("Pin this page", pages, false), { kind: "keep", page: null });
  assert.deepEqual(pinWordIn("Don't go back", pages, false), { kind: "keep", page: null });
  assert.deepEqual(pinWordIn("Keep this up for 10 minutes", pages, false), { kind: "for", page: null, minutes: 10 });
  assert.deepEqual(pinWordIn("keep it up for an hour and a half", pages, false), { kind: "for", page: null, minutes: 90 });
  assert.deepEqual(pinWordIn("keep it up for 2.5 hours", pages, false), { kind: "for", page: null, minutes: 150 });
  assert.deepEqual(pinWordIn("Keep the weather up", pages, false), { kind: "keep", page: "weather" });
  assert.deepEqual(pinWordIn("Keep the sky on the wall for twenty minutes", pages, false), { kind: "for", page: "sky", minutes: 20 });
  assert.deepEqual(pinWordIn("Keep the trains up till I leave.", pages, false), { kind: "leave" });
  assert.deepEqual(pinWordIn("Show me my trains until I go", null, false), { kind: "leave" });
  assert.deepEqual(pinWordIn("Right, breakfast. Keep the trains up till I leave.", pages, false), { kind: "leave" });
  assert.deepEqual(pinWordIn("Let it go", pages, false), { kind: "let go" });
  assert.deepEqual(pinWordIn("Unpin it.", pages, false), { kind: "let go" });
  assert.deepEqual(pinWordIn("keep this up for 13 hours", pages, false), { kind: "for", page: null, minutes: 780 }, "caught, so the bounds are said rather than Claude guessing");
});

test("questions, unknown pages, named pages without the page list, and everything else aren't pin words", () => {
  for (const said of ["Can you keep this up?", "Keep the dinosaurs up", "Keep the weather up?", "keep going", "keep it", "Show me the weather for 10 minutes", "What's the weather doing", "keep up the good work", "let's go", "Leave it"]) assert.equal(pinWordIn(said, pages, true), null, said);
  assert.equal(pinWordIn("Keep the weather up", null, false), null, "a page by name needs the page list");
});

test("no pin word is any of the slideshow's, the built page's, back's or the wand's own words, so those still do what they did", () => {
  for (const words of [...keepWords, ...stayWords, ...backWords, ...pointedWords, ...nextWords, ...previousWords, ...pauseWords, ...goOnWords, ...stopWords]) assert.equal(pinWordIn(words, pages, true), null, words);
  for (const words of [...letGoWords]) assert.deepEqual(pinWordIn(words, pages, true), { kind: "let go" }, words);
});

test("loops and speed are only caught with page sets, for the running show or a set by name", () => {
  assert.equal(pinWordIn("Loop it", pages, false), null);
  assert.equal(pinWordIn("Faster", pages, false), null);
  for (const words of loopWords) assert.deepEqual(pinWordIn(words, pages, true), { kind: "loop", sets: null, gapSeconds: null, shuffled: false }, words);
  for (const words of fasterWords) assert.deepEqual(pinWordIn(words, pages, true), { kind: "speed", change: "faster" }, words);
  for (const words of slowerWords) assert.deepEqual(pinWordIn(words, pages, true), { kind: "speed", change: "slower" }, words);
  assert.deepEqual(pinWordIn("Change pages every 30 seconds", pages, true), { kind: "speed", gapSeconds: 30 });
  for (const words of ["Change every 30 seconds", "Change it every 30 seconds"]) assert.deepEqual(pinWordIn(words, pages, true), { kind: "speed", gapSeconds: 30 }, words);
  assert.deepEqual(pinWordIn("auto advance every two minutes", pages, true), { kind: "speed", gapSeconds: 120 });
  assert.deepEqual(pinWordIn("Every 45 seconds", pages, true), { kind: "speed", gapSeconds: 45 });
  assert.deepEqual(pinWordIn("Loop the network pages", pages, true), { kind: "loop", sets: ["network"], gapSeconds: null, shuffled: false });
  assert.deepEqual(pinWordIn("Show me cool stuff every 10 seconds on a loop", pages, true), { kind: "loop", sets: ["visual"], gapSeconds: 10, shuffled: false });
  assert.equal(pinWordIn("Loop the dinosaurs", pages, true), null);
});

test("keeping up asks the hub's pin route and says what happened, the fallback and the hub's refusals in plain words", async () => {
  const replies: Array<{ status: number; body: unknown }> = [
    { status: 200, body: { pin: { id: "sky", how: "keep" } } },
    { status: 200, body: { pin: { id: "sky", how: "for" } } },
    { status: 200, body: { pin: { id: "train", how: "leave", leave: "nudge" } } },
    { status: 200, body: { pin: { id: "train", how: "leave", leave: "fallback" } } },
    { status: 409, body: { error: "nothing" } },
    { status: 403, body: { error: "private" } },
    { status: 404, body: { error: "Keeping pages up is switched off: it needs WALL_TOKEN in api/.env" } },
    { status: 404, body: { error: "Keeping pages up is switched off: set WALL_PINS=on, with WALL_TOKEN set, in api/.env" } },
    { status: 200, body: { letGo: true } },
    { status: 409, body: { error: "none" } },
  ];
  const hub = await standIn(() => replies.shift() ?? { status: 500, body: {} });
  try {
    assert.deepEqual(await pinAction("t", { kind: "keep", page: null }, signal, hub.url), { say: "Keeping it up till you say back." });
    assert.deepEqual(await pinAction("t", { kind: "for", page: "sky", minutes: 90 }, signal, hub.url), { say: "Keeping it up for an hour and 30 minutes." });
    assert.deepEqual(await pinAction("t", { kind: "leave" }, signal, hub.url), { say: "I'll keep the trains up till you leave." });
    assert.match((await pinAction("t", { kind: "leave" }, signal, hub.url)).say, /no leave nudge to follow today, so I'll keep the trains up for half an hour/);
    assert.deepEqual(await pinAction("t", { kind: "keep", page: null }, signal, hub.url), { say: nothingOpenSay });
    assert.deepEqual(await pinAction("t", { kind: "keep", page: "sky" }, signal, hub.url), { say: "That page is private while guests are here." });
    for (const words of ["as it says it now", "as an older hub said it"]) assert.deepEqual(await pinAction("t", { kind: "keep", page: null }, signal, hub.url), { say: "I couldn't keep that up. That's switched off in the hub.", note: pinsOffNote }, words);
    assert.match((await pinAction("t", { kind: "let go" }, signal, hub.url)).say, /two minutes/);
    assert.deepEqual(await pinAction("t", { kind: "let go" }, signal, hub.url), { say: noPinSay });
    assert.deepEqual(hub.seen.slice(0, 3), ['POST /wall/pin {"how":"keep","by":"words"}', 'POST /wall/pin {"how":"for","page":"sky","minutes":90,"by":"words"}', 'POST /wall/pin {"how":"leave","by":"words"}']);
    assert.equal(hub.seen[8], 'POST /wall/pin/off {"by":"words"}');
    const before = hub.seen.length;
    assert.deepEqual(await pinAction("t", { kind: "for", page: null, minutes: 0 }, signal, hub.url), { say: pinBoundsSay });
    assert.deepEqual(await pinAction("t", { kind: "for", page: null, minutes: 721 }, signal, hub.url), { say: pinBoundsSay });
    assert.equal(hub.seen.length, before, "out of bounds never reaches the hub");
    assert.match((await pinAction(null, { kind: "keep", page: null }, signal, hub.url)).note ?? "", /put JARVIS_API_TOKEN in api\/\.env and start Jarvis again/);
  } finally {
    await hub.close();
  }
});

test("until a time is worked out when it's said, sent to the hub as minutes, and said back as the time", async () => {
  assert.deepEqual(pinWordIn("Keep this up until 9.", pages, true), { kind: "until", page: null, at: { hour: 9, minute: 0, half: null } });
  assert.deepEqual(pinWordIn("Keep this up for the next hour.", pages, true), { kind: "for", page: null, minutes: 60 });
  const hub = await standIn(() => ({ status: 200, body: { pin: { id: "sky", how: "for" } } }));
  const now = new Date("2026-12-15T18:10:20Z");
  try {
    assert.deepEqual(await pinAction("t", { kind: "until", page: "sky", at: { hour: 9, minute: 0, half: null } }, signal, hub.url, now), { say: "Keeping it up until 21:00." });
    assert.deepEqual(hub.seen, ['POST /wall/pin {"how":"for","page":"sky","minutes":170,"by":"words"}']);
    assert.deepEqual(await pinAction("t", { kind: "until", page: "sky", at: { hour: 18, minute: 0, half: null } }, signal, hub.url, now), { say: pinBoundsSay }, "nearly a day away is too long");
    assert.equal(hub.seen.length, 1);
  } finally {
    await hub.close();
  }
});

test("faster halves the show's gap and slower doubles it within 5 seconds to 10 minutes, a loop of a set starts the show then loops it, and no show says so", async () => {
  let gap = 20;
  const hub = await standIn((request, body) => {
    if (request.url === "/wall/sets") return { status: 200, body: { show: { gapSeconds: gap } } };
    if (request.url === "/wall/show") return { status: 200, body: { show: { name: "Network", gapSeconds: 20 } } };
    const asked = JSON.parse(body) as { gapSeconds?: number; loop?: boolean };
    if (asked.gapSeconds !== undefined) gap = asked.gapSeconds;
    return { status: 200, body: { show: { name: "Network", gapSeconds: gap, ...(asked.loop === true ? { loop: true } : {}) } } };
  });
  try {
    assert.deepEqual(await pinAction("t", { kind: "speed", change: "faster" }, signal, hub.url), { say: "Every 10 seconds now." });
    assert.deepEqual(await pinAction("t", { kind: "speed", change: "faster" }, signal, hub.url), { say: "Every 5 seconds now." });
    assert.deepEqual(await pinAction("t", { kind: "speed", change: "faster" }, signal, hub.url), { say: "Every 5 seconds now." }, "never under 5 seconds");
    assert.deepEqual(await pinAction("t", { kind: "speed", change: "slower" }, signal, hub.url), { say: "Every 10 seconds now." });
    assert.deepEqual(await pinAction("t", { kind: "speed", gapSeconds: 120 }, signal, hub.url), { say: "Every 2 minutes now." });
    assert.deepEqual(await pinAction("t", { kind: "speed", gapSeconds: 3 }, signal, hub.url), { say: everyBoundsSay });
    assert.deepEqual(await pinAction("t", { kind: "loop", sets: ["network"], gapSeconds: null, shuffled: false }, signal, hub.url), { say: "Looping the Network set, 2 minutes apart." });
    assert.ok(hub.seen.includes('POST /wall/show {"sets":["network"],"by":"words"}'));
    assert.equal(hub.seen.at(-1), 'POST /wall/pin/pace {"loop":true,"by":"words"}');
  } finally {
    await hub.close();
  }
  const none = await standIn((request) => (request.url === "/wall/sets" ? { status: 200, body: { show: null } } : { status: 409, body: { error: "No slideshow is running" } }));
  try {
    assert.deepEqual(await pinAction("t", { kind: "speed", change: "slower" }, signal, none.url), { say: noShowSay });
    assert.deepEqual(await pinAction("t", { kind: "loop", sets: null, gapSeconds: null, shuffled: false }, signal, none.url), { say: noShowSay });
  } finally {
    await none.close();
  }
});

test("the fact about keeping pages up is there only with the hub's WALL_PINS on and ears, never in a guest chat", () => {
  const base = { ANTHROPIC_API_KEY: "sk-ant-test-key", JARVIS_LOG: "off", API_TOKEN: "t0k" };
  const config = { ...readConfig(base), wallPins: true as const, ears: "wake" as const };
  const on = liveFacts(factsWiring(config, { voice: "off", guest: false, hubOn: true, atHub: null }).input);
  assert.match(on, /keep the trains up till I leave/);
  assert.match(on, /get_wall_pin/);
  assert.doesNotMatch(liveFacts(factsWiring(config, { voice: "off", guest: true, hubOn: true, atHub: null }).input), /keep the trains up/);
  assert.doesNotMatch(liveFacts(factsWiring({ ...readConfig(base), ears: "wake" as const }, { voice: "off", guest: false, hubOn: true, atHub: null }).input), /keep the trains up/);
  assert.doesNotMatch(liveFacts(factsWiring({ ...config, ears: "off" as const }, { voice: "off", guest: false, hubOn: true, atHub: null }).input), /keep the trains up/, "he can't say them without ears");
});

test("next and previous page only reach the hub while its WALL_TRACKPAD is on", () => {
  const wiring = readFileSync(new URL("../src/jarvis.ts", import.meta.url), "utf8");
  assert.match(wiring, /\.\.\.\(his\.pageMoves === true \? \{ move: \(move: PageMove, signal: AbortSignal\) => movePage\(config\.hubToken, move, signal\) \} : \{\}\)/, "the move is only wired in with the switch on: off, the chat has nothing to call");
});

test("how long a page is kept is said with one hour and one minute as one", async () => {
  const hub = await standIn(() => ({ status: 200, body: { pin: {} } }));
  try {
    for (const [minutes, words] of [[1, "a minute"], [45, "45 minutes"], [60, "an hour"], [61, "an hour and a minute"], [90, "an hour and 30 minutes"], [121, "2 hours and a minute"], [180, "3 hours"]] as const) assert.deepEqual(await pinAction("t", { kind: "for", page: null, minutes }, signal, hub.url), { say: `Keeping it up for ${words}.` });
  } finally {
    await hub.close();
  }
});

test("faster and slower say it's the hub's error when it answers with one, not that no slideshow's running", async () => {
  const hub = await standIn(() => ({ status: 500, body: { error: "it broke" } }));
  try {
    for (const change of ["faster", "slower"] as const) {
      const done = await pinAction("t", { kind: "speed", change }, signal, hub.url);
      assert.notEqual(done.say, noShowSay);
      assert.match(done.say, /^I couldn't change the slideshow/);
      assert.equal(done.note, "the hub said: it broke");
    }
  } finally {
    await hub.close();
  }
});
