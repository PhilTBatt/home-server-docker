import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import Fastify from "fastify";
import type { Caller } from "../../caller.js";
import { gadgetStudioFileBad, gadgetStudioFull, gadgetStudioGuest, gadgetStudioLocked, gadgetStudioRoutes } from "./routes.js";
import { gadgetStartRoutes, noParts, sameName, startCallers, startedWhere, startShape } from "./start-routes.js";
import { createGadgetStudioStore, mostGadgets, readGadgetsFile } from "./store.js";
import { callers, example, hubPage, ids } from "./test-kit.js";

async function build(lines?: string[]) {
  const file = join(await mkdtemp(join(tmpdir(), "gadget-start-")), "gadget-studio.json");
  const mode = { guest: false, locked: false };
  const store = createGadgetStudioStore({ file, newId: ids() });
  const app = Fastify(lines === undefined ? {} : { logger: { level: "info", stream: { write: (line: string) => void lines.push(line) } } });
  app.decorateRequest("caller", "none");
  app.addHook("onRequest", async (request) => void (request.caller = request.headers["x-test-caller"] as Caller));
  const shared = { store, guest: () => mode.guest, locked: () => mode.locked, now: () => new Date("2026-12-28T12:00:00.000Z") };
  await app.register(gadgetStudioRoutes, { prefix: "/gadget-studio", origins: [hubPage], ...shared });
  await app.register(gadgetStartRoutes, { prefix: "/gadget-studio", ...shared });
  const start = async (payload: unknown, caller: Caller = "jarvis") => {
    const reply = await app.inject({ method: "POST", url: "/gadget-studio/start", headers: { "x-test-caller": caller }, payload: payload as object });
    return { status: reply.statusCode, body: reply.json() as Record<string, any> };
  };
  return { start, mode, store, file, app };
}

test("a gadget started by saying it is the one the page would make, with the sizes already measured, and the page can open it", async () => {
  const { start, store, file, app } = await build();
  const reply = await start({ name: "Volume knob", parts: ["oled", "dial"] });
  assert.equal(reply.status, 201);
  assert.deepEqual([reply.body.id, reply.body.name, reply.body.parts], ["00000001", "Volume knob", ["oled", "dial"]]);
  assert.equal(startedWhere, "It's on the phone: Workshop, Studios, then Gadgets.");
  assert.equal(reply.body.say, `Started Volume knob: a Pico with the small screen and dial. ${startedWhere} It's wired for a screen whose first pin says VCC, so check that before power goes in.`);
  assert.deepEqual((await store.get("00000001"))?.gadget, { v: 1, name: "Volume knob", board: "auto", first: "vcc", parts: ["oled", "dial"], sizes: { oled: { wide: 28, deep: 22 } }, copies: {} });
  assert.equal(readGadgetsFile(await readFile(file, "utf8"))?.gadgets[0]?.by, "phone", "a hub from before this still reads the file");
  const page = await app.inject({ url: "/gadget-studio/00000001", headers: { "x-test-caller": "login" } });
  assert.equal(page.statusCode, 200);
  const other = await start({ name: "Desk box", parts: ["oled"], first: "gnd" });
  assert.match(other.body.say, /first pin says GND/);
  assert.equal((await store.get("00000002"))?.gadget.first, "gnd");
  assert.doesNotMatch((await start({ name: "Door", parts: ["door"] })).body.say, /first pin/);
});

test("a robot is started as a robot, with the stop check said before the floor, and only the phone goes with it", async () => {
  const { start, store } = await build();
  const check = "Try it with its wheels in the air first, and check it stops, before it goes on the floor.";
  assert.equal((await start({ name: "Rover", parts: ["phone", "wheels"] })).body.say, `Started Rover: a robot on two wheels, with a phone for its eyes. ${startedWhere} ${check}`);
  assert.equal((await start({ name: "Plain rover", parts: ["wheels"] })).body.say, `Started Plain rover: a robot on two wheels. ${startedWhere} ${check}`);
  assert.deepEqual((await store.get("00000001"))?.gadget.parts, ["wheels", "phone"]);
  for (const parts of [["phone"], ["wheels", "dial"], ["wheels", "oled", "phone"]]) assert.equal((await start({ name: "Odd one", parts })).status, 400, parts.join());
  assert.equal((await start({ name: "Odd one", parts: ["wheels", "dial"] })).body.error, "Only a phone can go on a robot.");
  assert.equal((await store.list()).length, 2);
});

test("only Jarvis and the hub's token can start one, and neither gets at the ones he has", async () => {
  const { start, store, app } = await build();
  for (const caller of callers) {
    const reply = await start({ name: `By ${caller}`, parts: ["dial"] }, caller);
    if (caller === "jarvis" || caller === "hub") assert.equal(reply.status, 201);
    else assert.deepEqual([reply.status, reply.body], [403, startCallers], caller);
  }
  assert.equal((await store.list()).length, 2);
  for (const [method, url] of [["GET", ""], ["GET", "/00000001"], ["PUT", "/00000001"], ["DELETE", "/00000001"]] as const) assert.equal((await app.inject({ method, url: `/gadget-studio${url}`, headers: { "x-test-caller": "jarvis" }, ...(method === "PUT" ? { payload: { rev: 1, gadget: example() } } : {}) })).statusCode, 403, `${method} ${url}`);
});

test("what it can't make it says why, and saves nothing", async () => {
  const { start, store } = await build();
  for (const bad of [{}, { name: "A" }, { name: "A", parts: "dial" }, { name: 3, parts: ["dial"] }, { name: "A", parts: [3] }, { name: "A", parts: ["oled"], first: "sda" }, { name: "A", parts: ["dial"], sizes: {} }, []]) assert.deepEqual(await start(bad), { status: 400, body: startShape }, JSON.stringify(bad));
  assert.deepEqual(await start({ name: "A", parts: [] }), { status: 400, body: noParts });
  assert.match((await start({ name: "A", parts: ["motor"] })).body.error, /doesn't know that part\. It has: keypad \(keypad\), oled \(small screen\)/);
  assert.match((await start({ name: "A", parts: ["door", "air"] })).body.error, /can't share a Pico yet/);
  assert.match((await start({ name: "A", parts: ["dialtwo"] })).body.error, /needs a first one/);
  assert.match((await start({ name: "A", parts: ["dial", "dial"] })).body.error, /different parts/);
  assert.match((await start({ name: "<b>", parts: ["dial"] })).body.error, /plain letters/);
  assert.deepEqual(await store.list(), []);
});

test("a name he's used isn't used twice, and full, guest, locked and a damaged file each refuse", async () => {
  const { start, store, mode, file } = await build();
  await start({ name: "Volume knob", parts: ["dial"] });
  assert.deepEqual(await start({ name: "volume  KNOB", parts: ["oled"] }), { status: 409, body: sameName });
  mode.guest = true;
  assert.deepEqual(await start({ name: "B", parts: ["dial"] }), { status: 409, body: gadgetStudioGuest });
  mode.locked = true;
  assert.deepEqual(await start({ name: "B", parts: ["dial"] }), { status: 423, body: gadgetStudioLocked });
  Object.assign(mode, { guest: false, locked: false });
  while ((await store.list()).length < mostGadgets) await start({ name: `G${(await store.list()).length}`, parts: ["dial"] });
  assert.deepEqual(await start({ name: "One more", parts: ["dial"] }), { status: 409, body: gadgetStudioFull });
  assert.equal((await store.list()).length, mostGadgets);
  const damaged = await build();
  await writeFile(damaged.file, "{");
  assert.deepEqual(await damaged.start({ name: "B", parts: ["dial"] }), { status: 409, body: gadgetStudioFileBad });
  assert.ok(file !== damaged.file);
});

test("the log says who started it and how many parts, never its name", async () => {
  const lines: string[] = [];
  const { start } = await build(lines);
  await start({ name: "Quiet thing", parts: ["dial", "oled"] });
  const line = lines.find((one) => one.includes('"step":"start"')) ?? "";
  assert.match(line, /"by":"jarvis","parts":2/);
  assert.doesNotMatch(lines.join(""), /Quiet thing/);
});
