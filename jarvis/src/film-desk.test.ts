import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { filmDesk, filmDeskTimes, readFilmRequest, readHubRead, type FilmRequest, type HubRead } from "./film-desk.js";

const design = { v: 1, name: "Example latch", parts: [{ id: "latch" }] };
const film = { v: 1, name: "Example film", from: { design }, moments: [{ id: "start" }] };
const fresh: FilmRequest = { work: "0123456789abcdef", what: "new", ask: "how an example latch works", film: null, design: null, usd: 2 };
const change: FilmRequest = { ...fresh, what: "change", ask: "make it slower", film };
const open: FilmRequest = { ...fresh, what: "design", ask: "this example latch", design };
const good: HubRead = { read: true, print: "abcdef0123456789abcdef0123456789" };
const never = new AbortController().signal;

type Seen = { line: string; auth: string | undefined; body: string };

async function hub(answer: (line: string, response: ServerResponse, request: IncomingMessage) => void) {
  const seen: Seen[] = [];
  const server = createServer((request, response) => {
    let body = "";
    request.on("data", (piece: Buffer) => (body += piece.toString("utf8")));
    request.on("end", () => {
      const line = `${request.method} ${request.url}`;
      seen.push({ line, auth: request.headers.authorization, body });
      answer(line, response, request);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const close = () => {
    server.closeAllConnections();
    return new Promise((resolve) => server.close(resolve));
  };
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, seen, close };
}

const json = (response: ServerResponse, value: unknown, status = 200) => void response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(value));

test("a request for a film is read strictly: its kind, the words, and a film or a design only where one belongs", () => {
  for (const one of [fresh, change, open]) assert.deepEqual(readFilmRequest(JSON.parse(JSON.stringify(one))), one);
  const bads: unknown[] = [null, [], { ...fresh, work: "../../done" }, { ...fresh, what: "other" }, { ...fresh, extra: 1 }, { ...fresh, ask: "" }, { ...fresh, ask: "x".repeat(301) }, { ...fresh, ask: "a latch\u202e" }, { ...fresh, usd: 0 }, { ...fresh, usd: 500 }, { ...fresh, usd: "2" }, { ...fresh, film }, { ...fresh, design }, { ...change, film: null }, { ...change, film: { ...film, from: { ready: "lock" } } }, { ...change, film: { ...film, v: 2 } }, { ...open, design: null }, { ...open, design: { v: 1, parts: [] } }];
  for (const bad of bads) assert.equal(readFilmRequest(bad), null, JSON.stringify(bad)?.slice(0, 90));
});

test("what the hub made of a film is read strictly: a print it can be kept by, or what stopped it", () => {
  assert.deepEqual(readHubRead(JSON.parse(JSON.stringify(good))), good);
  assert.deepEqual(readHubRead({ read: false, problem: "Moment 2 is on 'x',\nand there's no part called that." }), { read: false, problem: "Moment 2 is on 'x', and there's no part called that." });
  const bads: unknown[] = [null, [good], {}, { read: true }, { read: false }, { read: false, problem: "" }, { read: false, problem: "x", print: "y" }, { read: true, problem: "x" }, { read: false, print: "abc" }, { read: true, print: "" }, { read: true, print: "a b" }, { read: true, print: 7 }, { ...good, good: true }, { ...good, read: "true" }];
  for (const bad of bads) assert.equal(readHubRead(bad), null, JSON.stringify(bad));
});

test("each of the hub's routes is asked with Jarvis's token and exactly what it takes", async () => {
  const answers: Record<string, unknown> = { "GET /system/features": { explainerFilms: true }, "GET /explainer/films/next?able=yes": change, [`POST /explainer/films/${fresh.work}/step`]: { on: true }, [`POST /explainer/films/${fresh.work}/read`]: good, [`POST /explainer/films/${fresh.work}/done`]: { film: "0a1b2c3d" } };
  const home = await hub((line, response) => json(response, answers[line] ?? {}, line in answers ? 200 : 404));
  const desk = filmDesk("example-token", home.url);
  assert.equal(await desk.on(never), true);
  assert.deepEqual(await desk.next(true, never), { status: 200, request: change });
  assert.equal(await desk.step(fresh.work, "looking up", 1, never), 200);
  assert.deepEqual(await desk.read(fresh.work, film, never), { status: 200, read: good });
  assert.deepEqual(await desk.done(fresh.work, { keep: "abcdef0123456789" }, never), { status: 200, film: "0a1b2c3d" });
  assert.deepEqual(await desk.done("ffffffffffffffff", { failed: "spent" }, never), { status: 404, film: null });
  assert.deepEqual(await desk.next(false, never), { status: 404, request: null });
  assert.deepEqual(home.seen.map((one) => one.line), [...Object.keys(answers), "POST /explainer/films/ffffffffffffffff/done", "GET /explainer/films/next?able=no"]);
  assert.ok(home.seen.every((one) => one.auth === "Bearer example-token"));
  assert.deepEqual(home.seen.slice(2, -1).map((one) => JSON.parse(one.body) as unknown), [{ step: "looking up", go: 1 }, { film }, { keep: "abcdef0123456789" }, { failed: "spent" }]);
  await home.close();
});

test("an answer that isn't the hub's own shape is never taken for one, and it's never followed anywhere else", async () => {
  let mode: "odd" | "moved" | "none" | "unread" = "odd";
  const home = await hub((_line, response) => {
    if (mode === "odd") return json(response, { on: 1, film: "../x", explainerFilms: "yes" });
    if (mode === "unread") return json(response, { ...fresh, usd: null });
    if (mode === "moved") return void response.writeHead(307, { location: "/elsewhere" }).end();
    response.writeHead(204).end();
  });
  const desk = filmDesk("example-token", home.url);
  assert.equal(await desk.on(never), false);
  assert.equal(await desk.step(fresh.work, "drawing", 1, never), 0);
  assert.deepEqual(await desk.read(fresh.work, film, never), { status: 200, read: null });
  assert.deepEqual(await desk.done(fresh.work, { keep: "x" }, never), { status: 200, film: null });
  assert.deepEqual(await desk.next(true, never), { status: 200, request: null });
  mode = "unread";
  assert.deepEqual(await desk.next(true, never), { status: 200, request: null, work: fresh.work });
  mode = "none";
  assert.deepEqual(await desk.next(true, never), { status: 204, request: null });
  mode = "moved";
  await assert.rejects(desk.next(true, never));
  await assert.rejects(desk.read(fresh.work, film, never));
  assert.ok(home.seen.every((one) => !one.line.includes("elsewhere")));
  await assert.rejects(async () => desk.step("../../system", "drawing", 1, never));
  await home.close();
});

test("a word to the hub that's called off, or never answered, is let go of", async () => {
  const home = await hub(() => {});
  const off = new AbortController();
  const reading = filmDesk("example-token", home.url).read(fresh.work, film, off.signal);
  while (home.seen.length === 0) await new Promise((resolve) => setTimeout(resolve, 5));
  off.abort();
  await assert.rejects(reading, { name: "AbortError" });
  await assert.rejects(filmDesk("example-token", home.url, { ...filmDeskTimes, read: 60 }).read(fresh.work, film, never), { name: "TimeoutError" });
  await home.close();
});

test("an answer with no end to it is let go of", async () => {
  const home = await hub((_line, response) => {
    response.writeHead(200, { "content-type": "application/json" });
    const piece = Buffer.alloc(1024 * 1024, 32);
    const more = () => {
      while (!response.destroyed && response.write(piece));
      if (!response.destroyed) response.once("drain", more);
    };
    more();
  });
  const desk = filmDesk("example-token", home.url);
  await assert.rejects(desk.next(true, never), /too much/);
  await assert.rejects(desk.read(fresh.work, film, never), /too much/);
  await home.close();
});
