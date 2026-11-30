import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { barsAskEveryMs, barsEveryMs, barsOffWaitMs, earsLevel, levelOf, levelToHub, relayBars, type SendLevel } from "./music-bars.js";

test("a level from ears is a whole number from 0 to 100 or null, alone", () => {
  for (const level of [0, 7, 100, null]) assert.equal(levelOf({ level }), level);
  for (const body of [null, [], 5, {}, { level: 101 }, { level: -1 }, { level: 0.5 }, { level: "3" }, { level: 3, text: "x" }]) assert.equal(levelOf(body), undefined, JSON.stringify(body));
});

function scripted(answers: ({ wanted: boolean } | "off" | Error)[], levels: (number | null | "off")[] = []) {
  const sent: (number | null)[] = [];
  const gaps: number[] = [];
  let reads = 0;
  const stop = { relay: null as ReturnType<typeof relayBars> | null };
  const send: SendLevel = async (level) => {
    sent.push(level);
    const answer = answers.shift();
    if (answer === undefined) {
      stop.relay?.close();
      return { wanted: false };
    }
    if (answer instanceof Error) throw answer;
    return answer;
  };
  stop.relay = relayBars({
    read: async () => {
      reads++;
      return levels.shift() ?? null;
    },
    send,
    pause: async (ms) => void gaps.push(ms),
  });
  return { sent, gaps, reads: () => reads, done: stop.relay.done };
}

test("until a screen wants the bars, ears isn't asked, and Jarvis only tells the hub null every 5 seconds", async () => {
  const run = scripted([{ wanted: false }, { wanted: false }]);
  await run.done;
  assert.equal(run.reads(), 0);
  assert.deepEqual(run.sent, [null, null, null]);
  assert.deepEqual(run.gaps.slice(0, 2), [barsAskEveryMs, barsAskEveryMs]);
});

test("while a screen wants them, ears's level goes to the hub every 250 ms, and when it stops, so does reading ears", async () => {
  const run = scripted([{ wanted: true }, { wanted: true }, { wanted: true }, { wanted: false }], [12, null, 80]);
  await run.done;
  assert.deepEqual(run.sent, [null, 12, null, 80, null]);
  assert.equal(run.reads(), 3);
  assert.deepEqual(run.gaps.slice(0, 4), [barsEveryMs, barsEveryMs, barsEveryMs, barsAskEveryMs]);
});

test("the hub's switch off waits a minute, ears's setting off or a failure goes back to every 5 seconds without reading ears", async () => {
  const run = scripted(["off", { wanted: true }, { wanted: true }, new Error("down"), { wanted: true }], ["off"]);
  await run.done;
  assert.deepEqual(run.gaps.slice(0, 4), [barsOffWaitMs, barsEveryMs, barsAskEveryMs, barsAskEveryMs]);
  assert.deepEqual(run.sent, [null, null, null, null, null, null]);
  assert.equal(run.reads(), 2, "ears is read once when wanted and off, and again only after the hub wants it once more");
});

async function stand(handle: (request: IncomingMessage, body: string, response: ServerResponse) => void) {
  const server = createServer((request, response) => {
    let body = "";
    request.on("data", (piece) => (body += piece));
    request.on("end", () => handle(request, body, response));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, close: () => new Promise((resolve) => server.close(resolve)) };
}

test("ears is asked GET /loudness with its token, a 404 is off, and anything but a level is refused", async () => {
  const seen: string[] = [];
  let reply: [number, unknown] = [200, { level: 33 }];
  const ears = await stand((request, _body, response) => {
    seen.push(`${request.method} ${request.url} ${request.headers.authorization}`);
    response.writeHead(reply[0], { "content-type": "application/json" }).end(JSON.stringify(reply[1]));
  });
  const read = earsLevel("ears-token", ears.url);
  const signal = new AbortController().signal;
  assert.equal(await read(signal), 33);
  assert.deepEqual(seen, ["GET /loudness Bearer ears-token"]);
  reply = [404, { error: "No such route" }];
  assert.equal(await read(signal), "off");
  reply = [200, { level: 33, sound: [1, 2] }];
  await assert.rejects(read(signal), /without a level/);
  reply = [401, {}];
  await assert.rejects(read(signal), /ears answered 401/);
  await ears.close();
});

test("the hub gets POST /wall/loudness with only the level, and its answer says whether a screen wants it", async () => {
  const seen: string[] = [];
  let reply: [number, unknown] = [200, { wanted: true }];
  const hub = await stand((request, body, response) => {
    seen.push(`${request.method} ${request.url} ${request.headers.authorization} ${body}`);
    response.writeHead(reply[0], { "content-type": "application/json" }).end(JSON.stringify(reply[1]));
  });
  const send = levelToHub("hub-token", hub.url);
  const signal = new AbortController().signal;
  assert.deepEqual(await send(41, signal), { wanted: true });
  assert.deepEqual(seen, ['POST /wall/loudness Bearer hub-token {"level":41}']);
  reply = [200, { wanted: "yes" }];
  assert.deepEqual(await send(null, signal), { wanted: false });
  reply = [404, {}];
  assert.equal(await send(null, signal), "off");
  reply = [429, {}];
  await assert.rejects(send(1, signal), /429/);
  await hub.close();
});
