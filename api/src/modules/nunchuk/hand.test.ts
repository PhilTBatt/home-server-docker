import assert from "node:assert/strict";
import { test } from "node:test";
import { createSession, type Session } from "../drive/session.js";
import { bend, buttons, type SticksReply } from "../drive/shared.js";
import { notInGuestSaid } from "../gadgets/house-moves.js";
import type { RunDone } from "../gadgets/moves.js";
import { againFirstMs, againMs, createHand, degreesOf, goneMs, heldGoneMs, pointerOff, tapMostMs, type HandDoes, type HandSticks } from "./hand.js";
import { usualChoice, type Choice } from "./sets.js";

const fine: RunDone = { ok: true, said: "Done" };
const tilted = (degrees: number) => bend(degrees, 4, 35);

function rig(start: { choice?: Partial<Choice>; page?: string; drawer?: boolean; on?: boolean; wand?: boolean } = {}) {
  let at = 1_000_000;
  let n = 0;
  const did: string[] = [];
  const session: Session = createSession({ now: () => at });
  const heard: { go: boolean; drive: number; slide: number; spin: number; buttons: number }[] = [];
  const state = { choice: { ...usualChoice, ...start.choice }, page: start.page ?? null, drawer: start.drawer === true, wall: false, places: null as { lit: boolean } | null, wand: start.wand !== false, guest: false, spot: { x: 0, y: 0 }, answer: fine };
  const say = (what: string) => {
    did.push(what);
    return Promise.resolve(state.answer);
  };
  const does: HandDoes = {
    session: { isOn: session.isOn, look: session.look, sticks: (who, name, { go, drive, slide, spin, buttons: down, ...rest }): SticksReply => (heard.push({ go, drive, slide, spin, buttons: down }), session.sticks(who, name, { go, drive, slide, spin, buttons: down, ...rest })) },
    choice: () => state.choice,
    guest: () => state.guest,
    drawer: () => state.drawer,
    wall: () => state.wall,
    places: () => state.places,
    elsewhere: () => void did.push("elsewhere"),
    page: () => state.page,
    music: () => true,
    step: (what) => say(what),
    run: (move) => say(move),
    volume: (steps) => say(`volume ${steps > 0 ? "+" : ""}${steps}`),
    like: () => say("like"),
    pointer: { on: () => state.wand, at: () => state.spot, move: (x, y) => void (state.spot = { x, y }), tap: () => (did.push("click"), fine) },
    now: () => at,
  };
  const hand = createHand(does);
  const from = { who: "nunchuk-1", id: "nunchuk-1", name: "Nunchuk" };
  const send = (more: Partial<HandSticks> = {}, ms = 50) => {
    at += ms;
    return hand.take(from, { v: 1, boot: "9f3a1c2e", n: (n += 1), kind: "nunchuk", go: false, drive: 0, slide: 0, spin: 0, buttons: 0, y: 0, ...more });
  };
  const all = () => did.splice(0);
  if (start.on === true) session.start("real");
  send();
  return { hand, from, send, state, session, heard, all, pass: (ms: number) => (at += ms), last: () => heard.at(-1) };
}

test("with nothing pinned it follows the screen, a pin holds whatever's on, and the wall's menu being up always wins so he can get out", () => {
  const it = rig();
  const set = (more: Partial<typeof it.state>) => (Object.assign(it.state, more), it.send().set);
  assert.deepEqual([set({}), set({ page: "music" }), set({ page: "server" }), set({ page: "music", drawer: true })], ["menus", "music", "menus", "menus"]);
  assert.deepEqual([set({ drawer: false, choice: { pin: "pointer", steer: "tilt" } }), set({ drawer: true }), set({ drawer: false, page: null, choice: { pin: "music", steer: "tilt" } })], ["pointer", "menus", "music"]);
  it.session.start("real");
  assert.equal(it.send().set, "music", "a pin holds in drive mode too");
  it.session.menu(true);
  assert.equal(it.send().set, "robot", "but drive mode's own menu is worked by it, or he couldn't undo the pin there");
  it.session.menu(false);
  assert.equal(set({ choice: { ...usualChoice } }), "robot");
});

test("menus: the stick moves once, then again while it's held; it needs letting go before a new screen's set takes it", () => {
  const it = rig();
  it.send({ y: 0.5 });
  assert.deepEqual(it.all(), [], "not far enough");
  it.send({ y: 0.9 });
  it.send({ y: 0.9 });
  assert.deepEqual(it.all(), ["up"]);
  it.send({ y: 0.9 }, againFirstMs - 60);
  assert.deepEqual(it.all(), []);
  it.send({ y: 0.9 }, 20);
  it.send({ y: 0.9 }, againMs);
  assert.deepEqual(it.all(), ["up", "up"]);
  it.send({ y: 0.4 }, againMs);
  assert.deepEqual(it.all(), ["up"], "still held till it's nearly back");
  it.send();
  it.send({ spin: -1 });
  it.send({ spin: 1 });
  it.send();
  it.send({ y: -1, spin: 0.3 });
  assert.deepEqual(it.all(), ["left", "right", "down"]);
  it.state.page = "music";
  it.send({ spin: 1 }, 600);
  it.send({ spin: 1 }, 600);
  assert.deepEqual(it.all(), [], "a push that was for the last set does nothing in this one");
  it.send();
  it.send({ spin: 1 });
  assert.deepEqual(it.all(), ["music-next"]);
});

test("menus: a tap of Z picks as it's let go, Z and a lean turns pages one at a time and never picks, C goes back and held is the menu", () => {
  const it = rig();
  it.send({ go: true });
  assert.deepEqual(it.all(), []);
  it.send();
  assert.deepEqual(it.all(), ["choose"]);
  it.send({ slide: 1, drive: -1 });
  assert.deepEqual(it.all(), [], "tilting it without Z does nothing");
  it.send({ go: true, slide: 0.1 });
  it.send({ go: true, slide: 0.6 });
  it.send({ go: true, slide: 0.9 });
  it.send({ go: true, slide: 0.1 });
  it.send({ go: true, slide: -0.5 });
  it.send({ slide: -0.5 });
  assert.deepEqual(it.all(), ["next-page", "previous-page"]);
  it.send({ buttons: buttons.swap });
  it.send({ buttons: buttons.swap });
  it.send();
  it.send({ buttons: buttons.menu });
  assert.deepEqual(it.all(), ["back", "menu"]);
  it.state.drawer = true;
  it.send();
  it.send({ go: true });
  it.send({ go: true, slide: 0.8 });
  it.send();
  assert.deepEqual(it.all(), [], "no pages turn behind the menu");
});

test("a Z that was down before the hub heard it, or across a gap, picks nothing", () => {
  const it = rig();
  it.send({ go: true });
  it.send({}, heldGoneMs + 1);
  assert.deepEqual(it.all(), []);
  it.send({ go: true }, goneMs + 1);
  it.send();
  assert.deepEqual(it.all(), []);
  it.send({ go: true });
  it.send();
  assert.deepEqual(it.all(), ["choose"]);
});

test("a Z held a while and let go, or dropped by a page that lost its place, picks nothing", () => {
  const it = rig();
  it.send({ go: true });
  for (let gone = 0; gone <= tapMostMs; gone += 100) it.send({ go: true }, 100);
  it.send();
  assert.deepEqual(it.all(), []);
});

test("with guests here no set does anything, and pressing one says why", () => {
  for (const choice of [{}, { pin: "music" as const }, { pin: "pointer" as const }]) {
    const it = rig({ choice, on: true });
    it.state.guest = true;
    it.send({ go: true, drive: 1, slide: 1, y: 1 });
    it.send({ y: 1, spin: 1 });
    it.send({ buttons: buttons.menu });
    it.send();
    assert.deepEqual([it.all(), it.state.spot, it.heard.some((one) => one.go || one.drive !== 0 || one.buttons !== 0)], [[], { x: 0, y: 0 }, false]);
    assert.deepEqual(it.hand.view().said, { text: notInGuestSaid, ok: false });
  }
});

test("one lying on the table is heard but isn't in use", () => {
  const it = rig();
  it.send({ drive: -1, slide: 0.8 });
  assert.deepEqual([it.hand.view().heardMs, it.hand.view().usedMs], [0, null]);
  it.send({ y: 1 });
  it.send({ drive: -1 }, 400);
  assert.deepEqual([it.hand.view().heardMs, it.hand.view().usedMs], [0, 400]);
});

test("music: skip once a push, volume again and again, Z plays or pauses, rolled like a knob it's the volume and doesn't, and C likes it", () => {
  const it = rig({ page: "music" });
  it.send({ spin: 1 });
  it.send({ spin: 1 }, againFirstMs);
  it.send({ spin: 1 }, againFirstMs);
  it.send();
  it.send({ spin: -1 });
  it.send();
  assert.deepEqual(it.all(), ["music-next", "music-previous"]);
  it.send({ y: 1 });
  it.send({ y: 1 }, againFirstMs);
  it.send();
  it.send({ y: -1 });
  it.send();
  assert.deepEqual(it.all(), ["volume +1", "volume +1", "volume -1"]);
  it.send({ go: true });
  it.send();
  assert.deepEqual(it.all(), ["music-play-pause"]);
  it.send({ go: true, slide: tilted(10) });
  it.send({ go: true, slide: tilted(12) });
  it.send({ go: true, slide: tilted(21) });
  it.send({ go: true, slide: tilted(21) });
  it.send({ go: true, slide: tilted(6) });
  it.send();
  assert.deepEqual(it.all(), ["volume +2", "volume -2"]);
  it.send({ buttons: buttons.swap });
  it.send();
  it.send({ buttons: buttons.menu });
  assert.deepEqual(it.all(), ["like", "menu"]);
});

test("the bend the Pico puts on a tilt is undone to the degree", () => {
  for (const degrees of [-35, -20, -5, 0, 8, 15, 30, 35]) assert.ok(Math.abs(degreesOf(tilted(degrees)) - degrees) < 0.2, `${degrees} came back ${degreesOf(tilted(degrees))}`);
});

test("pointer: the stick moves it at a steady speed and never off the edge, Z clicks, Z and a tilt aims from where it was, and with the wand off it says so", () => {
  const it = rig({ choice: { pin: "pointer" } });
  it.send({ spin: 1, y: 1 });
  assert.deepEqual([it.state.spot.x, it.state.spot.y].map((one) => Math.round(one * 100)), [8, -8], "up is up the screen");
  for (let turn = 0; turn < 40; turn++) it.send({ spin: 1, y: 0 });
  assert.equal(it.state.spot.x, 1);
  it.send({ go: true, drive: 0, slide: tilted(6) });
  it.send({ go: true, drive: 0, slide: tilted(8) });
  it.send();
  assert.deepEqual(it.all(), ["click"], "a hand that shakes a little still clicks");
  it.send({ go: true });
  it.send({ go: true, slide: tilted(-25), drive: tilted(12) });
  assert.deepEqual([Math.round(it.state.spot.x * 100), Math.round((it.state.spot.y + 0.08) * 100)], [0, -48]);
  it.send();
  assert.deepEqual(it.all(), []);
  it.state.wand = false;
  it.send({ spin: -1 });
  assert.equal(Math.round(it.state.spot.x * 100), 0);
  it.send({ go: true });
  it.send();
  assert.deepEqual(it.all(), []);
});

test("a refusal is kept a few seconds for the phone to show", async () => {
  const it = rig({ choice: { pin: "pointer" }, wand: false });
  it.send({ go: true });
  it.send();
  await new Promise((done) => setImmediate(done));
  assert.deepEqual(it.hand.view().said, { text: pointerOff, ok: false });
  it.pass(6_000);
  assert.equal(it.hand.view().said, null);
});

test("robot: tilt drives to begin with, the stick when that's chosen, and nothing on the wall or the music moves", () => {
  const it = rig({ on: true });
  it.send({ go: true, drive: 0.5, slide: 0.2, spin: 0.3, y: 1 });
  assert.deepEqual(it.last(), { go: true, drive: 0.5, slide: 0.2, spin: 0.3, buttons: 0 });
  it.state.choice = { pin: "auto", steer: "stick" };
  it.send({ go: true, drive: 0.5, slide: 0.2, spin: 0.3, y: 1 });
  assert.deepEqual(it.last(), { go: true, drive: 1, slide: 0, spin: 0.3, buttons: 0 });
  it.send({ buttons: buttons.swap | buttons.faster });
  assert.deepEqual([it.last()?.go, it.last()?.buttons], [false, buttons.swap | buttons.faster]);
  it.send({ y: 0.9, buttons: buttons.menu });
  assert.equal(it.last()?.drive, 0, "a push it had as the menu opened isn't a push in it");
  it.send();
  it.session.menu(true);
  it.send({ drive: 1, y: -0.8, spin: 1 });
  assert.deepEqual(it.last(), { go: false, drive: -0.8, slide: 0, spin: 0, buttons: 0 }, "in its menu the stick moves the highlight, and tilting it doesn't");
  assert.deepEqual(it.all(), []);
});

test("the set never changes while Z has the robot going, the robot stops the moment Z's let go, and a Z that was held when the set changed drives nothing", () => {
  const it = rig({ on: true });
  it.send({ go: true, drive: 1 });
  assert.equal(it.session.look().driver?.go, true);
  it.state.choice = { pin: "music", steer: "tilt" };
  assert.equal(it.send({ go: true, drive: 1 }).set, "robot");
  assert.equal(it.last()?.go, true);
  assert.equal(it.send({ drive: 1 }).set, "music");
  assert.deepEqual([it.last()?.go, it.session.order().go], [false, false]);
  it.send({ go: true, drive: 1 });
  it.state.choice = { ...usualChoice };
  assert.equal(it.send({ go: true, drive: 1 }).set, "music");
  assert.equal(it.last()?.go, false, "Z in the music set never reaches the robot");
  it.send();
  it.send({ go: true, drive: 1 });
  assert.equal(it.last()?.go, true);
  it.session.stop("asked");
  assert.equal(it.send({ go: true }).set, "menus");
  it.session.start("real");
  it.send({ go: true, drive: 1 });
  assert.equal(it.last()?.go, false, "drive mode came on with Z down");
  it.send({ go: true, drive: 1 });
  assert.equal(it.last()?.go, false);
  it.send();
  it.send({ go: true, drive: 1 });
  assert.equal(it.last()?.go, true);
});

test("with a set pinned in drive mode holding C still opens drive mode's menu, and a message that comes twice or late does nothing", () => {
  const it = rig({ on: true, choice: { pin: "music" } });
  it.send({ buttons: buttons.menu | buttons.faster });
  assert.deepEqual([it.session.look().menu, it.session.setup().top, it.all()], [true, 60, []]);
  const other = rig();
  const old: HandSticks = { v: 1, boot: "9f3a1c2e", n: 1, kind: "nunchuk", go: false, drive: 0, slide: 0, spin: 0, buttons: buttons.swap, y: 1 };
  other.hand.take(other.from, old);
  assert.deepEqual(other.all(), []);
});

test("from the hub app it works the app: each move goes back in the answer once, and nothing on the wall is touched", () => {
  const it = rig();
  const app = (more: Partial<HandSticks> = {}, ms = 50) => it.send({ at: "app", ...more }, ms);
  assert.deepEqual([app().set, app().app], ["app", undefined]);
  assert.deepEqual([app({ y: -0.9 }).app, app({ y: -0.9 }).app, app({ y: -0.9 }, againFirstMs).app, app().app], [["down"], undefined, ["down"], undefined]);
  assert.deepEqual([app({ spin: 0.9 }).app, app().app, app({ go: true }).app, app().app], [["right"], undefined, undefined, ["choose"]]);
  assert.deepEqual([app({ go: true }).app, app({ go: true, slide: 0.5 }).app, app({ go: true, slide: 0.5 }).app, app({ go: true, slide: -0.5 }).app, app({ go: true }).app, app({ go: true, slide: -0.5 }).app, app().app], [undefined, ["next"], undefined, undefined, undefined, ["previous"], undefined]);
  assert.deepEqual([app({ buttons: buttons.swap }).app, app().app, app({ buttons: buttons.menu }).app], [["back"], undefined, ["more"]]);
  app({ go: true });
  assert.equal(app({}, tapMostMs + 100).app, undefined, "held too long to be a tap");
  assert.deepEqual([it.all(), it.heard.every((one) => !one.go && one.drive === 0 && one.slide === 0)], [[], true]);
});

test("the app's Wall page works the wall while one's open and the app when none is, a pin on music or the pointer still holds, and drive mode always wins", () => {
  const it = rig();
  const set = (at: HandSticks["at"], more: Partial<typeof it.state> = {}) => (Object.assign(it.state, more), it.send({ at }).set);
  assert.deepEqual([set("app-wall", { wall: true }), set("app-wall", { wall: false }), set("app"), set(undefined)], ["menus", "app", "app", "menus"]);
  assert.deepEqual([set("app", { choice: { pin: "music", steer: "tilt" } }), set("app", { choice: { pin: "pointer", steer: "tilt" } }), set("app", { choice: { pin: "menus", steer: "tilt" } })], ["music", "pointer", "app"]);
  it.state.guest = true;
  assert.deepEqual([it.send({ at: "app", y: 1 }).app, it.send({ at: "app", buttons: buttons.swap }).app], [undefined, undefined]);
  Object.assign(it.state, { guest: false, choice: { ...usualChoice } });
  it.session.start("real");
  assert.equal(set("app"), "robot");
});

test("Z held as the app comes to the front picks nothing there, and one held in the app never drives", () => {
  const it = rig();
  it.send({ go: true });
  assert.deepEqual([it.send({ go: true, at: "app" }).set, it.send({ at: "app" }).app], ["menus", undefined]);
  it.send({ go: true, at: "app" });
  it.session.start("real");
  assert.equal(it.send({ go: true, at: "app", drive: 1 }).set, "app");
  assert.equal(it.last()?.go, false);
});

test("holding C in drive mode says on an open wall where the menu went, and says nothing with no wall open", () => {
  const it = rig({ on: true });
  it.state.wall = true;
  it.send({ buttons: buttons.menu });
  it.send({ buttons: buttons.menu });
  assert.deepEqual([it.all(), it.session.look().menu], [["elsewhere"], true]);
  it.send();
  it.state.wall = false;
  it.send({ buttons: buttons.menu });
  assert.deepEqual(it.all(), []);
});

test("in drive mode with the menus pinned, holding C in the app opens drive mode's menu and doesn't change the tab as well", () => {
  const it = rig({ on: true, choice: { ...usualChoice, pin: "menus" } });
  it.state.wall = true;
  assert.equal(it.send({ at: "app" }).set, "app");
  assert.equal(it.send({ at: "app", buttons: buttons.menu }).app, undefined);
  assert.deepEqual([it.session.look().menu, it.all()], [true, ["elsewhere"]]);
});

test("on the look with places along the top, Z and a lean is the next place, and passing over the music there doesn't stop him going on", () => {
  const it = rig();
  it.state.places = { lit: false };
  it.send({ go: true });
  it.send({ go: true, slide: 0.8 });
  it.send();
  it.send({ go: true });
  it.send({ go: true, slide: -0.8 });
  it.send();
  assert.deepEqual(it.all(), ["rb", "lb"]);
  Object.assign(it.state, { page: "music", places: { lit: true } });
  assert.equal(it.send({ spin: 1 }).set, "menus");
  assert.deepEqual(it.all(), ["right"]);
  it.state.places = { lit: false };
  assert.equal(it.send().set, "music", "Z on the place puts the highlight away, and then it's the music");
  const guide = () => it.hand.view().does.map((one) => one.does);
  assert.ok(guide().includes("Back to the places"));
  it.state.choice = { ...usualChoice, pin: "music" };
  assert.ok(!guide().includes("Back to the places"), "pinned, shutting the menu only goes back to the music");
  it.state.choice = { ...usualChoice };
  it.state.page = null;
  it.send();
  assert.ok(guide().includes("The place before, the next place"));
  Object.assign(it.state, { page: "music", places: null });
  assert.equal(it.send().set, "music");
  assert.ok(!guide().includes("Back to the places"));
});
