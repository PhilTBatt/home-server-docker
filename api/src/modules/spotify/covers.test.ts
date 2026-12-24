import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { connectionList } from "../connections/list.js";
import { createSpotifyClient } from "./client.js";
import { noCover, spotify } from "./routes.js";
import { bestImage, coverAddress, coverHost, coverMostBytes, createCovers, mostCovers } from "./covers.js";

const letters = (seed: number) => seed.toString(16).padStart(40, "a");
const address = (seed = 1) => `https://${coverHost}/image/${letters(seed)}`;
const images = (seed = 1) => [{ url: address(seed), width: 640, height: 640 }];
const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

function covers(answer: (url: string, init: RequestInit) => Response | Promise<Response> = () => new Response(jpeg, { headers: { "content-type": "image/jpeg" } })) {
  const asked: { url: string; init: RequestInit }[] = [];
  let id = 0;
  const made = createCovers({
    makeId: () => (++id).toString(16).padStart(16, "0"),
    fetcher: (async (url: string, init: RequestInit) => {
      asked.push({ url, init });
      return answer(url, init);
    }) as never,
  });
  return { made, asked };
}

test("only Spotify's own picture host, over https, with nothing added, is ever an address the hub would ask", () => {
  assert.equal(coverAddress(address()), address());
  for (const bad of [
    `http://${coverHost}/image/${letters(1)}`,
    `https://${coverHost}:8443/image/${letters(1)}`,
    `https://user@${coverHost}/image/${letters(1)}`,
    `https://${coverHost}.example.com/image/${letters(1)}`,
    `https://example.com/image/${letters(1)}`,
    `https://x${coverHost}/image/${letters(1)}`,
    `https://192.168.0.1/image/${letters(1)}`,
    `https://${coverHost}/image/${letters(1)}?to=1`,
    `https://${coverHost}/image/${letters(1)}#x`,
    `https://${coverHost}/image/../secret`,
    `https://${coverHost}/image/short`,
    `https://${coverHost}/${letters(1)}`,
    "file:///etc/passwd",
    "",
    null,
    5,
  ]) assert.equal(coverAddress(bad), null, String(bad));
  assert.ok(connectionList.some((one) => one.hosts.includes(coverHost)), "it's on the connections page");
});

test("the size taken is the biggest up to 640 across, or the smallest there is, and anything odd is passed over", () => {
  const sized = [{ url: address(1), width: 3000 }, { url: address(2), width: 300 }, { url: address(3), width: 640 }, { url: "https://example.com/x", width: 500 }, null, "x"];
  assert.equal(bestImage(sized), address(3));
  assert.equal(bestImage([{ url: address(1), width: 3000 }, { url: address(4), width: 1500 }]), address(4));
  assert.deepEqual([bestImage([]), bestImage(undefined), bestImage([{ url: "x" }])], [null, null, null]);
});

test("a cover is asked for by an id the hub made, sent once with no sign-in and no redirect, and kept", async () => {
  const { made, asked } = covers();
  made.learn("spotify:track:one", images());
  made.learn("spotify:track:two", images());
  const id = made.idFor("spotify:track:one") ?? "";
  assert.match(id, /^[0-9a-f]{16}$/);
  assert.equal(made.idFor("spotify:track:two"), id, "two songs from one album share its cover");
  assert.equal(made.idFor("spotify:track:three"), null);
  assert.deepEqual((await made.picture(id))?.type, "image/jpeg");
  await made.picture(id);
  assert.equal(asked.length, 1);
  assert.deepEqual([asked[0].url, asked[0].init.redirect, Object.keys(asked[0].init.headers as object)], [address(), "error", ["Accept"]]);
});

test("nothing from a request is ever an address: an id the hub didn't make asks nobody", async () => {
  const { made, asked } = covers();
  made.learn("spotify:track:one", images());
  for (const id of ["ffffffffffffffff", address(), encodeURIComponent(address()), "../x", "", "0000000000000001x"]) assert.equal(await made.picture(id), null, id);
  assert.deepEqual(asked, []);
});

test("anything but a small picture is no cover: another type, a refusal, too big by its label or by its bytes, empty, or a redirect", async () => {
  const big = new ReadableStream({
    pull(controller) {
      controller.enqueue(new Uint8Array(256 * 1024));
    },
  });
  for (const [name, answer] of Object.entries({
    svg: () => new Response("<svg/>", { headers: { "content-type": "image/svg+xml" } }),
    page: () => new Response("<html>", { headers: { "content-type": "text/html" } }),
    refused: () => new Response(jpeg, { status: 403, headers: { "content-type": "image/jpeg" } }),
    label: () => new Response(jpeg, { headers: { "content-type": "image/jpeg", "content-length": String(coverMostBytes + 1) } }),
    bytes: () => new Response(big, { headers: { "content-type": "image/jpeg" } }),
    empty: () => new Response(new Uint8Array(0), { headers: { "content-type": "image/jpeg" } }),
    redirect: () => Promise.reject(new TypeError("redirect")),
  })) {
    const { made } = covers(answer);
    made.learn("spotify:track:one", images());
    assert.equal(await made.picture(made.idFor("spotify:track:one") ?? ""), null, name);
  }
});

test("a song whose picture has gone loses its cover, and only so many are remembered", () => {
  const { made } = covers();
  made.learn("spotify:track:one", images());
  made.learn("spotify:track:one", []);
  assert.equal(made.idFor("spotify:track:one"), null);
  for (let i = 0; i < mostCovers + 5; i++) made.learn(`spotify:track:${i}`, images(i + 2));
  assert.equal(made.size().known, mostCovers);
  assert.equal(made.idFor("spotify:track:0"), null);
  assert.notEqual(made.idFor(`spotify:track:${mostCovers + 4}`), null);
});

test("the client learns covers from what Spotify already sends, asking nothing more, and its answers never carry a picture's address", async () => {
  const { made, asked } = covers();
  const track = (n: number) => ({ type: "track", uri: `spotify:track:${n}`, name: `Song ${n}`, artists: [], duration_ms: 1000, album: { name: "Album", images: images(n) } });
  const bodies: Record<string, unknown> = { "/v1/me/player": { is_playing: true, item: track(1) }, "/v1/me/player/queue": { currently_playing: track(1), queue: [track(2), { type: "episode", uri: "spotify:episode:3", name: "Talk", show: { name: "Show", images: images(3) } }] } };
  const calls: string[] = [];
  const client = createSpotifyClient({
    auth: { accessToken: async () => "token", forgetAccess() {}, status: async () => ({ signedInAt: null }) } as never,
    covers: made,
    fetcher: (async (url: string) => {
      calls.push(new URL(url).pathname);
      return new Response(JSON.stringify(bodies[new URL(url).pathname]), { headers: { "content-type": "application/json" } });
    }) as never,
  });
  const said = JSON.stringify([await client.playing(), await client.queue()]);
  assert.deepEqual(calls, ["/v1/me/player", "/v1/me/player/queue"]);
  assert.doesNotMatch(said, new RegExp(coverHost.replace(/\./g, "\\.")));
  for (const uri of ["spotify:track:1", "spotify:track:2", "spotify:episode:3"]) assert.notEqual(made.idFor(uri), null, uri);
  assert.deepEqual(asked, []);
});

test("the cover route passes the picture on as nothing but a picture, and is a 404 for any id the hub didn't make or with Spotify off", async () => {
  const { made } = covers();
  made.learn("spotify:track:one", images());
  const id = made.idFor("spotify:track:one") ?? "";
  const build = async (on: boolean) => {
    const app = Fastify();
    app.register(spotify, { prefix: "/spotify", features: { spotify: on } as never, spotify: { covers: made } as never });
    return app;
  };
  const on = await build(true);
  const reply = await on.inject({ method: "GET", url: `/spotify/cover/${id}` });
  assert.deepEqual([reply.statusCode, reply.headers["content-type"], reply.headers["x-content-type-options"], reply.rawPayload.length], [200, "image/jpeg", "nosniff", jpeg.length]);
  assert.match(String(reply.headers["content-security-policy"]), /default-src 'none'; sandbox/);
  for (const bad of ["ffffffffffffffff", "x", encodeURIComponent(address()), `${id}%2F..`]) assert.deepEqual((await on.inject({ method: "GET", url: `/spotify/cover/${bad}` })).json(), noCover, bad);
  assert.equal((await (await build(false)).inject({ method: "GET", url: `/spotify/cover/${id}` })).statusCode, 404);
});
