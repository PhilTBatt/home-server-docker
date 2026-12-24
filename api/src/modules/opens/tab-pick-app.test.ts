import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig, switchKeys } from "../../config.js";
import { createModes } from "../modes/modes.js";
import { createJarvisDesk } from "../wall/jarvis.js";
import { wallTabPrivate } from "./wall.js";

const env = { ...Object.fromEntries(Object.values(switchKeys).map((name) => [name, "off"])), MODES: "on", NTFY_TOPIC: "test-topic", API_TOKEN: "test-token-0123456789abcdef0123456789", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", LOGIN_GUARD: "off" };
const hub = { authorization: `Bearer ${env.API_TOKEN}` };
const screen = { authorization: `Bearer ${env.WALL_TOKEN}` };

test("on the real hub the TV's own tab pick moves the tab for him, and with guests here a private tab is refused and the tab stays where it was", async () => {
  const config = readConfig(env);
  const desk = createJarvisDesk();
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date());
  const app = await buildApp({ logger: false, config, jarvisDesk: desk, modes });
  const pick = async (tab: string) => {
    const reply = await app.inject({ method: "POST", url: "/wall/opened", headers: screen, payload: { page: "server", tab } });
    return [reply.statusCode, reply.body === "" ? null : reply.json()];
  };
  const up = () => [desk.view(Date.now()).page?.id, desk.view(Date.now()).page?.tab];
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "server", by: "words" } })).statusCode, 200);
  assert.deepEqual(await pick("health"), [204, null]);
  assert.deepEqual(up(), ["server", "health"]);
  assert.deepEqual(await pick("server"), [204, null]);
  await modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "server", by: "words" } })).statusCode, 200, "the plain city is theirs to see");
  for (const tab of ["health", "memory", "code"]) assert.deepEqual(await pick(tab), [403, wallTabPrivate], tab);
  assert.deepEqual(up(), ["server", "server"]);
  await app.close();
});
