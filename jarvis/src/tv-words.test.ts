import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { readConfig } from "./config.js";
import { factsWiring, liveFacts } from "./live-facts.js";
import { switchesOf } from "./switches.js";
import { tvAction, tvsOffNote, tvWordIn } from "./tv-words.js";

async function standIn(answer: (request: IncomingMessage) => { status: number; body: unknown }) {
  const seen: { method: string; url: string; body: string; auth: string }[] = [];
  const server = createServer((request: IncomingMessage, response: ServerResponse) => {
    let body = "";
    request.on("data", (chunk) => (body += chunk));
    request.on("end", () => {
      seen.push({ method: request.method ?? "", url: request.url ?? "", body, auth: request.headers.authorization ?? "" });
      const reply = answer(request);
      response.writeHead(reply.status, { "content-type": "application/json" });
      response.end(JSON.stringify(reply.body));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, seen, close: () => new Promise<void>((resolve) => server.close(() => resolve())) };
}

const signal = new AbortController().signal;

test("turning a named TV on or off is caught, with Jarvis's name or fillers around it, or as the last sentence", () => {
  assert.deepEqual(tvWordIn("Turn the bedroom TV off."), { kind: "power", id: "bedroom", name: "bedroom", on: false });
  assert.deepEqual(tvWordIn("Hey Jarvis, switch on the spare room TV please"), { kind: "power", id: "spare-room", name: "spare room", on: true });
  assert.deepEqual(tvWordIn("Turn off the den TV"), { kind: "power", id: "den", name: "den", on: false });
  assert.deepEqual(tvWordIn("Put the den TV to sleep."), { kind: "power", id: "den", name: "den", on: false });
  assert.deepEqual(tvWordIn("Wake up the den TV"), { kind: "power", id: "den", name: "den", on: true });
  assert.deepEqual(tvWordIn("The den TV on."), { kind: "power", id: "den", name: "den", on: true });
  assert.deepEqual(tvWordIn("Right, I'm off to bed. Turn the bedroom TV on."), { kind: "power", id: "bedroom", name: "bedroom", on: true });
});

test("opening the hub on a TV or the projector is caught by the TV's name", () => {
  assert.deepEqual(tvWordIn("Open the hub on the bedroom TV."), { kind: "open", id: "bedroom", name: "bedroom" });
  assert.deepEqual(tvWordIn("Jarvis, put the wall up on the spare room TV"), { kind: "open", id: "spare-room", name: "spare room" });
  assert.deepEqual(tvWordIn("Open the hub on the projector"), { kind: "open", id: "projector", name: "projector" });
  assert.deepEqual(tvWordIn("open the wall on den"), { kind: "open", id: "den", name: "den" });
});

test("questions, a TV with no name, the projector's own power words and other words are left alone", () => {
  for (const said of ["Turn off the lights and the TV", "Turn off the lights and TV", "Turn off the projector and the TV", "Is the bedroom TV on?", "Turn the TV off", "Turn the projector off", "Turn the projector TV off", "Turn the music off", "Open the hub", "Open the hub on the TV", "Open the hub on the bedroom TV?", "Turn the very long name for a tv over there tv off", "What's on the bedroom TV", "Turn the bedroom TV off. Is it off?"]) assert.equal(tvWordIn(said), null, said);
});

test("power goes to the TV's own route and the answer is said with its name", async () => {
  const hub = await standIn(() => ({ status: 200, body: { sent: true, was: true, on: false } }));
  assert.deepEqual(await tvAction("hub-token", { kind: "power", id: "spare-room", name: "spare room", on: false }, signal, hub.url), { say: "The spare room TV's off." });
  assert.deepEqual(hub.seen, [{ method: "POST", url: "/projector/tvs/spare-room/power", body: JSON.stringify({ on: false }), auth: "Bearer hub-token" }]);
  await hub.close();
  for (const [body, said] of [[{ sent: false, on: true }, "The den TV's already on."], [{ sent: true, was: false, on: false }, "I've told the den TV to switch on, but it says it's still off."], [{ sent: true, was: null, on: null }, "I sent the den TV the key, but it hasn't said it's on, so it may not have got it."]] as const) {
    const one = await standIn(() => ({ status: 200, body }));
    assert.equal((await tvAction("t", { kind: "power", id: "den", name: "den", on: true }, signal, one.url)).say, said);
    await one.close();
  }
});

test("a TV is never one called it, that or the other one, which mean something he's just said", () => {
  for (const said of ["Turn it on the TV.", "Turn that TV off.", "Turn the other TV on.", "Open the hub on it.", "Put the hub on the other one TV."]) assert.equal(tvWordIn(said), null, said);
});

test("opening the hub asks the TV's open route, and says it asked, never that it's open", async () => {
  const hub = await standIn(() => ({ status: 200, body: { opened: true } }));
  assert.deepEqual(await tvAction("t", { kind: "open", id: "projector", name: "projector" }, signal, hub.url), { say: "I've asked the projector to open the hub." });
  assert.deepEqual(hub.seen.map((one) => [one.method, one.url, one.body]), [["POST", "/projector/tvs/projector/open", "{}"]]);
  await hub.close();
});

test("an unknown TV, the switches being off, a refusal and no hub each say so, with a note on what to set", async () => {
  const cases: Array<[number, unknown, string, string | RegExp]> = [
    [404, { error: "There's no TV with that name in PROJECTOR_TVS" }, "I don't know a TV called den.", /PROJECTOR_TVS/],
    [404, { error: "Opening the hub on a TV is switched off (PROJECTOR_OPEN_HUB)" }, "I couldn't open the hub on the den TV. That's switched off in the hub.", /PROJECTOR_OPEN_HUB=on/],
    [404, { error: "No TVs are set up: set PROJECTOR_TVS or PROJECTOR_OPEN_HUB in api/.env" }, "I couldn't open the hub on the den TV. That's switched off in the hub.", tvsOffNote],
    [404, { error: "The projector is switched off" }, "I couldn't open the hub on the den TV. That's switched off in the hub.", tvsOffNote],
    [409, { error: "The den TV isn't paired with the hub yet: press Pair, then type the code it shows" }, "I couldn't open the hub on the den TV. The hub gave an error.", /the hub said: The den TV isn't paired/],
  ];
  for (const [status, body, say, note] of cases) {
    const hub = await standIn(() => ({ status, body }));
    const reply = await tvAction("t", { kind: "open", id: "den", name: "den" }, signal, hub.url);
    assert.equal(reply.say, say);
    if (typeof note === "string") assert.equal(reply.note, note);
    else assert.match(reply.note ?? "", note);
    await hub.close();
  }
  assert.match((await tvAction(null, { kind: "power", id: "den", name: "den", on: true }, signal)).note ?? "", /put JARVIS_API_TOKEN in api\/\.env and start Jarvis again/);
  assert.match((await tvAction("t", { kind: "power", id: "den", name: "den", on: true }, signal, "http://127.0.0.1:9")).note ?? "", /couldn't reach the hub/);
});

test("when the hub gives a refusal as a sentence to say, as it does for an LG TV, he says that and not that there was an error", async () => {
  for (const status of [409, 423]) {
    const hub = await standIn(() => ({ status, body: { error: "The den TV isn't on yet", say: "The den TV isn't on yet." } }));
    assert.deepEqual(await tvAction("t", { kind: "open", id: "den", name: "den" }, signal, hub.url), { say: "I couldn't open the hub on the den TV. The den TV isn't on yet." });
    assert.deepEqual(await tvAction("t", { kind: "power", id: "den", name: "den", on: true }, signal, hub.url), { say: "I couldn't switch the den TV on. The den TV isn't on yet." });
    await hub.close();
  }
  const odd = await standIn(() => ({ status: 409, body: { error: "No.", say: 7 } }));
  assert.match((await tvAction("t", { kind: "open", id: "den", name: "den" }, signal, odd.url)).say, /The hub gave an error/);
  await odd.close();
});

const base = { ANTHROPIC_API_KEY: "sk-ant-test-key", JARVIS_LOG: "off" };
const on = { ...base, API_TOKEN: "t0k", JARVIS_TVS: "on" };

test("JARVIS_TVS is off unless on, needs the hub's tools, refuses anything else, and is shown with his switches", () => {
  assert.ok(!("tvs" in readConfig(base)));
  assert.ok(!("tvs" in readConfig({ ...base, JARVIS_TVS: "off" })));
  assert.equal(readConfig(on).tvs, true);
  assert.throws(() => readConfig({ ...base, JARVIS_TVS: "on" }), /JARVIS_TVS is on, but the TVs are switched through the hub, so it needs his login for the hub, and there's no API_TOKEN\./);
  assert.throws(() => readConfig({ ...on, JARVIS_TVS: "yes" }), /JARVIS_TVS must be on or off, not "yes"/);
  assert.equal(switchesOf(readConfig(base)).JARVIS_TVS, "off");
  assert.equal(switchesOf(readConfig(on)).JARVIS_TVS, "on");
});

test("his live facts say his code handles the TV words only while it's on, not in guest mode, and not with the hub's projector off", () => {
  const config = { ...readConfig(on), ears: "wake" as const };
  const said = (guest: boolean, projector: boolean) => liveFacts(factsWiring(config, { voice: "off", guest, hubOn: true, atHub: { projector } as never }).input);
  assert.match(said(false, true), /open the hub on the bedroom TV/);
  assert.doesNotMatch(said(true, true), /open the hub on the bedroom TV/);
  assert.doesNotMatch(said(false, false), /open the hub on the bedroom TV/);
  assert.doesNotMatch(liveFacts(factsWiring({ ...readConfig({ ...base, API_TOKEN: "t0k" }), ears: "wake" as const }, { voice: "off", guest: false, hubOn: true, atHub: null }).input), /bedroom TV/);
});
