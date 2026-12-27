import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import type { Features } from "../../config.js";
import type { CodeResult, OpenResult, Projector, PowerResult, ProjectorStatus } from "./projector.js";
import { createTvGate, type TvShut } from "./lg.js";
import { alreadyBusy, badCode, codeTimedOut, lgGuest, lgLocked, lgPairsByPhone, noProjector, noSuchTv, notPairing, openHubOff, pairingFailed, projector, projectorOff, tvsOff, wrongCode, type TvRemotes } from "./routes.js";

const allOn: Features = { alerts: true, heartbeat: true, dailySummary: true, memoryInbox: true, memoryUpload: true, deals: true, findPhone: true, trains: true, trainAlerts: true, expiryAlerts: true, watchers: true, catchUp: true, modes: true, reminders: true, chores: true, sessions: true, spotify: true, talk: true, wall: true, projector: true, events: true, morning: true, switches: true };

function fake(overrides: Partial<{ pair: "started" | "busy"; code: CodeResult; power: PowerResult; open: OpenResult }> = {}) {
  const calls: unknown[] = [];
  const status: ProjectorStatus = { paired: true, pairedAt: "2026-11-28T10:00:00.000Z", busy: null, on: true, onSeenAt: "2026-11-28T10:05:00.000Z", problem: null };
  const remote: Projector = {
    start: async () => {},
    status: () => status,
    pair: () => (calls.push("pair"), overrides.pair ?? "started"),
    code: async (code) => (calls.push(["code", code]), overrides.code ?? "paired"),
    power: async (on) => (calls.push(["power", on]), overrides.power ?? { sent: true, was: false, on: true }),
    open: async (link) => (calls.push(["open", link]), overrides.open ?? { sent: true }),
    forget: async () => void calls.push("forget"),
    close: () => void calls.push("close"),
  };
  return { remote, calls, status };
}

function buildApp(remote: Projector | undefined, features: Features = allOn, tvs?: TvRemotes) {
  const app = Fastify();
  app.register(projector, { prefix: "/projector", features, projector: remote, tvs });
  return app;
}

test("every route is a 404 that says so while PROJECTOR is off", async () => {
  const { remote, calls } = fake();
  for (const app of [buildApp(remote, { ...allOn, projector: false }), buildApp(undefined)]) {
    for (const [method, url] of [["GET", "/projector"], ["POST", "/projector/pair"], ["POST", "/projector/pair/code"], ["POST", "/projector/power"], ["POST", "/projector/forget"]] as const) {
      const response = await app.inject({ method, url, payload: method === "POST" ? {} : undefined });
      assert.deepEqual([response.statusCode, response.json()], [404, projectorOff], url);
    }
  }
  assert.deepEqual(calls, []);
});

test("the status says whether it's paired, what it's busy with, and whether it was last seen on, and when", async () => {
  const { remote, status } = fake();
  assert.deepEqual((await buildApp(remote).inject({ method: "GET", url: "/projector" })).json(), status);
});

test("pairing starts once, and the code must be the six hex characters the projector shows", async () => {
  const started = fake();
  const app = buildApp(started.remote);
  assert.deepEqual([(await app.inject({ method: "POST", url: "/projector/pair" })).statusCode], [202]);
  const busy = await buildApp(fake({ pair: "busy" }).remote).inject({ method: "POST", url: "/projector/pair" });
  assert.deepEqual([busy.statusCode, busy.json()], [409, alreadyBusy]);
  for (const code of ["12345", "1234567", "12345G", "", " 12345"]) {
    const response = await app.inject({ method: "POST", url: "/projector/pair/code", payload: { code } });
    assert.equal(response.statusCode, 400, code);
  }
  assert.deepEqual((await app.inject({ method: "POST", url: "/projector/pair/code", payload: { code: "12345G" } })).json(), badCode);
  assert.equal((await app.inject({ method: "POST", url: "/projector/pair/code", payload: {} })).statusCode, 400);
  assert.deepEqual((await app.inject({ method: "POST", url: "/projector/pair/code", payload: { code: "aBc123" } })).json(), { paired: true });
  assert.deepEqual(started.calls, ["pair", ["code", "aBc123"]]);
});

test("each way pairing can end has its own answer", async () => {
  const answers: Array<[CodeResult, number, { error: string }]> = [["wrong code", 400, wrongCode], ["not pairing", 409, notPairing], ["timed out", 504, codeTimedOut], ["failed", 502, pairingFailed]];
  for (const [result, status, body] of answers) {
    const response = await buildApp(fake({ code: result }).remote).inject({ method: "POST", url: "/projector/pair/code", payload: { code: "abc123" } });
    assert.deepEqual([response.statusCode, response.json()], [status, body], result);
  }
});

test("power takes on as true or false, and a refusal comes back as a 409 with its reason", async () => {
  const { remote, calls } = fake();
  const app = buildApp(remote);
  assert.deepEqual((await app.inject({ method: "POST", url: "/projector/power", payload: { on: true } })).json(), { sent: true, was: false, on: true });
  assert.equal((await app.inject({ method: "POST", url: "/projector/power", payload: {} })).statusCode, 400);
  assert.equal((await app.inject({ method: "POST", url: "/projector/power", payload: { on: "maybe" } })).statusCode, 400);
  assert.deepEqual(calls, [["power", true]]);
  const refused = await buildApp(fake({ power: { refused: "No." } }).remote).inject({ method: "POST", url: "/projector/power", payload: { on: false } });
  assert.deepEqual([refused.statusCode, refused.json()], [409, { error: "No." }]);
});

test("forget forgets", async () => {
  const { remote, calls } = fake();
  assert.deepEqual((await buildApp(remote).inject({ method: "POST", url: "/projector/forget" })).json(), { forgotten: true });
  assert.deepEqual(calls, ["forget"]);
});

test("closing the API lets go of the projector", async () => {
  const { remote, calls } = fake();
  const app = buildApp(remote);
  await app.ready();
  await app.close();
  assert.deepEqual(calls, ["close"]);
});

const wall = "https://example-server/wall.html";

function withTvs(open: TvRemotes["open"] = { url: wall }) {
  const main = fake();
  const bedroom = fake();
  const app = buildApp(main.remote, allOn, { list: [{ id: "spare-room", name: "spare room", remote: bedroom.remote }], open });
  return { app, main, tv: bedroom };
}

test("with no TVs set up, every TV route is missing, and the projector's own routes are as before", async () => {
  const { remote, calls } = fake();
  const app = buildApp(remote);
  for (const [method, url] of [["GET", "/projector/tvs"], ["POST", "/projector/tvs/projector/open"], ["POST", "/projector/tvs/projector/power"], ["POST", "/projector/tvs/projector/forget"]] as const) {
    const response = await app.inject({ method, url, payload: method === "POST" ? { on: true } : undefined });
    assert.deepEqual([response.statusCode, response.json()], [404, tvsOff], url);
  }
  assert.deepEqual(calls, []);
  assert.equal((await app.inject({ method: "GET", url: "/projector" })).statusCode, 200);
  const off = buildApp(remote, { ...allOn, projector: false }, { list: [], open: { url: wall } });
  assert.deepEqual((await off.inject({ method: "GET", url: "/projector/tvs" })).json(), projectorOff);
});

test("the TV list has the projector first, then each TV by its name, with how it was last seen, and whether the hub can be opened", async () => {
  const { app } = withTvs();
  const listed = (await app.inject({ method: "GET", url: "/projector/tvs" })).json();
  assert.equal(listed.openHub, true);
  assert.deepEqual(listed.tvs.map((tv: { id: string; name: string; paired: boolean }) => [tv.id, tv.name, tv.paired]), [["projector", "projector", true], ["spare-room", "spare room", true]]);
  assert.equal((await withTvs(null).app.inject({ method: "GET", url: "/projector/tvs" })).json().openHub, false);
});

test("each TV is paired, switched and forgotten on its own, by its id", async () => {
  const { app, main, tv } = withTvs();
  assert.equal((await app.inject({ method: "POST", url: "/projector/tvs/spare-room/pair" })).statusCode, 202);
  assert.deepEqual((await app.inject({ method: "POST", url: "/projector/tvs/spare-room/pair/code", payload: { code: "abc123" } })).json(), { paired: true });
  assert.equal((await app.inject({ method: "POST", url: "/projector/tvs/spare-room/pair/code", payload: { code: "nope" } })).statusCode, 400);
  assert.deepEqual((await app.inject({ method: "POST", url: "/projector/tvs/spare-room/power", payload: { on: false } })).json(), { sent: true, was: false, on: true });
  assert.deepEqual((await app.inject({ method: "POST", url: "/projector/tvs/spare-room/forget" })).json(), { forgotten: true });
  assert.deepEqual(tv.calls, ["pair", ["code", "abc123"], ["power", false], "forget"]);
  assert.deepEqual(main.calls, []);
  await app.inject({ method: "POST", url: "/projector/tvs/projector/power", payload: { on: true } });
  assert.deepEqual(main.calls, [["power", true]], "the projector answers to its own id too");
});

test("a TV that isn't listed is a 404, and nothing is sent", async () => {
  const { app, main, tv } = withTvs();
  for (const id of ["kitchen", "SPARE-ROOM", "spare%20room", "a".repeat(41)]) {
    const response = await app.inject({ method: "POST", url: `/projector/tvs/${id}/power`, payload: { on: true } });
    assert.ok([404, 400].includes(response.statusCode), id);
  }
  assert.deepEqual((await app.inject({ method: "POST", url: "/projector/tvs/kitchen/open" })).json(), noSuchTv);
  assert.deepEqual([main.calls, tv.calls], [[], []]);
});

test("with screen profiles the hub's link names the screen it opens on, only for a screen with a profile, so the wall there takes that profile", async () => {
  const { app, tv, main } = withTvs({ url: wall, screens: ["spare-room"] });
  assert.deepEqual((await app.inject({ method: "POST", url: "/projector/tvs/spare-room/open" })).json(), { opened: true });
  assert.deepEqual((await app.inject({ method: "POST", url: "/projector/tvs/projector/open" })).json(), { opened: true });
  assert.deepEqual(tv.calls, [["open", `${wall}?screen=spare-room`]]);
  assert.deepEqual(main.calls, [["open", wall]]);
});

test("opening the hub sends the wall's link built by the hub, to a TV or the projector, and only with PROJECTOR_OPEN_HUB on", async () => {
  const { app, main, tv } = withTvs();
  assert.deepEqual((await app.inject({ method: "POST", url: "/projector/tvs/spare-room/open" })).json(), { opened: true });
  assert.deepEqual((await app.inject({ method: "POST", url: "/projector/tvs/projector/open" })).json(), { opened: true });
  assert.deepEqual(tv.calls, [["open", wall]]);
  assert.deepEqual(main.calls, [["open", wall]]);
  const off = withTvs(null);
  const response = await off.app.inject({ method: "POST", url: "/projector/tvs/spare-room/open" });
  assert.deepEqual([response.statusCode, response.json()], [404, openHubOff]);
  assert.deepEqual(off.tv.calls, []);
  const refused = buildApp(fake().remote, allOn, { list: [{ id: "den", name: "den", remote: fake({ open: { refused: "No." } }).remote }], open: { url: wall } });
  const said = await refused.inject({ method: "POST", url: "/projector/tvs/den/open" });
  assert.deepEqual([said.statusCode, said.json()], [409, { error: "No." }]);
});

test("closing the API lets go of every TV too", async () => {
  const { app, main, tv } = withTvs();
  await app.ready();
  await app.close();
  assert.deepEqual([main.calls, tv.calls], [["close"], ["close"]]);
});

function withLg(overrides: Parameters<typeof fake>[0] = {}, caller: "login" | "jarvis" | "hub" = "login", main = true) {
  const projectorFake = fake();
  const lg = fake(overrides);
  const den = fake({ power: { refused: "No." } });
  let shut: TvShut = null;
  const gate = createTvGate();
  gate.use(() => shut);
  const app = Fastify();
  app.addHook("onRequest", async (request) => {
    request.caller = caller;
  });
  app.register(projector, { prefix: "/projector", features: allOn, projector: main ? projectorFake.remote : undefined, tvs: { list: [{ id: "bedroom", name: "bedroom", kind: "lg", gate, remote: lg.remote }, { id: "den", name: "den", remote: den.remote }], open: { url: wall } } });
  return { app, lg, den, main: projectorFake, lock: (next: TvShut) => void (shut = next) };
}

test("an LG TV is in the same list and on the same routes, marked as one, and the others are listed as before", async () => {
  const { app, lg, den } = withLg({ open: { sent: true, told: true } });
  const listed = (await app.inject({ method: "GET", url: "/projector/tvs" })).json();
  assert.deepEqual(listed.tvs.map((tv: { id: string; kind?: string }) => [tv.id, tv.kind]), [["projector", undefined], ["bedroom", "lg"], ["den", undefined]]);
  assert.equal("kind" in listed.tvs[2], false);
  assert.equal((await app.inject({ method: "POST", url: "/projector/tvs/bedroom/pair" })).statusCode, 202);
  assert.deepEqual((await app.inject({ method: "POST", url: "/projector/tvs/bedroom/open" })).json(), { opened: true, told: true });
  assert.deepEqual((await app.inject({ method: "POST", url: "/projector/tvs/bedroom/power", payload: { on: true } })).json(), { sent: true, was: false, on: true });
  assert.deepEqual((await app.inject({ method: "POST", url: "/projector/tvs/bedroom/forget" })).json(), { forgotten: true });
  assert.deepEqual(lg.calls, ["pair", ["open", wall], ["power", true], "forget"]);
  assert.deepEqual((await app.inject({ method: "POST", url: "/projector/tvs/den/open" })).json(), { opened: true });
  assert.deepEqual(den.calls, [["open", wall]]);
});

test("an LG TV's refusal carries a sentence for Jarvis to say, and an Android one's is as it was", async () => {
  const { app } = withLg({ power: { refused: "The bedroom TV isn't on yet" }, open: { refused: "The bedroom TV isn't on yet" } });
  for (const [path, payload] of [["power", { on: true }], ["open", {}]] as const) {
    const response = await app.inject({ method: "POST", url: `/projector/tvs/bedroom/${path}`, payload });
    assert.deepEqual([response.statusCode, response.json()], [409, { error: "The bedroom TV isn't on yet", say: "The bedroom TV isn't on yet." }]);
  }
  const den = await app.inject({ method: "POST", url: "/projector/tvs/den/power", payload: { on: true } });
  assert.deepEqual([den.statusCode, den.json()], [409, { error: "No." }]);
});

test("in a lockdown or guest mode every one of an LG TV's routes is refused before it's reached, and the list still reads", async () => {
  const { app, lg, den, lock } = withLg();
  for (const [how, status, said] of [["locked", 423, lgLocked], ["guest", 409, lgGuest]] as const) {
    lock(how);
    for (const [path, payload] of [["pair", {}], ["pair/code", { code: "abc123" }], ["power", { on: true }], ["open", {}], ["forget", {}]] as const) {
      const response = await app.inject({ method: "POST", url: `/projector/tvs/bedroom/${path}`, payload });
      assert.deepEqual([response.statusCode, response.json()], [status, said], `${how} ${path}`);
    }
    assert.equal((await app.inject({ method: "GET", url: "/projector/tvs" })).statusCode, 200);
    assert.equal((await app.inject({ method: "POST", url: "/projector/tvs/den/open" })).statusCode, 200, "an Android TV's routes are as they were");
  }
  assert.deepEqual([lg.calls, den.calls], [[], [["open", wall], ["open", wall]]]);
});

test("Jarvis's token may switch an LG TV and open the wall on it, and never pairs or forgets one; an Android one is as before", async () => {
  const { app, lg, den } = withLg({}, "jarvis");
  for (const path of ["pair", "forget"]) {
    const response = await app.inject({ method: "POST", url: `/projector/tvs/bedroom/${path}` });
    assert.deepEqual([response.statusCode, response.json()], [403, lgPairsByPhone], path);
  }
  assert.equal((await app.inject({ method: "POST", url: "/projector/tvs/bedroom/power", payload: { on: false } })).statusCode, 200);
  assert.equal((await app.inject({ method: "POST", url: "/projector/tvs/bedroom/open" })).statusCode, 200);
  assert.equal((await app.inject({ method: "POST", url: "/projector/tvs/den/pair" })).statusCode, 202);
  assert.deepEqual([lg.calls, den.calls], [[["power", false], ["open", wall]], ["pair"]]);
});

test("with TVs and no projector, the TVs work, the list has only them, and the projector's own routes say there isn't one", async () => {
  const { app, main } = withLg({}, "login", false);
  const listed = (await app.inject({ method: "GET", url: "/projector/tvs" })).json();
  assert.deepEqual(listed.tvs.map((tv: { id: string }) => tv.id), ["bedroom", "den"]);
  assert.equal((await app.inject({ method: "POST", url: "/projector/tvs/bedroom/open" })).statusCode, 200);
  for (const [method, url] of [["GET", "/projector"], ["POST", "/projector/pair"], ["POST", "/projector/pair/code"], ["POST", "/projector/power"], ["POST", "/projector/forget"]] as const) {
    const response = await app.inject({ method, url, payload: method === "POST" ? {} : undefined });
    assert.deepEqual([response.statusCode, response.json()], [404, noProjector], url);
  }
  assert.deepEqual((await app.inject({ method: "POST", url: "/projector/tvs/projector/open" })).json(), noSuchTv);
  assert.deepEqual(main.calls, []);
});
