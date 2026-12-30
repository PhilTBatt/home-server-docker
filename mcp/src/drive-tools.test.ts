import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { InMemoryTransport, LATEST_PROTOCOL_VERSION } from "@modelcontextprotocol/server";
import type { ApiGet, ApiPost } from "./api.js";
import { driveActionTools, driveReadTools, driveTold, drivesTold, getDriveModeTool, getDrivesTool, pastDrivesTold, stopDriveModeTool, whyStopped } from "./drive-tools.js";
import { buildServer } from "./tools.js";

type Reply = { id: number; result?: { tools?: Array<{ name: string; description: string }>; content?: Array<{ text: string }>; isError?: boolean } };

const look = {
  v: 1, n: 4183, on: true, want: "real",
  robot: { id: "robot-1", name: "Robot\u202e", pretend: false, there: true, ageMs: 1400, backMs: 35 },
  driver: { id: "nunchuk-1", name: "Nunchuk", kind: "nunchuk", go: true, drive: 0.62, slide: -0.2, spin: 0 },
  stopped: null, setup: { wheels: "two", top: 60, trim: [1, 2, 3], flip: [false, false, false] }, menu: false, view: "bedroom-shelf",
  cameras: [{ id: "robot", name: "Robot", kind: "phone", live: true, ageMs: 70 }, { id: "bedroom-shelf", name: "Bedroom shelf", kind: "board", live: false, ageMs: null }],
  wheels: [0.41, 0.42], at: { x: 123, y: -456, turn: 85 }, battery: null, echoes: [{ i: 51, a: -30, mm: 789, at: { x: 123, y: -456, turn: 85 }, ageMs: 120 }],
};

const past = {
  v: 1, id: "0000abcd", started: "2026-12-14T08:00:00.000Z", lengthMs: 95_900, robot: "Robot\u202e", pretend: false, wheels: "two", top: 60, why: "asked",
  measured: { heldMs: 86_100, movingMs: 82_050, reportsASecond: 20, back: { usual: 50, worst: 90, count: 1918 }, gapMs: 70, lost: 0, picturesASecond: null, sight: null, lateMs: 0, nearestMm: 127, nearStops: 7, echoesHeard: 0.71, starting: null, stopping: null, batteryLeast: null },
  guessed: { distanceMm: 9709, topMmS: 199, meanMmS: 118, turned: 1677 }, wall: { share: 0.979, runs: 6 },
  rows: [[0, 123, 456]], places: "bedroom",
};

async function served(actions: boolean, only?: readonly string[]) {
  const calls: string[] = [];
  const get: ApiGet = async (path) => {
    calls.push(`GET ${path}`);
    return path === "/drive/logs" ? { logs: [past] } : look;
  };
  const post: ApiPost = async (path, body) => {
    calls.push(`POST ${path} ${JSON.stringify(body)}`);
    return { on: false };
  };
  const [client, serverSide] = InMemoryTransport.createLinkedPair();
  const waiting = new Map<number, (reply: Reply) => void>();
  client.onmessage = (message) => waiting.get((message as Reply).id)?.(message as Reply);
  await buildServer(get, post, actions, get, async () => assert.fail("nothing is deleted"), only === undefined ? {} : { only: new Set(only) }).connect(serverSide);
  await client.start();
  let nextId = 1;
  const request = (method: string, params: Record<string, unknown> = {}) => {
    const id = nextId++;
    return new Promise<Reply>((resolve) => {
      waiting.set(id, resolve);
      void client.send({ jsonrpc: "2.0", id, method, params });
    });
  };
  await request("initialize", { protocolVersion: LATEST_PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: "test", version: "1.0.0" } });
  await client.send({ jsonrpc: "2.0", method: "notifications/initialized" });
  const tools = (await request("tools/list")).result?.tools ?? [];
  return { calls, names: tools.map((tool) => tool.name), call: async (name: string) => (await request("tools/call", { name, arguments: {} })).result?.content?.[0].text ?? "" };
}

test("what's told is whether it's on, who's driving and why it's still, and never a place, a stick, what was heard or a camera's name", async () => {
  const { call, calls } = await served(false);
  const text = await call("get_drive_mode");
  assert.deepEqual(JSON.parse(text), {
    on: true, want: "real", robot: { name: "Robot", pretend: false, there: true, heardSecondsAgo: 1 }, driver: { name: "Nunchuk", kind: "nunchuk", holding: true },
    stopped: null, why: null, menu: false, cameras: { ready: 2, sending: 1 }, wheels: "two", top: 60,
  });
  assert.doesNotMatch(text, /123|456|789|0\.62|shelf/i);
  assert.deepEqual(calls, ["GET /drive"]);
});

test("when it's Jarvis driving himself that's said, not a controller called Jarvis, and nothing he's looking at or means to do comes with it", () => {
  const himself = { ...look, driver: { id: "jarvis", name: "Jarvis", kind: "controller", go: true, drive: 0.4, slide: 0, spin: 0 }, plan: { say: "a chair", saw: "a sofa" }, picture: 7 };
  assert.deepEqual((driveTold(himself) as { driver: object }).driver, { name: "Jarvis", kind: "Jarvis himself", holding: true });
  assert.doesNotMatch(JSON.stringify(driveTold(himself)), /chair|sofa|picture|saw|plan/);
  assert.deepEqual((driveTold({ ...look, driver: { ...himself.driver, id: "controller-1" } }) as { driver: object }).driver, { name: "Jarvis", kind: "controller", holding: true });
  assert.match(getDriveModeTool.description, /"Jarvis himself"/);
});

test("each reason for standing still is said in words, an empty look says so plainly, and an odd answer is a problem and not a guess", () => {
  for (const [stopped, why] of Object.entries(whyStopped)) assert.deepEqual([(driveTold({ ...look, stopped }) as { why: string }).why, (driveTold({ ...look, stopped }) as { stopped: string }).stopped], [why, stopped]);
  assert.deepEqual(Object.keys(whyStopped), ["off", "no-robot", "quiet", "near", "tipped", "low", "menu", "let-go"]);
  assert.deepEqual(driveTold({ on: false, want: "real", robot: null, driver: null, stopped: "off", setup: {}, menu: false, cameras: [] }), { on: false, want: "real", robot: null, driver: null, stopped: "off", why: "drive mode is off", menu: false, cameras: { ready: 0, sending: 0 }, wheels: null, top: null });
  for (const odd of [null, "on", [], {}, { on: "yes" }]) assert.deepEqual(driveTold(odd), { problem: "the hub's answer about drive mode couldn't be read" });
});

test("Claude Code can stop it and nothing it has starts it, drives it or sees through it", async () => {
  const acting = await served(true);
  assert.deepEqual(acting.names.filter((name) => /drive/.test(name)).sort(), [...driveReadTools, ...driveActionTools].sort());
  assert.equal(await acting.call("stop_drive_mode"), '{"on":false}');
  assert.deepEqual(acting.calls, ["POST /drive/stop {}"]);
  const reading = await served(false);
  assert.deepEqual(reading.names.filter((name) => /drive/.test(name)), driveReadTools);
  const source = ["tools.ts", "drive-tools.ts", "robots-tools.ts"].map((name) => readFileSync(new URL(`../src/${name}`, import.meta.url), "utf8")).join("\n");
  assert.deepEqual([...new Set([...source.matchAll(/["'`](\/drive[^"'`]*)["'`]/g)].map((one) => one[1]))].sort(), ["/drive", "/drive/logs", "/drive/stop"]);
  const all = readdirSync(new URL("../src/", import.meta.url)).filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts")).map((name) => readFileSync(new URL(`../src/${name}`, import.meta.url), "utf8")).join("\n");
  assert.deepEqual([...new Set([...all.matchAll(/["'`](\/drive[^"'`]*)["'`]/g)].map((one) => one[1]))].sort(), ["/drive", "/drive/logs", "/drive/stop"]);
  assert.doesNotMatch(all, /\/himself|x-jarvis/i, "Jarvis's own way to drive is his alone");
  assert.deepEqual(acting.names.filter((name) => /himself/.test(name)), []);
  for (const { description } of [getDriveModeTool, stopDriveModeTool]) assert.ok(description.length < 1500);
  assert.ok(getDrivesTool.description.length < 2100);
});

test("past drives are told as numbers, with what was only counted kept apart, and never an id, a route or anything else the hub adds", async () => {
  const { call, calls } = await served(false);
  const text = await call("get_drives");
  assert.deepEqual(JSON.parse(text), {
    kept: 1,
    drives: [{
      started: past.started, seconds: 96, robot: "Robot", pretend: false, wheels: "two", top: 60, why: "asked",
      measured: { ...past.measured, back: { usual: 50, worst: 90 }, himselfMs: 0 }, workedOut: past.guessed, wallCheck: { share: 0.979, runs: 6 },
    }],
  });
  assert.doesNotMatch(text, /0000abcd|456|bedroom/);
  assert.deepEqual(calls, ["GET /drive/logs"]);
});

test("past drives: how much of one was Jarvis is told, and an odd answer about it is nought", async () => {
  const his = (himselfMs?: unknown) => (pastDrivesTold({ logs: [{ ...past, measured: { ...past.measured, ...(himselfMs === undefined ? {} : { himselfMs }) } }] }) as { drives: Array<{ measured: { himselfMs: number } }> }).drives[0].measured.himselfMs;
  assert.deepEqual([his(4000), his(), his("all")], [4000, 0, 0]);
  assert.match(getDrivesTool.description, /himselfMs/);
});

test("past drives: only the newest are told with how many there are, one with no wall run says so, and an odd answer is a problem", () => {
  const told = pastDrivesTold({ logs: Array.from({ length: 30 }, (_, n) => ({ ...past, top: n, wall: null })) }) as { kept: number; drives: Array<{ top: number; wallCheck: unknown }> };
  assert.deepEqual([told.kept, told.drives.length, told.drives[0].top, told.drives[0].wallCheck], [30, drivesTold, 0, null]);
  assert.deepEqual(pastDrivesTold({ logs: [] }), { kept: 0, drives: [] });
  const odd = pastDrivesTold({ logs: [{ measured: { gapMs: "4", back: { usual: "fast" } } }] }) as { drives: Array<{ measured: Record<string, unknown> }> };
  assert.deepEqual([odd.drives[0].measured.gapMs, odd.drives[0].measured.back, odd.drives[0].measured.lost], [null, { usual: null, worst: null }, null]);
  for (const wrong of [null, "on", [], {}, { logs: "none" }]) assert.deepEqual(pastDrivesTold(wrong), { problem: "the hub's answer about past drives couldn't be read" });
});

test("Jarvis's copy has the read and not the stop, which he does by his own words", async () => {
  const { names } = await served(true, ["get_drive_mode"]);
  assert.deepEqual(names, ["get_drive_mode"]);
});
