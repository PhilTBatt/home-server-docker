import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { leastGapMs } from "../jarvislight/light.js";
import { jarvisLightNeeds } from "../jarvislight/settings.js";
import { withJarvisLight } from "../jarvislight/setup.js";
import { roomParts } from "../lights/setup.js";
import { createLockdown, lockdownPath } from "../lockdown/lockdown.js";
import { createModes, type Mode } from "../modes/modes.js";
import { createGadgets } from "./gadgets.js";
import { lampId, lampName } from "./lamp.js";
import { barredFor, tagSaid } from "./moves.js";
import { gadgetParts, manifestOf } from "./pico.js";
import { gadgetOnly, haveShape } from "./routes.js";
import { fewest, fromServer, gadgetsApp, hub, jarvis, nets, overHttps, page, phone, wall } from "./test-app.js";
import { sessionsOn, testSessions } from "../auth/test-phone.js";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const on = { PICO_GADGETS: "on", LIGHTS: "on" };
type App = Awaited<ReturnType<typeof gadgetsApp>>["app"];

async function boxWith(parts: string[], settings: Record<string, string> = on, more: { locked?: boolean } = {}) {
  const made = await gadgetsApp(settings, more);
  const box = await made.gadgets.add({ name: "Room box", kind: "roombox" }, new Date());
  assert.ok(typeof box === "object");
  if (more.locked !== true) assert.equal((await made.app.inject({ method: "PUT", url: `/gadgets/${box.gadget.id}/parts`, cookies: phone, headers: page, payload: { parts } })).statusCode, settings.PICO_GADGETS === "on" ? 200 : 404);
  return { ...made, id: box.gadget.id, token: box.token, pico: pretendPico(made.app, box.token) };
}

function pretendPico(app: App, token: string) {
  const state = { have: 0, level: 0, show: null as string | null, dim: false, asks: 0 };
  const ask = async () => {
    state.asks += 1;
    const reply = await app.inject({ url: `/gadgets/mine?light=${state.have}.${state.level}`, headers: overHttps(token) });
    assert.equal(reply.statusCode, 200, reply.body);
    const told = reply.json().light;
    if (told === undefined) return reply.json();
    state.have = told.v;
    if (typeof told.level === "number") state.level = told.level;
    state.show = told.show ?? null;
    state.dim = told.dim === true;
    return reply.json();
  };
  const during = async <T>(work: Promise<T>): Promise<T> => {
    let done = false;
    const result = work.finally(() => (done = true));
    for (let turn = 0; turn < 200 && !done; turn += 1) {
      await ask();
      await new Promise((next) => setTimeout(next, 5));
    }
    const value = await result;
    await ask();
    await ask();
    return value;
  };
  return { state, ask, during };
}

test("the phone is told whether the room's lights are on at all, so a lamp that's fitted with LIGHTS off can say why it isn't there", async () => {
  for (const [settings, lit] of [[on, true], [{ PICO_GADGETS: "on" }, false]] as const) {
    const { app } = await gadgetsApp(settings);
    assert.equal((await app.inject({ url: "/gadgets/pico", cookies: phone })).json().lights, lit);
    await app.close();
  }
});

const lights = async (app: App, who: object = { headers: hub }) => (await app.inject({ url: "/lights", ...who })).json();

test("with LIGHTS on and no bulb or strip, the room has no light until a gadget has the light fitted, and then the wooden lamp alone", async () => {
  const { app, id, pico } = await boxWith(["sensors"]);
  assert.deepEqual(await lights(app), { lights: [], groups: [], colours: (await lights(app)).colours, waiting: ["LIGHTS_BULBS", "WLED", "PICO_GADGETS"] });
  assert.equal((await pico.ask()).light, undefined, "a gadget without the light part is told nothing about a lamp");
  assert.equal((await app.inject({ method: "PUT", url: `/gadgets/${id}/parts`, cookies: phone, headers: page, payload: { parts: ["sensors", "light"] } })).statusCode, 200);
  const before = await lights(app);
  assert.deepEqual(before.lights, [{ id: lampId, name: lampName, kind: "lamp", role: "lamp", answering: false, on: null, brightness: null, warmth: null, colour: null }]);
  assert.deepEqual(before.groups, ["all", "lamps"]);
  assert.equal(before.waiting, undefined);
  const silent = await app.inject({ method: "POST", url: "/lights/set", headers: hub, payload: { target: "all", on: true } });
  assert.deepEqual(silent.json(), { changed: [], silent: [lampName] }, "nothing is kept for a lamp that isn't there");
  const mine = await pico.ask();
  assert.deepEqual(Object.keys(mine).sort(), ["id", "kind", "light", "name", "parts", "version"]);
  assert.deepEqual(Object.keys(mine.light), ["v"], "a lamp that has just started is told no level: off until told");
  assert.deepEqual((await lights(app)).lights[0], { id: lampId, name: lampName, kind: "lamp", role: "lamp", answering: true, on: false, brightness: 100, warmth: null, colour: null });
  await app.close();
});

test("lights on, the dimmer, lights off and a scene all reach the lamp, for the phone, the hub and Jarvis alike", async () => {
  const { app, pico } = await boxWith(["sensors", "light"]);
  await pico.ask();
  const set = (payload: object, who: object = { headers: hub }) => pico.during(app.inject({ method: "POST", url: "/lights/set", ...who, payload }));
  assert.deepEqual((await set({ target: "all", on: true })).json(), { changed: [lampName], silent: [] });
  assert.equal(pico.state.level, 100);
  assert.deepEqual((await set({ target: "lamps", brightness: 35 }, { headers: jarvis })).json(), { changed: [lampName], silent: [] });
  assert.equal(pico.state.level, 35);
  assert.deepEqual((await set({ target: "wooden lamp", on: false }, { cookies: phone, headers: page })).json(), { changed: [lampName], silent: [] });
  assert.equal(pico.state.level, 0);
  assert.deepEqual((await set({ target: "wooden light", on: true }, { headers: jarvis })).json(), { changed: [lampName], silent: [] }, "what he calls it out loud, as Jarvis sends it");
  assert.deepEqual((await set({ target: "the wooden lamp", colour: "blue" })).json(), { changed: [lampName], silent: [] }, "a colour only switches a one-colour lamp on");
  assert.equal(pico.state.level, 35, "at the brightness it had");
  const film = await pico.during(app.inject({ method: "POST", url: "/scenes/film/set", headers: hub, payload: {} }));
  assert.equal(film.statusCode, 200, film.body);
  assert.equal(pico.state.level, 15, "the film scene dims the lamps to 15");
  const bed = await pico.during(app.inject({ method: "POST", url: "/scenes/bed/set", headers: hub, payload: {} }));
  assert.equal(bed.statusCode, 200);
  assert.equal(pico.state.level, 0);
  assert.equal((await lights(app)).lights[0].on, false);
  assert.equal((await app.inject({ url: "/lights", headers: wall })).statusCode, 401, "never the wall's token");
  await app.close();
});

test("a gadget's button reaches the lamp through the same list of moves: lights on, off and the dimmer", async () => {
  const { app, id, token, pico } = await boxWith(["sensors", "light", "tags"]);
  await pico.ask();
  for (const [button, set] of [["tag-0000000001", { press: { move: "lights-on" } }], ["tag-0000000002", { press: { move: "lights-off" } }], ["tag-0000000003", { press: { move: "lights-dim", with: 20 } }]] as const) assert.equal((await app.inject({ method: "PUT", url: `/gadgets/${id}/buttons/${button}`, cookies: phone, headers: page, payload: set })).statusCode, 200);
  let n = 0;
  const tap = (button: string) => pico.during(app.inject({ method: "POST", url: "/gadgets/presses", headers: overHttps(token), payload: { boot: "bootbootboot", n: ++n, ago: 3, button, action: "down" } }));
  assert.equal((await tap("tag-0000000001")).json().ok, true);
  assert.equal(pico.state.level, 100);
  assert.equal((await tap("tag-0000000003")).json().ok, true);
  assert.equal(pico.state.level, 20);
  assert.equal((await tap("tag-0000000002")).json().ok, true);
  assert.equal(pico.state.level, 0);
  await app.close();
});

test("a tag can't be given hold to talk, and one that already has it starts nothing: only a button under a finger may", async () => {
  const { app, id } = await boxWith(["sensors", "tags"]);
  const put = (button: string) => app.inject({ method: "PUT", url: `/gadgets/${id}/buttons/${button}`, cookies: phone, headers: page, payload: { press: { move: "talk" } } });
  const refused = await put("tag-0000000001");
  assert.deepEqual([refused.statusCode, refused.json()], [400, { error: tagSaid }]);
  assert.equal((await put("key-1")).statusCode, 200);
  assert.deepEqual([barredFor("roombox", "talk", "tag-0000000001"), barredFor("roombox", "talk", "key-1"), barredFor("roombox", "scene", "tag-0000000001")], [true, false, false]);
  await app.close();
});

test("only a gadget with the light fitted is told about the lamp, by its own token, and an odd ask is answered as if it hadn't asked", async () => {
  const { app, token, pico, join } = await boxWith(["sensors", "light"]);
  await pico.ask();
  for (const who of [{ headers: hub }, { headers: jarvis }, { cookies: phone }]) assert.deepEqual((await app.inject({ url: "/gadgets/mine?light=0.0", ...who })).json(), gadgetOnly);
  assert.equal((await app.inject({ url: "/gadgets/mine?light=0.0", headers: wall })).statusCode, 401);
  for (const ask of ["x", "1.101", "1.2.3", "", "9".repeat(11) + ".5"]) assert.equal((await app.inject({ url: `/gadgets/mine?light=${ask}`, headers: overHttps(token) })).json().light, undefined, ask);
  const pad = await join();
  assert.deepEqual(Object.keys((await app.inject({ url: "/gadgets/mine?light=0.0", headers: fromServer(pad.token) })).json()).sort(), ["id", "kind", "name"], "a pad's read is as it was");
  const plain = (await app.inject({ url: "/gadgets/mine", headers: overHttps(token) })).json();
  assert.deepEqual(Object.keys(plain).sort(), ["id", "kind", "name", "parts", "version"], "and a gadget that doesn't ask about the lamp gets what it always got");
  assert.equal(plain.version, manifestOf(["sensors", "light"]).version);
  assert.deepEqual(gadgetParts.find((part) => part.id === "light")?.files, ["part_light.py"]);
  await app.close();
});

test("the lamp's ask, the controller's and a gadget's options share one read without getting in each other's way", async () => {
  const made = await gadgetsApp(on);
  const add = async (name: string, kind: "test" | "controller", parts: string[]) => {
    const added = await made.gadgets.add({ name, kind }, new Date());
    assert.ok(typeof added === "object");
    assert.equal((await made.app.inject({ method: "PUT", url: `/gadgets/${added.gadget.id}/parts`, cookies: phone, headers: page, payload: { parts } })).statusCode, 200);
    return (query: string) => made.app.inject({ url: `/gadgets/mine${query}`, headers: overHttps(added.token) });
  };
  const bench = await add("Bench", "test", ["light", "oled"]);
  const both = (await bench("?light=0.0&have=0")).json();
  assert.deepEqual(Object.keys(both).sort(), ["id", "kind", "light", "name", "options", "parts", "version"]);
  assert.deepEqual(both.options, { shifted: false });
  assert.equal(typeof both.light.v, "number");
  assert.deepEqual((await bench("?have=0")).json().light, undefined, "no lamp ask, no lamp answer");
  assert.deepEqual((await bench("?light=0.0&have=!")).json(), haveShape);
  assert.deepEqual((await bench("?light=0.0&have=0&have=1")).json(), haveShape);
  const pad = await add("Sofa", "controller", ["screen"]);
  const shown = (await pad("?have=0&light=0.0")).json();
  assert.deepEqual(Object.keys(shown).sort(), ["id", "kind", "name", "parts", "screen", "version"], "a gadget with no light fitted is told nothing about the lamp, whatever it asks");
});

test("the lamp still answers in guest mode and a lockdown, as the room's lights do, and is gone with Pico gadgets off", async () => {
  const { app, modes, pico } = await boxWith(["sensors", "light"]);
  await pico.ask();
  await modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  const guest = await pico.during(app.inject({ method: "POST", url: "/lights/set", headers: hub, payload: { target: "all", on: true } }));
  assert.deepEqual(guest.json(), { changed: [lampName], silent: [] });
  await app.close();
  const locked = await boxWith(["light"], on, { locked: true });
  assert.deepEqual((await lights(locked.app)).lights, [], "nothing was fitted before the lockdown, so there is no lamp");
  await locked.app.close();
  const off = await gadgetsApp({ LIGHTS: "on" });
  assert.deepEqual((await lights(off.app)).lights, []);
  await off.app.close();
});

test("JARVIS_LIGHT starts with the room box's lamp alone, and still refuses to start with no light at all", () => {
  assert.deepEqual(readConfig({ ...fewest, ...sessionsOn, PICO_GADGETS: "on", JARVIS_LIGHT: "on" }).jarvisLight, { on: true });
  assert.ok(!("jarvisLight" in readConfig({ ...fewest, ...sessionsOn, PICO_GADGETS: "on" })));
  assert.throws(() => readConfig({ ...fewest, JARVIS_LIGHT: "on" }), { message: `Settings in api/.env with a value that isn't allowed: ${jarvisLightNeeds}` });
  assert.throws(() => readConfig({ ...fewest, ...sessionsOn, PICO_GADGETS: "yes", JARVIS_LIGHT: "on" }), /PICO_GADGETS \(off or on\)/);
});

async function hubWithJarvis(more: { mode?: Mode; locked?: boolean } = {}) {
  const dir = await mkdtemp(join(tmpdir(), "lamp-jarvis-"));
  const config = readConfig({ ...fewest, ...sessionsOn, PICO_GADGETS: "on", JARVIS_LIGHT: "on", ...(more.locked === true ? { LOCKDOWN: "on" } : {}) });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  const lockdown = more.locked === true ? createLockdown({ file: lockdownPath(dir) }) : undefined;
  await lockdown?.load();
  if (more.locked === true) await lockdown?.lock("phone", new Date());
  const { lights, shows } = roomParts(config);
  assert.deepEqual([lights, shows], [undefined, undefined], "no strip at all");
  const jarvisDesk = withJarvisLight(config, undefined, { shows, mode: () => modes.view().mode, locked: () => lockdown?.locked() === true });
  const file = join(dir, "gadgets.json");
  const gadgets = createGadgets({ file });
  await gadgets.load();
  const app = await buildApp({ logger: false, loginSessions: testSessions(), config, modes, lockdown, jarvisDesk, gadgets: { gadgets, file, nets, buttonsFile: join(dir, "gadget-buttons.json"), partsFile: join(dir, "gadget-parts.json") }, pcFile: join(dir, "pc.json"), circuitsFile: join(dir, "circuits.json"), opensFile: join(dir, "opens.json"), pageFavouritesFile: join(dir, "wall-favourites.json") });
  const box = await gadgets.add({ name: "Room box", kind: "roombox" }, new Date());
  assert.ok(typeof box === "object");
  if (more.locked !== true) assert.equal((await app.inject({ method: "PUT", url: `/gadgets/${box.gadget.id}/parts`, cookies: phone, headers: page, payload: { parts: ["light"] } })).statusCode, 200);
  if (more.mode !== undefined) await modes.set({ mode: more.mode, by: "phone", until: null }, new Date());
  const tell = async (activity: string) => (await app.inject({ method: "POST", url: "/wall/jarvis", headers: jarvis, payload: { activity } })).statusCode;
  return { app, tell, pico: pretendPico(app, box.token) };
}

test("with JARVIS_LIGHT on and no strip at all, what Jarvis reports reaches the lamp as a state on its next ask, and is gone when he's done", async () => {
  const { app, tell, pico } = await hubWithJarvis();
  await pico.ask();
  assert.equal(await tell("listening"), 200);
  await pico.ask();
  assert.deepEqual([pico.state.show, pico.state.dim, pico.state.level], ["listening", false, 0], "the lamp's own level is untouched");
  await new Promise((done) => setTimeout(done, leastGapMs + 50));
  assert.equal(await tell("thinking"), 200);
  await pico.ask();
  assert.equal(pico.state.show, "thinking");
  await new Promise((done) => setTimeout(done, leastGapMs + 50));
  assert.equal(await tell("speaking"), 200);
  await pico.ask();
  assert.equal(pico.state.show, "speaking");
  await new Promise((done) => setTimeout(done, leastGapMs + 50));
  assert.equal(await tell("waiting"), 200);
  await pico.ask();
  assert.deepEqual([pico.state.show, pico.state.level], [null, 0], "back to what the lamp was doing");
  await app.close();
});

test("on the lamp too: nothing when away, dim at bedtime, shown to a guest", async () => {
  for (const [mode, shown, dim] of [["away", null, false], ["bedtime", "thinking", true], ["guest", "thinking", false]] as const) {
    const { app, tell, pico } = await hubWithJarvis({ mode });
    await pico.ask();
    await tell("thinking");
    await pico.ask();
    assert.deepEqual([pico.state.show, pico.state.dim], [shown, dim], mode);
    await app.close();
  }
});
