import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { readConfig } from "../../config.js";
import { lightsOff } from "../lights/routes.js";
import { roomParts } from "../lights/setup.js";
import { pretendWiz } from "../lights/stand-in.js";
import { createSavedButtons } from "./buttons.js";
import { kindButtons, kindDefaults } from "./defaults.js";
import type { Gadget } from "./gadgets.js";
import { houseLevels, houseRunner, lightsEveryMs, noLightAnswers, notInGuestSaid } from "./house-moves.js";
import { createRunners, moveOf, withFits, type RunAsk, type RunDone } from "./moves.js";
import { gadgetOptions, optionsFor, optionsOff, optionsShape, readOptions } from "./options.js";
import { gadgetParts, kindParts } from "./pico.js";
import { buttonShape, readButtonSet } from "./press-routes.js";
import { createPresses, hubMs, lockedSaid, nothingSet, readPress, stuckForMs, turnSaid, type Press } from "./presses.js";
import { gadgetsFromPhone, gadgetsGuest, gadgetsLocked } from "./routes.js";
import { dialButtons, keyOf, keypadButtons, keypadLegend, shortcutLegends } from "./shortcut-defaults.js";
import { fewest, gadgetsApp, hub, jarvis, overHttps, page, phone } from "./test-app.js";
import { levelFreshMs, turnGone, type Level, type Refusal } from "./turns.js";

const on = { PICO_GADGETS: "on" };
const tap = { cookies: phone, headers: page };
const bulbs = { LIGHTS: "on", LIGHTS_BULBS: "ceiling:big light@192.168.1.50,desk@192.168.1.51" };
const pad: Gadget = { id: "shortcuts-1", name: "Desk pad", kind: "shortcuts", addedAt: "2026-12-24T10:00:00.000Z", tokenAt: "2026-12-24T10:00:00.000Z" };

test("the shortcut pad's sixteen keys are named by what's printed on them, and each key and both dials start as a real move that suits it", () => {
  assert.deepEqual(keypadLegend, ["1", "2", "3", "A", "4", "5", "6", "B", "7", "8", "9", "C", "*", "0", "#", "D"]);
  assert.deepEqual(keypadButtons, ["key-1", "key-2", "key-3", "key-a", "key-4", "key-5", "key-6", "key-b", "key-7", "key-8", "key-9", "key-c", "key-star", "key-0", "key-hash", "key-d"]);
  assert.deepEqual(kindButtons.shortcuts, [...keypadButtons, "dial-1", "dial-2"]);
  assert.deepEqual(Object.keys(kindDefaults.shortcuts.buttons), kindButtons.shortcuts);
  assert.equal(shortcutLegends[keyOf("#")], "#");
  const flat = Object.fromEntries(Object.entries(kindDefaults.shortcuts.buttons).map(([button, set]) => [button, [set.press, set.turn].map((ref) => (ref === undefined ? "" : `${ref.move}${ref.with === undefined ? "" : `:${ref.with}`}`)).join("/")]));
  assert.deepEqual(flat, {
    "key-1": "open-page:daymap/", "key-2": "open-page:calendar/", "key-3": "open-page:weather/", "key-a": "scene:gaming/",
    "key-4": "open-page:train/", "key-5": "open-page:music/", "key-6": "open-page:printer/", "key-b": "scene:film/",
    "key-7": "music-previous/", "key-8": "music-play-pause/", "key-9": "music-next/", "key-c": "scene:bed/",
    "key-star": "close/", "key-0": "home/", "key-hash": "tell-me-more/", "key-d": "timer:10/",
    "dial-1": "lights-switch/lights-dim", "dial-2": "music-play-pause/music-volume",
  });
  for (const [button, set] of Object.entries(kindDefaults.shortcuts.buttons)) {
    assert.deepEqual(readButtonSet(set), set, button);
    assert.equal(set.hold, undefined);
    const press = moveOf(set.press?.move ?? "");
    assert.ok(press !== null && press.suits.includes("press") && withFits(press.takes, set.press?.with), button);
    if ((dialButtons as readonly string[]).includes(button)) assert.ok(moveOf(set.turn?.move ?? "")?.suits.includes("dial"), button);
    else assert.equal(set.turn, undefined);
  }
  assert.ok(new Set(Object.values(kindDefaults.shortcuts.buttons).map((set) => set.press?.move)).size >= 8, "the keys are spread across the list");
  assert.deepEqual(kindParts.shortcuts, ["keypad", "dial", "oled", "buzz"]);
  for (const id of ["keypad", "dial", "dialtwo", "oled", "buzz"]) assert.ok(gadgetParts.find((part) => part.id === id)?.files.includes(id === "dialtwo" ? "part_dial.py" : `part_${id}.py`), id);
  for (const option of gadgetOptions) assert.ok(gadgetParts.some((part) => part.id === option.part), option.id);
});

test("a dial's slot takes only a move that suits a dial, never with an amount, and a saved file may hold one", async () => {
  assert.deepEqual(readButtonSet({ turn: { move: "lights-dim" }, press: { move: "lights-switch" } }), { press: { move: "lights-switch" }, turn: { move: "lights-dim" } });
  for (const bad of [{ turn: { move: "lights-dim", with: 40 } }, { turn: { move: "lights-on" } }, { turn: { move: "next-page" } }, { turn: { move: "unmute" } }, { turn: "lights-dim" }, { press: { move: "lights-dim" } }]) assert.equal(readButtonSet(bad), null, JSON.stringify(bad));
  assert.match(buttonShape.error, /turn/);
  const saved = createSavedButtons({ read: async () => JSON.stringify({ v: 1, gadgets: { "shortcuts-1": { "dial-1": { turn: { move: "music-volume" } } } } }), save: async () => {} });
  await saved.load();
  assert.deepEqual(saved.of("shortcuts-1"), { "dial-1": { turn: { move: "music-volume" } } });
  assert.equal(readPress({ boot: "bootboot", n: 1, ago: 0, button: "dial-1", action: "turn", steps: 21 }), null);
  assert.equal(readPress({ boot: "bootboot", n: 1, ago: 0, button: "dial-1", action: "down", steps: 1 }), null);
});

function rig(more: { level?: () => number | Refusal; answer?: (ask: RunAsk) => RunDone | Promise<RunDone>; saved?: object; locked?: () => boolean; levels?: Record<string, Partial<Level>> } = {}) {
  const ran: string[] = [];
  const reads: number[] = [];
  const timers: { at: number; work: () => void; off: boolean }[] = [];
  const clock = { now: 1_000_000 };
  const saved = createSavedButtons({ read: async () => JSON.stringify({ v: 1, gadgets: more.saved ?? {} }), save: async () => {} });
  const runners = createRunners();
  for (const group of ["wall", "tv", "house", "jarvis"] as const) {
    runners.register(group, async (ask) => {
      ran.push(`${ask.move.id}:${ask.how}${ask.with === undefined ? "" : `:${ask.with}`}`);
      return (await more.answer?.(ask)) ?? { ok: true, said: ask.move.name };
    });
  }
  const level = (word: string, everyMs: number, least: number, step: number): Level => ({ word, step, least, everyMs, read: async () => {
    reads.push(clock.now);
    return more.level?.() ?? 50;
  } });
  const levels = { "lights-dim": { ...level("Lights", 150, 1, 5), ...more.levels?.["lights-dim"] }, "music-volume": { ...level("Music", 500, 0, 4), ...more.levels?.["music-volume"] } };
  const presses = createPresses({ saved, runners, locked: more.locked ?? (() => false), levels: () => levels, now: () => clock.now, later: (ms, work) => {
    const timer = { at: clock.now + ms, work, off: false };
    timers.push(timer);
    return () => void (timer.off = true);
  } });
  let n = 0;
  const turn = (steps: number, button = "dial-1", extra: Partial<Press> = {}) => presses.press(pad, { boot: "bootbootboot", n: ++n, ago: 20, button, action: "turn", steps, ...extra });
  const pass = async (ms: number) => {
    clock.now += ms;
    for (const timer of timers.splice(0)) {
      if (timer.off) continue;
      if (timer.at <= clock.now) timer.work();
      else timers.push(timer);
    }
    await new Promise((resolve) => setImmediate(resolve));
  };
  return { presses, saved, ran, reads, turn, pass, clock };
}

test("a turn reads the level once, moves it by the steps, sends it through the same move a press would, and answers with the new level for a small screen", async () => {
  const r = rig();
  await r.saved.load();
  assert.deepEqual(await r.turn(2), { ok: true, did: "lights-dim", said: "Lights 60%", again: null, hold: null, holding: false, level: 60 });
  assert.deepEqual([r.ran, r.reads.length], [["lights-dim:turn:60"], 1]);
  await r.pass(200);
  assert.equal((await r.turn(-3)).level, 45);
  assert.deepEqual([r.ran, r.reads.length], [["lights-dim:turn:60", "lights-dim:turn:45"], 1], "the level it holds is fresh, so it isn't read again");
  await r.pass(levelFreshMs + 1);
  assert.equal((await r.turn(1)).level, 55, "after a pause it asks what the lights are at now");
  assert.equal(r.reads.length, 2);
  await r.pass(200);
  const music = await r.turn(1, "dial-2");
  assert.deepEqual([music.did, music.said, music.level], ["music-volume", "Music 54%", 54]);
});

test("a spun dial is one send and then the last level, never one a click, and the level stops at the ends", async () => {
  const r = rig();
  await r.saved.load();
  const seen = [];
  for (let click = 0; click < 12; click += 1) seen.push((await r.turn(1)).level);
  assert.deepEqual(seen, [55, 60, 65, 70, 75, 80, 85, 90, 95, 100, 100, 100]);
  assert.deepEqual(r.ran, ["lights-dim:turn:55"], "eleven more clicks inside the gap sent nothing yet");
  await r.pass(150);
  assert.deepEqual(r.ran, ["lights-dim:turn:55", "lights-dim:turn:100"]);
  await r.pass(1000);
  assert.equal((await r.turn(5)).level, 100);
  assert.equal(r.ran.length, 2, "already at the top: nothing to send");
  for (let click = 0; click < 30; click += 1) await r.turn(-20);
  assert.equal((await r.turn(-20)).level, 1, "the lights' dimmer stops at 1, as the move itself does");
  await r.pass(150);
  assert.equal(r.ran[r.ran.length - 1], "lights-dim:turn:1");
  assert.ok(r.ran.length <= 4);
  const quiet = rig();
  await quiet.saved.load();
  for (let click = 0; click < 20; click += 1) {
    await quiet.turn(1, "dial-2");
    await quiet.pass(50);
  }
  assert.ok(quiet.ran.length <= 3, `a second of turning the music's dial sent ${quiet.ran.length}`);
});

test("a refused turn says why in the hub's own words: the read, the first send and a send made behind an earlier answer", async () => {
  const off = rig({ level: () => ({ ok: false, why: "switched off", said: lightsOff.error }) });
  await off.saved.load();
  assert.deepEqual(await off.turn(1), { ok: false, why: "switched off", did: "lights-dim", said: lightsOff.error, again: null, hold: null, holding: false });
  assert.deepEqual(off.ran, []);
  let refuse = false;
  const guest = rig({ answer: () => (refuse ? { ok: false, why: "guest", said: "Not in guest mode" } : { ok: true, said: "fine" }) });
  await guest.saved.load();
  assert.equal((await guest.turn(1)).ok, true);
  refuse = true;
  assert.equal((await guest.turn(1)).ok, true, "inside the gap it is answered before it is sent");
  await guest.pass(150);
  const told = await guest.turn(1);
  assert.deepEqual([told.ok, told.why, told.said, told.level], [false, "guest", "Not in guest mode", undefined]);
  refuse = false;
  await guest.pass(10);
  assert.equal((await guest.turn(1)).level, 55, "and the next turn starts again from what the lights are really at");
  const locked = rig({ locked: () => true });
  await locked.saved.load();
  assert.deepEqual(await locked.turn(1), { ok: false, why: "locked", did: null, said: lockedSaid, again: null, hold: null, holding: false });
  assert.deepEqual([locked.ran, locked.reads], [[], []]);
  const late = await rig().turn(1, "dial-1", { ago: 2000 });
  assert.equal(late.why, "late");
});

test("a turn on a button with no dial move, a move that left the list or one on the never-list does nothing and says so", async () => {
  const r = rig({ saved: { "shortcuts-1": { "dial-1": { turn: { move: "gone-move" } }, "dial-2": { turn: { move: "door-open" } }, "key-1": { turn: { move: "louder" } }, "key-2": { turn: { move: "lights-on" } } } } });
  await r.saved.load();
  assert.deepEqual([(await r.turn(1)).why, (await r.turn(1)).said], ["nothing there", turnGone]);
  assert.equal((await r.turn(1, "dial-2")).why, "never");
  assert.equal((await r.turn(1, "key-2")).said, turnGone);
  assert.deepEqual([(await r.turn(1, "key-9")).why, (await r.turn(1, "key-9")).said], ["nothing there", turnSaid]);
  assert.deepEqual([(await r.turn(1, "spare-1")).why, (await r.turn(1, "spare-1")).said], ["nothing there", nothingSet]);
  assert.equal((await r.turn(1, "key-1")).did, "louder");
  assert.equal((await r.turn(1, "key-1")).did, "louder");
  await r.pass(300);
  await r.turn(-2, "key-1");
  assert.deepEqual(r.ran, ["louder:press", "quieter:press"], "a move with no level goes one way or the other, at most once a quarter second");
});

test("guests arriving while the music's dial is being turned stop it at the next click: no level is said, nothing more is sent, and once they've gone it asks what the volume is again", async () => {
  const guests = { here: false };
  const asked: string[] = [];
  const ask = async (method: "GET" | "POST", url: string, payload?: object) => {
    asked.push(`${method} ${url}${payload === undefined ? "" : ` ${JSON.stringify(payload)}`}`);
    return { code: 200, body: method === "GET" ? { playing: true, device: { volumePercent: 40 } } : {} };
  };
  const lit = { ids: [] };
  const levels = houseLevels(ask, { guest: () => guests.here, lit });
  const house = houseRunner(ask, { guest: () => guests.here, lit });
  const r = rig({ answer: (one) => house(one), levels: { "music-volume": levels["music-volume"] } });
  await r.saved.load();
  assert.equal((await r.turn(1, "dial-2")).level, 44);
  assert.equal((await r.turn(1, "dial-2")).level, 48, "inside the gap: held, and not sent yet");
  guests.here = true;
  const stopped = await r.turn(1, "dial-2");
  assert.deepEqual([stopped.ok, stopped.why, stopped.did, stopped.said, "level" in stopped], [false, "guest", "music-volume", notInGuestSaid, false]);
  await r.pass(1000);
  assert.deepEqual(asked, ["GET /spotify/playing", 'POST /spotify/volume {"percent":44}'], "the level it was holding is never sent");
  guests.here = false;
  assert.equal((await r.turn(1, "dial-2")).level, 44, "read afresh, not carried on from before");
  assert.equal(asked.filter((one) => one.startsWith("GET")).length, 2);
});

async function padApp(settings: Record<string, string> = {}, more: { locked?: boolean; pilots?: Parameters<typeof pretendWiz>[0] } = {}) {
  const wiz = pretendWiz(more.pilots);
  const config = readConfig({ ...fewest, ...settings });
  const made = await gadgetsApp({ ...on, ...settings }, { ...more, room: config.room?.lights == null ? undefined : roomParts(config, { wiz: wiz.ask }).room });
  const added = await made.gadgets.add({ name: "Desk pad", kind: "shortcuts" }, new Date());
  assert.ok(typeof added === "object");
  let n = 0;
  const send = async (button: string, action = "down", extra: Record<string, unknown> = {}) => {
    const reply = await made.app.inject({ method: "POST", url: "/gadgets/presses", headers: overHttps(added.token), payload: { boot: "bootbootboot", n: ++n, ago: 5, button, action, ...extra } });
    assert.equal(reply.statusCode, 200, reply.body);
    return reply.json();
  };
  const set = async (button: string, to: object) => assert.equal((await made.app.inject({ method: "PUT", url: `/gadgets/${added.gadget.id}/buttons/${button}`, ...tap, payload: to })).statusCode, 200);
  return { ...made, wiz, send, set, token: added.token, id: added.gadget.id };
}

test("on the real app the first dial dims the room's lights and its press switches them, through the lights' own routes", async () => {
  const { app, wiz, send, modes } = await padApp(bulbs);
  const desk = () => wiz.bulbs.get("192.168.1.51")?.pilot;
  assert.deepEqual(await send("dial-1"), { ok: true, did: "lights-switch", said: "Lights on", again: null, hold: null, holding: false });
  assert.equal(desk()?.state, true);
  const dimmed = await send("dial-1", "turn", { steps: -4 });
  assert.deepEqual(dimmed, { ok: true, did: "lights-dim", said: "Lights 80%", again: null, hold: null, holding: false, level: 80 });
  assert.equal(desk()?.dimming, 80);
  assert.equal((await send("dial-1")).said, "Lights off");
  assert.equal(desk()?.state, false);
  assert.equal((await send("key-9")).why, "switched off", "the music keys answer as the music's own routes do");
  assert.equal((await send("dial-2", "turn", { steps: 1 })).why, "switched off");
  await modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  const guestMayLight = (await app.inject({ method: "POST", url: "/lights/set", headers: jarvis, payload: { target: "all", on: false } })).statusCode === 200;
  assert.equal((await send("key-0")).ok, true, "a guest's press does what saying it would");
  for (const button of ["key-7", "key-8", "key-9", "key-d", "dial-2"]) {
    const refused = await send(button);
    assert.deepEqual([refused.ok, refused.why, refused.said], [false, "guest", notInGuestSaid], `${button}: the music and a timer are refused as voice refuses them`);
  }
  assert.equal(guestMayLight, (await send("dial-1")).ok, "the lights' switch is let through exactly when the lights' own route is");
  const guestTurn = await send("dial-2", "turn", { steps: 1 });
  assert.deepEqual([guestTurn.ok, guestTurn.why, guestTurn.said, guestTurn.level], [false, "guest", notInGuestSaid, undefined], "with guests here the music's dial is refused in the words voice uses, before any level is read");
  await app.close();
  const none = await padApp();
  const refused = await none.send("dial-1", "turn", { steps: 1 });
  assert.deepEqual([refused.ok, refused.why, refused.said, refused.level], [false, "switched off", lightsOff.error, undefined]);
  assert.equal((await none.send("dial-1")).why, "switched off");
  await none.app.close();
  const locked = await padApp(bulbs, { locked: true });
  assert.equal((await locked.send("dial-1", "turn", { steps: 1 })).why, "locked");
  await locked.app.close();
});

test("turning the lights dial changes only the lights that are on, and brings them all on only when none is", async () => {
  const { app, wiz, send, set } = await padApp(bulbs, { pilots: { "192.168.1.50": { state: false, dimming: 100, temp: 2700 }, "192.168.1.51": { state: true, dimming: 40, temp: 2700 } } });
  const pilots = () => ["192.168.1.50", "192.168.1.51"].map((host) => [wiz.bulbs.get(host)?.pilot.state, wiz.bulbs.get(host)?.pilot.dimming]);
  const down = await send("dial-1", "turn", { steps: -1 });
  assert.deepEqual([down.ok, down.said, pilots()], [true, "Lights 35%", [[false, 100], [true, 35]]], "the big light stays off");
  await set("key-1", { press: { move: "lights-dim", with: 50 } });
  assert.deepEqual([(await send("key-1")).ok, pilots()], [true, [[true, 50], [true, 50]]], "a key set to dim the lights is still all of them, as saying it is");
  const both = await send("dial-1", "turn", { steps: 1 });
  assert.deepEqual([both.said, pilots()], ["Lights 55%", [[true, 55], [true, 55]]]);
  wiz.unplug("192.168.1.50");
  await new Promise((resolve) => setTimeout(resolve, lightsEveryMs));
  assert.deepEqual([(await send("dial-1", "turn", { steps: 1 })).ok, pilots()[1]], [true, [true, 60]], "one that stops answering part way through doesn't stop the other");
  wiz.unplug("192.168.1.51");
  assert.equal((await send("key-1")).ok, false);
  const none = await send("dial-1", "turn", { steps: 1 });
  assert.deepEqual([none.ok, none.said], [false, noLightAnswers.said]);
  await app.close();
});

test("a turn straight after a press that set the lights starts from what the press left, so the dial's own press turns them off for good", async () => {
  const { app, wiz, send } = await padApp(bulbs, { pilots: { "192.168.1.50": { state: false, dimming: 100, temp: 2700 }, "192.168.1.51": { state: true, dimming: 40, temp: 2700 } } });
  const lit = () => ["192.168.1.50", "192.168.1.51"].map((host) => wiz.bulbs.get(host)?.pilot.state);
  assert.equal((await send("dial-1", "turn", { steps: -1 })).level, 35);
  assert.equal((await send("dial-1")).said, "Lights off");
  const slipped = await send("dial-1", "turn", { steps: -1 });
  assert.deepEqual([slipped.said, slipped.level, lit()], ["Lights off", 0, [false, false]]);
  await app.close();
  const r = rig({ levels: { "lights-dim": { setBy: ["lights-switch"] } } });
  await r.saved.load();
  await r.turn(1);
  await r.turn(1);
  await r.presses.press(pad, { boot: "bootbootboot", n: 1000, ago: 5, button: "dial-1", action: "down" });
  await r.pass(1000);
  assert.deepEqual(r.ran, ["lights-dim:turn:55", "lights-switch:press"], "nor is a level still waiting to be sent sent after it");
  const levels = houseLevels(async () => ({ code: 200, body: {} }), { guest: () => false, lit: { ids: [] } });
  for (const [id, level] of Object.entries(levels)) for (const move of [id, "scene"]) assert.ok(level.setBy?.includes(move), `${move} sets what ${id} holds`);
});

test("a send that failed behind an earlier answer is told on the next turn only while it's fresh, and a later turn starts again", async () => {
  let refuse = false;
  const r = rig({ answer: () => (refuse ? { ok: false, why: "nothing there", said: noLightAnswers.said } : { ok: true, said: "fine" }) });
  await r.saved.load();
  await r.turn(1);
  refuse = true;
  await r.turn(1);
  await r.pass(150);
  refuse = false;
  await r.pass(60 * 60_000);
  const later = await r.turn(1);
  assert.deepEqual([later.ok, later.level, r.reads.length, r.ran.length], [true, 55, 2, 3], "an hour on it reads the lights and moves them");
});

test("a key set to a page that isn't there any more quietly does nothing and says so, and the other keys carry on", async () => {
  const { app, send, id } = await padApp();
  assert.equal((await app.inject({ method: "PUT", url: `/gadgets/${id}/buttons/key-1`, ...tap, payload: { press: { move: "open-page", with: "cutpage" } } })).statusCode, 200);
  const gone = await send("key-1");
  assert.deepEqual([gone.ok, gone.did], [false, "open-page"]);
  assert.ok(["nothing there", "failed"].includes(gone.why));
  assert.match(gone.said, /page/i);
  assert.equal((await app.inject({ url: "/wall/jarvis", headers: hub })).json().page ?? null, null);
  assert.equal((await app.inject({ method: "PUT", url: `/gadgets/${id}/buttons/key-3`, ...tap, payload: { press: { move: "open-page", with: "server" } } })).statusCode, 200);
  const opened = await send("key-3");
  assert.deepEqual([opened.ok, opened.did], [true, "open-page"]);
  assert.equal((await send("key-0")).did, "home");
  const listed = (await app.inject({ url: "/gadgets", ...tap })).json().gadgets[0];
  assert.deepEqual(listed.names, kindButtons.shortcuts);
  assert.deepEqual(listed.defaults["dial-1"], { turn: { move: "lights-dim" }, press: { move: "lights-switch" } });
  assert.equal((await app.inject({ method: "PUT", url: `/gadgets/${id}/buttons/dial-1`, ...tap, payload: { turn: { move: "music-volume" } } })).statusCode, 200);
  assert.equal((await app.inject({ method: "PUT", url: `/gadgets/${id}/buttons/dial-1`, ...tap, payload: { turn: { move: "music-volume", with: 5 } } })).statusCode, 400);
  await app.close();
});

test("a press held up on the Wi-Fi is as old as the hub's own clock says it is: two seconds on the way is too late, and a clock that makes no sense adds nothing", async () => {
  const { app, id } = await padApp();
  const token = (await app.inject({ method: "POST", url: `/gadgets/${id}/token`, ...tap })).json().token as string;
  let n = 0;
  const send = (sentMs?: string) => app.inject({ method: "POST", url: "/gadgets/presses", headers: { ...overHttps(token), ...(sentMs === undefined ? {} : { "sent-ms": sentMs }) }, payload: { boot: "clockclock01", n: ++n, ago: 30, button: "key-0", action: "down" } });
  const first = await send();
  const clock = Number(first.headers["hub-ms"]);
  assert.ok(Number.isInteger(clock) && hubMs() - clock < 2000 && hubMs() >= clock, String(first.headers["hub-ms"]));
  assert.equal(first.json().did, "home");
  assert.equal((await send(String(hubMs()))).json().did, "home");
  assert.deepEqual([(await send(String(hubMs() - 2000))).json().why, (await send(String(hubMs() - 600_000))).json().why], ["late", "late"]);
  for (const odd of [String(hubMs() + 90_000), "soon", "-5", "1e3", "9".repeat(20)]) assert.equal((await send(odd)).json().did, "home", odd);
  for (const url of ["/gadgets/mine", "/gadgets/update"]) assert.ok(Number((await app.inject({ url, headers: overHttps(token) })).headers["hub-ms"]) >= clock, url);
  await app.close();
});

test("a key the pad says is stuck is shown with the pad and runs nothing, even locked down, until it's free, the pad starts again, or it hasn't said so for a while", async () => {
  const { app, send, id } = await padApp();
  const stuck = async () => (await app.inject({ url: "/gadgets", ...tap })).json().gadgets.find((one: { id: string }) => one.id === id).stuck;
  assert.equal(await stuck(), undefined);
  assert.deepEqual(await send("key-star", "stuck"), { ok: true, did: null, said: "", again: null, hold: null, holding: false });
  await send("key-1", "stuck");
  assert.deepEqual(await stuck(), ["key-star", "key-1"]);
  assert.equal((await app.inject({ url: "/wall/jarvis", headers: hub })).json().page ?? null, null, "nothing on the wall moved");
  assert.equal((await send("key-3")).did, "open-page", "another key still works");
  await send("key-star", "free");
  assert.deepEqual(await stuck(), ["key-1"]);
  await app.close();

  const { presses, ran, clock } = rig({ locked: () => true });
  const say = (n: number, action: Press["action"], boot = "bootbootboot") => presses.press(pad, { boot, n, ago: 0, button: "key-star", action });
  assert.equal((await say(1, "stuck")).ok, true);
  assert.deepEqual([presses.heard(pad.id).stuck, presses.heard(pad.id).seen, presses.live(pad.id, 0).presses, ran], [["key-star"], [], [], []]);
  clock.now += stuckForMs - 1;
  assert.deepEqual(presses.heard(pad.id).stuck, ["key-star"]);
  clock.now += 1;
  assert.equal(presses.heard(pad.id).stuck, undefined, "a pad that was unplugged with a key stuck isn't said to be stuck for ever");
  await say(2, "stuck");
  assert.deepEqual(presses.heard(pad.id).stuck, ["key-star"]);
  await say(1, "alive", "anotherboot1");
  assert.equal(presses.heard(pad.id).stuck, undefined, "a fresh start says for itself");
});

test("a gadget's options are handed down in what it reads, changed only by the phone's tap, kept in their own file and gone with the gadget", async () => {
  const { app, modes, dir, token, id } = await padApp();
  const mine = async () => (await app.inject({ url: "/gadgets/mine", headers: overHttps(token) })).json();
  assert.deepEqual((await mine()).options, { buzz: true, shifted: false });
  const put = (payload: object, who: object = tap) => app.inject({ method: "PUT", url: `/gadgets/${id}/options`, ...who, payload });
  for (const who of [{ headers: hub }, { headers: jarvis }, { cookies: phone }]) assert.deepEqual((await put({ buzz: false }, who)).json(), gadgetsFromPhone);
  assert.ok([401, 403].includes((await put({ buzz: false }, { headers: overHttps(token) })).statusCode), "a gadget can't change its own options");
  for (const bad of [{}, { buzz: "off" }, { nope: true }, [true], { buzz: false, more: 1 }]) assert.deepEqual((await put(bad)).json(), optionsShape, JSON.stringify(bad));
  await modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  assert.deepEqual((await put({ buzz: false })).json(), gadgetsGuest);
  await modes.set({ mode: "normal", by: "phone", until: null }, new Date());
  const changed = await put({ buzz: false });
  assert.deepEqual([changed.statusCode, changed.json()], [200, { id, options: { buzz: false, shifted: false } }]);
  assert.deepEqual((await mine()).options, { buzz: false, shifted: false });
  assert.deepEqual((await app.inject({ url: "/gadgets", ...tap })).json().gadgets[0].options, { buzz: false, shifted: false });
  assert.deepEqual((await app.inject({ url: "/gadgets/pico", ...tap })).json().options, gadgetOptions);
  assert.deepEqual(readOptions(await readFile(join(dir, "gadget-options.json"), "utf8")), { [id]: { buzz: false } });
  assert.equal((await app.inject({ method: "PUT", url: `/gadgets/${id}/parts`, ...tap, payload: { parts: ["keypad", "oled"] } })).statusCode, 200);
  assert.deepEqual((await mine()).options, { shifted: false }, "an option goes with its part");
  assert.deepEqual((await put({ buzz: true })).json(), optionsShape);
  assert.equal((await put({ shifted: true }, tap)).statusCode, 200);
  assert.equal((await app.inject({ method: "DELETE", url: `/gadgets/${id}`, ...tap })).statusCode, 200);
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.deepEqual(readOptions(await readFile(join(dir, "gadget-options.json"), "utf8")), {});
  await app.close();
  assert.deepEqual(optionsFor(["buzz"], { buzz: false, shifted: true }), { buzz: false });
  for (const bad of ["", "{}", JSON.stringify({ v: 1, options: { "Bad Id": {} } }), JSON.stringify({ v: 1, options: { "shortcuts-1": { nope: true } } }), JSON.stringify({ v: 2, options: {} })]) assert.equal(readOptions(bad), null);
  const off = await gadgetsApp();
  assert.deepEqual((await off.app.inject({ method: "PUT", url: "/gadgets/pad-1/options", ...tap, payload: { buzz: false } })).json(), optionsOff);
  await off.app.close();
  const locked = await padApp({}, { locked: true });
  assert.deepEqual((await locked.app.inject({ method: "PUT", url: `/gadgets/${locked.id}/options`, ...tap, payload: { buzz: false } })).json(), gadgetsLocked);
  await locked.app.close();
});
