import assert from "node:assert/strict";
import { test } from "node:test";
import { guideById, shapeOf, type Guide } from "./guides.js";
import { starters } from "../circuits/starters.js";
import { guideFrom } from "./make.js";
import { cantWaitSay, createWalk, idleMs, isColour, lastSay, lastToGoSay, laterSay, mostWrong, mustGoFirstSay, pickOf, wrongMost, type Moved, type WalkView } from "./walk.js";

test("nothing is open until one is started, starting says the first step, and a part's step lights its part", () => {
  const walk = createWalk();
  assert.equal(walk.open(), null);
  assert.equal(walk.circuit(), null);
  assert.equal(walk.move("next"), null);
  assert.equal(walk.show("red"), null);
  assert.equal(walk.close(), null);
  assert.equal(walk.start("the kettle"), null);
  const started = walk.start("room board");
  assert.ok(started);
  assert.match(started.say, /^The room board, in 32 steps\. Say next step when each is done\. Step 1\. Lay out /);
  assert.deepEqual([started.view.id, started.view.kind, started.view.flash, started.view.need, started.view.mark], ["kit", "words", null, null, null]);
  walk.move("next");
  const seat = walk.move("next");
  assert.ok(seat);
  assert.deepEqual({ ...seat.view, say: "", done: "" }, { guide: "room", title: "The room board", step: 3, of: 32, id: "pico", short: "Seat the Pico", say: "", done: "", show: { kind: "board", name: "Room sensor board" }, flash: { what: "part", id: "pico1" }, key: 3, colours: ["red", "black", "blue", "green", "yellow"], kind: "part", need: seat.view.need, mark: seat.view.mark, board: "full" });
  assert.deepEqual([seat.view.need?.kind, seat.view.need?.name, seat.view.mark?.part, seat.view.mark?.holes.length, seat.view.mark?.wire], ["pico", "Pico", "pico1", 40, null]);
  assert.equal(walk.circuit()?.code, "");
  assert.equal(walk.circuit()?.wires.length, 13);
});

test("next and back move one step and never past either end; again and where stay put; every move gets a new key so the wall pulses again", () => {
  const walk = createWalk();
  walk.start("door");
  walk.move("next");
  walk.move("next");
  const second = walk.move("next");
  assert.deepEqual([second?.view.step, second?.view.flash, second?.say.startsWith("Step 4 of 19. Set the meter to beep")], [4, { what: "part", id: "reed1" }, true]);
  const third = walk.move("next");
  assert.deepEqual([third?.view.step, third?.view.flash], [5, { what: "wire", id: "w1" }]);
  const again = walk.move("again");
  assert.equal(again?.say, third?.view.say);
  assert.ok((again?.view.key ?? 0) > (third?.view.key ?? 0));
  assert.equal(walk.move("where")?.say, "The door board, step 5 of 19. Done when: Yellow is at the nineteenth pin from the USB on your side, the last but one, and in line with one of the contact's leads.");
  for (const step of [4, 3, 2, 1]) assert.equal(walk.move("back")?.view.step, step);
  const first = walk.move("back");
  assert.deepEqual([first?.view.step, first?.say.startsWith("This is the first step. ")], [1, true]);
  for (let turn = 0; turn < 18; turn += 1) walk.move("next");
  assert.equal(walk.open()?.step, 19);
  const end = walk.move("next");
  assert.deepEqual([end?.view.step, end?.say], [19, "That was the last step. Say stop the walk-through when you're finished."]);
  assert.deepEqual(walk.close(), { say: "Walk-through closed at step 19 of 19." });
  assert.equal(walk.open(), null);
});

test("going back once the power's in says to take it out first, before anything else", () => {
  const walk = createWalk();
  walk.beginGuide(guideFrom((starters.find((one) => one.id === "one-led") as (typeof starters)[number]).circuit, { id: "starter-one-led", title: "One LED" }));
  while (walk.open()?.id !== "expect") walk.move("next");
  assert.match(walk.move("back")?.say ?? "", /^Take the power out first\. Step 6 of 7\. Now the power\./);
  assert.match(walk.move("back")?.say ?? "", /^If the power's in, take it out first\. Step 5 of 7\. Still no power\./, "he may have had it in already");
  assert.match(walk.move("back")?.say ?? "", /^Step 4 of 7\. Before any power/);
  assert.match(walk.move("next")?.say ?? "", /^Step 5 of 7\. /);
});

test("a step can be gone to by its number, which counts as a move; one that isn't there says how many there are and moves nothing", () => {
  const walk = createWalk();
  assert.equal(walk.move("step", 3), null);
  walk.start("door");
  const gone = walk.move("step", 6);
  assert.deepEqual([gone?.view.step, gone?.view.short, gone?.view.flash, gone?.say.startsWith("Step 6 of 19. Black wire")], [6, "Black: ground", { what: "wire", id: "w2" }, true]);
  const key = gone?.view.key ?? 0;
  for (const wrong of [-1, 20, 2.5, undefined]) {
    const kept = walk.move("step", wrong);
    assert.deepEqual([kept?.view.step, kept?.view.key, kept?.say], [6, key, "There are 19 steps, and this is step 6."], String(wrong));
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
  while (walk.open()?.id !== "light-clock") assert.notEqual(walk.move("next")?.last, true);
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

test("a tick moves on only from the step it was made on: an older step's key does nothing, saying it again in between doesn't lose the tick, and the last step stays put", () => {
  const walk = createWalk();
  assert.equal(walk.done(1), null, "nothing open");
  const first = walk.start("door")?.view as WalkView;
  assert.equal(walk.done(first.key + 1), null, "a key that was never given out");
  const second = walk.done(first.key) as Moved;
  assert.deepEqual([second.view.step, second.say.startsWith("Step 2 of 19. ")], [2, true]);
  assert.equal(walk.done(first.key), null, "the same tick twice moves on once");
  assert.equal(walk.open()?.step, 2);
  walk.move("again");
  walk.show("yellow");
  assert.ok((walk.open()?.key ?? 0) > second.view.key);
  assert.equal(walk.done(second.view.key)?.view.step, 3, "the step hadn't changed, so its tick still counts");
  walk.move("back");
  walk.move("next");
  assert.equal(walk.done(second.view.key + 2), null, "a tick from before he went back and forward again");
  while (walk.open()?.step !== 19) walk.move("next");
  const end = walk.done(walk.open()?.key ?? 0);
  assert.deepEqual([end?.last, end?.view.step, end?.say], [true, 19, lastSay]);
});

test("next step with the number of an earlier step says where he is and moves nothing, and one with no number or this step's moves on", () => {
  const walk = createWalk();
  const first = walk.start("door")?.view as WalkView;
  walk.done(first.key, "bench");
  const late = walk.move("next", undefined, first.key, "voice");
  assert.deepEqual([late?.view.step, late?.late, late?.say], [2, true, `That's it. ${walk.open()?.say}`]);
  const second = walk.open() as WalkView;
  walk.move("again");
  assert.equal(walk.move("next", undefined, second.key, "voice")?.view.step, 3);
  assert.equal(walk.move("next", undefined, second.key, "voice")?.say, `Step 3 of 19. ${walk.open()?.say}`, "he moved that one on himself, so nothing calls it right");
  assert.equal(walk.move("next", undefined, undefined, "voice")?.view.step, 4);
  assert.equal(walk.move("next", undefined, 999, "voice")?.view.step, 5, "a number this hub never gave is no reason to stand still");
  assert.equal(walk.move("back", undefined, first.key, "voice")?.view.step, 4, "only next step minds");
});

test("a build that's held stops at the step before power however it's moved, opens there, says why, and goes on once it's let go", () => {
  const heard: string[] = [];
  const walk = createWalk();
  walk.onChange((view, why, by) => void heard.push(`${why} ${by} ${view?.step}`));
  const kinds = (): string[] => (walk.guide()?.steps ?? []).map((step) => shapeOf(walk.guide() as Guide, step).kind);
  walk.start("door");
  const power = kinds().indexOf("power") + 1;
  assert.ok(power > 2, kinds().join(" "));
  walk.hold("door", "Stop, take the power off.");
  while (walk.open()?.step !== power - 1) assert.equal(walk.move("next")?.held, undefined, "every step before it is as it was");
  heard.splice(0);
  for (const go of [() => walk.move("next", undefined, undefined, "voice"), () => walk.done(walk.open()?.key ?? 0, "bench"), () => walk.move("next", undefined, walk.open()?.key, "phone")]) {
    const held = go();
    assert.deepEqual([held?.held, held?.say, held?.view.step], [true, "Stop, take the power off.", power - 1]);
  }
  assert.deepEqual(heard.splice(0), [`held voice ${power - 1}`, `held bench ${power - 1}`, `held phone ${power - 1}`]);
  walk.close();
  const again = walk.beginGuide(guideById("door") as Guide, { index: power - 1, say: "Carrying on. Now the power." });
  assert.deepEqual([again?.view.step, again?.say], [power - 1, `${again?.view.title}. Step ${power - 1} of 19. ${again?.view.say}`]);
  walk.start("window");
  assert.equal(walk.move("next")?.held, undefined, "another build isn't");
  walk.start("door");
  walk.hold("door", null);
  while (walk.open()?.step !== power) assert.ok(walk.move("next")?.held === undefined);
});

test("whoever listens hears every change once, why and by whom, and one that throws stops nobody else", () => {
  let locked = false;
  let at = 1_000_000;
  const walk = createWalk({ now: () => at, locked: () => locked });
  const heard: string[] = [];
  walk.onChange(() => {
    throw new Error("no");
  });
  const off = walk.onChange((view, why, by) => void heard.push(`${why} ${by} ${view === null ? "nothing" : `${view.id} ${view.step}`}`));
  walk.start("door", "voice");
  walk.move("next", undefined, undefined, "phone");
  walk.done(walk.open()?.key ?? 0, "bench");
  walk.move("again", undefined, undefined, "voice");
  walk.show("black", undefined, "voice");
  walk.wrong("The yellow one was a hole out.");
  walk.close("phone");
  assert.deepEqual(heard.splice(0), ["opened voice kit 1", "moved phone breadboard 2", "moved bench pico 3", "moved voice pico 3", "shown voice pico 3", "noted other pico 3", "closed phone nothing"]);
  walk.start("door");
  walk.start("window");
  assert.deepEqual(heard.splice(0), ["opened other kit 1", "opened other kit 1"], "one replaced by another says only what's open now");
  at += idleMs + 1;
  walk.open();
  walk.open();
  assert.deepEqual(heard.splice(0), ["closed other nothing"]);
  walk.start("door");
  locked = true;
  walk.open();
  locked = false;
  assert.deepEqual(heard.splice(0), ["opened other kit 1", "closed other nothing"]);
  walk.start("door");
  walk.drop();
  walk.drop();
  assert.deepEqual(heard.splice(0), ["opened other kit 1", "closed other nothing"]);
  off();
  walk.start("door");
  assert.deepEqual(heard, []);
});

test("what he's got wrong is kept with the build: newest dozen, tidied and cut, and gone when another starts", () => {
  const walk = createWalk();
  walk.wrong("nothing open");
  assert.deepEqual(walk.wrongSoFar(), []);
  walk.start("door");
  walk.wrong("  The blue one\n was a hole out. ");
  walk.wrong("The blue one was a hole out.");
  walk.wrong("   ");
  assert.deepEqual(walk.wrongSoFar(), ["The blue one was a hole out."], "the same thing twice running is one mistake");
  walk.move("next");
  for (let turn = 0; turn < 20; turn += 1) walk.wrong(`${turn} ${"x".repeat(300)}`);
  assert.equal(walk.wrongSoFar().length, mostWrong);
  assert.ok(walk.wrongSoFar().every((one) => one.length <= wrongMost));
  walk.start("window");
  assert.deepEqual(walk.wrongSoFar(), []);
});

test("putting a step off shows another that can go in now, and it comes back before what hangs off it and before the checks", () => {
  const walk = createWalk();
  walk.start("room");
  const ids = (): string[] => (walk.guide()?.steps ?? []).map((step) => step.id);
  const upTo = (id: string): void => { while (walk.open()?.id !== id) if (walk.move("next")?.last === true) assert.fail(id); };
  assert.equal(walk.move("later")?.say, cantWaitSay, "laying out the kit can't wait");
  upTo("pico");
  assert.deepEqual([walk.move("later")?.say.slice(0, 49), walk.open()?.id], [`${laterSay} Step 3 of 32. The te`, "air"], "the Pico can wait for a sensor");
  assert.deepEqual(ids().slice(2, 5), ["air", "pico", "power"], "but it's back before the first wire that meets it");
  assert.equal(new Set(ids()).size, 32);
  walk.start("door");
  upTo("signal");
  const only = walk.move("later");
  assert.deepEqual([only?.view.id, ids().slice(3, 8)], ["ground", ["contact", "ground", "signal", "check", "look"]]);
  const last = (walk.move("next"), walk.move("later"));
  assert.deepEqual([last?.say, last?.view.id], [lastToGoSay, "signal"]);
  walk.move("next");
  assert.deepEqual([walk.move("later")?.say, walk.open()?.id], [cantWaitSay, "check"], "the checks are never put off");
  const lamp = guideFrom((starters.find((one) => one.id === "one-led") as (typeof starters)[number]).circuit, { id: "starter-one-led", title: "One LED" });
  walk.beginGuide(lamp);
  walk.move("later");
  assert.deepEqual([walk.open()?.id, ids()], ["led1", ["led1", "w1", "r1", "check", "look", "bat1", "expect"]]);
  walk.beginGuide({ ...lamp, steps: lamp.steps.filter((step) => step.id !== "r1") });
  assert.equal(walk.move("later")?.say, mustGoFirstSay, "the only thing left is a wire onto its leg");
  assert.equal(lamp.steps[0]?.id, "r1", "the guide it came from isn't changed");
});

const oneLed = (): Guide => guideFrom((starters.find((one) => one.id === "one-led") as (typeof starters)[number]).circuit, { id: "starter-one-led", title: "One LED" });

test("a step by its number never jumps past what's holding a build, and says why in the same words as next does", () => {
  const walk = createWalk();
  walk.beginGuide(oneLed());
  const power = (walk.guide()?.steps.findIndex((step) => step.kind === "power") ?? -1) + 1;
  walk.hold("starter-one-led", "Stop, take the power off.");
  const key = walk.open()?.key;
  for (const to of [power, power + 1]) {
    const held = walk.move("step", to, undefined, "phone");
    assert.deepEqual([held?.held, held?.say, held?.view.step, held?.view.key], [true, "Stop, take the power off.", 1, key], String(to));
  }
  assert.equal(walk.move("step", power - 2)?.view.step, power - 2, "up to it is as it was");
  assert.equal(walk.move("next")?.view.kind, "look");
  assert.deepEqual([walk.move("step", power)?.held, walk.move("next")?.held, walk.open()?.step], [true, true, power - 1]);
  walk.hold("starter-one-led", null);
  assert.equal(walk.move("step", power)?.view.step, power);
  walk.hold("starter-one-led", "Stop, power off for now.");
  assert.equal(walk.move("step", power + 1)?.held, true, "with the power in already it goes no further on");
  assert.equal(walk.move("back")?.view.step, power - 1, "but it goes back");
});

test("a step by its number never goes over the meter check or the look into the power, and says which step comes first", () => {
  const walk = createWalk();
  walk.start("door");
  const ids = (walk.guide()?.steps ?? []).map((step) => step.id);
  const [check, look, run] = [ids.indexOf("check") + 1, ids.indexOf("look") + 1, ids.indexOf("run") + 1];
  const key = walk.open()?.key;
  const over = walk.move("step", run);
  assert.deepEqual([over?.view.step, over?.view.key, over?.held, over?.say], [1, key, undefined, `Not yet. Step ${check} is the meter check, and it comes before any power.`]);
  assert.deepEqual([walk.move("step", look)?.say, walk.open()?.step], [over?.say, 1], "nor to the look, one step short of it, with the meter never out");
  walk.move("step", check);
  assert.deepEqual([walk.move("step", run + 1)?.say, walk.open()?.step], [`Not yet. Step ${look} is the look over the whole board, and it comes before any power.`, check]);
  walk.move("next");
  assert.equal(walk.move("step", run)?.view.step, run);
  assert.equal(walk.move("step", run + 1)?.view.step, run + 1, "once it's powered the rest are open");
  walk.move("apart");
  assert.deepEqual([walk.open()?.apart, walk.move("step", run)?.view.step], [true, 1], "taking it apart starts the checks again");
});

test("going back from a powered step says to take the power out first, by back, by number and by taking it apart alike", () => {
  const ways: [string, (walk: ReturnType<typeof createWalk>) => Moved | null][] = [["back", (walk) => walk.move("back")], ["step", (walk) => walk.move("step", 2)], ["apart", (walk) => walk.move("apart")]];
  for (const [name, go] of ways) {
    const walk = createWalk();
    walk.beginGuide(oneLed());
    while (walk.open()?.id !== "expect") walk.move("next");
    assert.match(go(walk)?.say ?? "", /^Take the power out first\. /, name);
    walk.beginGuide(oneLed());
    while (walk.open()?.kind !== "power") walk.move("next");
    assert.match(go(walk)?.say ?? "", /^If the power's in, take it out first\. /, name);
    walk.beginGuide(oneLed());
    walk.move("next");
    walk.move("next");
    assert.doesNotMatch(go(walk)?.say ?? "", /power out|take it out/, name);
  }
});

test("a build whose lead goes in and comes out again knows which it is: the pad's early steps ask for no power out, its later ones do, and a test that needs the power never asks", () => {
  const walk = createWalk();
  walk.start("shortcut-pad");
  const to = (id: string): Moved | null => {
    while (walk.open()?.id !== id) if (walk.move("next")?.last === true) assert.fail(id);
    return walk.move("back");
  };
  assert.match(to("rails")?.say ?? "", /^Step 8 of/, "its lead came out before the Pico was seated");
  assert.match(to("open")?.say ?? "", /^If the power's in, take it out first\. /);
  assert.match(to("turn")?.say ?? "", /^Step \d+ of \d+\. The small screen shows the pad's name/, "trying a key needs the power in");
  assert.match(to("base")?.say ?? "", /^Step /, "the lead's out for the motor");
  assert.match(to("power")?.say ?? "", /^If the power's in, take it out first\. /);
  walk.start("shortcut-pad");
  walk.hold("shortcut-pad", "Stop.");
  while (walk.move("next")?.held !== true) assert.ok((walk.open()?.step ?? 99) < 30);
  assert.equal(walk.guide()?.steps[walk.open()?.step ?? 0]?.id, "flash", "it stops short of the first lead that goes in");
});

test("going back a step while a board is being set up never says to take the power out, because Thonny needs its lead in", () => {
  for (const guide of ["room", "filament-box", "door", "window", "room-box"]) {
    const walk = createWalk();
    walk.start(guide);
    while (walk.open()?.id !== "again") if (walk.move("next")?.last === true) assert.fail(guide);
    assert.match(walk.move("back")?.say ?? "", /^Step \d+ of \d+\. Press Stop, /, guide);
    assert.match(walk.move("back")?.say ?? "", /^Step \d+ of \d+\. The Pico's lead is still in\. /, guide);
  }
});

test("a PC and a case keep moving as they did: no holds, no kinds, no board, and putting a step off isn't theirs", () => {
  const walk = createWalk();
  const heard: string[] = [];
  walk.onChange((view, why, by) => void heard.push(`${why} ${by} ${view?.step}`));
  const source = { what: "case" as const, id: "door", title: "The door board's case", steps: [{ id: "base", short: "The base", say: "Put the base down.", done: "It's down." }, { id: "power", short: "Plug it in", say: "Plug it in.", done: "It starts." }] };
  const begun = walk.begin(source, -1, "phone");
  assert.deepEqual([begun?.view.kind, begun?.view.need, begun?.view.mark, begun?.view.board, begun?.view.apart], ["words", null, null, null, true]);
  assert.deepEqual([walk.guide(), walk.place()?.guide], [null, null]);
  walk.hold("door", "Stop.");
  assert.equal(walk.move("next")?.held, undefined);
  assert.equal(walk.move("step", 2, undefined, "phone")?.view.step, 2);
  assert.equal(walk.move("back")?.say, "Step 1 of 2. Put the base down.");
  assert.equal(walk.move("later")?.say, cantWaitSay);
  assert.deepEqual(heard, ["opened phone 1", "moved other 1", "moved phone 2", "moved other 1"]);
  assert.equal(walk.done(walk.open()?.key ?? 0, "phone")?.view.step, 2);
});

test("the open guide itself travels with its place, written or made, so nothing has to look it up again", () => {
  const walk = createWalk();
  walk.start("door");
  assert.equal(walk.place()?.guide, guideById("door"));
  const made = oneLed();
  walk.beginGuide(made);
  assert.equal(walk.place()?.guide, made);
  walk.move("later");
  assert.deepEqual(walk.place()?.guide?.steps.map((step) => step.id), walk.place()?.source.steps.map((step) => step.id));
});
