import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { codeWordIn } from "./code-words.js";
import { allowedHubTools, hubActionTools, hubReadTools, hubServerFor, needsHubYes, actionQuestion } from "./hub-tools.js";
import { lightWordIn } from "./light-words.js";
import { modeWordIn } from "./modes.js";
import { builtInScenes, sceneAction, sceneDoes, sceneSaid, sceneWordIn, scenesOffNote } from "./scene-words.js";
import { sceneActionTools, sceneReadTools, setSceneText } from "./scene-tools.js";

async function standIn(answer: () => { status: number; body: unknown }) {
  const seen: { method: string; url: string; body: string; auth: string }[] = [];
  const server = createServer((request: IncomingMessage, response: ServerResponse) => {
    let body = "";
    request.on("data", (chunk) => (body += chunk));
    request.on("end", () => {
      seen.push({ method: request.method ?? "", url: request.url ?? "", body, auth: request.headers.authorization ?? "" });
      const reply = answer();
      response.writeHead(reply.status, { "content-type": "application/json" });
      response.end(JSON.stringify(reply.body));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, seen, close: () => new Promise<void>((resolve) => server.close(() => resolve())) };
}

const signal = new AbortController().signal;

test("a scene is asked for by words that can't be a mode: room to, scene, and a name with scene or lights after it", () => {
  const ids = (said: string) => sceneWordIn(said)?.id ?? null;
  assert.deepEqual(["Room to gaming.", "Jarvis, set the room for a film", "Scene bed", "Film scene.", "Gaming lights", "Bed lights please", "Film mode", "Start movie night", "Set the room to late film", "Put the room into gaming", "Scene film night", "Movie night lights", "Scene late film", "I'm done for today. Room to bed."].map(ids), ["gaming", "film", "bed", "film", "gaming", "bed", "film", "film", "late-film", "gaming", "film", "film", "late-film", "bed"]);
  assert.deepEqual(sceneWordIn("Room to gaming."), { kind: "set", id: "gaming", name: "gaming" });
});

test("the hub's mode words still switch the mode and are never a scene, and a scene's words are never a mode", () => {
  for (const said of ["Gaming mode", "Game mode", "Gaming time", "Bedtime", "Bed mode", "Bedtime mode", "I'm going to bed", "Time for bed", "Coding mode", "Normal mode", "Guest mode", "Bedtime at eleven"]) {
    assert.equal(sceneWordIn(said), null, said);
    assert.notEqual(modeWordIn(said, "normal", true), null, said);
  }
  assert.deepEqual(modeWordIn("Gaming mode", "normal"), { kind: "set mode", mode: "gaming" });
  assert.deepEqual(modeWordIn("Bedtime", "normal"), { kind: "set mode", mode: "bedtime" });
  for (const said of ["Room to gaming", "Scene bed", "Gaming lights", "Film mode", "Bed lights", "Set the room for a film", "Film scene"]) {
    assert.equal(modeWordIn(said, "normal", true), null, said);
    assert.equal(codeWordIn(said, true, true, true, null, true, true, true), null, said);
  }
});

test("a question, bare words and the lights' own words are never a scene", () => {
  for (const said of ["Gaming", "Bed", "Film", "Which scene is on?", "Turn the lights on", "Lights on", "The lights", "Turn on the lights", "Dim the lights", "Party lights", "Ceiling lights", "Christmas lights", "What scenes are there", "Make the room warmer", "Scene"]) assert.equal(sceneWordIn(said), null, said);
  for (const said of ["Room to gaming", "Scene bed", "Gaming lights", "Bed lights", "Film scene"]) assert.equal(lightWordIn(said), null, said);
  assert.notEqual(lightWordIn("Lights on"), null);
});

test("a name with scene or lights after it is a scene only for the built-in three and their other words, so everyday words go to Claude", () => {
  for (const said of ["Film night.", "Movie night", "movie night", "film time", "more lights", "we need lights", "Northern lights.", "new scene", "that scene", "Delete that scene.", "Late film scene", "Desk lights", "I love a movie night"]) assert.equal(sceneWordIn(said), null, said);
  for (const one of builtInScenes) assert.equal(sceneWordIn(`${one} lights`)?.id, one);
  assert.deepEqual(["movie scene", "games lights", "sleep lights", "the film scene", "movie mode"].map((said) => sceneWordIn(said)?.id), ["film", "gaming", "bed", "film", "film"]);
});

test("the hub is asked once for that scene with nothing left out, and Jarvis says the hub's own sentence only when it's plain words", async () => {
  let reply: { status: number; body: unknown } = { status: 200, body: { scene: "film", parts: {}, said: "Film: lights set; the bedroom TV on; Spotify isn't connected." } };
  const hub = await standIn(() => reply);
  const word = { kind: "set" as const, id: "late-film", name: "late film" };
  try {
    assert.deepEqual(await sceneAction("t0k", word, signal, hub.url), { say: "Film: lights set; the bedroom TV on; Spotify isn't connected." });
    assert.deepEqual(hub.seen[0], { method: "POST", url: "/scenes/late-film/set", body: "{}", auth: "Bearer t0k" });
    reply = { status: 200, body: { said: "Film: <script>alert(1)</script>" } };
    assert.equal((await sceneAction("t0k", word, signal, hub.url)).say, "I couldn't set the room for late film. The hub's answer made no sense.");
    reply = { status: 404, body: { error: "There's no scene called that" } };
    assert.equal((await sceneAction("t0k", word, signal, hub.url)).say, "I don't know a scene called late film.");
    reply = { status: 404, body: { error: "Room scenes are off" } };
    assert.deepEqual(await sceneAction("t0k", word, signal, hub.url), { say: "I couldn't set the room for late film. That's switched off in the hub.", note: scenesOffNote });
    reply = { status: 409, body: { error: "guest" } };
    assert.equal((await sceneAction("t0k", word, signal, hub.url)).say, "Only the built-in scenes' lights can be set in guest mode.");
    reply = { status: 423, body: { error: "locked" } };
    assert.equal((await sceneAction("t0k", word, signal, hub.url)).say, "Scenes wait while the hub's locked down. The lights still work.");
    reply = { status: 500, body: {} };
    assert.equal((await sceneAction("t0k", word, signal, hub.url)).say, "I couldn't set the room for late film. The hub gave an error.");
  } finally {
    await hub.close();
  }
  assert.equal((await sceneAction(null, word, signal)).say, "I couldn't set the room for late film. My hub tools are off.");
  assert.equal(sceneDoes(word), "set the room for late film");
  assert.deepEqual([sceneSaid({ said: "x".repeat(241) }), sceneSaid({ said: 5 }), sceneSaid({})], [null, null, null]);
});

test("get_scenes reads, and set_scene is asked about only when music asks, since it never switches a TV", () => {
  assert.deepEqual([sceneReadTools, sceneActionTools], [["get_scenes"], ["set_scene"]]);
  assert.ok(hubReadTools.includes("get_scenes"));
  assert.ok(hubActionTools.includes("set_scene"));
  assert.ok(allowedHubTools({ ...hubServerFor("t"), actions: true }).includes("set_scene"));
  assert.ok(!allowedHubTools(hubServerFor("t")).includes("set_scene"));
  assert.equal(needsHubYes({ musicYes: "changes" }, "set_scene", { scene: "film" }), false);
  assert.equal(needsHubYes(undefined, "set_scene", { scene: "film" }), false);
  assert.equal(needsHubYes({ musicYes: "all" }, "set_scene", { scene: "film" }), true);
  assert.deepEqual([setSceneText({ scene: "late-film" }), setSceneText({ scene: "<b>" }), setSceneText(null)], ["set the room's late film scene, its lights and its music", "set a room scene", "set a room scene"]);
  assert.equal(actionQuestion("set_scene", { scene: "film" }).includes("film scene"), true);
});
