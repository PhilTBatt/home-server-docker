import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, test } from "node:test";
import { pagePutUp, hubOffNote, pagePrivateSay, type WallPageWords } from "./code-words.js";
import { wholeNumbersIn, chainableKinds, chainMostParts, chainParts, everyBoundsSay, everyIn, isBackPart, moreReply, moreWordIn, musicMove, musicVolume, noSuchPageSay, openPageFor, pageAsked, pageForBoundsSay, secondsSaid, spanIn, thenBackIn, voiceMoreActions, volumeBoundsSay, type MoreWord, type PageSetPlug, type VoiceMoreActions } from "./voice-more.js";
import { modeWordIn } from "./modes.js";

const token = "h".repeat(40);
const signal = new AbortController().signal;
const stillOpen = new Set<() => unknown>();

afterEach(async () => {
  const closing = [...stillOpen];
  stillOpen.clear();
  for (const close of closing) await Promise.resolve().then(close).catch(() => {});
});

async function standInHub(answer: (request: IncomingMessage, body: string) => { status: number; body: unknown }) {
  const asked: { method?: string; url?: string; authorization?: string; body: string }[] = [];
  const server: Server = createServer((request, response) => {
    let body = "";
    request.on("data", (piece) => (body += String(piece)));
    request.on("end", () => {
      asked.push({ method: request.method, url: request.url, authorization: request.headers.authorization, body });
      const reply = answer(request, body);
      response.writeHead(reply.status, { "content-type": "application/json" });
      response.end(JSON.stringify(reply.body));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  stillOpen.add(() => {
    server.closeAllConnections();
    return new Promise((resolve) => server.close(resolve));
  });
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, asked };
}

const pages: WallPageWords[] = [
  { id: "weather", title: "The weather", say: ["what's the weather doing", "show me the weather", "show me the forecast"], private: false },
  { id: "train", title: "Your trains", say: ["show me my trains", "show me the trains", "show me my train"], private: false },
  { id: "deals", title: "Deals", say: ["show me the deals"], private: true },
];

test("how long is read from digits and words, in seconds, minutes and hours, after for at the end", () => {
  assert.deepEqual(spanIn("show me the weather for 30 seconds"), { rest: "show me the weather", seconds: 30 });
  assert.deepEqual(spanIn("show me the weather for a minute"), { rest: "show me the weather", seconds: 60 });
  assert.deepEqual(spanIn("show me the weather for half a minute"), { rest: "show me the weather", seconds: 30 });
  assert.deepEqual(spanIn("gaming mode for 2 hours"), { rest: "gaming mode", seconds: 7200 });
  assert.deepEqual(spanIn("gaming mode for half an hour"), { rest: "gaming mode", seconds: 1800 });
  assert.deepEqual(spanIn("coding mode for the next forty five minutes"), { rest: "coding mode", seconds: 2700 });
  assert.deepEqual(spanIn("show me the weather for 10 minutes"), { rest: "show me the weather", seconds: 600 });
  assert.deepEqual(spanIn("show me the weather for a minute and a half"), { rest: "show me the weather", seconds: 90 });
  assert.deepEqual(spanIn("gaming mode for 2 and a half hours"), { rest: "gaming mode", seconds: 9000 });
  assert.deepEqual(spanIn("gaming mode for an hour and a half"), { rest: "gaming mode", seconds: 5400 });
  assert.deepEqual(spanIn("bedtime for a couple of hours"), { rest: "bedtime", seconds: 7200 });
  assert.equal(spanIn("show me the weather"), null);
  assert.equal(spanIn("show me the weather for ages"), null);
  assert.equal(spanIn("for a minute"), null);
  assert.deepEqual(everyIn("show me the morning set every 20 seconds"), { rest: "show me the morning set", seconds: 20 });
  assert.equal(everyIn("show me the morning set every 2 hours"), null, "every takes seconds or minutes only");
});

test("then go back at the end is taken off and noted, and only there", () => {
  assert.deepEqual(thenBackIn("show me the weather for a minute then go back"), { rest: "show me the weather for a minute", back: true });
  assert.deepEqual(thenBackIn("show me the weather and then come back to the main page"), { rest: "show me the weather", back: true });
  assert.deepEqual(thenBackIn("show me the weather"), { rest: "show me the weather", back: false });
  assert.deepEqual(thenBackIn("go back"), { rest: "go back", back: false });
});

test("a page is found by its own words, by open or bring up with its name, and on the wall or the projector; anything else asked to open is no page, and the rest isn't a page request at all", () => {
  assert.equal(pageAsked("show me the weather", pages), "weather");
  assert.equal(pageAsked("open the weather", pages), "weather");
  assert.equal(pageAsked("bring up my trains", pages), "train");
  assert.equal(pageAsked("open the weather page", pages), "weather");
  assert.equal(pageAsked("show the forecast on the projector", pages), "weather");
  assert.equal(pageAsked("put the weather up", pages), "weather");
  assert.equal(pageAsked("put the weather on the wall", pages), "weather");
  assert.equal(pageAsked("open the banana", pages), null);
  assert.equal(pageAsked("open the constructor", pages), null);
  assert.equal(pageAsked("set a timer", pages), undefined);
  assert.equal(pageAsked("play some jazz", pages), undefined);
});

test("a page with how long, or with then go back, is a timed page; with neither it's left to the code words", () => {
  const options = { pages, music: false };
  assert.deepEqual(moreWordIn("Jarvis, show me the weather for 30 seconds.", options), { kind: "page for", id: "weather", seconds: 30 });
  assert.deepEqual(moreWordIn("Open the weather for a minute, then go back.", options), { kind: "page for", id: "weather", seconds: 60 });
  assert.deepEqual(moreWordIn("open the weather then go back", options), { kind: "page for", id: "weather", seconds: 120 });
  assert.deepEqual(moreWordIn("show me the weather for 10 minutes on the projector", options), { kind: "page for", id: "weather", seconds: 600 });
  assert.deepEqual(moreWordIn("show me the weather for 15 minutes", options), { kind: "page for", id: "weather", seconds: 900 }, "out of bounds is still caught, so it's refused rather than sent to Claude");
  assert.deepEqual(moreWordIn("Show me the weather for 1.5 minutes.", options), { kind: "page for", id: "weather", seconds: 90 }, "Whisper's decimals are read before the dot is lost");
  assert.deepEqual(moreWordIn("show me the weather for a minute and a half", options), { kind: "page for", id: "weather", seconds: 90 });
  assert.deepEqual(moreWordIn("open the banana for a minute", options), { kind: "page for", id: null, seconds: 60 });
  assert.equal(moreWordIn("show me the weather", options), null);
  assert.equal(moreWordIn("set a timer for 10 minutes", options), null, "a timer is Claude's, with set_reminder");
  assert.equal(moreWordIn("show me the weather for a minute", { pages: null, music: false }), null, "no page words without the wall's pages");
});

test("music words are caught only with music on, and the volume only with music or spotify in it", () => {
  const on = { pages: null, music: true };
  assert.deepEqual(moreWordIn("Mute the music.", on), { kind: "music", what: "pause" });
  assert.deepEqual(moreWordIn("pause the music please", on), { kind: "music", what: "pause" });
  assert.deepEqual(moreWordIn("resume the music", on), { kind: "music", what: "play" });
  assert.deepEqual(moreWordIn("skip this song", on), { kind: "music", what: "next" });
  assert.deepEqual(moreWordIn("previous track", on), { kind: "music", what: "previous" });
  assert.deepEqual(moreWordIn("set the music volume to 30%", on), { kind: "volume", percent: 30 });
  assert.deepEqual(moreWordIn("turn the music down to 20 percent", on), { kind: "volume", percent: 20 });
  assert.deepEqual(moreWordIn("spotify volume 150", on), { kind: "volume", percent: 150 });
  assert.equal(moreWordIn("set the volume to 30", on), null, "plain volume could be anything: Claude's");
  assert.equal(moreWordIn("pause", on), null);
  assert.equal(moreWordIn("mute the music", { pages: null, music: false }), null);
});

test("a page set plug is asked only with the wall's pages, and gets every how many seconds", () => {
  const plug: PageSetPlug = { wordIn: (request) => (request === "show me the morning set" ? { id: "morning" } : null), show: async () => ({ say: "unused" }) };
  assert.deepEqual(moreWordIn("show me the morning set every 20 seconds", { pages, music: false, sets: plug }), { kind: "set", id: "morning", every: 20 });
  assert.deepEqual(moreWordIn("show me the morning set", { pages, music: false, sets: plug }), { kind: "set", id: "morning", every: null });
  assert.equal(moreWordIn("show me the morning set every 20 seconds", { pages, music: false }), null);
  assert.equal(moreWordIn("show me the morning set", { pages: null, music: false, sets: plug }), null);
});

test("a chain is two or three short requests joined with and or then; one alone or four aren't", () => {
  assert.deepEqual(chainParts("Jarvis, mute the music and set bedtime at 11."), ["mute the music", "set bedtime at 11"]);
  assert.deepEqual(chainParts("projector on, then show me the weather, and then go back"), ["projector on", "show me the weather", "go back"]);
  assert.equal(chainParts("show me the weather"), null);
  assert.deepEqual(chainParts("projector on and show me the weather for a minute and a half"), ["projector on", "show me the weather for a minute and a half"], "and a half stays with its time");
  assert.deepEqual(chainParts("show me the weather for 1.5 minutes and projector on"), ["show me the weather for 90 seconds", "projector on"]);
  assert.equal(chainParts("a and b and c and d"), null, `at most ${chainMostParts}`);
  assert.ok(isBackPart("go back") && isBackPart("back to the main page") && !isBackPart("go back a song"));
  assert.deepEqual(chainableKinds, ["page", "back", "projector", "trains", "server", "time", "date", "phone", "dogs"], "never a note, a look-up, brain questions, explain or the wand: their words run on, or they talk back");
});

test("decimals with a unit become whole numbers of the next unit down, and nothing else changes", () => {
  assert.equal(wholeNumbersIn("for 1.5 minutes"), "for 90 seconds");
  assert.equal(wholeNumbersIn("for 2.5 hours"), "for 150 minutes");
  assert.equal(wholeNumbersIn("for 0.25 hrs"), "for 15 minutes");
  assert.equal(wholeNumbersIn("version 1.5 of it"), "version 1.5 of it");
});

test("a mode with how long is a mode word only with voice more on", () => {
  assert.deepEqual(modeWordIn("Gaming mode for 2 hours.", "normal", true), { kind: "mode for", mode: "gaming", seconds: 7200 });
  assert.deepEqual(modeWordIn("bedtime for 8 hours", "normal", true), { kind: "mode for", mode: "bedtime", seconds: 28800 });
  assert.deepEqual(modeWordIn("coding mode for 30 seconds", "normal", true), { kind: "mode for", mode: "coding", seconds: 30 });
  assert.deepEqual(modeWordIn("Gaming mode for 1.5 hours.", "normal", true), { kind: "mode for", mode: "gaming", seconds: 5400 });
  assert.equal(modeWordIn("Gaming mode for 2 hours.", "normal"), null);
  assert.equal(modeWordIn("guest mode for 2 hours", "normal", true), null, "never guest mode: that has its own words");
  assert.equal(modeWordIn("away mode for 2 hours", "normal", true), null);
  assert.equal(modeWordIn("constructor for 2 hours", "normal", true), null);
  assert.deepEqual(modeWordIn("gaming mode", "normal", true), { kind: "set mode", mode: "gaming" });
});

function fakeActions(done: string[]): VoiceMoreActions {
  return {
    page: async (id, seconds) => (done.push(`page ${id} ${seconds}`), { say: "It's on the wall." }),
    music: async (what) => (done.push(`music ${what}`), { say: "Paused." }),
    volume: async (percent) => (done.push(`volume ${percent}`), { say: "Set." }),
    sets: { wordIn: () => null, show: async (id, every, guest) => (done.push(`set ${id} ${String(every)} ${String(guest)}`), { say: "Showing." }) },
  };
}

test("a timed page is opened only for 10 to 120 seconds, only a page that exists, and in guest mode only a page that isn't private", async () => {
  const done: string[] = [];
  const reply = (word: MoreWord, guest = false) => moreReply(word, guest, pages, fakeActions(done), signal);
  for (const seconds of [9, 601, 900, 0]) assert.deepEqual(await reply({ kind: "page for", id: "weather", seconds }), { say: pageForBoundsSay }, String(seconds));
  assert.deepEqual(await reply({ kind: "page for", id: null, seconds: 60 }), { say: noSuchPageSay });
  assert.deepEqual(await reply({ kind: "page for", id: "deals", seconds: 60 }, true), { say: pagePrivateSay });
  assert.deepEqual(await reply({ kind: "page for", id: "stars", seconds: 60 }, true), { say: pagePrivateSay }, "a page not on the list counts as private in guest mode");
  assert.deepEqual(done, []);
  await reply({ kind: "page for", id: "weather", seconds: 10 });
  await reply({ kind: "page for", id: "weather", seconds: 600 }, true);
  await reply({ kind: "page for", id: "deals", seconds: 30 });
  assert.deepEqual(done, ["page weather 10", "page weather 600", "page deals 30"]);
});

test("the volume is 0 to 100 and a set changes every 5 seconds to 10 minutes, or the hub isn't asked", async () => {
  const done: string[] = [];
  const reply = (word: MoreWord) => moreReply(word, false, pages, fakeActions(done), signal);
  for (const percent of [101, 150, -1, 2.5]) assert.deepEqual(await reply({ kind: "volume", percent }), { say: volumeBoundsSay });
  for (const every of [4, 601, 0]) assert.deepEqual(await reply({ kind: "set", id: "morning", every }), { say: everyBoundsSay });
  assert.deepEqual(done, []);
  await reply({ kind: "volume", percent: 0 });
  await reply({ kind: "volume", percent: 100 });
  await reply({ kind: "set", id: "morning", every: 5 });
  await reply({ kind: "set", id: "morning", every: 600 });
  await reply({ kind: "set", id: "morning", every: null });
  await reply({ kind: "music", what: "next" });
  assert.deepEqual(done, ["volume 0", "volume 100", "set morning 5 false", "set morning 600 false", "set morning null false", "music next"]);
  assert.deepEqual(await moreReply({ kind: "music", what: "pause" }, false, pages, { page: fakeActions([]).page }, signal), { say: "I couldn't change the music. My hub tools are off.", note: hubOffNote }, "no music actions, nothing done");
  assert.deepEqual(await moreReply({ kind: "set", id: "morning", every: 20 }, false, pages, { page: fakeActions([]).page }, signal), { say: noSuchPageSay }, "no plug, no sets");
});

test("a timed page asks the hub as words with its seconds, and says how long it's up for", async () => {
  const hub = await standInHub((_request, body) => ({ status: 200, body: { open: "weather", seconds: (JSON.parse(body) as { seconds: number }).seconds } }));
  assert.deepEqual(await openPageFor(token, "weather", 60, signal, hub.url), { say: "It's on the wall for a minute.", did: pagePutUp("weather", 60_000) });
  assert.deepEqual(await openPageFor(token, "weather", 30, signal, hub.url), { say: "It's on the wall for 30 seconds.", did: pagePutUp("weather", 30_000) });
  assert.deepEqual(hub.asked.map((one) => [one.method, one.url, one.authorization, one.body]), [
    ["POST", "/wall/page", `Bearer ${token}`, JSON.stringify({ page: "weather", by: "words", seconds: 60 })],
    ["POST", "/wall/page", `Bearer ${token}`, JSON.stringify({ page: "weather", by: "words", seconds: 30 })],
  ]);
  const guarded = await standInHub(() => ({ status: 403, body: { error: "private" } }));
  assert.deepEqual(await openPageFor(token, "deals", 60, signal, guarded.url), { say: pagePrivateSay });
  const off = await standInHub(() => ({ status: 404, body: { error: "The wall is switched off" } }));
  assert.equal((await openPageFor(token, "weather", 60, signal, off.url)).note, "the wall is off in the hub until it has WALL_TOKEN in api/.env, so set that and restart the hub");
  assert.deepEqual(await openPageFor(null, "weather", 60, signal, hub.url), { say: "I couldn't put that on the wall. My hub tools are off.", note: hubOffNote });
  assert.deepEqual([secondsSaid(120), secondsSaid(90), secondsSaid(10)], ["2 minutes", "a minute and a half", "10 seconds"]);
});

test("music words post to the hub's Spotify routes, and say when Spotify is off or the hub said no", async () => {
  const hub = await standInHub(() => ({ status: 204, body: {} }));
  assert.deepEqual(await musicMove(token, "pause", signal, hub.url), { say: "Paused.", did: { what: "paused the music", undo: { kind: "hub", steps: [{ method: "POST", path: "/spotify/play", body: {} }], say: "Playing again.", lastsMs: 900_000 } } });
  assert.deepEqual(await musicMove(token, "next", signal, hub.url), { say: "Next one.", did: { what: "skipped a song", undo: { kind: "hub", steps: [{ method: "POST", path: "/spotify/previous", body: {} }], say: "Back to the one before.", lastsMs: 900_000 } } });
  assert.deepEqual(await musicVolume(token, 30, signal, hub.url), { say: "The music's at 30%.", did: { what: "set the music to 30%", undo: { kind: "none", why: "I couldn't see how loud it was before" } } });
  assert.deepEqual(hub.asked.map((one) => [one.url, one.body]), [["/spotify/pause", "{}"], ["/spotify/next", "{}"], ["/spotify/playing", ""], ["/spotify/volume", JSON.stringify({ percent: 30 })]]);
  const loud = await standInHub((one) => (one.url === "/spotify/playing" ? { status: 200, body: { device: { volumePercent: 55 } } } : { status: 204, body: {} }));
  assert.deepEqual((await musicVolume(token, 30, signal, loud.url)).did?.undo, { kind: "hub", steps: [{ method: "POST", path: "/spotify/volume", body: { percent: 55 } }], say: "The music's back at 55%.", lastsMs: 900_000 }, "seen first, so it can go back to it");
  const off = await standInHub(() => ({ status: 404, body: { error: "Spotify is switched off" } }));
  assert.match((await musicMove(token, "play", signal, off.url)).note ?? "", /SPOTIFY_CLIENT_ID and SPOTIFY_REDIRECT_URI/);
  const none = await standInHub(() => ({ status: 404, body: { error: "Nothing is playing" } }));
  assert.deepEqual(await musicMove(token, "pause", signal, none.url), { say: "I couldn't change the music. The hub gave an error.", note: "the hub said: Nothing is playing" });
  assert.deepEqual(await musicMove(null, "pause", signal, hub.url), { say: "I couldn't change the music. My hub tools are off.", note: hubOffNote });
  assert.deepEqual(Object.keys(voiceMoreActions(token, false)), ["page"], "music off gives no music actions");
  assert.deepEqual(Object.keys(voiceMoreActions(token, true)), ["page", "music", "volume"]);
});
