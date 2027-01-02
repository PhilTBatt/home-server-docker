import assert from "node:assert/strict";
import { mkdtemp, readFile, readlink, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import Fastify from "fastify";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { askedWords, createPatches, noPatches, patchesCaps, readAsked, readRuns, readSubjects, readWaiting, runResults, waitingWhys } from "./patches.js";
import { askedByJarvis, askedFull, askedNone, askedNotSaved, askedShape, roadmapGuest, roadmapRoutes, waitingLocked, waitingReaders } from "./routes.js";

const tip = (letter: string) => letter.repeat(40);
const ran = (over: Record<string, unknown>) => JSON.stringify({ at: "2026-12-18T14:00:00Z", did: "apply", result: "ok", first: 516, last: 518, tip: tip("a"), ...over });

test("what's waiting is read from the list the patch script left, and anything odd in it is left out", () => {
  const good = { at: "2026-12-18T14:00:00Z", next: 519, waiting: [{ name: "heating", patches: 2, why: "clashes" }, { name: "lights", patches: 1, why: "ready" }] };
  assert.deepEqual(readWaiting(JSON.stringify(good)), { seenAt: good.at, next: 519, waiting: good.waiting });
  const odd = { ...good, next: "519", waiting: [{ name: "Not A Name", patches: 2, why: "ready" }, { name: "ok", patches: 0, why: "ready" }, { name: "ok", patches: 1, why: "because I said so" }, null, { name: "fine", patches: 1, why: "fails a test" }] };
  assert.deepEqual(readWaiting(JSON.stringify(odd)), { seenAt: good.at, next: null, waiting: [{ name: "fine", patches: 1, why: "fails a test" }] });
  for (const text of ["", "{", "[]", "{}", JSON.stringify({ ...good, at: "yesterday" }), JSON.stringify({ ...good, waiting: {} })]) assert.deepEqual(readWaiting(text), { seenAt: null, next: null, waiting: [] }, text);
  assert.equal(readWaiting(JSON.stringify({ ...good, waiting: Array.from({ length: 50 }, (_one, at) => ({ name: `b${at}`, patches: 1, why: "ready" })) })).waiting.length, patchesCaps.waiting);
});

test("what went in comes from the script's log, newest first with each batch's name, without a run that was undone or put back", () => {
  const numbers = "one-patch\tpatch\t506\nhighs\tbatch\t506\nrest\tbatch\t516\nlate\tbatch\t518\nafter\tbatch\t519\n";
  const log = [ran({ first: 506, last: 515, tip: tip("b"), at: "2026-12-18T13:30:00Z" }), ran({}), ran({ first: 519, last: 519, tip: tip("c") }), JSON.stringify({ at: "2026-12-18T15:00:00Z", did: "undo", result: "ok", tip: tip("c") }), JSON.stringify({ at: "2026-12-18T15:01:00Z", did: "note", words: "fine" })].join("\n");
  assert.deepEqual(readRuns(log, numbers), {
    went: [
      { name: "rest", others: 1, first: 516, last: 518, at: "2026-12-18T14:00:00Z" },
      { name: "highs", others: 0, first: 506, last: 515, at: "2026-12-18T13:30:00Z" },
    ],
    trouble: null,
  });
  assert.deepEqual(readRuns(`${ran({})}\n${ran({ result: "tests failed", first: undefined, last: undefined, at: "2026-12-18T16:00:00Z" })}`, "").trouble, { result: "tests failed", at: "2026-12-18T16:00:00Z" }, "the last run stopping is said");
  assert.equal(readRuns(`${ran({ result: "put back" })}\n${ran({})}`, "").trouble, null, "until one goes in");
  assert.deepEqual(readRuns(ran({ result: "put back" }), "").went, []);
  assert.deepEqual(readRuns(ran({ steps: { "api-tests": 361, push: 4 } }), ""), readRuns(ran({}), ""), "each step's time in the line changes nothing here");
  assert.equal(readRuns(ran({ result: "jarvis" }), "").went.length, 1, "in, though Jarvis didn't restart");
  assert.deepEqual(readRuns(`not json\n${ran({ result: "made up" })}\n${ran({ first: "516" })}\n${ran({ tip: "x" })}\n${ran({ at: "then" })}`, "x\tbatch\tnine"), { went: [], trouble: null });
  assert.equal(readRuns(Array.from({ length: 30 }, (_one, at) => ran({ first: at + 1, last: at + 1 })).join("\n"), "").went.length, patchesCaps.inShown);
});

test("what was asked for is one plain line each with its day, cleaned on the way in and on the way out", () => {
  assert.deepEqual(readAsked("2026-12-18 a light for the desk\nnot a line\n2026-12-19 \u200b\n2026-12-19 bin\u202e day\n"), [
    { on: "2026-12-18", words: "a light for the desk" },
    { on: "2026-12-19", words: "bin day" },
  ]);
  assert.equal(askedWords("  a  light\nfor the desk "), "a light for the desk");
  for (const bad of ["", " \u200b ", 5, null, "x".repeat(patchesCaps.askedWords + 1), "y".repeat(5000)]) assert.equal(askedWords(bad), null);
  assert.equal(askedWords("x".repeat(patchesCaps.askedWords))?.length, patchesCaps.askedWords);
  for (const long of [`${"x".repeat(patchesCaps.askedWords)} and the rest of it`, `${"x".repeat(patchesCaps.askedWords - 1)}\u{1f996} and the rest of it`]) assert.equal(askedWords(long), null, "never cut short and taken");
});

test("asking keeps it in a file only he can read, once, up to the most, and the last can be taken back", async () => {
  const dir = join(await mkdtemp(join(tmpdir(), "patches-")), "patches");
  const patches = createPatches({ dir });
  const now = new Date("2026-12-18T23:30:00Z");
  assert.deepEqual(await patches.view(), noPatches, "no folder yet is nothing waiting, not a failure");
  assert.deepEqual(await patches.ask("A light for the desk", now), { added: true, asked: { on: "2026-12-18", words: "A light for the desk" } });
  assert.deepEqual(await patches.ask("a light for the DESK", now), { added: false, why: "already" });
  await Promise.all([patches.ask("second", now), patches.ask("third", now)]);
  assert.equal(await readFile(join(dir, "asked.txt"), "utf8"), "2026-12-18 A light for the desk\n2026-12-18 second\n2026-12-18 third\n", "two at once both land");
  assert.equal((await stat(join(dir, "asked.txt"))).mode & 0o777, 0o600);
  assert.deepEqual(await patches.unask(), { on: "2026-12-18", words: "third" });
  assert.deepEqual((await patches.view()).asked.map((one) => one.words), ["A light for the desk", "second"]);
  for (let at = 2; at < patchesCaps.asked; at++) await patches.ask(`thing ${at}`, now);
  assert.deepEqual(await patches.ask("one too many", now), { added: false, why: "full" });
  await writeFile(join(dir, "waiting.json"), JSON.stringify({ at: "2026-12-18T14:00:00Z", next: 9, waiting: [] }));
  const real = join(await mkdtemp(join(tmpdir(), "patches-")), "log.jsonl");
  await writeFile(real, '{"at":"2026-12-18T14:10:00Z","did":"apply","result":"tests failed"}\n');
  await symlink(real, join(dir, "log.jsonl"));
  assert.deepEqual([(await patches.view()).next, (await patches.view()).trouble], [9, null], "a link in the folder isn't followed");
});

test("a file that can't be read is never written over, so what was asked for isn't lost", async () => {
  const dir = await mkdtemp(join(tmpdir(), "patches-"));
  const file = join(dir, "asked.txt");
  await symlink(file, file);
  const saved: string[] = [];
  await assert.rejects(createPatches({ dir, save: async (path) => void saved.push(path) }).ask("new", new Date()));
  assert.deepEqual(saved, []);
  assert.equal(await readlink(file), file);
});

const switches = ["ALERTS", "HEARTBEAT", "DAILY_SUMMARY", "MEMORY_INBOX", "MEMORY_UPLOAD", "DEALS", "FIND_PHONE", "TRAINS", "TRAIN_ALERTS", "EXPIRY_ALERTS", "WATCHERS", "CATCH_UP", "MODES", "REMINDERS", "CHORES", "SESSIONS", "SPOTIFY", "TALK", "PROJECTOR", "MORNING", "SWITCHES", "EVENTS"];
const wallToken = "test-wall-token-0123456789abcdef0123";
const env: Record<string, string> = { API_TOKEN: "test-token-0123456789abcdef0123456789", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef01", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", LOGIN_GUARD: "off", ...Object.fromEntries(switches.map((name) => [name, "off"])), WALL: "on", WALL_TOKEN: wallToken, WALL_SPEAKING: "wobble" };
const jarvis = { authorization: `Bearer ${env.JARVIS_API_TOKEN}` };
const tools = { authorization: `Bearer ${env.API_TOKEN}` };

test("Jarvis can add to the build list and take the last thing back; the wall can't, a guest can't, and nothing here can apply or undo a batch", async () => {
  const dir = await mkdtemp(join(tmpdir(), "patches-"));
  const mode = { now: "normal" };
  const modes = { view: () => ({ mode: mode.now }), set: () => ({}), load: async () => {} } as never;
  const app = await buildApp({ logger: false, config: readConfig({ ...env, MODES: "on" }), modes, patches: createPatches({ dir }) });
  const ask = (payload: unknown, headers: Record<string, string> = jarvis) => app.inject({ method: "POST", url: "/roadmap/asked", headers, payload: payload as object });
  const first = await ask({ words: "a light for the desk" });
  assert.deepEqual([first.statusCode, first.json().added, first.json().asked.words], [201, true, "a light for the desk"]);
  assert.deepEqual([(await ask({ words: "A light for the desk" }, tools)).statusCode, (await ask({ words: "A light for the desk" })).json()], [200, { added: false }]);
  for (const bad of [{}, { words: "" }, { words: 5 }, { words: "x", more: 1 }, [], { words: "x".repeat(200) }]) {
    const refused = await ask(bad);
    assert.deepEqual([refused.statusCode, refused.json()], [400, askedShape], JSON.stringify(bad));
  }
  const list = await app.inject({ method: "GET", url: "/roadmap", headers: jarvis });
  assert.deepEqual(list.json().patches.asked.map((one: { words: string }) => one.words), ["a light for the desk"]);
  assert.equal((await app.inject({ method: "POST", url: "/roadmap/asked", cookies: { wall_token: wallToken }, payload: { words: "x" } })).statusCode, 401);
  assert.equal((await app.inject({ method: "POST", url: "/roadmap/asked", payload: { words: "x" } })).statusCode, 401);
  mode.now = "guest";
  for (const refused of [await ask({ words: "guest" }), await app.inject({ method: "DELETE", url: "/roadmap/asked/last", headers: jarvis }), await app.inject({ method: "GET", url: "/roadmap", headers: jarvis })]) assert.deepEqual([refused.statusCode, refused.json()], [403, roadmapGuest]);
  mode.now = "normal";
  const gone = await app.inject({ method: "DELETE", url: "/roadmap/asked/last", headers: jarvis });
  assert.deepEqual([gone.statusCode, gone.json().removed.words], [200, "a light for the desk"]);
  const none = await app.inject({ method: "DELETE", url: "/roadmap/asked/last", headers: jarvis });
  assert.deepEqual([none.statusCode, none.json()], [404, askedNone]);
  for (const url of ["/roadmap/apply", "/roadmap/undo", "/patches", "/patches/apply"]) assert.equal((await app.inject({ method: "POST", url, headers: tools, payload: {} })).statusCode, 404, url);
});

test("a full list and a failed save are said", async () => {
  const full = await buildApp({ logger: false, config: readConfig(env), patches: { view: async () => noPatches, ask: async () => ({ added: false, why: "full" }), unask: async () => Promise.reject(new Error("disk")) } });
  const said = await full.inject({ method: "POST", url: "/roadmap/asked", headers: jarvis, payload: { words: "x" } });
  assert.deepEqual([said.statusCode, said.json()], [409, askedFull]);
  assert.deepEqual((await full.inject({ method: "DELETE", url: "/roadmap/asked/last", headers: jarvis })).json(), askedNotSaved);
  const broken = createPatches({ dir: await mkdtemp(join(tmpdir(), "patches-")), save: async () => Promise.reject(new Error("disk")) });
  const app = await buildApp({ logger: false, config: readConfig(env), patches: broken });
  const failed = await app.inject({ method: "POST", url: "/roadmap/asked", headers: jarvis, payload: { words: "x" } });
  assert.deepEqual([failed.statusCode, failed.json()], [500, askedNotSaved]);
});

test("the script's words for why a batch waits are the ones the hub reads", async () => {
  const script = await readFile(join(import.meta.dirname, "..", "..", "..", "..", "host", "patches.sh"), "utf8");
  for (const why of waitingWhys) assert.ok(script.includes(`"${why}"`), why);
});

test("every word the script writes for how a run ended is one the hub reads, so a run that stopped is never left out", async () => {
  const script = await readFile(join(import.meta.dirname, "..", "..", "..", "..", "host", "patches.sh"), "utf8");
  const written = [...script.matchAll(/\\"result\\":\\"([a-z ]+)\\"/g), ...script.matchAll(/\bresult="?([a-z]+(?: [a-z]+)*)"?(?=;|$| )/gm)].map(([, word]) => word);
  assert.ok(written.includes("download failed") && written.includes("put back"), "both ways it writes one were found");
  assert.deepEqual([...new Set(written)].filter((word) => !(runResults as readonly string[]).includes(word)), []);
});

test("only Jarvis's token, or the hub's he uses without his own, adds to what was asked for or takes the last off: the phone's login is refused and the list is as it was, and the wall's token never gets in", async () => {
  const app = await buildApp({ logger: false, config: readConfig(env), patches: createPatches({ dir: await mkdtemp(join(tmpdir(), "patches-")) }) });
  const phone = { hub_token: env.API_TOKEN };
  assert.equal((await app.inject({ method: "POST", url: "/roadmap/asked", headers: jarvis, payload: { words: "a light for the desk" } })).statusCode, 201);
  for (const refused of [await app.inject({ method: "POST", url: "/roadmap/asked", cookies: phone, payload: { words: "a second thing" } }), await app.inject({ method: "DELETE", url: "/roadmap/asked/last", cookies: phone })]) assert.deepEqual([refused.statusCode, refused.json()], [403, askedByJarvis]);
  assert.equal((await app.inject({ method: "DELETE", url: "/roadmap/asked/last", headers: { authorization: `Bearer ${wallToken}` } })).statusCode, 401);
  assert.equal((await app.inject({ method: "DELETE", url: "/roadmap/asked/last", cookies: { wall_token: wallToken } })).statusCode, 401);
  assert.equal((await app.inject({ method: "POST", url: "/roadmap/asked", headers: tools, payload: { words: "a third thing" } })).statusCode, 201);
  const gone = await app.inject({ method: "DELETE", url: "/roadmap/asked/last", headers: tools });
  assert.deepEqual([gone.statusCode, gone.json().removed.words], [200, "a third thing"]);
  const last = await app.inject({ method: "DELETE", url: "/roadmap/asked/last", headers: jarvis });
  assert.deepEqual([last.statusCode, last.json().removed.words], [200, "a light for the desk"], "the login's delete took nothing off");
});

test("what each waiting zip changes is read as plain lines, and an odd name, an odd line or one too many is left out", () => {
  assert.deepEqual(readSubjects("lights\tthe lights dim\nlights\tthe lights brighten\nheating\tthe heating has a page\n"), { lights: ["the lights dim", "the lights brighten"], heating: ["the heating has a page"] });
  assert.deepEqual(readSubjects("Not A Name\tx y z\nlights\nlights\t\u202etxt\n\tno name\nlights\tab"), {});
  assert.equal(readSubjects(Array.from({ length: 90 }, (_one, at) => `lights\tchange ${at}`).join("\n")).lights.length, patchesCaps.subjects);
  assert.equal(Object.getPrototypeOf(readSubjects("constructor\ta line")), Object.prototype);
  assert.deepEqual(readSubjects("constructor\ta line").constructor as unknown, ["a line"]);
});

test("the phone reads the zips and the brain notes waiting by name, and nobody else does: not a token, a guest or anyone in a lockdown", async () => {
  const dir = await mkdtemp(join(tmpdir(), "patches-"));
  const inbox = await mkdtemp(join(tmpdir(), "inbox-"));
  const secret = "what the note says inside";
  await writeFile(join(inbox, "2026-12-30-0915-trains-home.md"), secret);
  await writeFile(join(dir, "waiting.json"), JSON.stringify({ at: "2026-12-18T14:00:00Z", next: 519, waiting: [{ name: "heating", patches: 1, why: "clashes" }, { name: "lights", patches: 1, why: "ready" }] }));
  await writeFile(join(dir, "subjects.tsv"), "lights\tthe lights dim\nalready-gone\ta line\n");
  const mode = { now: "normal" };
  const modes = { view: () => ({ mode: mode.now }), set: () => ({}), load: async () => {} } as never;
  const made = (brainInbox = inbox) => buildApp({ logger: false, config: readConfig({ ...env, MODES: "on" }), modes, patches: createPatches({ dir }), brainInbox });
  const app = await made();
  const phone = { hub_token: env.API_TOKEN };
  const read = (from = app) => from.inject({ url: "/roadmap/waiting", cookies: phone });
  const reply = await read();
  assert.deepEqual(reply.json(), { seenAt: "2026-12-18T14:00:00Z", next: 519, waiting: [{ name: "heating", patches: 1, why: "clashes", subjects: [] }, { name: "lights", patches: 1, why: "ready", subjects: ["the lights dim"] }], went: [], trouble: null, notes: { count: 1, notes: [{ title: "Trains home", day: "2026-12-30" }] } });
  assert.equal(reply.headers["cache-control"], "no-store");
  assert.equal(reply.body.includes(secret), false);
  for (const headers of [tools, jarvis]) {
    const refused = await app.inject({ url: "/roadmap/waiting", headers });
    assert.deepEqual([refused.statusCode, refused.json()], [403, waitingReaders]);
  }
  assert.equal((await app.inject({ url: "/roadmap/waiting" })).statusCode, 401);
  mode.now = "guest";
  assert.deepEqual((await read()).json(), { guest: true });
  mode.now = "normal";
  assert.equal((await read(await made(join(inbox, "gone")))).json().notes, "failed");
});

test("in a lockdown the phone is told it's hidden, and nothing is read", async () => {
  const app = Fastify();
  app.decorateRequest("caller", null as never);
  app.addHook("onRequest", async (request) => void (request.caller = "login"));
  let reads = 0;
  app.register(roadmapRoutes, { prefix: "/roadmap", roadmap: { read: async () => Promise.reject(new Error("unused")) } as never, patches: { view: async () => (reads++, noPatches), ask: async () => Promise.reject(new Error("unused")), unask: async () => null }, locked: () => true });
  const refused = await app.inject({ url: "/roadmap/waiting" });
  assert.deepEqual([refused.statusCode, refused.json(), reads], [423, waitingLocked, 0]);
});
