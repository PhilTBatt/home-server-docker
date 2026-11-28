import assert from "node:assert/strict";
import { test } from "node:test";
import { createPosterCache, fitPicture, mostMisses, mostPosterAsks, mostPosterBytes, mostPosters, posterKeptMs, posterMissKeptMs } from "./posters.js";
import { posterAddress, posterPattern, type PosterAddress } from "./types.js";

const jpeg = (size: number) => ({ type: "image/jpeg", body: new Uint8Array(size) });

test("only the contract's poster ids are taken, each pointing at its own source", () => {
  assert.equal(posterPattern.source, "^(jellyfin-item-[0-9a-f]{32}|sonarr-series-\\d{1,9}|radarr-movie-\\d{1,9})$");
  assert.deepEqual(posterAddress(`jellyfin-item-${"ab".repeat(16)}`), { source: "jellyfin", itemId: "ab".repeat(16) });
  assert.deepEqual(posterAddress("sonarr-series-0"), { source: "sonarr", id: 0 });
  assert.deepEqual(posterAddress("radarr-movie-999999999"), { source: "radarr", id: 999999999 });
  for (const id of [`jellyfin-item-${"A".repeat(32)}`, `jellyfin-item-${"a".repeat(31)}`, `jellyfin-item-${"a".repeat(33)}`, "sonarr-series-1234567890", "sonarr-series-", "sonarr-movie-1", "radarr-series-1", "radarr-movie-1 ", " radarr-movie-1", "radarr-movie-1\n", "radarr-movie--1", "radarr-movie-1.5", "../radarr-movie-1", "radarr-movie-1/x", "radarr-movie-\uff11", ""]) assert.equal(posterAddress(id), null, JSON.stringify(id));
});

test("a picture is kept only as a known raster image type, not empty and at most 2 MB", () => {
  assert.deepEqual(fitPicture({ type: "image/JPEG; q=1", body: new Uint8Array(3) }), { type: "image/jpeg", body: new Uint8Array(3) });
  for (const type of ["image/png", "image/webp", "image/gif", "image/avif"]) assert.equal(fitPicture({ type, body: new Uint8Array(1) })?.type, type);
  for (const [n, odd] of [{ type: "image/svg+xml", body: new Uint8Array(1) }, { type: "text/html", body: new Uint8Array(1) }, { type: "image/x-icon", body: new Uint8Array(1) }, { type: "image/jpeg", body: new Uint8Array(0) }, { type: "image/jpeg", body: new Uint8Array(2 * 1024 * 1024 + 1) }, { type: "image/jpeg", body: "pixels" }, { type: 5, body: new Uint8Array(1) }, null, "x"].entries()) assert.ok(fitPicture(odd) === null, `odd picture ${n}`);
  assert.ok(fitPicture(jpeg(2 * 1024 * 1024)) !== null);
});

test("a poster is asked once, kept an hour, and asked again after", async () => {
  const clock = { at: 1_000_000 };
  const asked: PosterAddress[] = [];
  const cache = createPosterCache(async (address) => (asked.push(address), jpeg(10)), () => clock.at);
  const [a, b] = await Promise.all([cache.get("sonarr-series-5"), cache.get("sonarr-series-5")]);
  assert.deepEqual([a?.type, b?.type, asked.length], ["image/jpeg", "image/jpeg", 1], "two screens at once share one ask");
  clock.at += posterKeptMs - 1;
  await cache.get("sonarr-series-5");
  assert.equal(asked.length, 1);
  clock.at += 1;
  await cache.get("sonarr-series-5");
  assert.equal(asked.length, 2);
  clock.at -= 10;
  await cache.get("sonarr-series-5");
  assert.equal(asked.length, 3, "a clock going back asks again");
  assert.equal(posterKeptMs, 60 * 60 * 1000);
});

test("a source that fails, answers oddly or is switched off gives no poster, and a miss is remembered a minute", async () => {
  const clock = { at: 0 };
  const asked: string[] = [];
  const answers: Record<string, () => Promise<unknown> | null> = {
    "sonarr-series-1": () => Promise.reject(new Error("down")),
    "sonarr-series-2": async () => ({ type: "text/html", body: new Uint8Array(1) }),
    "sonarr-series-3": () => null,
  };
  const cache = createPosterCache((address) => {
    const id = `sonarr-series-${(address as { id: number }).id}`;
    asked.push(id);
    return answers[id]();
  }, () => clock.at);
  for (const id of Object.keys(answers)) assert.equal(await cache.get(id), null);
  assert.equal(await cache.get("not-a-poster"), null);
  assert.deepEqual(asked, Object.keys(answers));
  for (const id of Object.keys(answers)) await cache.get(id);
  assert.equal(asked.length, 4, "the two misses aren't asked again within the minute, an off source is asked each time but answers nothing");
  clock.at += posterMissKeptMs;
  for (const id of Object.keys(answers)) await cache.get(id);
  assert.equal(asked.length, 7);
  assert.equal(posterMissKeptMs, 60_000);
  assert.equal(cache.size().entries, 0);
});

test("the cache holds at most 200 posters and 30 MB, dropping the least recently used", async () => {
  const sizes: Record<number, number> = {};
  const cache = createPosterCache(async (address) => jpeg(sizes[(address as { id: number }).id] ?? 100));
  for (let id = 0; id < mostPosters; id += 1) await cache.get(`radarr-movie-${id}`);
  assert.deepEqual(cache.size(), { entries: 200, bytes: 200 * 100 });
  await cache.get("radarr-movie-0");
  await cache.get("radarr-movie-500");
  assert.equal(cache.size().entries, 200);
  let asks = 0;
  const counting = createPosterCache(async () => (asks += 1, jpeg(2 * 1024 * 1024)));
  for (let id = 0; id < 20; id += 1) await counting.get(`radarr-movie-${id}`);
  assert.ok(counting.size().bytes <= mostPosterBytes);
  assert.equal(counting.size().entries, 15);
  await counting.get("radarr-movie-19");
  assert.equal(asks, 20);
  await counting.get("radarr-movie-0");
  assert.equal(asks, 21, "the oldest was dropped");
  assert.deepEqual([mostPosters, mostPosterBytes, mostMisses], [200, 30 * 1024 * 1024, 500]);
});

test("the least recently used is the one dropped, not the first kept", async () => {
  const asked: number[] = [];
  const cache = createPosterCache(async (address) => (asked.push((address as { id: number }).id), jpeg(1)));
  for (let id = 0; id < mostPosters; id += 1) await cache.get(`radarr-movie-${id}`);
  await cache.get("radarr-movie-0");
  await cache.get("radarr-movie-900");
  asked.length = 0;
  await cache.get("radarr-movie-0");
  await cache.get("radarr-movie-1");
  assert.deepEqual(asked, [1]);
});

test("at most 16 posters are fetched at once, and the rest wait their turn", async () => {
  let running = 0;
  let most = 0;
  const releases: (() => void)[] = [];
  const cache = createPosterCache(() => {
    running += 1;
    most = Math.max(most, running);
    return new Promise((resolve) => releases.push(() => (running -= 1, resolve(jpeg(1)))));
  });
  let settled = 0;
  const all = Array.from({ length: 40 }, (_, id) => cache.get(`radarr-movie-${id}`).finally(() => (settled += 1)));
  for (let turn = 0; turn < 1000 && settled < 40; turn += 1) {
    await new Promise((resolve) => setImmediate(resolve));
    releases.splice(0).forEach((release) => release());
  }
  const got = await Promise.all(all);
  assert.equal(got.filter((one) => one !== null).length, 40, "every one is fetched in the end");
  assert.equal(mostPosterAsks, 16);
  assert.equal(most, 16, "never more than 16 at once");
});
