import assert from "node:assert/strict";
import { test } from "node:test";
import type { Features } from "../../../config.js";
import type { TimingsSummary } from "../../timings/timings.js";
import { brainPage, type BrainMap } from "../../wall/brain.js";
import { howPage } from "../../wall/how.js";
import type { LookAsk, LookBody, LookPage } from "../types.js";
import { builtWords, dotsOf, folderName, howLook, memoryOf, secondsOf, soonBuiltWords, type BrainDraw, type HowDraw, type HowParts } from "./how.js";

const now = new Date("2026-05-12T17:24:00Z");
const ask = (more: Partial<LookAsk> = {}): LookAsk => ({ tab: null, guest: false, now, picked: null, ...more });
const features = new Proxy({}, { get: () => true }) as Features;
const his = { JARVIS_EARS: "wake", JARVIS_FOLLOW_UP: "on", JARVIS_VOICE: "kokoro", JARVIS_HUB_TOOLS: "on", JARVIS_HUB_ACTIONS: "on", JARVIS_WEB: "ask", JARVIS_PERSONA: "on", JARVIS_ENGINE: "sdk" };
const timings = (more: Partial<TimingsSummary> = {}): TimingsSummary => ({
  averages: { answers: 20, stages: [["wake", 90], ["recording", 2000], ["whisper", 612], ["claude", 1180], ["sentence", 40], ["kokoro", 430], ["playback", 10]].map(([id, ms]) => ({ id, ms, count: 20 })) as TimingsSummary["averages"]["stages"], wait: { ms: 2272, count: 20 } },
  ageMs: 1000,
  stale: false,
  ...more,
});
const map: BrainMap = {
  builtAt: "2026-05-12T17:20:00.000Z",
  notes: [["me/about.md", "About me", "2026-05-01"], ["projects/lid.md", "Which screws fit the lid", "2026-05-12"], ["projects/garden.md", "The garden", "2026-05-11"], ["photo-scans/a.md", "Scans", "2026-01-01"]].map(([path, title, day]) => ({ path, title, about: null, reviewed: null, changedAt: `${day}T09:00:00.000Z` })),
  links: [{ from: "me", to: "projects", count: 4 }, { from: "photo-scans", to: "projects", count: 1 }],
  inbox: [],
  skipped: 0,
  mostLinked: { title: "The garden", count: 3 },
};

function parts(switches: Record<string, string> | null = his, more: Partial<HowParts> = {}, timed: TimingsSummary | null = timings()): HowParts {
  const view = switches === null ? null : { switches: Object.entries(switches), ageMs: 0 };
  return { how: () => howPage(features, view, timed), switches: () => view, timed: true, brain: () => brainPage({ map, ageMs: 0 }, now), whisperMb: async () => 1638, talk: true, music: async () => true, ...more };
}

const read = async (given: HowParts, more: Partial<LookAsk> = {}): Promise<LookPage> => howLook(given)(ask(more));
const body = (page: LookPage, id: string): LookBody => page.tabs.find((tab) => tab.id === id)?.body as LookBody;

test("each step has its real time, its own words and what it can do", async () => {
  const page = await read(parts());
  assert.deepEqual([page.id, page.bar, page.opens, page.tabs.map((tab) => tab.id)], ["how", "steps", "how", ["how", "listens", "thinks", "answers", "brain", "tiny"]]);
  assert.deepEqual(body(page, "how").rows, [["It keeps", "the last 3 seconds"], ["Or", "hold your phone’s button"], ["Picks it up in", "0.1\u00a0s"]]);
  assert.deepEqual(body(page, "listens").rows, [["Takes", "0.6\u00a0s"], ["Memory", "1.6\u00a0GB"], ["Whole wait", "2.3\u00a0s"]]);
  assert.match(body(page, "listens").sub, /The sound never leaves the house\./);
  assert.deepEqual(body(page, "thinks").rows, [["First words in", "1.2\u00a0s"], ["Can use", "the hub, notes, web"], ["Can’t", "unmute himself"]]);
  assert.deepEqual(body(page, "answers").rows, [["Takes", "0.4\u00a0s"], ["Manner", "his own"], ["Music", "dips for him"]]);
  assert.deepEqual((body(page, "how").draw as HowDraw).balls.map((ball) => [ball.name, ball.time]), [["Mic", null], ["His name", "0.1\u00a0s"], ["Whisper", "0.6\u00a0s"], ["Claude", "1.2\u00a0s"], ["Kokoro", "0.4\u00a0s"], ["Speaker", null]]);
});

test("what's said about the microphone follows his real switches", async () => {
  const sub = async (more: Record<string, string>) => body(await read(parts({ ...his, ...more })), "how").sub;
  assert.equal(await sub({ JARVIS_FOLLOW_UP: "off" }), "He only starts recording at his name.");
  assert.match(await sub({}), /for a moment after he answers/);
  assert.match(await sub({ JARVIS_CONVERSATION: "on" }), /goes on listening/);
  assert.match(await sub({ JARVIS_FOLLOW_UP: "off", JARVIS_HOUSE_SOUNDS: "say" }), /the doorbell/);
  const pushed = await read(parts({ ...his, JARVIS_EARS: "push" }));
  assert.equal(body(pushed, "how").big, "Hold to talk");
  assert.equal((body(pushed, "how").draw as HowDraw).balls[1].name, "Button");
  const deaf = await read(parts({ ...his, JARVIS_EARS: "off" }));
  assert.equal(body(deaf, "how").big, "Type to him");
  assert.deepEqual((body(deaf, "how").draw as HowDraw).balls.map((ball) => ball.off), [true, true, true, false, false, false]);
  assert.deepEqual(body(deaf, "listens").rows, []);
  assert.doesNotMatch(body(deaf, "listens").sub, /Done on/);
});

test("his voice, the web and the music are said only as they are", async () => {
  const piper = await read(parts({ ...his, JARVIS_VOICE: "piper", JARVIS_SPEAKS_ON: "wall", JARVIS_PERSONA: "off", JARVIS_WEB: "off" }, { music: async () => false }));
  assert.equal(body(piper, "answers").kick, "Piper");
  assert.deepEqual(body(piper, "answers").rows, [["Takes", "0.4\u00a0s"]]);
  assert.deepEqual((body(piper, "answers").draw as HowDraw).balls.slice(4).map((ball) => ball.name), ["Piper", "The wall"]);
  assert.match(body(piper, "thinks").sub, /can’t look at the web/);
  assert.deepEqual(body(piper, "thinks").rows[1], ["Can use", "the hub, notes"]);
  const quiet = await read(parts({ ...his, JARVIS_VOICE: "off" }));
  assert.deepEqual([body(quiet, "answers").big, body(quiet, "answers").rows], ["Words on screen", []]);
  assert.deepEqual((body(quiet, "answers").draw as HowDraw).balls.slice(4).map((ball) => ball.off), [true, true]);
  const broken = await read(parts(his, { music: async () => { throw new Error("no"); }, whisperMb: async () => { throw new Error("no"); } }));
  assert.ok(!JSON.stringify(broken).includes("dips for him") && !JSON.stringify(broken).includes("Memory"));
});

test("no time is ever made up: he isn't running, timings are off, none yet, or they're old", async () => {
  const untold = await read(parts(null));
  assert.equal(body(untold, "listens").sub, "Jarvis isn’t running, so this is how he’s built.");
  for (const running of [true, null]) assert.equal(body(await read(parts(null, { running: () => running })), "listens").sub, soonBuiltWords);
  assert.equal(body(await read(parts(null, { running: () => false })), "listens").sub, builtWords);
  const draw = body(untold, "listens").draw as HowDraw;
  assert.deepEqual([draw.built, draw.balls.every((ball) => ball.time === null && !ball.off)], [true, true]);
  assert.ok(!/\d\u00a0s/.test(JSON.stringify(untold)));
  const off = await read(parts(his, { timed: false }, null));
  assert.match(body(off, "listens").sub, / His times are switched off in this hub\.$/);
  assert.deepEqual(body(off, "listens").rows, [["Memory", "1.6\u00a0GB"]]);
  assert.ok(!/\d\u00a0s"/.test(JSON.stringify(await read(parts(his, {}, null)))));
  assert.match(body(await read(parts(his, {}, timings({ stale: true }))), "thinks").sub, /The times are from earlier\.$/);
});

test("what he knows is read only while its tab is up, and never for guests", async () => {
  let reads = 0;
  const given = parts(his, { brain: () => { reads += 1; return brainPage({ map, ageMs: 0 }, now); } });
  assert.equal(body(await read(given), "brain"), null);
  assert.equal(body(await read(given, { tab: "thinks" }), "brain"), null);
  const guest = await read(given, { tab: "brain", guest: true });
  assert.ok(!guest.tabs.some((tab) => tab.id === "brain") && !JSON.stringify(guest).includes("garden"));
  assert.equal(reads, 0, "and it isn't even read for a guest whose tab is somehow up");
  const up = body(await read(given, { tab: "brain" }), "brain");
  assert.equal(reads, 1);
  assert.deepEqual([up.big, up.rows], ["4\u00a0notes", [["Newest", "Which screws fit the lid"], ["Most linked", "The garden"], ["Changed this week", "2"]]]);
  const draw = up.draw as BrainDraw;
  assert.deepEqual(draw.folders.map((one) => [one.name, one.count, one.dots]), [["You", 1, 1], ["Projects", 2, 2], ["Photo scans", 1, 1]]);
  assert.deepEqual(draw.links, [{ a: 0, b: 1, strands: 6 }, { a: 2, b: 1, strands: 2 }]);
  assert.ok(!JSON.stringify(draw).includes("screws"), "no note's title is in the drawing");
});

test("the tiny AI is the last step for him and for guests, the same words whatever he's switched on, with nothing of his in it", async () => {
  const tiny = body(await read(parts()), "tiny");
  assert.deepEqual([tiny.kick, tiny.big, tiny.rows, tiny.state], ["The tiny AI", "Makes up a story", [], "ok"]);
  assert.deepEqual((tiny.draw as HowDraw).lit, [3], "behind the frame it's Claude's ball, so there's a drawing to go back from");
  for (const [given, more] of [[parts(null), {}], [parts(), { tab: "tiny" }], [parts(), { guest: true, tab: "tiny" }]] as [HowParts, Partial<LookAsk>][]) {
    const page = await read(given, more);
    const { draw: _draw, ...words } = body(page, "tiny");
    const { draw: _was, ...usual } = tiny;
    assert.deepEqual([page.tabs.at(-1)?.id, words], ["tiny", usual]);
  }
});

test("a brain he hasn't read out, an empty one and one that can't be read each say so", async () => {
  const said = async (brain: HowParts["brain"]) => body(await read(parts(his, { brain }), { tab: "brain" }), "brain");
  assert.deepEqual([(await said(() => brainPage(null, now))).state, (await said(() => brainPage(null, now))).draw], ["empty", null]);
  assert.equal((await said(() => brainPage({ map: { ...map, notes: [], links: [] }, ageMs: 0 }, now))).big, "No notes yet");
  assert.equal((await said(() => { throw new Error("no"); })).state, "failed");
  const { mostLinked: _none, ...older } = map;
  assert.ok(!(await said(() => brainPage({ map: older, ageMs: 0 }, now))).rows.some(([name]) => name === "Most linked"));
});

test("seconds, memory, folders and dots are put plainly", () => {
  assert.deepEqual([secondsOf(null), secondsOf(20), secondsOf(612), secondsOf(12_400)], [null, "under 0.1\u00a0s", "0.6\u00a0s", "12\u00a0s"]);
  assert.deepEqual([memoryOf(null), memoryOf(0), memoryOf(512), memoryOf(1638)], [null, null, "512\u00a0MB", "1.6\u00a0GB"]);
  assert.deepEqual([folderName("knowledge"), folderName("photo-scans"), folderName("constructor"), folderName("--")], ["Things to know", "Photo scans", "Constructor", "Other notes"]);
  const dots = dotsOf([900, 90, 9, 1, 0]);
  assert.ok(dots.reduce((sum, one) => sum + one, 0) <= 92 && dots[3] === 1 && dots[4] === 0);
  assert.deepEqual(dotsOf([3, 4]), [3, 4]);
});

test("the voice is named as the one he really speaks in", async () => {
  const page = await read(parts({ ...his, JARVIS_VOICE: "elevenlabs" }));
  assert.equal(body(page, "answers").kick, "ElevenLabs");
  assert.equal((body(page, "how").draw as HowDraw).balls[4].name, "ElevenLabs");
  assert.equal(body(await read(parts({ ...his, JARVIS_VOICE: "piper" })), "answers").kick, "Piper");
});

test("once he's stopped it says so at once, while the hub still remembers how he was set up", async () => {
  const stopped = await read(parts({ ...his, JARVIS_EARS: "push" }, { running: () => false }));
  for (const id of ["how", "listens", "thinks", "answers"]) assert.equal(body(stopped, id).sub, builtWords, id);
  assert.deepEqual([body(stopped, "how").big, (body(stopped, "how").draw as HowDraw).built], ["Hold to talk", true]);
  assert.notEqual(body(await read(parts(his, { running: () => true })), "how").sub, builtWords);
});

test("folders there's no room to draw are counted, and what changed isn't said when some of it isn't there", async () => {
  const notes = Array.from({ length: 24 }, (_, i) => ({ path: `folder${i % 12}/n${i}.md`, title: `Note ${i}`, about: null, reviewed: null, changedAt: now.toISOString() }));
  const many = body(await read(parts(his, { brain: () => brainPage({ map: { ...map, notes, links: [] }, ageMs: 0 }, now) }), { tab: "brain" }), "brain");
  assert.deepEqual([many.big, many.sub], ["24\u00a0notes", "The notes he can read, by folder. 4 more folders aren’t drawn."]);
  assert.ok(!many.rows.some(([name]) => name === "Changed this week"));
});
