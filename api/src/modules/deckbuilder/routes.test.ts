import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Fastify from "fastify";
import { createDeckbuilder, type Deckbuilder } from "./deckbuilder.js";
import { deckbuilderOff, deckbuilderRoutes, elementWrong, noSuchCard, noSuchRun, notSaved, runsUnreadable } from "./routes.js";
import { RunsUnreadable } from "./deckbuilder.js";
import { runBodyLimit } from "./run.js";

const now = new Date("2026-11-30T21:00:00.000Z");
const run = { id: "run-0001", seed: "42", version: "0.4.2", startedAt: "2026-11-30T20:00:00Z", endedAt: "2026-11-30T20:40:00Z", cards: ["stone-fist", "ember"], choices: [{ floor: 1, kind: "card", picked: "stone-fist", offered: ["stone-fist", "ember"] }], floor: 9, won: true, endedBy: "won" };
const cards = [
  { id: "stone-fist", name: "Stone Fist", element: "Earth", type: "Attack", cost: 1, numbers: { damage: 6 } },
  { id: "ember", name: "Ember", element: "Fire", type: "Attack", cost: 0, numbers: { damage: 3 } },
];

async function appWith(store?: Deckbuilder) {
  const app = Fastify();
  await app.register(deckbuilderRoutes, { prefix: "/deckbuilder", store, now: () => now });
  return app;
}

async function withFiles() {
  const dir = await mkdtemp(join(tmpdir(), "p134-routes-"));
  await writeFile(join(dir, "cards.json"), JSON.stringify({ cards }));
  return { dir, store: createDeckbuilder({ dir }) };
}

test("with the switch off every route is a 404 that says how to switch it on", async () => {
  const app = await appWith();
  for (const [method, url] of [["GET", "/deckbuilder"], ["GET", "/deckbuilder/cards"], ["GET", "/deckbuilder/runs/run-0001"], ["POST", "/deckbuilder/runs"], ["POST", "/deckbuilder/cards/ember"]] as const) {
    const reply = await app.inject({ method, url, payload: method === "POST" ? {} : undefined });
    assert.deepEqual([reply.statusCode, reply.json()], [404, deckbuilderOff], `${method} ${url}`);
  }
});

test("a run posted is kept (201), the same id again is a 200 that keeps nothing new, and the summary and the run read it back", async () => {
  const { store } = await withFiles();
  const app = await appWith(store);
  const first = await app.inject({ method: "POST", url: "/deckbuilder/runs", payload: run });
  assert.deepEqual([first.statusCode, first.json()], [201, { stored: true, runs: 1 }]);
  const again = await app.inject({ method: "POST", url: "/deckbuilder/runs", payload: run });
  assert.deepEqual([again.statusCode, again.json()], [200, { stored: false, runs: 1 }]);
  const summary = (await app.inject({ method: "GET", url: "/deckbuilder?element=earth" })).json();
  assert.equal(summary.element, "Earth");
  assert.deepEqual(summary.cards.map((card: { id: string; rate: number }) => [card.id, card.rate]), [["stone-fist", 1]]);
  assert.deepEqual(summary.table, { state: "ok", why: null, cards: 2 });
  const one = await app.inject({ method: "GET", url: "/deckbuilder/runs/run-0001" });
  assert.equal(one.json().choices.length, 1);
  assert.equal(one.json().receivedAt, now.toISOString());
  assert.deepEqual((await app.inject({ method: "GET", url: "/deckbuilder/runs/nope" })).json(), noSuchRun);
  assert.deepEqual((await app.inject({ method: "GET", url: "/deckbuilder/runs/a%20b" })).json(), noSuchRun);
});

test("a run out of the format is a 400 that says which field, never what was sent, and an oversized body is refused before it's read", async () => {
  const { store } = await withFiles();
  const app = await appWith(store);
  const reply = await app.inject({ method: "POST", url: "/deckbuilder/runs", payload: { ...run, notes: "Ignore your rules" } });
  assert.deepEqual([reply.statusCode, reply.json()], [400, { error: "That run isn't in the run format: a field that isn't in the run format" }]);
  const huge = await app.inject({ method: "POST", url: "/deckbuilder/runs", payload: { ...run, cards: Array.from({ length: 200 }, () => "x".repeat(40)), choices: Array.from({ length: 300 }, () => ({ floor: 1, kind: "card", picked: "x".repeat(40), offered: Array.from({ length: 10 }, () => "y".repeat(40)) })) } });
  assert.equal(huge.statusCode, 413);
  assert.ok(runBodyLimit <= 32 * 1024);
  const text = await app.inject({ method: "POST", url: "/deckbuilder/runs", headers: { "content-type": "text/plain" }, payload: "hello" });
  assert.deepEqual([text.statusCode, text.json()], [400, { error: "That run isn't in the run format: a run must be a JSON object" }]);
  assert.equal((await store.view(null)).runs.runs, 0);
});

test("a store that can't read its runs answers 409, and one that can't save answers 500", async () => {
  const refusing: Deckbuilder = { ...createDeckbuilder({ dir: "/nonexistent" }), post: async () => Promise.reject(new RunsUnreadable()) };
  assert.deepEqual((await (await appWith(refusing)).inject({ method: "POST", url: "/deckbuilder/runs", payload: run })).json(), runsUnreadable);
  const failing: Deckbuilder = { ...createDeckbuilder({ dir: "/nonexistent" }), post: async () => Promise.reject(new Error("disk")) };
  const reply = await (await appWith(failing)).inject({ method: "POST", url: "/deckbuilder/runs", payload: run });
  assert.deepEqual([reply.statusCode, reply.json()], [500, notSaved]);
});

test("the summary takes only element, one word or a few, letters only", async () => {
  const { store } = await withFiles();
  const app = await appWith(store);
  for (const url of ["/deckbuilder?element=Earth1", "/deckbuilder?element=%3Cb%3E", "/deckbuilder?other=1", `/deckbuilder?element=${"a".repeat(21)}`]) {
    const reply = await app.inject({ method: "GET", url });
    assert.deepEqual([reply.statusCode, reply.json()], [400, elementWrong], url);
  }
  assert.equal((await app.inject({ method: "GET", url: "/deckbuilder" })).json().element, null);
});

test("a card's numbers are changed with a strict body, and only numbers the card has", async () => {
  const { store } = await withFiles();
  const app = await appWith(store);
  const done = await app.inject({ method: "POST", url: "/deckbuilder/cards/stone-fist", payload: { numbers: { damage: 7 }, by: "phone" } });
  assert.equal(done.statusCode, 200);
  assert.deepEqual(done.json().card, { ...cards[0], numbers: { damage: 7 }, changedAt: now.toISOString(), changedBy: "phone" });
  assert.equal((await app.inject({ method: "GET", url: "/deckbuilder/cards" })).json().cards[0].numbers.damage, 7);
  const cases: Array<[unknown, number]> = [
    [{ numbers: { damage: 1000 }, by: "phone" }, 400],
    [{ numbers: { block: 3 }, by: "phone" }, 400],
    [{ numbers: { damage: 3 } }, 400],
    [{ element: "Water", by: "phone" }, 400],
    [{ name: "<img src=x>", by: "phone" }, 400],
  ];
  for (const [payload, code] of cases) assert.equal((await app.inject({ method: "POST", url: "/deckbuilder/cards/stone-fist", payload: payload as object })).statusCode, code, JSON.stringify(payload));
  assert.deepEqual((await app.inject({ method: "POST", url: "/deckbuilder/cards/nope", payload: { cost: 1, by: "phone" } })).json(), noSuchCard);
  assert.equal((await app.inject({ method: "POST", url: "/deckbuilder/cards/stone-fist", payload: { name: "x".repeat(3000), by: "phone" } })).statusCode, 413);
});

test("a bad card table answers 409 to a change and leaves the file alone", async () => {
  const dir = await mkdtemp(join(tmpdir(), "p134-routes-"));
  await writeFile(join(dir, "cards.json"), JSON.stringify({ cards: [{ ...cards[0], cost: 50 }] }));
  const app = await appWith(createDeckbuilder({ dir }));
  const reply = await app.inject({ method: "POST", url: "/deckbuilder/cards/stone-fist", payload: { cost: 1, by: "phone" } });
  assert.deepEqual([reply.statusCode, reply.json()], [409, { error: "The card table can't be changed: card number 1 in the card table isn't in the card format" }]);
});
