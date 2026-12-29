import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { createLockdown, lockdownPath } from "../lockdown/lockdown.js";
import { createModes } from "../modes/modes.js";
import { createJarvisLogDesk } from "../privacy/jarvis.js";
import { createPatches, patchesCaps } from "../roadmap/patches.js";
import { askedFull } from "../roadmap/routes.js";
import { londonNow } from "../trains/alerts.js";
import { buildWordsOf, cantDoKeptDays, cantDoMost, cantDoTextMost, createCantDoCopy, readCantDoFile, readSent } from "./cantdo.js";
import { buildGone, buildShape, cantDoForgetting, cantDoGuest, cantDoLocked, cantDoReaders, cantDoSenders, cantDoShape } from "./routes.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123" };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${fewest.JARVIS_API_TOKEN}` };
const phone = { hub_token: fewest.API_TOKEN };
const wall = { authorization: `Bearer ${fewest.WALL_TOKEN}` };
const now = new Date();
const today = londonNow(now).day;
const lastAt = new Date(now.getTime() - 13 * 3_600_000).toISOString();
const asked = "turn the hallway lights down to twenty percent";
const said = "I can't reach the hallway lights from here.";
const line = (words: string, more: Record<string, unknown> = {}) => ({ asked: words, kind: "cant", times: 3, last: lastAt, said, ...more });

async function folder() {
  return mkdtemp(join(tmpdir(), "c-cantdo-"));
}

async function appWith(env: Record<string, string> = {}, options: { guest?: boolean; locked?: boolean } = {}) {
  const config = readConfig({ ...fewest, ...env });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(now);
  if (options.guest === true) await modes.set({ mode: "guest", until: null, by: "phone" }, now);
  const dir = await folder();
  const file = join(dir, "cant-do.json");
  const lockdown = createLockdown({ file: lockdownPath(dir) });
  await lockdown.load();
  if (options.locked === true) await lockdown.lock("phone", now);
  const desk = createJarvisLogDesk();
  const patches = createPatches({ dir: join(dir, "patches") });
  const app = await buildApp({ logger: false, config, modes, lockdown, cantDoFile: file, patches, privacyJarvis: desk });
  return { app, file, dir, desk, patches, modes, lockdown };
}

test("Jarvis sends his list with his token, only the phone's login reads it, and nothing else can do either", async () => {
  const { app, file } = await appWith();
  const sent = await app.inject({ method: "PUT", url: "/cant-do", headers: jarvis, payload: { lines: [line(asked), line("play the radio in the kitchen", { kind: "misheard", times: 1, said: null })] } });
  assert.deepEqual([sent.statusCode, sent.json()], [200, { kept: 2 }]);
  assert.equal((await app.inject({ method: "PUT", url: "/cant-do", headers: hub, payload: { lines: [line(asked)] } })).statusCode, 200, "without his own token he calls as the hub");
  for (const who of [{ cookies: phone }, { headers: wall }]) {
    const refused = await app.inject({ method: "PUT", url: "/cant-do", ...who, payload: { lines: [] } });
    assert.ok([401, 403].includes(refused.statusCode));
    if (refused.statusCode === 403) assert.deepEqual(refused.json(), cantDoSenders);
  }
  await app.inject({ method: "PUT", url: "/cant-do", headers: jarvis, payload: { lines: [line(asked), line("play the radio in the kitchen", { kind: "misheard", times: 1, said: null })] } });
  const read = await app.inject({ url: "/cant-do", cookies: phone });
  assert.equal(read.statusCode, 200);
  assert.equal(read.headers["cache-control"], "no-store");
  assert.deepEqual(read.json().lines, [{ ...line(asked), built: null }, { ...line("play the radio in the kitchen", { kind: "misheard", times: 1, said: null }), built: null }]);
  assert.deepEqual([read.json().keptDays, read.json().most, typeof read.json().sentAt], [cantDoKeptDays, cantDoMost, "string"]);
  for (const headers of [jarvis, hub]) assert.deepEqual((await app.inject({ url: "/cant-do", headers })).json(), cantDoReaders);
  assert.equal((await app.inject({ url: "/cant-do", headers: wall })).statusCode, 401);
  assert.equal((await stat(file)).mode & 0o777, 0o600);
});

test("what Jarvis sends is checked and cleaned: a wrong shape is refused whole, hidden characters go, words are capped, and only the first 30 are kept", () => {
  assert.equal(readSent({ lines: [line(asked)], extra: 1 }), null);
  assert.equal(readSent({ lines: [{ ...line(asked), url: "x" }] }), null);
  assert.equal(readSent({ lines: [line(asked, { kind: "doubted" })] }), null);
  assert.equal(readSent({ lines: [line(asked, { times: 0 })] }), null);
  assert.equal(readSent({ lines: [line(asked, { last: "yesterday" })] }), null);
  assert.equal(readSent({ lines: [line(asked, { said: 4 })] }), null);
  assert.equal(readSent({ lines: [line("x".repeat(cantDoTextMost * 4 + 1))] }), null);
  assert.equal(readSent({ lines: Array.from({ length: 201 }, (_, at) => line(`thing ${at}`)) }), null);
  assert.deepEqual(readSent({ lines: [line("  \u202Eturn\u200B the\n lights   off ")] }), [{ ...line("turn the lights off"), said }]);
  assert.equal(readSent({ lines: [line("y".repeat(400))] })?.[0].asked.length, cantDoTextMost);
  assert.deepEqual(readSent({ lines: [line("\u200B"), line("Turn it off"), line("turn it OFF")] })?.map((one) => one.asked), ["Turn it off"], "an empty line is dropped and a repeat is kept once");
  assert.equal(readSent({ lines: Array.from({ length: 40 }, (_, at) => line(`thing ${at}`)) })?.length, cantDoMost);
});

test("the phone's Build this puts the line on the build list the same way the voice does, marks it, and keeps the mark when Jarvis sends again", async () => {
  const { app, patches } = await appWith();
  await app.inject({ method: "PUT", url: "/cant-do", headers: jarvis, payload: { lines: [line(asked), line("dim the lamp")] } });
  const built = await app.inject({ method: "POST", url: "/cant-do/build", cookies: phone, payload: { asked: asked.toUpperCase() } });
  assert.deepEqual([built.statusCode, built.json()], [201, { added: true, words: asked, built: today }]);
  assert.deepEqual((await patches.view()).asked, [{ on: today, words: asked }]);
  const again = await app.inject({ method: "POST", url: "/cant-do/build", cookies: phone, payload: { asked } });
  assert.deepEqual([again.statusCode, again.json()], [200, { added: false, words: asked, built: today }]);
  assert.equal((await patches.view()).asked.length, 1);
  const byVoice = await app.inject({ method: "POST", url: "/roadmap/asked", headers: jarvis, payload: { words: "dim the lamp" } });
  assert.equal(byVoice.statusCode, 201);
  const phoneToo = await app.inject({ method: "POST", url: "/cant-do/build", cookies: phone, payload: { asked: "dim the lamp" } });
  assert.deepEqual([phoneToo.statusCode, phoneToo.json().added], [200, false], "the voice's and the phone's go on one list, once");
  await app.inject({ method: "PUT", url: "/cant-do", headers: jarvis, payload: { lines: [line(asked, { times: 4 }), line("open the blinds")] } });
  const lines = (await app.inject({ url: "/cant-do", cookies: phone })).json().lines as { asked: string; built: string | null; times: number }[];
  assert.deepEqual(lines.map((one) => [one.asked, one.times, one.built]), [[asked, 4, today], ["open the blinds", 3, null]]);
});

test("Build this is the phone's yes: Jarvis's token, the hub's and the wall's can't press it, and it refuses what isn't on the list", async () => {
  const { app, patches } = await appWith();
  await app.inject({ method: "PUT", url: "/cant-do", headers: jarvis, payload: { lines: [line(asked)] } });
  for (const headers of [jarvis, hub]) assert.deepEqual((await app.inject({ method: "POST", url: "/cant-do/build", headers, payload: { asked } })).json(), cantDoReaders);
  assert.equal((await app.inject({ method: "POST", url: "/cant-do/build", headers: wall, payload: { asked } })).statusCode, 401);
  assert.deepEqual((await patches.view()).asked, []);
  for (const payload of [{}, { asked, more: 1 }, { asked: 4 }, { words: asked }]) assert.deepEqual((await app.inject({ method: "POST", url: "/cant-do/build", cookies: phone, payload })).json(), buildShape);
  const gone = await app.inject({ method: "POST", url: "/cant-do/build", cookies: phone, payload: { asked: "something he never heard" } });
  assert.deepEqual([gone.statusCode, gone.json()], [404, buildGone]);
});

test("a full build list says so, as the voice does, and the line stays unmarked", async () => {
  const { app, patches } = await appWith();
  for (let at = 0; at < patchesCaps.asked; at++) await patches.ask(`idea ${at}`, now);
  await app.inject({ method: "PUT", url: "/cant-do", headers: jarvis, payload: { lines: [line(asked)] } });
  const full = await app.inject({ method: "POST", url: "/cant-do/build", cookies: phone, payload: { asked } });
  assert.deepEqual([full.statusCode, full.json()], [409, askedFull]);
  assert.equal((await app.inject({ url: "/cant-do", cookies: phone })).json().lines[0].built, null);
});

test("a long line is cut to the build list's size at a word, and never halves an emoji", () => {
  assert.equal(buildWordsOf("dim the lamp"), "dim the lamp");
  const long = `${"word ".repeat(40)}end`;
  const cut = buildWordsOf(long) ?? "";
  assert.ok([...cut].length <= patchesCaps.askedWords);
  assert.match(cut, /^word( word)*…$/);
  assert.match(buildWordsOf(`${"word ".repeat(27)}x${"😀".repeat(4)}`) ?? "", /^word( word)*…$/, "one that only its emoji take past the size is cut too, never refused");
  const emoji = buildWordsOf("😀".repeat(200)) ?? "";
  assert.ok([...emoji].length <= patchesCaps.askedWords && emoji.endsWith("…"));
  assert.ok(!/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(emoji));
});

test("in guest mode nothing is shown, taken or built, and the list is still there afterwards", async () => {
  const { app, modes } = await appWith();
  await app.inject({ method: "PUT", url: "/cant-do", headers: jarvis, payload: { lines: [line(asked)] } });
  await modes.set({ mode: "guest", until: null, by: "phone" }, now);
  const read = (await app.inject({ url: "/cant-do", cookies: phone })).json();
  assert.deepEqual([read.lines, read.guest], [[], true]);
  assert.deepEqual((await app.inject({ method: "PUT", url: "/cant-do", headers: jarvis, payload: { lines: [] } })).json(), cantDoGuest);
  assert.deepEqual((await app.inject({ method: "POST", url: "/cant-do/build", cookies: phone, payload: { asked } })).json(), cantDoGuest);
  await modes.set({ mode: "normal", until: null, by: "phone" }, now);
  assert.equal((await app.inject({ url: "/cant-do", cookies: phone })).json().lines.length, 1);
});

test("while the hub's locked down the phone sees nothing and can't build, and the list is back after", async () => {
  const { app } = await appWith({ LOCKDOWN: "on" });
  await app.inject({ method: "PUT", url: "/cant-do", headers: jarvis, payload: { lines: [line(asked)] } });
  const locked = await appWith({ LOCKDOWN: "on" }, { locked: true });
  await locked.app.inject({ method: "PUT", url: "/cant-do", headers: jarvis, payload: { lines: [line(asked)] } });
  const read = (await locked.app.inject({ url: "/cant-do", cookies: phone })).json();
  assert.deepEqual([read.lines, read.locked], [[], true]);
  const built = await locked.app.inject({ method: "POST", url: "/cant-do/build", cookies: phone, payload: { asked } });
  assert.deepEqual([built.statusCode, built.json()], [423, cantDoLocked]);
  assert.equal(JSON.parse(await readFile(locked.file, "utf8")).lines.length, 1, "hidden, not thrown away: only Phil's Forget does that");
  assert.equal((await app.inject({ url: "/cant-do", cookies: phone })).json().lines.length, 1);
});

test("Forget on the privacy page clears the hub's copy at once and asks Jarvis to forget his, and nothing he sends is taken until he has", async () => {
  const { app, file, desk } = await appWith({ PRIVACY: "on", PRIVACY_FORGET: "on" });
  await app.inject({ method: "PUT", url: "/cant-do", headers: jarvis, payload: { lines: [line(asked)] } });
  const row = (await app.inject({ url: "/privacy", cookies: phone })).json().stores.find((one: { id: string }) => one.id === "phone-cant-do");
  assert.deepEqual([row.place, row.items, row.unit, row.forget], ["disk", 1, "lines", "yes"]);
  assert.ok(!JSON.stringify(row).includes("hallway"), "the privacy page counts, never shows the words");
  const forgot = await app.inject({ method: "POST", url: "/privacy/phone-cant-do/forget", cookies: phone, payload: { yes: "phone-cant-do" } });
  assert.deepEqual([forgot.statusCode, forgot.json().done], [200, "asked"]);
  assert.equal(desk.asked("cant-do"), true);
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")).lines, []);
  assert.ok(!(await readFile(file, "utf8")).includes("hallway"));
  const resent = await app.inject({ method: "PUT", url: "/cant-do", headers: jarvis, payload: { lines: [line(asked)] } });
  assert.deepEqual([resent.statusCode, resent.json()], [409, cantDoForgetting]);
  assert.equal((await app.inject({ url: "/cant-do", cookies: phone })).json().forgetting, true);
  await app.inject({ method: "POST", url: "/privacy/jarvis", headers: jarvis, payload: { answers: null, lookUps: null, cantDo: { lines: 0, bytes: 0, oldest: null }, forgot: ["cant-do"] } });
  assert.equal((await app.inject({ method: "PUT", url: "/cant-do", headers: jarvis, payload: { lines: [] } })).statusCode, 200, "once he's forgotten, his empty list is taken");
});

test("forgetting Jarvis's own can't-do list on the privacy page clears the phone's copy too", async () => {
  const { app, file } = await appWith({ PRIVACY: "on", PRIVACY_FORGET: "on" });
  await app.inject({ method: "PUT", url: "/cant-do", headers: jarvis, payload: { lines: [line(asked)] } });
  await app.inject({ method: "POST", url: "/privacy/jarvis", headers: jarvis, payload: { answers: null, lookUps: null, cantDo: { lines: 1, bytes: 90, oldest: null }, forgot: [] } });
  const forgot = await app.inject({ method: "POST", url: "/privacy/jarvis-cant-do/forget", cookies: phone, payload: { yes: "jarvis-cant-do" } });
  assert.equal(forgot.statusCode, 200);
  assert.deepEqual((await app.inject({ url: "/cant-do", cookies: phone })).json().lines, []);
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")).lines, []);
});

test("a copy that's the wrong shape is set aside as .bad, the list starts empty, and the log holds counts only", async () => {
  const file = join(await folder(), "cant-do.json");
  await writeFile(file, JSON.stringify({ sentAt: null, lines: [{ ...line(asked), built: "yesterday" }] }));
  const notes: Record<string, unknown>[] = [];
  const copy = createCantDoCopy({ file, note: (facts) => void notes.push(facts) });
  assert.deepEqual((await copy.view(now)).lines, []);
  assert.ok((await readFile(`${file}.bad`, "utf8")).includes("hallway"));
  await copy.replace([{ asked, kind: "cant", times: 1, last: now.toISOString(), said }], now);
  assert.ok(!JSON.stringify(notes).includes("hallway"));
  assert.deepEqual(notes.at(-1), { event: "sent", lines: 1, built: 0 });
  assert.equal(readCantDoFile(await readFile(file, "utf8"))?.lines.length, 1);
  assert.equal((await copy.view(new Date(now.getTime() + (cantDoKeptDays + 1) * 86_400_000))).lines.length, 0, "a line older than 30 days isn't shown");
  await copy.clear();
  await assert.rejects(stat(`${file}.bad`));
});

test("the cant-do copy refuses a list it can't send to Jarvis's shape", async () => {
  const { app } = await appWith();
  for (const payload of [{}, { lines: "x" }, { lines: [line(asked, { kind: "doubted" })] }]) assert.deepEqual((await app.inject({ method: "PUT", url: "/cant-do", headers: jarvis, payload })).json(), cantDoShape);
});
