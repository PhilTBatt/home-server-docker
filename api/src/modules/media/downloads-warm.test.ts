import assert from "node:assert/strict";
import { afterEach, mock, test, type TestContext } from "node:test";
import Fastify from "fastify";
import { downloadsWarm, media } from "./routes.js";

const hash = "0123456789abcdef0123456789abcdef01234567";
const listUrl = "http://qbittorrent:8081/api/v2/torrents/info?filter=downloading";

afterEach(() => {
  mock.restoreAll();
});

function bench(t: TestContext) {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_800_000_000_000 });
  const qbit = { state: "downloading", status: 200, listed: 0, sent: [] as string[] };
  mock.method(globalThis, "fetch", async (url: string) => {
    qbit.sent.push(url.replace("http://qbittorrent:8081/api/v2/torrents/", "").replace("http://jellyfin:8096/", "jellyfin:"));
    if (url === listUrl) qbit.listed += 1;
    if (url.startsWith("http://jellyfin:8096/Items/Counts")) return Response.json({ MovieCount: 1, SeriesCount: 2, EpisodeCount: 3 });
    if (url.startsWith("http://jellyfin:8096/")) return new Response(null, { status: 204 });
    if (!url.includes("/torrents/info")) {
      qbit.state = url.endsWith("/stop") ? "stoppedDL" : "downloading";
      return new Response(null, { status: 200 });
    }
    return qbit.status === 200 ? Response.json([{ name: `Asked ${qbit.listed}`, progress: 0.5, dlspeed: 0, eta: 60, state: qbit.state, hash }]) : new Response(null, { status: qbit.status });
  });
  const app = Fastify();
  app.register(media, { prefix: "/media", qbitApiKey: "test-qbit-key", jellyfinApiKey: "test-jellyfin-key" });
  t.after(() => app.close());
  const list = async () => {
    const response = await app.inject({ method: "GET", url: "/media/downloads" });
    return response.statusCode === 200 ? (response.json() as { name: string; state: string }[]).map((one) => `${one.name}, ${one.state}`) : response.statusCode;
  };
  const settled = () => new Promise((done) => setImmediate(done));
  return { app, qbit, list, settled, pass: (ms: number) => t.mock.timers.tick(ms) };
}

test("two asks for the downloads inside a second ask qBittorrent once and get the same list", async (t) => {
  const { qbit, list, pass } = bench(t);
  assert.deepEqual(await list(), ["Asked 1, downloading"]);
  pass(downloadsWarm.goodMs - 1);
  assert.deepEqual(await list(), ["Asked 1, downloading"]);
  assert.equal(qbit.listed, 1);
});

test("several screens asking for the downloads at the same moment share one ask of qBittorrent", async (t) => {
  const { app, qbit } = bench(t);
  const answers = await Promise.all([1, 2, 3, 4].map(() => app.inject({ method: "GET", url: "/media/downloads" })));
  assert.deepEqual(answers.map((answer) => [answer.statusCode, answer.json()[0].name]), [[200, "Asked 1"], [200, "Asked 1"], [200, "Asked 1"], [200, "Asked 1"]]);
  assert.equal(qbit.listed, 1);
});

test("a list of downloads a second old is asked for again", async (t) => {
  const { qbit, list, pass } = bench(t);
  await list();
  pass(downloadsWarm.goodMs);
  assert.deepEqual(await list(), ["Asked 2, downloading"]);
  assert.equal(qbit.listed, 2);
});

test("a page asking every two seconds waits for qBittorrent once: each later list was fetched just before it asked", async (t) => {
  const { qbit, list, pass, settled } = bench(t);
  assert.deepEqual(await list(), ["Asked 1, downloading"]);
  for (const nth of [2, 3, 4]) {
    pass(downloadsWarm.everyMs - downloadsWarm.leadMs - 1);
    assert.equal(qbit.listed, nth - 1, "not before its time");
    pass(1);
    assert.equal(qbit.listed, nth, "fetched with nobody asking");
    await settled();
    pass(downloadsWarm.leadMs);
    assert.deepEqual(await list(), [`Asked ${nth}, downloading`]);
    assert.equal(qbit.listed, nth, "and the ask itself fetched nothing");
  }
});

test("once the page has gone qBittorrent is asked once more and then left alone", async (t) => {
  const { qbit, list, pass, settled } = bench(t);
  await list();
  pass(60_000);
  await settled();
  assert.equal(qbit.listed, 2);
  pass(24 * 60 * 60_000);
  await settled();
  assert.equal(qbit.listed, 2);
});

test("stopping a download forgets the kept list, so the next ask shows it stopped and not the list from before", async (t) => {
  const { app, qbit, list } = bench(t);
  assert.deepEqual(await list(), ["Asked 1, downloading"]);
  assert.equal((await app.inject({ method: "POST", url: `/media/downloads/${hash}/stop` })).statusCode, 200);
  assert.deepEqual(await list(), ["Asked 2, stoppedDL"]);
  assert.deepEqual(await list(), ["Asked 2, stoppedDL"]);
  assert.deepEqual(qbit.sent, ["info?filter=downloading", `info?hashes=${hash}`, "stop", "info?filter=downloading"]);
});

test("starting a download forgets the kept list too", async (t) => {
  const { app, qbit, list } = bench(t);
  qbit.state = "stoppedDL";
  assert.deepEqual(await list(), ["Asked 1, stoppedDL"]);
  assert.equal((await app.inject({ method: "POST", url: `/media/downloads/${hash}/start` })).statusCode, 200);
  assert.deepEqual(await list(), ["Asked 2, downloading"]);
  assert.equal(qbit.listed, 2);
});

test("any change asked of the media routes forgets the kept list, a library scan and one that was refused as well", async (t) => {
  const { app, qbit, list } = bench(t);
  await list();
  assert.equal((await app.inject({ method: "POST", url: "/media/library/scan" })).statusCode, 200);
  await list();
  assert.equal(qbit.listed, 2);
  assert.equal((await app.inject({ method: "POST", url: "/media/downloads/all/stop" })).statusCode, 400);
  await list();
  assert.equal(qbit.listed, 3);
  qbit.status = 403;
  assert.equal((await app.inject({ method: "POST", url: `/media/downloads/${hash}/stop` })).statusCode, 502);
  qbit.status = 200;
  await list();
  assert.equal(qbit.listed, 4);
});

test("reading one download or the library's counts leaves the kept list alone", async (t) => {
  const { app, qbit, list } = bench(t);
  await list();
  assert.equal((await app.inject({ method: "GET", url: `/media/downloads/${hash}` })).statusCode, 200);
  assert.equal((await app.inject({ method: "GET", url: "/media/library" })).statusCode, 200);
  assert.deepEqual(await list(), ["Asked 1, downloading"]);
  assert.equal(qbit.listed, 1);
});

test("a list qBittorrent refused is never kept: the next ask tries again at once, and the good list it gets is kept", async (t) => {
  const { qbit, list } = bench(t);
  qbit.status = 403;
  assert.equal(await list(), 502);
  qbit.status = 200;
  assert.deepEqual(await list(), ["Asked 2, downloading"]);
  assert.deepEqual(await list(), ["Asked 2, downloading"]);
  assert.equal(qbit.listed, 2);
});

test("when qBittorrent stops answering after a good list, the page is told so once that list is a second old", async (t) => {
  const { qbit, list, pass, settled } = bench(t);
  assert.deepEqual(await list(), ["Asked 1, downloading"]);
  qbit.status = 500;
  pass(downloadsWarm.everyMs - downloadsWarm.leadMs);
  await settled();
  assert.equal(qbit.listed, 2, "the fetch of its own failed quietly");
  pass(downloadsWarm.leadMs);
  assert.equal(await list(), 502);
  assert.equal(qbit.listed, 3);
});

test("two hubs never share a kept list of downloads", async (t) => {
  const { qbit, list } = bench(t);
  await list();
  const other = Fastify();
  other.register(media, { prefix: "/media", qbitApiKey: "test-qbit-key", jellyfinApiKey: "test-jellyfin-key" });
  t.after(() => other.close());
  assert.equal((await other.inject({ method: "GET", url: "/media/downloads" })).json()[0].name, "Asked 2");
  assert.deepEqual(await list(), ["Asked 1, downloading"]);
  assert.equal(qbit.listed, 2);
});
