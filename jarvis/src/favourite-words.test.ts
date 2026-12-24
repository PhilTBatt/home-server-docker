import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { favouriteAddWords, favouriteDoes, favouriteFailedSay, favouriteReadWords, favouriteRemoveWords, favouriteWordIn, favouritesFullSay, favouritesNotReadSay, favouritesSaid, mostFavouritesSaid, noFavouritesSay, notThatPageSay, nothingOpenOffSay, nothingOpenSay, onFavouriteWord, readFavouriteTitles } from "./favourite-words.js";
import { buildWordIn } from "./build-list.js";
import { hubErrorWhy, hubOddWhy, hubSilentWhy, hubToolsOffWhy, offInHubWhy } from "./manner.js";
import { printWordIn } from "./print-list.js";
import { wayOf } from "./phrase-ways.js";

type Asked = { method: string; url: string; auth: string; body: unknown };

async function hubSaying(answer: (asked: Asked) => { status: number; body: unknown }) {
  const asked: Asked[] = [];
  const server = createServer((request, response) => {
    let text = "";
    request.on("data", (part) => (text += part));
    request.on("end", () => {
      const one = { method: request.method ?? "", url: request.url ?? "", auth: request.headers.authorization ?? "", body: text === "" ? null : JSON.parse(text) };
      asked.push(one);
      const { status, body } = answer(one);
      response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const say = (kind: "add" | "remove" | "read") => onFavouriteWord("made-up-token", { kind }, new AbortController().signal, url);
  return { asked, say, url, close: () => new Promise((done) => server.close(done)) };
}

test("the words for a favourite are caught whole, with his name or a please, at the end of more, and nothing near them is", () => {
  for (const words of favouriteAddWords) assert.deepEqual(favouriteWordIn(words), { kind: "add" }, words);
  for (const words of favouriteRemoveWords) assert.deepEqual(favouriteWordIn(words), { kind: "remove" }, words);
  for (const words of favouriteReadWords) assert.deepEqual(favouriteWordIn(words), { kind: "read" }, words);
  assert.deepEqual(favouriteWordIn("Jarvis, make this a favourite."), { kind: "add" });
  assert.deepEqual(favouriteWordIn("Make this a favourite please"), { kind: "add" });
  assert.deepEqual(favouriteWordIn("I like this one. Make this a favourite."), { kind: "add" });
  assert.deepEqual(favouriteWordIn("Take this off my favourites."), { kind: "remove" });
  for (const words of ["what's your favourite page", "make this a favourite of yours if you like it", "is this a favourite", "my favourite film is on tonight", "make the weather a favourite", "add this to the build list", "what are my favourites on spotify", "favourite"]) assert.equal(favouriteWordIn(words), null, words);
  for (const words of [...favouriteAddWords, ...favouriteRemoveWords, ...favouriteReadWords]) assert.deepEqual([buildWordIn(words), printWordIn(words)], [null, null], words);
});

test("only Phil's own words star a page or take one off: Claude can't say them for him through the phrase tool, though he can read the list", () => {
  for (const words of [...favouriteAddWords, ...favouriteRemoveWords]) assert.equal(wayOf(words), "never", words);
  for (const words of favouriteReadWords) assert.equal(wayOf(words), "does", words);
});

test("making the open page a favourite sends only on, with his token, and says the page's title back", async () => {
  const hub = await hubSaying((asked) => ({ status: 200, body: { page: "weather", title: "Weather", on: (asked.body as { on: boolean }).on, changed: true, favourites: 2 } }));
  assert.deepEqual(await hub.say("add"), { say: "Weather is a favourite now. It'll come first on the map of pages." });
  assert.deepEqual(await hub.say("remove"), { say: "Weather is off your favourites." });
  assert.deepEqual(hub.asked, [
    { method: "POST", url: "/wall/favourites", auth: "Bearer made-up-token", body: { on: true } },
    { method: "POST", url: "/wall/favourites", auth: "Bearer made-up-token", body: { on: false } },
  ]);
  await hub.close();
  const same = await hubSaying((asked) => ({ status: 200, body: { page: "weather", title: "Weather", on: (asked.body as { on: boolean }).on, changed: false, favourites: 2 } }));
  assert.deepEqual([await same.say("add"), await same.say("remove")], [{ say: "Weather is a favourite already." }, { say: "Weather wasn't a favourite." }]);
  await same.close();
});

test("each way the hub can say no has its own plain line, and nothing is claimed that didn't happen", async () => {
  const cases: [number, unknown, "add" | "remove", string][] = [
    [409, { error: "No page is open on the wall, so there's nothing to make a favourite" }, "add", nothingOpenSay],
    [409, { error: "No page is open on the wall, so there's nothing to make a favourite" }, "remove", nothingOpenOffSay],
    [409, { error: "That page only comes up by itself, so it can't be a favourite" }, "add", notThatPageSay],
    [409, { error: "That's the most favourites there can be: 12, so take one off first" }, "add", favouritesFullSay],
    [404, { error: "The wall is switched off" }, "add", `${favouriteFailedSay} ${offInHubWhy}`],
    [409, { error: "The hub's in guest mode, so favourite pages aren't changed until that's off" }, "add", `${favouriteFailedSay} ${hubErrorWhy}`],
    [423, { error: "The hub's locked down" }, "add", `${favouriteFailedSay} ${hubErrorWhy}`],
    [500, { error: "The favourite pages couldn't be saved, so nothing was changed" }, "remove", `${favouriteFailedSay} ${hubErrorWhy}`],
    [200, { page: "weather", on: true, changed: true }, "add", `${favouriteFailedSay} ${hubOddWhy}`],
    [200, { page: "weather", title: "Weather", on: false, changed: true }, "add", `${favouriteFailedSay} ${hubOddWhy}`],
    [200, { page: "weather", title: "x".repeat(61), on: true, changed: true }, "add", `${favouriteFailedSay} ${hubOddWhy}`],
  ];
  for (const [status, body, kind, say] of cases) {
    const hub = await hubSaying(() => ({ status, body }));
    assert.equal((await hub.say(kind)).say, say, `${status} ${kind}`);
    await hub.close();
  }
  assert.equal((await onFavouriteWord(null, { kind: "add" }, new AbortController().signal)).say, `${favouriteFailedSay} ${hubToolsOffWhy}`);
  assert.equal((await onFavouriteWord("made-up-token", { kind: "add" }, new AbortController().signal, "http://127.0.0.1:1")).say, `${favouriteFailedSay} ${hubSilentWhy}`);
  assert.equal((await onFavouriteWord("made-up-token", { kind: "read" }, new AbortController().signal, "http://127.0.0.1:1")).say, `${favouritesNotReadSay} ${hubSilentWhy}`);
});

test("he reads the favourites in order by their titles, cleaned and capped, and says so when there are none or the list is odd", async () => {
  assert.equal(favouritesSaid([]), noFavouritesSay);
  assert.equal(favouritesSaid(["Weather"]), "Your one favourite page is Weather.");
  assert.equal(favouritesSaid(["Weather", "Your trains", "Night sky"]), "Your favourite pages are Weather, Your trains and Night sky.");
  assert.deepEqual(readFavouriteTitles({ favourites: [{ id: "weather", title: "Wea\u0007ther\n page" }] }), ["Wea ther page"]);
  assert.equal(readFavouriteTitles({ favourites: Array.from({ length: 30 }, () => ({ title: "A page" })) })?.length, mostFavouritesSaid);
  for (const bad of [{}, { favourites: "weather" }, { favourites: [{ id: "weather" }] }, { favourites: ["weather"] }, { favourites: [{ title: "" }] }, { favourites: [{ title: "x".repeat(61) }] }, { favourites: [null] }]) assert.equal(readFavouriteTitles(bad), null, JSON.stringify(bad));
  const hub = await hubSaying(() => ({ status: 200, body: { most: 12, read: true, starred: ["sky", "weather"], favourites: [{ id: "sky", title: "Night sky" }, { id: "weather", title: "Weather" }], folders: [] } }));
  assert.deepEqual(await hub.say("read"), { say: "Your favourite pages are Night sky and Weather." });
  assert.deepEqual(hub.asked, [{ method: "GET", url: "/wall/favourites", auth: "Bearer made-up-token", body: null }]);
  await hub.close();
  for (const [status, body, say] of [[200, { favourites: "none" }, `${favouritesNotReadSay} ${hubOddWhy}`], [404, { error: "The wall is switched off" }, `${favouritesNotReadSay} ${offInHubWhy}`], [423, { error: "locked" }, `${favouritesNotReadSay} ${hubErrorWhy}`]] as const) {
    const odd = await hubSaying(() => ({ status, body }));
    assert.equal((await odd.say("read")).say, say);
    await odd.close();
  }
});

test("what the phone is told a favourite word would do", () => {
  assert.deepEqual([favouriteDoes({ kind: "add" }), favouriteDoes({ kind: "remove" }), favouriteDoes({ kind: "read" })], ["make the page that's on the wall a favourite", "take the page that's on the wall off your favourites", "tell you your favourite pages"]);
});
