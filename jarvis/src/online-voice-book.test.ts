import assert from "node:assert/strict";
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { createElevenLabs, elevenModels, elevenProblems, type ElevenLabs, type ElevenVoice } from "./elevenlabs.js";
import { startStandInEleven, standInMadeVoice, standInOldVoice, standInOtherVoice, standInSound, type StandInEleven } from "./elevenlabs-stand-in.js";
import type { LineStore } from "./line-cache.js";
import { lookingUp } from "./look-up.js";
import { costOf, countedInLog, createOnlineVoice, fileOnlineVoice, lockedProblem, lostNote, mostlyUsedLine, movedNote, noOnlineVoice, notSavedNote, owedMs, partlyLostNote, problemWords, readOnlineVoice, recountedNote, spareLines, spareOverLine, steadyProblem, type OnlineVoiceDeps, type OnlineVoiceKept } from "./online-voice-book.js";
import { onlineTroubles, OnlineVoiceProblem, withCode, type OnlineTrouble } from "./online-voice.js";
import { soundFor, type SpeechEngine } from "./speech.js";
import { spentIn } from "./spend.js";

const servers: StandInEleven[] = [];
const folders: string[] = [];
after(async () => {
  await Promise.all(servers.map((server) => server.close()));
  await Promise.all(folders.map((folder) => rm(folder, { recursive: true, force: true })));
});

const never = () => new AbortController().signal;
const start = new Date("2026-12-15T12:00:00Z");
const picked: OnlineVoiceKept = { ...noOnlineVoice(), pick: { id: standInMadeVoice, name: "The house voice", steady: 50 }, month: "2026-12" };
const line = "The kettle is on, and the house is quiet.";
const kokoroSaid = (text: string) => standInSound(text, "kokoro");
const onlineSaid = (text: string) => standInSound(text, standInMadeVoice);

function shelf(): LineStore & { sounds: Map<string, Uint8Array> } {
  const sounds = new Map<string, Uint8Array>();
  return { sounds, get: async (key) => sounds.get(key) ?? null, put: async (key, sound) => void sounds.set(key, sound) };
}

async function setUp(options: Partial<OnlineVoiceDeps> = {}) {
  const server = await startStandInEleven({ slowMs: 2_000 });
  servers.push(server);
  const clock = { at: start.getTime() };
  const seen = { spare: [] as string[], saved: [] as OnlineVoiceKept[], lines: [] as Record<string, unknown>[], notes: [] as string[], shut: false, quiet: false };
  const spare: SpeechEngine = {
    name: "Kokoro",
    sampleRate: 24_000,
    splitsSentences: false,
    async *speak(text) {
      for await (const piece of text) {
        seen.spare.push(piece);
        yield kokoroSaid(piece);
      }
    },
    async check() {},
  };
  const store = shelf();
  const made = createOnlineVoice({
    eleven: createElevenLabs({ key: server.key, url: server.url, speak: { startMs: 400, gapMs: 150, wholeMs: 2_000 } }),
    spare,
    most: 140_000,
    kept: picked,
    save: async (kept) => void seen.saved.push(kept),
    record: async (one) => void seen.lines.push(one as Record<string, unknown>),
    shut: () => seen.shut,
    quiet: () => seen.quiet,
    note: (one) => void seen.notes.push(one),
    store,
    now: () => new Date(clock.at),
    headStartMs: 5_000,
    ...options,
  });
  const say = (text: string) => soundFor(made.engine, text, never());
  return { server, clock, seen, store, made, say };
}

const problem = (trouble: OnlineTrouble) => (error: unknown) => error instanceof OnlineVoiceProblem && error.trouble === trouble;

test("his sentences go out in the picked voice at its steadiness, and with none picked nothing is sent and Kokoro speaks", async () => {
  const { server, seen, made, say } = await setUp({ kept: { ...picked, pick: { id: standInMadeVoice, name: "The house voice", steady: 35 } } });
  assert.deepEqual(await say(line), onlineSaid(line));
  assert.deepEqual([server.seen[0].fields.voice_settings, seen.spare, made.control.trouble()], [{ stability: 0.35, similarity_boost: 0.75 }, [], null]);
  const none = await setUp({ kept: noOnlineVoice() });
  assert.deepEqual(await none.say(line), kokoroSaid(line));
  assert.deepEqual([none.server.seen.length, none.made.control.trouble(), none.made.control.picked(), none.made.last(), none.seen.notes], [0, "no-voice", null, null, []]);
});

test("characters are counted before they're sent, so two at once can't slip past the month's limit, and over it nothing more is sent", async () => {
  const { server, seen, made, say } = await setUp({ most: line.length + 10 });
  const both = await Promise.all([say(line), say(line)]);
  assert.deepEqual(both, [onlineSaid(line), kokoroSaid(line)]);
  assert.equal(server.seen.length, 1);
  assert.deepEqual(made.control.usage(), { month: "2026-12", characters: line.length, most: line.length + 10, costEstimateUsd: costOf(line.length) });
  assert.equal(made.control.trouble(), "limit");
  await say("Yes.");
  assert.equal(server.seen.length, 1, "once the limit is met, even a sentence that would fit waits for the month's end");
  assert.equal(made.last(), spareLines.limit);
  assert.deepEqual(seen.notes, [`that's the spare voice: ${problemWords.limit}`]);
});

test("a refusal gives its characters back; one that broke after it was taken doesn't", async () => {
  const { server, made, say } = await setUp();
  server.next("busy");
  await say(line);
  assert.equal(made.control.usage().characters, 0);
  await say(line);
  assert.equal(made.control.usage().characters, line.length);
  server.next("dropped");
  await say(line);
  assert.equal(made.control.usage().characters, line.length * 2);
});

test("a month's end in London starts the count again and lifts the limit, and characters refused after it aren't taken from the new month", async () => {
  const { server, clock, made, say } = await setUp({ kept: { ...picked, characters: 139_999 } });
  await say(line);
  assert.deepEqual([server.seen.length, made.control.trouble()], [0, "limit"]);
  clock.at = Date.parse("2026-12-31T23:59:59Z");
  await say(line);
  assert.equal(server.seen.length, 0);
  clock.at = Date.parse("2027-01-01T00:00:01Z");
  assert.deepEqual(await say(line), onlineSaid(line));
  assert.deepEqual([made.control.usage().month, made.control.usage().characters, made.control.trouble()], ["2027-01", line.length, null]);
  const summer = await setUp({ kept: { ...picked, month: "2026-06", characters: 500 } });
  summer.clock.at = Date.parse("2026-06-30T23:30:00Z");
  assert.deepEqual([summer.made.control.usage().month, summer.made.control.usage().characters], ["2026-07", 0], "midnight is London's, an hour before UTC's in summer");
});

test("what's used, the pick and what he's been told are right after a restart, in one private file written whole", async () => {
  const folder = await mkdtemp(join(tmpdir(), "online-voice-"));
  folders.push(folder);
  const file = join(folder, "data", "online-voice.json");
  const store = fileOnlineVoice(file);
  assert.deepEqual(await store.load(), noOnlineVoice());
  const first = await setUp({ kept: await store.load(), save: store.save });
  await first.made.control.pick(standInOtherVoice, 70, never());
  first.server.next("bad key");
  await first.say(line);
  assert.equal(first.made.last(), spareLines.key);
  first.clock.at += 11 * 60_000;
  await first.say(line);
  await first.made.close();
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  const again = await setUp({ kept: await store.load(), save: store.save });
  assert.deepEqual(again.made.control.picked(), { id: standInOtherVoice, name: "Second voice", steady: 70 });
  assert.equal(again.made.control.usage().characters, line.length);
  again.server.next("bad key");
  await again.say(line);
  assert.equal(again.made.last(), null, "told once already, and it hasn't worked for an hour since");
  const text = await readFile(file, "utf8");
  assert.ok(!text.includes(first.server.key) && !text.includes("kettle"));
});

test("a broken or odd file starts clean", async () => {
  const good = { ...picked, characters: 12, left: { month: "2026-11", characters: 7 }, told: { away: { on: "2026-12-01", open: true } }, mostly: "2026-12", worked: "2026-12-01T10:00:00.000Z" };
  assert.deepEqual(readOnlineVoice(JSON.parse(JSON.stringify(good))), good);
  for (const bad of [null, [], "x", {}, { ...good, characters: -1 }, { ...good, characters: "12" }, { ...good, characters: 1.5 }, { ...good, month: "Dec" }, { ...good, mostly: 5 }, { ...good, left: 5 }, { ...good, left: undefined }, { ...good, left: { month: "Nov", characters: 7 } }, { ...good, worked: "yesterday" }, { ...good, told: { "no-voice": { on: "2026-12-01", open: true } } }, { ...good, told: { away: { on: "x", open: true } } }, { ...good, told: { away: { on: "2026-12-01" } } }, { ...good, told: { odd: { on: "2026-12-01", open: true } } }, { ...good, told: [] }, { ...good, pick: { id: "../x", name: "x", steady: 5 } }, { ...good, pick: { id: standInMadeVoice, name: "x\u202e", steady: 5 } }, { ...good, pick: { id: standInMadeVoice, name: "x", steady: 101 } }, { ...good, pick: undefined }]) assert.equal(readOnlineVoice(bad), null, JSON.stringify(bad));
  const folder = await mkdtemp(join(tmpdir(), "online-voice-"));
  folders.push(folder);
  const file = join(folder, "online-voice.json");
  const notes: string[] = [];
  const load = () => fileOnlineVoice(file, (line) => void notes.push(line), join(folder, "none.jsonl")).load();
  assert.deepEqual([await load(), notes], [noOnlineVoice(), []], "no file yet is nothing to mention");
  await writeFile(file, '{"pick": {"id":');
  assert.deepEqual([await load(), notes.splice(0)], [noOnlineVoice(), [lostNote]]);
  await writeFile(file, JSON.stringify({ ...good, characters: "12" }));
  assert.deepEqual([await load(), notes.splice(0)], [{ ...noOnlineVoice(), pick: good.pick }, [lostNote]]);
  await writeFile(file, JSON.stringify({ ...good, told: "x", worked: 5 }));
  assert.deepEqual([await load(), notes.splice(0)], [{ ...noOnlineVoice(), pick: good.pick, month: "2026-12", characters: 12 }, [partlyLostNote]], "what's used this month outlives the rest of the file");
  await writeFile(file, JSON.stringify(good));
  assert.deepEqual([await load(), notes], [good, []]);
});

test("a clock that jumps to another month and back takes up the count it left", async () => {
  const { clock, made, say } = await setUp({ kept: { ...picked, characters: 5_000 } });
  await say(line);
  clock.at = Date.parse("2031-05-01T12:00:00Z");
  assert.equal(made.control.usage().characters, 0);
  await say(line);
  clock.at = start.getTime() + 1_000;
  assert.deepEqual([made.control.usage().month, made.control.usage().characters], ["2026-12", 5_000 + line.length]);
  clock.at = Date.parse("2031-05-01T12:00:00Z");
  assert.equal(made.control.usage().characters, line.length);
});

test("two wrong months in a row still give this month's count back", async () => {
  const { clock, made } = await setUp({ kept: { ...picked, characters: 5_000 } });
  for (const day of ["1970-01-01T12:00:00Z", "2026-11-05T12:00:00Z"]) {
    clock.at = Date.parse(day);
    assert.equal(made.control.usage().characters, 0);
  }
  clock.at = start.getTime() + 1_000;
  assert.deepEqual([made.control.usage().month, made.control.usage().characters], ["2026-12", 5_000]);
});

test("with Kokoro down as well, two misses don't leave him silent for the minute the online voice would rest", async () => {
  const down: SpeechEngine = { name: "Kokoro", sampleRate: 24_000, splitsSentences: false, async *speak() { throw new Error("Couldn't reach Kokoro"); }, async check() {} };
  const { server, say } = await setUp({ spare: down });
  server.next("busy", "busy");
  await assert.rejects(say(line), { message: "Couldn't reach Kokoro" });
  await assert.rejects(say(line), { message: "Couldn't reach Kokoro" });
  assert.deepEqual(await say(line), onlineSaid(line));
  assert.equal(server.seen.length, 3);
});

test("he doesn't mention it after a question, nor once it's more than three minutes old", async () => {
  const { server, clock, made, say } = await setUp();
  server.next("busy");
  await say(line);
  for (const asked of ["Shall I?", 'Did you mean "yes?"', "Really? "]) assert.equal(made.last(asked), null, asked);
  clock.at += owedMs - 1;
  assert.equal(made.last("There you are."), spareLines.away);
  const late = await setUp();
  late.server.next("busy");
  await late.say(line);
  late.clock.at += owedMs;
  assert.deepEqual([late.made.last("There you are."), late.seen.notes], [null, []]);
});

test("a file that can't be saved is said once and never stops him", async () => {
  const folder = await mkdtemp(join(tmpdir(), "online-voice-"));
  folders.push(folder);
  await mkdir(join(folder, "online-voice.json"));
  await writeFile(join(folder, "online-voice.json", "x"), "x");
  await chmod(folder, 0o700);
  const { seen, made, say } = await setUp({ save: fileOnlineVoice(join(folder, "online-voice.json")).save });
  assert.deepEqual(await say(line), onlineSaid(line));
  await say(line);
  await made.close();
  assert.deepEqual(seen.notes, [notSavedNote]);
});

test("the log gets a line a minute at most, of counts and a cost and never the words, and the spend watcher counts it", async (t) => {
  const atOnce: ElevenLabs = { model: () => elevenModels.first, moved: () => null, sound: async (words) => onlineSaid(words), voices: async () => [] };
  const { seen, made, say } = await setUp({ eleven: atOnce });
  t.mock.timers.enable({ apis: ["setTimeout"] });
  await Promise.all([say(line), say("Another, a good deal like it."), say("And a third.")]);
  t.mock.timers.tick(59_999);
  await Promise.resolve();
  assert.deepEqual(seen.lines, []);
  t.mock.timers.tick(1);
  await Promise.resolve();
  const characters = line.length + 29 + 12;
  assert.deepEqual(seen.lines, [{ v: 1, kind: "online-voice", at: start.toISOString(), characters, requests: 3, costEstimateUsd: Number((characters * 0.00004).toFixed(6)) }]);
  assert.deepEqual(spentIn(seen.lines[0]), { at: start, usd: costOf(characters) });
  await say(line);
  await made.close();
  assert.equal(seen.lines.length, 2);
  assert.equal(costOf(1_000), 0.04);
});

test("characters given back come off the line, and a line that would say nothing isn't written", async () => {
  const { server, seen, made, say } = await setUp();
  server.next("busy");
  await say(line);
  await made.close();
  assert.equal(seen.lines.length, 0);
  await say(line);
  await made.close();
  assert.deepEqual([seen.lines.length, seen.lines[0].characters, seen.lines[0].requests], [1, line.length, 1]);
});

test("while he rests nothing is sent; a new pick, or the time being up, tries again", async () => {
  const { server, clock, made, say } = await setUp();
  server.next("no such voice");
  assert.deepEqual(await say(line), kokoroSaid(line));
  assert.deepEqual(await say(line), kokoroSaid(line));
  assert.deepEqual([server.seen.length, made.control.trouble()], [1, "voice-gone"]);
  await made.control.pick(standInOtherVoice, 50, never());
  assert.equal(made.control.trouble(), null);
  assert.deepEqual(await say(line), standInSound(line, standInOtherVoice));
  server.next("busy", "busy");
  await say(line);
  await say(line);
  assert.deepEqual(await say(line), kokoroSaid(line));
  assert.equal(server.seen.length, 4);
  clock.at += 60_000;
  assert.deepEqual(await say(line), standInSound(line, standInOtherVoice));
});

test("a sentence still being made in the old voice doesn't count for or against the new one", async () => {
  const { server, made, say } = await setUp();
  server.next("stalls");
  const old = say(line);
  await made.control.pick(standInOtherVoice, 50, never());
  assert.deepEqual(await old, kokoroSaid(line));
  assert.equal(made.control.trouble(), null);
  assert.deepEqual(await say(line), standInSound(line, standInOtherVoice));
});

test("in a lockdown nothing goes out, not a sentence, a list, a pick or a sample, and it isn't trouble; a kept line still plays in his voice", async () => {
  const { server, seen, made, say } = await setUp();
  await say(lookingUp);
  assert.equal(server.seen.length, 1);
  seen.shut = true;
  assert.deepEqual(await say(line), kokoroSaid(line));
  assert.deepEqual(await say(lookingUp), onlineSaid(lookingUp));
  assert.deepEqual([server.seen.length, made.control.trouble(), made.last()], [1, null, null]);
  for (const work of [made.control.list(never()), made.control.pick(standInMadeVoice, 50, never()), made.control.sample(standInMadeVoice, 50, line, never())]) await assert.rejects(work, { message: lockedProblem });
  assert.deepEqual([server.seen.length, server.lists.length], [1, 0]);
});

test("a lockdown that starts while something's on its way there still stops the words", async () => {
  const server = await startStandInEleven();
  servers.push(server);
  let shut = false;
  const lockedAsItAnswers: typeof fetch = async (url, init) => {
    const reply = await fetch(url, init);
    shut = true;
    return reply;
  };
  const { made } = await setUp({ shut: () => shut, eleven: createElevenLabs({ key: server.key, url: server.url, fetcher: lockedAsItAnswers }) });
  await assert.rejects(made.control.sample(standInMadeVoice, 50, line, never()));
  assert.deepEqual([server.lists.length > 0, shut, server.seen.length, made.control.usage().characters], [true, true, 0, 0]);
});

test("his fixed lines are kept for each voice, model and steadiness, cost nothing after the first time, and play while the online voice is resting or over its limit", async () => {
  const { server, made, store, say } = await setUp();
  for (let times = 0; times < 3; times++) assert.deepEqual(await say(lookingUp), onlineSaid(lookingUp));
  assert.deepEqual([server.seen.length, made.control.usage().characters, store.sounds.size], [1, lookingUp.length, 1]);
  server.next("bad key");
  await say(line);
  assert.deepEqual(await say(lookingUp), onlineSaid(lookingUp));
  assert.equal(server.seen.length, 2);
  await made.control.pick(standInMadeVoice, 80, never());
  await say(lookingUp);
  await made.control.pick(standInOtherVoice, 80, never());
  assert.deepEqual(await say(lookingUp), standInSound(lookingUp, standInOtherVoice));
  assert.deepEqual([server.seen.length, store.sounds.size], [4, 3]);
  const full = await setUp({ most: lookingUp.length, store });
  assert.deepEqual(await full.say(lookingUp), onlineSaid(lookingUp));
  assert.deepEqual([full.server.seen.length, full.made.control.usage().characters], [0, 0]);
});

test("Kokoro's sound is never kept as the online voice's, nor a line made by the second model as the first one's", async () => {
  const { server, store, say } = await setUp();
  server.next("busy");
  assert.deepEqual(await say(lookingUp), kokoroSaid(lookingUp));
  assert.equal(store.sounds.size, 0);
  server.next("no such model");
  await say(lookingUp);
  assert.equal(server.seen.at(-1)?.fields.model_id, elevenModels.next);
  assert.equal(store.sounds.size, 0);
  await say(lookingUp);
  assert.equal(store.sounds.size, 1);
});

test("he says once why the spare voice stepped in, for each kind of trouble, and not again until it's worked an hour and it's another day", async () => {
  const { server, clock, made, say } = await setUp();
  const trip = async (fault: "busy" | "bad key") => {
    server.next(fault);
    await say(line);
    return made.last();
  };
  assert.equal(made.last(), null);
  assert.equal(await trip("busy"), spareLines.away);
  assert.equal(made.last(), null);
  assert.equal(await trip("bad key"), spareLines.key, "another kind is told the same day");
  clock.at += 11 * 60_000;
  await say(line);
  clock.at += 61 * 60_000;
  assert.equal(await trip("busy"), null, "worked for an hour, but told today already");
  await say(line);
  clock.at += 23 * 60 * 60_000;
  server.next("busy");
  assert.equal(await trip("busy"), spareLines.away, "worked for an hour, and another day");
  await say(line);
  clock.at += 30 * 60_000;
  assert.equal(await trip("busy"), null);
  clock.at += 24 * 60 * 60_000;
  assert.equal(await trip("busy"), null, "another day, but it never worked for an hour since");
});

test("if it's working again by the end of the answer he says it was only for a moment", async () => {
  const { server, seen, made, say } = await setUp();
  server.next("busy");
  await say(line);
  await say(line);
  assert.equal(made.last(), spareOverLine);
  assert.deepEqual(seen.notes, [`the spare voice spoke for a moment: ${elevenProblems.away} (their word for it: system_busy)`]);
});

test("in guest mode or while the morning is waking Phil he keeps it for later", async () => {
  const { server, seen, made, say } = await setUp();
  server.next("bad key");
  seen.quiet = true;
  await say(line);
  assert.deepEqual([made.last(), seen.notes], [null, []]);
  seen.quiet = false;
  assert.equal(made.last(), spareLines.key);
});

test("a line that was cut off before it was said is owed again", async () => {
  const { server, made, say } = await setUp();
  server.next("bad key");
  await say(line);
  assert.equal(made.last(), spareLines.key);
  made.unsaid();
  made.unsaid();
  assert.equal(made.last(), spareLines.key);
  assert.equal(made.last(), null);
});

test("the month's limit is told once a month, and four fifths of it once a month before that", async () => {
  const { server, clock, seen, made, say } = await setUp({ most: 100 });
  await say("a ".repeat(39).trim());
  assert.equal(made.last(), null);
  await say("Yes.");
  assert.deepEqual([made.control.usage().characters, made.last()], [81, mostlyUsedLine]);
  assert.equal(made.last(), null);
  await say(line);
  assert.equal(made.last(), spareLines.limit);
  clock.at += 3 * 24 * 60 * 60_000;
  await say(line);
  assert.equal(made.last(), null);
  clock.at = Date.parse("2027-01-10T12:00:00Z");
  await say("b ".repeat(45).trim());
  assert.equal(made.last(), mostlyUsedLine);
  await say(line);
  assert.equal(made.last(), spareLines.limit);
  assert.equal(server.seen.length, 3);
  assert.equal(seen.notes.length, 4);
  const cut = await setUp({ most: 100, kept: { ...picked, characters: 90 } });
  assert.equal(cut.made.last(), mostlyUsedLine);
  cut.made.unsaid();
  assert.equal(cut.made.last(), mostlyUsedLine);
});

test("every line he can say about it is short, names no setting, and there's one for each trouble but no voice picked", () => {
  assert.deepEqual(Object.keys(spareLines).sort(), onlineTroubles.filter((one) => one !== "no-voice").sort());
  for (const one of [...Object.values(spareLines), spareOverLine, mostlyUsedLine]) assert.ok(one.length < 120 && !/JARVIS|ElevenLabs|[_/]/.test(one), one);
  assert.deepEqual(Object.keys(problemWords).sort(), [...onlineTroubles].sort());
});

test("the list is kept ten minutes, is only the account's own, and hands out no picture or preview", async () => {
  const { server, clock, made } = await setUp();
  const voices = await made.control.list(never());
  assert.deepEqual(voices.map((one) => [one.id, one.made]), [[standInMadeVoice, true], [standInOtherVoice, false]]);
  assert.ok(!JSON.stringify(voices).includes("previews.example"));
  await made.control.list(never());
  assert.equal(server.lists.length, 2);
  clock.at += 10 * 60_000;
  await made.control.list(never());
  assert.equal(server.lists.length, 4);
});

test("a fresh list skips the kept one, but they're never asked more than once in ten seconds for it", async () => {
  const { server, clock, made } = await setUp();
  await made.control.list(never());
  server.voices.push({ voice_id: "freshVoice000000004", name: "New", category: "generated" });
  const names = async (fresh?: boolean) => (await made.control.list(never(), fresh === undefined ? undefined : { fresh })).map((one) => one.name);
  clock.at += 9_999;
  assert.ok(!(await names(true)).includes("New"));
  clock.at += 1;
  assert.ok(!(await names()).includes("New") && !(await names(false)).includes("New"));
  assert.equal(server.lists.length, 2);
  assert.ok((await names(true)).includes("New"));
  await names(true);
  assert.equal(server.lists.length, 4);
});

test("a pick must be in the account, is looked for again if it's new, and takes effect on the next sentence", async () => {
  const { server, clock, seen, made, say } = await setUp();
  let changes = 0;
  const stop = made.control.changed(() => changes++);
  await made.control.list(never());
  await assert.rejects(made.control.pick(standInOldVoice, 50, never()), problem("voice-gone"));
  const fresh = "freshVoice000000004";
  server.voices.push({ voice_id: fresh, name: "New", category: "generated" });
  clock.at += 10_000;
  assert.deepEqual(await made.control.pick(fresh, 20, never()), { id: fresh, name: "New", steady: 20 });
  assert.equal(changes, 1);
  assert.deepEqual(seen.saved.at(-1)?.pick, { id: fresh, name: "New", steady: 20 });
  assert.deepEqual(await say(line), standInSound(line, fresh));
  for (const steady of [-1, 101, 5.5, Number.NaN]) {
    await assert.rejects(made.control.pick(fresh, steady, never()), { message: steadyProblem });
    await assert.rejects(made.control.sample(fresh, steady, line, never()), { message: steadyProblem });
  }
  stop();
  await made.control.pick(standInMadeVoice, 50, never());
  assert.equal(changes, 1);
});

test("a sample is made once for each voice and steadiness, counted, and refused over the limit, and never by Kokoro", async () => {
  const { server, seen, made } = await setUp({ most: line.length * 2 });
  const sample = (voice: ElevenVoice) => made.control.sample(voice.id, voice.steady, line, never());
  const sound = await sample({ id: standInOtherVoice, steady: 30 });
  assert.deepEqual(sound, standInSound(line, standInOtherVoice));
  await sample({ id: standInOtherVoice, steady: 30 });
  await sample({ id: standInOtherVoice, steady: 60 });
  assert.deepEqual([server.seen.length, made.control.usage().characters], [2, line.length * 2]);
  await assert.rejects(sample({ id: standInMadeVoice, steady: 60 }), problem("limit"));
  assert.deepEqual(await sample({ id: standInOtherVoice, steady: 60 }), sound);
  await assert.rejects(sample({ id: standInOldVoice, steady: 60 }), problem("voice-gone"));
  assert.deepEqual([server.seen.length, seen.spare], [2, []]);
  assert.equal(made.control.picked()?.id, standInMadeVoice, "listening to one doesn't pick it");
});

test("a sample that fails says why, and one that works ends a rest, unless it's the picked voice that's gone", async () => {
  const { server, made, say } = await setUp();
  server.next("no credits");
  await assert.rejects(made.control.sample(standInOtherVoice, 50, line, never()), problem("plan"));
  assert.equal(made.control.trouble(), null, "a sample's failure isn't his voice's");
  server.next("no credits");
  await say(line);
  assert.equal(made.control.trouble(), "plan");
  await made.control.sample(standInOtherVoice, 50, line, never());
  assert.equal(made.control.trouble(), null);
  server.next("no such voice");
  await say(line);
  await made.control.sample(standInOtherVoice, 51, line, never());
  assert.equal(made.control.trouble(), "voice-gone");
});

test("the page hears about a trouble starting and ending, once each", async () => {
  const { server, made, say } = await setUp();
  const seen: (OnlineTrouble | null)[] = [];
  made.control.changed(() => void seen.push(made.control.trouble()));
  server.next("busy", "busy");
  await say(line);
  assert.deepEqual(seen, ["away"]);
  await say(line);
  assert.deepEqual(seen, ["away"]);
  await made.control.pick(standInMadeVoice, 50, never());
  assert.deepEqual(seen, ["away", null]);
});

test("when what he keeps can't be read, this month's count is added up from the answer log, and the bad file is kept beside the new one", async () => {
  const folder = await mkdtemp(join(tmpdir(), "online-voice-"));
  folders.push(folder);
  const [file, log] = [join(folder, "online-voice.json"), join(folder, "answers.jsonl")];
  const spoke = (at: string, characters: unknown, kind = "online-voice") => JSON.stringify({ v: 1, kind, at, characters, requests: 1, costEstimateUsd: 0.1 });
  const lines = [spoke("2026-11-30T23:59:00Z", 9_000), spoke("2026-12-01T00:00:01Z", 100), "{half a line", spoke("2026-12-10T10:00:00Z", 2_000), spoke("2026-12-11T10:00:00Z", 5, "speech"), spoke("2026-12-11T10:00:00Z", -50), spoke("2026-12-11T10:00:00Z", "70"), spoke("not a time", 80), "", spoke("2026-12-14T10:00:00Z", 30)];
  await writeFile(log, `${lines.join("\n")}\n`);
  assert.equal(await countedInLog(log, "2026-12"), 2_130);
  assert.equal(await countedInLog(join(folder, "none.jsonl"), "2026-12"), 0);
  const notes: string[] = [];
  let at = start;
  const store = fileOnlineVoice(file, (line) => void notes.push(line), log, () => at);
  const pick = { id: standInMadeVoice, name: "The house voice", steady: 50 };
  await writeFile(file, JSON.stringify({ pick, month: "2026-12", characters: "12" }));
  const kept = await store.load();
  assert.deepEqual([kept.month, kept.characters, kept.pick, notes.splice(0)], ["2026-12", 2_130, pick, [recountedNote(2_130)]]);
  await store.save(kept);
  await writeFile(file, "\u0000\u0000");
  at = new Date(start.getTime() + 5_000);
  assert.equal((await store.load()).characters, 2_130);
  const beside = (await readdir(folder)).filter((name) => name.startsWith("online-voice.json.unread-")).sort();
  assert.equal(beside.length, 2, "neither is written over");
  assert.match(await readFile(join(folder, beside[0]), "utf8"), /"characters":"12"/);
  notes.length = 0;
  assert.deepEqual([(await store.load()).characters, notes], [2_130, []], "it was put right at once, so there's nothing more to say");
  await rm(file);
  assert.deepEqual([(await store.load()).characters, notes], [2_130, [recountedNote(2_130, true)]], "and the same if it's gone altogether");
  const { made, server, say } = await setUp({ kept: await store.load(), most: 2_140 });
  await say(line);
  assert.deepEqual([server.seen.length, made.control.trouble()], [0, "no-voice"]);
  await made.control.pick(standInMadeVoice, 50, never());
  assert.deepEqual([await say(line), server.seen.length, made.control.trouble()], [kokoroSaid(line), 0, "limit"], "so the month's limit still holds");
});

test("what could be read of a damaged file is written back at once, so a restart before he speaks still has the count and the voice, with no log to add it up from", async () => {
  const folder = await mkdtemp(join(tmpdir(), "online-voice-"));
  folders.push(folder);
  const file = join(folder, "online-voice.json");
  const notes: string[] = [];
  const store = fileOnlineVoice(file, (line) => void notes.push(line), join(folder, "none.jsonl"), () => start);
  const pick = { id: standInMadeVoice, name: "The house voice", steady: 50 };
  const damaged = JSON.stringify({ pick, month: "2026-12", characters: 139_990, left: null, told: "odd", mostly: null, worked: null });
  await writeFile(file, damaged);
  for (let times = 0; times < 3; times++) {
    const kept = await store.load();
    assert.deepEqual([kept.month, kept.characters, kept.pick], ["2026-12", 139_990, pick]);
  }
  assert.deepEqual(notes, [partlyLostNote]);
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  const beside = (await readdir(folder)).filter((name) => name.includes(".unread-"));
  assert.equal(beside.length, 1);
  assert.equal(await readFile(join(folder, beside[0]), "utf8"), damaged);
});

test("one odd refusal costs that sentence and no more: his kept lines aren't made again", async () => {
  const { server, made, say } = await setUp();
  const fixed = "Looking that up.";
  await say(fixed);
  server.next("model can't speak");
  assert.deepEqual(await say(line), onlineSaid(line));
  assert.equal(made.control.usage().characters, fixed.length + line.length);
  for (let times = 0; times < 3; times++) assert.deepEqual(await say(fixed), onlineSaid(fixed));
  assert.deepEqual([made.control.usage().characters, server.seen.length], [fixed.length + line.length, 3]);
});

test("a sentence they say cost more than its characters is counted at what they say, never at less, and a refusal still gives back exactly what it took", async () => {
  const { server, seen, made, say } = await setUp();
  const used = () => made.control.usage().characters;
  await say(line);
  assert.equal(used(), line.length);
  server.charging(3);
  await say(line);
  assert.equal(used(), line.length * 4);
  server.next("busy");
  await say(line);
  assert.equal(used(), line.length * 4);
  server.charging(0.5);
  await say("Twenty letters or so, sir.");
  assert.equal(used(), line.length * 4 + 26, "a smaller number may be their credits, so it never lowers the count");
  server.charging(1_000);
  await say(line);
  assert.equal(used(), line.length * 5 + 26, "nor is a mad one believed");
  server.charging(2);
  server.next("dropped");
  await say(line);
  assert.equal(used(), line.length * 7 + 26, "it broke after it was taken");
  await made.close();
  assert.equal(seen.lines.reduce((sum, one) => sum + Number(one.characters), 0), used());
});

test("their word for a refusal goes with the trouble, in his window and to the page, and goes when the trouble does", async () => {
  const { server, seen, made, say } = await setUp();
  const heard: (string | null)[] = [];
  made.control.changed(() => void heard.push(made.control.code()));
  assert.equal(made.control.code(), null);
  server.next("bad fields", "bad fields");
  await say(line);
  assert.deepEqual([made.control.trouble(), made.control.code()], ["away", null]);
  server.next("busy");
  await say(line);
  assert.deepEqual([made.control.trouble(), made.control.code(), heard], ["away", "system_busy", [null, "system_busy"]], "the page hears of it though the trouble's the same");
  made.last();
  assert.deepEqual(seen.notes, [`that's the spare voice: ${withCode(problemWords.away, "system_busy")}`]);
  await made.control.pick(standInMadeVoice, 50, never());
  assert.equal(made.control.code(), null);
  server.next("no credits");
  await assert.rejects(made.control.sample(standInOtherVoice, 50, line, never()), (error: unknown) => error instanceof OnlineVoiceProblem && error.code === "insufficient_credits");
  assert.equal(made.control.code(), null, "a sample's refusal isn't his voice's");
});

test("when the first model won't do, his window says so once, with their word for it, and his voice never falters", async () => {
  const { server, seen, made, say } = await setUp();
  server.always("model can't speak");
  for (let times = 0; times < 3; times++) assert.deepEqual(await say(line), onlineSaid(line));
  assert.deepEqual([seen.notes, seen.spare, made.control.trouble(), made.last()], [[withCode(movedNote, "model_can_not_do_text_to_speech")], [], null, null]);
  assert.equal(server.seen.length, 4);
  assert.equal(made.control.usage().characters, line.length * 3, "a refused try costs nothing");
});

test("a fixed line that came back cut short is played that once and never kept, so the next time is whole", async () => {
  let part = 0.6;
  const asked: string[] = [];
  const fixed = "I didn't catch a time in the next month, so I'll keep away mode on until you tell me you're back.";
  const eleven = createElevenLabs({ key: "x", fetcher: (async (_url: string, init: RequestInit) => {
    asked.push((JSON.parse(String(init.body)) as { text: string }).text);
    const whole = onlineSaid(fixed);
    return new Response(new Uint8Array(whole.subarray(0, Math.floor((whole.length * part) / 2) * 2)));
  }) as unknown as typeof fetch });
  const { store, say } = await setUp({ eleven });
  assert.equal((await say(fixed)).length, onlineSaid(fixed).length * part);
  assert.equal(store.sounds.size, 0);
  part = 0.5;
  assert.deepEqual(await say(fixed), kokoroSaid(fixed), "half of it isn't played at all: Kokoro says it whole");
  part = 1;
  assert.deepEqual(await say(fixed), onlineSaid(fixed));
  assert.deepEqual(await say(fixed), onlineSaid(fixed));
  assert.deepEqual([asked.length, store.sounds.size], [3, 1]);
});
