import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { listWordIn } from "./lists.js";
import { failed, hubErrorWhy, hubSilentWhy } from "./manner.js";
import { modelDoes, modelFailedSay, modelFlatSay, modelGuestSay, modelNoLinkSay, modelNotKeptSay, modelNotOnListSay, modelOnePlateSay, modelSeveralSay, modelShowFailedSay, modelStepSays, modelSteps, modelStepWords, modelWordIn, onModelWord, readLinked } from "./model-words.js";
import { wayOfId } from "./phrase-ways.js";
import { phrases } from "./phrases.js";
import { printWordIn } from "./print-list.js";
import { showControlIn, slideshowIn } from "./show-words.js";
import { requestIn } from "./code-words.js";

const signal = new AbortController().signal;
const item = (id: string, text: string, model: { id: string; title: string } | null = null) => ({ id, text, at: "2026-12-14T09:00:00.000Z", note: null, done: null, model });
const held = { most: {}, items: [item("0000000a", "A hook for the hallway", { id: "printables-101", title: "Hall hook" }), item("0000000b", "Cable clips"), item("0000000c", "Cable tidy", { id: "000000ab", title: "Tidy" })] };

type Asked = { method: string; url: string; body: unknown; auth: string | undefined };

async function hubWith(answer: (ask: Asked) => { status: number; body: unknown }) {
  const asked: Asked[] = [];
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

test("his words for turning, tipping and zooming the model and for its next plate are exact, alone or at the end of something, and clash with nothing else he listens for", () => {
  assert.deepEqual(modelWordIn("Jarvis, turn it round."), { kind: "step", step: "round" });
  assert.deepEqual(modelWordIn("That's nice. Zoom in"), { kind: "step", step: "in" });
  for (const step of modelSteps) {
    assert.ok(modelStepWords[step].length >= 3, step);
    for (const words of modelStepWords[step]) {
      assert.deepEqual(modelWordIn(words), { kind: "step", step }, words);
      assert.equal(showControlIn(requestIn(words), false), null, `${words} isn't a slideshow word`);
      assert.equal(slideshowIn(requestIn(words)), null, words);
      assert.equal(printWordIn(words), null, words);
      assert.equal(listWordIn(words), null, words);
    }
  }
  const every = modelSteps.flatMap((step) => modelStepWords[step]);
  assert.equal(new Set(every).size, every.length, "no phrase means two things");
  for (const not of ["turn it off", "turn it up", "turn it down", "turn the lights round", "next", "next page", "zoom", "tip", "turn it", "show me the model", "show me the models", "show me my model", "zoom in on the map", "turn left at the lights"]) assert.equal(modelWordIn(not), null, not);
  assert.deepEqual(modelWordIn("show me the model for the hook"), { kind: "show", words: "hook" });
  assert.deepEqual(modelWordIn("Show me the hallway hook's model."), { kind: "show", words: "hallway hook" });
  assert.deepEqual(modelWordIn("show me the model for the cable clips on the wall"), { kind: "show", words: "cable clips" });
  for (const not of ["show me the model for it", "show me its model", "show me the model for", `show me the model for ${"x".repeat(90)}`]) assert.equal(modelWordIn(not), null, not);
  assert.deepEqual([modelDoes({ kind: "step", step: "round" }), modelDoes({ kind: "step", step: "in" }), modelDoes({ kind: "step", step: "plate" }), modelDoes({ kind: "show", words: "hook" })], ["turn the model on the wall round", "zoom in on the model on the wall", "show the model's next plate on the wall", 'put the model for "hook" on the wall']);
});

test("a turn is taken only while the wall's model page is open: otherwise the words aren't his and go on to Claude", async () => {
  let open = false;
  let plates = 2;
  const hub = await hubWith(() => (open ? { status: 200, body: { view: { plate: 2, yaw: 215, pitch: 25, zoom: 1, rev: 3 }, plates } } : { status: 409, body: { error: "The wall isn't showing the model page, so there's nothing to turn" } }));
  assert.equal(await onModelWord("token", { kind: "step", step: "round" }, signal, hub.url), null);
  assert.deepEqual(hub.asked, [{ method: "POST", url: "/bench/look", body: { step: "round" }, auth: "Bearer token" }]);
  open = true;
  for (const step of modelSteps) assert.deepEqual(await onModelWord("token", { kind: "step", step }, signal, hub.url), { say: modelStepSays[step], note: `model ${step}` }, step);
  plates = 1;
  assert.equal((await onModelWord("token", { kind: "step", step: "plate" }, signal, hub.url))?.say, modelOnePlateSay);
  assert.equal(await onModelWord(null, { kind: "step", step: "round" }, signal, hub.url), null, "with no hub tools the words aren't his");
  await hub.close();
  const guest = await hubWith(() => ({ status: 409, body: { error: "The hub's in guest mode, so the model library stays hidden until that's off" } }));
  assert.deepEqual(await onModelWord("token", { kind: "step", step: "left" }, signal, guest.url), { say: modelGuestSay });
  await guest.close();
  const flat = await hubWith(() => ({ status: 409, body: { error: "That's a picture, so it doesn't turn" } }));
  assert.deepEqual(await onModelWord("token", { kind: "step", step: "left" }, signal, flat.url), { say: modelFlatSay });
  await flat.close();
  const locked = await hubWith(() => ({ status: 423, body: { error: "The hub's locked down" } }));
  assert.deepEqual(await onModelWord("token", { kind: "step", step: "left" }, signal, locked.url), { say: failed(modelFailedSay, hubErrorWhy), note: "the hub said: The hub's locked down" });
  await locked.close();
  assert.equal((await onModelWord("token", { kind: "step", step: "left" }, signal, "http://127.0.0.1:1"))?.say, failed(modelFailedSay, hubSilentWhy));
});

test("show me the model for something on the print list finds its linked model, picks it and opens the wall's page, and says plainly when it can't", async () => {
  let kept = true;
  const hub = await hubWith((ask) => {
    if (ask.url === "/print-list") return { status: 200, body: held };
    if (ask.url === "/model-library/shown") return kept ? { status: 200, body: { shown: { id: "000000aa", title: "Hall hook", author: "maker_one", licence: "CC BY" } } } : { status: 404, body: { error: "The library has no model with that id" } };
    return { status: 200, body: {} };
  });
  assert.deepEqual(await onModelWord("token", { kind: "show", words: "hook for the hallway" }, signal, hub.url), { say: "The model for A hook for the hallway is on the wall.", note: "model shown" });
  assert.deepEqual(hub.asked.map((one) => [one.method, one.url, one.body]), [["GET", "/print-list", null], ["POST", "/model-library/shown", { model: "printables-101" }], ["POST", "/wall/page", { page: "model", by: "words" }]]);
  assert.deepEqual(await onModelWord("token", { kind: "show", words: "vase" }, signal, hub.url), { say: modelNotOnListSay });
  assert.deepEqual(await onModelWord("token", { kind: "show", words: "cable" }, signal, hub.url), { say: modelSeveralSay });
  assert.deepEqual(await onModelWord("token", { kind: "show", words: "cable clips" }, signal, hub.url), { say: modelNoLinkSay });
  kept = false;
  const before = hub.asked.length;
  assert.deepEqual(await onModelWord("token", { kind: "show", words: "cable tidy" }, signal, hub.url), { say: modelNotKeptSay });
  assert.deepEqual(hub.asked.slice(before).map((one) => one.url), ["/print-list", "/model-library/shown"], "the wall isn't opened for a model that isn't there");
  await hub.close();
  const guest = await hubWith(() => ({ status: 200, body: { items: [], guest: true } }));
  assert.deepEqual(await onModelWord("token", { kind: "show", words: "hook" }, signal, guest.url), { say: modelGuestSay });
  await guest.close();
  const down = await hubWith(() => ({ status: 500, body: { error: "The print list couldn't be read just now" } }));
  assert.equal((await onModelWord("token", { kind: "show", words: "hook" }, signal, down.url))?.say, failed(modelShowFailedSay, hubErrorWhy));
  await down.close();
  assert.deepEqual(readLinked({ items: [{ id: "0000000a", text: "Hook\u202e", model: { id: "../etc", title: "x" } }] }), [{ id: "0000000a", text: "Hook", model: null }]);
  assert.equal(readLinked({ items: [{ id: "nope", text: "x" }] }), null);
});

test("the phrases are on what he can say, as his own code that asks first on the phone, and what he says back keeps his manner", () => {
  const turn = phrases.find((one) => one.id === "model-turn");
  const show = phrases.find((one) => one.id === "model-show");
  assert.deepEqual([turn?.matcher, turn?.kind, turn?.phone, show?.matcher, show?.kind, show?.phone], ["modelWordIn", "step", "asks first", "modelWordIn", "show", "asks first"]);
  assert.match(turn?.does ?? "", /only while the workbench is open there/);
  for (const words of [...(turn?.says ?? []), ...(show?.says ?? [])]) assert.notEqual(modelWordIn(words), null, words);
  assert.equal(wayOfId("model-turn"), wayOfId("print-tick"));
  for (const say of [...Object.values(modelStepSays), modelOnePlateSay, modelFailedSay, modelShowFailedSay, modelGuestSay, modelNotOnListSay, modelSeveralSay, modelNoLinkSay, modelNotKeptSay]) {
    assert.doesNotMatch(say, /!|sorry|apolog|unfortunately/i, say);
    assert.match(say, /\.$/, say);
    assert.ok(say.length <= 90, say);
  }
});
