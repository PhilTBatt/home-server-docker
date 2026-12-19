import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { cantDoEntry, phoneLines, phoneLinesMost, type CantDo, type CantDoStore, type PhoneLine } from "./cant-do.js";
import { cantDoOldHub, cantDoToHub, tellCantDo } from "./cant-do-told.js";

const now = new Date("2026-12-19T12:00:00.000Z");
const ago = (days: number) => new Date(now.getTime() - days * 86_400_000);

function memoryStore(start: CantDo[] = []): CantDoStore & { entries: CantDo[] } {
  const entries = [...start];
  return {
    entries,
    async add(entry) {
      entries.push(entry);
    },
    async all() {
      return [...entries];
    },
    async clear() {
      entries.length = 0;
    },
  };
}

async function settled(until: () => boolean) {
  for (let at = 0; at < 200 && !until(); at++) await new Promise((resolve) => setTimeout(resolve, 2));
}

test("the phone gets the last 30 days grouped, most asked first, without what he doubted or anything older", () => {
  const entries = [
    cantDoEntry("cant", "Dim the lamp", "I can't reach the lamp.", ago(2)),
    cantDoEntry("cant", "dim the lamp", "I can't do that from here.", ago(1)),
    cantDoEntry("misheard", "play the radio", null, ago(3)),
    cantDoEntry("doubted", "the TV said this", "I can't.", ago(1)),
    cantDoEntry("failed", "book a table", null, ago(31)),
  ];
  assert.deepEqual(phoneLines(entries, now), [
    { asked: "Dim the lamp", kind: "cant", times: 2, last: ago(1).toISOString(), said: "I can't do that from here." },
    { asked: "play the radio", kind: "misheard", times: 1, last: ago(3).toISOString(), said: null },
  ]);
  assert.ok(!JSON.stringify(phoneLines(entries, now)).includes("TV"));
  const many = Array.from({ length: 40 }, (_, at) => cantDoEntry("cant", `thing ${at}`, null, ago(1)));
  assert.equal(phoneLines(many, now).length, phoneLinesMost);
});

test("he sends the list as he starts, again whenever it changes, and the hub gets his token and the lines only", { timeout: 5_000 }, async (t) => {
  const got: { method: string; url: string; auth: string; body: unknown }[] = [];
  const server = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk) => (body += chunk));
    request.on("end", () => {
      got.push({ method: request.method ?? "", url: request.url ?? "", auth: request.headers.authorization ?? "", body: JSON.parse(body) });
      response.setHeader("content-type", "application/json");
      response.end('{"kept":1}');
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const send = cantDoToHub("fake-token", `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  const inner = memoryStore([cantDoEntry("cant", "dim the lamp", "I can't.", ago(1))]);
  const teller = tellCantDo({ store: inner, send, note: () => {}, now: () => now });
  t.after(() => teller.close());
  await settled(() => got.length >= 1);
  assert.deepEqual(got[0], { method: "PUT", url: "/cant-do", auth: "Bearer fake-token", body: { lines: [{ asked: "dim the lamp", kind: "cant", times: 1, last: ago(1).toISOString(), said: "I can't." }] } });
  await teller.store.add(cantDoEntry("failed", "book a table", null, ago(0)));
  await settled(() => got.length >= 2);
  assert.deepEqual((got[1].body as { lines: PhoneLine[] }).lines.map((line) => line.asked), ["book a table", "dim the lamp"]);
  assert.equal(inner.entries.length, 2, "his own list is still written the same way");
  await teller.store.clear();
  await settled(() => got.length >= 3);
  assert.deepEqual(got[2].body, { lines: [] });
});

test("a hub that can't take it is tried again later, said once, and a change while it's failing is sent straight away", { timeout: 5_000 }, async (t) => {
  const notes: string[] = [];
  let tries = 0;
  let working = false;
  const sent: (readonly PhoneLine[])[] = [];
  const store = memoryStore();
  const teller = tellCantDo({
    store,
    send: async (lines) => {
      tries += 1;
      if (!working) throw new Error("the hub said: nope");
      sent.push(lines);
    },
    note: (line) => notes.push(line),
    now: () => now,
    everyMs: 10,
  });
  t.after(() => teller.close());
  await settled(() => tries >= 3);
  assert.ok(tries >= 3, "tried again by itself");
  assert.deepEqual(notes, ["couldn't send the can't-do list to the hub for the phone: the hub said: nope; trying again every 1 minutes"]);
  working = true;
  await teller.store.add(cantDoEntry("cant", "dim the lamp", null, ago(0)));
  await settled(() => sent.length >= 1);
  assert.equal(sent.at(-1)?.[0]?.asked, "dim the lamp");
  assert.match(notes.at(-1) ?? "", /^sent the can't-do list to the hub for the phone again: 1 line$/);
  const after = tries;
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.equal(tries, after, "once it's sent, it waits for the next change");
});

test("an older hub without the list is named, and nothing is sent after closing", async (t) => {
  const server = createServer((_request, response) => {
    response.statusCode = 404;
    response.setHeader("content-type", "application/json");
    response.end('{"message":"Route PUT:/cant-do not found","error":"Not Found","statusCode":404}');
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const send = cantDoToHub("fake-token", `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  await assert.rejects(send([], AbortSignal.timeout(2_000)), new Error(cantDoOldHub));
  let sends = 0;
  const teller = tellCantDo({ store: memoryStore(), send: async () => void (sends += 1), note: () => {} });
  teller.close();
  await teller.told();
  await teller.store.add(cantDoEntry("cant", "dim the lamp", null, now));
  assert.ok(sends <= 1);
});
