import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash, createHmac } from "node:crypto";
import { mkdir, mkdtemp, readdir, readFile, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { badStoreMessage, browserWords, createLoginSessions, deviceWords, fingerprintLabel, labelFor, mostSessions, readSessions, readStore, saveAtomically, tokenChangedMessage, tokenFingerprint, seenWriteMs, sessionKey, sessionLifeMs, SessionsNotSaved, type Save, type SessionFacts } from "./sessions.js";

const day = 24 * 60 * 60 * 1000;
const start = Date.parse("2026-11-28T12:00:00.000Z");

async function folder() {
  return mkdtemp(join(tmpdir(), "hub-sessions-"));
}

async function setUp(clock = { at: start }) {
  const dir = await folder();
  const file = join(dir, "sessions.json");
  const logs: { facts: SessionFacts; message: string }[] = [];
  const disk = { failing: false, writes: 0 };
  const save: Save = async (to, text) => {
    disk.writes++;
    if (disk.failing) throw new Error("disk full");
    await saveAtomically(to, text);
  };
  const store = createLoginSessions({ file, now: () => clock.at, log: (facts, message) => logs.push({ facts, message }), save });
  return { dir, file, logs, store, clock, disk };
}

const agents: [string, string][] = [
  ["Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36", "Android phone \u00b7 Chrome"],
  ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1", "iPhone \u00b7 Safari"],
  ["Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1", "iPad \u00b7 Chrome"],
  ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0", "Windows PC \u00b7 Edge"],
  ["Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0", "Windows PC \u00b7 Firefox"],
  ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15", "Mac \u00b7 Safari"],
  ["Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36", "Linux PC \u00b7 Chrome"],
  ["Mozilla/5.0 (Linux; Android 14; SAMSUNG SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36", "Android phone \u00b7 Samsung Internet"],
  ["Mozilla/5.0 (Windows NT 10.0; Win64; x64; Xbox; Xbox One) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0", "Xbox \u00b7 Edge"],
  ["Mozilla/5.0 (Linux; Android 12; BRAVIA 4K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36", "TV \u00b7 Chrome"],
  ["Mozilla/5.0 (Linux; Android 12; Chromecast Build/STTE.230319.008.R1; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/119.0.6045.193 Safari/537.36", "TV \u00b7 Chrome"],
  ["Mozilla/5.0 (Linux; Android 11; X96Q Build/RP1A.200720.011; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.6099.230 Safari/537.36", "TV \u00b7 Chrome"],
  ["Mozilla/5.0 (Linux; Android 11; X96Q Build/RP1A.200720.011; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.6099.230 Safari/537.36 Fully/1.55.3", "TV \u00b7 Fully Kiosk"],
  ["Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A.240805.005; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.39 Mobile Safari/537.36", "Android phone \u00b7 Chrome"],
  ["Mozilla/5.0 (Linux; Android 16; Pixel 7 Build/BP2A.250605.031; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36 HomeHubApp/1", "Android phone \u00b7 Home Hub app"],
  ["Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36", "Tablet \u00b7 Chrome"],
  ["curl/8.5.0", "Unknown device \u00b7 Other browser"],
  ["", "Unknown device \u00b7 Other browser"],
];

test("a session's label is fixed words picked from the User-Agent, never any of its own text", () => {
  for (const [agent, label] of agents) assert.equal(labelFor(agent), label, agent);
  assert.equal(labelFor(undefined), "Unknown device \u00b7 Other browser");
  const sneaky = labelFor("Mozilla/5.0 (Hub-Owner-Phil-SECRET) <script>alert(1)</script> " + "A".repeat(10_000));
  assert.equal(sneaky, "Unknown device \u00b7 Other browser");
  const [device, browser] = labelFor(agents[0][0]).split(" \u00b7 ");
  assert.ok((deviceWords as readonly string[]).includes(device));
  assert.ok((browserWords as readonly string[]).includes(browser));
});

test("a tablet is called a tablet, a Fire tablet by its model or by Silk hiding Android, and a TV stays a TV", () => {
  const like = "AppleWebKit/537.36 (KHTML, like Gecko)";
  const said: [string, string][] = [
    [`Mozilla/5.0 (Linux; Android 11; KFABCD) ${like} Silk/140.1.1 like Chrome/140.0.0.0 Safari/537.36`, "Fire tablet \u00b7 Silk"],
    [`Mozilla/5.0 (Linux; Android 11; KFABCD Build/RS8101.1849N) ${like} Silk/140.1.1 like Chrome/140.0.0.0 Mobile Safari/537.36`, "Fire tablet \u00b7 Silk"],
    [`Mozilla/5.0 (X11; Linux x86_64) ${like} Silk/140.1.1 like Chrome/140.0.0.0 Safari/537.36`, "Fire tablet \u00b7 Silk"],
    [`Mozilla/5.0 (Linux; Android 11; KFABCD Build/RS8101.1849N; wv) ${like} Version/4.0 Chrome/140.0.0.0 Safari/537.36`, "Fire tablet \u00b7 Chrome"],
    ["Mozilla/5.0 (Android 11; Tablet; rv:140.0) Gecko/140.0 Firefox/140.0", "Tablet \u00b7 Firefox"],
    [`Mozilla/5.0 (Linux; Android 16; SM-X710 Build/BP2A.250605.031; wv) ${like} Version/4.0 Chrome/140.0.0.0 Safari/537.36 HomeHubApp/1`, "Tablet \u00b7 Home Hub app"],
    [`Mozilla/5.0 (Linux; Android 9; AFTMM Build/PS7233; wv) ${like} Version/4.0 Chrome/120.0.0.0 Mobile Safari/537.36`, "TV \u00b7 Chrome"],
    [`Mozilla/5.0 (Linux; Android 11; AFTKA) ${like} Silk/140.1.1 like Chrome/140.0.0.0 Safari/537.36`, "TV \u00b7 Silk"],
    [`Mozilla/5.0 (Linux; Android 12; Android TV) ${like} Chrome/120.0.0.0 Safari/537.36`, "TV \u00b7 Chrome"],
  ];
  for (const [agent, label] of said) assert.equal(labelFor(agent), label, agent);
});

test("the logins file is read back with a Fire tablet's login in it", async () => {
  const { file, store } = await setUp();
  await store.create("Mozilla/5.0 (Linux; Android 11; KFABCD) AppleWebKit/537.36 (KHTML, like Gecko) Silk/140.1.1 like Chrome/140.0.0.0 Safari/537.36");
  assert.deepEqual(readSessions(await readFile(file, "utf8"))?.map((one) => one.label), ["Fire tablet \u00b7 Silk"]);
});

test("a device's label reads only the first 512 characters of its User-Agent", () => {
  assert.equal(labelFor(`${"x".repeat(508)}Xbox Firefox/130.0`), "Xbox · Other browser", "the device's word ends at character 512 and is read; the browser's comes after and isn't");
  assert.equal(labelFor(`${"x".repeat(512)} Xbox Firefox/130.0`), labelFor("x".repeat(512)));
  assert.equal(labelFor(`${"x".repeat(400)} Xbox Firefox/130.0`), "Xbox · Firefox", "the same words inside the first 512 are both read");
});

test("a login gives 32 random bytes as base64url, and the file keeps only its SHA-256, the label and the times, at mode 600", async () => {
  const { file, store } = await setUp();
  const cookie = await store.create(agents[0][0]);
  assert.match(cookie, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(Buffer.from(cookie, "base64url").length, 32);
  const text = await readFile(file, "utf8");
  assert.equal(text.includes(cookie), false);
  assert.equal(text.includes("Pixel"), false);
  assert.deepEqual(JSON.parse(text), { version: 1, sessions: [{ key: sessionKey(cookie), label: "Android phone \u00b7 Chrome", createdAt: "2026-11-28T12:00:00.000Z", lastSeenAt: "2026-11-28T12:00:00.000Z" }] });
  assert.match(sessionKey(cookie), /^[0-9a-f]{64}$/);
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  assert.notEqual(await store.create(undefined), cookie);
});

test("the file is mode 600 even when a left-over temporary file was more open, and no temporary file is left", async () => {
  const { dir, file, store } = await setUp();
  await writeFile(`${file}.saving`, "left over", { mode: 0o644 });
  await store.create(undefined);
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  assert.deepEqual((await readdir(dir)).sort(), ["sessions.json", "sessions.json.saving"]);
});

test("a link at the old fixed temporary name isn't followed: what it points at is never written", async () => {
  const { dir, file, store } = await setUp();
  const target = join(dir, "elsewhere.txt");
  await writeFile(target, "untouched", { mode: 0o644 });
  await symlink(target, `${file}.saving`);
  await store.create(undefined);
  await store.create(undefined);
  assert.equal(await readFile(target, "utf8"), "untouched");
  assert.equal((await stat(target)).mode & 0o777, 0o644);
  assert.equal(JSON.parse(await readFile(file, "utf8")).sessions.length, 2);
});

test("the temporary file has a random name, is made fresh with mode 600, and is removed when saving fails", async () => {
  const dir = await folder();
  const file = join(dir, "sessions.json");
  await mkdir(file);
  await writeFile(join(file, "in-the-way"), "x");
  await assert.rejects(saveAtomically(file, "{}"));
  assert.deepEqual((await readdir(dir)).sort(), ["sessions.json"], "no temporary file is left behind");
  const names: string[] = [];
  for (let i = 0; i < 2; i++) {
    const other = await folder();
    await saveAtomically(join(other, "sessions.json"), "{}");
    names.push(...(await readdir(other)));
    assert.equal((await stat(join(other, "sessions.json"))).mode & 0o777, 0o600);
  }
  assert.deepEqual(names, ["sessions.json", "sessions.json"]);
});

test("a live session's cookie gives its key; an unknown, malformed or empty one gives nothing", async () => {
  const { store } = await setUp();
  const cookie = await store.create(undefined);
  assert.equal(await store.keyOf(cookie), sessionKey(cookie));
  for (const other of [undefined, "", "x", `${cookie}x`, cookie.slice(1), "A".repeat(43), sessionKey(cookie), `${cookie.slice(0, 42)}=`]) assert.equal(await store.keyOf(other), null, String(other));
});

test("sessions come back after a restart from the file", async () => {
  const { file, store } = await setUp();
  const cookie = await store.create(agents[1][0]);
  const again = createLoginSessions({ file, now: () => start + 1000 });
  assert.equal(await again.keyOf(cookie), sessionKey(cookie));
  assert.deepEqual((await again.list(null)).map((one) => one.label), ["iPhone \u00b7 Safari"]);
});

test("a session unseen for 60 days is expired and dropped, in memory and when read from the file", async () => {
  const { file, store, clock, logs } = await setUp();
  const cookie = await store.create(undefined);
  clock.at = start + sessionLifeMs;
  assert.equal(await store.keyOf(cookie), sessionKey(cookie), "exactly 60 days is still live");
  clock.at += sessionLifeMs + 1;
  assert.equal(await store.keyOf(cookie), null);
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")).sessions, []);
  assert.ok(logs.some((one) => one.facts.event === "expired" && one.facts.count === 1));
  const second = await setUp({ at: start });
  const kept = await second.store.create(undefined);
  const later = createLoginSessions({ file: second.file, now: () => start + sessionLifeMs + 1 });
  assert.equal(await later.keyOf(kept), null);
  assert.deepEqual(await later.list(null), []);
});

test("using a session moves its last-seen time in memory, written at most once every 5 minutes", async () => {
  const { file, store, clock } = await setUp();
  const cookie = await store.create(undefined);
  const savedSeen = async () => JSON.parse(await readFile(file, "utf8")).sessions[0].lastSeenAt;
  clock.at = start + seenWriteMs - 1;
  await store.keyOf(cookie);
  await new Promise((done) => setTimeout(done, 20));
  assert.equal(await savedSeen(), "2026-11-28T12:00:00.000Z");
  assert.equal((await store.list(null))[0].lastSeenAt, new Date(start + seenWriteMs - 1).toISOString());
  clock.at = start + seenWriteMs;
  await store.keyOf(cookie);
  const wanted = new Date(start + seenWriteMs).toISOString();
  for (const until = Date.now() + 10_000; Date.now() < until && (await savedSeen().catch(() => null)) !== wanted; ) await new Promise((done) => setTimeout(done, 5));
  assert.equal(await savedSeen(), wanted);
  clock.at = start + seenWriteMs + 60_000;
  await store.keyOf(cookie);
  await new Promise((done) => setTimeout(done, 20));
  assert.equal(await savedSeen(), new Date(start + seenWriteMs).toISOString());
});

test("the 21st login drops the least recently seen", async () => {
  const { store, clock, logs } = await setUp();
  const cookies: string[] = [];
  for (let i = 0; i < mostSessions; i++) {
    clock.at = start + i * 1000;
    cookies.push(await store.create(undefined));
  }
  clock.at = start + 100_000;
  await store.keyOf(cookies[0]);
  clock.at = start + 200_000;
  const newest = await store.create(undefined);
  assert.equal((await store.list(null)).length, mostSessions);
  assert.equal(await store.keyOf(cookies[1]), null, "the least recently seen went");
  assert.notEqual(await store.keyOf(cookies[0]), null, "the oldest one stays, since it was seen");
  assert.notEqual(await store.keyOf(newest), null);
  assert.ok(logs.some((one) => one.facts.event === "evicted" && one.facts.count === 1));
});

test("a missing file is an empty store and logs nothing", async () => {
  const { store, logs } = await setUp();
  assert.deepEqual(await store.list(null), []);
  assert.deepEqual(logs, []);
});

const good = { key: "a".repeat(64), label: "Mac \u00b7 Safari", createdAt: "2026-11-28T10:00:00.000Z", lastSeenAt: "2026-11-28T11:00:00.000Z" };
const badFiles: [string, unknown][] = [
  ["not JSON", "{"],
  ["an array", []],
  ["another version", { version: 2, sessions: [good] }],
  ["no version", { sessions: [good] }],
  ["sessions not a list", { version: 1, sessions: {} }],
  ["a short key", { version: 1, sessions: [{ ...good, key: "a".repeat(63) }] }],
  ["an upper-case key", { version: 1, sessions: [{ ...good, key: "A".repeat(64) }] }],
  ["a key that's not a string", { version: 1, sessions: [{ ...good, key: 1 }] }],
  ["a label not from the words", { version: 1, sessions: [{ ...good, label: "Phil's phone" }] }],
  ["half a label", { version: 1, sessions: [{ ...good, label: "Mac" }] }],
  ["a date that doesn't parse", { version: 1, sessions: [{ ...good, createdAt: "yesterday" }] }],
  ["a missing date", { version: 1, sessions: [{ ...good, lastSeenAt: undefined }] }],
  ["the same key twice", { version: 1, sessions: [good, good] }],
  ["an entry that's not an object", { version: 1, sessions: ["x"] }],
  ["more than 20", { version: 1, sessions: Array.from({ length: 21 }, (_, i) => ({ ...good, key: i.toString(16).padStart(64, "0") })) }],
];

for (const [label, content] of badFiles) {
  test(`a file with ${label} is treated as empty, fail closed, and logged once with a fixed message`, async () => {
    const { file, store, logs } = await setUp();
    await writeFile(file, typeof content === "string" ? content : JSON.stringify(content));
    assert.deepEqual(await store.list(null), []);
    assert.equal(await store.keyOf("A".repeat(43)), null);
    await store.list(null);
    assert.deepEqual(logs, [{ facts: { event: "bad store", count: 0 }, message: badStoreMessage }]);
  });
}

test("a good file reads, and a session from it is found by its key only", async () => {
  assert.equal(readSessions(JSON.stringify({ version: 1, sessions: [good] }))?.length, 1);
  assert.equal(readSessions(JSON.stringify({ version: 1, sessions: [] }))?.length, 0);
});

test("the token's fingerprint is an HMAC keyed with the token over a fixed label, never the token or a plain hash of it", () => {
  const token = "test-token-0123456789abcdef0123456789";
  assert.equal(fingerprintLabel, "home-hub login sessions v1");
  assert.equal(tokenFingerprint(token), createHmac("sha256", token).update(fingerprintLabel).digest("hex"));
  assert.notEqual(tokenFingerprint(token), createHash("sha256").update(token).digest("hex"));
  assert.notEqual(tokenFingerprint(token), tokenFingerprint(`${token}x`));
  assert.match(tokenFingerprint(token), /^[0-9a-f]{64}$/);
});

test("the file's reader takes the token's fingerprint, and refuses one that isn't 64 hex characters", () => {
  const print = tokenFingerprint("test-token-0123456789abcdef0123456789");
  assert.deepEqual(readStore(JSON.stringify({ version: 1, token: print, sessions: [good] }))?.fingerprint, print);
  assert.equal(readStore(JSON.stringify({ version: 1, token: print, sessions: [good] }))?.entries.length, 1);
  assert.equal(readStore(JSON.stringify({ version: 1, sessions: [good] }))?.fingerprint, null);
  assert.equal(readSessions(JSON.stringify({ version: 1, token: print, sessions: [good] }))?.length, 1);
  for (const bad of ["", "x", print.slice(1), `${print}0`, print.toUpperCase(), 7, null, [print], { print }]) {
    assert.equal(readStore(JSON.stringify({ version: 1, token: bad, sessions: [good] })), null, JSON.stringify(bad));
    assert.equal(readSessions(JSON.stringify({ version: 1, token: bad, sessions: [good] })), null, JSON.stringify(bad));
  }
});

test("a store given the hub's token drops every session when the file's fingerprint differs or is missing, saves the empty file at mode 600 and logs a count only", async () => {
  const dir = await folder();
  const file = join(dir, "sessions.json");
  const logs: { facts: SessionFacts; message: string }[] = [];
  const log = (facts: SessionFacts, message: string) => void logs.push({ facts, message });
  const tokens = ["first-token-0123456789abcdef0123456789", "second-token-0123456789abcdef012345678"];
  const first = createLoginSessions({ file, now: () => start, log, token: tokens[0] });
  const one = await first.create(agents[0][0]);
  const two = await first.create(agents[1][0]);
  assert.equal(JSON.parse(await readFile(file, "utf8")).token, tokenFingerprint(tokens[0]));
  logs.length = 0;

  const same = createLoginSessions({ file, now: () => start, log, token: tokens[0] });
  assert.equal((await same.list(null)).length, 2);
  assert.equal(logs.length, 0);

  const changed = createLoginSessions({ file, now: () => start, log, token: tokens[1] });
  assert.equal(await changed.keyOf(one), null);
  assert.equal(await changed.live(two), false);
  assert.deepEqual(await changed.list(null), []);
  assert.deepEqual(logs, [{ facts: { event: "token changed", count: 2 }, message: tokenChangedMessage }]);
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { version: 1, token: tokenFingerprint(tokens[1]), sessions: [] });
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  assert.deepEqual((await readdir(dir)).sort(), ["sessions.json"]);

  await writeFile(file, JSON.stringify({ version: 1, sessions: [good] }));
  logs.length = 0;
  const old = createLoginSessions({ file, now: () => Date.parse(good.lastSeenAt), log, token: tokens[1] });
  assert.deepEqual(await old.list(null), []);
  assert.deepEqual(logs.map((entry) => entry.facts), [{ event: "token changed", count: 1 }]);
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { version: 1, token: tokenFingerprint(tokens[1]), sessions: [] });

  await writeFile(file, JSON.stringify({ version: 1, sessions: [] }));
  logs.length = 0;
  const empty = createLoginSessions({ file, now: () => start, log, token: tokens[1] });
  assert.deepEqual(await empty.list(null), []);
  assert.equal(logs.length, 0, "an empty file from before has nothing to drop, so nothing is logged");
  assert.equal(JSON.parse(await readFile(file, "utf8")).token, tokenFingerprint(tokens[1]));
});

test("when the emptied file can't be saved after a change of token, the old sessions are still refused, then and after the next start", async () => {
  const dir = await folder();
  const file = join(dir, "sessions.json");
  const first = createLoginSessions({ file, now: () => start, token: "first-token-0123456789abcdef0123456789" });
  const one = await first.create(agents[0][0]);
  const failing: Save = async () => {
    throw new Error("disk full");
  };
  const changed = createLoginSessions({ file, now: () => start, token: "second-token-0123456789abcdef012345678", save: failing });
  assert.equal(await changed.keyOf(one), null);
  assert.equal(JSON.parse(await readFile(file, "utf8")).sessions.length, 1, "the file couldn't be emptied");
  const next = createLoginSessions({ file, now: () => start, token: "second-token-0123456789abcdef012345678" });
  assert.equal(await next.keyOf(one), null);
  assert.equal(JSON.parse(await readFile(file, "utf8")).sessions.length, 0);
});

test("a store given no token keeps the file as it always was: no fingerprint written, none checked", async () => {
  const { file, store } = await setUp();
  const one = await store.create(agents[0][0]);
  assert.deepEqual(Object.keys(JSON.parse(await readFile(file, "utf8"))), ["version", "sessions"]);
  await writeFile(file, JSON.stringify({ ...JSON.parse(await readFile(file, "utf8")), token: tokenFingerprint("some-other-token-0123456789abcdef0123") }));
  const again = createLoginSessions({ file, now: () => start });
  assert.notEqual(await again.keyOf(one), null);
});

test("a file that can't be read is treated as empty and logged, and a login then can't be saved", async () => {
  const dir = await folder();
  const file = join(dir, "sessions.json");
  await mkdir(file);
  const logs: SessionFacts[] = [];
  const store = createLoginSessions({ file, now: () => start, log: (facts) => logs.push(facts) });
  assert.deepEqual(await store.list(null), []);
  assert.deepEqual(logs, [{ event: "bad store", count: 0 }]);
  await assert.rejects(store.create(undefined), SessionsNotSaved);
  assert.deepEqual(await store.list(null), [], "a login that wasn't saved isn't kept either");
});

test("a login that can't be saved is refused and keeps nothing, and the sessions it would have pushed out stay", async () => {
  const { file, store, clock, disk } = await setUp();
  for (let i = 0; i < mostSessions; i++) {
    clock.at = start + i;
    await store.create(undefined);
  }
  const before = await store.list(null);
  disk.failing = true;
  await assert.rejects(store.create(undefined), SessionsNotSaved);
  assert.deepEqual(await store.list(null), before);
  const broken = createLoginSessions({ file: join(file, "..", "missing-folder", "sessions.json"), now: () => start });
  await assert.rejects(broken.create(undefined), SessionsNotSaved);
  assert.deepEqual(await broken.list(null), []);
});

test("list shows handles, labels and times, newest seen first, marking the current one; never a key or cookie", async () => {
  const { store, clock } = await setUp();
  const first = await store.create(agents[0][0]);
  clock.at = start + 1000;
  const second = await store.create(agents[5][0]);
  clock.at = start + 2000;
  await store.keyOf(first);
  const listed = await store.list(sessionKey(second));
  assert.deepEqual(listed, [
    { id: sessionKey(first).slice(0, 12), label: "Android phone \u00b7 Chrome", createdAt: "2026-11-28T12:00:00.000Z", lastSeenAt: "2026-11-28T12:00:02.000Z", current: false },
    { id: sessionKey(second).slice(0, 12), label: "Mac \u00b7 Safari", createdAt: "2026-11-28T12:00:01.000Z", lastSeenAt: "2026-11-28T12:00:01.000Z", current: true },
  ]);
  const text = JSON.stringify(listed);
  for (const secret of [first, second, sessionKey(first), sessionKey(second)]) assert.equal(text.includes(secret), false);
});

test("remove takes a 12-hex handle: removed, unknown, or ambiguous when two keys share it", async () => {
  const { file, store } = await setUp();
  const cookie = await store.create(undefined);
  const id = sessionKey(cookie).slice(0, 12);
  assert.deepEqual(await store.remove("0".repeat(12)), { result: "unknown", key: null });
  assert.deepEqual(await store.remove("not-an-id"), { result: "unknown", key: null });
  assert.deepEqual(await store.remove(id), { result: "removed", key: sessionKey(cookie) });
  assert.equal(await store.keyOf(cookie), null);
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")).sessions, []);
  const twins = { version: 1, sessions: [{ ...good, key: `abcdefabcdef${"1".repeat(52)}` }, { ...good, key: `abcdefabcdef${"2".repeat(52)}` }] };
  const other = await setUp();
  await writeFile(other.file, JSON.stringify(twins));
  assert.deepEqual(await other.store.remove("abcdefabcdef"), { result: "ambiguous", key: null });
  assert.equal((await other.store.list(null)).length, 2);
});

test("removeOthers keeps only the current session, or none when there isn't one", async () => {
  const { store } = await setUp();
  const mine = await store.create(undefined);
  await store.create(undefined);
  await store.create(undefined);
  assert.equal(await store.removeOthers(sessionKey(mine)), 2);
  assert.deepEqual((await store.list(null)).map((one) => one.id), [sessionKey(mine).slice(0, 12)]);
  assert.equal(await store.removeOthers(null), 1);
  assert.deepEqual(await store.list(null), []);
});

test("logs hold events, 12-hex handles and counts only, never a cookie or a key", async () => {
  const { store, logs, clock } = await setUp();
  const cookies = [await store.create(agents[0][0]), await store.create(agents[1][0])];
  await store.removeKey(sessionKey(cookies[0]));
  await store.remove(sessionKey(cookies[1]).slice(0, 12));
  const third = await store.create(undefined);
  clock.at += 61 * day;
  await store.keyOf(third);
  const text = JSON.stringify(logs);
  for (const cookie of [...cookies, third]) {
    assert.equal(text.includes(cookie), false);
    assert.equal(text.includes(sessionKey(cookie)), false);
  }
  assert.equal(text.includes("Pixel"), false);
  assert.deepEqual(logs.map((one) => one.facts.event), ["login", "login", "logout", "removed", "login", "expired"]);
  for (const { facts } of logs) {
    assert.deepEqual(Object.keys(facts).filter((name) => !["event", "id", "count"].includes(name)), []);
    if (facts.id !== undefined) assert.match(facts.id, /^[0-9a-f]{12}$/);
  }
});

test("a log-out that can't be saved puts the session back, so it can't come back after a restart while the page says it went", async () => {
  const { file, store, disk } = await setUp();
  const phone = await store.create(undefined);
  const laptop = await store.create(undefined);
  const tablet = await store.create(undefined);
  const saved = await readFile(file, "utf8");
  disk.failing = true;
  await assert.rejects(store.remove(sessionKey(laptop).slice(0, 12)), SessionsNotSaved);
  await assert.rejects(store.removeKey(sessionKey(tablet)), SessionsNotSaved);
  await assert.rejects(store.removeOthers(sessionKey(phone)), SessionsNotSaved);
  await assert.rejects(store.removeOthers(null), SessionsNotSaved);
  for (const cookie of [phone, laptop, tablet]) assert.equal(await store.keyOf(cookie), sessionKey(cookie), "still logged in, as the file says");
  assert.equal((await store.list(null)).length, 3);
  assert.equal(await readFile(file, "utf8"), saved);
  disk.failing = false;
  assert.equal((await store.remove(sessionKey(laptop).slice(0, 12))).result, "removed");
  assert.equal(await store.removeKey(sessionKey(tablet)), true);
  assert.equal(await store.removeOthers(sessionKey(phone)), 0);
  const again = createLoginSessions({ file, now: () => start });
  assert.deepEqual((await again.list(null)).map((one) => one.id), [sessionKey(phone).slice(0, 12)]);
});

test("a log-out that can't be saved logs nothing as logged out", async () => {
  const { store, disk, logs } = await setUp();
  const phone = await store.create(undefined);
  logs.length = 0;
  disk.failing = true;
  await assert.rejects(store.removeKey(sessionKey(phone)));
  await assert.rejects(store.removeOthers(null));
  assert.deepEqual(logs.map((one) => one.facts.event), ["not saved", "not saved"]);
});

test("on a failing disk, last-seen saves are tried at most once every 5 minutes per session, so it logs at most that often", async () => {
  const { store, clock, disk, logs } = await setUp();
  const cookie = await store.create(undefined);
  disk.failing = true;
  logs.length = 0;
  const writesBefore = disk.writes;
  const renewals: boolean[] = [];
  for (let minute = 1; minute <= 20; minute++) {
    for (let i = 0; i < 3; i++) {
      clock.at = start + minute * 60_000 + i;
      renewals.push((await store.check(cookie))?.renew ?? false);
      await new Promise((done) => setImmediate(done));
    }
  }
  await new Promise((done) => setTimeout(done, 20));
  assert.equal(disk.writes - writesBefore, 4, "minutes 5, 10, 15 and 20");
  assert.equal(logs.filter((one) => one.facts.event === "not saved").length, 4);
  assert.equal(renewals.filter(Boolean).length, 4);
  assert.equal(await store.keyOf(cookie), sessionKey(cookie), "the session itself still works");
});

test("check says when a session's last-seen is written, which is when its cookie is renewed", async () => {
  const { store, clock } = await setUp();
  const cookie = await store.create(undefined);
  clock.at = start + seenWriteMs - 1;
  assert.deepEqual(await store.check(cookie), { key: sessionKey(cookie), renew: false });
  clock.at = start + seenWriteMs;
  assert.deepEqual(await store.check(cookie), { key: sessionKey(cookie), renew: true });
  clock.at = start + seenWriteMs + 1;
  assert.deepEqual(await store.check(cookie), { key: sessionKey(cookie), renew: false });
  assert.equal(await store.check("B".repeat(43)), null);
});

test("live says whether a cookie is a live session without moving its last-seen", async () => {
  const { store, clock } = await setUp();
  const cookie = await store.create(undefined);
  clock.at = start + 60_000;
  assert.equal(await store.live(cookie), true);
  assert.equal((await store.list(null))[0].lastSeenAt, new Date(start).toISOString());
  for (const other of [undefined, "", "B".repeat(43), "short"]) assert.equal(await store.live(other), false, String(other));
  clock.at = start + sessionLifeMs + 1;
  assert.equal(await store.live(cookie), false);
});

test("a failed login's undo never leaves more than 20 sessions, even when a place came free meanwhile", async () => {
  const dir = await folder();
  const file = join(dir, "sessions.json");
  const clock = { at: start };
  let hold: { failed: Promise<void>; fail: () => void } | null = null;
  const save: Save = async (to, text) => {
    const held = hold;
    if (held !== null) {
      hold = null;
      await held.failed;
      throw new Error("disk full");
    }
    await saveAtomically(to, text);
  };
  const store = createLoginSessions({ file, now: () => clock.at, save });
  for (let i = 0; i < mostSessions; i++) {
    clock.at = start + i;
    await store.create(undefined);
  }
  const before = new Set((await store.list(null)).map((one) => one.id));
  let fail = () => {};
  hold = { failed: new Promise<void>((done) => (fail = done)), fail };
  clock.at = start + 1000;
  const failing = store.create(undefined);
  await new Promise((done) => setImmediate(done));
  const added = (await store.list(null)).map((one) => one.id).filter((id) => !before.has(id));
  assert.equal(added.length, 1);
  const removing = store.remove(added[0]);
  clock.at = start + 2000;
  const filling = store.create(undefined);
  await new Promise((done) => setImmediate(done));
  assert.equal((await store.list(null)).length, mostSessions, "full again while the first login is still being saved");
  fail();
  await assert.rejects(failing, SessionsNotSaved);
  await removing;
  await filling;
  assert.equal((await store.list(null)).length, mostSessions);
});
