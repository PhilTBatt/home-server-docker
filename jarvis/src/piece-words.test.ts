import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { walkApartWords, walkTogetherWords, walkWordIn } from "./build-walk.js";
import { designWordIn } from "./design-words.js";
import { listWordIn } from "./lists.js";
import { failed, hubErrorWhy, hubSilentWhy } from "./manner.js";
import { modelWordIn } from "./model-words.js";
import { onPieceWord, pieceDoes, pieceFailedSay, pieceGuestSay, pieceLockedSay, pieceNamedWords, pieceThisWords, pieceWordIn } from "./piece-words.js";
import { printWordIn } from "./print-list.js";

const signal = new AbortController().signal;

async function hubWith(answers: { status: number; body: unknown }[]) {
  const asked: { url: string; body: unknown }[] = [];
  const server = createServer((request, response) => {
    let text = "";
    request.on("data", (piece) => (text += String(piece)));
    request.on("end", () => {
      asked.push({ url: request.url ?? "", body: JSON.parse(text) as unknown });
      const { status, body } = answers.shift() ?? { status: 500, body: {} };
      response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  return { asked, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, close: () => new Promise((done) => server.close(done)) };
}

test("putting a model together is his by its name or as the one on the wall, and clashes with nothing else he listens for", () => {
  for (const words of pieceThisWords) assert.deepEqual(pieceWordIn(words), { kind: "this" }, words);
  assert.deepEqual(pieceNamedWords.map((words) => pieceWordIn(words)), [{ kind: "named", words: "phone stand" }, { kind: "named", words: "hinge box" }, { kind: "named", words: "phone stand" }, { kind: "named", words: "lamp" }]);
  assert.deepEqual(pieceWordIn("Right, they're all printed. Help me put the cable tidy together please"), { kind: "named", words: "cable tidy" });
  assert.deepEqual(pieceWordIn("walk me through putting my little robot together"), { kind: "named", words: "little robot" });
  for (const words of [...walkTogetherWords, ...walkApartWords, "put it together, please"]) assert.deepEqual([pieceWordIn(words), walkWordIn(words)?.kind], [null, "move"], `${words} is what's on the workbench coming apart or going back`);
  for (const [said, name] of [["Help me put my PC together", "pc"], ["put the computer together", "pc"], ["help me put the room board's case together", "room board's case"]] as const) assert.deepEqual(walkWordIn(said), { kind: "start", name }, said);
  for (const said of ["help me put my pc together", "put the computer together"]) assert.equal(pieceWordIn(said), null, said);
  assert.deepEqual(pieceWordIn("help me put the room board's case together"), { kind: "named", words: "room board's case" }, "one he's printed comes first, and the walk-through's own case if there's none");
  for (const words of [...pieceThisWords, ...pieceNamedWords]) assert.deepEqual([walkWordIn(words), modelWordIn(words), designWordIn(words), printWordIn(words), listWordIn(words)], [null, null, null, null, null], words);
  for (const not of ["put a shopping list together", "put together a playlist for tonight", "let's put a plan together", "help me put a report together", "can you put a meal plan together", "help me put things together", "how do these go together", "put the bins out", "help me put together a reply to that email", `help me put the ${"x".repeat(90)} together`, "help me put the one with the really long name nobody says together", "together"]) assert.equal(pieceWordIn(not), null, not);
  assert.deepEqual([pieceDoes({ kind: "this" }), pieceDoes({ kind: "named", words: "lamp" })], ["take you through putting the model on the wall together", 'take you through putting "lamp" together']);
});

test("a name the hub won't or can't look up is a question for Claude, and one it knows with no steps yet still gets the hub's own words", async () => {
  const hub = await hubWith([{ status: 409, body: { error: "The hub's in guest mode" } }, { status: 423, body: { error: "locked" } }, { status: 500, body: { error: "oops" } }, { status: 409, body: { error: "x", say: "Nobody's written how that goes together yet.", why: "no steps" } }]);
  const tent = () => onPieceWord("token", { kind: "named", words: "tent" }, signal, hub.url);
  assert.deepEqual([await tent(), await tent(), await tent()], [null, null, null]);
  assert.equal((await tent())?.say, "Nobody's written how that goes together yet.");
  await hub.close();
});

test("he starts it on the hub and opens the workbench on the wall, and a name the hub doesn't know goes on to Claude", async () => {
  const hub = await hubWith([{ status: 201, body: { say: "Hinge box, in 3 steps.", open: { guide: "model-0000000a", key: 12 }, model: "0000000a" } }, { status: 200, body: { open: "model" } }, { status: 404, body: { error: "none", say: "I can't find a model by that name in your library." } }, { status: 409, body: { error: "x", say: "Nobody's written how that goes together yet.", why: "no steps" } }, { status: 409, body: { error: "The hub's in guest mode" } }, { status: 423, body: { error: "locked" } }, { status: 500, body: { error: "oops" } }]);
  const go = (word: Parameters<typeof onPieceWord>[1]) => onPieceWord("token", word, signal, hub.url);
  assert.deepEqual(await go({ kind: "named", words: "hinge box" }), { say: "Hinge box, in 3 steps.", home: true, key: 12, note: "model steps started, on the wall" });
  assert.deepEqual(hub.asked, [{ url: "/pieces/start", body: { said: "hinge box" } }, { url: "/wall/page", body: { page: "bench", by: "words" } }]);
  assert.equal(await go({ kind: "named", words: "team" }), null);
  assert.equal((await go({ kind: "this" }))?.say, "Nobody's written how that goes together yet.");
  assert.equal((await go({ kind: "this" }))?.say, pieceGuestSay);
  assert.equal((await go({ kind: "this" }))?.say, pieceLockedSay);
  assert.deepEqual(hub.asked[3].body, { said: null });
  assert.equal((await go({ kind: "this" }))?.say, failed(pieceFailedSay, hubErrorWhy));
  await hub.close();
  assert.equal((await onPieceWord("token", { kind: "this" }, signal, "http://127.0.0.1:1"))?.say, failed(pieceFailedSay, hubSilentWhy));
  assert.equal(await onPieceWord("token", { kind: "named", words: "tent" }, signal, "http://127.0.0.1:1"), null, "how do I put a tent together is Claude's to answer when the hub isn't there to ask");
  assert.equal(await onPieceWord(null, { kind: "this" }, signal), null, "with no hub tools the words aren't his");
});
