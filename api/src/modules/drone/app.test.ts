import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { sessionsOn, testPhone, testPhoneCookie, testSessions } from "../auth/test-phone.js";
import { createLockdown, lockdownPath } from "../lockdown/lockdown.js";
import { createModes } from "../modes/modes.js";
import { readDid, readNext, readSay } from "./read.js";
import { didShape, droneFromJarvis, droneFromPage, droneGuest, droneLocked, nextShape, noPage, sayShape } from "./routes.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123" };
const own = { origin: "https://hub.home", "sec-fetch-site": "same-origin" };
const phone = { headers: own, cookies: testPhone };
const bearer = (key: string) => ({ headers: { authorization: `Bearer ${key}` } });
const jarvis = bearer(fewest.JARVIS_API_TOKEN);
const id = "page-one-1";
const apps: { close(): Promise<unknown> }[] = [];
after(async () => {
  for (const app of apps) await app.close();
});

async function made() {
  const config = readConfig({ ...fewest, ...sessionsOn, MODES: "on", LOCKDOWN: "on" });
  const folder = await mkdtemp(join(tmpdir(), "drone-"));
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date());
  const lockdown = createLockdown({ file: lockdownPath(folder) });
  await lockdown.load();
  const app = await buildApp({ logger: false, config, modes, lockdown, loginSessions: testSessions() });
  apps.push(app);
  const send = (url: string, payload: object, who: object) => app.inject({ method: "POST", url, payload, ...who });
  return { app, modes, lockdown, send };
}
const settled = () => new Promise((done) => setTimeout(done, 40));

test("Jarvis says a word, the open page flies it, and he hears how it went", async () => {
  const { send } = await made();
  const none = await send("/drone/say", { word: "takeoff" }, jarvis);
  assert.deepEqual([none.statusCode, none.json()], [404, noPage]);
  const next = send("/drone/next", { id, after: 0 }, phone).then((reply) => reply);
  await settled();
  const said = send("/drone/say", { word: "forward 50" }, jarvis).then((reply) => reply);
  const word = await next;
  assert.deepEqual([word.statusCode, word.json().word, word.headers["cache-control"]], [200, "forward 50", "no-store"]);
  assert.deepEqual((await send("/drone/did", { id, n: word.json().n, reply: "error bumped into something" }, phone)).json(), { heard: true });
  assert.deepEqual((await said).json(), { reply: "error bumped into something" });
});

test("only the phone's login on the hub's own page holds it, and only Jarvis's token says a word", async () => {
  const { send } = await made();
  for (const who of [bearer(fewest.API_TOKEN), jarvis, { headers: { ...own, origin: "https://elsewhere.example" }, cookies: testPhone }, { headers: {}, cookies: testPhone }]) {
    for (const url of ["/drone/next", "/drone/did"]) {
      const reply = await send(url, { id, after: 0 }, who);
      assert.deepEqual([reply.statusCode, reply.json()], [403, droneFromPage], url);
    }
  }
  for (const who of [phone, bearer(fewest.API_TOKEN)]) assert.deepEqual((await send("/drone/say", { word: "land" }, who)).json(), droneFromJarvis);
  for (const url of ["/drone/next", "/drone/did", "/drone/say"]) assert.equal((await send(url, {}, { headers: own })).statusCode, 401, url);
});

test("guest mode and a lockdown shut it, and let go of a page that's waiting", async () => {
  const { modes, lockdown, send } = await made();
  const shut = async (code: number, words: object, act: () => Promise<unknown>) => {
    const next = send("/drone/next", { id, after: 0 }, phone).then((reply) => reply);
    await settled();
    await act();
    if (code === 423) assert.equal((await next).statusCode, 423, "at once");
    const said = await send("/drone/say", { word: "takeoff" }, jarvis);
    assert.deepEqual([said.statusCode, said.json()], [code, words]);
    assert.equal((await next).statusCode, code);
  };
  await shut(409, droneGuest, () => modes.set({ mode: "guest", by: "phone", until: null }, new Date()));
  await modes.set({ mode: "normal", by: "phone", until: null }, new Date());
  await shut(423, droneLocked, () => lockdown.lock("phone", new Date()));
});

test("anything but a word it knows is a 400 that says what to send", async () => {
  const { send } = await made();
  for (const [url, payload, who, words] of [["/drone/next", { id: "NO", after: 0 }, phone, nextShape], ["/drone/did", { id, n: 1, reply: "<b>" }, phone, didShape], ["/drone/say", { word: "flip l" }, jarvis, sayShape]] as const) {
    const reply = await send(url, payload, who);
    assert.deepEqual([reply.statusCode, reply.json()], [400, words]);
  }
  for (const word of ["takeoff", "land", "stop", "up 20", "back 500", "cw 1", "ccw 360"]) assert.equal(readSay({ word }), word);
  for (const word of ["up 19", "up 501", "up 020", "cw 0", "cw 361", "up", "land now", "land\n", "rc 0 0 0 0", "UP 20", "emergency", "battery?"]) assert.equal(readSay({ word }), null, word);
  assert.equal(readSay({ word: "land", more: 1 }), null);
  for (const reply of ["ok", "error didn't get there", "error stopped"]) assert.deepEqual(readDid({ id, n: 3, reply }), { id, n: 3, reply });
  for (const reply of ["", "error", "ok then", "87", "error one two three four five six seven", "9999"]) assert.equal(readDid({ id, n: 3, reply: reply === "error" ? "error " : reply }), null, reply);
  assert.equal(readNext({ id, after: -1 }), null);
  assert.equal(readNext([]), null);
});

test("closing the hub lets go of a page that's waiting", async () => {
  const { app } = await made();
  const address = await app.listen({ port: 0, host: "127.0.0.1" });
  const waiting = fetch(`${address}/drone/next`, { method: "POST", headers: { ...own, "content-type": "application/json", cookie: testPhoneCookie }, body: JSON.stringify({ id, after: 0 }) }).then((reply) => reply.status, () => 204);
  await settled();
  const from = Date.now();
  await app.close();
  assert.equal(await waiting, 204);
  assert.ok(Date.now() - from < 3000);
});
