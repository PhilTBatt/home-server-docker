import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import Fastify from "fastify";
import { buildApp } from "../../app.js";
import type { Caller } from "../../caller.js";
import { readConfig } from "../../config.js";
import { sessionsOn, testPhone, testSessions } from "../auth/test-phone.js";
import { createLockdown, lockdownPath } from "../lockdown/lockdown.js";
import { createModes } from "../modes/modes.js";
import { notSwitches } from "../settings/check.js";
import { hubSettings } from "../settings/registry.js";
import { openDesign, setUp } from "./films-kit.js";
import { askProblem, filmProblem } from "./film-rules.js";
import { ableShape, afterShape, askNotPlain, doneShape, filmNotCounted, filmsBusy, filmsDayFull, filmsForBoth, filmsForJarvis, filmsForPhone, filmsGuest, filmsLocked, filmsOff, filmsRoutes, filmsShape, noFilmToChange, noOpenDesign, noSuchFilmToChange, noSuchFilmWork, notAble, notTheGoodOne, readShape, readsUsed, stepShape } from "./films-routes.js";
import { printOfFilm, usual } from "./films.js";
import { addShape, explainerFileBad, explainerFromPhone, explainerFull, explainerGuest, explainerLocked, explainerPhone, explainerRoutes, madeFileBad, noSuchExplanation, openedShape } from "./routes.js";
import { mostExplanations } from "./store.js";
import { callers, example, hubPage } from "./test-kit.js";
import { filmNotOpened, filmsNotKnown, filmVoiceRoutes } from "./voice-routes.js";
import { clipKey, createFilmVoice } from "./voice.js";
import { madeUpLines, wav } from "./voice-kit.js";

type Method = "GET" | "HEAD" | "POST" | "DELETE" | "PUT";
const start = Date.parse("2026-12-29T14:00:00.000Z");
const nowhere = "0123456789abcdef";
const ask = { what: "new", ask: "how a door handle works", film: null };

async function build(more: { on?: boolean; most?: number; lines?: string[]; waitMs?: number; dir?: string; saveFilms?: (file: string, text: string) => Promise<void> } = {}) {
  const set = await setUp({ most: more.most ?? 5, dir: more.dir, saveFilms: more.saveFilms });
  const { desk, dir, mode, store } = set;
  const clock = { at: start };
  const locks: (() => void)[] = [];
  const voice = createFilmVoice({ store, folder: join(dir, "clips"), lines: madeUpLines, silence: desk.silence });
  const app = Fastify(more.lines === undefined ? {} : { logger: { level: "info", stream: { write: (text: string) => void more.lines?.push(text) } } });
  app.decorateRequest("caller", "none");
  app.addHook("onRequest", async (request) => void (request.caller = (request.headers["x-test-caller"] as Caller | undefined) ?? "login"));
  const shared = { origins: [hubPage], guest: () => mode.closed === "guest", locked: () => mode.closed === "locked" };
  await app.register(filmsRoutes, { ...shared, prefix: "/explainer/films", desk, on: more.on ?? true, most: more.most ?? 5, whenLocked: (listener) => void locks.push(listener), now: () => clock.at, waitMs: more.waitMs ?? 5, sweepMs: 5 });
  await app.register(explainerRoutes, { ...shared, prefix: "/explainer", store, films: desk, filmsOn: more.on ?? true, now: () => new Date(clock.at) });
  await app.register(filmVoiceRoutes, { ...shared, prefix: "/explainer", voice, waitMs: 5 });
  const send = async (caller: Caller, method: Method, url: string, payload?: unknown, headers: Record<string, string> = caller === "login" ? { origin: hubPage, "sec-fetch-site": "same-origin" } : {}) => {
    const sound = Buffer.isBuffer(payload) ? { "content-type": "audio/wav" } : {};
    const reply = await app.inject({ method, url, headers: { "x-test-caller": caller, ...headers, ...sound }, ...(payload === undefined ? {} : { payload: payload as object }) });
    const json = String(reply.headers["content-type"] ?? "").startsWith("application/json") && reply.body !== "";
    return { status: reply.statusCode, headers: reply.headers, body: (json ? reply.json() : null) as Record<string, any> };
  };
  const phone = (method: Method, url: string, payload?: unknown) => send("login", method, url, payload);
  const his = (method: Method, url: string, payload?: unknown) => send("jarvis", method, url, payload);
  const begin = async (asking: object = ask) => {
    const asked = await phone("POST", "/explainer/films", asking);
    assert.equal(asked.status, 202, JSON.stringify(asked.body));
    assert.equal((await his("GET", "/explainer/films/next")).body.work, asked.body.work);
    return asked.body.work as string;
  };
  const make = async (asking: object = ask, film = example()) => {
    const work = await begin(asking);
    const { print } = (await his("POST", `/explainer/films/${work}/read`, { film })).body;
    const kept = await his("POST", `/explainer/films/${work}/done`, { keep: print });
    assert.equal(kept.status, 200, JSON.stringify(kept.body));
    return kept.body.film as string;
  };
  return { ...set, app, begin, clock, his, locks, make, phone, send, voice };
}

const phones = [["GET", "/explainer/films", undefined], ["DELETE", "/explainer/films", undefined]] as const;
const boths = [["POST", "/explainer/films", ask]] as const;
const jarviss = [["GET", "/explainer/films/next", undefined], ["GET", "/explainer/films/news", undefined], ["POST", `/explainer/films/${nowhere}/step`, { step: "drawing", go: 1 }], ["POST", `/explainer/films/${nowhere}/read`, { film: example() }], ["POST", `/explainer/films/${nowhere}/done`, { failed: "claude-failed" }]] as const;
const every = [...phones, ...boths, ...jarviss];

test("a film is asked for, taken, stepped, read and kept, it's told once, and it's in the list as one Jarvis made", async () => {
  const { begin, clock, his, phone } = await build();
  const before = await phone("GET", "/explainer/films");
  assert.deepEqual([before.status, before.body, before.headers["cache-control"]], [200, { jarvis: false, able: true, today: 0, most: 5, usd: 3, usual, work: null, last: null }, "no-store"]);
  const work = await begin();
  assert.deepEqual((await phone("GET", "/explainer/films")).body.work, { work, what: "new", ask: "how a door handle works", state: "waiting", go: 0, since: "2026-12-29T14:00:00.000Z" });
  assert.deepEqual([(await his("POST", `/explainer/films/${work}/step`, { step: "looking up", go: 1 })).body, (await phone("GET", "/explainer/films")).body.work.state, (await phone("GET", "/explainer/films")).body.jarvis], [{ on: true }, "looking up", true]);
  const checked = await his("POST", `/explainer/films/${work}/read`, { film: example() });
  assert.deepEqual([checked.status, checked.body], [200, { read: true, print: printOfFilm(example()) }]);
  const kept = await his("POST", `/explainer/films/${work}/done`, { keep: checked.body.print });
  assert.deepEqual([kept.status, Object.keys(kept.body)], [200, ["film"]]);
  const { film } = kept.body;
  const news = (await his("GET", "/explainer/films/news")).body;
  assert.deepEqual(news, { seq: news.seq, quiet: false, atHand: false, news: [{ seq: news.seq, ended: "made", what: "new", ask: "how a door handle works", says: "Your film about how a door handle works is ready, in Explainers." }] });
  assert.deepEqual((await his("GET", `/explainer/films/news?after=${news.seq}`)).body.news, []);
  const summary = { id: film, name: "Example film", rev: 1, changed: "2026-12-29T14:00:00.000Z", moments: 2, by: "jarvis", opened: false };
  assert.deepEqual((await phone("GET", "/explainer")).body.explanations, [summary]);
  clock.at += 60_000;
  assert.deepEqual([(await phone("POST", `/explainer/${film}/opened`, {})).body, (await phone("GET", "/explainer")).body.explanations, (await his("GET", "/explainer/films/news")).body.atHand], [{ opened: true }, [{ ...summary, opened: true }], true]);
  const own = await phone("POST", "/explainer", { explanation: example("Example of his own") });
  assert.deepEqual([own.body.by, own.body.opened], [undefined, undefined], "and one of his own has neither");
});

test("only the phone's login or Jarvis's token asks for one, each other route is for one of them, and every other caller is refused on all of it", async () => {
  const { send, desk } = await build();
  for (const caller of callers) {
    for (const [method, url, payload] of phones) if (caller !== "login") assert.deepEqual([(await send(caller, method, url, payload)).status, (await send(caller, method, url, payload)).body], [403, filmsForPhone], `${caller} ${method} ${url}`);
    for (const [method, url, payload] of boths) if (caller !== "login" && caller !== "jarvis") assert.deepEqual([(await send(caller, method, url, payload)).status, (await send(caller, method, url, payload)).body], [403, filmsForBoth], `${caller} ${method} ${url}`);
    for (const [method, url, payload] of jarviss) if (caller !== "jarvis") assert.deepEqual([(await send(caller, method, url, payload)).status, (await send(caller, method, url, payload)).body], [403, filmsForJarvis], `${caller} ${method} ${url}`);
  }
  for (const headers of [{}, { origin: "https://example.com" }, { origin: hubPage, "sec-fetch-site": "cross-site" }] as Record<string, string>[]) for (const [method, url, payload] of [...boths, phones[1]]) assert.equal((await send("login", method, url, payload, headers)).status, 403, `${method} ${JSON.stringify(headers)}`);
  assert.equal((await send("jarvis", "HEAD", "/explainer/films")).status, 403);
  assert.equal((await desk.view(start)).today, 0);
  assert.equal((await send("jarvis", "POST", "/explainer/films", ask)).status, 202, "Jarvis asks with his own token");
});

test("off, every route is a 404; with guests here a 409; in a lockdown a 423", async () => {
  const off = await build({ on: false });
  for (const [method, url, payload] of every) for (const caller of ["login", "jarvis", "wall"] as const) assert.deepEqual([(await off.send(caller, method, url, payload)).status, (await off.send(caller, method, url, payload)).body], [404, filmsOff], `${caller} ${method} ${url}`);
  const { his, mode, phone } = await build();
  const by = (url: string) => (jarviss.some((one) => one[1] === url) ? his : phone);
  mode.closed = "guest";
  for (const [method, url, payload] of every) assert.deepEqual([(await by(url)(method, url, payload)).status, (await by(url)(method, url, payload)).body], [409, filmsGuest], `${method} ${url}`);
  mode.closed = "locked";
  for (const [method, url, payload] of every) assert.deepEqual([(await by(url)(method, url, payload)).status, (await by(url)(method, url, payload)).body], [423, filmsLocked], `${method} ${url}`);
});

test("what's sent is checked: the ask's shape, a film named only by the phone and only for a change, the step, the ending, and no words to be said", async () => {
  const { begin, desk, his, phone } = await build();
  for (const payload of [{}, [], { ...ask, more: 1 }, { what: "new", ask: ask.ask }, { ...ask, what: "say" }, { ...ask, ask: 7 }, { ...ask, film: "0000000a" }, { ...ask, what: "change", film: "zzz" }, { ...ask, what: "change", film: 7 }, { ...ask, say: "Example words" }]) assert.deepEqual([(await phone("POST", "/explainer/films", payload)).status, (await phone("POST", "/explainer/films", payload)).body], [400, filmsShape], JSON.stringify(payload));
  for (const odd of ["ab", "x".repeat(301), "a <b>tap</b>", "a tap\u200b", ""]) assert.deepEqual([(await phone("POST", "/explainer/films", { ...ask, ask: odd })).status, (await phone("POST", "/explainer/films", { ...ask, ask: odd })).body], [400, askNotPlain], odd);
  assert.equal(askNotPlain.error, "Ask in plain words, 3 to 300 characters");
  assert.deepEqual((await his("POST", "/explainer/films", { ...ask, what: "change", film: "0000000a" })).body, filmsShape, "Jarvis never says which film: the hub picks");
  assert.equal((await desk.view(start)).today, 0);
  const work = await begin();
  for (const payload of [{}, { step: "drawing" }, { step: "Example words", go: 1 }, { step: "drawing", go: 0 }, { step: "drawing", go: 13 }, { step: "drawing", go: 1.5 }, { step: "drawing", go: 1, say: "Example" }]) assert.deepEqual((await his("POST", `/explainer/films/${work}/step`, payload)).body, stepShape, JSON.stringify(payload));
  for (const bad of ["maybe", "", "true"]) assert.deepEqual([(await his("GET", `/explainer/films/next?able=${bad}`)).status, (await his("GET", `/explainer/films/next?able=${bad}`)).body], [400, ableShape], bad);
  for (const payload of [{}, { film: example(), say: "Example" }, []]) assert.deepEqual((await his("POST", `/explainer/films/${work}/read`, payload)).body, readShape);
  for (const payload of [{}, { keep: "yes" }, { failed: "Example words" }, { keep: "0".repeat(32), failed: "spent" }, { keep: "0".repeat(32), film: example() }]) assert.deepEqual((await his("POST", `/explainer/films/${work}/done`, payload)).body, doneShape, JSON.stringify(payload).slice(0, 60));
  for (const bad of ["x", "-1", "1.5", "9".repeat(13)]) assert.deepEqual([(await his("GET", `/explainer/films/news?after=${bad}`)).status, (await his("GET", `/explainer/films/news?after=${bad}`)).body], [400, afterShape], bad);
  assert.deepEqual((await his("POST", `/explainer/films/${work}/read`, { film: { ...example(), from: { ready: "lock" } } })).body.read, false);
});

test("busy, full, used up, nothing to change, no design open, Jarvis without his checker and a count that can't be written each say so in a sentence", async () => {
  const { begin, desk, his, mode, phone, store } = await build({ most: 2 });
  const said = async (payload: object = ask, by = phone) => {
    const reply = await by("POST", "/explainer/films", payload);
    return [reply.status, reply.body];
  };
  assert.deepEqual(await said({ ...ask, what: "change" }), [409, noFilmToChange]);
  assert.deepEqual(await said({ ...ask, what: "change", film: "0000000f" }), [404, noSuchFilmToChange]);
  assert.deepEqual(await said({ ...ask, what: "design" }, his), [409, noOpenDesign]);
  assert.equal((await his("GET", "/explainer/films/next?able=no")).status, 204);
  assert.deepEqual([await said(), (await phone("GET", "/explainer/films")).body.able], [[503, notAble], false]);
  await his("GET", "/explainer/films/next");
  assert.deepEqual(await said(), [503, notAble], "saying nothing changes nothing");
  assert.equal((await his("GET", "/explainer/films/next?able=yes")).status, 204);
  assert.equal((await phone("GET", "/explainer/films")).body.able, true);
  mode.open = openDesign();
  assert.equal((await said({ ...ask, what: "design" }))[0], 202);
  assert.deepEqual(await said(), [409, filmsBusy]);
  assert.deepEqual([(await phone("DELETE", "/explainer/films")).body, (await phone("DELETE", "/explainer/films")).body], [{ stopped: true }, { stopped: false }]);
  await begin();
  assert.equal(desk.stop(start), true);
  assert.deepEqual(await said(), [429, filmsDayFull(2)]);
  for (let n = 0; n < mostExplanations; n += 1) await store.add(example(`Example ${n}`), new Date(start));
  assert.deepEqual(await said(), [409, explainerFull]);
  const broken = await build({ saveFilms: async () => { throw new Error("ENOSPC"); } });
  const reply = await broken.phone("POST", "/explainer/films", ask);
  assert.deepEqual([reply.status, reply.body, (await broken.his("GET", "/explainer/films/next")).status], [500, filmNotCounted, 204]);
});

test("a film's read twelve times at most, only the last one read is kept, and every post for a film that's over is a 404", async () => {
  const { begin, his, phone } = await build();
  const work = await begin();
  const read = async (film: unknown = example()) => {
    const reply = await his("POST", `/explainer/films/${work}/read`, { film });
    return [reply.status, reply.body];
  };
  const done = async (payload: object) => {
    const reply = await his("POST", `/explainer/films/${work}/done`, payload);
    return [reply.status, reply.body];
  };
  assert.deepEqual(await done({ keep: printOfFilm(example()) }), [409, notTheGoodOne], "one it never read");
  await read();
  const [status, body] = (await read({ ...example(), moments: [] })) as [number, Record<string, any>];
  assert.deepEqual([status, body.read, Object.keys(body)], [200, false, ["read", "problem"]]);
  assert.deepEqual(await done({ keep: printOfFilm(example()) }), [409, notTheGoodOne], "one it read before the last");
  for (let n = 2; n < 12; n += 1) assert.equal((await read())[0], 200);
  assert.deepEqual(await read(), [429, readsUsed]);
  assert.deepEqual(await done({ failed: "not-good" }), [200, { ended: "not-good" }]);
  for (const id of [work, nowhere, "nonsense"]) for (const [path, payload] of [["step", { step: "drawing", go: 1 }], ["read", { film: example() }], ["done", { failed: "spent" }], ["done", { keep: "0".repeat(32) }]] as const) assert.deepEqual([(await his("POST", `/explainer/films/${id}/${path}`, payload)).status, (await his("POST", `/explainer/films/${id}/${path}`, payload)).body], [404, noSuchFilmWork], `${id} ${path}`);
  assert.equal((await phone("GET", "/explainer/films")).body.last.ended, "not-good");
});

async function soon(ready: () => boolean | Promise<boolean>): Promise<void> {
  for (let tries = 0; tries < 500 && !(await ready()); tries += 1) await new Promise((resolve) => setTimeout(resolve, 10));
}

test("guests who arrive while a film's being made are noticed without anybody asking, and a lockdown ends it on the spot", async () => {
  for (const closed of ["guest", "locked"] as const) {
    const { app, begin, his, locks, mode, notes, phone } = await build();
    const work = await begin();
    mode.closed = closed;
    if (closed === "locked") for (const lock of locks) lock();
    else await soon(() => notes.at(-1)?.facts.ended === closed);
    assert.equal(notes.at(-1)?.facts.ended, closed);
    assert.deepEqual([(await his("POST", `/explainer/films/${work}/read`, { film: example() })).status, (await his("POST", `/explainer/films/${work}/read`, { film: example() })).body], closed === "guest" ? [409, filmsGuest] : [423, filmsLocked]);
    mode.closed = null;
    assert.deepEqual([(await phone("GET", "/explainer/films")).body.last.ended, (await his("POST", `/explainer/films/${work}/step`, { step: "drawing", go: 1 })).status], [closed, 404]);
    await app.close();
  }
});

test("one that's asked for while he waits reaches him at once, and closing the hub lets him go", async () => {
  const { app, his, phone } = await build({ waitMs: 60_000 });
  const waiting = his("GET", "/explainer/films/next");
  await soon(async () => (await phone("GET", "/explainer/films")).body.jarvis === true);
  assert.equal((await phone("GET", "/explainer/films")).body.jarvis, true);
  const { work } = (await phone("POST", "/explainer/films", ask)).body;
  assert.deepEqual((await waiting).body, { work, what: "new", ask: "how a door handle works", film: null, design: null, usd: 3 });
  const second = his("GET", "/explainer/films/next");
  await new Promise((resolve) => setTimeout(resolve, 20));
  await app.close();
  assert.equal((await second).status, 204);
});

test("a film he made isn't read out until it's opened: not asked for, not fetched, not played, and nor is a copy of it", async () => {
  const { his, make, phone, voice } = await build();
  const film = await make();
  const copy = (await phone("POST", `/explainer/${film}/copy`, {})).body;
  assert.deepEqual([copy.by, copy.opened], ["jarvis", false]);
  for (const id of [film, copy.id]) for (const reply of [await phone("POST", "/explainer/voice", { film: id }), await phone("GET", `/explainer/voice/${id}`), await phone("GET", `/explainer/clips/${clipKey("Example words one.")}`)]) assert.deepEqual([reply.status, reply.body], [409, filmNotOpened], id);
  assert.deepEqual([(await his("GET", "/explainer/voice/next")).status, await voice.ask(film), await voice.view(film, start), await voice.clip(clipKey("Example words one."))], [204, "unopened", null, null]);
  assert.equal((await phone("POST", "/explainer/voice", { film: "demo" })).status, 200, "the ready-made ones are as they were");
  assert.equal((await phone("POST", `/explainer/${film}/opened`, {})).status, 200);
  assert.equal((await phone("POST", "/explainer/voice", { film })).status, 200);
  for (let next = await his("GET", "/explainer/voice/next"); next.status === 200; next = await his("GET", "/explainer/voice/next")) await his("POST", `/explainer/voice/${next.body.id}/sound`, wav());
  assert.equal((await phone("GET", `/explainer/clips/${clipKey("Example words one.")}`)).status, 200, "the same words in one he's opened can be played");
  assert.deepEqual((await phone("GET", `/explainer/voice/${copy.id}`)).body, filmNotOpened, "the copy hasn't been");
  await phone("DELETE", `/explainer/${film}`);
  assert.deepEqual((await phone("GET", `/explainer/clips/${clipKey("Example words one.")}`)).body, filmNotOpened, "and now only the one he hasn't opened says them");
});

test("with the marks unreadable no saved film is read out and none is made or copied, and the ready-made ones are as they were", async () => {
  const first = await build();
  const film = await first.make();
  await writeFile(first.file, "{ not json");
  const { his, phone } = await build({ dir: first.dir });
  for (const reply of [await phone("POST", "/explainer/voice", { film }), await phone("GET", `/explainer/voice/${film}`), await phone("GET", `/explainer/clips/${clipKey("Example words one.")}`)]) assert.deepEqual([reply.status, reply.body], [409, filmsNotKnown]);
  for (const reply of [await phone("GET", "/explainer/films"), await phone("POST", "/explainer/films", ask), await his("GET", "/explainer/films/news"), await phone("POST", `/explainer/${film}/copy`, {}), await phone("POST", `/explainer/${film}/opened`, {})]) assert.deepEqual([reply.status, reply.body], [409, madeFileBad]);
  for (const said of [filmsNotKnown.error, madeFileBad.error, explainerFileBad.error]) assert.match(said, /Put api\/data\/explainer\.json and api\/data\/explainer-films\.json back, both from the same backup, or press Forget .* clears every saved film .* Never put back or delete just one of the two/, "the way out never opens another door");
  for (const said of [filmsNotKnown.error, madeFileBad.error, explainerFileBad.error]) assert.doesNotMatch(said, /fixed or removed/);
  assert.equal((await phone("POST", "/explainer/voice", { film: "demo" })).status, 200);
  assert.equal((await phone("GET", "/explainer")).body.explanations.length, 1, "he can still open them and read them himself");
  assert.equal(await readFile(first.file, "utf8"), "{ not json");
});

test("saying a film's been opened is the phone's alone, for one that's there, and with films switched off it still lifts the silence and writes nothing more", async () => {
  const { dir, make, mode, onDisk, phone, send } = await build();
  const film = await make();
  const url = `/explainer/${film}/opened`;
  for (const caller of callers) if (caller !== "login") assert.deepEqual([(await send(caller, "POST", url, {})).status, (await send(caller, "POST", url, {})).body], [403, explainerPhone], caller);
  assert.deepEqual((await send("login", "POST", url, {}, { origin: "https://example.com" })).body, explainerFromPhone);
  for (const id of ["0000000f", "zzz"]) assert.deepEqual((await phone("POST", `/explainer/${id}/opened`, {})).body, noSuchExplanation);
  for (const payload of [{ opened: true }, []]) assert.deepEqual((await phone("POST", url, payload)).body, openedShape);
  mode.closed = "guest";
  assert.deepEqual((await phone("POST", url, {})).body, explainerGuest);
  mode.closed = "locked";
  assert.deepEqual((await phone("POST", url, {})).body, explainerLocked);
  assert.equal((await onDisk()).made[film].opened, null, "none of that opened it");
  const off = await build({ dir, on: false });
  assert.deepEqual((await off.phone("GET", `/explainer/voice/${film}`)).body, filmNotOpened);
  assert.deepEqual((await off.phone("POST", url, {})).body, { opened: true });
  assert.deepEqual([(await off.onDisk()).made[film].opened, (await off.onDisk()).watched, (await off.phone("GET", `/explainer/voice/${film}`)).status], ["2026-12-29T14:00:00.000Z", null, 200]);
  assert.deepEqual((await off.phone("POST", "/explainer", {})).body, addShape);
});

test("the log holds ids, counts and fixed words, never a word of what was asked or of the film", async () => {
  const lines: string[] = [];
  const { his, make, phone } = await build({ lines });
  const film = await make({ ...ask, ask: "how a secret handle works" }, example("Example name", ["Example spoken words."]));
  await phone("POST", `/explainer/${film}/opened`, {});
  await make({ ...ask, what: "change", ask: "make the secret slower" }, example("Example name", ["Example spoken words."]));
  await phone("POST", "/explainer/films", { ...ask, ask: "how a secret tap works" });
  const { work } = (await his("GET", "/explainer/films/next")).body;
  await his("POST", `/explainer/films/${work}/read`, { film: { ...example(), name: "<Example secret>" } });
  await his("POST", `/explainer/films/${work}/done`, { failed: "not-good" });
  await his("POST", "/explainer/films/Example-secret-words/read", { film: example() });
  const own = lines.filter((one) => one.includes('"explainerFilms"'));
  for (const wanted of ['"event":"asked"', '"event":"taken"', '"event":"read"', '"ended":"fine"', '"ended":"refused"']) assert.ok(own.some((one) => one.includes(wanted)), wanted);
  assert.doesNotMatch(own.join(""), /secret|spoken|Example/);
});

test("asking how to get past a lock is refused before it's counted, and a film that shows it is refused as it's read and never kept", async () => {
  const { begin, his, phone, store } = await build();
  for (const [by, what] of [[phone, "new"], [his, "new"], [his, "change"]] as const) {
    const reply = await by("POST", "/explainer/films", { ...ask, what, ask: "how to pick a lock" });
    assert.deepEqual([reply.status, reply.body], [400, { error: askProblem("how to pick a lock") }]);
  }
  assert.equal((await phone("GET", "/explainer/films")).body.today, 0);
  const work = await begin();
  const film = example("Example film", ["To pick the lock, push each pin up in turn."]);
  assert.deepEqual((await his("POST", `/explainer/films/${work}/read`, { film })).body, { read: false, problem: filmProblem(film) });
  assert.deepEqual(await store.list(), []);
});

const env = { API_TOKEN: "test-token-0123456789abcdef0123456789", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef01", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "off", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", PRIVACY: "on", PRIVACY_FORGET: "on", LOCKDOWN: "on", ...sessionsOn };

test("EXPLAINER_FILMS is off unless on, needs logins and Jarvis's own token, and its two limits are settings that aren't switches", () => {
  const on = { ...env, EXPLAINER_FILMS: "on" };
  assert.equal(readConfig(env).explainerFilms, undefined);
  assert.deepEqual(readConfig(on).explainerFilms, { on: true, most: 3, usd: 3 });
  assert.deepEqual(readConfig({ ...on, EXPLAINER_FILMS_A_DAY: "10", EXPLAINER_FILM_USD: "1.25" }).explainerFilms, { on: true, most: 10, usd: 1.25 });
  assert.equal(readConfig({ ...on, EXPLAINER_FILM_USD: "1" }).explainerFilms?.usd, 1);
  for (const bad of ["0", "11", "five", "1.5", "-1"]) assert.throws(() => readConfig({ ...on, EXPLAINER_FILMS_A_DAY: bad }), /EXPLAINER_FILMS_A_DAY \(how many films a day/, bad);
  for (const bad of ["0.5", "0.75", "0.99", "10.01", "1.555", "11", "two", "-1", "1e1"]) assert.throws(() => readConfig({ ...on, EXPLAINER_FILM_USD: bad }), /EXPLAINER_FILM_USD \(the most one film may cost on Jarvis's Claude key, in dollars, from 1 to 10 /, bad);
  for (const without of [{ JARVIS_API_TOKEN: "" }, { LOGIN_SESSIONS: "off" }]) assert.throws(() => readConfig({ ...on, ...without }), /EXPLAINER_FILMS \(on needs LOGIN_SESSIONS=on and Jarvis's own token/, JSON.stringify(without));
  assert.equal(hubSettings.find((entry) => entry.key === "EXPLAINER_FILMS")?.phone, "desk");
  for (const key of ["EXPLAINER_FILMS_A_DAY", "EXPLAINER_FILM_USD"]) assert.ok(notSwitches.includes(key), key);
});

test("in the hub itself: his login asks, Jarvis's token makes, the hub's own token can't ask, it's quiet until it's opened, guests end one, and Forget takes the marks", async () => {
  const config = readConfig({ ...env, EXPLAINER_FILMS: "on", EXPLAINER_FILMS_A_DAY: "4", EXPLAINER_FILM_USD: "1" });
  const dir = await mkdtemp(join(tmpdir(), "explainer-films-hub-"));
  await mkdir(join(dir, "clips"));
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date());
  const lockdown = createLockdown({ file: lockdownPath(dir) });
  await lockdown.load();
  const app = await buildApp({ logger: false, config, modes, lockdown, loginSessions: testSessions(), explanationsFile: join(dir, "explainer.json"), explainerFilmsFile: join(dir, "explainer-films.json"), explainerClipsFolder: join(dir, "clips") });
  const phone = (method: "GET" | "POST" | "DELETE", url: string, payload?: object) => app.inject({ method, url, cookies: testPhone, headers: { origin: hubPage, "sec-fetch-site": "same-origin", "x-forwarded-proto": "https" }, ...(payload === undefined ? {} : { payload }) });
  const his = (method: "GET" | "POST", url: string, payload?: object) => app.inject({ method, url, headers: { authorization: `Bearer ${env.JARVIS_API_TOKEN}` }, ...(payload === undefined ? {} : { payload }) });
  assert.equal((await app.inject({ url: "/system/features", headers: { authorization: `Bearer ${env.API_TOKEN}` } })).json().explainerFilms, true);
  assert.equal((await app.inject({ method: "POST", url: "/explainer/films", headers: { authorization: `Bearer ${env.API_TOKEN}` }, payload: ask })).statusCode, 403, "the hub's own token isn't Phil");
  const asked = await phone("POST", "/explainer/films", ask);
  assert.deepEqual([asked.statusCode, asked.json().most, asked.json().usd, asked.json().left], [202, 1, 1, 3], asked.body);
  const { work } = (await his("GET", "/explainer/films/next")).json();
  const { print } = (await his("POST", `/explainer/films/${work}/read`, { film: example() })).json();
  const { film } = (await his("POST", `/explainer/films/${work}/done`, { keep: print })).json();
  assert.deepEqual((await phone("GET", `/explainer/voice/${film}`)).json(), filmNotOpened);
  assert.equal((await phone("POST", `/explainer/${film}/opened`, {})).statusCode, 200);
  assert.equal((await phone("GET", `/explainer/voice/${film}`)).statusCode, 200);
  const second = (await his("POST", "/explainer/films", { ...ask, what: "change" })).json();
  assert.equal(second.of, ask.ask);
  await his("GET", "/explainer/films/next");
  await modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  assert.equal((await his("POST", `/explainer/films/${second.work}/step`, { step: "drawing", go: 1 })).statusCode, 409);
  await modes.set({ mode: "normal", until: null, by: "phone" }, new Date());
  assert.equal((await phone("GET", "/explainer/films")).json().last.ended, "guest");
  const third = (await his("POST", "/explainer/films", ask)).json();
  await his("GET", "/explainer/films/next");
  await lockdown.setPin("482913", null, new Date());
  await lockdown.lock("phone", new Date());
  assert.equal((await phone("GET", "/explainer/films")).statusCode, 423);
  assert.equal(await lockdown.undo("a login", lockdown.askUndo("a login", new Date())?.challenge ?? "", "482913", new Date()), "undone");
  assert.deepEqual([(await phone("GET", "/explainer/films")).json().last.ended, (await his("POST", `/explainer/films/${third.work}/step`, { step: "drawing", go: 1 })).statusCode], ["locked", 404]);
  assert.equal((await phone("POST", "/privacy/explainer/forget", { yes: "explainer" })).json().done, "forgot");
  const left = await readFile(join(dir, "explainer-films.json"), "utf8");
  assert.doesNotMatch(left, /handle/);
  assert.deepEqual([JSON.parse(left).made, JSON.parse(left).day.count], [{}, 3], "all but the day's count");
  await app.close();
});
