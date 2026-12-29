import assert from "node:assert/strict";
import { test } from "node:test";
import { readConfig } from "./config.js";
import { earsSoundsOf, earsSoundsOffNote, houseSoundNews, houseSoundSay, hubSoundsOffNote, readHouseSoundsMode, relaySounds, soundLabels, soundLostNote, soundTries, soundsStaleMs, soundsWaiting, type EarsSounds, type SoundLabel } from "./house-sounds.js";
import { speaksUnprompted } from "./modes.js";
import { switchesOf } from "./switches.js";

const base = { ANTHROPIC_API_KEY: "sk-ant-test-key", JARVIS_LOG: "off" };
const tick = () => new Promise((resolve) => setImmediate(resolve));

test("JARVIS_HOUSE_SOUNDS is off unless on or say, needs JARVIS_EARS=wake and his login for the hub, and anything else stops him, saying what it must be", () => {
  for (const value of [undefined, "", " off "]) assert.equal(readHouseSoundsMode(value, "off", false), "off");
  assert.equal(readHouseSoundsMode(" on ", "wake", true), "on");
  assert.equal(readHouseSoundsMode("say", "wake", true), "say");
  assert.throws(() => readHouseSoundsMode("yes", "wake", true), /JARVIS_HOUSE_SOUNDS must be off, on or say, not "yes"/);
  for (const [ears, hub] of [["push", true], ["off", true], ["wake", false]] as const) assert.throws(() => readHouseSoundsMode("on", ears, hub), /needs JARVIS_EARS=wake and his login for the hub, API_TOKEN/, `${ears} ${hub}`);
  const config = readConfig(base);
  assert.equal("houseSounds" in config, false);
  assert.equal(switchesOf(config).JARVIS_HOUSE_SOUNDS, "off");
  assert.throws(() => readConfig({ ...base, JARVIS_HOUSE_SOUNDS: "say" }), /needs JARVIS_EARS=wake/);
});

test("the labels are the same fixed list as ears's and the hub's, and each has its own short line", () => {
  assert.deepEqual([...soundLabels], ["beeping", "doorbell", "knocking", "alarm", "dog"]);
  assert.deepEqual(soundLabels.map((label) => houseSoundSay([label])), ["Something's beeping.", "I think that was the doorbell.", "I think someone's knocking.", "I can hear an alarm.", "I heard a dog."]);
  assert.equal(houseSoundSay(["beeping", "beeping", "dog"]), "Something's beeping. I heard a dog.");
});

test("he says a house sound unasked in normal, coding and gaming mode, never in bedtime, away or guest", () => {
  assert.deepEqual((["normal", "coding", "gaming", "bedtime", "away", "guest"] as const).map((mode) => speaksUnprompted(mode, "sound")), [true, true, true, false, false, false]);
});

test("ears's answer must be a number and labels from the fixed list, each numbered no higher than the last", () => {
  assert.deepEqual(earsSoundsOf({ last: 2, sounds: [{ n: 2, label: "beeping", at: "2026-11-30T10:00:00.000Z" }] }), { last: 2, sounds: [{ n: 2, label: "beeping" }] });
  for (const body of [null, [], { last: -1, sounds: [] }, { last: 1 }, { last: 1, sounds: [{ n: 2, label: "beeping" }] }, { last: 1, sounds: [{ n: 1, label: "music" }] }, { last: 1, sounds: [{ n: 0, label: "beeping" }] }, { last: 1, sounds: ["beeping"] }]) assert.equal(earsSoundsOf(body), null, JSON.stringify(body));
});

function fakeRelay(answers: (EarsSounds | "off" | Error)[], hub: ({ kept: boolean } | "off" | Error)[] = []) {
  const asked: number[] = [];
  const sent: SoundLabel[] = [];
  const kept: SoundLabel[] = [];
  const notes: string[] = [];
  const gaps: number[] = [];
  let release = () => {};
  const relay = relaySounds({
    read: async (after) => {
      asked.push(after);
      const next = answers.shift();
      if (next === undefined) return new Promise<never>(() => {});
      if (next instanceof Error) throw next;
      return next;
    },
    send: async (label) => {
      sent.push(label);
      const answer = hub.shift() ?? { kept: true };
      if (answer instanceof Error) throw answer;
      return answer;
    },
    kept: (label) => kept.push(label),
    note: (line) => notes.push(line),
    pause: async (ms) => {
      gaps.push(ms);
      await tick();
    },
    everyMs: 10,
    offWaitMs: 99,
  });
  release = () => relay.close();
  return { asked, sent, kept, notes, gaps, close: release };
}

async function settle() {
  for (let i = 0; i < 40; i++) await tick();
}

test("the relay skips what ears already had when it starts, then passes on each new label once, and tells only what the hub kept", async () => {
  const relay = fakeRelay([
    { last: 3, sounds: [{ n: 3, label: "beeping" }] },
    { last: 3, sounds: [] },
    { last: 5, sounds: [{ n: 4, label: "beeping" }, { n: 5, label: "doorbell" }] },
    { last: 5, sounds: [{ n: 5, label: "doorbell" }] },
  ], [{ kept: true }, { kept: false }]);
  await settle();
  assert.deepEqual(relay.asked.slice(0, 4), [0, 3, 3, 5]);
  assert.deepEqual(relay.sent, ["beeping", "doorbell"]);
  assert.deepEqual(relay.kept, ["beeping"]);
  assert.deepEqual(relay.notes, []);
  relay.close();
});

test("a sound the hub didn't take is sent again, with those after it, and one it never takes is left out and said", async () => {
  const heard: EarsSounds = { last: 2, sounds: [{ n: 1, label: "alarm" }, { n: 2, label: "doorbell" }] };
  const once = fakeRelay([{ last: 0, sounds: [] }, heard, heard, { last: 2, sounds: [] }], [new Error("down")]);
  await settle();
  assert.deepEqual([once.sent, once.kept, once.asked.slice(0, 4), once.notes], [["alarm", "alarm", "doorbell"], ["alarm", "doorbell"], [0, 0, 0, 2], []]);
  once.close();
  const never = fakeRelay([{ last: 0, sounds: [] }, ...Array.from({ length: soundTries }, () => heard)], Array.from({ length: soundTries }, () => new Error("no")));
  await settle();
  assert.deepEqual([never.sent, never.kept, never.notes], [[...Array.from({ length: soundTries }, () => "alarm"), "doorbell"], ["doorbell"], [soundLostNote]]);
  never.close();
});

test("a restarted ears, whose last number went down, starts afresh without replaying", async () => {
  const relay = fakeRelay([{ last: 9, sounds: [] }, { last: 1, sounds: [{ n: 1, label: "beeping" }] }, { last: 2, sounds: [{ n: 2, label: "alarm" }] }]);
  await settle();
  assert.deepEqual(relay.sent, ["alarm"]);
  relay.close();
});

test("ears or the hub switched off is said once and waits longer before asking again, and a failed ask is tried again", async () => {
  const relay = fakeRelay([new Error("down"), "off", "off", { last: 0, sounds: [] }, { last: 1, sounds: [{ n: 1, label: "beeping" }] }, { last: 2, sounds: [{ n: 2, label: "beeping" }] }, { last: 3, sounds: [{ n: 3, label: "beeping" }] }], ["off", "off", { kept: true }]);
  await settle();
  assert.deepEqual(relay.notes, [earsSoundsOffNote, hubSoundsOffNote]);
  assert.deepEqual(relay.gaps.slice(0, 7), [10, 99, 99, 10, 99, 99, 10]);
  assert.deepEqual(relay.kept, ["beeping"]);
  relay.close();
});

test("the news gives what was kept in the last two minutes, at most five, and nudges while any wait", async () => {
  let now = 1_000_000;
  const stop = new AbortController();
  const news = houseSoundNews(stop.signal, () => now, async () => {}, 1);
  for (let i = 0; i < soundsWaiting + 2; i++) news.add("beeping");
  assert.equal(news.take().length, soundsWaiting);
  assert.deepEqual(news.take(), []);
  news.add("doorbell");
  now += soundsStaleMs + 1;
  news.add("alarm");
  assert.deepEqual(news.take(), ["alarm"]);
  news.add("dog");
  news.note("a note");
  const iterator = news.events[Symbol.asyncIterator]();
  assert.deepEqual((await iterator.next()).value, { kind: "house sounds note", line: "a note" });
  assert.deepEqual((await iterator.next()).value, { kind: "house sounds" });
  stop.abort();
});
