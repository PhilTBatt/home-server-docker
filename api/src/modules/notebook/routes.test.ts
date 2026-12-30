import assert from "node:assert/strict";
import { after, test } from "node:test";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Fastify from "fastify";
import { saveNote } from "../memory/routes.js";
import { createNotebook } from "./book.js";
import { alreadySent, brainNotSaved, brainOff, entryShape, kindWrong, noEntry, noPhoto, notAPhoto, notebookOff, notebookPrivate, notebookRoutes, photosPrivate, searchShape, tooManyPhotos } from "./routes.js";
import { madeJpeg } from "./stand-in.js";

const made: string[] = [];
after(async () => {
  for (const dir of made) await rm(dir, { recursive: true, force: true });
});

async function folder() {
  const dir = await mkdtemp(join(tmpdir(), "notebook-routes-"));
  made.push(dir);
  return dir;
}

const now = new Date("2026-11-30T21:14:00.000Z");

async function build(options: { on?: boolean; brain?: boolean | "fails"; guest?: () => boolean } = {}) {
  const dir = await folder();
  const inbox = await folder();
  const app = Fastify();
  app.register(notebookRoutes, {
    prefix: "/notebook",
    notebook: options.on === false ? undefined : createNotebook({ folder: dir }),
    brain: options.brain === false ? undefined : options.brain === "fails" ? async () => Promise.reject(new Error("disk full")) : (note) => saveNote(inbox, note, now),
    guestNow: options.guest,
    now: () => now,
  });
  return { app, dir, inbox };
}

const jpeg = { "content-type": "image/jpeg" };

test("without a notebook every route is a 404 that says so, and nothing is written", async () => {
  const { app, dir } = await build({ on: false });
  const asks = [
    app.inject({ method: "GET", url: "/notebook" }),
    app.inject({ method: "POST", url: "/notebook", payload: { kind: "board", title: "x", notes: "" } }),
    app.inject({ method: "POST", url: "/notebook/search", payload: { query: "x" } }),
    app.inject({ method: "POST", url: "/notebook/0123456789ab/photos", headers: jpeg, payload: madeJpeg() }),
    app.inject({ method: "GET", url: "/notebook/photos/0123456789abcdef" }),
    app.inject({ method: "POST", url: "/notebook/0123456789ab/brain" }),
  ];
  for (const reply of await Promise.all(asks)) assert.deepEqual([reply.statusCode, reply.json()], [404, notebookOff]);
  assert.deepEqual(await readdir(dir), []);
});

test("logging an entry, adding a photo, reading it back and the list", async () => {
  const { app } = await build();
  const added = await app.inject({ method: "POST", url: "/notebook", payload: { kind: "board", title: "  Blink board ", notes: "Dim LED" } });
  assert.equal(added.statusCode, 201);
  const entry = added.json().entry;
  assert.deepEqual([entry.kind, entry.title, entry.notes, entry.at, entry.photos, entry.sentAt], ["board", "Blink board", "Dim LED", now.toISOString(), [], null]);
  const photo = await app.inject({ method: "POST", url: `/notebook/${entry.id}/photos`, headers: jpeg, payload: madeJpeg() });
  assert.equal(photo.statusCode, 201);
  const id = photo.json().photo;
  assert.match(id, /^[0-9a-f]{16}$/);
  const read = await app.inject({ method: "GET", url: `/notebook/photos/${id}` });
  assert.equal(read.statusCode, 200);
  assert.equal(read.headers["content-type"], "image/jpeg");
  assert.equal(read.headers["x-content-type-options"], "nosniff");
  assert.equal(read.headers["cache-control"], "no-store");
  assert.doesNotMatch(read.rawPayload.toString("latin1"), /GPS/);
  const list = (await app.inject({ method: "GET", url: "/notebook" })).json();
  assert.deepEqual([list.count, list.photos, list.kinds, list.brain, list.more, list.entries.length, list.entries[0].photos], [1, 1, { board: 1, print: 0, simulation: 0, experiment: 0 }, true, 0, 1, [id]]);
  assert.equal((await app.inject({ method: "GET", url: "/notebook?kind=print" })).json().entries.length, 0);
  assert.deepEqual((await app.inject({ method: "GET", url: "/notebook?kind=song" })).json(), kindWrong);
});

test("an entry's shape is checked strictly", async () => {
  const { app } = await build();
  for (const payload of [{}, { kind: "board", title: "x" }, { kind: "song", title: "x", notes: "" }, { kind: "board", title: "", notes: "" }, { kind: "board", title: "a\nb", notes: "" }, { kind: "board", title: "x", notes: "\u0007" }, { kind: "board", title: "x", notes: "", photos: [] }, { kind: "board", title: "x", notes: "a".repeat(4001) }]) {
    const reply = await app.inject({ method: "POST", url: "/notebook", payload });
    assert.deepEqual([reply.statusCode, reply.json()], [400, entryShape], JSON.stringify(payload).slice(0, 60));
  }
});

test("photos must be JPEGs under 2 MB, for an entry that exists, at most 6", async () => {
  const { app } = await build();
  const entry = (await app.inject({ method: "POST", url: "/notebook", payload: { kind: "print", title: "Case", notes: "" } })).json().entry;
  const png = await app.inject({ method: "POST", url: `/notebook/${entry.id}/photos`, headers: { "content-type": "image/png" }, payload: Buffer.from("png") });
  assert.equal(png.statusCode, 415, "only image/jpeg is parsed");
  assert.deepEqual((await app.inject({ method: "POST", url: `/notebook/${entry.id}/photos`, headers: jpeg, payload: Buffer.from("not really") })).json(), notAPhoto);
  assert.equal((await app.inject({ method: "POST", url: `/notebook/${entry.id}/photos`, headers: jpeg, payload: Buffer.alloc(2 * 1024 * 1024 + 1) })).statusCode, 413);
  assert.deepEqual((await app.inject({ method: "POST", url: "/notebook/ffffffffffff/photos", headers: jpeg, payload: madeJpeg() })).json(), noEntry);
  assert.deepEqual((await app.inject({ method: "POST", url: "/notebook/..%2F..%2Fx/photos", headers: jpeg, payload: madeJpeg() })).json(), noEntry);
  for (let i = 0; i < 6; i++) assert.equal((await app.inject({ method: "POST", url: `/notebook/${entry.id}/photos`, headers: jpeg, payload: madeJpeg() })).statusCode, 201);
  const seventh = await app.inject({ method: "POST", url: `/notebook/${entry.id}/photos`, headers: jpeg, payload: madeJpeg() });
  assert.deepEqual([seventh.statusCode, seventh.json()], [409, tooManyPhotos]);
  assert.deepEqual((await app.inject({ method: "GET", url: "/notebook/photos/zzzz" })).json(), noPhoto);
  assert.deepEqual((await app.inject({ method: "GET", url: "/notebook/photos/ffffffffffffffff" })).json(), noPhoto);
});

test("in guest mode photos, the list and search are refused to everyone; logging still answers the hub's token", async () => {
  let guest = false;
  const { app } = await build({ guest: () => guest });
  const entry = (await app.inject({ method: "POST", url: "/notebook", payload: { kind: "board", title: "Board", notes: "" } })).json().entry;
  const id = (await app.inject({ method: "POST", url: `/notebook/${entry.id}/photos`, headers: jpeg, payload: madeJpeg() })).json().photo;
  guest = true;
  const reply = await app.inject({ method: "GET", url: `/notebook/photos/${id}` });
  assert.deepEqual([reply.statusCode, reply.json()], [403, photosPrivate]);
  for (const url of ["/notebook", "/notebook?kind=board"]) {
    const list = await app.inject({ method: "GET", url });
    assert.deepEqual([list.statusCode, list.json()], [403, notebookPrivate], url);
  }
  const search = await app.inject({ method: "POST", url: "/notebook/search", payload: { query: "board" } });
  assert.deepEqual([search.statusCode, search.json()], [403, notebookPrivate]);
  assert.doesNotMatch(search.body + (await app.inject({ method: "GET", url: "/notebook" })).body, /Board/);
  assert.equal((await app.inject({ method: "POST", url: "/notebook", payload: { kind: "print", title: "Case", notes: "" } })).statusCode, 201);
  guest = false;
  assert.equal((await app.inject({ method: "GET", url: "/notebook" })).statusCode, 200);
  assert.equal((await app.inject({ method: "POST", url: "/notebook/search", payload: { query: "board" } })).statusCode, 200);
  assert.equal((await app.inject({ method: "GET", url: `/notebook/photos/${id}` })).statusCode, 200);
});

test("search posts its words (never in the address) and checks them", async () => {
  const { app } = await build();
  await app.inject({ method: "POST", url: "/notebook", payload: { kind: "board", title: "Blink board", notes: "Resistor too small" } });
  await app.inject({ method: "POST", url: "/notebook", payload: { kind: "print", title: "Case", notes: "Resistor holes too tight" } });
  const found = (await app.inject({ method: "POST", url: "/notebook/search", payload: { query: "resistor" } })).json();
  assert.deepEqual([found.words, found.matches.length, found.more], [["resistor"], 2, 0]);
  assert.equal((await app.inject({ method: "POST", url: "/notebook/search", payload: { query: "resistor", kind: "print" } })).json().matches[0].title, "Case");
  for (const payload of [{}, { query: "" }, { query: "!!!" }, { query: "a".repeat(101) }, { query: "x", kind: "song" }, { query: "x", extra: 1 }]) {
    assert.deepEqual((await app.inject({ method: "POST", url: "/notebook/search", payload })).json(), searchShape, JSON.stringify(payload).slice(0, 40));
  }
});

test("sending to the brain writes one note through the inbox's own rules, once, and needs MEMORY_UPLOAD", async () => {
  const { app, inbox } = await build();
  const entry = (await app.inject({ method: "POST", url: "/notebook", payload: { kind: "experiment", title: "Servo jitter", notes: "Better with a capacitor" } })).json().entry;
  const sent = await app.inject({ method: "POST", url: `/notebook/${entry.id}/brain` });
  assert.equal(sent.statusCode, 201);
  assert.equal(sent.json().saved, "2026-11-30-lab-notebook-servo-jitter.md");
  assert.equal(sent.json().entry.sentAt, now.toISOString());
  assert.match(await readFile(join(inbox, "2026-11-30-lab-notebook-servo-jitter.md"), "utf8"), /^# Lab notebook: Servo jitter\n[\s\S]*Better with a capacitor\n$/);
  const again = await app.inject({ method: "POST", url: `/notebook/${entry.id}/brain` });
  assert.deepEqual([again.statusCode, again.json()], [409, { ...alreadySent, sentAt: now.toISOString() }]);
  assert.deepEqual(await readdir(inbox), ["2026-11-30-lab-notebook-servo-jitter.md"]);
  assert.deepEqual((await app.inject({ method: "POST", url: "/notebook/ffffffffffff/brain" })).json(), noEntry);
  const off = await build({ brain: false });
  const offEntry = (await off.app.inject({ method: "POST", url: "/notebook", payload: { kind: "board", title: "x", notes: "" } })).json().entry;
  assert.deepEqual((await off.app.inject({ method: "POST", url: `/notebook/${offEntry.id}/brain` })).json(), brainOff);
  assert.equal((await off.app.inject({ method: "GET", url: "/notebook" })).json().brain, false);
  const failing = await build({ brain: "fails" });
  const failingEntry = (await failing.app.inject({ method: "POST", url: "/notebook", payload: { kind: "board", title: "x", notes: "" } })).json().entry;
  assert.deepEqual((await failing.app.inject({ method: "POST", url: `/notebook/${failingEntry.id}/brain` })).json(), brainNotSaved);
  assert.equal((await failing.app.inject({ method: "GET", url: "/notebook" })).json().entries[0].sentAt, null, "not marked sent, so it can be tried again");
});

test("Send pressed twice at once puts one note in the inbox, and one that failed can be sent again", async () => {
  const { app, inbox } = await build();
  const entry = (await app.inject({ method: "POST", url: "/notebook", payload: { kind: "print", title: "Cable clip", notes: "" } })).json().entry;
  const taps = await Promise.all([1, 2, 3].map(() => app.inject({ method: "POST", url: `/notebook/${entry.id}/brain` })));
  assert.deepEqual(taps.map((reply) => reply.statusCode).sort(), [201, 409, 409]);
  assert.deepEqual(await readdir(inbox), ["2026-11-30-lab-notebook-cable-clip.md"]);
  const failing = await build({ brain: "fails" });
  const unsent = (await failing.app.inject({ method: "POST", url: "/notebook", payload: { kind: "print", title: "Cable clip", notes: "" } })).json().entry;
  for (const _ of [1, 2]) assert.deepEqual((await failing.app.inject({ method: "POST", url: `/notebook/${unsent.id}/brain` })).json(), brainNotSaved);
});

test("nothing here deletes: an entry and its photos go only through the Log's routes, which take the phone's own page alone", async () => {
  const { app } = await build();
  const entry = (await app.inject({ method: "POST", url: "/notebook", payload: { kind: "board", title: "x", notes: "" } })).json().entry;
  const { photo } = (await app.inject({ method: "POST", url: `/notebook/${entry.id}/photos`, headers: jpeg, payload: madeJpeg() })).json();
  for (const url of [`/notebook/${entry.id}`, `/notebook/${entry.id}/photos/${photo}`]) assert.equal((await app.inject({ method: "DELETE", url })).statusCode, 404, url);
  assert.equal((await app.inject({ method: "GET", url: "/notebook" })).json().entries[0].photos.length, 1);
});
