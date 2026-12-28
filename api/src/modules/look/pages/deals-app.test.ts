import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../../../app.js";
import { readConfig, switchKeys } from "../../../config.js";
import type { DealWatcher } from "../../deals/watcher.js";
import { createModes } from "../../modes/modes.js";
import { lookNotForJarvis, lookPrivate } from "../routes.js";

const env = {
  ...Object.fromEntries(Object.values(switchKeys).map((name) => [name, "off"])),
  MODES: "on", NTFY_TOPIC: "test-topic", API_TOKEN: "test-token-0123456789abcdef0123456789", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef01", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", LOGIN_GUARD: "off",
  DEALS: "on", DEALS_PAGE: "on", DEALS_SEEN: "memory", DEALS_AI: "off", EBAY_ENVIRONMENT: "sandbox", EBAY_CLIENT_ID: "test-id", EBAY_CLIENT_SECRET: "test-secret",
};
const hub = { authorization: `Bearer ${env.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${env.JARVIS_API_TOKEN}` };
const screen = { authorization: `Bearer ${env.WALL_TOKEN}` };
const madeUp = "Made-up DDR4 memory";
const his = "One thing he\u2019s watching for you";

const watcher: DealWatcher = {
  run: async () => ({ ran: true, checked: 1, alerts: 0, failed: 0, unsent: false }),
  problems: () => [],
  status: () => ({ lastRun: null, callsToday: 3, callsPerDay: 1000, alertsToday: 1, alertsPerDay: 60, note: null, problems: [], quiet: null, digest: null, leftOut: [] }),
  searches: () => [{ id: "ram", name: madeUp, group: "ram", kind: null, why: null, on: true, source: "ebay", query: "ddr4", everyMinutes: 30, lastChecked: null, watchingSince: null, matches: 0, total: 0, complete: true, problem: null, snoozed: false, snoozedUntil: null, alertsToday: 0, alertsPerDay: null, guidePrice: 4000, hidden: null, options: null, notes: [], callsToday: 0, health: [] }],
  hidden: () => null,
  matches: () => [],
  snooze: async () => true,
  wake: async () => true,
  full: async () => ({ status: "unknown" }),
  detailNames: async () => ({ status: "limit" }),
  categories: async () => ({ status: "limit" }),
  categoryDetails: async () => ({ status: "limit" }),
  cuts: async () => ({ status: "limit" }),
  cutsRefusal: () => "limit",
  explain: async () => ({ status: "limit" }),
  scan: async () => ({ status: "unknown" }),
  scanned: () => ({ callsLeft: 0, scan: null }),
  scanDone: async () => undefined,
};

async function hubWith(lines: Record<string, string> = {}) {
  const config = readConfig({ ...env, ...lines });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date());
  const app = await buildApp({ logger: false, config, modes, dealWatcher: watcher });
  const open = () => app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "dealwatch", by: "words" } });
  const look = (headers: Record<string, string> = screen) => app.inject({ method: "GET", url: "/wall/look/dealwatch", headers });
  return { app, modes, open, look };
}

test("on the real hub the new look draws Deals from the real watcher once it's open, and never for Jarvis's token", async () => {
  const { app, open, look } = await hubWith();
  assert.equal((await look()).statusCode, 404, "not while it's shut");
  assert.equal((await open()).statusCode, 200);
  const drawn = await look();
  assert.equal(drawn.statusCode, 200, drawn.body);
  assert.deepEqual([drawn.json().id, drawn.json().title, drawn.json().under, drawn.json().guest, drawn.json().tabs[0].id], ["dealwatch", "Deals", his, false, "dealwatch"]);
  const refused = await look(jarvis);
  assert.deepEqual([refused.statusCode, refused.json()], [403, lookNotForJarvis]);
  await app.close();
});

test("on the real hub a guest's Deals names nothing that's watched, and with Deals on the private list it's refused outright", async () => {
  const { app, modes, open, look } = await hubWith();
  assert.equal((await open()).statusCode, 200);
  assert.equal((await look()).json().under, his);
  await modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  const guest = await look();
  assert.equal(guest.statusCode, 200, guest.body);
  assert.deepEqual([guest.json().guest, guest.json().under, guest.json().tabs.length, guest.json().tabs[0].body.rows], [true, "Private while guests are here", 1, []]);
  for (const word of ["watching for you", madeUp, "ddr4"]) assert.ok(!guest.body.includes(word), word);
  await app.close();
  const shut = await hubWith({ WALL_PRIVATE_PAGES: "dealwatch" });
  assert.equal((await shut.open()).statusCode, 200);
  await shut.modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  const refused = await shut.look();
  assert.deepEqual([refused.statusCode, refused.json()], [403, lookPrivate]);
  await shut.app.close();
});
