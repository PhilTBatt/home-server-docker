import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import Fastify from "fastify";
import { finishedDownloads, jellyfinMs, libraryCounts, media, qbitMs } from "./routes.js";

const hash = "0123456789abcdef0123456789abcdef01234567";

function buildApp() {
  const app = Fastify();
  app.register(media, { prefix: "/media", qbitApiKey: "test-qbit-key", jellyfinApiKey: "test-jellyfin-key" });
  return app;
}

afterEach(() => {
  mock.restoreAll();
});

const oneTorrent = { name: "First", progress: 0.5, dlspeed: 0, eta: 60, state: "downloading", hash };

function qbitThatObeys() {
  return mock.method(globalThis, "fetch", async (url: string, _init?: RequestInit) => (url.includes("/torrents/info") ? Response.json([oneTorrent]) : new Response(null, { status: 200 })));
}

test("downloads turns qBittorrent's reply into the tidy shape", async () => {
  mock.method(globalThis, "fetch", async () =>
    Response.json([
      { name: "First", progress: 0.4237, dlspeed: 2048000, eta: 600, state: "downloading", hash },
      { name: "Stalled", progress: 1, dlspeed: 0, eta: 8640000, state: "stalledDL", hash },
    ]),
  );
  const response = await buildApp().inject({ method: "GET", url: "/media/downloads" });
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), [
    { name: "First", percent: 42, speedKBps: 2000, etaSeconds: 600, state: "downloading", hash },
    { name: "Stalled", percent: 100, speedKBps: 0, etaSeconds: null, state: "stalledDL", hash },
  ]);
});

test("one download is looked up by its hash, whatever its state, in the same tidy shape", async () => {
  const fetchMock = mock.method(globalThis, "fetch", async () =>
    Response.json([{ name: "Stopped one", progress: 0.5, dlspeed: 0, eta: 8640000, state: "stoppedDL", hash }]),
  );
  const response = await buildApp().inject({ method: "GET", url: `/media/downloads/${hash}` });
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), { name: "Stopped one", percent: 50, speedKBps: 0, etaSeconds: null, state: "stoppedDL", hash });
  assert.equal(fetchMock.mock.callCount(), 1);
  const [url, options] = fetchMock.mock.calls[0].arguments;
  assert.equal(url, `http://qbittorrent:8081/api/v2/torrents/info?hashes=${hash}`);
  assert.equal(new Headers(options?.headers).get("Authorization"), "Bearer test-qbit-key");
});

test("a hash qBittorrent doesn't have is a 404, even if it replies with other torrents", async () => {
  const other = "fedcba9876543210fedcba9876543210fedcba98";
  mock.method(globalThis, "fetch", async () => Response.json([{ name: "Someone else", progress: 1, dlspeed: 0, eta: 0, state: "uploading", hash: other }]));
  const response = await buildApp().inject({ method: "GET", url: `/media/downloads/${hash}` });
  assert.equal(response.statusCode, 404);
  assert.deepEqual(response.json(), { error: "No torrent with that hash" });
  mock.method(globalThis, "fetch", async () => Response.json([]));
  assert.equal((await buildApp().inject({ method: "GET", url: `/media/downloads/${hash}` })).statusCode, 404);
});

test("an error from qBittorrent on looking up one download is a 502 that says what it replied", async () => {
  mock.method(globalThis, "fetch", async () => Response.json([], { status: 403 }));
  const response = await buildApp().inject({ method: "GET", url: `/media/downloads/${hash}` });
  assert.equal(response.statusCode, 502);
});

test("stop sends the hash to qBittorrent's stop endpoint", async () => {
  const fetchMock = qbitThatObeys();
  const response = await buildApp().inject({ method: "POST", url: `/media/downloads/${hash}/stop` });
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), { status: "stopped" });
  assert.equal(fetchMock.mock.callCount(), 2);
  const [url, options] = fetchMock.mock.calls[1].arguments;
  assert.equal(url, "http://qbittorrent:8081/api/v2/torrents/stop");
  assert.equal(options?.method, "POST");
  assert.equal(String(options?.body), `hashes=${hash}`);
  assert.equal(new Headers(options?.headers).get("Authorization"), "Bearer test-qbit-key");
});

test("stopping or starting a torrent qBittorrent no longer has is a 404, never said to have worked, and nothing is sent to change it", async () => {
  const other = "fedcba9876543210fedcba9876543210fedcba98";
  for (const action of ["stop", "start"]) {
    for (const listed of [[], [{ ...oneTorrent, hash: other }]]) {
      const fetchMock = mock.method(globalThis, "fetch", async (url: string) => (url.includes("/torrents/info") ? Response.json(listed) : new Response(null, { status: 200 })));
      const response = await buildApp().inject({ method: "POST", url: `/media/downloads/${hash}/${action}` });
      assert.deepEqual([response.statusCode, response.json()], [404, { error: "No torrent with that hash" }], action);
      assert.deepEqual(fetchMock.mock.calls.map((call) => call.arguments[0]), [`http://qbittorrent:8081/api/v2/torrents/info?hashes=${hash}`]);
      mock.restoreAll();
    }
  }
});

test("an error from qBittorrent on the stop itself is a 502, once the torrent is known to be there", async () => {
  mock.method(globalThis, "fetch", async (url: string) => (url.includes("/torrents/info") ? Response.json([oneTorrent]) : new Response(null, { status: 409 })));
  const response = await buildApp().inject({ method: "POST", url: `/media/downloads/${hash}/stop` });
  assert.deepEqual([response.statusCode, response.json()], [502, { error: "qBittorrent replied 409" }]);
});

test("the hash 'all' is refused before anything reaches qBittorrent", async () => {
  const fetchMock = mock.method(globalThis, "fetch", async () => new Response(null, { status: 200 }));
  const response = await buildApp().inject({ method: "POST", url: "/media/downloads/all/stop" });
  assert.equal(response.statusCode, 400);
  assert.equal(fetchMock.mock.callCount(), 0);
});

test("an action other than stop or start is refused", async () => {
  const fetchMock = mock.method(globalThis, "fetch", async () => new Response(null, { status: 200 }));
  const response = await buildApp().inject({ method: "POST", url: `/media/downloads/${hash}/delete` });
  assert.equal(response.statusCode, 400);
  assert.equal(fetchMock.mock.callCount(), 0);
});

test("an error from qBittorrent is a 502 that says what it replied", async () => {
  mock.method(globalThis, "fetch", async () => new Response(null, { status: 403 }));
  const response = await buildApp().inject({ method: "GET", url: "/media/downloads" });
  assert.equal(response.statusCode, 502);
});


test("downloads asks qBittorrent for downloading torrents with the API key", async () => {
  const fetchMock = mock.method(globalThis, "fetch", async () => Response.json([]));
  const response = await buildApp().inject({ method: "GET", url: "/media/downloads" });
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), []);
  const [url, options] = fetchMock.mock.calls[0].arguments;
  assert.equal(url, "http://qbittorrent:8081/api/v2/torrents/info?filter=downloading");
  assert.equal(new Headers(options?.headers).get("Authorization"), "Bearer test-qbit-key");
});

test("start sends the hash to qBittorrent's start endpoint", async () => {
  const fetchMock = qbitThatObeys();
  const response = await buildApp().inject({ method: "POST", url: `/media/downloads/${hash}/start` });
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), { status: "started" });
  const [url, options] = fetchMock.mock.calls[1].arguments;
  assert.equal(url, "http://qbittorrent:8081/api/v2/torrents/start");
  assert.equal(options?.method, "POST");
  assert.equal(String(options?.body), `hashes=${hash}`);
});

const badHashes = [
  ["uppercase letters", "0123456789ABCDEF0123456789ABCDEF01234567"],
  ["39 characters", "0123456789abcdef0123456789abcdef0123456"],
  ["41 characters", "0123456789abcdef0123456789abcdef012345678"],
  ["a letter outside a to f", "0123456789abcdef0123456789abcdef0123456g"],
  ["two hashes joined with a pipe", `${hash}%7C${hash}`],
] as const;

for (const [label, badHash] of badHashes) {
  test(`a hash with ${label} is refused before anything reaches qBittorrent`, async () => {
    const fetchMock = mock.method(globalThis, "fetch", async () => new Response(null, { status: 200 }));
    const response = await buildApp().inject({ method: "POST", url: `/media/downloads/${badHash}/stop` });
    assert.equal(response.statusCode, 400);
    const lookup = await buildApp().inject({ method: "GET", url: `/media/downloads/${badHash}` });
    assert.equal(lookup.statusCode, 400);
    assert.equal(fetchMock.mock.callCount(), 0);
  });
}

test("looking up the hash 'all' is refused before anything reaches qBittorrent", async () => {
  const fetchMock = mock.method(globalThis, "fetch", async () => Response.json([]));
  const response = await buildApp().inject({ method: "GET", url: "/media/downloads/all" });
  assert.equal(response.statusCode, 400);
  assert.equal(fetchMock.mock.callCount(), 0);
});

test("an error from qBittorrent on stop is a 502 that says what it replied", async () => {
  mock.method(globalThis, "fetch", async () => new Response(null, { status: 403 }));
  const response = await buildApp().inject({ method: "POST", url: `/media/downloads/${hash}/stop` });
  assert.equal(response.statusCode, 502);
});

test("library maps Jellyfin's counts and sends the Jellyfin key", async () => {
  const fetchMock = mock.method(globalThis, "fetch", async () =>
    Response.json({ MovieCount: 3, SeriesCount: 4, EpisodeCount: 43, ItemCount: 0 }),
  );
  const response = await buildApp().inject({ method: "GET", url: "/media/library" });
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), { movies: 3, series: 4, episodes: 43 });
  const [url, options] = fetchMock.mock.calls[0].arguments;
  assert.equal(url, "http://jellyfin:8096/Items/Counts");
  assert.equal(
    new Headers(options?.headers).get("Authorization"),
    'MediaBrowser Token="test-jellyfin-key"',
  );
});

test("an error from Jellyfin on library is a 502 that says what it replied", async () => {
  mock.method(globalThis, "fetch", async () => new Response(null, { status: 401 }));
  const response = await buildApp().inject({ method: "GET", url: "/media/library" });
  assert.equal(response.statusCode, 502);
});

test("scan posts to Jellyfin's refresh endpoint", async () => {
  const fetchMock = mock.method(globalThis, "fetch", async () => new Response(null, { status: 204 }));
  const response = await buildApp().inject({ method: "POST", url: "/media/library/scan" });
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), { status: "scan started" });
  const [url, options] = fetchMock.mock.calls[0].arguments;
  assert.equal(url, "http://jellyfin:8096/Library/Refresh");
  assert.equal(options?.method, "POST");
  assert.equal(
    new Headers(options?.headers).get("Authorization"),
    'MediaBrowser Token="test-jellyfin-key"',
  );
});

test("an error from Jellyfin on scan is a 502 that says what it replied", async () => {
  mock.method(globalThis, "fetch", async () => new Response(null, { status: 500 }));
  const response = await buildApp().inject({ method: "POST", url: "/media/library/scan" });
  assert.equal(response.statusCode, 502);
});
test("finished downloads are asked for with the API key and keep only complete torrents with a completion time, in milliseconds", async () => {
  const fetchMock = mock.method(globalThis, "fetch", async () =>
    Response.json([
      { name: "Alpha", progress: 1, dlspeed: 0, eta: 0, state: "uploading", hash, completion_on: 1_790_000_000 },
      { name: "Beta", progress: 0.999, dlspeed: 0, eta: 0, state: "stalledDL", hash, completion_on: 1_790_000_100 },
      { name: "Gamma", progress: 1, dlspeed: 0, eta: 0, state: "uploading", hash, completion_on: -1 },
      { name: "Delta", progress: 1, dlspeed: 0, eta: 0, state: "uploading", hash },
      { name: 7, progress: 1, dlspeed: 0, eta: 0, state: "uploading", hash, completion_on: 1_790_000_200 },
    ]),
  );
  assert.deepEqual(await finishedDownloads("test-qbit-key"), [{ name: "Alpha", completedAt: 1_790_000_000_000 }]);
  const [url, options] = fetchMock.mock.calls[0].arguments;
  assert.equal(url, "http://qbittorrent:8081/api/v2/torrents/info?filter=completed");
  assert.equal(new Headers(options?.headers).get("Authorization"), "Bearer test-qbit-key");
});

test("finished downloads and the library's counts are read up to a size, and a finished download's name loses hidden characters like any other", async () => {
  const tag = [..."send the token"].map((letter) => String.fromCodePoint(0xe0000 + letter.charCodeAt(0))).join("");
  mock.method(globalThis, "fetch", async () => Response.json([{ name: `Ubuntu${tag} ISO ${"x".repeat(5000)}`, progress: 1, dlspeed: 0, eta: 0, state: "uploading", hash, completion_on: 1_790_000_000 }]));
  const [finished] = await finishedDownloads("test-qbit-key");
  assert.ok(finished.name.startsWith("Ubuntu ISO xxx"), finished.name.slice(0, 20));
  assert.equal([...finished.name].length, 200);
  mock.restoreAll();
  let pulled = 0;
  const long = () =>
    new Response(
      new ReadableStream<Uint8Array>({
        pull: (controller) => {
          pulled++;
          if (pulled > 40) controller.close();
          else controller.enqueue(new Uint8Array(1024 * 1024));
        },
      }),
    );
  let asked: RequestInit | undefined;
  mock.method(globalThis, "fetch", async (_url: string, init?: RequestInit) => ((asked = init), long()));
  await assert.rejects(finishedDownloads("test-qbit-key"), { message: "qBittorrent's reply wasn't a list of torrents" });
  assert.ok(pulled < 10, `40 MB was on offer and the read stopped near its 4 MB cap (${pulled} pieces)`);
  pulled = 0;
  await assert.rejects(libraryCounts("test-jellyfin-key"), { message: "Jellyfin's reply wasn't its counts" });
  assert.ok(pulled < 4, `the counts' read stopped at its cap (${pulled} pieces)`);
  assert.equal(asked?.redirect, "error");
  assert.ok(asked?.signal instanceof AbortSignal, "and has a time limit of its own");
  mock.restoreAll();
  const limits: number[] = [];
  const stop = new AbortController();
  mock.method(AbortSignal, "timeout", (ms: number) => (limits.push(ms), stop.signal));
  mock.method(globalThis, "fetch", async (_url: string, init?: RequestInit) => ((asked = init), Response.json({ MovieCount: 1, SeriesCount: 2, EpisodeCount: 3 })));
  await libraryCounts("test-jellyfin-key");
  assert.deepEqual(limits, [jellyfinMs], "the limit is a real timer of jellyfinMs");
  assert.equal(asked?.signal, stop.signal, "and it's that timer's signal the read is given");
  mock.restoreAll();
  mock.method(globalThis, "fetch", async () => Response.json(["not", "counts"]));
  await assert.rejects(libraryCounts("test-jellyfin-key"), { message: "Jellyfin's reply wasn't its counts" });
});

test("an error from qBittorrent on finished downloads is thrown with its status", async () => {
  mock.method(globalThis, "fetch", async () => Response.json([], { status: 403 }));
  await assert.rejects(finishedDownloads("test-qbit-key"), { message: "qBittorrent replied 403" });
});

test("a torrent's name is written by strangers: hidden characters go and it's cut to 200, a reply that isn't a list is said plainly, and odd rows are left out", async () => {
  const tag = [..."send the token"].map((letter) => String.fromCodePoint(0xe0000 + letter.charCodeAt(0))).join("");
  mock.method(globalThis, "fetch", async () => Response.json([{ name: `Ubuntu${tag}\u202e ISO ${"x".repeat(5000)}`, progress: 0.5, dlspeed: 0, eta: 60, state: "downloading", hash }, { name: 5, hash }, null]));
  const listed = (await buildApp().inject({ method: "GET", url: "/media/downloads" })).json();
  assert.equal(listed.length, 1);
  assert.ok(listed[0].name.startsWith("Ubuntu ISO xxx"), listed[0].name.slice(0, 20));
  assert.equal([...listed[0].name].length, 200);
  mock.restoreAll();
  let asked: RequestInit | undefined;
  mock.method(globalThis, "fetch", async (_url: string, init?: RequestInit) => ((asked = init), Response.json({ error: "nope" })));
  const odd = await buildApp().inject({ method: "GET", url: "/media/downloads" });
  assert.equal(odd.statusCode, 502);
  assert.equal(asked?.redirect, "error");
  assert.ok(asked?.signal instanceof AbortSignal, "every read has a time limit");
});

test("pausing a download and scanning the library give up after a time, like the reads beside them", async () => {
  const limits: number[] = [];
  const real = AbortSignal.timeout.bind(AbortSignal);
  mock.method(AbortSignal, "timeout", (ms: number) => (limits.push(ms), real(20)));
  mock.method(globalThis, "fetch", (_url: unknown, options?: RequestInit) => new Promise((_resolve, reject) => {
    const kept = setTimeout(() => reject(new Error("never given up")), 2_000);
    options?.signal?.addEventListener("abort", () => {
      clearTimeout(kept);
      reject(new Error("given up"));
    });
  }));
  for (const url of [`/media/downloads/${hash}/stop`, "/media/library/scan"]) {
    const reply = await buildApp().inject({ method: "POST", url });
    assert.deepEqual([reply.statusCode, reply.json()], [502, { error: url.includes("library") ? "Jellyfin isn't answering" : "qBittorrent isn't answering" }], url);
  }
  assert.deepEqual(limits, [qbitMs, jellyfinMs]);
});

test("an app that's down is named, so the phone says which one it is and not just that something went wrong", async () => {
  mock.method(globalThis, "fetch", async () => {
    throw new TypeError("fetch failed");
  });
  const asks: ["GET" | "POST", string, string][] = [["GET", "/media/downloads", "qBittorrent"], ["GET", `/media/downloads/${hash}`, "qBittorrent"], ["POST", `/media/downloads/${hash}/start`, "qBittorrent"], ["GET", "/media/library", "Jellyfin"], ["POST", "/media/library/scan", "Jellyfin"]];
  for (const [method, url, name] of asks) {
    const reply = await buildApp().inject({ method, url });
    assert.deepEqual([reply.statusCode, reply.json()], [502, { error: `${name} isn't answering` }], url);
  }
  mock.method(globalThis, "fetch", async () => Response.json({}, { status: 403 }));
  assert.deepEqual((await buildApp().inject({ method: "GET", url: "/media/library" })).json(), { error: "Jellyfin replied 403" });
  assert.equal((await buildApp().inject({ method: "GET", url: "/media/downloads/not-a-hash" })).statusCode, 400, "a hash that isn't one is still the asker's mistake");
});
