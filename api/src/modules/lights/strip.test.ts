import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { createLights, everyLights, lookBody, type WledBody } from "../wled/lights.js";
import { createRoom } from "./room.js";
import { createStripLight, mostStateBytes, readStripState, stateOf, stripBody } from "./strip.js";
import { palette, whiteOf } from "./palette.js";

type Pretend = { url: string; got: WledBody[]; reads: number; state: Record<string, unknown>; server: Server; answer: { status: number; text: string | null } };

export async function pretendStrip(): Promise<Pretend> {
  const pretend: Pretend = { url: "", got: [], reads: 0, state: { on: true, bri: 128, seg: [{ id: 0, col: [[95, 212, 244], [0, 0, 0], [0, 0, 0]], fx: 0 }] }, server: createServer(), answer: { status: 200, text: null } };
  pretend.server.on("request", (request, response) => {
    const parts: Buffer[] = [];
    request.on("data", (part: Buffer) => parts.push(part));
    request.on("end", () => {
      if (request.method === "POST") {
        const body = JSON.parse(Buffer.concat(parts).toString("utf8")) as WledBody;
        pretend.got.push(body);
        pretend.state = { ...pretend.state, on: body.on, ...(body.bri === undefined ? {} : { bri: body.bri }), ...(body.seg === undefined ? {} : { seg: [{ id: 0, col: [body.seg[0].col[0], [0, 0, 0], [0, 0, 0]], fx: body.seg[0].fx }] }) };
      } else pretend.reads++;
      response.writeHead(pretend.answer.status, { "content-type": "application/json" });
      response.end(request.method === "POST" ? '{"success":true}' : (pretend.answer.text ?? JSON.stringify(pretend.state)));
    });
  });
  await new Promise<void>((resolve) => pretend.server.listen(0, "127.0.0.1", resolve));
  pretend.url = `http://127.0.0.1:${(pretend.server.address() as AddressInfo).port}`;
  return pretend;
}

test("a strip's state is read strictly: on, brightness and its first colour, nothing else", () => {
  assert.deepEqual(readStripState({ on: true, bri: 128, seg: [{ col: [[255, 40, 30, 0], [0, 0, 0]] }], name: "ignored" }), { on: true, bri: 128, colour: [255, 40, 30] });
  for (const bad of [null, [], { on: 1, bri: 1, seg: [] }, { on: true, bri: 256, seg: [{ col: [[1, 2, 3]] }] }, { on: true, bri: 1, seg: [] }, { on: true, bri: 1, seg: [{ col: [[1, 2]] }] }, { on: true, bri: 1, seg: [{ col: [["1", 2, 3]] }] }, { on: true, bri: 1, seg: [{ col: "red" }] }]) assert.equal(readStripState(bad), null, JSON.stringify(bad));
  assert.deepEqual(stateOf({ on: true, bri: 255, colour: palette.blue }), { on: true, brightness: 100, warmth: null, colour: "blue" });
  assert.deepEqual(stateOf({ on: true, bri: 2, colour: whiteOf(70) }), { on: true, brightness: 1, warmth: 70, colour: null });
  assert.deepEqual(stateOf({ on: false, bri: 128, colour: [95, 212, 244] }), { on: false, brightness: 50, warmth: null, colour: "other" });
});

test("a change keeps what it doesn't name, and anything but off switches the strip on", () => {
  const base = { on: false, bri: 128, colour: palette.blue };
  assert.deepEqual(stripBody(base, { brightness: 30 }), { on: true, bri: 77, tt: 4, seg: [{ id: 0, col: [palette.blue], fx: 0 }] });
  assert.deepEqual(stripBody(base, { on: true }), { on: true, bri: 128, tt: 4, seg: [{ id: 0, col: [palette.blue], fx: 0 }] });
  assert.deepEqual(stripBody({ ...base, on: true }, { on: false }).on, false);
  assert.deepEqual(stripBody(base, { warmth: 100 }).seg?.[0].col, [whiteOf(100)]);
  assert.deepEqual(stripBody(base, { colour: "red" }).seg?.[0].col, [palette.red]);
});

test("a strip is read and set through the room, and a set keeps the colour WLED says it has", async () => {
  const strip = await pretendStrip();
  try {
    const lights = createLights({ url: strip.url });
    const light = createStripLight({ url: strip.url, lights });
    assert.deepEqual(await light.read(), { on: true, brightness: 50, warmth: null, colour: "other" });
    assert.equal(await light.set({ brightness: 20 }), true);
    assert.deepEqual(strip.got.at(-1), { on: true, bri: 51, tt: 4, seg: [{ id: 0, col: [[95, 212, 244]], fx: 0 }] });
    assert.equal(await light.set({ colour: "purple" }), true);
    assert.deepEqual(strip.got.at(-1), { on: true, bri: 51, tt: 4, seg: [{ id: 0, col: [palette.purple], fx: 0 }] });
    assert.deepEqual(await light.read(), { on: true, brightness: 20, warmth: null, colour: "purple" });
    strip.answer.text = "x".repeat(mostStateBytes + 1);
    assert.equal(await light.read(), null, "a reply that's too big isn't read");
    strip.answer.text = "{";
    assert.equal(await light.read(), null);
    strip.answer = { status: 500, text: null };
    assert.equal(await light.read(), null);
  } finally {
    strip.server.close();
  }
});

test("the hold: a setting by hand outlasts the same mode being sent again and a flash, and ends when the mode really changes", async () => {
  const strip = await pretendStrip();
  try {
    const lights = createLights({ url: strip.url, flashMs: 5 });
    const light = createStripLight({ url: strip.url, lights });
    lights.mode("normal");
    await lights.settled();
    assert.deepEqual(strip.got, [lookBody("normal")]);
    assert.equal(lights.held(), false);
    await light.set({ colour: "red", brightness: 100 });
    const held = { on: true, bri: 255, tt: 4, seg: [{ id: 0, col: [palette.red], fx: 0 }] };
    assert.deepEqual([strip.got.at(-1), lights.held()], [held, true]);
    lights.mode("normal");
    lights.heard("mode.switched", { to: "normal" });
    await lights.settled();
    assert.equal(strip.got.length, 2, "the same mode again sends nothing");
    assert.equal(lights.flash("needs", true), true);
    await lights.settled();
    await new Promise((resolve) => setTimeout(resolve, 30));
    await lights.settled();
    assert.deepEqual(strip.got.at(-1), { ...held, tt: 0 }, "after a flash it goes back to what was set by hand");
    lights.heard("mode.switched", { to: "gaming" });
    await lights.settled();
    assert.deepEqual([strip.got.at(-1), lights.held()], [lookBody("gaming"), false]);
    await light.set({ on: false });
    lights.party(true);
    await lights.settled();
    assert.equal(lights.held(), false, "starting a party ends the hold too");
  } finally {
    strip.server.close();
  }
});

test("a change made while the strip is flashing starts from its own colour and brightness, never the flash's", async () => {
  const strip = await pretendStrip();
  const lights = createLights({ url: strip.url, later: () => () => {} });
  try {
    const light = createStripLight({ url: strip.url, lights });
    lights.mode("normal");
    lights.flash("needs", true);
    await lights.settled();
    assert.equal((strip.state.seg as { fx: number }[])[0].fx, 1, "it's flashing");
    assert.deepEqual(await light.read(), { on: true, brightness: 50, warmth: null, colour: "other" });
    assert.equal(await light.set({ on: false }), true);
    assert.equal(await light.set({ on: true }), true);
    assert.deepEqual(strip.got.at(-1), { ...lookBody("normal"), tt: 4 }, "switched off in a flash and on again, it's as it was");
  } finally {
    lights.stop();
    strip.server.close();
  }
});

test("every strip gets the mode colours, flashes and party look unchanged, and a strip that's unplugged doesn't stop the others", async () => {
  const one = await pretendStrip();
  const two = await pretendStrip();
  try {
    const all = everyLights([createLights({ url: one.url }), createLights({ url: two.url }), createLights({ url: "http://127.0.0.1:9", waitMs: 200 })]);
    all.mode("coding");
    await all.settled();
    assert.deepEqual([one.got, two.got], [[lookBody("coding")], [lookBody("coding")]]);
    assert.equal(all.flash("timer", true), true);
    all.party(true);
    await all.settled();
    assert.deepEqual(one.got.at(-1), two.got.at(-1));
    assert.equal(one.got.at(-1)?.seg?.[0].fx, 9);
    all.stop();
  } finally {
    one.server.close();
    two.server.close();
  }
});

test("the room treats bulbs and strips alike: names, groups, and a light that doesn't answer", async () => {
  const strip = await pretendStrip();
  try {
    const { pretendWiz } = await import("./stand-in.js");
    const { createWizBulb } = await import("./wiz.js");
    const wiz = pretendWiz();
    const lights = createLights({ url: strip.url });
    const seen: string[] = [];
    const room = createRoom([
      { id: "big-light", name: "big light", role: "ceiling", adapter: createWizBulb("192.168.1.50", wiz.ask) },
      { id: "desk", name: "desk", role: "lamp", adapter: createWizBulb("192.168.1.51", wiz.ask) },
      { id: "strip", name: "strip", role: "strip", adapter: createStripLight({ url: strip.url, lights }) },
    ]);
    room.watch((by, ids) => seen.push(`${by}:${ids.join(",")}`));
    assert.deepEqual(room.groups(), ["all", "lamps", "strips", "ceiling"]);
    const ids = (words: string) => room.find(words)?.map((light) => light.id) ?? null;
    assert.deepEqual([ids("the lights"), ids("All the lights"), ids("everything"), ids("lamp"), ids("the desk lamp"), ids("desk"), ids("ceiling light"), ids("the big light"), ids("led strip"), ids("strip"), ids("the fridge"), ids("")], [["big-light", "desk", "strip"], ["big-light", "desk", "strip"], ["big-light", "desk", "strip"], ["desk"], ["desk"], ["desk"], ["big-light"], ["big-light"], ["strip"], ["strip"], null, null]);
    wiz.unplug("192.168.1.51");
    assert.deepEqual(await room.set(room.lights(), { on: true, warmth: 80 }), { changed: ["big light", "strip"], silent: ["desk"] });
    assert.deepEqual(seen, ["hand:big-light,strip"]);
    assert.deepEqual((await room.list()).map((light) => [light.id, light.kind, light.answering, light.on, light.warmth]), [["big-light", "bulb", true, true, 80], ["desk", "bulb", false, null, null], ["strip", "strip", true, true, 80]]);
    await room.set(room.lights(), {}, "fade");
    assert.equal(seen.length, 1, "an empty change sends nothing");
  } finally {
    strip.server.close();
  }
});
