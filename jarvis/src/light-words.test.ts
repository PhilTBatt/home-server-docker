import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { lightAction, lightDoes, lightsOffNote, lightWordIn, type LightWord } from "./light-words.js";
import { lightNoYesTools, lightReadTools, setLightsText } from "./lights-tools.js";
import { allowedHubTools, hubNoYesTools, hubReadTools, hubServerFor, needsHubYes } from "./hub-tools.js";
import { modeWordIn } from "./modes.js";
import { tvWordIn } from "./tv-words.js";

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
const word = (said: string): LightWord => {
  const found = lightWordIn(said);
  assert.notEqual(found, null, said);
  return found as LightWord;
};

test("lights on and off are caught for all the lights, a group or one light, with Jarvis's name or fillers around them", () => {
  assert.deepEqual(lightWordIn("Lights on."), { kind: "power", target: "lights", change: { on: true } });
  assert.deepEqual(lightWordIn("Jarvis, lights off please"), { kind: "power", target: "lights", change: { on: false } });
  assert.deepEqual(lightWordIn("Turn the lamp off."), { kind: "power", target: "lamp", change: { on: false } });
  assert.deepEqual(lightWordIn("Turn off all the lights"), { kind: "power", target: "lights", change: { on: false } });
  assert.deepEqual(lightWordIn("Turn the ceiling light on."), { kind: "power", target: "ceiling light", change: { on: true } });
  assert.deepEqual(lightWordIn("Turn the wooden light off"), { kind: "power", target: "wooden light", change: { on: false } }, "what he calls the room box's lamp");
  assert.deepEqual(lightWordIn("Switch on the desk lamp"), { kind: "power", target: "desk lamp", change: { on: true } });
  assert.deepEqual(lightWordIn("Put the led strip off."), { kind: "power", target: "led strip", change: { on: false } });
  assert.deepEqual(lightWordIn("I'm going to read. Turn the big light off."), { kind: "power", target: "big light", change: { on: false } });
});

test("dimming, a percentage, warm, cool and a colour are caught", () => {
  assert.deepEqual(lightWordIn("Dim the lights."), { kind: "level", target: "lights", change: { brightness: 30 } });
  assert.deepEqual(lightWordIn("Brighten the lamps"), { kind: "level", target: "lamps", change: { brightness: 100 } });
  assert.deepEqual(lightWordIn("Lights to 30 percent."), { kind: "level", target: "lights", change: { brightness: 30 } });
  assert.deepEqual(lightWordIn("Set the desk lamp to 60%"), { kind: "level", target: "desk lamp", change: { brightness: 60 } });
  assert.deepEqual(lightWordIn("Turn the lights down to fifty percent"), { kind: "level", target: "lights", change: { brightness: 50 } });
  assert.deepEqual(lightWordIn("Lights to 0 percent"), { kind: "power", target: "lights", change: { on: false } });
  assert.equal(lightWordIn("Lights to 400 percent"), null);
  assert.deepEqual(lightWordIn("Make the lights warm."), { kind: "look", target: "lights", change: { warmth: 100 }, shade: "warm" });
  assert.deepEqual(lightWordIn("Make the lights cooler"), { kind: "look", target: "lights", change: { warmth: 0 }, shade: "cool" });
  assert.deepEqual(lightWordIn("Make the lights blue."), { kind: "look", target: "lights", change: { colour: "blue" }, shade: "blue" });
  assert.deepEqual(lightWordIn("Set the led strip to purple"), { kind: "look", target: "led strip", change: { colour: "purple" }, shade: "purple" });
  assert.deepEqual(lightWordIn("Lights white"), { kind: "look", target: "lights", change: { warmth: 50 }, shade: "white" });
});

test("a question, something that isn't a light, the printer's light, a TV and the hub's modes are never light words", () => {
  for (const said of ["Mum turned the lights off.", "Never turn the lights off.", "The dog knocked my lamp off.", "Warren said lights on.", "Are the lights on?", "are the lights on", "Is the lamp on", "Turn the heating on.", "Turn the printer light on.", "Turn the bedroom TV off.", "Why are the lights blue", "Turn it off", "Lights", "Turn the lights on and the lamp off", "What colour are the lights?", "Party lights on", "Gaming mode", "Bedtime", "Make the lights beige"]) assert.equal(lightWordIn(said), null, said);
  for (const said of ["Lights at 7", "Dim the lights at 10", "Turn the lights down at eleven"]) assert.equal(lightWordIn(said), null, `${said}: a time, not a brightness`);
  assert.deepEqual(lightWordIn("Lights at 10 percent"), { kind: "level", target: "lights", change: { brightness: 10 } });
  assert.deepEqual(lightWordIn("Lights to 10"), { kind: "level", target: "lights", change: { brightness: 10 } });
  assert.notEqual(tvWordIn("Turn the bedroom TV off."), null, "the TV's words are still the TV's");
  assert.deepEqual(modeWordIn("Gaming mode", "normal"), { kind: "set mode", mode: "gaming" });
  assert.deepEqual(modeWordIn("Bedtime", "normal"), { kind: "set mode", mode: "bedtime" });
});

test("the hub is asked once with the words for the light and only the change, and Jarvis says what happened without naming a light that didn't answer", async () => {
  let reply: { status: number; body: unknown } = { status: 200, body: { changed: ["big light", "desk"], silent: [] } };
  const hub = await standIn(() => reply);
  try {
    const on = await lightAction("t0k", word("Lights on."), signal, hub.url);
    assert.equal(on.say, "The lights are on.");
    assert.deepEqual(on.did, { what: "turned the lights on", undo: { kind: "hub", steps: [{ method: "POST", path: "/lights/set", body: { target: "lights", on: false } }], say: "The lights are off now." } });
    assert.deepEqual(hub.seen[0], { method: "POST", url: "/lights/set", body: '{"target":"lights","on":true}', auth: "Bearer t0k" });
    assert.equal((await lightAction("t0k", word("Turn the desk lamp off"), signal, hub.url)).say, "The desk lamp is off.");
    const level = await lightAction("t0k", word("Lights to 30 percent"), signal, hub.url);
    assert.equal(level.say, "The lights are at 30 percent.");
    assert.equal(level.did?.undo.kind, "none", "a brightness has nothing to go back to, and he says so");
    assert.equal(hub.seen[2].body, '{"target":"lights","brightness":30}');
    assert.equal((await lightAction("t0k", word("Make the lights blue"), signal, hub.url)).say, "The lights are blue.");
    assert.equal(hub.seen[3].body, '{"target":"lights","colour":"blue"}');
    reply = { status: 200, body: { changed: ["big light"], silent: ["a secret name"] } };
    assert.equal((await lightAction("t0k", word("Lights off"), signal, hub.url)).say, "The lights are off. One of them isn't answering. Is the wall switch on?");
    reply = { status: 200, body: { changed: [], silent: ["a secret name"] } };
    assert.deepEqual(await lightAction("t0k", word("Turn the lamp on"), signal, hub.url), { say: "The lamp isn't answering. Is the wall switch on?" });
    reply = { status: 404, body: { error: "There's no light or group of lights called that" } };
    const unknown = await lightAction("t0k", word("Turn the hall light on"), signal, hub.url);
    assert.equal(unknown.say, "I don't know a light called hall light.");
    assert.match(unknown.note ?? "", /LIGHTS_BULBS and WLED_STRIPS.*wooden lamp once the room box has its Light part ticked/);
    reply = { status: 404, body: { error: "No lights are set up yet" } };
    const none = await lightAction("t0k", word("Lights on"), signal, hub.url);
    assert.deepEqual([none.say, /PICO_GADGETS for the room box's lamp/.test(none.note ?? "")], ["No lights are set up yet.", true]);
    reply = { status: 404, body: { error: "The room's lights are switched off: set LIGHTS to on in api/.env" } };
    assert.deepEqual(await lightAction("t0k", word("Lights on"), signal, hub.url), { say: "I couldn't set the lights. That's switched off in the hub.", note: lightsOffNote });
    reply = { status: 500, body: { error: "broken" } };
    assert.deepEqual(await lightAction("t0k", word("Lights on"), signal, hub.url), { say: "I couldn't set the lights. The hub gave an error.", note: "the hub said: broken" });
  } finally {
    await hub.close();
  }
  assert.equal((await lightAction("t0k", word("Lights on"), signal, "http://127.0.0.1:9")).say, "I couldn't set the lights. The hub didn't answer.");
  assert.equal((await lightAction(null, word("Lights on"), signal)).say, "I couldn't set the lights. My hub tools are off.");
});

test("what the phone is told a light word would do", () => {
  assert.deepEqual([lightDoes(word("Lights off")), lightDoes(word("Dim the lamps")), lightDoes(word("Make the desk lamp warm"))], ["switch the lights off", "set the lamps to 30 percent", "make the desk lamp warm"]);
});

test("in Phil's own chat get_lights reads and set_lights changes with no yes; a guest chat has neither", () => {
  assert.deepEqual([lightReadTools, lightNoYesTools], [["get_lights", "get_wake_light"], ["set_lights"]]);
  assert.ok(hubReadTools.includes("get_lights"));
  assert.ok(hubNoYesTools.includes("set_lights"));
  const server = { ...hubServerFor("t"), actions: true };
  assert.ok(allowedHubTools(server).includes("set_lights"));
  assert.ok(!allowedHubTools(hubServerFor("t")).includes("set_lights"), "not without his actions on");
  assert.equal(needsHubYes(server, "set_lights", { target: "all", on: false }), false);
  assert.deepEqual([setLightsText({ target: "all", on: false }), setLightsText({ target: "desk", brightness: 40 }), setLightsText({ target: "desk", colour: "red" }), setLightsText(null)], ["set the lights (all) off", "set the lights (desk) to 40 percent", "set the lights (desk) red", "change the room's lights"]);
});
