import assert from "node:assert/strict";
import { after, test } from "node:test";
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Fastify from "fastify";
import type { Features } from "../../config.js";
import { countWaiting, createSentNotes, inboxDays, memory, mostNoteDays, noteNamed, notesWaiting, saveNote, slugFor } from "./routes.js";

const allOn: Features = { alerts: true, heartbeat: true, dailySummary: true, memoryInbox: true, memoryUpload: true, deals: true, findPhone: true, trains: true, trainAlerts: true, expiryAlerts: true, watchers: true, catchUp: true, modes: true, reminders: true, chores: true, sessions: true, spotify: true, talk: true, wall: true, projector: true, events: true, morning: true, switches: true };
const made: string[] = [];

after(async () => {
  for (const dir of made) await rm(dir, { recursive: true, force: true });
});

async function inboxWith(files: string[], folders: string[] = []) {
  const dir = await mkdtemp(join(tmpdir(), "inbox-"));
  made.push(dir);
  for (const name of files) await writeFile(join(dir, name), "# a note\n");
  for (const name of folders) await mkdir(join(dir, name));
  return dir;
}

const lateJulyNight = new Date("2026-07-01T23:30:00Z");

function buildApp(inboxDir: string, features = allOn) {
  const app = Fastify();
  app.register(memory, { prefix: "/memory", features, inboxDir, now: () => lateJulyNight });
  return app;
}

function upload(app: ReturnType<typeof buildApp>, body: unknown) {
  return app.inject({ method: "POST", url: "/memory/inbox", payload: body as Record<string, unknown> });
}

test("counts the notes waiting", async () => {
  assert.equal(await countWaiting(await inboxWith(["2026-11-14-one.md", "2026-11-14-two.md"])), 2);
});

test("for the wall, the inbox gives how many notes are waiting and the day each of the newest came, never their names", async () => {
  const dir = await inboxWith(["2026-11-28-a-private-title.md", "2026-11-27-another.md", "notes-from-the-phone.md", "2026-13-40-odd.md", "2026-02-30-rolled.md", "README.md", "a.txt"], ["2026-11-29-a-folder.md"]);
  const got = await inboxDays(dir);
  assert.deepEqual(got, { count: 5, days: [null, "2026-11-27", "2026-11-28", null, null] }, "oldest first by name, an impossible day or none is null");
  assert.ok(!JSON.stringify(got).includes("private"), "no words from a file name");
  const many = await inboxWith(Array.from({ length: 15 }, (_, i) => `2026-11-${String(i + 10).padStart(2, "0")}-n.md`));
  const fifteen = await inboxDays(many);
  assert.equal(mostNoteDays, 12);
  assert.deepEqual([fifteen.count, fifteen.days.length, fifteen.days[0], fifteen.days.at(-1)], [15, 12, "2026-11-13", "2026-11-24"], "the newest twelve");
  await assert.rejects(inboxDays(join(dir, "missing")), /Couldn't read the brain inbox/);
});

test("for the phone, each note waiting has its title and day from its file's name, newest first, and only so many are named", async () => {
  const dir = await inboxWith(["README.md", "2026-12-29-drive-on-the-tv.md", "2026-12-30-0915-trains-home.md", "no-day.md", "2026-12-28-x.txt"], ["2026-12-31-folder.md"]);
  assert.deepEqual(await notesWaiting(dir), { count: 3, notes: [{ title: "No day", day: null }, { title: "Trains home", day: "2026-12-30" }, { title: "Drive on the tv", day: "2026-12-29" }] });
  const few = await notesWaiting(dir, 1);
  assert.deepEqual([few.count, few.notes.length], [3, 1]);
  await assert.rejects(notesWaiting(join(dir, "gone")), { message: "Couldn't read the brain inbox" });
  assert.deepEqual([noteNamed("2026-13-45-odd.md"), noteNamed("2026-12-30-\u202e.md")], [{ title: "Odd", day: null }, { title: "A note", day: "2026-12-30" }]);
});

test("an empty inbox has nothing waiting", async () => {
  assert.equal(await countWaiting(await inboxWith([])), 0);
});

test("the inbox's README isn't a note", async () => {
  assert.equal(await countWaiting(await inboxWith(["README.md"])), 0);
  assert.equal(await countWaiting(await inboxWith(["README.md", "2026-11-14-one.md"])), 1);
});

test("only markdown files count", async () => {
  assert.equal(await countWaiting(await inboxWith([".gitkeep", "notes.txt", "photo.jpg", "2026-11-14-one.md"])), 1);
});

test("a folder is never counted, even one named like a note", async () => {
  assert.equal(await countWaiting(await inboxWith(["2026-11-14-one.md"], ["drafts", "old.md"])), 1);
});

test("a missing inbox is a clear error, not a raw file system one", async () => {
  await assert.rejects(countWaiting(join(tmpdir(), "no-such-inbox-here")), { message: "Couldn't read the brain inbox" });
});

test("GET /memory/inbox returns the count", async () => {
  const dir = await inboxWith(["README.md", "a.md", "b.md", "c.md"]);
  const response = await buildApp(dir).inject({ method: "GET", url: "/memory/inbox" });
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), { waiting: 3 });
});

test("the reply never includes a note's name or contents", async () => {
  const dir = await inboxWith(["2026-11-14-something-private.md"]);
  const response = await buildApp(dir).inject({ method: "GET", url: "/memory/inbox" });
  assert.deepEqual(Object.keys(response.json()), ["waiting"]);
  assert.doesNotMatch(response.body, /private|a note/);
});

test("it counts again on every request", async () => {
  const dir = await inboxWith(["a.md"]);
  const app = buildApp(dir);
  assert.deepEqual((await app.inject({ method: "GET", url: "/memory/inbox" })).json(), { waiting: 1 });
  await writeFile(join(dir, "b.md"), "# another\n");
  assert.deepEqual((await app.inject({ method: "GET", url: "/memory/inbox" })).json(), { waiting: 2 });
});

test("switched off, the route says so and doesn't touch the inbox", async () => {
  const app = buildApp(join(tmpdir(), "no-such-inbox-here"), { ...allOn, memoryInbox: false });
  const response = await app.inject({ method: "GET", url: "/memory/inbox" });
  assert.equal(response.statusCode, 404);
  assert.deepEqual(response.json(), { error: "The brain inbox is switched off" });
});

test("switched on with no inbox mounted, the route fails with the clear error", async () => {
  const response = await buildApp(join(tmpdir(), "no-such-inbox-here")).inject({ method: "GET", url: "/memory/inbox" });
  assert.equal(response.statusCode, 500);
  assert.match(response.body, /Couldn't read the brain inbox/);
  assert.doesNotMatch(response.body, /no-such-inbox-here/);
});

test("nothing can replace or delete a note: only GET and POST are offered", async () => {
  const dir = await inboxWith(["a.md"]);
  for (const method of ["PUT", "PATCH", "DELETE"] as const) {
    const response = await buildApp(dir).inject({ method, url: "/memory/inbox" });
    assert.equal(response.statusCode, 404);
  }
});

test("slugFor keeps letters and numbers, and joins everything else with single hyphens", () => {
  assert.equal(slugFor("Home v Away: notes!"), "home-v-away-notes");
  assert.equal(slugFor("  House plans -- April 2028  "), "house-plans-april-2028");
});

test("slugFor turns accented letters into plain ones", () => {
  assert.equal(slugFor("Café crème"), "cafe-creme");
});

test("slugFor can never produce a path", () => {
  assert.equal(slugFor("../../etc/passwd"), "etc-passwd");
  assert.equal(slugFor("..\\windows\\notes"), "windows-notes");
  assert.equal(slugFor("/absolute/path"), "absolute-path");
});

test("slugFor falls back to note when nothing usable is left", () => {
  assert.equal(slugFor("!!!"), "note");
  assert.equal(slugFor("..."), "note");
  assert.equal(slugFor("日本語"), "note");
});

test("slugFor keeps names short and never ends on a hyphen", () => {
  const slug = slugFor("a".repeat(59) + " b" + "c".repeat(30));
  assert.ok(slug.length <= 60);
  assert.ok(!slug.endsWith("-"));
});

test("saveNote names the file after the London date and the title, and writes the text exactly", async () => {
  const dir = await inboxWith([]);
  const name = await saveNote(dir, { title: "Test note", text: "# Test\n\nLine two\n" }, lateJulyNight);
  assert.equal(name, "2026-07-02-test-note.md");
  assert.equal(await readFile(join(dir, name), "utf8"), "# Test\n\nLine two\n");
  assert.equal((await stat(join(dir, name))).mode & 0o777, 0o600, "only its owner can read a note");
});

test("saveNote never overwrites: a taken name gets -2, then -3", async () => {
  const dir = await inboxWith(["2026-07-02-test-note.md"]);
  const second = await saveNote(dir, { title: "Test note", text: "second" }, lateJulyNight);
  const third = await saveNote(dir, { title: "Test note", text: "third" }, lateJulyNight);
  assert.deepEqual([second, third], ["2026-07-02-test-note-2.md", "2026-07-02-test-note-3.md"]);
  assert.equal(await readFile(join(dir, "2026-07-02-test-note.md"), "utf8"), "# a note\n");
});

test("saveNote gives a clear error when the inbox can't be written to", async () => {
  await assert.rejects(saveNote(join(tmpdir(), "no-such-inbox-here"), { title: "x", text: "y" }, lateJulyNight), {
    message: "Couldn't save the note",
  });
});

test("a note the disk had no room for leaves no empty one behind in the inbox, and one that's there already is never touched", async () => {
  const dir = await inboxWith(["2026-07-02-test-note.md"]);
  const full: typeof writeFile = async (path, _text, options) => {
    await writeFile(path, "", options);
    throw Object.assign(new Error("no space left on device"), { code: "ENOSPC" });
  };
  await assert.rejects(saveNote(dir, { title: "Test note", text: "second" }, lateJulyNight, full), { message: "Couldn't save the note", code: "ENOSPC" });
  assert.deepEqual(await readdir(dir), ["2026-07-02-test-note.md"]);
  assert.equal(await readFile(join(dir, "2026-07-02-test-note.md"), "utf8"), "# a note\n");
  const stuck: typeof writeFile = async (path) => {
    await rm(String(path));
    await mkdir(String(path));
    throw Object.assign(new Error("no space left on device"), { code: "ENOSPC" });
  };
  await assert.rejects(saveNote(dir, { title: "Another", text: "x" }, lateJulyNight, stuck), { message: "Couldn't save the note", code: "ENOSPC" }, "the words are the same when what's left can't be tidied away");
});

test("a note that couldn't even be started never takes the one with the same name away", async () => {
  const dir = await inboxWith([]);
  await saveNote(dir, { title: "Test note", text: "first" }, lateJulyNight);
  const never: typeof writeFile = async () => {
    throw Object.assign(new Error("too many open files"), { code: "EMFILE" });
  };
  await assert.rejects(saveNote(dir, { title: "Test note", text: "second" }, lateJulyNight, never), { code: "EMFILE" });
  assert.deepEqual([await readdir(dir), await readFile(join(dir, "2026-07-02-test-note.md"), "utf8")], [["2026-07-02-test-note.md"], "first"], "only a file this one made is ever tidied away");
});

test("POST /memory/inbox saves the note and says what it was called and how many are waiting", async () => {
  const dir = await inboxWith(["README.md", "older.md"]);
  const response = await upload(buildApp(dir), { title: "From my phone", text: "Remember the bins." });
  assert.equal(response.statusCode, 201);
  assert.deepEqual(response.json(), { saved: "2026-07-02-from-my-phone.md", waiting: 2 });
  assert.equal(await readFile(join(dir, "2026-07-02-from-my-phone.md"), "utf8"), "Remember the bins.");
});

test("with the inbox count switched off, the reply leaves the count out", async () => {
  const dir = await inboxWith([]);
  const response = await upload(buildApp(dir, { ...allOn, memoryInbox: false }), { title: "x", text: "y" });
  assert.equal(response.statusCode, 201);
  assert.deepEqual(response.json(), { saved: "2026-07-02-x.md" });
});

test("switched off, uploads are refused and nothing is written", async () => {
  const dir = await inboxWith([]);
  const response = await upload(buildApp(dir, { ...allOn, memoryUpload: false, deals: true, findPhone: true, trains: true, trainAlerts: true, expiryAlerts: true }), { title: "x", text: "y" });
  assert.equal(response.statusCode, 404);
  assert.deepEqual(response.json(), { error: "Note uploads are switched off" });
  assert.deepEqual(await readdir(dir), []);
});

for (const [label, body] of Object.entries({
  "no title": { text: "y" },
  "no text": { title: "x" },
  "an empty title": { title: "", text: "y" },
  "text that's only spaces": { title: "x", text: "   \n  " },
  "a title over 80 characters": { title: "t".repeat(81), text: "y" },
  "text over 20,000 characters": { title: "x", text: "y".repeat(20_001) },
  "timed set to a word": { title: "x", text: "y", timed: "please" },
  "a timed note over 45,000 bytes": { title: "x", text: "é".repeat(22_501), timed: true },
  "a null byte": { title: "x", text: "before\u0000after" },
  "an escape character": { title: "x", text: "\u001b[31mred" },
  "a list instead of a note": [{ title: "x", text: "y" }],
})) {
  test(`an upload with ${label} is refused and nothing is written`, async () => {
    const dir = await inboxWith([]);
    const response = await upload(buildApp(dir), body);
    assert.equal(response.statusCode, 400);
    assert.deepEqual(await readdir(dir), []);
  });
}

test("tabs and newlines are fine in a note", async () => {
  const dir = await inboxWith([]);
  const response = await upload(buildApp(dir), { title: "x", text: "a\tb\r\nc\n" });
  assert.equal(response.statusCode, 201);
});

test("a timed note has the UK time in its name, can be 45,000 bytes, and never takes another's place", async () => {
  const dir = await inboxWith([]);
  const text = "é".repeat(22_500);
  const [first, second] = [await upload(buildApp(dir), { title: "From Claude", text, timed: true }), await upload(buildApp(dir), { title: "From Claude", text: "again", timed: true })];
  assert.deepEqual([first.statusCode, first.json().saved, second.json().saved], [201, "2026-07-02-0030-from-claude.md", "2026-07-02-0030-from-claude-2.md"]);
  assert.equal(await readFile(join(dir, "2026-07-02-0030-from-claude.md"), "utf8"), text);
});

test("a timed note sent again because its answer was lost is still one note, minutes later too", async () => {
  const dir = await inboxWith([]);
  const app = Fastify();
  let at = lateJulyNight;
  app.register(memory, { prefix: "/memory", features: allOn, inboxDir: dir, now: () => at });
  const send = () => app.inject({ method: "POST", url: "/memory/inbox", headers: { "save-key": "a".repeat(32) }, payload: { title: "From Claude", text: "once", timed: true } });
  assert.equal((await send()).json().saved, "2026-07-02-0030-from-claude.md");
  at = new Date(at.getTime() + 5 * 60_000);
  assert.equal((await send()).json().saved, "2026-07-02-0030-from-claude.md");
  assert.deepEqual(await readdir(dir), ["2026-07-02-0030-from-claude.md"]);
});

test("text of exactly 20,000 characters is allowed", async () => {
  const dir = await inboxWith([]);
  const response = await upload(buildApp(dir), { title: "x", text: "y".repeat(20_000) });
  assert.equal(response.statusCode, 201);
});

test("a body much bigger than any note is refused before it's read", async () => {
  const dir = await inboxWith([]);
  const response = await upload(buildApp(dir), { title: "x", text: "y".repeat(200_000) });
  assert.equal(response.statusCode, 413);
  assert.deepEqual(await readdir(dir), []);
});

test("an upload can't choose its own file name or folder", async () => {
  const dir = await inboxWith([]);
  const response = await upload(buildApp(dir), { title: "../../outside", text: "y", name: "../evil.md", path: "/tmp" });
  assert.equal(response.statusCode, 201);
  assert.deepEqual(await readdir(dir), ["2026-07-02-outside.md"]);
});

test("the same title twice makes two notes rather than replacing the first", async () => {
  const dir = await inboxWith([]);
  const app = buildApp(dir);
  await upload(app, { title: "Same", text: "first" });
  await upload(app, { title: "Same", text: "second" });
  assert.deepEqual((await readdir(dir)).sort(), ["2026-07-02-same-2.md", "2026-07-02-same.md"]);
  assert.equal(await readFile(join(dir, "2026-07-02-same.md"), "utf8"), "first");
});

test("a note sent again after its answer was lost is kept once, by its save key, with whatever was typed last, and even after a restart", async () => {
  const dir = await inboxWith([]);
  const from = (who: string) => {
    const app = Fastify();
    app.decorateRequest("caller", "none");
    app.addHook("onRequest", async (request) => void (request.caller = who as typeof request.caller));
    app.register(memory, { prefix: "/memory", features: allOn, inboxDir: dir, now: () => lateJulyNight });
    return (key: string | null, title: string, text: string) => app.inject({ method: "POST", url: "/memory/inbox", headers: key === null ? {} : { "save-key": key }, payload: { title, text } });
  };
  const [one, two] = ["a".repeat(32), "b".repeat(32)];
  const phone = from("login");
  assert.deepEqual((await phone(one, "The shed", "Paint it")).json(), { saved: "2026-07-02-the-shed.md", waiting: 1 });
  assert.deepEqual((await phone(one, "The shed", "Paint it")).json(), { saved: "2026-07-02-the-shed.md", waiting: 1 }, "the same again");
  assert.deepEqual((await Promise.all([phone(two, "The roof", "Ring them"), phone(two, "The roof", "Ring them")])).map((reply) => reply.json().saved), ["2026-07-02-the-roof.md", "2026-07-02-the-roof.md"], "two at once");
  assert.equal((await phone(one, "The shed", "Paint it blue")).json().saved, "2026-07-02-the-shed-2.md");
  assert.deepEqual((await readdir(dir)).sort(), ["2026-07-02-the-roof.md", "2026-07-02-the-shed-2.md"], "what was typed last is the one kept");
  assert.equal(await readFile(join(dir, "2026-07-02-the-shed-2.md"), "utf8"), "Paint it blue");
  assert.equal((await from("login")(two, "The roof", "Ring them")).json().saved, "2026-07-02-the-roof.md", "after a restart it's known by its words");
  assert.equal((await from("login")("c".repeat(32), "The roof", "Ring them again")).json().saved, "2026-07-02-the-roof-2.md", "and other words are another note");
  assert.equal((await phone("nonsense", "The shed", "Paint it")).statusCode, 400);
  const jarvis = from("jarvis");
  assert.deepEqual([(await jarvis(null, "Milk", "Buy milk")).json().saved, (await jarvis(null, "Milk", "Buy milk")).json().saved], ["2026-07-02-milk.md", "2026-07-02-milk-2.md"], "with no key it's as it was");
});

test("an edited note sent again never takes away one that's been changed on the server since", async () => {
  const dir = await inboxWith([]);
  const keep = createSentNotes(dir);
  assert.equal(await keep({ title: "Plan", text: "one" }, "k", lateJulyNight), "2026-07-02-plan.md");
  await writeFile(join(dir, "2026-07-02-plan.md"), "one, and more");
  assert.equal(await keep({ title: "Plan", text: "two" }, "k", lateJulyNight), "2026-07-02-plan-2.md");
  assert.deepEqual((await readdir(dir)).sort(), ["2026-07-02-plan-2.md", "2026-07-02-plan.md"]);
});
