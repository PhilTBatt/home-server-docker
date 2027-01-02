import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { designAnswerIn } from "./design-words.js";
import { failed, hubErrorWhy, hubOddWhy, hubSilentWhy } from "./manner.js";
import { wayOfId } from "./phrase-ways.js";
import { phrases } from "./phrases.js";
import { onThingSize, thingSizeDoes, thingSizeFailedSay, thingSizeWordIn } from "./size-book.js";

const signal = new AbortController().signal;

async function withHub(status: number, body: unknown, run: (url: string, sent: string[]) => Promise<void>): Promise<void> {
  const sent: string[] = [];
  const server = createServer((request, reply) => {
    let text = "";
    request.on("data", (part: Buffer) => (text += part.toString()));
    request.on("end", () => {
      sent.push(`${request.method} ${request.url} ${request.headers.authorization} ${text}`);
      reply.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, sent);
  } finally {
    server.close();
  }
}

test("a thing and its size is heard, with its capitals kept", () => {
  for (const [said, words] of [
    ["Jarvis, my battery box is 73 by 62 by 21.", "my battery box is 73 by 62 by 21"],
    ["My old Nokia is 15.8 cm tall, 7.3 wide and 0.8 deep.", "my old Nokia is 15.8 cm tall 7.3 wide and 0.8 deep"],
    ["my box is 73x62x21mm", "my box is 73 x 62 x 21mm"],
    ["my shelf is 1,200 by 600 mm", "my shelf is 1200 by 600 mm"],
    ["my mug is 8 cm wide", "my mug is 8 cm wide"],
    ["Can you remember my mug is 8 cm wide?", "remember my mug is 8 cm wide"],
    ["the battery box is 73 by 62 by 21", "the battery box is 73 by 62 by 21"],
    ["Got it. My keypad is 69 by 77 mm.", "my keypad is 69 by 77 mm"],
  ]) assert.deepEqual([thingSizeWordIn(said)?.kind, thingSizeWordIn(said)?.words], ["save", words], said);
  for (const said of ["How big is my battery box?", "what size is my phone", "tell me how thick my phone is", "What are my phone's measurements?"]) assert.equal(thingSizeWordIn(said)?.kind, "ask", said);
});

test("what only sounds like a size is left for Claude", () => {
  for (const said of ["my train is 5 minutes late", "my dog is two and a half", "the screen is 1920 by 1080", "the crack is 5 mm wide", "my battery box is 73 by 62 by 21?", "is my box 20 mm wide", "my box is 20", "my walk is 5 metres long", "my glider's best throw is 5 metres", "my brother is 2 metres tall", "my room is 4 by 3 metres", "it is 20 mm wide", "remember the milk", "how big is the moon?", "how big is it?", "make me a box 72 by 60 by 20 mm", `my ${"very ".repeat(60)}box is 20 by 30`]) assert.equal(thingSizeWordIn(said), null, said);
});

test("a saved thing answers how big the model should be, and other answers still don't", () => {
  for (const said of ["Use my battery box.", "it's for my pixel 7", "the 4xAA one", "My phone one.", "my battery box", "for the battery box", "use the battery box"]) assert.equal(designAnswerIn(said, { kind: "size" })?.kind, "size", said);
  for (const said of ["the next one", "the last one", "my sister rang", "my phone is ringing", "the kettle's on", "the kitchen"]) assert.equal(designAnswerIn(said, { kind: "size" }), null, said);
});

test("the hub's own words are said, and what it doesn't know goes to Claude", async () => {
  await withHub(200, { did: "saved", says: "Saved: Mug, 80 mm wide.", sizes: [] }, async (url, sent) => {
    assert.deepEqual(await onThingSize("t", { kind: "save", words: "my mug is 8 cm wide" }, signal, url), { say: "Saved: Mug, 80 mm wide.", note: "a size saved" });
    assert.deepEqual(sent, ['POST /parts/sizes/say Bearer t {"request":"my mug is 8 cm wide"}']);
  });
  const ask = { kind: "ask", words: "how big is my mug" } as const;
  const save = { kind: "save", words: "my mug is 8 cm wide" } as const;
  await withHub(200, { did: "told", says: "Mug: 80 mm wide." }, async (url) => assert.deepEqual(await onThingSize("t", ask, signal, url), { say: "Mug: 80 mm wide." }));
  await withHub(200, { did: "unknown" }, async (url) => assert.equal(await onThingSize("t", ask, signal, url), null));
  await withHub(404, { error: "off" }, async (url) => assert.equal(await onThingSize("t", save, signal, url), null, "an older hub"));
  await withHub(200, { did: "saved" }, async (url) => assert.equal((await onThingSize("t", save, signal, url))?.say, failed(thingSizeFailedSay, hubOddWhy)));
});

test("a full or damaged book and a hub that's down each say so", async () => {
  const save = { kind: "save", words: "my mug is 8 cm wide" } as const;
  await withHub(200, { did: "unsure", says: "Is that how long?" }, async (url) => {
    assert.equal(await onThingSize("t", save, signal, url), null, "words that only might be a size go to Claude");
    assert.deepEqual(await onThingSize("t", { ...save, sure: true }, signal, url), { say: "Is that how long?" });
  });
  await withHub(409, { error: "The saved sizes can't be read" }, async (url) => assert.deepEqual(await onThingSize("t", save, signal, url), { say: failed(thingSizeFailedSay, hubErrorWhy), note: "the hub said: The saved sizes can't be read" }));
  assert.equal((await onThingSize("t", save, signal, "http://127.0.0.1:9"))?.say, failed(thingSizeFailedSay, hubSilentWhy));
  assert.equal(await onThingSize("t", { kind: "ask", words: "how big is my mug" }, signal, "http://127.0.0.1:9"), null);
  assert.equal(await onThingSize(null, save, signal), null);
});

test("both are on the list of what he can do, and the phone is told which", () => {
  const mine = phrases.filter((one) => one.matcher === "thingSizeWordIn");
  assert.deepEqual(mine.map((one) => [one.id, one.kind, wayOfId(one.id)]), [["thing-size", "save", "does"], ["thing-size-ask", "ask", "none"]]);
  for (const one of mine) for (const said of one.says) assert.equal(thingSizeWordIn(said)?.kind, one.kind, said);
  assert.equal(thingSizeDoes({ kind: "save", words: "my mug is 8 cm wide" }), 'save a size: "my mug is 8 cm wide"');
});
