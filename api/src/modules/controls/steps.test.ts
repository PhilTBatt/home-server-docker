import assert from "node:assert/strict";
import { test } from "node:test";
import { moveOf } from "../gadgets/moves.js";
import { byOf, claimMs, createControls, mostScreens, mostSteps, readScreen, screenGoneMs, stepDos, stepKeptMs, type PressedBy, type ScreenSays } from "./steps.js";

const start = 1_000_000;
const tv = "tvscreen01";
const other = "otherscrn1";
const pad: PressedBy = { gadget: { id: "pad-1", kind: "pad", name: "Sofa pad" }, button: "a" };
const saying = (more: Partial<ScreenSays> = {}): ScreenSays => ({ step: null, hidden: false, usedMs: null, drawer: null, on: null, ask: null, ...more });

function rig() {
  const stirs = { count: 0 };
  const controls = createControls({ stir: () => void stirs.count++, boot: "0a1b2c3d" });
  const look = (id: string, at: number, more: Partial<ScreenSays> = {}) => controls.polled(id, saying(more), at)(at);
  const press = (at: number, more: Partial<Parameters<typeof controls.press>[0]> = {}) => controls.press({ do: "choose", from: pad, at, ...more });
  const dos = (id: string, at: number) => controls.view(id, at, null).steps?.map((one) => one.n);
  return { controls, look, press, dos, stirs };
}

test("a step goes only to the screen that leads, says how old it is, and every press wakes the screens once", () => {
  const { controls, look, press, stirs } = rig();
  look(tv, start);
  look(other, start + 1);
  assert.equal(controls.lead(start + 1), other, "the one opened last");
  assert.equal(press(start + 100), 1);
  assert.equal(press(start + 150, { do: "used", from: null, name: "Home", away: true }), 2);
  assert.equal(stirs.count, 2);
  assert.deepEqual(controls.view(other, start + 200, { id: "0a1b2c3d", can: true }), { boot: "0a1b2c3d", n: 2, lead: true, steps: [{ n: 1, do: "choose", agoMs: 100 }, { n: 2, do: "used", agoMs: 50, name: "Home", away: true }], by: null, ask: { id: "0a1b2c3d", can: true } });
  assert.deepEqual(controls.view(tv, start + 200, { id: "0a1b2c3d", can: true }), { boot: "0a1b2c3d", n: 2, lead: false }, "one that doesn't lead is told no more than that, the question included");
  assert.deepEqual(controls.view("nosuchone", start + 200, null), { boot: "0a1b2c3d", n: 2, lead: false }, "and so is one that never asked");
  assert.equal(controls.count(), 2);
  assert.match(createControls({ stir: () => undefined }).view(tv, start, null).boot, /^[0-9a-f]{8}$/);
});

test("which screen leads follows the last one opened or used, never one that's hidden, and one that stops asking is gone after four seconds", () => {
  const { controls, look } = rig();
  assert.equal(controls.lead(start), null);
  assert.equal(controls.drawer(start), null);
  look(tv, start);
  look(other, start + 1000);
  look(tv, start + 2000);
  assert.equal(controls.lead(start + 2000), other, "only asking again doesn't take it back");
  look(tv, start + 2000, { usedMs: 500 });
  assert.equal(controls.lead(start + 2000), tv, "used after the other was opened");
  look(other, start + 2000, { usedMs: 700 });
  assert.equal(controls.lead(start + 2000), tv, "the other was used before that");
  look(tv, start + 2100, { usedMs: 90_000 });
  assert.equal(controls.lead(start + 2100), tv, "an older word never undoes a newer one");
  look(tv, start + 2200, { hidden: true, drawer: "menu", on: "fav-server" });
  assert.equal(controls.lead(start + 2200), other);
  assert.equal(controls.drawer(start + 2200), null, "a hidden screen's menu isn't up");
  look(tv, start + 2300, { drawer: "menu", on: "fav-server" });
  assert.deepEqual([controls.lead(start + 2300), controls.drawer(start + 2300)], [tv, { drawer: "menu", on: "fav-server" }], "shown again, it was still the last one used");
  look(other, start + 5000);
  assert.equal(controls.lead(start + 2300 + screenGoneMs - 1), tv);
  assert.equal(controls.lead(start + 2300 + screenGoneMs), other);
  assert.equal(controls.lead(start + 5000 + screenGoneMs), null);
});

test("a screen waiting on the hub is there for as long as it waits, and only its last ask leaving starts the clock", () => {
  const { controls } = rig();
  const first = controls.polled(tv, saying(), start);
  assert.equal(controls.lead(start + 20_000), tv);
  const second = controls.polled(tv, saying(), start + 20_000);
  first(start + 20_001);
  first(start + 20_002);
  assert.equal(controls.lead(start + 60_000), tv, "the second is still waiting, however often the first says it left");
  second(start + 60_000);
  assert.equal(controls.lead(start + 60_000 + screenGoneMs - 1), tv);
  assert.equal(controls.lead(start + 60_000 + screenGoneMs), null);
});

test("no more than so many screens are kept: those that have gone make room first, then the one used longest ago", () => {
  const { controls, look } = rig();
  const id = (n: number) => `screen${String(n).padStart(4, "0")}`;
  for (let n = 0; n < mostScreens; n++) controls.polled(id(n), saying(), start + n);
  controls.polled(id(0), saying({ usedMs: 0 }), start + 50);
  controls.polled(id(mostScreens), saying({ hidden: true }), start + 60);
  assert.equal(controls.lead(start + 60), id(0));
  controls.polled(id(0), saying({ hidden: true, usedMs: 0 }), start + 70);
  for (let n = mostScreens - 1; n > 1; n--) {
    assert.equal(controls.lead(start + 80), id(n));
    controls.polled(id(n), saying({ hidden: true }), start + 80);
  }
  assert.equal(controls.lead(start + 90), null, "the second one opened was the oldest, so it was let go for the new one");
  const gone = rig();
  for (let n = 0; n < mostScreens; n++) gone.look(id(n), start + n);
  look(tv, start);
  gone.look(tv, start + 100 + screenGoneMs);
  assert.deepEqual([gone.controls.lead(start + 100 + screenGoneMs), gone.controls.view(id(3), start + 100 + screenGoneMs, null).lead], [tv, false]);
});

test("a press is claimed once, by the screen that leads, within three seconds, and never one that no gadget made", () => {
  const { controls, look, press } = rig();
  look(other, start);
  look(tv, start + 1);
  const n = press(start + 10, { do: "more" });
  assert.equal(controls.claim(n, other, start + 20), null, "not the screen that leads");
  assert.equal(controls.claim(n, "nosuchone", start + 20), null);
  assert.deepEqual(controls.claim(n, tv, start + 20), { ...pad, do: "more" }, "and the wrong screen's try doesn't use it up");
  assert.equal(controls.claim(n, tv, start + 21), null, "once");
  assert.equal(controls.claim(press(start + 30, { do: "used", from: null }), tv, start + 31), null, "a move the hub ran by itself isn't a press to choose with");
  assert.equal(controls.claim(99, tv, start + 31), null);
  const kept = press(start + 40);
  controls.polled(tv, saying(), start + 40);
  assert.ok(controls.claim(kept, tv, start + 40 + claimMs));
  const late = press(start + 50);
  assert.equal(controls.claim(late, tv, start + 51 + claimMs), null, "too late");
  controls.polled(tv, saying({ hidden: true }), start + 60);
  assert.equal(controls.claim(press(start + 60), tv, start + 60), null, "with the screen hidden it's the other one's press");
});

test("a step more than two seconds old is never handed over, one that's been dealt with isn't sent again, and only the newest are kept", () => {
  const { controls, look, press, dos } = rig();
  look(tv, start);
  const wait = controls.polled(tv, saying({ step: 0 }), start);
  press(start);
  press(start + 500);
  assert.deepEqual(dos(tv, start + 500), [1, 2]);
  assert.deepEqual(dos(tv, start + stepKeptMs), [1, 2]);
  assert.deepEqual(dos(tv, start + stepKeptMs + 1), [2]);
  wait(start + 500);
  look(tv, start + 600, { step: 1 });
  assert.deepEqual(dos(tv, start + 600), [2]);
  look(tv, start + 700, { step: 2 });
  assert.deepEqual(dos(tv, start + 700), []);
  for (let one = 0; one < mostSteps + 5; one++) press(start + 1000);
  const seen = dos(tv, start + 1000) as number[];
  assert.deepEqual([seen.length, seen.at(-1)], [mostSteps, controls.count()]);
  assert.equal(controls.claim((seen[0] ?? 0) - 1, tv, start + 1000), null, "one pushed out can't be claimed either");
  assert.equal(controls.view(tv, start + 900, null).steps?.[0]?.agoMs, 0, "a clock that went back a little isn't an age below nothing");
});

test("a screen that doesn't know the count, or knows one from before the hub started again, gets the presses made after it asked and none from before", () => {
  const { controls, look, press, dos } = rig();
  look(tv, start);
  press(start);
  controls.polled(tv, saying(), start + 10);
  assert.deepEqual(dos(tv, start + 10), []);
  press(start + 20);
  assert.deepEqual(dos(tv, start + 20), [2], "made while it waited");
  controls.polled(tv, saying({ step: 37 }), start + 30);
  assert.deepEqual(dos(tv, start + 30), []);
  press(start + 40);
  assert.deepEqual(dos(tv, start + 40), [3], "a count left from the last start doesn't hide this one's presses");
});

test("the strip is told which thing pressed last and what its buttons are set to, each move by its plain name too, and a button that does nothing left out", () => {
  const by = byOf("pad", { a: { press: { move: "pick" } }, b: { press: { move: "close" }, hold: { move: "home" } }, x: {}, share: { press: { move: "music-playlist", with: "spotify:playlist:0123456789abcdefghijAB" } }, ls: { turn: { move: "louder" } } });
  assert.deepEqual(by, { kind: "pad", buttons: { a: { press: "pick" }, b: { press: "close", hold: "home" }, share: { press: "music-playlist" } }, names: { pick: "Choose what's highlighted", close: "Back", home: "Home", "music-playlist": "Play a playlist" } }, "and never what a move is given: the playlist's own address stays on the hub");
  assert.deepEqual(byOf("pad", { a: { press: { move: "long-gone" } } }).names, { "long-gone": "Nothing now" });
  const { controls, look, press } = rig();
  look(tv, start);
  press(start, { by });
  press(start, { do: "used", from: null, name: moveOf("home")?.name });
  assert.deepEqual(controls.view(tv, start, null).by, by, "a press that says nothing about its buttons leaves the last ones");
  press(start, { by: { kind: "touch", buttons: {} } });
  assert.deepEqual(controls.view(tv, start, null).by, { kind: "touch", buttons: {} });
});

test("a screen names itself in one exact shape: one that says none of it is an older page, and anything half said is refused", () => {
  assert.equal(readScreen({}), null);
  assert.equal(readScreen({ after: "-1", more: "yes", private: "calendar" }), null, "what an older page sends is not a name");
  assert.deepEqual(readScreen({ screen: tv }), { id: tv, says: saying() });
  assert.deepEqual(readScreen({ screen: tv, step: "12", hidden: "yes", used: "340", drawer: "menu", on: "timer-10", ask: "0a1b2c3d" }), { id: tv, says: { step: 12, hidden: true, usedMs: 340, drawer: "menu", on: "timer-10", ask: "0a1b2c3d" } });
  for (const drawer of ["menu", "sheet", "buttons"]) assert.notEqual(readScreen({ screen: tv, drawer }), "wrong", drawer);
  for (const bad of [{ step: "1" }, { hidden: "yes" }, { ask: "0a1b2c3d" }, { screen: "" }, { screen: "short01" }, { screen: "UPPERCASE1" }, { screen: "x".repeat(17) }, { screen: "tv screen1" }, { screen: [tv, other] }, { screen: tv, step: "-1" }, { screen: tv, step: "1.5" }, { screen: tv, step: "" }, { screen: tv, step: "1".repeat(13) }, { screen: tv, step: ["1", "2"] }, { screen: tv, used: "now" }, { screen: tv, hidden: "no" }, { screen: tv, hidden: "" }, { screen: tv, drawer: "" }, { screen: tv, drawer: "cupboard" }, { screen: tv, on: "Fav Server" }, { screen: tv, on: "x".repeat(41) }, { screen: tv, on: "" }, { screen: tv, ask: "xyz" }, { screen: tv, ask: "0A1B2C3D" }]) assert.equal(readScreen(bad), "wrong", JSON.stringify(bad));
  assert.equal(new Set(stepDos).size, stepDos.length);
});
