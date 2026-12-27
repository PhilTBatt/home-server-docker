import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../../../app.js";
import { readConfig, switchKeys } from "../../../config.js";
import { createJarvisDesk } from "../../wall/jarvis.js";
import { alwaysPrivate } from "../../wall/tabs.js";
import { driveLook, drivePageId } from "./drive.js";

const env = { ...Object.fromEntries(Object.values(switchKeys).map((name) => [name, "off"])), MODES: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", LOGIN_GUARD: "off" };
const hub = { authorization: `Bearer ${env.API_TOKEN}` };
const screen = { authorization: `Bearer ${env.WALL_TOKEN}` };
const ask = { tab: null, now: new Date("2026-12-26T04:00:00.000Z"), picked: null };

test("the drive page holds words and nothing of the drive's own: no picture, no camera's name and no driver", async () => {
  const page = await driveLook()({ ...ask, guest: false });
  assert.deepEqual([page.id, page.title, page.tabs.map((tab) => tab.id), page.tabs[0]?.body?.draw], [drivePageId, "Drive mode", [drivePageId], { look: "drive" }]);
  const guest = await driveLook()({ ...ask, guest: true });
  assert.deepEqual([guest.tabs[0]?.body?.draw, guest.tabs[0]?.body?.state], [null, "empty"]);
});

test("it opens by name, stays up ten minutes, and is shut while guests are here", async () => {
  const desk = createJarvisDesk();
  let mode = "normal";
  const app = await buildApp({ logger: false, config: readConfig(env), jarvisDesk: desk, modes: { view: () => ({ mode, since: "2026-12-26T04:00:00.000Z", until: null, by: "phone", held: 0 }) } as never });
  const open = () => app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: drivePageId, by: "words" } });
  const look = () => app.inject({ method: "GET", url: `/wall/look/${drivePageId}`, headers: screen });
  const first = await open();
  assert.deepEqual([first.statusCode, first.json().seconds, (await look()).statusCode], [200, 600, 200]);
  mode = "guest";
  assert.ok(alwaysPrivate.includes(drivePageId));
  assert.deepEqual([(await open()).statusCode !== 200, (await look()).statusCode !== 200], [true, true]);
  const listed = (await app.inject({ method: "GET", url: "/wall/pages", headers: hub })).json().pages as { id: string; private: boolean }[];
  assert.equal(listed.find((page) => page.id === drivePageId)?.private, true);
  await app.close();
});
