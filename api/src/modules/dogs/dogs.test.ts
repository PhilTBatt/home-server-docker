import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Fastify from "fastify";
import { checkFacts, eventKinds, titleFor, type EventKind, type Facts } from "../events/feed.js";
import { createDogLog, DogFileBad, dogView, keptDays, keptMost, readDogFile, sameWithinMs, type DogEntry } from "./log.js";
import { dogFileBad, dogLogOff, dogRoutes, dogShape, notSaved } from "./routes.js";

const at = new Date("2026-11-29T12:00:00.000Z");
const later = (ms: number) => new Date(at.getTime() + ms);

async function folder(): Promise<string> {
  return mkdtemp(join(tmpdir(), "b94-dogs-"));
}

test("the two new kinds reach the household, never guests' screens, and hold no details at all", () => {
  assert.equal(eventKinds["dogs.fed"], "home");
  assert.equal(eventKinds["dogs.walked"], "home");
  assert.deepEqual(checkFacts("dogs.fed", {}), {});
  assert.equal(checkFacts("dogs.fed", { by: "phone" }), null);
  assert.equal(checkFacts("dogs.walked", { name: "rex" }), null);
  assert.deepEqual([titleFor("dogs.fed", {}), titleFor("dogs.walked", {})], ["The dogs were fed", "The dogs were walked"]);
});

test("an empty log says nothing has been done, with today's London date", () => {
  assert.deepEqual(dogView([], at), { day: "2026-11-29", fed: { last: null, by: null, today: 0 }, walked: { last: null, by: null, today: 0 }, recent: [] });
});

test("the view gives each thing's last time and who logged it by how, counts today in London time, and lists the newest first", () => {
  const entries: DogEntry[] = [
    { what: "fed", at: "2026-11-28T23:30:00.000Z", by: "voice" },
    { what: "walked", at: "2026-11-29T07:10:00.000Z", by: "phone" },
    { what: "fed", at: "2026-11-29T08:00:00.000Z", by: "phone" },
  ];
  const view = dogView(entries, at);
  assert.deepEqual(view.fed, { last: "2026-11-29T08:00:00.000Z", by: "phone", today: 1 });
  assert.deepEqual(view.walked, { last: "2026-11-29T07:10:00.000Z", by: "phone", today: 1 });
  assert.deepEqual(view.recent.map((entry) => entry.at), ["2026-11-29T08:00:00.000Z", "2026-11-29T07:10:00.000Z", "2026-11-28T23:30:00.000Z"]);
  const summer = dogView([{ what: "fed", at: "2026-07-01T23:30:00.000Z", by: "phone" }], new Date("2026-07-02T09:00:00.000Z"));
  assert.equal(summer.fed.today, 1, "23:30 UTC in July is 00:30 the next day in London");
});

test("the file must be exactly its shape, or it's refused whole", () => {
  const good = { entries: [{ what: "fed", at: "2026-11-29T08:00:00.000Z", by: "phone" }] };
  assert.deepEqual(readDogFile(JSON.stringify(good)), good.entries);
  for (const bad of ["", "[]", "{}", JSON.stringify({ entries: [{ what: "fed", at: "2026-11-29T08:00:00.000Z", by: "phone", name: "rex" }] }), JSON.stringify({ entries: [{ what: "bathed", at: "2026-11-29T08:00:00.000Z", by: "phone" }] }), JSON.stringify({ entries: [{ what: "fed", at: "yesterday", by: "phone" }] }), JSON.stringify({ entries: [{ what: "fed", at: "2026-11-29T08:00:00.000Z", by: "someone" }] }), JSON.stringify({ entries: [], more: 1 }), JSON.stringify({ entries: Array.from({ length: keptMost + 1 }, () => good.entries[0]) })]) {
    assert.equal(readDogFile(bad), null, bad.slice(0, 60));
  }
});

test("logging saves the entry to a file only the hub can read, a second press within a minute is the same one, and a restart keeps it", async () => {
  const file = join(await folder(), "data", "dogs.json");
  const log = createDogLog({ file });
  assert.deepEqual(await log.log("fed", "phone", at), { logged: true, entry: { what: "fed", at: at.toISOString(), by: "phone" } });
  assert.deepEqual(await log.log("fed", "voice", later(sameWithinMs - 1)), { logged: false, entry: { what: "fed", at: at.toISOString(), by: "phone" } });
  assert.equal((await log.log("walked", "voice", later(1000))).logged, true, "a walk isn't a feed");
  assert.equal((await log.log("fed", "voice", later(sameWithinMs))).logged, true);
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { entries: [{ what: "fed", at: at.toISOString(), by: "phone" }, { what: "walked", at: later(1000).toISOString(), by: "voice" }, { what: "fed", at: later(sameWithinMs).toISOString(), by: "voice" }] });
  const again = createDogLog({ file });
  assert.deepEqual((await again.view(later(120_000))).fed, { last: later(sameWithinMs).toISOString(), by: "voice", today: 2 });
});

test("entries older than the kept days are dropped as the next one is written", async () => {
  const file = join(await folder(), "dogs.json");
  const log = createDogLog({ file });
  await log.log("walked", "phone", at);
  await log.log("fed", "phone", later(keptDays * 86_400_000 + 1));
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")).entries.map((entry: DogEntry) => entry.what), ["fed"]);
});

test("a bad file is noted by its event only and the log starts empty", async () => {
  const file = join(await folder(), "dogs.json");
  await writeFile(file, "not json");
  const notes: Record<string, string | number>[] = [];
  const log = createDogLog({ file, note: (facts) => void notes.push(facts) });
  assert.deepEqual((await log.view(at)).recent, []);
  assert.deepEqual(notes, [{ event: "bad file" }]);
});

test("while the file is bad nothing is logged over it, and once it's fixed logging works again", async () => {
  const file = join(await folder(), "dogs.json");
  await writeFile(file, "not json");
  const notes: Record<string, string | number>[] = [];
  const log = createDogLog({ file, note: (facts) => void notes.push(facts) });
  await assert.rejects(log.log("fed", "phone", at), DogFileBad);
  await assert.rejects(log.log("walked", "phone", at), DogFileBad);
  assert.equal(await readFile(file, "utf8"), "not json", "the bad file is left for Phil to look at");
  assert.deepEqual(notes, [{ event: "bad file" }], "noted once");
  await writeFile(file, `${JSON.stringify({ entries: [] })}\n`);
  assert.equal((await log.log("fed", "phone", at)).logged, true);
});

test("old entries are trimmed as the file is loaded, and the trimmed file is saved", async () => {
  const file = join(await folder(), "dogs.json");
  const old = { what: "walked", at: new Date(at.getTime() - (keptDays * 86_400_000 + 1)).toISOString(), by: "phone" };
  const fresh = { what: "fed", at: at.toISOString(), by: "voice" };
  await writeFile(file, `${JSON.stringify({ entries: [old, fresh] })}\n`);
  const log = createDogLog({ file });
  assert.deepEqual((await log.view(at)).recent, [fresh]);
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { entries: [fresh] });
  const kept = `${JSON.stringify({ entries: [fresh] })}\n`;
  await writeFile(file, kept);
  let saves = 0;
  await createDogLog({ file, save: async () => void saves++ }).view(at);
  assert.equal(saves, 0, "nothing dropped, nothing saved");
});

test("a log that couldn't be saved isn't kept, so it can be tried again", async () => {
  let fail = true;
  const log = createDogLog({ file: "/nowhere/dogs.json", save: async () => {
    if (fail) throw new Error("disk full");
  } });
  await assert.rejects(log.log("fed", "phone", at));
  assert.equal((await log.view(at)).fed.last, null);
  fail = false;
  assert.equal((await log.log("fed", "phone", at)).logged, true);
});

async function routes(on: boolean) {
  const app = Fastify({ logger: false });
  const posted: { kind: EventKind; facts: Facts | undefined }[] = [];
  const file = join(await folder(), "dogs.json");
  let now = at;
  app.register(dogRoutes, { prefix: "/dogs", log: on ? createDogLog({ file }) : undefined, events: { post: (kind, facts) => (posted.push({ kind, facts }), null) }, now: () => now });
  return { app, posted, file, move: (ms: number) => (now = later(ms)) };
}

test("with the log off, both routes are 404s that say how to switch it on", async () => {
  const { app, posted } = await routes(false);
  assert.deepEqual([(await app.inject({ method: "GET", url: "/dogs" })).statusCode, (await app.inject({ method: "GET", url: "/dogs" })).json()], [404, dogLogOff]);
  assert.deepEqual((await app.inject({ method: "POST", url: "/dogs", payload: { what: "fed", by: "phone" } })).json(), dogLogOff);
  assert.deepEqual(posted, []);
});

test("POST /dogs logs fed or walked, posts the matching event with no details, and answers with the new view; a repeat within a minute posts nothing", async () => {
  const { app, posted, move } = await routes(true);
  const first = await app.inject({ method: "POST", url: "/dogs", payload: { what: "fed", by: "phone" } });
  assert.equal(first.statusCode, 201);
  assert.deepEqual(first.json().entry, { what: "fed", at: at.toISOString(), by: "phone" });
  assert.equal(first.json().view.fed.today, 1);
  move(5000);
  const repeat = await app.inject({ method: "POST", url: "/dogs", payload: { what: "fed", by: "voice" } });
  assert.deepEqual([repeat.statusCode, repeat.json().logged], [200, false]);
  assert.equal((await app.inject({ method: "POST", url: "/dogs", payload: { what: "walked", by: "voice" } })).statusCode, 201);
  assert.deepEqual(posted, [{ kind: "dogs.fed", facts: {} }, { kind: "dogs.walked", facts: {} }]);
  const view = await app.inject({ method: "GET", url: "/dogs" });
  assert.equal(view.headers["cache-control"], "no-store");
  assert.deepEqual(Object.keys(view.json()), ["day", "fed", "walked", "recent"]);
  assert.deepEqual(view.json().walked, { last: later(5000).toISOString(), by: "voice", today: 1 });
});

test("POST /dogs refuses anything but exactly what and by, from the fixed words", async () => {
  const { app, posted } = await routes(true);
  for (const payload of [{}, { what: "fed" }, { what: "fed", by: "phone", name: "rex" }, { what: "bathed", by: "phone" }, { what: "fed", by: "dad" }, { what: ["fed"], by: "phone" }]) {
    const reply = await app.inject({ method: "POST", url: "/dogs", payload });
    assert.deepEqual([reply.statusCode, reply.json()], [400, dogShape], JSON.stringify(payload));
  }
  assert.deepEqual(posted, []);
});

test("a log that can't be saved is a 500 with fixed words and no event", async () => {
  const app = Fastify({ logger: false });
  const posted: string[] = [];
  app.register(dogRoutes, { prefix: "/dogs", log: createDogLog({ file: "/nowhere/dogs.json", save: async () => Promise.reject(new Error("disk full")) }), events: { post: (kind) => (posted.push(kind), null) } });
  const reply = await app.inject({ method: "POST", url: "/dogs", payload: { what: "walked", by: "phone" } });
  assert.deepEqual([reply.statusCode, reply.json()], [500, notSaved]);
  assert.deepEqual(posted, []);
});

test("a bad file makes POST /dogs a 409 with fixed words and no event", async () => {
  const { app, posted, file } = await routes(true);
  await writeFile(file, "{}");
  const reply = await app.inject({ method: "POST", url: "/dogs", payload: { what: "fed", by: "phone" } });
  assert.deepEqual([reply.statusCode, reply.json()], [409, dogFileBad]);
  assert.deepEqual(posted, []);
});

test("the view's keys and types are the ones hub/dogs-card.test.js pastes as its fixture", async () => {
  const log = createDogLog({ file: join(await folder(), "dogs.json") });
  await log.log("walked", "voice", new Date("2026-11-28T18:30:00.000Z"));
  await log.log("fed", "phone", new Date("2026-11-29T08:05:00.000Z"));
  const fixture = {"day":"2026-11-29","fed":{"last":"2026-11-29T08:05:00.000Z","by":"phone","today":1},"walked":{"last":"2026-11-28T18:30:00.000Z","by":"voice","today":0},"recent":[{"what":"fed","at":"2026-11-29T08:05:00.000Z","by":"phone"},{"what":"walked","at":"2026-11-28T18:30:00.000Z","by":"voice"}]};
  const view = await log.view(at);
  assert.deepEqual(view, fixture);
  assert.deepEqual(Object.keys(view), ["day", "fed", "walked", "recent"]);
  for (const done of [view.fed, view.walked]) assert.deepEqual(Object.keys(done), ["last", "by", "today"]);
  for (const entry of view.recent) assert.deepEqual(Object.keys(entry), ["what", "at", "by"]);
});

test("forgetting the dog log removes its file, empties it, and logging works again after; a bad file is forgotten too", async () => {
  const dir = await folder();
  const file = join(dir, "dogs.json");
  const log = createDogLog({ file });
  await log.log("fed", "phone", at);
  await log.log("walked", "voice", later(5 * 60_000));
  assert.deepEqual(await log.kept?.(later(6 * 60_000)), { entries: 2, oldest: at.toISOString() });
  await log.forget?.();
  await assert.rejects(stat(file), /ENOENT/);
  assert.deepEqual(await log.kept?.(later(7 * 60_000)), { entries: 0, oldest: null });
  assert.deepEqual((await log.view(later(7 * 60_000))).recent, []);
  assert.equal((await log.log("fed", "phone", later(8 * 60_000))).logged, true);
  await writeFile(file, "not json");
  const broken = createDogLog({ file });
  await assert.rejects(broken.log("fed", "phone", at), DogFileBad);
  await broken.forget?.();
  assert.equal((await broken.log("fed", "phone", at)).logged, true);
});
