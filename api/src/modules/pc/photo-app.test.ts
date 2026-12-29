import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { createLoginSessions } from "../auth/sessions.js";
import type { Lockdown } from "../lockdown/lockdown.js";
import { createModes } from "../modes/modes.js";
import { madeJpeg } from "../notebook/stand-in.js";
import { hubSettings } from "../settings/registry.js";
import { nullFacts, type Build } from "./model.js";
import { pcPhotoGuest, pcPhotoLocked, pcPhotoOff } from "./photo-routes.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "off", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123" };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${fewest.JARVIS_API_TOKEN}` };
const own = { origin: "https://hub.home", "sec-fetch-site": "same-origin" };
const on = { PC_PHOTO_CHECK: "on", LOGIN_SESSIONS: "on" };

function example(): Build {
  return {
    v: 1,
    parts: [
      { id: "board1", kind: "board", name: "Example board", ref: null, guess: false, have: "need", paid: null, at: null, facts: { ...nullFacts("board"), socket: "AM4" } },
      { id: "cpu1", kind: "cpu", name: "Example CPU", ref: null, guess: false, have: "need", paid: null, at: "socket", facts: { ...nullFacts("cpu"), socket: "AM4" } },
    ],
    plugs: [],
    standoffs: false,
    budget: null,
  };
}

async function appWith(env: Record<string, string>, options: { guest?: boolean; lockdown?: Lockdown } = {}) {
  const folder = await mkdtemp(join(tmpdir(), "pc-photo-app-"));
  const config = readConfig({ ...fewest, ...env, ...(options.guest === true ? { MODES: "on" } : {}), ...(options.lockdown === undefined ? {} : { LOCKDOWN: "on" }) });
  const modes = options.guest === true ? createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} }) : undefined;
  if (modes !== undefined) await modes.load(new Date());
  const app = await buildApp({ logger: false, config, jarvisWaitMs: 50, pcFile: join(folder, "pc.json"), circuitsFile: join(folder, "circuits.json"), loginSessions: createLoginSessions({ file: join(folder, "sessions.json") }), ...(modes === undefined ? {} : { modes }), ...(options.lockdown === undefined ? {} : { lockdown: options.lockdown }) });
  const loggedIn = config.login.sessions === true ? (await app.inject({ method: "POST", url: "/auth/login", payload: { token: fewest.API_TOKEN } })).cookies.find((one) => one.name === "hub_session")?.value : undefined;
  const phone: Record<string, string> = loggedIn === undefined ? { hub_token: fewest.API_TOKEN } : { hub_session: loggedIn };
  const added = await app.inject({ method: "POST", url: "/pc", headers: own, cookies: phone, payload: { name: "Example build", build: example() } });
  assert.equal(added.statusCode, 201, added.body);
  const id = added.json().build.id as string;
  const send = () => app.inject({ method: "POST", url: "/pc/photo-check", headers: { "content-type": "image/jpeg", "build-id": id, "build-rev": "1", "photo-kind": "inside", ...own }, cookies: phone, payload: madeJpeg() });
  return { app, modes, send, phone };
}

test("PC_PHOTO_CHECK is left out unless on, needs a login per device and Jarvis's own token, takes only on or off, is a desk setting, and is apart from the circuit check's switch", () => {
  assert.ok(!("pcPhotoCheck" in readConfig(fewest)));
  assert.ok(!("pcPhotoCheck" in readConfig({ ...fewest, PC_PHOTO_CHECK: "off" })));
  assert.deepEqual(readConfig({ ...fewest, ...on }).pcPhotoCheck, { on: true });
  assert.ok(!("circuitsPhotoCheck" in readConfig({ ...fewest, ...on })));
  assert.ok(!("pcPhotoCheck" in readConfig({ ...fewest, CIRCUITS_PHOTO_CHECK: "on", LOGIN_SESSIONS: "on" })));
  const needs = /PC_PHOTO_CHECK \(on needs LOGIN_SESSIONS=on and Jarvis's own token, JARVIS_API_TOKEN, too\)/;
  assert.throws(() => readConfig({ ...fewest, ...on, JARVIS_API_TOKEN: "" }), { message: needs });
  assert.throws(() => readConfig({ ...fewest, PC_PHOTO_CHECK: "on" }), { message: needs }, "LOGIN_SESSIONS left at its default");
  assert.throws(() => readConfig({ ...fewest, ...on, LOGIN_SESSIONS: "off" }), { message: needs });
  for (const value of ["yes", "On", "1"]) assert.throws(() => readConfig({ ...fewest, PC_PHOTO_CHECK: value }), { message: "Settings in api/.env with a value that isn't allowed: PC_PHOTO_CHECK (off or on)" }, value);
  assert.deepEqual(hubSettings.find((one) => one.key === "PC_PHOTO_CHECK"), { key: "PC_PHOTO_CHECK", name: "checking a PC build from a photo, by Claude", category: "phone", phone: "desk" });
});

test("off, every /pc/photo-check route is a 404 and the features list doesn't name it; on, it does, and the PC builds' own routes are as before", async () => {
  const off = await appWith({ LOGIN_SESSIONS: "on" });
  for (const reply of [await off.send(), await off.app.inject({ url: "/pc/photo-check/next", headers: jarvis }), await off.app.inject({ method: "POST", url: "/pc/photo-check/0123456789abcdef/answer", headers: jarvis, payload: { failed: "too-slow" } }), await off.app.inject({ url: "/pc/photo-check/0123456789abcdef", cookies: off.phone })]) assert.deepEqual([reply.statusCode, reply.json()], [404, pcPhotoOff]);
  assert.ok(!("pcPhotoCheck" in (await off.app.inject({ url: "/system/features", headers: hub })).json()));
  const lit = await appWith(on);
  assert.equal((await lit.app.inject({ url: "/system/features", headers: hub })).json().pcPhotoCheck, true);
  assert.equal((await lit.app.inject({ url: "/system/features", headers: hub })).json().circuitsPhotoCheck, undefined);
  const sent = await lit.send();
  assert.equal(sent.statusCode, 202, sent.body);
  const taken = await lit.app.inject({ url: "/pc/photo-check/next", headers: jarvis });
  assert.equal(taken.statusCode, 200);
  assert.equal(taken.json().check, sent.json().check);
  assert.equal((await lit.app.inject({ url: "/pc", headers: hub })).statusCode, 200, "the saved builds still list");
});

test("in guest mode, set on the hub, no photo is sent and one waiting is dropped before Jarvis takes it", async () => {
  const { app, modes, send, phone } = await appWith(on, { guest: true });
  const check = (await send()).json().check as string;
  await modes?.set({ mode: "guest", until: null, by: "phone" }, new Date());
  const refused = await send();
  assert.deepEqual([refused.statusCode, refused.json()], [409, pcPhotoGuest]);
  assert.equal((await app.inject({ url: "/pc/photo-check/next", headers: jarvis })).statusCode, 204);
  assert.deepEqual((await app.inject({ url: `/pc/photo-check/${check}`, cookies: phone })).json(), { state: "failed", why: "guest" });
});

test("while the hub is locked down, no photo is sent and one waiting is dropped before Jarvis takes it", async () => {
  const state = { locked: false };
  const lockdown = { load: async () => {}, locked: () => state.locked, view: () => ({ locked: state.locked }), lock: async () => ({}), undo: async () => ({}) } as unknown as Lockdown;
  const { app, send, phone } = await appWith(on, { lockdown });
  const check = (await send()).json().check as string;
  state.locked = true;
  const refused = await send();
  assert.deepEqual([refused.statusCode, refused.json()], [423, pcPhotoLocked]);
  assert.equal((await app.inject({ url: "/pc/photo-check/next", headers: jarvis })).statusCode, 204);
  assert.deepEqual((await app.inject({ url: `/pc/photo-check/${check}`, cookies: phone })).json(), { state: "failed", why: "locked" });
});
