import assert from "node:assert/strict";
import { test } from "node:test";
import { readChannels, searchVideos, videoOf, youtubePicture, youtubeRefused } from "./youtube.js";

const key = `AIza${"k".repeat(35)}`;
const channel = `UC${"a".repeat(22)}`;
const uploads = `UU${"a".repeat(22)}`;

function fakeYoutube(answers: Record<string, unknown>, status = 200) {
  const asked: { url: URL; headers: Record<string, string> }[] = [];
  const fetcher = (async (input: string, init: { headers: Record<string, string> }) => {
    const url = new URL(input);
    asked.push({ url, headers: init.headers });
    if (url.hostname === "i.ytimg.com") return new Response(new Uint8Array([1, 2]), { status, headers: { "content-type": "image/jpeg" } });
    const body = answers[url.pathname.split("/").at(-1) ?? ""] ?? {};
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;
  return { asked, fetcher };
}

test("the channels' newest uploads come from one channels call and one playlist call each, with the key in its header and never in an address", async () => {
  const { asked, fetcher } = fakeYoutube({
    channels: { items: [{ id: channel, snippet: { title: "Deep Time Channel" }, contentDetails: { relatedPlaylists: { uploads } } }, { id: `UC${"z".repeat(22)}`, snippet: { title: "Not asked" }, contentDetails: { relatedPlaylists: { uploads } } }] },
    playlistItems: { items: [{ snippet: { title: "Bones \u202eof the Cretaceous", channelTitle: "Deep Time Channel", publishedAt: "2026-11-28T10:00:00Z", resourceId: { videoId: "abcdefghijk" } } }, { snippet: { title: "Private video", resourceId: { videoId: "abcdefghijl" } } }, { snippet: { title: "Bad id", resourceId: { videoId: "x" } } }] },
  });
  const read = await readChannels({ key, channels: [channel], fetcher });
  assert.deepEqual(read, [{ id: channel, name: "Deep Time Channel", videos: [{ id: "abcdefghijk", title: "Bones of the Cretaceous", channel: "Deep Time Channel", publishedAt: "2026-11-28T10:00:00.000Z", poster: "youtube-video-abcdefghijk", url: "https://www.youtube.com/watch?v=abcdefghijk" }] }]);
  assert.deepEqual(asked.map((one) => `${one.url.origin}${one.url.pathname}`), ["https://www.googleapis.com/youtube/v3/channels", "https://www.googleapis.com/youtube/v3/playlistItems"]);
  for (const one of asked) {
    assert.equal(one.headers["x-goog-api-key"], key);
    assert.ok(!one.url.toString().includes(key));
  }
  assert.equal(asked[1].url.searchParams.get("playlistId"), uploads);
});

test("one channel whose videos can't be read doesn't lose the others, and all of them failing is still a failure", async () => {
  const other = `UC${"b".repeat(22)}`;
  const listed = [[channel, uploads, "One"], [other, `UU${"b".repeat(22)}`, "Two"]].map(([id, list, title]) => ({ id, snippet: { title }, contentDetails: { relatedPlaylists: { uploads: list } } }));
  let broken = [uploads];
  const fetcher = (async (input: string) => {
    const url = new URL(input);
    if (url.pathname.endsWith("/channels")) return Response.json({ items: listed });
    if (broken.includes(url.searchParams.get("playlistId") ?? "")) return Response.json({}, { status: 500 });
    return Response.json({ items: [{ snippet: { title: "Bones", channelTitle: "Two", publishedAt: "2026-11-28T10:00:00Z", resourceId: { videoId: "abcdefghijk" } } }] });
  }) as unknown as typeof fetch;
  assert.deepEqual((await readChannels({ key, channels: [channel, other], fetcher })).map((one) => [one.name, one.videos.length]), [["One", 0], ["Two", 1]]);
  broken = [uploads, `UU${"b".repeat(22)}`];
  await assert.rejects(readChannels({ key, channels: [channel, other], fetcher }));
});

test("a search asks for videos only with moderate safe search, and a refused key or used-up quota is a plain why", async () => {
  const { asked, fetcher } = fakeYoutube({ search: { items: [{ id: { videoId: "abcdefghijk" }, snippet: { title: "Sauropods", channelTitle: "A channel" } }, { id: { channelId: channel }, snippet: { title: "A channel" } }] } });
  const found = await searchVideos({ key, query: "sauropods", fetcher });
  assert.deepEqual(found.map((one) => one.id), ["abcdefghijk"]);
  assert.deepEqual([asked[0].url.searchParams.get("type"), asked[0].url.searchParams.get("safeSearch"), asked[0].url.searchParams.get("q")], ["video", "moderate", "sauropods"]);
  const refused = fakeYoutube({}, 403);
  await assert.rejects(searchVideos({ key, query: "x", fetcher: refused.fetcher }), { message: youtubeRefused(403) });
  assert.match(youtubeRefused(400), /check YOUTUBE_API_KEY/);
  assert.match(youtubeRefused(401, true), /sign out and in again on google\.html/);
  assert.ok([youtubeRefused(401, true), youtubeRefused(403, true)].every((why) => why.length <= 80 && !why.includes("YOUTUBE_API_KEY")));
  await assert.rejects(searchVideos({ key: "not a key", query: "x", fetcher }), /isn't a usable key/);
});

test("a search's titles come HTML-escaped from YouTube and are read as plain text before they're cut, and an upload's title is left as it is", async () => {
  const snippet = { title: `Don&#39;t Stop &amp; Go &quot;Live&quot; ${"&#39;".repeat(100)}`, channelTitle: "Rock &amp;amp; Fern" };
  const { fetcher } = fakeYoutube({
    search: { items: [{ id: { videoId: "abcdefghijk" }, snippet }, { id: { videoId: "abcdefghijl" }, snippet: null }] },
    channels: { items: [{ id: channel, snippet: { title: "One" }, contentDetails: { relatedPlaylists: { uploads } } }] },
    playlistItems: { items: [{ snippet: { title: "Why &amp; is written that way", resourceId: { videoId: "abcdefghijk" } } }] },
  });
  const start = "Don't Stop & Go \"Live\" ";
  assert.deepEqual((await searchVideos({ key, query: "x", fetcher })).map((one) => [one.title, one.channel]), [[`${start}${"'".repeat(100 - start.length)}`, "Rock &amp; Fern"]]);
  assert.equal((await readChannels({ key, channels: [channel], fetcher }))[0].videos[0].title, "Why &amp; is written that way");
});

test("a video's picture comes from YouTube's picture address only, for a proper video id", async () => {
  const { asked, fetcher } = fakeYoutube({});
  const picture = await youtubePicture({ videoId: "abcdefghijk", fetcher });
  assert.equal(picture.type, "image/jpeg");
  assert.equal(asked[0].url.toString(), "https://i.ytimg.com/vi/abcdefghijk/mqdefault.jpg");
  await assert.rejects(youtubePicture({ videoId: "../x", fetcher }), /isn't a YouTube video/);
  assert.equal(videoOf("abcdefghijk", { title: "" }), null);
});
