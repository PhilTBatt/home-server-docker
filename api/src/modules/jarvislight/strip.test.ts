import assert from "node:assert/strict";
import { test } from "node:test";
import { roomParts } from "../lights/setup.js";
import { createStripLight } from "../lights/strip.js";
import { stateTable } from "../wall/glow.js";
import { createJarvisDesk } from "../wall/jarvis.js";
import { backMostTries, blinkEffect, createStrip, flashBody, lightsDesk, lookBody, looks, partyBody, rainbowEffect, solidEffect, type Later } from "../wled/lights.js";
import { createJarvisLights, jarvisLightDesk, type JarvisLook } from "./light.js";
import { aFlash, backBody, breatheEffect, breathMs, createStripShow, dimBri, jarvisBlue, lookStillOurs, mostSegments, mostStateBytes, readBefore, quickBeatSx, showBody, showBri, slowBreathSx, stateEffects, staysOut, stillOurs } from "./strip.js";
import { pretendStrip, recordedState, type StripState } from "./stand-in.js";

const url = "http://192.168.1.40";
const listening: JarvisLook = { state: "listening", dim: false };
const thinking: JarvisLook = { state: "thinking", dim: false };
const speaking: JarvisLook = { state: "speaking", dim: false };
const own: StripState = { ...recordedState, bri: 77, seg: [{ ...recordedState.seg[0], col: [[255, 40, 0, 12], [0, 9, 80, 0], [3, 2, 1, 0]], fx: 38, sx: 17, ix: 99, pal: 5 }] };

function manualLater() {
  const waiting: { run: () => void; ms: number; live: boolean }[] = [];
  const later: Later = (run, ms) => {
    const one = { run, ms, live: true };
    waiting.push(one);
    return () => {
      one.live = false;
    };
  };
  const fire = () => {
    for (const one of waiting.splice(0)) if (one.live) one.run();
  };
  return { later, waiting, fire, live: () => waiting.filter((one) => one.live) };
}

function kit(first: StripState = recordedState) {
  const strip = pretendStrip(first);
  const flashes = manualLater();
  const retries = manualLater();
  const parts = createStrip({ url, fetcher: strip.fetcher, later: flashes.later, restMs: 0 });
  const show = createStripShow({ url, strip: parts, fetcher: strip.fetcher, later: retries.later });
  const to = async (look: JarvisLook | null) => {
    show.show(look);
    await show.settled();
    await parts.lights.settled();
  };
  return { strip, flashes, retries, parts, lights: parts.lights, show, to };
}

function shape(state: StripState) {
  const { on, bri, seg } = state;
  return { on, bri, col: seg[0].col, fx: seg[0].fx, sx: seg[0].sx, ix: seg[0].ix, pal: seg[0].pal };
}

test("the strip's looks are the glow's own blue: steady, a slow breath and a quicker beat, all WLED's own effects", () => {
  assert.deepEqual(jarvisBlue, [0x5f, 0xd4, 0xf4]);
  assert.deepEqual(jarvisBlue, looks.normal.colour, "the wall's blue, which is normal mode's");
  assert.equal(stateTable().colour, "#5FD4F4");
  assert.deepEqual(Object.keys(stateEffects), stateTable().states);
  assert.deepEqual(showBody(listening), { on: true, bri: showBri, tt: 4, udpn: { nn: true }, seg: [{ id: 0, col: [[95, 212, 244], [0, 0, 0], [0, 0, 0]], fx: solidEffect, sx: 0, ix: 128, pal: 0 }] });
  assert.deepEqual(showBody(thinking).seg?.[0], { id: 0, col: [[95, 212, 244], [14, 32, 37], [0, 0, 0]], fx: breatheEffect, sx: 32, ix: 128, pal: 0 });
  assert.deepEqual(showBody(speaking).seg?.[0], { id: 0, col: [[95, 212, 244], [43, 95, 110], [0, 0, 0]], fx: breatheEffect, sx: 255, ix: 128, pal: 0 });
  assert.ok(stateEffects.thinking.sx < stateEffects.speaking.sx, "thinking breathes slower than speaking beats");
  assert.equal(showBody({ state: "speaking", dim: true }).bri, dimBri);
  assert.equal(dimBri, looks.bedtime.bri);
  assert.equal(showBody(speaking, 40).bri, 40, "never brighter than what the room set");
  assert.equal(showBody(speaking, 255).bri, showBri);
  assert.equal(showBody({ state: "speaking", dim: true }, 40).bri, dimBri);
  assert.equal(showBody(speaking, 0).bri, 1);
  for (const state of stateTable().states) assert.notEqual(showBody({ state, dim: false }).seg?.[0].fx, blinkEffect, "never the flash's effect");
});

test("a strip's reply is read strictly, and a playlist is said so", () => {
  assert.deepEqual(readBefore(recordedState), { on: true, bri: 128, col: [[95, 212, 244, 0], [0, 0, 0, 0], [0, 0, 0, 0]], fx: 0, sx: 128, ix: 128, pal: 0 });
  assert.deepEqual(readBefore({ on: false, bri: 9, seg: [{ col: [[1, 2, 3]], fx: 2, sx: 3, ix: 4, pal: 5 }] }), { on: false, bri: 9, col: [[1, 2, 3]], fx: 2, sx: 3, ix: 4, pal: 5 });
  assert.equal(readBefore({ ...recordedState, pl: 3 }), "playlist");
  const seg = recordedState.seg[0];
  const bad: unknown[] = [null, [], "on", {}, { ...recordedState, on: "true" }, { ...recordedState, bri: 256 }, { ...recordedState, bri: 1.5 }, { ...recordedState, seg: [] }, { ...recordedState, seg: {} }, { ...recordedState, seg: Array.from({ length: mostSegments + 1 }, () => seg) }, { ...recordedState, pl: "3" }, { ...recordedState, pl: 251 }, { ...recordedState, seg: [{ ...seg, id: 1 }] }, { ...recordedState, seg: [{ ...seg, col: [] }] }, { ...recordedState, seg: [{ ...seg, col: [[1, 2]] }] }, { ...recordedState, seg: [{ ...seg, col: [[1, 2, 3, 4, 5]] }] }, { ...recordedState, seg: [{ ...seg, col: [[1, 2, 300]] }] }, { ...recordedState, seg: [{ ...seg, col: [[1, 2, 3], [1, 2, 3], [1, 2, 3], [1, 2, 3]] }] }, { ...recordedState, seg: [{ ...seg, col: ["#ff0000"] }] }, { ...recordedState, seg: [{ ...seg, fx: -1 }] }, { ...recordedState, seg: [{ ...seg, sx: "9" }] }, { ...recordedState, seg: [{ ...seg, ix: null }] }, { ...recordedState, seg: [{ ...seg, pal: undefined }] }];
  for (const one of bad) assert.equal(readBefore(one), null, JSON.stringify(one)?.slice(0, 80));
});

test("listening, thinking, speaking, then the strip is exactly what it was: colours with their white, brightness, effect, speed, size and palette", async () => {
  const { strip, to, show } = kit(own);
  await to(listening);
  assert.deepEqual(shape(strip.state()), { on: true, bri: showBri, col: [[95, 212, 244, 0], [0, 0, 0, 0], [0, 0, 0, 0]], fx: solidEffect, sx: 0, ix: 128, pal: 0 });
  assert.deepEqual(show.under(), { on: true, bri: 77, colour: [255, 40, 0] });
  await to(thinking);
  assert.equal(strip.state().seg[0].fx, breatheEffect);
  assert.equal(strip.state().seg[0].sx, slowBreathSx);
  await to(speaking);
  assert.equal(strip.state().seg[0].sx, quickBeatSx);
  await to(null);
  assert.deepEqual(strip.state(), own);
  assert.equal(show.under(), null);
  assert.deepEqual(strip.asks.map((one) => one.method), ["GET", "POST", "GET", "POST", "GET", "POST", "GET", "POST"], "one look and one change each time, never a stream");
  assert.deepEqual(strip.posts()[3], { on: true, bri: 77, tt: 7, udpn: { nn: true }, seg: [{ id: 0, col: [[255, 40, 0, 12], [0, 9, 80, 0], [3, 2, 1, 0]], fx: 38, sx: 17, ix: 99, pal: 5 }] });
  await to(null);
  assert.equal(strip.asks.length, 8, "nothing to put back twice");
});

test("the breath and the beat are worked out from WLED's own Breathe: one cycle is 65536 over the speed's top five bits plus ten, in milliseconds", () => {
  assert.equal(breatheEffect, 2);
  assert.equal(breathMs(0), 6553.6);
  assert.equal(breathMs(48), 4096);
  assert.equal(breathMs(208), 65536 / 36);
  assert.ok(breathMs(slowBreathSx) > 4000 && breathMs(slowBreathSx) < 5000, "a slow breath of four to five seconds");
  assert.equal(breathMs(quickBeatSx), breathMs(248), "the quickest Breathe goes");
  assert.ok(breathMs(quickBeatSx) < 1600, "about a second and a half");
  for (const sx of [0, 100, 247]) assert.ok(breathMs(sx) > breathMs(quickBeatSx));
  for (const look of [thinking, speaking]) {
    const [first, second] = showBody(look).seg?.[0].col ?? [];
    assert.ok(second.some((part) => part > 0), "it fades to a dimmer blue, never to black");
    for (const [i, part] of second.entries()) assert.ok(Math.abs(part / first[i] - stateEffects[look.state].low) < 0.01, "the same blue, only dimmer");
  }
});

test("a strip with no white answers with three numbers a colour, and still goes back exactly", async () => {
  const rgb: StripState = { ...own, seg: [{ ...own.seg[0], col: [[255, 40, 0], [0, 9, 80], [3, 2, 1]] }] };
  const { strip, to } = kit(rgb);
  await to(thinking);
  assert.deepEqual(strip.state().seg[0].col[0], [95, 212, 244]);
  await to(speaking);
  assert.equal(strip.posts().length, 2, "the answer was still his own, so the next state was sent");
  await to(null);
  assert.deepEqual(strip.state(), rgb);
});

test("no change he sends is passed on to other WLED devices, even from a strip that syncs", async () => {
  const syncing: StripState = { ...own, udpn: { send: true, recv: true } };
  const { strip, to, parts } = kit(syncing);
  await to(listening);
  await to(speaking);
  await to(null);
  assert.equal(strip.posts().length, 3);
  for (const body of strip.posts()) assert.deepEqual(body.udpn, { nn: true });
  assert.equal(strip.passedOn(), 0);
  assert.deepEqual(strip.state(), syncing);
  parts.lights.mode("bedtime");
  await parts.lights.settled();
  assert.equal(strip.passedOn(), 1, "the pretend strip does pass on a change that doesn't say not to");
});

test("a preset that was loaded is marked as loaded again: WLED forgets it at any change, and the put-back names it", async () => {
  const preset: StripState = { ...own, ps: 4 };
  const { strip, to } = kit(preset);
  await to(thinking);
  assert.equal(strip.state().ps, -1);
  await to(null);
  assert.deepEqual(strip.state(), preset);
  assert.equal(strip.posts().at(-1)?.pd, 4);
  assert.equal(strip.posts()[0].pd, undefined);
  assert.equal(backBody({ on: true, bri: 9, col: [[1, 2, 3]], fx: 0, sx: 0, ix: 0, pal: 0 }).pd, undefined);
  for (const ps of [0, -1, 251, "4", 1.5]) assert.equal((readBefore({ ...recordedState, ps }) as { ps?: number }).ps, undefined, String(ps));
});

test("more than one segment: only the first is changed and put back, the rest are never sent", async () => {
  const two: StripState = { ...own, seg: [own.seg[0], { ...own.seg[0], id: 1, start: 60, stop: 90, len: 30, bri: 40, fx: 9 }] };
  const { strip, to } = kit(two);
  await to(speaking);
  assert.deepEqual(strip.state().seg[1], two.seg[1]);
  assert.equal(strip.state().seg[0].bri, 255, "the segment's own brightness is never sent");
  await to(null);
  assert.deepEqual(strip.state(), two);
  for (const body of strip.posts()) assert.deepEqual(body.seg?.map((one) => one.id), [0]);
});

test("a strip that was off lights up and goes back to off with its brightness kept", async () => {
  const off: StripState = { ...own, on: false };
  const { strip, to } = kit(off);
  await to(speaking);
  assert.equal(strip.state().on, true);
  await to(null);
  assert.deepEqual(strip.state(), off);
});

test("what Phil changed at the strip meanwhile is never put back over", async () => {
  for (const change of [{ seg: { fx: 9 } }, { seg: { col: [[1, 2, 3, 0], [0, 0, 0, 0], [0, 0, 0, 0]] } }, { seg: { col: [[95, 212, 244, 90], [43, 95, 110, 0], [0, 0, 0, 0]] } }, { seg: { pal: 11 } }, { bri: 10, seg: { fx: 9 } }, { on: false, seg: { pal: 11 } }, { pl: 2 }]) {
    const { strip, to, show } = kit(own);
    await to(speaking);
    strip.set(change);
    const his = strip.state();
    await to(null);
    assert.deepEqual(strip.state(), his, JSON.stringify(change));
    assert.equal(strip.posts().length, 1, JSON.stringify(change));
    assert.equal(show.under(), null);
  }
});

test("dimming the strip or switching it off while he shows is kept, and his look still goes: the strip's own colours and effect come back", async () => {
  for (const [change, after] of [[{ bri: 10 }, { on: true, bri: 10 }], [{ on: false }, { on: false, bri: 77 }], [{ on: false, bri: 10 }, { on: false, bri: 10 }]] as const) {
    const { strip, to, show } = kit({ ...own, ps: 4 });
    await to(speaking);
    strip.set(change);
    await to(null);
    assert.deepEqual(strip.state(), { ...own, ...after, ps: -1 }, JSON.stringify(change));
    assert.equal(show.under(), null);
  }
  const { strip, to } = kit({ ...own, on: false });
  await to(speaking);
  strip.set({ bri: 10 });
  await to(null);
  assert.deepEqual(strip.state(), { ...own, on: false, bri: 10 }, "a strip that was off is off again, at the brightness he picked");
});

test("dimming it between two states ends that look with the strip's own back, and the next one goes back to his brightness", async () => {
  const { strip, to } = kit(own);
  await to(listening);
  strip.set({ bri: 10 });
  await to(thinking);
  assert.deepEqual(strip.state(), { ...own, bri: 10 });
  await to(speaking);
  assert.equal(strip.state().seg[0].fx, breatheEffect);
  await to(null);
  assert.deepEqual(strip.state(), { ...own, bri: 10 });
});

test("switching it off between two states keeps it off until Jarvis is done, with its own look underneath", async () => {
  const { strip, to } = kit(own);
  await to(listening);
  strip.set({ on: false });
  await to(thinking);
  assert.deepEqual(strip.state(), { ...own, on: false });
  await to(speaking);
  assert.deepEqual(strip.state(), { ...own, on: false }, "not lit again while he's still talking");
  await to(null);
  assert.deepEqual(strip.state(), { ...own, on: false });
  await to(speaking);
  assert.equal(strip.state().on, true, "the next time he speaks he shows again");
  await to(null);
  assert.deepEqual(strip.state(), { ...own, on: false });
});

test("a change that never reached the strip, or whose answer was lost, still leaves the strip put back", async () => {
  for (const what of ["sends", "answers"] as const) {
    const { strip, to } = kit(own);
    await to(listening);
    strip.fail(what);
    await to(thinking);
    assert.equal(strip.state().seg[0].fx, what === "sends" ? solidEffect : breatheEffect);
    strip.fail(null);
    await to(null);
    assert.deepEqual(strip.state(), own, what);
  }
});

test("when the first change never reached the strip the next state still shows, over the mode's own colour too", async () => {
  for (const first of [own, recordedState]) {
    const { strip, to } = kit(first);
    strip.fail("sends");
    await to(listening);
    assert.deepEqual(strip.state(), first);
    strip.fail(null);
    await to(thinking);
    assert.equal(strip.state().seg[0].fx, breatheEffect);
    await to(null);
    assert.deepEqual(strip.state(), first);
  }
  const { strip, to } = kit(recordedState);
  strip.fail("sends");
  await to(listening);
  strip.fail(null);
  await to(null);
  assert.equal(strip.posts().length, 1, "nothing to put back on a strip that never changed");
});

test("a strip on a WLED nightlight, paused, or with its first segment off is never changed", async () => {
  const nl = { on: true, dur: 30, mode: 1, tbri: 0, rem: 900 };
  for (const change of [{ nl }, { nl: { ...nl, mode: 0 } }, { seg: { frz: true } }, { seg: { on: false } }]) {
    const { strip, to } = kit(own);
    strip.set(change);
    const his = strip.state();
    await to(speaking);
    await to(null);
    assert.deepEqual(strip.state(), his, JSON.stringify(change));
    assert.equal(strip.posts().length, 0, JSON.stringify(change));
  }
  const { strip, to } = kit(own);
  await to(speaking);
  strip.set({ nl, bri: 60 });
  await to(null);
  assert.deepEqual(strip.state(), { ...own, nl, bri: 60 }, "one started while he shows keeps its fade, over the strip's own look");
});

test("an older WLED's shorter reply is read too, and its preset cycling is left alone like a playlist", () => {
  const seg = { id: 0, start: 0, stop: 60, len: 60, grp: 1, spc: 0, on: true, bri: 255, col: [[255, 40, 0], [0, 0, 0], [0, 0, 0]], fx: 38, sx: 17, ix: 99, pal: 5, sel: true, rev: false, mi: false };
  const older = { on: true, bri: 77, transition: 7, ps: -1, pl: -1, ccnf: { min: 1, max: 5, time: 12 }, nl: { on: false, dur: 60, fade: true, mode: 1, tbri: 0, rem: -1 }, udpn: { send: false, recv: true }, lor: 0, mainseg: 0, seg: [seg] };
  assert.deepEqual(readBefore(older), { on: true, bri: 77, col: [[255, 40, 0], [0, 0, 0], [0, 0, 0]], fx: 38, sx: 17, ix: 99, pal: 5 });
  assert.equal(readBefore({ ...older, pl: 0 }), "playlist");
});

test("a change at the strip between two states ends that look, and the next one goes back to the change", async () => {
  const { strip, to } = kit(own);
  await to(listening);
  strip.set({ bri: 33, seg: { fx: 9, col: [[9, 9, 9, 0], [0, 0, 0, 0], [0, 0, 0, 0]] } });
  const his = strip.state();
  await to(thinking);
  assert.deepEqual(strip.state(), his, "thinking didn't go over his change");
  await to(speaking);
  assert.equal(strip.state().seg[0].fx, breatheEffect);
  await to(null);
  assert.deepEqual(strip.state(), his);
});

test("a timer or needs-you flash wins: it takes the strip, ends the look, and goes back as a flash always has", async () => {
  const { strip, to, lights, flashes, show } = kit(own);
  lights.mode("coding");
  await lights.settled();
  await to(speaking);
  assert.equal(lights.flash("timer", true, 1000), true);
  await lights.settled();
  assert.deepEqual(strip.posts().at(-1), flashBody("timer", "coding"));
  assert.equal(show.under(), null);
  const asked = strip.asks.length;
  await to(thinking);
  assert.equal(strip.asks.length, asked, "while it's flashing the strip isn't even read");
  await to(null);
  assert.equal(strip.asks.length, asked);
  flashes.fire();
  await lights.settled();
  assert.deepEqual(strip.posts().at(-1), lookBody("coding", 0));
  await to(speaking);
  assert.equal(strip.state().seg[0].fx, breatheEffect, "and after the flash he shows again");
  await to(null);
  assert.deepEqual(strip.posts().at(-1), { on: true, bri: 128, tt: 7, udpn: { nn: true }, seg: [{ id: 0, col: [[245, 213, 71, 0], [0, 0, 0, 0], [0, 0, 0, 0]], fx: solidEffect, sx: 200, ix: 128, pal: 0 }] }, "what the hub's own look left, as a flash always has");
});

test("Jarvis needing a yes while he speaks flashes the strip, and the put-back never lands on top of the flash", async () => {
  const { strip, lights, show, flashes } = kit(own);
  lights.mode("normal");
  await lights.settled();
  const desk = jarvisLightDesk(lightsDesk(createJarvisDesk(), lights), createJarvisLights({ lights: [show], mode: () => "normal", locked: () => false, gapMs: 0 }));
  const say = async (activity: "speaking" | "needs" | "waiting", at: number) => {
    desk.report({ activity, muted: null, heard: null, said: null, lookUp: null }, at);
    await show.settled();
    await lights.settled();
  };
  await say("speaking", 1000);
  assert.equal(strip.state().seg[0].fx, breatheEffect);
  await say("needs", 2000);
  assert.deepEqual(strip.posts().at(-1), flashBody("needs", "normal"));
  assert.equal(strip.state().seg[0].fx, blinkEffect);
  flashes.fire();
  await lights.settled();
  await say("waiting", 3000);
  assert.deepEqual(strip.posts().at(-1), lookBody("normal", 0));
  assert.deepEqual(strip.posts().map((body) => body.seg?.[0]?.fx), [solidEffect, breatheEffect, blinkEffect, solidEffect]);
});

test("a strip found still blinking a flash is never kept as what to go back to", async () => {
  const blinking: StripState = { ...recordedState, bri: 255, seg: [{ ...recordedState.seg[0], col: [[245, 213, 71, 0], [0, 0, 0, 0], [0, 0, 0, 0]], fx: blinkEffect }] };
  assert.equal(aFlash(shape(blinking)), true);
  assert.equal(aFlash(shape({ ...blinking, seg: [{ ...blinking.seg[0], col: [[255, 138, 61, 0]] }] })), true);
  assert.equal(aFlash(shape({ ...blinking, seg: [{ ...blinking.seg[0], col: [[1, 2, 3, 0]] }] })), false, "his own blink in another colour is his");
  assert.equal(aFlash(shape(recordedState)), false);
  const { strip, to } = kit(blinking);
  await to(speaking);
  await to(null);
  assert.equal(strip.posts().length, 0);
});

test("a mode change or a party starting takes the strip, and the look isn't put back over it", async () => {
  const { strip, to, lights } = kit(own);
  await to(speaking);
  lights.mode("gaming");
  await lights.settled();
  await to(null);
  assert.deepEqual(strip.posts().at(-1), lookBody("gaming"));
  assert.equal(strip.posts().length, 2);
  await to(thinking);
  lights.party(true);
  await lights.settled();
  await to(null);
  assert.deepEqual(strip.posts().at(-1), partyBody("gaming"));
});

test("the hub taking the strip while a look or a put-back is on its way wins, whichever was first", async () => {
  const first = kit(own);
  first.show.show(speaking);
  first.lights.mode("gaming");
  await first.show.settled();
  await first.lights.settled();
  assert.deepEqual(first.strip.posts(), [lookBody("gaming")]);
  assert.equal(first.show.under(), null);
  const second = kit(own);
  await second.to(speaking);
  second.show.show(null);
  assert.equal(second.lights.flash("needs", true, 1000), true);
  await second.show.settled();
  await second.lights.settled();
  assert.deepEqual(second.strip.posts().at(-1), flashBody("needs", "normal"));
  assert.equal(second.strip.posts().length, 2);
});

test("while a party's look is on the strip the Jarvis light stays out, and comes back when it ends", async () => {
  const { strip, to, lights } = kit();
  lights.party(true);
  await lights.settled();
  assert.equal(staysOut(lights), true);
  const asked = strip.asks.length;
  await to(speaking);
  await to(null);
  assert.equal(strip.asks.length, asked, "not read, not changed");
  assert.equal(strip.state().seg[0].fx, rainbowEffect);
  lights.party(false);
  await lights.settled();
  assert.equal(staysOut(lights), false);
  await to(speaking);
  assert.equal(strip.state().seg[0].fx, breatheEffect);
  await to(null);
  assert.equal(strip.state().seg[0].fx, solidEffect);
});

test("over what the room or a scene set, the look is never brighter, goes back to it exactly, and leaves it held", async () => {
  const { strip, to, lights } = kit();
  const held = { on: true, bri: 40, tt: 4, seg: [{ id: 0, col: [[200, 0, 200] as [number, number, number]], fx: solidEffect }] };
  assert.equal(await lights.hold(held), true);
  const was = strip.state();
  await to(speaking);
  assert.equal(strip.state().bri, 40);
  assert.equal(strip.state().seg[0].fx, breatheEffect);
  await to(null);
  assert.deepEqual(strip.state(), was);
  assert.equal(lights.held(), true);
  assert.deepEqual(lights.resting(), { ...held, tt: 20 });
});

test("a strip the room or a scene switched off stays off", async () => {
  const { strip, to, lights } = kit();
  assert.equal(await lights.hold({ on: false, bri: 40, tt: 4, seg: [{ id: 0, col: [[200, 0, 200]], fx: solidEffect }] }), true);
  assert.equal(staysOut(lights), true);
  const asked = strip.asks.length;
  await to(listening);
  await to(speaking);
  await to(null);
  assert.equal(strip.asks.length, asked);
  assert.equal(strip.state().on, false);
});

test("a strip that can't be read, answers oddly or is running a playlist is never changed", async () => {
  assert.equal(mostStateBytes, 64 * 1024);
  for (const spoil of [(strip: ReturnType<typeof pretendStrip>) => strip.fail("reads"), (strip: ReturnType<typeof pretendStrip>) => strip.answer("{}"), (strip: ReturnType<typeof pretendStrip>) => strip.answer("not json"), (strip: ReturnType<typeof pretendStrip>) => strip.answer(JSON.stringify({ ...recordedState, pad: "x".repeat(64 * 1024) })), (strip: ReturnType<typeof pretendStrip>) => strip.set({ pl: 1 })]) {
    const { strip, to, show } = kit(own);
    spoil(strip);
    await to(listening);
    await to(speaking);
    await to(null);
    assert.equal(strip.posts().length, 0);
    assert.equal(show.under(), null);
  }
});

test("a put-back the strip didn't take is tried again, later each time, and given up after the most tries", async () => {
  const { strip, to, retries, show } = kit(own);
  await to(speaking);
  strip.fail("sends");
  await to(null);
  assert.equal(strip.state().seg[0].fx, breatheEffect);
  assert.deepEqual(retries.live().map((one) => one.ms), [5000]);
  retries.fire();
  await show.settled();
  assert.deepEqual(retries.live().map((one) => one.ms), [10_000]);
  strip.fail(null);
  retries.fire();
  await show.settled();
  assert.deepEqual(strip.state(), own);
  assert.deepEqual(retries.live(), []);
  await to(speaking);
  strip.fail("all");
  await to(null);
  for (let i = 0; i < backMostTries; i++) {
    assert.equal(retries.live().length, 1, `try ${i}`);
    retries.fire();
    await show.settled();
  }
  assert.deepEqual(retries.live(), [], "given up");
  assert.equal(show.under(), null);
});

test("Jarvis starting again while a put-back waits carries on from the same strip, and still goes back to the first state", async () => {
  const { strip, to, retries } = kit(own);
  await to(speaking);
  strip.fail("sends");
  await to(null);
  strip.fail(null);
  await to(thinking);
  assert.deepEqual(retries.live(), []);
  assert.equal(strip.state().seg[0].sx, slowBreathSx);
  await to(null);
  assert.deepEqual(strip.state(), own);
});

test("while he shows, the room reads and builds on what's underneath, and setting the strip by hand ends the look", async () => {
  const { strip, to, lights, show } = kit(own);
  const adapter = createStripLight({ url, lights, fetcher: strip.fetcher, under: show.under });
  await to(speaking);
  const asked = strip.asks.length;
  assert.deepEqual(await adapter.read(), { on: true, brightness: 30, warmth: null, colour: "other" });
  assert.equal(strip.asks.length, asked, "from what was kept, not another read");
  assert.equal(await adapter.set({ brightness: 50 }), true);
  await lights.settled();
  assert.deepEqual(strip.posts().at(-1), { on: true, bri: 128, tt: 4, seg: [{ id: 0, col: [[255, 40, 0]], fx: solidEffect }] }, "his colour dimmed, not Jarvis's blue");
  assert.equal(show.under(), null);
  await to(null);
  assert.equal(strip.posts().at(-1)?.bri, 128, "and nothing is put back over it");
  assert.notEqual((await adapter.read())?.colour, null);
});

test("is it still ours: only on, brightness, effect, first colour and palette as sent", () => {
  const sent = showBody(speaking);
  const now = { on: true, bri: showBri, col: [[95, 212, 244, 0]], fx: breatheEffect, sx: 1, ix: 2, pal: 0 };
  assert.equal(stillOurs(now, sent), true);
  assert.equal(stillOurs(now, null), false);
  for (const other of [{ on: false }, { bri: showBri - 1 }, { fx: solidEffect }, { col: [[95, 212, 245, 0]] }, { col: [[95, 212, 244, 1]] }, { pal: 11 }]) assert.equal(stillOurs({ ...now, ...other }, sent), false, JSON.stringify(other));
  assert.equal(stillOurs({ ...now, col: [[95, 212, 244]] }, sent), true, "a strip with no white answers with three numbers");
  assert.equal(stillOurs({ ...now, pal: 11 }, sent, { ...now, pal: 11 }), true, "a white-only segment ignores the palette it's sent and keeps its own");
  assert.equal(lookStillOurs({ ...now, on: false, bri: 3 }, sent), true, "his look is told apart from the brightness and on or off");
  const back = backBody({ on: false, bri: 0, col: [[1, 2, 3, 4]], fx: 5, sx: 6, ix: 7, pal: 8 });
  assert.deepEqual(back, { on: false, bri: 1, tt: 7, udpn: { nn: true }, seg: [{ id: 0, col: [[1, 2, 3, 4]], fx: 5, sx: 6, ix: 7, pal: 8 }] });
});

test("every strip gets its own Jarvis light, and a hub with no strip has none", () => {
  assert.equal(roomParts({}).shows, undefined);
  const one = roomParts({ wled: { url } });
  assert.deepEqual(one.shows?.map((show) => show.kind), ["strip"]);
  for (const show of one.shows ?? []) show.stop();
  one.lights?.stop();
});
