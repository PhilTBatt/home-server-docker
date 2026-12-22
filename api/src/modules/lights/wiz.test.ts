import assert from "node:assert/strict";
import { createSocket } from "node:dgram";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { bulbOnUdp, pretendBulb, pretendWiz } from "./stand-in.js";
import { createWizBulb, createWizSocket, mostReplyBytes, pilotFor, readPilot, readTries, readWizReply, setTries, wizPort } from "./wiz.js";

async function freePort(): Promise<number> {
  const socket = createSocket("udp4");
  await new Promise<void>((done) => socket.bind(0, "127.0.0.1", done));
  const { port } = socket.address();
  await new Promise<void>((done) => socket.close(() => done()));
  return port;
}

test("a WiZ bulb listens on UDP port 38899 and the hub never asks for a broadcast", async () => {
  assert.equal(wizPort, 38899);
  const source = await readFile(new URL("./wiz.js", import.meta.url), "utf8");
  assert.doesNotMatch(source, /setBroadcast|255\.255|registration|addMembership/);
});

test("over real UDP on loopback a bulb is read, switched, dimmed, warmed and coloured", async () => {
  const port = await freePort();
  const stand = await bulbOnUdp("127.0.0.1", port);
  const socket = createWizSocket({ hosts: ["127.0.0.1"], port, waitMs: 300, gapMs: 0 });
  try {
    const bulb = createWizBulb("127.0.0.1", socket.ask);
    assert.equal(bulb.kind, "bulb");
    assert.deepEqual(await bulb.read(), { on: false, brightness: 100, warmth: 100, colour: null });
    assert.equal(await bulb.set({ on: true }), true);
    assert.equal(await bulb.set({ brightness: 30 }), true);
    assert.deepEqual(await bulb.read(), { on: true, brightness: 30, warmth: 100, colour: null });
    assert.equal(await bulb.set({ warmth: 0 }), true);
    assert.deepEqual(stand.bulb.pilot, { state: true, dimming: 30, temp: 6500 });
    assert.equal(await bulb.set({ colour: "blue" }), true);
    assert.deepEqual(await bulb.read(), { on: true, brightness: 30, warmth: null, colour: "blue" });
    assert.equal(await bulb.set({ brightness: 3 }), true);
    assert.equal(stand.bulb.pilot.dimming, 10, "a bulb never goes below 10");
    assert.equal(await bulb.set({ on: false }), true);
    assert.equal(stand.bulb.pilot.state, false);
    assert.deepEqual([...new Set(stand.bulb.asked)].sort(), ["getPilot", "setPilot"], "only those two methods are ever sent");
  } finally {
    socket.close();
    await stand.close();
  }
});

test("a bulb that doesn't answer is asked a few times and then isn't answering, never an error", async () => {
  const port = await freePort();
  const stand = await bulbOnUdp("127.0.0.1", port);
  stand.quiet(true);
  const socket = createWizSocket({ hosts: ["127.0.0.1"], port, waitMs: 40, gapMs: 0 });
  try {
    const bulb = createWizBulb("127.0.0.1", socket.ask);
    assert.equal(await bulb.read(), null);
    assert.equal(stand.heard.length, readTries);
    assert.equal(await bulb.set({ on: true }), false);
    assert.equal(stand.heard.length, readTries + setTries);
    stand.quiet(false);
    assert.notEqual(await bulb.read(), null, "it's back once the wall switch is on");
  } finally {
    socket.close();
    await stand.close();
  }
});

test("the socket only ever sends to the bulbs it was given", async () => {
  const port = await freePort();
  const stand = await bulbOnUdp("127.0.0.1", port);
  const socket = createWizSocket({ hosts: ["127.0.0.2"], port, waitMs: 40, gapMs: 0 });
  try {
    assert.equal(await socket.ask("127.0.0.1", { method: "getPilot", params: {} }), null);
    assert.equal(await socket.ask("255.255.255.255", { method: "getPilot", params: {} }), null);
    assert.equal(stand.heard.length, 0);
  } finally {
    socket.close();
    await stand.close();
  }
});

test("a reply that's too big, isn't JSON, names another method or comes from another port is dropped", async () => {
  const port = await freePort();
  for (const reply of [() => Buffer.from(JSON.stringify({ method: "getPilot", result: { state: true, pad: "x".repeat(mostReplyBytes) } })), () => Buffer.from("not json"), () => Buffer.from(JSON.stringify({ method: "syncPilot", result: { state: true } })), () => Buffer.from(JSON.stringify(["getPilot"])), () => Buffer.from([0xff, 0xfe, 0x7b])]) {
    const stand = await bulbOnUdp("127.0.0.1", port, pretendBulb(), reply);
    const socket = createWizSocket({ hosts: ["127.0.0.1"], port, waitMs: 40, gapMs: 0 });
    try {
      assert.equal(await socket.ask("127.0.0.1", { method: "getPilot", params: {} }), null);
    } finally {
      socket.close();
      await stand.close();
    }
  }
  const other = createSocket("udp4");
  const listener = createSocket("udp4");
  await new Promise<void>((done) => listener.bind(port, "127.0.0.1", done));
  listener.on("message", (_, from) => other.send(Buffer.from(JSON.stringify({ method: "getPilot", result: { state: true, dimming: 50 } })), from.port, from.address));
  const socket = createWizSocket({ hosts: ["127.0.0.1"], port, waitMs: 60, gapMs: 0 });
  try {
    assert.equal(await socket.ask("127.0.0.1", { method: "getPilot", params: {} }), null, "an answer from a port that isn't the bulb's is ignored");
  } finally {
    socket.close();
    await new Promise<void>((done) => listener.close(() => done()));
    await new Promise<void>((done) => other.close(() => done()));
  }
});

test("a bulb's answer is read strictly", () => {
  const good = (result: Record<string, unknown>) => readPilot({ method: "getPilot", result });
  assert.deepEqual(good({ state: true, dimming: 47, temp: 2700 }), { on: true, brightness: 47, warmth: 100, colour: null });
  assert.deepEqual(good({ state: true, dimming: 47, temp: 4600 }), { on: true, brightness: 47, warmth: 50, colour: null });
  assert.deepEqual(good({ state: false, dimming: 100, r: 40, g: 90, b: 255, c: 0, w: 0 }), { on: false, brightness: 100, warmth: null, colour: "blue" });
  assert.deepEqual(good({ state: true, dimming: 20, r: 1, g: 2, b: 3 }), { on: true, brightness: 20, warmth: null, colour: "other" });
  assert.deepEqual(good({ state: true, sceneId: 4, dimming: 20 }), { on: true, brightness: 20, warmth: null, colour: null });
  for (const bad of [{ state: "on" }, { dimming: 50 }, { state: true, dimming: 101 }, { state: true, dimming: "50" }, { state: true, temp: 99_999 }, { state: true, r: 256, g: 0, b: 0 }, { state: true, r: "255" }]) assert.equal(good(bad), null, JSON.stringify(bad));
  assert.equal(readPilot(null), null);
  assert.equal(readPilot({ method: "getPilot", error: { code: -32601 } }), null);
  assert.equal(readWizReply(new Uint8Array(0), "getPilot"), null);
});

test("a change becomes one setPilot: colour and white are separate modes, and anything but off switches the bulb on", () => {
  assert.deepEqual(pilotFor({ on: false }), { state: false });
  assert.deepEqual(pilotFor({ brightness: 40 }), { dimming: 40, state: true });
  assert.deepEqual(pilotFor({ warmth: 100 }), { temp: 2700, state: true });
  assert.deepEqual(pilotFor({ warmth: 0, brightness: 100 }), { dimming: 100, temp: 6500, state: true });
  assert.deepEqual(pilotFor({ colour: "red" }), { r: 255, g: 40, b: 30, state: true });
  assert.deepEqual(pilotFor({}), {});
});

test("the pretend bulb refuses what a real one refuses", () => {
  const bulb = pretendBulb();
  assert.match(bulb.answer(JSON.stringify({ method: "setPilot", params: { dimming: 5 } })) ?? "", /Invalid params/);
  assert.match(bulb.answer(JSON.stringify({ method: "setPilot", params: { temp: 3000, r: 1, g: 1, b: 1 } })) ?? "", /Invalid params/);
  assert.match(bulb.answer(JSON.stringify({ method: "reboot", params: {} })) ?? "", /Method not found/);
  assert.equal(bulb.answer("nonsense"), null);
  assert.deepEqual(bulb.pilot, { state: false, dimming: 100, temp: 2700 });
});

test("the in-process pretend bulbs answer like the UDP one, and one can be unplugged", async () => {
  const wiz = pretendWiz();
  const bulb = createWizBulb("192.168.1.51", wiz.ask);
  assert.equal(await bulb.set({ colour: "pink", brightness: 60 }), true);
  assert.deepEqual(await bulb.read(), { on: true, brightness: 60, warmth: null, colour: "pink" });
  wiz.unplug("192.168.1.51");
  assert.equal(await bulb.read(), null);
  assert.equal(await bulb.set({ on: false }), false);
});
