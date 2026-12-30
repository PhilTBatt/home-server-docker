import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { himselfNotShownLine, notInGuestSay, routineNothingSay, type ChatDeps } from "./chat.js";
import { createHimself, himselfMissedSay, himselfNotNow, himselfNotSetOffSay, himselfNotYoursSay, himselfRoomOnlySay, type HimselfHub, type HimselfReply } from "./drive-himself.js";
import { endPlain, type Manner } from "./drive-himself-manner.js";
import type { Numbers, Thinker, Thought } from "./drive-himself-think.js";
import { onDriveWord } from "./drive-words.js";
import type { EarsVoice } from "./ears-client.js";
import type { Routine } from "./routines.js";
import type { SpeechReport } from "./speech-queue.js";
import { openHouse, phil, standInPages, token, type House } from "./stand-in-house.js";

const limit = { timeout: 10_000 };
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const numbers: Numbers = { tries: 1, inputTokens: 1, outputTokens: 1, costEstimateUsd: 0.01 };
const manner: Manner = { setOff: (goal) => `Off I go: ${goal}.`, forMove: (does) => `I'll go ${does}.`, forEnd: (why, tell) => (tell === "" ? endPlain[why] : tell) };
const thought: Thought = { saw: "a green slipper", sure: "high", way: "forward", much: "little", say: "on", answer: "going", tell: "" };
const stranger: EarsVoice = { owner: false, who: null, score: 0.1 };
const found = "The slipper's by the door.";

function finds(after: number): Thinker {
  let looks = 0;
  return async () => ({ thought: ++looks > after ? { ...thought, answer: "found", tell: found } : thought, numbers });
}

async function room(options: { driveMs?: number; claude?: () => Promise<string>; think?: Thinker; moveMs?: number; words?: boolean; changed?: Partial<ChatDeps> } = {}) {
  const calls: string[] = [];
  let picture = 0;
  const signal = new AbortController().signal;
  const reply = (fields: Record<string, unknown>): HimselfReply => ({ status: 200, fields });
  let house: House | null = null;
  const hub: HimselfHub = {
    drive: async () => (options.driveMs === undefined ? undefined : await wait(options.driveMs), reply({ on: house?.hub.driving === true })),
    go: async (goal, words) => (calls.push(`go ${goal}: ${words}`), reply({ go: "0a1b2c3d" })),
    look: async (go) => (calls.push("look"), await wait(1), reply({ v: 1, go, picture: ++picture, photo: "YQ==", near: null, last: null, home: null, left: { pictures: 9, moves: 9, seconds: 99 } })),
    plan: async (plan) => (calls.push(`plan ${plan.picture}`), reply({ ok: true, does: "forward a little" })),
    async move(_go, moved, one) {
      calls.push(`move ${moved}`);
      await new Promise<void>((resolve, reject) => {
        const cut = () => (clearTimeout(timer), calls.push("move cut"), reject(new Error("aborted")));
        const timer = setTimeout(() => (one.removeEventListener("abort", cut), resolve()), options.moveMs ?? 1);
        one.addEventListener("abort", cut, { once: true });
      });
      return reply({ v: 1, did: "all", why: null, ms: 1 });
    },
    hold: async () => (calls.push("hold"), reply({})),
    end: async (why) => (calls.push(`end ${why}`), reply({ on: false })),
    stop: async () => (calls.push("stop"), reply({ on: false })),
    told: async () => reply({ on: false, ended: null }),
  };
  const himself: ChatDeps["himself"] = (one) => createHimself({ ...one, hub, think: options.think ?? finds(1), manner, turnOn: (at) => onDriveWord(token, { kind: "on" }, at), note: () => {}, now: () => Date.now(), signal, times: { freeMs: 1, checkMs: 5, untoldMs: 200 } });
  house = await openHouse({ pages: standInPages([]), ...(options.claude === undefined ? {} : { claude: options.claude }), changed: { himselfWords: options.words ?? true, himself, ...options.changed } });
  const reaches = async (call: string) => {
    for (let round = 0; round < 1_000 && !calls.includes(call); round++) await wait(2);
    assert.ok(calls.includes(call), `${call} in ${calls.join(", ")}`);
  };
  const moving = async () => {
    if (house !== null) house.hub.driving = true;
    await house?.say("Have a look round.");
    await reaches("move 1");
  };
  return { ...house, calls, reaches, moving };
}

const posts = (asks: readonly { method: string; path: string }[]) => asks.filter((ask) => ask.method === "POST").map((ask) => ask.path);

test("asked by name with drive mode off, he turns it on, puts it on the wall, sets off, and says what he found, with Claude never asked", limit, async () => {
  const chat = await room();
  const turn = await chat.say("Robot, have a look round.");
  await chat.reaches("end found");
  await wait(30);
  assert.deepEqual(posts(turn.asks), ["/drive/start", "/wall/page"]);
  assert.deepEqual(turn.said, [manner.setOff("look"), "I'll go forward a little.", found]);
  assert.deepEqual(chat.calls, ["go look: robot have a look round", "look", "plan 1", "move 1", "look", "end found"]);
  assert.deepEqual(turn.claude, []);
  const next = await chat.say("What's the meaning of life?");
  assert.equal(next.claude.length, 1);
  assert.doesNotMatch(next.claude.join(" "), /slipper|Off I go|forward a little/, "nothing of the go reaches the conversation");
  await chat.end();
});

test("bare words are his only while drive mode is on, and with the switch off none are", limit, async () => {
  const chat = await room();
  for (const said of ["Find the door.", "Come back."]) assert.equal((await chat.say(said)).claude.length, 1, said);
  assert.deepEqual(chat.calls, []);
  chat.hub.driving = true;
  const turn = await chat.say("Come back.");
  await chat.reaches("end found");
  assert.deepEqual([turn.said[0], turn.claude, posts(turn.asks)], [manner.setOff("back"), [], []]);
  await wait(30);
  assert.equal((await chat.say("Find the cheapest flight to somewhere warm.")).claude.length, 1);
  await chat.end();
  const off = await room({ words: false });
  off.hub.driving = true;
  for (const said of ["Robot, have a look round.", "Find the door.", "Come back."]) assert.equal((await off.say(said)).claude.length, 1, said);
  assert.deepEqual(off.calls, []);
  await off.end();
});

test("only Phil's own voice sends him off: not a stranger's, not a guest chat, not a routine, and not at bedtime", limit, async () => {
  const look: Routine = { id: "d4d4d4d4", name: "Patrol time", steps: ["robot, have a look round"], next: null, skipped: [] };
  const chat = await room({ changed: { routines: { list: () => [look] } } });
  chat.hub.driving = true;
  assert.deepEqual((await chat.say("Robot, have a look round.", { voice: stranger })).said, [himselfNotYoursSay]);
  assert.deepEqual((await chat.say("Patrol time")).said, [routineNothingSay]);
  await chat.mode("bedtime");
  assert.deepEqual((await chat.say("Robot, have a look round.")).said, [himselfNotNow.bedtime]);
  await chat.mode("guest");
  assert.deepEqual((await chat.say("Robot, have a look round.")).said, [notInGuestSay]);
  assert.deepEqual(chat.calls, []);
  await chat.end();
});

test("nothing said into the phone sends him off, since a recording can't be told from his voice and he may be out: he says why", limit, async () => {
  const chat = await room();
  for (const driving of [true, false]) {
    chat.hub.driving = driving;
    for (const said of ["Robot, have a look round.", "Robot, go and find the door."]) {
      const turn = await chat.phone(said, "yes");
      assert.deepEqual([chat.calls, turn.claude], [[], []], said);
      assert.ok(JSON.stringify(turn).includes(himselfRoomOnlySay), JSON.stringify(turn));
    }
  }
  await chat.end();
});

test("his name mid-move holds him before a word is said, and a stop in any words ends it first and is said once", limit, async () => {
  for (const said of ["Whoa!", "stop", "Oh, mind the dog.", "Leave it."]) {
    const chat = await room({ think: finds(9), moveMs: 5_000 });
    await chat.moving();
    const turn = await chat.say(said);
    await wait(30);
    assert.deepEqual(chat.calls.slice(-3).sort(), ["end asked", "hold", "move cut"], said);
    assert.ok(chat.calls.indexOf("hold") < chat.calls.indexOf("end asked"), said);
    assert.deepEqual([turn.said, turn.claude], [[endPlain.asked], []], said);
    await chat.end();
  }
});

test("a stop is acted on as it's heard, even with an answer still coming", limit, async () => {
  let answer = (_text: string) => {};
  const chat = await room({ claude: () => new Promise((resolve) => (answer = resolve)), moveMs: 5_000 });
  await chat.moving();
  const asked = await chat.say("What's the meaning of life?");
  assert.equal(asked.claude.length, 1);
  assert.ok(!chat.calls.includes("end asked"));
  await chat.say("Stop!");
  assert.ok(chat.calls.includes("end asked"), "Claude hasn't answered yet");
  answer("Forty-two.");
  await wait(30);
  await chat.end();
});

test("a stop while he's still finding out whether he can go means he never sets off, and he says so once", limit, async () => {
  const chat = await room({ driveMs: 60 });
  chat.hub.driving = true;
  const asked = chat.say("Have a look round.");
  await asked;
  const turn = await chat.say("Whoa!");
  await wait(150);
  assert.deepEqual(chat.calls, []);
  assert.deepEqual([[...(await asked).said, ...turn.said], turn.claude], [[himselfNotSetOffSay], []]);
  await chat.end();
});

test("by voice and from the phone, a stop with something else in it stops him and does the rest", limit, async () => {
  for (const [said, done] of [["Stop the music.", "/spotify/pause"], ["Stop and turn the lights off.", "/lights/set"]] as const) {
    const chat = await room({ think: finds(9), moveMs: 5_000 });
    await chat.moving();
    const turn = await chat.phone(said);
    await wait(40);
    assert.ok(chat.calls.includes("end asked"), said);
    assert.ok(posts(turn.asks).includes(done), `${said}: ${posts(turn.asks).join(", ")}`);
    await chat.end();
  }
  const chat = await room({ think: finds(9), moveMs: 5_000 });
  await chat.moving();
  const turn = await chat.say("Hang on, what time is it?");
  await wait(40);
  assert.ok(chat.calls.includes("end asked"));
  assert.equal(turn.said[0], endPlain.asked);
  assert.equal(turn.said.length, 2, "and then the time");
  assert.deepEqual(turn.claude, []);
  await chat.end();
});

test("what he says about the room is said and never printed in his own window, not even said again; his own set lines are", limit, async () => {
  const chat = await room();
  const turn = await chat.say("Robot, have a look round.");
  await chat.reaches("end found");
  await wait(30);
  assert.ok(turn.said.includes(found));
  assert.ok(!turn.notes.includes(found) && turn.notes.includes(`Jarvis: ${himselfNotShownLine}`), turn.notes);
  assert.ok(turn.notes.includes(`Jarvis: ${manner.setOff("look")}`) && turn.notes.includes("Jarvis: I'll go forward a little."));
  const again = await chat.say("Say that again.");
  assert.deepEqual(again.said, [found]);
  assert.ok(!again.notes.includes(found), again.notes);
  await chat.end();
});

test("nor is it printed when the sir has been taken off it", () => {
  const source = readFileSync(new URL("../src/chat.ts", import.meta.url), "utf8");
  assert.match(source, /reply\.say\.includes\(unshown\) \|\| reply\.say\.includes\(withoutSir\(unshown\)\)/);
  assert.match(source, /const his: ChatDeps = \{\n    \.\.\.deps,\n    himselfWords: false,/, "and Claude's own way of using a set phrase has no words of his to use");
});

test("a stop with something else to do does both", limit, async () => {
  const chat = await room({ think: finds(9), moveMs: 5_000 });
  await chat.moving();
  const turn = await chat.say("Whoa! Turn the lights off.");
  assert.equal(turn.said[0], endPlain.asked);
  assert.ok(posts(turn.asks).includes("/lights/set"));
  await chat.end();
});

test("a plain stop still stops drive mode and the door as it did, with a go on or not", limit, async () => {
  const chat = await room({ think: finds(9), moveMs: 5_000 });
  await chat.moving();
  chat.hub.doorMoving = true;
  const turn = await chat.say("Stop!");
  await wait(20);
  assert.ok(posts(turn.asks).includes("/drive/stop") && posts(turn.asks).includes("/door/stop"));
  assert.ok(chat.calls.includes("end asked"));
  chat.hub.driving = true;
  const named = await chat.say("Stop the robot.");
  assert.deepEqual([named.said, posts(named.asks)], [["The robot's stopped."], ["/drive/stop"]]);
  await chat.end();
});

test("nothing he could make out after his name is a stop too", limit, async () => {
  const chat = await room({ think: finds(9), moveMs: 5_000 });
  await chat.moving();
  const turn = await chat.say("");
  await wait(300);
  assert.ok(chat.calls.includes("end asked"));
  assert.deepEqual(turn.said, [himselfMissedSay]);
  await chat.end();
});

test("a question mid-move holds him, is answered as usual, and he goes on from a new look", limit, async () => {
  const chat = await room({ moveMs: 5_000 });
  await chat.moving();
  const turn = await chat.say("What's the time?");
  await chat.reaches("end found");
  await wait(30);
  assert.deepEqual(chat.calls.slice(chat.calls.indexOf("move cut")), ["move cut", "hold", "look", "end found"]);
  assert.equal(turn.said.length, 2);
  assert.equal(turn.said[1], found);
  await chat.end();
});

test("a new ask from Phil takes over from the one that's on", limit, async () => {
  const chat = await room({ moveMs: 5_000 });
  await chat.moving();
  const turn = await chat.say("Come back here.", { voice: phil });
  assert.equal(turn.said[0], manner.setOff("back"));
  assert.ok(chat.calls.indexOf("end asked") < chat.calls.indexOf("go back: come back here"));
  assert.ok(chat.calls.includes("go back: come back here"));
  await chat.end();
});

test("a stop typed on the phone ends it, and guests arriving end it without a word", limit, async () => {
  const chat = await room({ think: finds(9), moveMs: 5_000 });
  await chat.moving();
  await chat.phone("whoa, back off");
  await wait(20);
  assert.ok(chat.calls.includes("end asked"));
  await chat.end();
  const guests = await room({ think: finds(9), moveMs: 5_000 });
  await guests.moving();
  const turn = await guests.mode("guest");
  await guests.reaches("end guests");
  await wait(30);
  assert.deepEqual(turn.said.filter((line) => Object.values(endPlain).includes(line)), []);
  await guests.end();
});

test("he's stopped when Jarvis closes, and what he says about the room stays with the home voice", limit, async () => {
  const voices: (string | undefined)[] = [];
  const report: SpeechReport = { firstSentenceMs: null, firstSoundMadeMs: null, firstSoundMs: null, longestSilenceMs: null, spoken: 0, failed: 0, failedMaking: 0, failedPlaying: 0, left: 0, requests: 0, requestedSentences: 0, problem: null, gaveUp: false, tooLong: false, stopped: false };
  const speak: ChatDeps["speak"] = (_after, _caption, as) => (voices.push(as), { text: () => {}, gap: () => {}, tool: () => {}, restart: () => {}, end: () => {}, stop: () => {}, finish: () => false, done: () => Promise.resolve(), report: () => report });
  const chat = await room({ think: finds(0), changed: { speak } });
  chat.hub.driving = true;
  await chat.say("Have a look round.");
  await chat.reaches("end found");
  await wait(30);
  assert.equal(voices.at(-1), "home");
  await chat.end();
  const closing = await room({ think: finds(9), moveMs: 5_000 });
  await closing.moving();
  await closing.end();
  assert.deepEqual(closing.calls.slice(-2).sort(), ["end lost", "move cut"]);
});
