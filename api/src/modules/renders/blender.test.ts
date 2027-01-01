import assert from "node:assert/strict";
import { createServer as createHttpServer } from "node:http";
import { createServer } from "node:net";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { Readable } from "node:stream";
import { test } from "node:test";
import { binaryStl } from "../modellibrary/fixtures.js";
import { labJpg, labMp4 } from "../lab/blender-files.js";
import { askOverHttp, blenderUrl, createBlender, isPicture, renderFrames, renderWaitMs, type BlenderFailure } from "./blender.js";
import { standInBlender } from "./test-kit.js";

const stl = binaryStl(12);
const never = () => new AbortController().signal;
const body = () => ({ data: stl, bytes: stl.length });

test("the container is asked at its own name on the pictures network, and waited for a little longer than it gives itself", () => {
  assert.equal(blenderUrl, "http://blender:8080");
  assert.ok(renderWaitMs.still > 6 * 60_000 && renderWaitMs.turn > 30 * 60_000);
  assert.deepEqual(renderFrames, { still: 1, turn: 72 });
});

test("a model goes as bytes with its length, its kind and its colour, from memory or from a file as it's read, and a picture or a film comes back", async () => {
  const standIn = await standInBlender();
  const blender = createBlender({ url: standIn.url });
  const still = await blender.render("still", body(), "#E2572B", never());
  const turn = await blender.render("turn", { data: Readable.from([stl.subarray(0, 100), stl.subarray(100)]), bytes: stl.length }, "#8c97a3", never());
  assert.ok("data" in still && still.data.equals(labJpg));
  assert.ok("data" in turn && turn.data.equals(labMp4));
  assert.deepEqual(standIn.sent.map((one) => [one.kind, one.colour, one.type, one.length, one.body.equals(stl)]), [["still", "E2572B", "application/octet-stream", stl.length, true], ["turn", "8c97a3", "application/octet-stream", stl.length, true]]);
  await standIn.close();
});

test("each refusal is known by what the container said, and nothing it logged comes with it", async () => {
  const standIn = await standInBlender();
  const blender = createBlender({ url: standIn.url });
  const all: [number, string, BlenderFailure][] = [[429, "busy", "busy"], [503, "no room", "no room"], [413, "too big", "too big"], [422, "bad model", "bad model"], [422, "too detailed", "too detailed"], [422, "too slow", "too slow"], [422, "render failed", "render failed"], [422, "something new", "render failed"], [400, "bad request", "render failed"], [404, "not found", "not running"]];
  for (const [status, error, failed] of all) {
    standIn.refuse = { status, error, log: "words from a model" };
    assert.deepEqual(await blender.render("still", body(), "#8c97a3", never()), { failed }, `${status} ${error}`);
  }
  await standIn.close();
});

test("a refusal sent before the whole model has arrived is still heard, even when the line drops straight after", async () => {
  const early = createHttpServer((_request, response) => void response.writeHead(503, { "content-type": "application/json", "content-length": 500, connection: "close" }).write("{", () => setTimeout(() => response.destroy(), 20)));
  early.listen(0, "127.0.0.1");
  await once(early, "listening");
  const big = Buffer.alloc(30 * 1024 * 1024);
  assert.deepEqual(await createBlender({ url: `http://127.0.0.1:${(early.address() as AddressInfo).port}` }).render("still", { data: big, bytes: big.length }, "#8c97a3", never()), { failed: "no room" });
  early.closeAllConnections();
  early.close();
});

test("what comes back is kept only if it's the kind of file that was asked for", async () => {
  assert.equal(isPicture("still", "image/jpeg", labJpg), true);
  assert.equal(isPicture("turn", "video/mp4", labMp4), true);
  for (const [kind, type, data] of [["still", "image/jpeg", labMp4], ["still", "text/html", labJpg], ["turn", "video/mp4", labJpg], ["turn", "image/jpeg", labMp4], ["still", "image/jpeg", Buffer.alloc(0)]] as const) assert.equal(isPicture(kind, type, data), false);
  const odd = createBlender({ ask: async () => ({ status: 200, type: "image/jpeg", body: Readable.from([Buffer.from("<html>")]) }) });
  assert.deepEqual(await odd.render("still", body(), "#8c97a3", never()), { failed: "render failed" });
  const endless = createBlender({ ask: async () => ({ status: 200, type: "image/jpeg", body: (async function* () { for (;;) yield Buffer.alloc(1024 * 1024, 0xff); })() }) });
  assert.deepEqual(await endless.render("still", body(), "#8c97a3", never()), { failed: "render failed" });
});

test("not there, cut off half way and too long are told apart, and hanging up reaches the container", async () => {
  const gone = createBlender({ url: "http://blender:8080" });
  assert.deepEqual([await gone.render("still", body(), "#8c97a3", never()), await gone.progress(), await gone.running()], [{ failed: "not running" }, null, false]);
  const cutter = createServer((socket) => void socket.once("data", () => socket.destroy()));
  cutter.listen(0, "127.0.0.1");
  await once(cutter, "listening");
  assert.deepEqual(await createBlender({ url: `http://127.0.0.1:${(cutter.address() as AddressInfo).port}` }).render("still", body(), "#8c97a3", never()), { failed: "cut off" });
  cutter.close();
  const standIn = await standInBlender();
  standIn.holding = true;
  assert.deepEqual(await createBlender({ url: standIn.url, waitMs: { still: 60, turn: 60 } }).render("still", body(), "#8c97a3", never()), { failed: "too slow" });
  const stopper = new AbortController();
  const drawing = createBlender({ url: standIn.url }).render("turn", body(), "#8c97a3", stopper.signal);
  while (!standIn.waiting() || standIn.hungUp < 1) await new Promise((resolve) => setTimeout(resolve, 2));
  stopper.abort();
  assert.ok("failed" in (await drawing));
  while (standIn.hungUp < 2) await new Promise((resolve) => setTimeout(resolve, 2));
  await standIn.close();
});

test("the render is asked without fetch, which gives up on a reply that takes over five minutes, and with no connection kept between asks", async () => {
  const text = askOverHttp.toString();
  assert.ok(!text.includes("fetch(") && text.includes("agent: false"));
  const standIn = await standInBlender();
  standIn.progress = { busy: true, done: 30, of: 72 };
  const blender = createBlender({ url: standIn.url });
  assert.deepEqual([await blender.progress(), await blender.running()], [{ busy: true, done: 30, of: 72 }, true]);
  standIn.progress = { busy: true, done: -1, of: 72 };
  assert.equal(await blender.progress(), null);
  standIn.healthy = false;
  assert.equal(await blender.running(), false);
  await standIn.close();
});
