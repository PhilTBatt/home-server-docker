import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createEventStore, firstSeq, savedLine, type EventKind, type Facts } from "../events/feed.js";
import { countKinds, createDiary, createWrittenStore, dayWords, diaryNote, readDayEvents, type DiaryNote, type WrittenStore } from "./diary.js";

const day = "2026-11-24";

function line(n: number, kind: EventKind, facts: Facts = {}, at = "2026-11-24T10:00:00.000Z"): string {
  return savedLine({ seq: firstSeq(day) + n, at, kind, audience: "room", title: "", facts });
}

const lines = [
  line(1, "hub.started"),
  line(2, "mode.switched", { to: "bedtime", from: "normal", by: "voice" }),
  line(3, "mode.switched", { to: "normal", from: "bedtime", by: "schedule" }),
  line(4, "session.waiting", { name: "docker" }),
  line(5, "container.stopped", { name: "sonarr" }),
  line(5, "container.stopped", { name: "sonarr" }),
  "not json",
  line(6, "phone.rang", {}, "2026-11-25T10:00:00.000Z"),
];

function memoryWritten(start: string | null = null): WrittenStore & { saved: string[] } {
  const saved: string[] = [];
  let now = start;
  return {
    saved,
    load: async () => now,
    save: async (value) => {
      saved.push(value);
      now = value;
    },
  };
}

function savedNotes() {
  const notes: Array<{ dir: string; note: DiaryNote; at: string }> = [];
  return { notes, save: async (dir: string, note: DiaryNote, now: Date) => (notes.push({ dir, note, at: now.toISOString() }), "saved.md") };
}

test("the day's events are read strictly, each seq once, and a line for another day or that isn't an event is left out", () => {
  const { events, bad } = readDayEvents(lines, day);
  assert.deepEqual(events.map((event) => event.kind), ["hub.started", "mode.switched", "mode.switched", "session.waiting", "container.stopped"]);
  assert.equal(bad, 2);
  assert.deepEqual(countKinds(events), [
    { kind: "hub.started", count: 1 },
    { kind: "mode.switched", count: 2 },
    { kind: "session.waiting", count: 1 },
    { kind: "container.stopped", count: 1 },
  ]);
});

test("the note is counts and kinds only: no event's words, names, ids or times, and owner events count too", () => {
  const note = diaryNote(day, readDayEvents(lines, day).events);
  assert.equal(note.title, "Diary 2026-11-24 tuesday");
  assert.equal(dayWords(day), "Tuesday 24 November 2026");
  assert.equal(note.text, "# Diary: Tuesday 24 November 2026\n\nWhat the hub's events feed kept for 2026-11-24, counted by kind, written by the hub the next morning. Counts only: no one's words, names or times.\n\n- 5 events in all\n- hub.started: 1\n- mode.switched: 2\n- session.waiting: 1\n- container.stopped: 1\n");
  for (const word of ["bedtime", "voice", "docker", "sonarr", "10:00"]) assert.ok(!note.text.includes(word), word);
  assert.match(diaryNote(day, readDayEvents([line(1, "phone.rang")], day).events).text, /- 1 event in all\n- phone\.rang: 1\n$/);
});

test("before 06:00 London nothing is read; from 06:00 yesterday's diary goes to the inbox once, and the day is kept", async () => {
  const asked: string[] = [];
  const written = memoryWritten("2026-11-23");
  const { notes, save } = savedNotes();
  const infos: Array<Record<string, number | string>> = [];
  const diary = createDiary({ events: { load: async (d) => (asked.push(d), lines) }, written, inboxDir: "/inbox", save, log: { info: (fields) => infos.push(fields) } });
  assert.equal(await diary.tick(new Date("2026-11-25T05:59:00Z")), "waiting");
  assert.deepEqual(asked, []);
  assert.equal(await diary.tick(new Date("2026-11-25T06:00:00Z")), "written");
  assert.deepEqual(asked, [day]);
  assert.equal(notes.length, 1);
  assert.equal(notes[0]?.dir, "/inbox");
  assert.equal(notes[0]?.note.title, "Diary 2026-11-24 tuesday");
  assert.deepEqual(written.saved, [day]);
  assert.deepEqual(infos, [{ day, events: 5, kinds: 4, bad: 2 }]);
  assert.equal(await diary.tick(new Date("2026-11-25T18:00:00Z")), "done");
  assert.equal(notes.length, 1);
});

test("06:00 is London's: in summer it's 05:00 UTC, and a late start writes it the same day", async () => {
  const summer = "2026-07-14";
  const { notes, save } = savedNotes();
  const asked: string[] = [];
  const diary = createDiary({ events: { load: async (d) => (asked.push(d), [savedLine({ seq: firstSeq(summer) + 1, at: "2026-07-14T09:00:00.000Z", kind: "hub.started", audience: "home", title: "", facts: {} })]) }, written: memoryWritten(), save });
  assert.equal(await diary.tick(new Date("2026-07-15T04:59:00Z")), "waiting");
  assert.equal(await diary.tick(new Date("2026-07-15T05:00:00Z")), "written");
  assert.deepEqual(asked, [summer]);
  assert.equal(notes.length, 1);
});

test("a restart after it was written doesn't write it again, and a day with no events writes nothing but is marked done", async () => {
  const { notes, save } = savedNotes();
  const again = createDiary({ events: { load: async () => lines }, written: memoryWritten(day), save });
  assert.equal(await again.tick(new Date("2026-11-25T09:00:00Z")), "done");
  const quiet = memoryWritten();
  const missing = createDiary({ events: { load: async () => "missing" }, written: quiet, save });
  assert.equal(await missing.tick(new Date("2026-11-25T09:00:00Z")), "nothing");
  assert.deepEqual(quiet.saved, [day]);
  const junk = createDiary({ events: { load: async () => ["not json"] }, written: memoryWritten(), save });
  assert.equal(await junk.tick(new Date("2026-11-25T09:00:00Z")), "nothing");
  assert.equal(notes.length, 0);
});

test("a failed read or save waits 30 minutes before trying again, and logs only a code, never the note", async () => {
  const warns: Array<Record<string, number | string>> = [];
  let fail = true;
  const { notes, save } = savedNotes();
  const diary = createDiary({
    events: { load: async () => lines },
    written: memoryWritten(),
    save: async (dir, note, now) => {
      if (fail) throw Object.assign(new Error("Couldn't save the note"), { code: "EACCES" });
      return save(dir, note, now);
    },
    log: { warn: (fields) => warns.push(fields) },
  });
  assert.equal(await diary.tick(new Date("2026-11-25T06:00:00Z")), "failed");
  assert.deepEqual(warns, [{ day, why: "EACCES" }]);
  fail = false;
  assert.equal(await diary.tick(new Date("2026-11-25T06:29:00Z")), "waiting");
  assert.equal(await diary.tick(new Date("2026-11-25T06:30:00Z")), "written");
  assert.equal(notes.length, 1);
  const unread = createDiary({ events: { load: async () => lines }, written: { load: async () => { throw new SyntaxError("bad"); }, save: async () => undefined }, save });
  assert.equal(await unread.tick(new Date("2026-11-25T06:00:00Z")), "failed", "an unreadable last day never risks writing twice");
});

test("only one look runs at a time", async () => {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const { save } = savedNotes();
  const diary = createDiary({ events: { load: async () => (await gate, lines) }, written: memoryWritten(), save });
  const first = diary.tick(new Date("2026-11-25T06:00:00Z"));
  assert.equal(await diary.tick(new Date("2026-11-25T06:00:00Z")), "busy");
  release();
  assert.equal(await first, "written");
});

test("end to end on disk: the feed's file for yesterday becomes one note in the inbox, and the last day file is mode 600", async () => {
  const top = await mkdtemp(join(tmpdir(), "diary-"));
  const inbox = join(top, "inbox");
  await mkdir(inbox);
  const events = createEventStore(join(top, "events"));
  for (const one of lines.slice(0, 5)) await events.append(day, one);
  const writtenFile = join(top, "diary", "written.json");
  const diary = createDiary({ events, written: createWrittenStore(writtenFile), inboxDir: inbox });
  assert.equal(await diary.tick(new Date("2026-11-25T06:01:00Z")), "written");
  assert.deepEqual(await readdir(inbox), ["2026-11-25-diary-2026-11-24-tuesday.md"]);
  assert.match(await readFile(join(inbox, "2026-11-25-diary-2026-11-24-tuesday.md"), "utf8"), /^# Diary: Tuesday 24 November 2026\n/);
  assert.equal((await stat(writtenFile)).mode & 0o777, 0o600);
  assert.equal(await createWrittenStore(writtenFile).load(), day);
  const restarted = createDiary({ events, written: createWrittenStore(writtenFile), inboxDir: inbox });
  assert.equal(await restarted.tick(new Date("2026-11-25T07:00:00Z")), "done");
  assert.equal((await readdir(inbox)).length, 1);
  await writeFile(writtenFile, "{\"day\":\"tuesday\"}\n");
  await assert.rejects(createWrittenStore(writtenFile).load());
  assert.equal(await createWrittenStore(join(top, "nowhere.json")).load(), null);
});

test("the note.arrived the diary's own note causes the next day isn't counted, so a quiet day after a diary gets no diary, while other notes still count", async () => {
  const top = await mkdtemp(join(tmpdir(), "diary-own-"));
  const inbox = join(top, "inbox");
  await mkdir(inbox);
  const events = createEventStore(join(top, "events"));
  await events.append("2026-11-23", savedLine({ seq: firstSeq("2026-11-23") + 1, at: "2026-11-23T10:00:00.000Z", kind: "hub.started", audience: "home", title: "", facts: {} }));
  const writtenFile = join(top, "diary", "written.json");
  const diary = createDiary({ events, written: createWrittenStore(writtenFile), inboxDir: inbox });
  assert.equal(await diary.tick(new Date("2026-11-24T06:00:30Z")), "written");
  const arrived = (n: number, at: string, count = 1) => savedLine({ seq: firstSeq(day) + n, at, kind: "note.arrived", audience: "home", title: "", facts: { count } });
  await events.append(day, arrived(1, "2026-11-24T06:02:00.000Z"));
  const restarted = createDiary({ events, written: createWrittenStore(writtenFile), inboxDir: inbox });
  assert.equal(await restarted.tick(new Date("2026-11-25T06:00:00Z")), "nothing");
  assert.deepEqual(await readdir(inbox), ["2026-11-24-diary-2026-11-23-monday.md"]);
  const { notes, save } = savedNotes();
  const own = { load: async () => "2026-11-23", save: async () => undefined, noteAt: async () => "2026-11-24T06:00:30.000Z" };
  const busy = createDiary({ events: { load: async () => [arrived(1, "2026-11-24T06:02:00.000Z"), arrived(2, "2026-11-24T09:00:00.000Z"), line(3, "hub.started")] }, written: own, save });
  assert.equal(await busy.tick(new Date("2026-11-25T06:00:00Z")), "written");
  assert.match(notes[0].note.text, /- 2 events in all\n- hub\.started: 1\n- note\.arrived: 1\n$/);
  const shared = createDiary({ events: { load: async () => [arrived(1, "2026-11-24T06:02:00.000Z", 2)] }, written: own, save });
  assert.equal(await shared.tick(new Date("2026-11-25T06:00:00Z")), "written", "an arrival that counted Phil's note too is kept");
  const late = createDiary({ events: { load: async () => [arrived(1, "2026-11-24T06:16:00.000Z")] }, written: own, save });
  assert.equal(await late.tick(new Date("2026-11-25T06:00:00Z")), "written", "only an arrival within 15 minutes of the diary's own note is its");
  const old = createDiary({ events: { load: async () => [arrived(1, "2026-11-24T06:02:00.000Z")] }, written: { ...own, noteAt: async () => "2026-11-20T06:00:30.000Z" }, save });
  assert.equal(await old.tick(new Date("2026-11-25T06:00:00Z")), "written");
});

test("a note that can't be saved in the inbox logs the file system's code, as the README says", async () => {
  const top = await mkdtemp(join(tmpdir(), "diary-code-"));
  const warns: Array<Record<string, number | string>> = [];
  const diary = createDiary({ events: { load: async () => lines }, written: memoryWritten(), inboxDir: join(top, "no-inbox"), log: { warn: (fields) => warns.push(fields) } });
  assert.equal(await diary.tick(new Date("2026-11-25T06:00:00Z")), "failed");
  assert.deepEqual(warns, [{ day, why: "ENOENT" }]);
});
