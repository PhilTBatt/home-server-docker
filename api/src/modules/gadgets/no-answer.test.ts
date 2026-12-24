import assert from "node:assert/strict";
import { test } from "node:test";
import { readConfig } from "../../config.js";
import { roomParts } from "../lights/setup.js";
import { pretendWiz } from "../lights/stand-in.js";
import { noLightAnswers } from "./house-moves.js";
import { fewest, gadgetsApp, jarvis, overHttps, page, phone } from "./test-app.js";

const bulb = { ceiling: "192.168.1.50", desk: "192.168.1.51" };

async function deskPad(settings: Record<string, string> = { LIGHTS_BULBS: `ceiling:big light@${bulb.ceiling},desk@${bulb.desk}` }) {
  const wiz = pretendWiz();
  const lit = { LIGHTS: "on", ...settings };
  const { app, gadgets } = await gadgetsApp({ PICO_GADGETS: "on", ...lit }, { room: roomParts(readConfig({ ...fewest, ...lit }), { wiz: wiz.ask }).room });
  const pad = await gadgets.add({ name: "Desk pad", kind: "shortcuts" }, new Date());
  assert.ok(typeof pad === "object");
  let n = 0;
  const send = async (button: string, action = "down", extra: object = {}) => (await app.inject({ method: "POST", url: "/gadgets/presses", headers: overHttps(pad.token), payload: { boot: "bootbootboot", n: ++n, ago: 5, button, action, ...extra } })).json();
  const set = async (button: string, to: object) => assert.equal((await app.inject({ method: "PUT", url: `/gadgets/${pad.gadget.id}/buttons/${button}`, cookies: phone, headers: page, payload: to })).statusCode, 200, button);
  const voice = async (url: string, payload: object = {}) => (await app.inject({ method: "POST", url, headers: jarvis, payload })).json();
  return { app, wiz, send, set, voice };
}

test("with every light unplugged, a button, a scene and the dial each say no light answered, and with one left they say it worked", async () => {
  const { app, wiz, send, set, voice } = await deskPad();
  await set("key-1", { press: { move: "lights-on" } });
  await set("key-2", { press: { move: "lights-off" } });
  await set("key-3", { press: { move: "lights-dim", with: 40 } });
  await set("key-4", { press: { move: "scene", with: "film" } });
  wiz.unplug(bulb.ceiling);
  assert.equal((await send("key-1")).ok, true, "one of the two still answers");
  wiz.unplug(bulb.desk);
  assert.deepEqual(await voice("/lights/set", { target: "all", on: true }), { changed: [], silent: ["big light", "desk"] }, "what the voice goes by when it says they aren't answering");
  for (const [button, did] of [["key-1", "lights-on"], ["key-2", "lights-off"], ["key-3", "lights-dim"], ["dial-1", "lights-switch"]] as const) {
    const pressed = await send(button);
    assert.deepEqual([pressed.ok, pressed.why, pressed.said, pressed.did], [false, "nothing there", "The lights aren't answering", did], button);
  }
  for (const steps of [1, -1]) {
    const turned = await send("dial-1", "turn", { steps });
    assert.deepEqual([turned.ok, turned.why, turned.said, turned.level], [false, "nothing there", noLightAnswers.said, undefined], `turned ${steps}`);
  }
  const scene = await send("key-4");
  const spoken = await voice("/scenes/film/set");
  assert.equal(spoken.parts.lights.done, false);
  assert.deepEqual([scene.ok, scene.why, scene.said], [false, "nothing there", spoken.said], "in the words he'd say it in");
  await app.close();
});

test("the dial turned down with the lights off leaves them off and says so, and turned up it brings them on low", async () => {
  const { app, wiz, send, voice } = await deskPad();
  await voice("/lights/set", { target: "all", on: false });
  const off = structuredClone(wiz.bulbs.get(bulb.desk)?.pilot);
  assert.equal(off?.state, false);
  for (const steps of [-1, -3, -20]) {
    const turned = await send("dial-1", "turn", { steps });
    assert.deepEqual([turned.ok, turned.did, turned.said, turned.level], [true, "lights-dim", "Lights off", 0], `turned ${steps}`);
  }
  assert.deepEqual(wiz.bulbs.get(bulb.desk)?.pilot, off, "nothing was sent to them");
  const up = await send("dial-1", "turn", { steps: 1 });
  assert.deepEqual([up.ok, up.said, up.level, wiz.bulbs.get(bulb.desk)?.pilot.state], [true, "Lights 5%", 5, true]);
  const down = await send("dial-1", "turn", { steps: -1 });
  assert.deepEqual([down.ok, down.said, down.level], [true, "Lights 1%", 1], "from a low light it still stops at the least, never off");
  await app.close();
  const none = await deskPad({});
  const turned = await none.send("dial-1", "turn", { steps: -1 });
  assert.deepEqual([turned.ok, turned.said], [false, "No lights are set up yet"], "with no light at all it says that, not off");
  await none.app.close();
});
