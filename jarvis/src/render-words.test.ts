import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { designWordIn } from "./design-words.js";
import { failed, hubErrorWhy, hubSilentWhy } from "./manner.js";
import { modelWordIn } from "./model-words.js";
import { phrases } from "./phrases.js";
import { freeAfterOutside, idsOf, wayOfId } from "./phrase-ways.js";
import { onRenderWord, renderBusySay, renderDoes, renderFailedSay, renderFilmSay, renderFilmWords, renderGuestSay, renderLockedSay, renderNoModelSay, renderNoRoomSay, renderNothingSay, renderOffSay, renderPictureSay, renderPictureWords, renderStopFailedSay, renderStoppedSay, renderStopWords, renderWordIn, type RenderWord } from "./render-words.js";
import { openHouse } from "./stand-in-house.js";
import { hubsPages } from "./stand-in-pages.js";

const signal = new AbortController().signal;
type Ask = { method: string; url: string; body: unknown; auth: string | undefined };

async function hubWith(answer: (ask: Ask) => { status: number; body: unknown }) {
  const asked: Ask[] = [];
  const server = createServer((request, response) => {
    let text = "";
    request.on("data", (piece) => (text += String(piece)));
    request.on("end", () => {
      const ask = { method: request.method ?? "", url: request.url ?? "", body: text === "" ? null : (JSON.parse(text) as unknown), auth: request.headers.authorization };
      asked.push(ask);
      const { status, body } = answer(ask);
      response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  return { asked, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, close: () => new Promise((done) => server.close(done)) };
}

const picture: RenderWord = { kind: "picture", sure: true };
const film: RenderWord = { kind: "turn", sure: true };
const stop: RenderWord = { kind: "stop", sure: true };

test("a picture, a turning film and stopping one are his, and nothing else he listens for takes them", () => {
  for (const [words, kind] of [[renderPictureWords, "picture"], [renderFilmWords, "turn"], [renderStopWords, "stop"]] as const)
    for (const said of words) {
      assert.deepEqual(renderWordIn(said), { kind, sure: true }, said);
      assert.deepEqual(idsOf(said), [`render-${kind === "turn" ? "film" : kind}`], said);
      assert.deepEqual([modelWordIn(said), designWordIn(said)], [null, null], said);
    }
  assert.deepEqual(renderWordIn("Right, that's the one. Can you make me a proper picture of the model on the wall please?"), picture);
  for (const said of ["make a Blender picture of it", "render it in Blender", "make a proper Blender picture"]) assert.deepEqual(renderWordIn(said), picture, said);
  for (const said of ["make a Blender film of it", "make a spinning film of my model", "make a video of the model going round"]) assert.deepEqual(renderWordIn(said), film, said);
});

test("words that could be about anything are only his while a model's up, so they're marked as unsure", () => {
  for (const [said, kind] of [["make a picture of it", "picture"], ["make me a proper picture of that", "picture"], ["render it", "picture"], ["make a film of it turning", "turn"], ["make a spinning film of that", "turn"], ["stop the picture", "stop"], ["stop making the film", "stop"]] as const) assert.deepEqual(renderWordIn(said), { kind, sure: false }, said);
});

test("photos, films to watch, explainers, pictures on the wall and drawing are left alone", () => {
  for (const said of ["take a picture of the model", "take a picture", "show me a picture of the model", "put a picture of the model on the wall", "make a picture of a dog", "make me a picture", "make a film about how a ratchet works", "make a film of how the model works", "make a film of it", "make an explainer of the model", "make an animation of the model", "make a film of my design", "put a film on", "stop the film", "pause the film", "stop the video", "stop the slideshow", "stop the blender", "stop", "make a picture of the model train", "make a model of the picture", "don't make a picture of the model", "I made a picture of the model", "should I make a picture of the model", "what's a render", "film the model turning"]) assert.equal(renderWordIn(said), null, said);
});

test("he sends only the kind, and what the hub says back becomes his own fixed words", async () => {
  let reply: { status: number; body: unknown } = { status: 202, body: { job: { id: "0000000b", title: "Say this instead" } } };
  const hub = await hubWith(() => reply);
  const ask = async (word: RenderWord) => (await onRenderWord("token", word, signal, hub.url))?.say;
  assert.deepEqual([await ask(picture), await ask(film)], [renderPictureSay, renderFilmSay]);
  assert.deepEqual(hub.asked, [{ method: "POST", url: "/renders", body: { kind: "still" }, auth: "Bearer token" }, { method: "POST", url: "/renders", body: { kind: "turn" }, auth: "Bearer token" }]);
  for (const [status, error, say] of [
    [404, "There's no model to make a picture of", renderNoModelSay],
    [409, "One is being made already", renderBusySay],
    [409, "The hub's in guest mode", renderGuestSay],
    [423, "The hub's locked down", renderLockedSay],
    [503, "The server hasn't the memory for it just now", renderNoRoomSay],
    [503, "no room", renderNoRoomSay],
    [503, "The picture maker isn't running", renderOffSay],
    [500, "oops", failed(renderFailedSay, hubErrorWhy)],
  ] as const) {
    reply = { status, body: { error } };
    assert.equal(await ask(picture), say, `${status} ${error}`);
  }
  await hub.close();
  assert.equal((await onRenderWord("token", film, signal, "http://127.0.0.1:1"))?.say, failed(renderFailedSay, hubSilentWhy));
  assert.equal(await onRenderWord(null, picture, signal), null, "with no login for the hub the words aren't his");
});

test("make a picture of it asks for one only while the wall has a model up, and goes to Claude otherwise", async () => {
  let page: string | null = null;
  let guest = false;
  let bench: { status: number; body: unknown } = { status: 403, body: { error: "names from outside" } };
  const hub = await hubWith(({ url }) => (url === "/wall/looking" ? { status: 200, body: { page: page === null ? null : { id: page }, guest } } : url === "/bench" ? bench : { status: 202, body: {} }));
  const unsure: RenderWord = { kind: "picture", sure: false };
  const ask = async () => (await onRenderWord("token", unsure, signal, hub.url))?.say ?? null;
  const posts = () => hub.asked.filter((one) => one.method === "POST").length;
  assert.equal(await ask(), null);
  page = "trains";
  assert.equal(await ask(), null);
  page = "bench";
  bench = { status: 200, body: { what: "circuit" } };
  assert.equal(await ask(), null, "a circuit on the workbench isn't a model");
  assert.equal(posts(), 0);
  bench = { status: 403, body: {} };
  assert.equal(await ask(), renderPictureSay);
  bench = { status: 200, body: { what: "picture" } };
  assert.equal(await ask(), renderPictureSay);
  page = "model";
  assert.equal(await ask(), renderPictureSay);
  assert.equal(posts(), 3);
  guest = true;
  assert.equal(await ask(), null);
  await hub.close();
  assert.equal(await onRenderWord("token", unsure, signal, "http://127.0.0.1:1"), null);
});

test("stopping says what happened, and words that may mean something else go on to Claude when nothing was being made", async () => {
  let reply: { status: number; body: unknown } = { status: 200, body: { stopped: true } };
  const hub = await hubWith(() => reply);
  const ask = async (sure: boolean) => (await onRenderWord("token", { kind: "stop", sure }, signal, hub.url))?.say ?? null;
  assert.deepEqual([await ask(true), await ask(false)], [renderStoppedSay, renderStoppedSay]);
  assert.deepEqual(hub.asked[0], { method: "DELETE", url: "/renders/job", body: null, auth: "Bearer token" });
  reply = { status: 200, body: { stopped: false } };
  assert.deepEqual([await ask(true), await ask(false)], [renderNothingSay, null]);
  reply = { status: 423, body: {} };
  assert.equal(await ask(true), renderLockedSay);
  reply = { status: 500, body: {} };
  assert.deepEqual([await ask(true), await ask(false)], [failed(renderStopFailedSay, hubErrorWhy), null]);
  await hub.close();
  assert.equal((await onRenderWord("token", stop, signal, "http://127.0.0.1:1"))?.say, failed(renderStopFailedSay, hubSilentWhy));
});

test("in the room and from the phone the whole chat does it, and someone else's words need a yes first", async () => {
  const house = await openHouse({ pages: await hubsPages() });
  const posts = (turn: { asks: { method: string; path: string; body: unknown }[] }) => turn.asks.filter((one) => one.path.startsWith("/renders")).map((one) => [one.method, one.path, one.body]);
  try {
    const said = await house.say("Make a film of the model turning");
    assert.deepEqual([posts(said), said.said, said.claude], [[["POST", "/renders", { kind: "turn" }]], [renderFilmSay], []]);
    const unsure = await house.say("Make a picture of it");
    assert.deepEqual([posts(unsure), unsure.claude.length], [[], 1]);
    await house.say("show me the workbench");
    assert.deepEqual(posts(await house.say("Make a picture of it")), [["POST", "/renders", { kind: "still" }]]);
    assert.deepEqual(posts(await house.say("Stop the picture")), [["DELETE", "/renders/job", null]]);
    assert.deepEqual(posts(await house.phone("make a picture of the model")), [["POST", "/renders", { kind: "still" }]]);
    assert.deepEqual(posts(await house.phone("make a picture of the model", "no")), []);
    const phoned = await house.phone("make a picture of it");
    assert.deepEqual([posts(phoned), phoned.claude.length], [[], 1], "on the phone there's no telling what it is, so Claude answers");
  } finally {
    await house.end();
  }
  for (const id of ["render-picture", "render-film", "render-stop"]) {
    assert.deepEqual([wayOfId(id), freeAfterOutside.includes(id)], ["does", false], id);
    assert.equal(phrases.find((one) => one.id === id)?.viaHub, true, id);
  }
});

test("guests get no pictures and the hub isn't asked", async () => {
  const house = await openHouse({ pages: await hubsPages() });
  try {
    await house.mode("guest");
    const turn = await house.say("Make a picture of the model");
    assert.deepEqual(turn.asks.filter((one) => one.path.startsWith("/renders")), []);
    assert.equal(turn.claude.length, 0);
  } finally {
    await house.end();
  }
});

test("what he says keeps his manner, and the phone's question says what will be made", () => {
  for (const say of [renderBusySay, renderFilmSay, renderGuestSay, renderLockedSay, renderNoModelSay, renderNoRoomSay, renderNothingSay, renderOffSay, renderPictureSay, renderStoppedSay]) assert.doesNotMatch(say, /!|sorry|apolog|\bsir\b/i, say);
  assert.equal(new Set([picture, film, stop].map(renderDoes)).size, 3);
});
