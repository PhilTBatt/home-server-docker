import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../../../app.js";
import { readConfig } from "../../../config.js";
import { jellyfinRoutes, standIn, standToken, standUser } from "../../library/stand-in.js";
import { createModes } from "../../modes/modes.js";

const env = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", LIBRARY: "on", LIBRARY_PLAY: "on", LIBRARY_JELLYFIN_USER: standUser, LIBRARY_JELLYFIN_TOKEN: standToken };
const hub = { authorization: `Bearer ${env.API_TOKEN}` };
const wall = { cookies: { wall_token: env.WALL_TOKEN } };

test("the wall reads the Library page through the real app only while it's open, offers what Jarvis can do only once he says he can, and guests get it trimmed", async (t) => {
  const jellyfin = await standIn(jellyfinRoutes());
  t.after(jellyfin.close);
  const config = readConfig({ ...env, LIBRARY_JELLYFIN_URL: jellyfin.url });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date());
  const app = buildApp({ logger: false, config, modes });
  const server = await app;
  t.after(() => server.close());
  const look = async () => server.inject({ method: "GET", url: "/wall/look/library", ...wall });
  assert.equal((await look()).statusCode, 404, "not open yet");
  assert.equal((await server.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "library", by: "words" } })).statusCode, 200);
  const page = (await look()).json();
  assert.deepEqual(page.tabs.map((tab: { id: string }) => tab.id), ["library", "media", "downloads", "everything"], "what's new and downloads need no switch");
  assert.match(page.tabs[0].body.sub, /Lanterns of the Ninth Sea/);
  assert.doesNotMatch(JSON.stringify(page), /“play it”|surprise me/);
  await server.inject({ method: "POST", url: "/wall/jarvis/switches", headers: hub, payload: { switches: { JARVIS_HUB_TOOLS: "on", JARVIS_HUB_ACTIONS: "on" } } });
  assert.match(JSON.stringify((await look()).json()), /“play it”.*surprise me/);
  await modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  const guest = (await look()).json();
  assert.deepEqual([guest.guest, guest.tabs.map((tab: { id: string }) => tab.id)], [true, ["media", "everything"]], "never downloads or what he is part way through");
  assert.doesNotMatch(JSON.stringify(guest), /play it|surprise me|Not watched/);
});
