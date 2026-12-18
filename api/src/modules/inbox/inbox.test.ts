import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile, stat, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import type { Notification } from "../notify/notifier.js";
import { createModes } from "../modes/modes.js";
import { createInbox, inboxKeptDays, inboxMost, inboxText, inboxTextMost, inboxTotalMost, readInboxFile, inboxTitle } from "./inbox.js";
import { inboxBuzz, inboxGuest, inboxOff, inboxReaders, inboxSenders, inboxShape, readInboxAsk } from "./routes.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123", NTFY_TOPIC: "test-topic" };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${fewest.JARVIS_API_TOKEN}` };
const phone = { hub_token: fewest.API_TOKEN };
const wall = { authorization: `Bearer ${fewest.WALL_TOKEN}` };
const secret = "Your train is the 08:12 from Exampleton, platform 4, and the code is 7731";

async function folder() {
  return mkdtemp(join(tmpdir(), "c-inbox-"));
}

async function appWith(env: Record<string, string>, options: { guest?: boolean } = {}) {
  const config = readConfig({ ...fewest, ...env });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date());
  if (options.guest === true) await modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  const file = join(await folder(), "phone-inbox.json");
  const sent: Notification[] = [];
  const app = await buildApp({ logger: false, config, modes, phoneInbox: createInbox({ file }), phoneInboxFile: file, phoneInboxBuzz: async (notification) => void sent.push(notification) });
  return { app, file, modes, sent };
}

test("PHONE_INBOX is left out unless set to on, and anything else is refused in the usual words", () => {
  assert.ok(!("phoneInbox" in readConfig(fewest)));
  assert.ok(!("phoneInbox" in readConfig({ ...fewest, PHONE_INBOX: "off" })));
  assert.deepEqual(readConfig({ ...fewest, PHONE_INBOX: "on" }).phoneInbox, { on: true });
  for (const value of ["yes", "On", "1"]) assert.throws(() => readConfig({ ...fewest, PHONE_INBOX: value }), { message: "Settings in api/.env with a value that isn't allowed: PHONE_INBOX (off or on)" }, value);
});

test("with PHONE_INBOX off, every /inbox route is a 404 saying how to switch it on and the phone isn't told", async () => {
  const { app } = await appWith({});
  for (const method of ["GET", "POST", "DELETE"] as const) {
    const reply = await app.inject({ method, url: "/inbox", headers: hub, payload: method === "POST" ? { text: "hello" } : undefined });
    assert.deepEqual([reply.statusCode, reply.json()], [404, inboxOff], method);
  }
  assert.equal("phoneInbox" in (await app.inject({ url: "/system/features", headers: hub })).json(), false);
});

test("Jarvis and Claude Code put things in, the phone reads and clears, the wall can't, and Jarvis can't read it back", async () => {
  const { app, sent } = await appWith({ PHONE_INBOX: "on" });
  assert.equal((await app.inject({ url: "/system/features", headers: hub })).json().phoneInbox, true);
  const first = await app.inject({ method: "POST", url: "/inbox", headers: jarvis, payload: { text: secret, title: "Your trains" } });
  assert.equal(first.statusCode, 201);
  assert.match(first.json().id, /^[0-9a-f]{8}$/);
  const second = await app.inject({ method: "POST", url: "/inbox", headers: hub, payload: { text: "A note from Claude Code" } });
  assert.equal(second.statusCode, 201);
  assert.deepEqual(sent, [inboxBuzz], "one buzz for the two, with the fixed words only");
  assert.ok(!JSON.stringify(sent).includes("Exampleton"));
  const fromPhone = await app.inject({ method: "POST", url: "/inbox", cookies: phone, payload: { text: "x" } });
  assert.notEqual(fromPhone.statusCode, 201);
  assert.equal((await app.inject({ method: "POST", url: "/inbox", headers: wall, payload: { text: "x" } })).statusCode, 401);
  const read = await app.inject({ url: "/inbox", cookies: phone });
  assert.equal(read.statusCode, 200);
  assert.equal(read.headers["cache-control"], "no-store");
  const items = read.json().items as { from: string; title: string | null; text: string }[];
  assert.deepEqual(items.map((item) => [item.from, item.title, item.text]), [["claude", null, "A note from Claude Code"], ["jarvis", "Your trains", secret]], "newest first, each labelled by the token that sent it");
  assert.deepEqual([read.json().most, read.json().keptDays], [inboxMost, inboxKeptDays]);
  const jarvisReads = await app.inject({ url: "/inbox", headers: jarvis });
  assert.deepEqual([jarvisReads.statusCode, jarvisReads.json()], [403, inboxReaders]);
  assert.equal((await app.inject({ method: "DELETE", url: "/inbox", headers: jarvis })).statusCode, 403);
  assert.equal((await app.inject({ url: "/inbox", headers: wall })).statusCode, 401);
  const cleared = await app.inject({ method: "DELETE", url: "/inbox", cookies: phone });
  assert.deepEqual([cleared.statusCode, cleared.json()], [200, { cleared: 2 }]);
  assert.deepEqual((await app.inject({ url: "/inbox", cookies: phone })).json().items, []);
});

test("odd bodies are refused before anything is kept", async () => {
  const { app } = await appWith({ PHONE_INBOX: "on" });
  for (const payload of [{}, { text: "" }, { text: "   " }, { text: 7 }, { text: "x".repeat(inboxTextMost + 1) }, { text: "ok", title: "" }, { text: "ok", title: "t".repeat(61) }, { text: "ok", extra: 1 }, ["ok"]]) {
    const reply = await app.inject({ method: "POST", url: "/inbox", headers: jarvis, payload });
    assert.deepEqual([reply.statusCode, reply.json()], [400, inboxShape], JSON.stringify(payload).slice(0, 60));
  }
  assert.deepEqual((await app.inject({ url: "/inbox", cookies: phone })).json().items, []);
  assert.deepEqual(readInboxAsk({ text: "a\u200Bb\u0007\r\nc" }), { text: "ab\nc", title: null });
});

test("in guest mode nothing can be sent and the phone's list comes back empty", async () => {
  const { app, file } = await appWith({ PHONE_INBOX: "on" }, { guest: true });
  for (const headers of [jarvis, hub]) {
    const reply = await app.inject({ method: "POST", url: "/inbox", headers, payload: { text: secret } });
    assert.deepEqual([reply.statusCode, reply.json()], [403, inboxGuest]);
  }
  await assert.rejects(stat(file), /ENOENT/, "nothing was written");
  const read = (await app.inject({ url: "/inbox", cookies: phone })).json();
  assert.deepEqual([read.items, read.guest], [[], true]);
});

test("the phone's buzz is always the same fixed words: no word of what was sent ever goes to ntfy, and it buzzes at most once a minute", async () => {
  const file = join(await folder(), "phone-inbox.json");
  const sent: Notification[] = [];
  const config = readConfig({ ...fewest, PHONE_INBOX: "on" });
  let now = new Date("2026-12-05T10:00:00.000Z");
  const { inboxRoutes } = await import("./routes.js");
  const Fastify = (await import("fastify")).default;
  const app = Fastify();
  app.decorateRequest("caller", "jarvis");
  await app.register(inboxRoutes, { prefix: "/inbox", inbox: createInbox({ file }), guest: () => false, buzz: async (notification) => void sent.push(notification), now: () => now });
  assert.equal(config.ntfyTopic, "test-topic");
  const posted = await app.inject({ method: "POST", url: "/inbox", payload: { text: secret, title: "Platform four" } });
  assert.deepEqual([posted.statusCode, posted.json().buzzed], [201, true]);
  assert.deepEqual(sent, [{ title: "Jarvis", message: "Something from Jarvis is waiting", tags: "inbox_tray", click: "https://hub.home/#jarvis/inbox" }]);
  assert.deepEqual(sent[0], inboxBuzz);
  for (const words of ["Exampleton", "7731", "platform", "Platform four", "08:12"]) assert.ok(!JSON.stringify(sent).includes(words), words);
  now = new Date(now.getTime() + 30_000);
  assert.equal((await app.inject({ method: "POST", url: "/inbox", payload: { text: "again" } })).json().buzzed, false);
  now = new Date(now.getTime() + 31_000);
  assert.equal((await app.inject({ method: "POST", url: "/inbox", payload: { text: "later" } })).json().buzzed, true);
  assert.equal(sent.length, 2);
  assert.ok(sent.every((one) => JSON.stringify(one) === JSON.stringify(inboxBuzz)));
});

test("the inbox file is mode 600, keeps the newest 20 within the total size, and drops anything over 7 days old", async () => {
  const file = join(await folder(), "phone-inbox.json");
  const notes: Record<string, unknown>[] = [];
  const inbox = createInbox({ file, note: (facts) => void notes.push(facts) });
  const start = new Date("2026-12-01T09:00:00.000Z");
  await inbox.add({ title: null, text: secret }, "jarvis", start);
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  for (let n = 1; n <= inboxMost + 2; n++) await inbox.add({ title: null, text: `note ${n}` }, "claude", new Date(start.getTime() + n * 1000));
  const view = await inbox.view(new Date(start.getTime() + 60_000));
  assert.equal(view.items.length, inboxMost);
  assert.equal(view.items[0].text, `note ${inboxMost + 2}`);
  assert.ok(!view.items.some((item) => item.text === secret), "the oldest went first");
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  const big = createInbox({ file: join(await folder(), "big.json") });
  for (let n = 0; n < 12; n++) await big.add({ title: null, text: "x".repeat(inboxTextMost) }, "jarvis", new Date(start.getTime() + n * 1000));
  const bigView = await big.view(new Date(start.getTime() + 60_000));
  assert.ok(bigView.items.reduce((sum, item) => sum + item.text.length, 0) <= inboxTotalMost);
  assert.equal(bigView.items.length, inboxTotalMost / inboxTextMost);
  const later = await inbox.view(new Date(start.getTime() + (inboxKeptDays * 86_400_000) + 10_000));
  assert.ok(later.items.length < inboxMost && later.items.every((item) => Date.parse(item.at) >= start.getTime() + 10_000 - 1));
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  for (const facts of notes) assert.ok(!JSON.stringify(facts).includes("Exampleton") && !JSON.stringify(facts).includes("note "), "logs hold ids and counts only");
  assert.equal(JSON.parse(await readFile(file, "utf8")).items.length, later.items.length);
});

test("a file of the wrong shape is read as empty and never trusted", async () => {
  const file = join(await folder(), "phone-inbox.json");
  await writeFile(file, JSON.stringify({ items: [{ id: "nothex!!", from: "jarvis", title: null, text: "x", at: "2026-12-05T10:00:00.000Z" }] }));
  assert.deepEqual((await createInbox({ file }).view(new Date("2026-12-05T11:00:00.000Z"))).items, []);
  assert.equal(readInboxFile("not json"), null);
  assert.equal(readInboxFile(JSON.stringify({ items: [], more: 1 })), null);
  assert.equal(inboxText("a\u202Eb"), "ab");
});

test("the inbox is listed on what the hub knows about me, with its size and age, and forgetting it clears it", async () => {
  const { app } = await appWith({ PHONE_INBOX: "on", PRIVACY: "on", PRIVACY_FORGET: "on" });
  await app.inject({ method: "POST", url: "/inbox", headers: jarvis, payload: { text: secret } });
  const rows = (await app.inject({ url: "/privacy", headers: hub })).json().stores as { id: string; place: string; items: number; forget: string; holds: string; kept: string }[];
  const row = rows.find((one) => one.id === "phone-inbox");
  assert.ok(row !== undefined);
  assert.deepEqual([row.place, row.items, row.forget], ["disk", 1, "yes"]);
  assert.match(row.kept, /7 days, the newest 20/);
  const forgot = await app.inject({ method: "POST", url: "/privacy/phone-inbox/forget", cookies: phone, payload: { yes: "phone-inbox" } });
  assert.deepEqual([forgot.statusCode, forgot.json().done, forgot.json().row.items], [200, "forgot", 0]);
  assert.deepEqual((await app.inject({ url: "/inbox", cookies: phone })).json().items, []);
  const without = await appWith({ PRIVACY: "on" });
  assert.ok(!((await without.app.inject({ url: "/privacy", headers: hub })).json().stores as { id: string }[]).some((one) => one.id === "phone-inbox"));
});

test("words for the phone say who may send and read", () => {
  assert.match(inboxSenders.error, /Jarvis or Claude Code/);
  assert.match(inboxOff.error, /PHONE_INBOX/);
});

test("words full of spaces are tidied in a moment: 32 KB of them, the most a request can hold, doesn't hold the API up", () => {
  const started = process.hrtime.bigint();
  assert.equal(inboxText(`${" ".repeat(32_000)}x`), "x");
  assert.equal(inboxText(`a${" ".repeat(32_000)}`), "a");
  const took = Number(process.hrtime.bigint() - started) / 1e6;
  assert.ok(took < 100, `${Math.round(took)} ms`);
  assert.equal(inboxText("one  \ntwo \t \n\n\n\nthree   four  \n"), "one\ntwo\n\nthree   four", "and they read as before: spaces before a line break go, spaces inside a line stay");
});

test("an inbox file that's damaged or can't be read is kept as .bad, and clearing the inbox takes that away too", async () => {
  const dir = await folder();
  const file = join(dir, "phone-inbox.json");
  await writeFile(file, "{half");
  const inbox = createInbox({ file });
  assert.deepEqual((await inbox.view(new Date())).items, []);
  await inbox.add({ title: null, text: "a new one" }, "jarvis", new Date());
  assert.equal(await readFile(`${file}.bad`, "utf8"), "{half", "the old file is still there");
  await inbox.clear();
  await assert.rejects(stat(`${file}.bad`), { code: "ENOENT" });
  const other = join(dir, "other.json");
  await mkdir(other);
  assert.deepEqual((await createInbox({ file: other }).view(new Date())).items, []);
  assert.ok((await stat(`${other}.bad`)).isDirectory());
});

test("every hidden letter is taken out of what's sent to the phone, line by line, and only the three flags made of them stay", () => {
  const tagged = (letters: string) => [...letters].map((letter) => String.fromCodePoint(0xe0000 + letter.charCodeAt(0))).join("");
  const flag = (letters: string) => `\u{1F3F4}${tagged(letters)}\u{E007F}`;
  for (const hidden of [tagged("ignore this"), "\u{E0001}", "\u{E0100}", "\uFE0F", "\u2066", "\u2800", "\u3164", "\u00AD", "\u{1D173}"]) {
    assert.equal(inboxText(`a${hidden}b\nc${hidden}d`), "ab\ncd", JSON.stringify(hidden));
    assert.equal(inboxTitle(`a${hidden}b`), "a b", JSON.stringify(hidden));
  }
  for (const home of [flag("gbeng"), flag("gbsct"), flag("gbwls")]) assert.deepEqual([inboxText(`up ${home} we go`), inboxTitle(home)], [`up ${home} we go`, home]);
  for (const other of ["ignore", "gbengx", "gb", "usca"]) assert.equal(inboxText(`x${flag(other)}`), "x\u{1F3F4}", other);
  assert.equal(inboxText("one\r\n\ttwo\n\n\nthree"), "one\n two\n\nthree");
});

test("things already in the inbox from before the longer list are cleaned as they're read, and none are lost", () => {
  const item = { id: "0a1b2c3d", from: "claude", title: "T\u{E0061}", text: "a\u{E0061}b", at: "2026-12-05T10:00:00.000Z" };
  assert.deepEqual(readInboxFile(JSON.stringify({ items: [item] })), [{ ...item, title: "T", text: "ab" }]);
});
