import assert from "node:assert/strict";
import { test } from "node:test";
import { gadgetsApp, hub, jarvis, page, phone, wall } from "../gadgets/test-app.js";
import { speedFromPhone, speedGuest, speedLocked, speedOver, speedPhoneShape, speedWallNow, speedWallOnly, speedWallShape } from "./speed-routes.js";
import type { SpeedNow } from "./speed.js";

type App = Awaited<ReturnType<typeof gadgetsApp>>["app"];
const tapped = { cookies: phone, headers: page };
const numbers = { wide: 390, tall: 844, fps: 60, longestMs: 20, tapMs: 12, pingMs: 8, secure: true, pads: 0, taps: null, swipes: null };
const send = async (app: App, url: string, payload: object, who: object = tapped) => {
  const reply = await app.inject({ method: "POST", url, ...who, payload });
  return { code: reply.statusCode, body: reply.body === "" ? null : reply.json() };
};
const begin = async (app: App) => (await send(app, "/diagnostics/speed", {})).body as SpeedNow;
const heard = async (app: App, who: object = { headers: wall }) => (await app.inject({ url: "/wall/jarvis?after=-1", ...who })).json();

test("his phone starts one, the wall hears of it in the read it already makes, and says it's there", async () => {
  const { app } = await gadgetsApp();
  assert.equal("speed" in (await heard(app)), false, "nothing's added while none is running");
  const { id } = await begin(app);
  assert.deepEqual((await heard(app)).speed, { id, doing: "press", n: 0 });
  assert.equal((await send(app, "/wall/speed", { id, screen: 12, here: true }, { headers: wall })).code, 204);
  assert.deepEqual((await send(app, "/diagnostics/speed/press", { id })).body, { n: 1 });
  assert.equal((await heard(app)).speed.n, 1);
  assert.equal((await send(app, "/wall/speed", { id, screen: 12, n: 1, waitMs: 2, wallMs: 3, drawMs: 9 }, { headers: wall })).code, 204);
  const running = (await app.inject({ url: "/diagnostics/speed", cookies: phone })).json().running;
  assert.deepEqual([running.screens, running.answered, running.presses], [1, 1, { phone: 1, pad: 0 }]);
  const pages = (await send(app, "/diagnostics/speed/phone", { id, phone: numbers, presses: [{ n: 1, startMs: 2, backMs: 6 }] })).body as SpeedNow;
  assert.equal(pages.stage, "pages");
  assert.ok(pages.of > 0);
  const up = await heard(app);
  assert.deepEqual([up.speed.doing, up.page !== null], ["pages", true]);
  assert.deepEqual((await send(app, "/diagnostics/speed/stop", { id })).body, { stopped: true });
  assert.equal((await heard(app)).page, null);
  for (const who of [{ cookies: phone }, { headers: hub }, { headers: jarvis }]) {
    const { runs } = (await app.inject({ url: "/diagnostics/speed", ...who })).json();
    assert.deepEqual([runs.length, runs[0].end, runs[0].phone, runs[0].presses[0].count], [1, "stopped", numbers, 1]);
  }
  await app.close();
});

test("a pad's press is timed by the same check, without changing what the press does", async () => {
  const { app, join: joined } = await gadgetsApp();
  const { token } = await joined();
  const press = (n: number) => app.inject({ method: "POST", url: "/gadgets/presses", headers: { authorization: `Bearer ${token}`, "x-forwarded-proto": "http", "x-forwarded-for": "172.30.0.1" }, payload: { boot: "bootbootboot", n, ago: 6, button: "dpad-down", action: "down" } });
  const before = (await press(1)).json();
  const { id } = await begin(app);
  assert.equal((await press(2)).json().did, before.did);
  const { running } = (await app.inject({ url: "/diagnostics/speed", cookies: phone })).json();
  assert.deepEqual(running.presses, { phone: 0, pad: 1 });
  await send(app, "/diagnostics/speed/stop", { id });
  await app.close();
});

test("only his phone's own page starts, presses, finishes or stops one, and the wall's token does nothing but say its numbers", async () => {
  const { app } = await gadgetsApp();
  const { id } = await begin(app);
  for (const [url, payload] of [["/diagnostics/speed", {}], ["/diagnostics/speed/press", { id }], ["/diagnostics/speed/phone", { id, phone: numbers, presses: [] }], ["/diagnostics/speed/stop", { id }]] as const) {
    for (const who of [{ headers: hub }, { headers: jarvis }, { cookies: phone }, { cookies: phone, headers: { origin: "https://evil.example", "sec-fetch-site": "cross-site" } }]) assert.deepEqual(await send(app, url, payload, who), { code: 403, body: speedFromPhone }, url);
    assert.equal((await send(app, url, payload, { headers: wall })).code, 401, url);
  }
  assert.equal((await app.inject({ url: "/diagnostics/speed", headers: wall })).statusCode, 401);
  for (const who of [{ headers: hub }, { headers: jarvis }, { cookies: phone }]) assert.deepEqual(await send(app, "/wall/speed", { id, screen: 1, here: true }, who), { code: 403, body: speedWallOnly });
  assert.equal((await send(app, "/wall/speed", { id, screen: 1, here: true })).code, 204, "a wall opened with his own login, as one that's cast is");
  assert.deepEqual(await send(app, "/wall/speed", { id, screen: 1, words: "hello" }, { headers: wall }), { code: 400, body: speedWallShape });
  assert.deepEqual(await send(app, "/diagnostics/speed/phone", { id, phone: { ...numbers, name: "x" }, presses: [] }), { code: 400, body: speedPhoneShape });
  assert.deepEqual(await send(app, "/diagnostics/speed/press", { id: "ffffffff" }), { code: 409, body: speedOver });
  await send(app, "/diagnostics/speed/stop", { id });
  assert.deepEqual(await send(app, "/wall/speed", { id, screen: 1, here: true }, { headers: wall }), { code: 409, body: speedWallNow }, "nothing at all is taken while none is running");
  await app.close();
});

test("in guest mode and in a lockdown none starts, one that's running ends, and the wall's numbers are refused", async () => {
  const { app, modes } = await gadgetsApp({ MODES: "on" });
  const { id } = await begin(app);
  await modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  assert.deepEqual(await send(app, "/diagnostics/speed", {}), { code: 409, body: speedGuest });
  assert.deepEqual(await send(app, "/wall/speed", { id, screen: 1, here: true }, { headers: wall }), { code: 409, body: speedGuest });
  assert.equal("speed" in (await heard(app)), false);
  assert.equal((await app.inject({ url: "/diagnostics/speed", cookies: phone })).json().running, null);
  await app.close();
  const locked = await gadgetsApp({}, { locked: true });
  assert.deepEqual(await send(locked.app, "/diagnostics/speed", {}), { code: 423, body: speedLocked });
  assert.equal((await send(locked.app, "/wall/speed", { id, screen: 1, here: true }, { headers: wall })).code, 423);
  await locked.app.close();
});

test("Claude Code reads the last few with the diagnostics it already has", async () => {
  const { app } = await gadgetsApp({ DIAGNOSTICS: "on" });
  for (let i = 0; i < 5; i++) await send(app, "/diagnostics/speed/phone", { id: (await begin(app)).id, phone: { ...numbers, fps: 50 + i }, presses: [] });
  const reply = (await app.inject({ url: "/diagnostics", headers: hub })).json();
  assert.deepEqual([reply.speed.map((run: { phone: { fps: number } }) => run.phone.fps), reply.total], [[54, 53, 52], 5]);
  await app.close();
});
