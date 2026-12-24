import assert from "node:assert/strict";
import { test } from "node:test";
import { guideById } from "./guides.js";
import { createWalk, idleMs, isColour, pickOf } from "./walk.js";

test("nothing is open until one is started, and starting says the first step and lights its part", () => {
  const walk = createWalk();
  assert.equal(walk.open(), null);
  assert.equal(walk.circuit(), null);
  assert.equal(walk.move("next"), null);
  assert.equal(walk.show("red"), null);
  assert.equal(walk.close(), null);
  assert.equal(walk.start("the kettle"), null);
  const started = walk.start("room board");
  assert.ok(started);
  assert.match(started.say, /^The room board, in 19 steps\. Say next step when each is done\. Step 1\. Seat the Pico/);
  assert.deepEqual({ ...started.view, say: "", done: "" }, { guide: "room", title: "The room board", step: 1, of: 19, id: "pico", short: "Seat the Pico", say: "", done: "", show: { kind: "board", name: "Room sensor board" }, flash: { what: "part", id: "pico1" }, key: 1, colours: ["red", "black", "blue", "green", "yellow"] });
  assert.equal(walk.circuit()?.code, "");
  assert.equal(walk.circuit()?.wires.length, 13);
});

test("next and back move one step and never past either end; again and where stay put; every move gets a new key so the wall pulses again", () => {
  const walk = createWalk();
  walk.start("door");
  const second = walk.move("next");
  assert.deepEqual([second?.view.step, second?.view.flash, second?.say.startsWith("Step 2 of 7. The door contact's two leads")], [2, { what: "part", id: "reed1" }, true]);
  const third = walk.move("next");
  assert.deepEqual([third?.view.step, third?.view.flash], [3, { what: "wire", id: "w1" }]);
  const again = walk.move("again");
  assert.equal(again?.say, third?.view.say);
  assert.ok((again?.view.key ?? 0) > (third?.view.key ?? 0));
  assert.equal(walk.move("where")?.say, "The door board, step 3 of 7. Done when: GP14 meets the contact.");
  assert.equal(walk.move("back")?.view.step, 2);
  assert.equal(walk.move("back")?.view.step, 1);
  const first = walk.move("back");
  assert.deepEqual([first?.view.step, first?.say.startsWith("This is the first step. ")], [1, true]);
  for (let turn = 0; turn < 6; turn += 1) walk.move("next");
  assert.equal(walk.open()?.step, 7);
  const end = walk.move("next");
  assert.deepEqual([end?.view.step, end?.say], [7, "That was the last step. Say stop the walk-through when you're finished."]);
  assert.deepEqual(walk.close(), { say: "Walk-through closed at step 7 of 7." });
  assert.equal(walk.open(), null);
});

test("a step can be gone to by its number, which counts as a move; one that isn't there says how many there are and moves nothing", () => {
  const walk = createWalk();
  assert.equal(walk.move("step", 3), null);
  walk.start("door");
  const gone = walk.move("step", 4);
  assert.deepEqual([gone?.view.step, gone?.view.short, gone?.view.flash, gone?.say.startsWith("Step 4 of 7. Black wire")], [4, "Black: ground", { what: "wire", id: "w2" }, true]);
  const key = gone?.view.key ?? 0;
  for (const wrong of [-1, 8, 2.5, undefined]) {
    const kept = walk.move("step", wrong);
    assert.deepEqual([kept?.view.step, kept?.view.key, kept?.say], [4, key, "There are 7 steps, and this is step 4."], String(wrong));
  }
  assert.equal(walk.move("step", 1)?.view.step, 1);
});

test("a colour with one wire is shown; with two, the one in the step is shown, else he is asked which, and his answer picks it", () => {
  const walk = createWalk();
  walk.start("room");
  const green = walk.show("green");
  assert.deepEqual([green?.kind, green?.kind === "shown" ? green.view.flash : null, green?.say], ["shown", { what: "wire", id: "w13" }, "The green wire runs from pin 15 to the motion sensor. It's flashing on the wall."]);
  const asked = walk.show("yellow");
  assert.deepEqual(asked, { kind: "ask", colour: "yellow", options: ["the one from pin 5 to the temperature sensor", "the one from the temperature sensor to the light sensor"], say: "There are 2 yellow wires. The one from pin 5 to the temperature sensor or the one from the temperature sensor to the light sensor?" });
  assert.deepEqual(walk.open()?.flash, { what: "wire", id: "w13" }, "asking changes nothing on the wall");
  for (const [said, wire] of [["the one to pin 5", "w5"], ["pin five", "w5"], ["the one from GP5", "w5"], ["the second one", "w9"], ["the light sensor one", "w9"], ["the first", "w5"]] as const) {
    const picked = walk.show("yellow", said);
    assert.deepEqual([picked?.kind, picked?.kind === "shown" ? picked.view.flash : null], ["shown", { what: "wire", id: wire }], said);
  }
  assert.equal(walk.show("yellow", "the temperature sensor one")?.kind, "ask", "both yellow wires touch it, so that doesn't choose");
  assert.equal(walk.show("yellow", "the nice one")?.kind, "ask");
  for (let turn = 0; turn < 11; turn += 1) walk.move("next");
  assert.equal(walk.open()?.id, "light-clock");
  const own = walk.show("yellow");
  assert.deepEqual([own?.kind, own?.kind === "shown" ? own.view.flash : null], ["shown", { what: "wire", id: "w9" }], "the step's own yellow wire");
  assert.deepEqual(walk.show("purple"), { kind: "none", say: "There's no purple wire on this one." });
  walk.start("door opener");
  assert.deepEqual(walk.show("red"), { kind: "none", say: "This step has no wires to show." });
});

test("picking goes by first or second, or by an end only one wire has", () => {
  const options = ["the one from pin 5 to ground", "the one from pin 15 to the plus rail"];
  assert.equal(pickOf(options, "the one to pin 5"), 0);
  assert.equal(pickOf(options, "ground"), 0);
  assert.equal(pickOf(options, "The plus rail, please."), 1);
  assert.equal(pickOf(options, "the other one"), 1);
  assert.equal(pickOf(options, "the one"), null);
  assert.equal(pickOf(options, "pin 1"), null);
  assert.equal(pickOf(options, ""), null);
  assert.equal(isColour("yellow"), true);
  assert.equal(isColour("pink"), false);
  assert.equal(isColour(3), false);
});

test("steps without a board show words or a small drawing, and a step may borrow another board", () => {
  const walk = createWalk();
  const started = walk.start("door-opener");
  assert.deepEqual([started?.view.show, started?.view.flash, started?.view.colours], [{ kind: "words", name: "The door opener" }, null, []]);
  assert.equal(walk.circuit(), null);
  const steps = guideById("door-opener")?.steps ?? [];
  for (let turn = 0; turn < steps.findIndex((step) => step.id === "relay"); turn += 1) walk.move("next");
  assert.deepEqual([walk.open()?.show, walk.open()?.flash], [{ kind: "diagram", name: "The small relay's resting contact" }, { what: "part", id: "sw1" }]);
  for (let turn = steps.findIndex((step) => step.id === "relay"); turn < steps.findIndex((step) => step.id === "board"); turn += 1) walk.move("next");
  assert.deepEqual([walk.open()?.id, walk.open()?.show, walk.circuit()?.parts.some((part) => part.kind === "beam")], ["board", { kind: "board", name: "Doorway board" }, true]);
});

test("lockdown closes it and nothing starts while locked; one left alone for six hours closes itself; a new one replaces the old", () => {
  let locked = false;
  let at = 1_000_000;
  const walk = createWalk({ now: () => at, locked: () => locked });
  walk.start("door");
  walk.move("next");
  assert.equal(walk.start("window")?.view.guide, "window");
  assert.equal(walk.open()?.step, 1);
  at += idleMs - 1;
  assert.equal(walk.open()?.guide, "window");
  at += 2;
  assert.equal(walk.open(), null);
  walk.start("door");
  locked = true;
  assert.equal(walk.open(), null);
  assert.equal(walk.start("door"), null);
  locked = false;
  assert.equal(walk.open(), null, "it stays closed once the lockdown is over");
});

test("a walk-through on its last step counts as finished when it's closed, when another is started and when it's left for six hours, once each, and never from an earlier step or in a lockdown", () => {
  let locked = false;
  let at = 1_000_000;
  const done: [string, number][] = [];
  const walk = createWalk({ now: () => at, locked: () => locked, finished: (guide) => void done.push([guide.id, guide.at]) });
  const toLast = (name: string) => {
    walk.start(name);
    for (let turn = 1; turn < (guideById(name)?.steps.length ?? 0); turn += 1) walk.move("next");
  };
  toLast("door");
  walk.move("back");
  walk.start("window");
  assert.deepEqual(done, [], "left before the last step");
  toLast("door");
  walk.move("next");
  walk.start("window");
  assert.deepEqual(done, [["door", at]]);
  toLast("window");
  const left = at;
  at += idleMs + 1;
  assert.deepEqual([walk.open(), walk.open(), done.slice(1)], [null, null, [["window", left]]], "logged for when it was last touched");
  toLast("door");
  assert.ok(walk.close());
  assert.deepEqual([walk.close(), done.slice(2)], [null, [["door", at]]]);
  toLast("door");
  locked = true;
  assert.equal(walk.open(), null);
  assert.equal(done.length, 3);
});
