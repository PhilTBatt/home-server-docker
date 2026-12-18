import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { askHubForTour, createTourVoice, mostTourStops, readTour, tourLeastMs, tourOver, tourSettleMs, tourShownMs, type TourPage } from "./tour-voice.js";

const page: TourPage = { stops: [{ id: "hello", from: 0, to: 7, line: "Hello." }, { id: "galaxy", from: 7, to: 20, line: "This is my memory." }, { id: "sky", from: 20, to: 33, line: "This is the sky." }], seconds: 33 };
const tick = () => new Promise((resolve) => setImmediate(resolve));

async function settled() {
  for (let round = 0; round < 20; round++) await tick();
}

function clocked(ask: () => TourPage | null) {
  let at = 1_000_000;
  let asked = 0;
  const closing = new AbortController();
  const waits: { due: number; done: () => void }[] = [];
  const tour = createTourVoice({
    ask: async () => {
      asked++;
      return ask();
    },
    signal: closing.signal,
    now: () => at,
    wait: (ms, signal) =>
      new Promise((resolve) => {
        waits.push({ due: at + ms, done: resolve });
        signal.addEventListener("abort", () => resolve(), { once: true });
      }),
  });
  const said: (string | null)[] = [];
  let hold = false;
  const listening = (async () => {
    for await (const event of tour.events) {
      assert.deepEqual(event, { kind: "tour" });
      if (!hold) said.push(tour.take());
    }
  })();
  return {
    tour,
    said,
    asks: () => asked,
    hold: (on: boolean) => (hold = on),
    async on(seconds: number) {
      at += seconds * 1000;
      for (const one of waits.splice(0)) if (one.due <= at) one.done(); else waits.push(one);
      await settled();
    },
    async end() {
      closing.abort();
      await listening;
    },
  };
}

test("each stop after the hello is said once as it comes up, then over to you", { timeout: 5_000 }, async () => {
  const run = clocked(() => page);
  await settled();
  assert.equal(run.tour.running(), false);
  run.tour.start();
  await settled();
  assert.equal(run.tour.running(), true);
  assert.deepEqual(run.said, [], "the hello is said by the words that opened it");
  await run.on(7);
  assert.deepEqual(run.said, [], "a moment after the stop's picture is up");
  await run.on(tourSettleMs / 1000);
  assert.deepEqual(run.said, ["This is my memory."]);
  await run.on(13);
  assert.deepEqual(run.said, ["This is my memory.", "This is the sky."]);
  await run.on(13);
  assert.deepEqual(run.said, ["This is my memory.", "This is the sky.", tourOver]);
  await run.on(tourShownMs / 1000);
  assert.equal(run.tour.running(), false, "over once the page has gone");
  assert.equal(run.said.length, 3);
  await run.end();
});

test("it says nothing once the page is closed, and nothing after stop", { timeout: 5_000 }, async () => {
  let up: TourPage | null = page;
  const run = clocked(() => up);
  run.tour.start();
  await settled();
  await run.on(8);
  up = null;
  await run.on(13);
  assert.deepEqual(run.said, ["This is my memory."]);
  assert.equal(run.tour.running(), false, "the wall closed it, so stop means stop again");
  up = page;
  run.tour.start();
  await settled();
  run.tour.stop();
  assert.equal(run.tour.running(), false);
  await run.on(60);
  assert.deepEqual(run.said, ["This is my memory."]);
  await run.end();
});

test("starting again starts from the beginning, and only once", { timeout: 5_000 }, async () => {
  const run = clocked(() => page);
  run.tour.start();
  await settled();
  await run.on(5);
  run.tour.start();
  await settled();
  await run.on(3);
  assert.deepEqual(run.said, [], "the first run is gone");
  await run.on(5);
  assert.deepEqual(run.said, ["This is my memory."]);
  await run.end();
});

test("a stop that joins the end late is said before over to you", { timeout: 5_000 }, async () => {
  let up = page;
  const run = clocked(() => up);
  run.tour.start();
  await settled();
  await run.on(8);
  await run.on(13);
  up = { stops: [...page.stops, { id: "live", from: 33, to: 48, line: "And this is live." }], seconds: 48 };
  await run.on(13);
  await run.on(15);
  assert.deepEqual(run.said, ["This is my memory.", "This is the sky.", "And this is live.", tourOver]);
  await run.end();
});

test("a line he couldn't get to in time is dropped, not said over the next stop", { timeout: 5_000 }, async () => {
  const run = clocked(() => page);
  run.tour.start();
  await settled();
  run.hold(true);
  await run.on(8);
  await run.on(12 - tourLeastMs / 1000 + 0.1);
  assert.equal(run.tour.take(), null);
  assert.equal(run.tour.take(), null);
  await run.end();
});

test("a hub that doesn't answer or has no tour up leaves him quiet", { timeout: 5_000 }, async () => {
  const run = clocked(() => null);
  run.tour.start();
  await settled();
  assert.equal(run.tour.running(), false);
  await run.on(60);
  assert.deepEqual(run.said, []);
  await run.end();
});

test("the tour is read strictly, from the hub with his token", async () => {
  const good = { details: { kind: "showoff", seconds: 33, stops: page.stops.map((stop) => ({ ...stop, title: "x", part: "looks" })) } };
  assert.deepEqual(readTour(good), page);
  for (const bad of [{}, { details: null }, { details: { ...good.details, kind: "mum" } }, { details: { ...good.details, seconds: 0 } }, { details: { ...good.details, stops: {} } }, { details: { ...good.details, stops: [{ ...page.stops[0], line: "" }] } }, { details: { ...good.details, stops: [{ ...page.stops[0], line: "x".repeat(161) }] } }, { details: { ...good.details, stops: [{ ...page.stops[0], line: "a\u202eb" }] } }, { details: { ...good.details, stops: [{ ...page.stops[0], to: 34 }] } }, { details: { ...good.details, stops: Array.from({ length: mostTourStops + 1 }, () => page.stops[0]) } }]) assert.equal(readTour(bad), null, JSON.stringify(bad));
  const seen: string[] = [];
  let status = 200;
  const server = createServer((request, response) => {
    seen.push(`${request.method} ${request.url} ${request.headers.authorization}`);
    response.statusCode = status;
    response.end(JSON.stringify(status === 200 ? good : { error: "not open" }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const ask = askHubForTour("fake-token", `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  assert.deepEqual(await ask(new AbortController().signal), page);
  status = 404;
  assert.equal(await ask(new AbortController().signal), null);
  assert.deepEqual(seen, ["GET /wall/pages/showoff Bearer fake-token", "GET /wall/pages/showoff Bearer fake-token"]);
  server.close();
});
