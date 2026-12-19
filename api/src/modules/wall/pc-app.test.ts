import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { createModes } from "../modes/modes.js";
import { nullFacts, type Build } from "../pc/model.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123" };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
const wall = { cookie: `wall_token=${fewest.WALL_TOKEN}` };
const phone = { hub_token: fewest.API_TOKEN };

function example(): Build {
  return {
    v: 1,
    parts: [
      { id: "case1", kind: "case", name: "Example secret case", ref: null, guess: false, have: "bought", paid: 6543, at: null, facts: nullFacts("case") },
      { id: "cpu1", kind: "cpu", name: "Example secret CPU", ref: null, guess: false, have: "need", paid: null, at: null, facts: { ...nullFacts("cpu"), graphics: true } },
    ],
    plugs: [],
    standoffs: false,
    budget: 40000,
  };
}

async function appWith() {
  const dir = await mkdtemp(join(tmpdir(), "wall-pc-"));
  const config = readConfig(fewest);
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date("2026-12-19T12:00:00.000Z"));
  return buildApp({ logger: false, config, pcFile: join(dir, "pc.json"), modes });
}

test("in the whole app the PC page has no switch of its own: it's listed with its words, opens, and gives the wall the open build, what's missing and what's paid", async () => {
  const app = await appWith();
  const listed = (await app.inject({ url: "/wall/pages", headers: hub })).json().pages.find((page: { id: string }) => page.id === "pc");
  assert.deepEqual([listed?.title, listed?.say], ["Your PC", ["show me my pc", "show me my computer", "put my pc on the wall", "show me the pc build"]]);
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "pc", by: "words" } })).statusCode, 200);
  assert.deepEqual((await app.inject({ url: "/wall/pages/pc", headers: wall })).json().details, { kind: "pc", guest: false, name: null, build: null, missing: [], parts: null, total: null });
  const added = await app.inject({ method: "POST", url: "/pc", cookies: phone, payload: { name: "Example secret PC", build: example() } });
  assert.equal(added.statusCode, 201, added.body);
  assert.equal((await app.inject({ method: "PUT", url: "/pc/open", cookies: phone, payload: { id: added.json().build.id } })).statusCode, 200);
  const details = (await app.inject({ url: "/wall/pages/pc", headers: wall })).json().details;
  assert.deepEqual([details.name, details.missing, details.parts, details.total.spent, details.total.toBuy, details.total.prices], ["Example secret PC", ["motherboard", "CPU cooler", "memory", "drive", "power supply"], { all: 2, fitted: 1, toBuy: 1 }, 6543, null, "off"]);
  assert.equal((await app.inject({ method: "POST", url: "/mode", headers: hub, payload: { mode: "guest", by: "phone" } })).json().mode, "guest");
  const guest = await app.inject({ url: "/wall/pages/pc", headers: wall });
  assert.deepEqual([guest.json().details.guest, guest.json().details.name, guest.json().details.total], [true, null, null]);
  assert.ok(!guest.body.includes("Example") && !guest.body.includes("6543") && !guest.body.includes("40000"), "no names or money reach the wall in guest mode");
});
