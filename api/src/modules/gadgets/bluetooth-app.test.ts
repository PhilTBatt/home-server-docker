import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import Fastify from "fastify";
import { bluetoothOff, bluetoothRoutes, bluetoothUnknown } from "./bluetooth-routes.js";
import { bluetoothWhys } from "./bluetooth.js";
import { gadgetsCallers, gadgetsFromPhone, gadgetsGuest, gadgetsLocked } from "./routes.js";
import { fromServer, gadgetsApp, hub, jarvis, page, phone, wall } from "./test-app.js";

const tapped = { cookies: phone, headers: page };
const padId = "0123456789ab";
const stamp = () => new Date().toISOString().replace(/\.\d{3}Z$/, "Z");

async function withRunner(t: TestContext, more: { locked?: boolean } = {}, settings: Record<string, string> = { CHORES: "on" }) {
  const dir = await mkdtemp(join(tmpdir(), "bluetooth-app-"));
  await mkdir(join(dir, "requests"));
  await mkdir(join(dir, "results"));
  const made = await gadgetsApp(settings, { ...more, choresDir: dir });
  const ran: string[] = [];
  let stopped = false;
  const runner = (async () => {
    while (!stopped) {
      for (const name of (await readdir(join(dir, "requests"))).filter((one) => one.endsWith(".job"))) {
        const id = name.slice(0, 16);
        const job = (await readFile(join(dir, "requests", name), "utf8")).trim();
        ran.push(job);
        await writeFile(join(dir, "results", "bluetooth.json"), JSON.stringify({ at: stamp(), on: true, needs: [], pads: [{ id: padId, name: "Example Pad", connected: true }] }));
        await writeFile(join(dir, "results", "bluetooth-step.json"), JSON.stringify({ id, step: "ended", said: "paired", name: "Example Pad", pad: padId, found: 1, others: 2, again: false }));
        await writeFile(join(dir, "results", `${id}.json`), JSON.stringify({ id, job, state: "done", exit: 0, startedAt: stamp(), endedAt: stamp(), limitSeconds: 300 }));
        await rm(join(dir, "requests", name));
      }
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
  })();
  t.after(async () => {
    stopped = true;
    await runner;
    await made.app.close();
    await rm(dir, { recursive: true, force: true });
  });
  const see = async () => (await made.app.inject({ url: "/gadgets/bluetooth", cookies: phone })).json();
  const settled = async () => {
    for (let tries = 0; tries < 600; tries++) {
      const now = await see();
      if (now.doing === null) return now;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    throw new Error("the hub never finished following it");
  };
  return { ...made, ran, see, settled };
}
const asks = [["POST", "/gadgets/bluetooth/look"], ["POST", "/gadgets/bluetooth/on"], ["POST", "/gadgets/bluetooth/pair"], ["DELETE", `/gadgets/bluetooth/${padId}`]] as const;

test("a tap on the phone pairs a controller through the server's runner, and it's working once the hub hears it", async (t) => {
  const { app, ran, see, settled, join: joined } = await withRunner(t);
  assert.deepEqual([(await see()).service, (await see()).at], ["none", null], "with no pad service joined, the hub says so");
  const { token } = await joined();
  assert.equal((await see()).service, "quiet");
  await app.inject({ method: "POST", url: "/gadgets/pads", headers: fromServer(token), payload: { pads: [{ from: "By cable", name: "By cable" }] } });
  assert.equal((await see()).service, "on");
  const asked = await app.inject({ method: "POST", url: "/gadgets/bluetooth/pair", ...tapped });
  assert.deepEqual([asked.statusCode, asked.json().doing.what, asked.headers["cache-control"]], [200, "pair", "no-store"]);
  const now = await settled();
  assert.deepEqual([ran, now.on, now.pads, now.last.said, now.last.heard], [["bluetooth-pair"], true, [{ id: padId, name: "Example Pad", connected: true }], "paired", false]);
  const press = (from: string, n: number) => app.inject({ method: "POST", url: "/gadgets/presses", headers: fromServer(token), payload: { boot: "bootbootboot", n, ago: 5, button: "a", action: "down", from } });
  await new Promise((resolve) => setTimeout(resolve, 5));
  await press("By cable", 1);
  assert.equal((await see()).last.heard, false);
  await press("Example Pad", 2);
  assert.equal((await see()).last.heard, true);
  assert.equal((await app.inject({ method: "DELETE", url: `/gadgets/bluetooth/${padId}`, ...tapped })).statusCode, 200);
  await settled();
  assert.deepEqual(ran, ["bluetooth-pair", `bluetooth-forget-${padId}`]);
  assert.deepEqual((await app.inject({ method: "DELETE", url: "/gadgets/bluetooth/00:00:5E:00:53:A1", ...tapped })).json(), { error: bluetoothWhys.id });
  assert.deepEqual((await app.inject({ method: "POST", url: "/gadgets/bluetooth/off", ...tapped })).json(), bluetoothUnknown);
  assert.equal(ran.length, 2);
});

test("only the phone's tap changes anything, never the wall, Jarvis, the hub's token, a gadget or a chore by name, and the wall can't even look", async (t) => {
  const { app, ran, join: joined } = await withRunner(t);
  const { token } = await joined();
  for (const [method, url] of asks) {
    for (const who of [{ headers: hub }, { headers: jarvis }, { headers: wall }, { headers: fromServer(token) }, { cookies: phone }, { cookies: phone, headers: { origin: "https://example.com" } }, {}]) {
      const reply = await app.inject({ method, url, ...who });
      assert.ok([401, 403].includes(reply.statusCode), `${method} ${url} ${JSON.stringify(who)}: ${reply.statusCode}`);
    }
    assert.deepEqual((await app.inject({ method, url, headers: hub })).json(), gadgetsFromPhone);
  }
  assert.ok([401, 403].includes((await app.inject({ url: "/gadgets/bluetooth", headers: wall })).statusCode));
  assert.notDeepEqual((await app.inject({ url: "/gadgets/bluetooth", headers: hub })).json(), gadgetsCallers);
  for (const job of ["bluetooth-look", "bluetooth-pair", `bluetooth-forget-${padId}`]) for (const who of [{ headers: hub }, tapped]) assert.equal((await app.inject({ method: "POST", url: `/chores/${job}`, ...who })).statusCode, 400, job);
  assert.deepEqual(ran, []);
});

test("the read says no for itself too, whoever the hub's own list lets as far as it", async () => {
  const app = Fastify();
  let caller = "wall";
  app.addHook("onRequest", async (request) => void Object.assign(request, { caller }));
  await app.register(bluetoothRoutes, { prefix: "/gadgets", origins: [], guest: () => false, locked: () => false, bluetooth: undefined });
  for (caller of ["wall", "gadget", "board"]) assert.deepEqual((await app.inject({ url: "/gadgets/bluetooth" })).json(), gadgetsCallers, caller);
  for (caller of ["login", "hub", "jarvis"]) assert.deepEqual((await app.inject({ url: "/gadgets/bluetooth" })).json(), bluetoothOff, caller);
  await app.close();
});

test("in guest mode and a lockdown nothing is looked for, paired or forgotten, and nothing paired is named", async (t) => {
  const guests = await withRunner(t);
  await guests.modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  assert.deepEqual(await guests.see(), { guest: true });
  const shut = await withRunner(t, { locked: true });
  assert.deepEqual((await shut.app.inject({ url: "/gadgets/bluetooth", cookies: phone })).json(), gadgetsLocked);
  for (const [{ app, ran }, code, body] of [[guests, 409, gadgetsGuest], [shut, 423, gadgetsLocked]] as const) {
    for (const [method, url] of asks) {
      const reply = await app.inject({ method, url, ...tapped });
      assert.deepEqual([reply.statusCode, reply.json()], [code, body], `${method} ${url}`);
    }
    assert.deepEqual(ran, []);
  }
});

test("without dev chores it says what to set, and asks nothing of the server", async (t) => {
  const { app, ran } = await withRunner(t, {}, {});
  assert.deepEqual((await app.inject({ url: "/gadgets/bluetooth", cookies: phone })).json(), bluetoothOff);
  for (const [method, url] of asks) assert.deepEqual([(await app.inject({ method, url, ...tapped })).statusCode, (await app.inject({ method, url, ...tapped })).json()], [404, bluetoothOff]);
  assert.deepEqual(ran, []);
});
