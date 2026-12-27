import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { createModes } from "../modes/modes.js";
import type { Frame } from "../circuits/live.js";
import { emptyCircuit, readCircuit, type Circuit } from "../circuits/model.js";
import { circuitHeldUntil, circuitPage, heldAfterQuietMs, keepCircuitUp } from "./circuit.js";
import { createJarvisDesk } from "./jarvis.js";
import { pageShownMs } from "./pages.js";

const circuit: Circuit = {
  ...emptyCircuit("half"),
  parts: [
    { id: "bat1", kind: "battery", at: ["tp1", "tn1"], value: 9 },
    { id: "r1", kind: "resistor", at: ["a5", "a9"], value: 330 },
  ],
  wires: [{ id: "w1", from: "tp5", to: "b5", colour: "red" }],
  code: "import machine\nprint('Example secret')\n",
};
const open = { id: "0123abcd", name: "Example blinker", rev: 4, circuit };
const frame: Frame = { id: "0123abcd", rev: 4, running: true, speed: 1, parts: [{ id: "r1", volts: 6.9, amps: 0.021, watts: 0.14, state: "ok" }], wires: [{ id: "w1", amps: 0.021 }], faults: [], pins: [] };

test("the wall's page is the open circuit with its name, the phone's frame and how long ago it came, and never the code", () => {
  const page = circuitPage(open, frame, false, 1499.6);
  assert.deepEqual(Object.keys(page).sort(), ["circuit", "frame", "guest", "heard", "kind", "name", "running"]);
  assert.deepEqual([page.kind, page.guest, page.name, page.running, page.heard], ["circuit", false, "Example blinker", true, 1500]);
  assert.equal(page.circuit?.code, "");
  assert.ok(!JSON.stringify(page).includes("Example secret"));
  assert.deepEqual(page.circuit, { ...circuit, code: "" });
  assert.ok("circuit" in readCircuit(page.circuit), "what the wall is sent still passes the model");
  assert.equal(page.frame, frame);
  assert.equal(circuit.code.includes("Example secret"), true, "the saved circuit is left as it was");
});

test("a paused frame, no frame and a frame for another circuit are not running", () => {
  assert.deepEqual([circuitPage(open, { ...frame, running: false }, false, 200).running, circuitPage(open, { ...frame, running: false }, false, 200).heard], [false, 200]);
  const none = circuitPage(open, null, false, 200);
  assert.deepEqual([none.frame, none.running, none.heard, none.name], [null, false, null, "Example blinker"]);
  const other = circuitPage(open, { ...frame, id: "ffff0000" }, false, 200);
  assert.deepEqual([other.frame, other.running, other.heard], [null, false, null]);
  assert.equal(circuitPage(open, frame, false).heard, null);
});

test("with nothing open the page says so with nulls", () => {
  assert.deepEqual(circuitPage(null, frame, false, 100), { kind: "circuit", guest: false, name: null, circuit: null, frame: null, running: false, heard: null });
});

test("in guest mode the circuit is private: no name, no circuit and no frame", () => {
  const page = circuitPage(open, frame, true, 100);
  assert.deepEqual(page, { kind: "circuit", guest: true, name: null, circuit: null, frame: null, running: false, heard: null });
  assert.ok(!JSON.stringify(page).includes("Example"));
});

test("while the phone's frame is fresh the page is held until two minutes after it came, and never in guest mode or without a frame", () => {
  assert.equal(heldAfterQuietMs, pageShownMs);
  assert.equal(circuitHeldUntil(circuitPage(open, frame, false, 1500), 1_000_000), 1_000_000 - 1500 + pageShownMs);
  assert.equal(circuitHeldUntil(circuitPage(open, { ...frame, running: false }, false, 0), 5000), 5000 + pageShownMs, "a paused circuit being edited is held too");
  assert.equal(circuitHeldUntil(circuitPage(open, null, false, 1500), 5000), null);
  assert.equal(circuitHeldUntil(circuitPage(open, frame, true, 1500), 5000), null);
  assert.equal(circuitHeldUntil(circuitPage(null, frame, false, 1500), 5000), null);
});

test("a controller's press, which gives the page two more minutes, doesn't stop a running circuit holding it, and a page opened for less than that is left to go", () => {
  const asked: number[] = [];
  const deskWith = (shownMs: number) => ({ keepPage: (_id: string, _at: number, untilAt: number) => (asked.push(untilAt), true), view: () => ({ page: { id: "bench", ageMs: 40_000, shownMs } }) });
  const page = circuitPage(open, frame, false, 1000);
  keepCircuitUp(deskWith(40_000 + pageShownMs), page, 100_000);
  assert.deepEqual(asked, [99_000 + pageShownMs]);
  keepCircuitUp(deskWith(60_000), page, 100_000);
  assert.equal(asked.length, 1);
});

test("keeping the page up asks the desk to hold only the circuit page, and hands the page on unchanged", () => {
  const asked: [string, number, number][] = [];
  const desk = { keepPage: (id: string, at: number, untilAt: number) => (asked.push([id, at, untilAt]), true) };
  const page = circuitPage(open, frame, false, 1000);
  assert.equal(keepCircuitUp(desk, page, 50_000), page);
  assert.equal(keepCircuitUp(desk, circuitPage(open, null, false), 60_000).frame, null);
  assert.deepEqual(asked, [["circuit", 50_000, 49_000 + pageShownMs]]);
  assert.equal(keepCircuitUp({}, page, 50_000), page, "a desk that can't hold pages is left alone");
});

test("a page opened for a set time is never held past it; one opened without a time is held, and held again on each read", () => {
  const plain = createJarvisDesk();
  plain.openPage("circuit", "words", 0);
  keepCircuitUp(plain, circuitPage(open, frame, false, 0), 100_000);
  assert.equal(plain.view(100_000).page?.shownMs, 100_000 + pageShownMs);
  keepCircuitUp(plain, circuitPage(open, frame, false, 0), 200_000);
  assert.equal(plain.view(200_000).page?.shownMs, 200_000 + pageShownMs, "its own earlier hold doesn't make it look like a set time");
  assert.equal(plain.view(200_000 + pageShownMs - 1).page?.id, "bench");
  const timed = createJarvisDesk();
  timed.openPage("circuit", "words", 0, 10_000);
  keepCircuitUp(timed, circuitPage(open, frame, false, 0), 5_000);
  assert.equal(timed.view(5_000).page?.shownMs, 10_000);
  assert.equal(timed.view(10_000).page, null, "\"show it for 10 seconds\" closes at 10 seconds while frames still come");
  timed.openPage("circuit", "words", 20_000);
  keepCircuitUp(timed, circuitPage(open, frame, false, 0), 30_000);
  assert.equal(timed.view(30_000).page?.shownMs, 10_000 + pageShownMs, "the next opening without a time is held again");
  const other = createJarvisDesk();
  other.openPage("server", "words", 0);
  keepCircuitUp(other, circuitPage(open, frame, false, 0), 1_000);
  assert.equal(other.view(1_000).page?.shownMs, undefined, "another page is left alone");
});

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123" };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
const wall = { cookie: `wall_token=${fewest.WALL_TOKEN}` };

async function appWith(more: Record<string, string> = {}, wallNow?: () => number) {
  const dir = await mkdtemp(join(tmpdir(), "wall-circuit-"));
  const config = readConfig({ ...fewest, ...more });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date("2026-12-16T12:00:00.000Z"));
  return buildApp({ logger: false, config, circuitsFile: join(dir, "circuits.json"), modes, ...(wallNow === undefined ? {} : { wallNow }) });
}

test("in the whole app the page has no switch of its own: with the wall's Preact pages on it is listed with its words, opens, and gives the wall the open circuit and the phone's frame without the code", async () => {
  const app = await appWith();
  const listed = (await app.inject({ url: "/wall/pages", headers: hub })).json().pages.find((page: { id: string }) => page.id === "bench").tabs.find((tab: { id: string }) => tab.id === "circuit");
  assert.deepEqual([listed?.title, listed?.say], ["Your circuit", ["show me my circuit", "show me the circuit", "put my circuit on the wall"]]);
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "circuit", by: "words" } })).statusCode, 200);
  assert.deepEqual((await app.inject({ url: "/wall/pages/circuit", headers: wall })).json().details, { kind: "circuit", guest: false, name: null, circuit: null, frame: null, running: false, heard: null });
  const added = await app.inject({ method: "POST", url: "/circuits", cookies: { hub_token: fewest.API_TOKEN }, payload: { name: "Example blinker", circuit } });
  assert.equal(added.statusCode, 201, added.body);
  const id = added.json().circuit.id as string;
  assert.equal((await app.inject({ method: "PUT", url: "/circuits/open", cookies: { hub_token: fewest.API_TOKEN }, payload: { id } })).statusCode, 200);
  assert.equal((await app.inject({ method: "PUT", url: "/circuits/live", cookies: { hub_token: fewest.API_TOKEN }, payload: { ...frame, id, rev: 1 } })).statusCode, 200);
  const read = await app.inject({ url: "/wall/pages/circuit", headers: wall });
  const details = read.json().details;
  assert.deepEqual([read.statusCode, details.kind, details.guest, details.name, details.running, details.circuit.code, details.frame.id], [200, "circuit", false, "Example blinker", true, "", id]);
  assert.ok(typeof details.heard === "number" && details.heard >= 0 && details.heard < 5000);
  assert.ok(!read.body.includes("Example secret"), "the code never reaches the wall");
  assert.equal((await app.inject({ method: "POST", url: "/mode", headers: hub, payload: { mode: "guest", by: "phone" } })).json().mode, "guest");
  const guest = await app.inject({ url: "/wall/pages/circuit", headers: wall });
  assert.deepEqual(guest.json().details, { kind: "circuit", guest: true, name: null, circuit: null, frame: null, running: false, heard: null });
  assert.ok(!guest.body.includes("Example"), "nothing of the circuit reaches the wall in guest mode");
});

test("without the wall the page isn't there to list or open", async () => {
  const app = await appWith({ WALL_TOKEN: "" });
  assert.equal((await app.inject({ url: "/wall/pages", headers: hub })).statusCode, 404);
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "circuit", by: "words" } })).statusCode, 404);
});

test("in the whole app the page stays up while the phone keeps sending frames and the wall keeps reading it, closes two minutes after the phone goes quiet, and back still closes it at once", async () => {
  let shift = 0;
  const app = await appWith({}, () => Date.now() + shift);
  const id = (await app.inject({ method: "POST", url: "/circuits", cookies: { hub_token: fewest.API_TOKEN }, payload: { name: "Example blinker", circuit } })).json().circuit.id as string;
  await app.inject({ method: "PUT", url: "/circuits/open", cookies: { hub_token: fewest.API_TOKEN }, payload: { id } });
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "circuit", by: "words" } })).statusCode, 200);
  const read = async () => (await app.inject({ url: "/wall/pages/circuit", headers: wall })).statusCode;
  assert.equal(await read(), 200);
  shift = 100_000;
  assert.equal((await app.inject({ method: "PUT", url: "/circuits/live", cookies: { hub_token: fewest.API_TOKEN }, payload: { ...frame, id, rev: 1 } })).statusCode, 200);
  assert.equal(await read(), 200);
  shift = pageShownMs + 60_000;
  const view = (await app.inject({ url: "/wall/jarvis", headers: wall })).json();
  assert.equal(view.page?.id, "bench", "past the usual two minutes it's still up");
  assert.equal(view.opens, 1);
  shift = 100_000 + pageShownMs + 2_000;
  assert.equal(await read(), 404, "two minutes after the last frame the wall read, it has closed");
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "circuit", by: "words" } })).statusCode, 200);
  assert.equal((await app.inject({ method: "PUT", url: "/circuits/live", cookies: { hub_token: fewest.API_TOKEN }, payload: { ...frame, id, rev: 1 } })).statusCode, 200);
  assert.equal(await read(), 200);
  assert.equal((await app.inject({ method: "POST", url: "/wall/page/back", headers: hub, payload: { by: "words" } })).statusCode, 200);
  assert.equal(await read(), 404, "back closes it while the phone is still sending");
});

test("in the whole app a page asked for with seconds closes on time even while the phone keeps sending frames", async () => {
  let shift = 0;
  const app = await appWith({}, () => Date.now() + shift);
  const id = (await app.inject({ method: "POST", url: "/circuits", cookies: { hub_token: fewest.API_TOKEN }, payload: { name: "Example blinker", circuit } })).json().circuit.id as string;
  await app.inject({ method: "PUT", url: "/circuits/open", cookies: { hub_token: fewest.API_TOKEN }, payload: { id } });
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "circuit", by: "words", seconds: 10 } })).statusCode, 200);
  const read = async () => (await app.inject({ url: "/wall/pages/circuit", headers: wall })).statusCode;
  for (const at of [0, 4_000, 8_000]) {
    shift = at;
    assert.equal((await app.inject({ method: "PUT", url: "/circuits/live", cookies: { hub_token: fewest.API_TOKEN }, payload: { ...frame, id, rev: 1 } })).statusCode, 200);
    assert.equal(await read(), 200);
  }
  shift = 10_500;
  assert.equal((await app.inject({ method: "PUT", url: "/circuits/live", cookies: { hub_token: fewest.API_TOKEN }, payload: { ...frame, id, rev: 1 } })).statusCode, 200);
  assert.equal(await read(), 404, "closed at 10 seconds");
  assert.equal((await app.inject({ url: "/wall/jarvis", headers: wall })).json().page, null);
});
