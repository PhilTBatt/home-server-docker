import assert from "node:assert/strict";
import { test } from "node:test";
import { flatSize, lookScale } from "./flat.js";
import { flatOf, frameKeptMs, idleMs, lineFreshMs, lookWaitMs, pictureWaitMs, pointWaitMs, seenQuietMs, troubleAfterMs, unsureApartMs } from "./desk.js";
import { createLookCount, lookHeldMs, lookWorkMs, mostLooksADay } from "./looks.js";
import { benchGuide, benchRig, nothingWrong, type Rig } from "./test-rig.js";
import { createWalkLink } from "./walk-link.js";
import type { AskReply, LookPost, SeenPost } from "./types.js";
import * as words from "./words.js";

const squared = flatSize("half", lookScale.half);
const picture = { bytes: Buffer.from("a picture"), width: squared.width, height: squared.height };

function opened(options: Parameters<typeof benchRig>[0] = {}): Rig {
  const rig = benchRig(options);
  rig.open();
  if (options?.looksOn === true) rig.jarvisLooks();
  rig.see();
  rig.heard();
  return rig;
}

function look(rig: Rig, session: string, more: Partial<LookPost> = {}) {
  return rig.desk.look({ session, ask: "step", key: null, by: "asked", request: null, ...more }, picture, null, rig.at());
}

test("a picture that isn't the squared-up board is refused, but for a part in his hand or a printed piece, and a line said with the camera off doesn't ask to be answered", () => {
  const rig = benchRig({ looksOn: true });
  const session = rig.open();
  rig.jarvisLooks();
  rig.see();
  const room = { bytes: Buffer.from("the room"), width: 1280, height: 720 };
  const send = (ask: LookPost["ask"]) => rig.desk.look({ session, ask, key: null, by: "asked", request: null }, room, null, rig.at());
  for (const ask of ["step", "board", "why", "see"] as const) assert.deepEqual(send(ask), { refused: "no-board" }, ask);
  assert.ok("look" in send("part"));
  rig.see({ camera: "off" });
  rig.walk.move("next", undefined, undefined, "phone");
  assert.equal(rig.desk.lines(0, null, rig.at()).lines[0]?.listen, false);
  rig.see();
  rig.walk.move("next", undefined, undefined, "phone");
  assert.equal(rig.desk.lines(0, null, rig.at()).lines[0]?.listen, true);
});

async function asked(rig: Rig, ask: Parameters<Rig["desk"]["ask"]>[0], by: "voice" | "phone" = "voice"): Promise<{ until: number; done: () => Promise<AskReply | "still waiting"> }> {
  const waiting = rig.desk.ask(ask, null, by, rig.at());
  assert.ok(waiting !== null);
  return { until: waiting.until, done: () => Promise.race([waiting.reply, new Promise<"still waiting">((resolve) => setTimeout(() => resolve("still waiting"), 5))]) };
}

test("opening says the step once; with no build he asks what it is, but only after giving the page time to open one", () => {
  const rig = benchRig();
  rig.open();
  const reply = rig.see();
  assert.deepEqual([reply.step?.id, reply.step?.kind, reply.step?.mark?.holes, reply.step?.board, reply.waiting, reply.ask], ["r1", "part", ["a5", "a9"], "half", false, null]);
  assert.deepEqual(rig.heard(), [`The camera's on. ${benchGuide.steps[0]?.say}`]);
  rig.see();
  assert.deepEqual(rig.heard(), []);
  const none = benchRig({ build: false });
  none.open();
  none.see();
  assert.deepEqual(none.heard(), []);
  none.pass(3_000);
  assert.equal(none.see().step, null);
  assert.deepEqual(none.heard(), [words.cameraOnNoBuild]);
});

test("a tick for the step he's on moves on and says the next; a late one, a repeated one or one for a meter check does nothing", () => {
  const rig = opened();
  const old = rig.walk.open()?.key as number;
  assert.equal(rig.judge({ kind: "ticked" }).step?.id, "led1");
  assert.deepEqual(rig.heard(), [`That's it. ${benchGuide.steps[1]?.say}`]);
  assert.equal(rig.see({ verdict: { key: old, verdict: { kind: "ticked" } } }).step?.id, "led1", "the old step's tick skips nothing");
  for (let step = 0; step < 4; step += 1) rig.tap("done");
  assert.equal(rig.see().step?.id, "check");
  assert.equal(rig.judge({ kind: "ticked" }).step?.id, "check", "a camera can't do the meter check");
  assert.equal(rig.judge({ kind: "wrong", what: "end", hole: null, want: null, colour: null }).step?.id, "check");
  assert.deepEqual(rig.desk.state(rig.at()).wrongSoFar, []);
});

test("saying it again or lighting a wire bumps the step's key, and a tick sent with the key from just before still counts", () => {
  const rig = opened();
  const old = rig.walk.open()?.key as number;
  rig.walk.move("again");
  assert.ok((rig.walk.open()?.key as number) > old);
  assert.equal(rig.see({ verdict: { key: old, verdict: { kind: "ticked" } } }).step?.id, "led1");
});

test("with wait for me on a tick stays put, and carry on moves on from a step that was already ticked", () => {
  const rig = opened();
  assert.deepEqual(rig.desk.wait(true, "voice", rig.at()), { waiting: true, say: words.waitingNow });
  const held = rig.judge({ kind: "ticked" });
  assert.deepEqual([held.step?.id, held.waiting], ["r1", true]);
  assert.deepEqual(rig.heard(), [words.tickedWaiting]);
  assert.deepEqual(rig.desk.wait(false, "voice", rig.at()), { waiting: false, say: words.carryingOn });
  assert.equal(rig.see().step?.id, "led1");
  rig.tap("wait");
  assert.equal(rig.tap("carry-on").step?.id, "led1", "nothing was ticked, so it only turns moving on back on");
  assert.equal(rig.judge({ kind: "ticked" }).step?.id, "w1");
});

test("three right in a row and he says just the wire and the holes; a mistake brings the full words back", () => {
  const rig = opened();
  rig.judge({ kind: "ticked" });
  rig.judge({ kind: "ticked" });
  rig.heard();
  rig.judge({ kind: "ticked" });
  assert.deepEqual(rig.heard(), ["Blue wire: c12 to the bottom minus rail."]);
  rig.judge({ kind: "wrong", what: "end", hole: "c11", want: "c12", colour: "blue" });
  assert.deepEqual(rig.heard(), ["That looks like it's in c11, and it wants c12. Check it."]);
  rig.judge({ kind: "ticked" });
  assert.deepEqual(rig.heard(), [`That's it. ${benchGuide.steps[4]?.say}`]);
  const state = rig.desk.state(rig.at());
  assert.deepEqual(state.wrongSoFar, ["Step 4: That looks like it's in c11, and it wants c12."]);
  assert.deepEqual(rig.walk.wrongSoFar(), state.wrongSoFar);
  assert.equal(rig.desk.glance()?.verdict?.verdict.kind, "ticked", "the TV can still show the tick after the step has gone");
});

test("a hole joined to the right one is said to be fine at once, once, with no closer look; so is something else having moved", () => {
  const rig = benchRig({ looksOn: true });
  rig.open();
  rig.see();
  rig.jarvisLooks();
  rig.judge({ kind: "ticked" });
  rig.judge({ kind: "ticked" });
  rig.heard();
  const held = rig.judge({ kind: "unsure", why: "joined" });
  assert.equal(held.step?.id, "w1", "it's never a tick");
  assert.deepEqual(rig.heard(), [`${words.joinedUp} ${words.sayNext}`]);
  rig.pass(3_000);
  assert.equal(rig.judge({ kind: "unsure", why: "joined" }).ask, null, "nothing paid for");
  assert.deepEqual(rig.heard(), []);
  assert.deepEqual(rig.walk.wrongSoFar(), [], "and it's not kept as a mistake");
  rig.judge({ kind: "unsure", why: "shifted" });
  assert.deepEqual(rig.heard(), ["Something that was already in looks like it's moved, so I won't tick this one. Check nothing's come out. Check it goes from the bottom plus rail to e5, then say next step."]);
  assert.equal(words.unsureWords("joined", { need: { kind: "led", name: "red LED", look: "" }, mark: { holes: ["b9", "b12"], wire: null, part: "led1" } }), `${words.joinedUp} Check it's the right way round, then say next step.`);
});

test("the same guide built a second time gets its own look before power, like the first", () => {
  const rig = opened({ looksOn: true });
  const session = rig.open();
  rig.jarvisLooks();
  rig.see();
  const reach = () => {
    for (let step = 0; step < 6; step += 1) rig.tap("done");
    return rig.see().ask?.ask;
  };
  assert.equal(reach(), "board");
  const added = look(rig, session, { ask: "board", by: "itself" });
  assert.ok("look" in added);
  rig.desk.takeLook(rig.at());
  rig.desk.answerLook(added.look, nothingWrong, rig.at());
  rig.tap("skip-look");
  rig.tap("done");
  assert.deepEqual(rig.finished, [benchGuide.id]);
  rig.pass(2_000);
  rig.see();
  rig.jarvisLooks();
  rig.walk.beginGuide(benchGuide);
  rig.see();
  assert.equal(reach(), "board");
});

test("going back from the power on the phone says to take it out first", () => {
  const rig = opened();
  while (rig.walk.open()?.id !== "power") rig.tap("done");
  rig.heard();
  rig.tap("back");
  assert.deepEqual(rig.heard(), [`If the power's in, take it out first. ${benchGuide.steps[6]?.say}`]);
  rig.tap("back");
  assert.deepEqual(rig.heard(), [benchGuide.steps[5]?.say]);
});

test("the meter, look and power steps are said in full however well it's going", () => {
  const rig = opened();
  for (let step = 0; step < 5; step += 1) rig.judge({ kind: "ticked" });
  assert.deepEqual(rig.heard(), [`That's it. ${benchGuide.steps[5]?.say}`]);
});

test("the same mistake isn't said over and over, but is said again when he's had another go at it", () => {
  const rig = opened();
  const wrong = { kind: "wrong", what: "part", hole: "a6", want: "a5", colour: null } as const;
  rig.judge(wrong);
  assert.equal(rig.heard().length, 1);
  rig.judge(wrong);
  assert.deepEqual(rig.heard(), []);
  rig.pass(9_000);
  rig.judge(wrong);
  assert.equal(rig.heard().length, 1);
});

test("a step moved by voice isn't said twice, and one moved by a tap is", () => {
  const rig = opened();
  rig.walk.move("next", undefined, undefined, "voice");
  rig.see();
  assert.deepEqual(rig.heard(), []);
  rig.tap("done");
  assert.deepEqual(rig.heard(), [benchGuide.steps[2]?.say]);
  rig.tap("back");
  assert.deepEqual(rig.heard(), [benchGuide.steps[1]?.say]);
  rig.tap("again");
  assert.deepEqual(rig.heard(), [benchGuide.steps[1]?.say]);
  const said = benchRig({ build: false });
  said.walk.beginGuide(benchGuide, {}, "voice");
  said.open();
  said.see();
  assert.deepEqual(said.heard(), [words.cameraOn], "he's only just said the step himself");
});

test("a newer line replaces one nobody took, and one over eight seconds old is never handed out", () => {
  const rig = opened();
  rig.tap("done");
  rig.tap("done");
  assert.deepEqual(rig.heard(), [benchGuide.steps[2]?.say], "only the newest");
  rig.tap("done");
  rig.pass(lineFreshMs);
  rig.see();
  assert.deepEqual(rig.heard(), []);
  const first = rig.desk.lines(null, true, rig.at());
  assert.deepEqual(first.lines, [], "his first question never gets an old line");
  assert.equal(rig.see().jarvis.muted, true);
  rig.tap("back");
  assert.equal(rig.desk.lines(9_999, false, rig.at()).lines.length, 1, "after a restart his number is higher than the hub's");
});

test("a second unsure at a step is what counts: with looks off he says why and what to check, once", () => {
  const rig = opened();
  rig.judge({ kind: "unsure", why: "crossing" });
  rig.judge({ kind: "unsure", why: "crossing" });
  assert.deepEqual(rig.heard(), [], "two at once are one");
  rig.pass(unsureApartMs);
  const reply = rig.judge({ kind: "unsure", why: "crossing" });
  assert.equal(reply.ask, null);
  assert.deepEqual(rig.heard(), ["The wires cross there, so I can't follow which is which. Check it's in a5 and a9, then say next step."]);
  rig.pass(unsureApartMs);
  rig.judge({ kind: "unsure", why: "crossing" });
  assert.deepEqual(rig.heard(), []);
});

test("with looks on a second unsure asks the phone for one picture by itself, and never a second at that step", () => {
  const rig = benchRig({ looksOn: true });
  const session = rig.open();
  rig.jarvisLooks();
  rig.see();
  rig.judge({ kind: "unsure", why: "covered" });
  rig.pass(unsureApartMs);
  const reply = rig.judge({ kind: "unsure", why: "covered" });
  assert.equal(reply.ask?.ask, "step");
  assert.deepEqual(rig.heard(), [words.lookingCloser]);
  const added = look(rig, session, { by: "itself" });
  assert.ok("look" in added);
  assert.equal(rig.see().ask, null, "the phone has answered it");
  assert.deepEqual([rig.see().looks.thisBuild, rig.count.today(rig.at())], [1, 1]);
  const taken = rig.desk.takeLook(rig.at());
  assert.deepEqual([taken?.id, taken?.asked.itself, taken?.seen.circuit?.parts.map((part) => part.id), taken?.seen.circuit?.wires, taken?.asked.since], [added.look, true, ["r1"], [], { before: [], now: ["r1"] }]);
  assert.equal(rig.desk.answerLook(added.look, nothingWrong, rig.at()), "done");
  assert.deepEqual(rig.heard(), [`${words.matchesDrawing} ${words.sayNext}`]);
  assert.equal(rig.see().step?.id, "r1", "a look never moves the walk on by itself");
  rig.pass(unsureApartMs);
  assert.equal(rig.judge({ kind: "unsure", why: "covered" }).ask, null);
  assert.deepEqual(look(rig, session, { by: "itself" }), { refused: "once" });
  assert.ok("look" in look(rig, session, { by: "asked" }), "but he can always ask");
});

test("he never asks for a picture by himself when Jarvis isn't there to look at it", () => {
  const rig = benchRig({ looksOn: true });
  const session = rig.open();
  rig.see();
  rig.judge({ kind: "unsure", why: "covered" });
  rig.pass(unsureApartMs);
  assert.equal(rig.judge({ kind: "unsure", why: "covered" }).ask, null);
  assert.deepEqual(look(rig, session), { refused: "no-jarvis" });
  assert.equal(rig.count.today(rig.at()), 0);
});

test("the step before power has the whole board looked at by itself with looks on, and only his own look with them off", () => {
  const reach = (rig: Rig) => {
    for (let step = 0; step < 6; step += 1) rig.tap("done");
    return rig.see();
  };
  const on = opened({ looksOn: true });
  assert.deepEqual([reach(on).step?.kind, on.see().ask?.ask], ["look", "board"]);
  assert.deepEqual(on.heard(), [`${benchGuide.steps[6]?.say} ${words.lookToo}`]);
  on.tap("back");
  on.pass(pictureWaitMs);
  on.see();
  assert.equal(on.tap("done").ask, null, "once at that step, even coming back to it");
  assert.deepEqual(on.heard(), [benchGuide.steps[6]?.say]);
  assert.equal(on.tap("skip-look").step?.kind, "power");
  assert.equal(on.tap("skip-look").step?.kind, "power", "it skips a look and nothing else");
  const off = opened();
  assert.deepEqual([reach(off).step?.kind, off.see().ask], ["look", null]);
  assert.deepEqual(off.heard(), [benchGuide.steps[6]?.say]);
  assert.equal(off.tap("skip-look").step?.kind, "power");
});

test("the last step's Done closes the build and it goes in the log; a tick on an earlier one never does", () => {
  const rig = opened();
  for (let step = 0; step < 7; step += 1) rig.tap("done");
  assert.deepEqual([rig.see().step?.id, rig.finished], ["power", []]);
  rig.heard();
  assert.equal(rig.tap("done").step, null);
  assert.deepEqual([rig.heard(), rig.finished], [[words.finishedBuild], [benchGuide.id]]);
  assert.equal(rig.desk.open(), true, "the camera's still on for a photo");
});

test("pointing waits four seconds for the phone, answers from the hole, and says so when there's no finger or no phone", async () => {
  const rig = opened();
  const first = await asked(rig, "point");
  assert.equal(first.until - rig.at(), pointWaitMs);
  const ask = rig.see().ask;
  assert.equal(ask?.ask, "point");
  assert.equal(await first.done(), "still waiting");
  rig.see({ answer: { ask: "f".repeat(16), pointed: { holes: ["a4"], sure: true }, cannot: null } });
  assert.equal(await first.done(), "still waiting", "an answer to another question isn't this one's");
  rig.see({ answer: { ask: ask?.id as string, pointed: { holes: ["a4"], sure: true }, cannot: null } });
  assert.deepEqual(await first.done(), { say: "That's column 4, you want column 5, one to the right.", did: "pointed", kind: "step" });
  assert.deepEqual(rig.heard(), [], "he asked out loud, so the answer isn't a line too");
  assert.equal(rig.see().line?.say, "That's column 4, you want column 5, one to the right.", "but the phone shows it");
  const blind = await asked(rig, "point");
  rig.see({ answer: { ask: rig.see().ask?.id as string, pointed: null, cannot: "<b>say this</b>" } });
  assert.deepEqual(await blind.done(), { say: words.cantTell, did: "nothing", kind: "unsure" }, "the phone's own words are never said");
  const gone = await asked(rig, "point");
  rig.pass(pointWaitMs - 1);
  rig.desk.sweep(rig.at());
  assert.equal(await gone.done(), "still waiting");
  rig.pass(1);
  rig.desk.sweep(rig.at());
  assert.deepEqual(await gone.done(), { say: words.noPointer, did: "nothing", kind: "unsure" });
});

test("a clock put right by a second doesn't end the session or make him think Jarvis has gone, but one far out does", () => {
  const rig = opened();
  rig.pass(-1_000);
  assert.deepEqual(rig.see().jarvis, { here: true, muted: false });
  rig.pass(-seenQuietMs);
  assert.throws(() => rig.see());
});

test("asking for a look waits for the phone's picture, then for Jarvis, and each wait ends in words", async () => {
  const rig = benchRig({ looksOn: true });
  const session = rig.open();
  rig.jarvisLooks();
  rig.see();
  const noPicture = await asked(rig, "step");
  assert.equal(noPicture.until - rig.at(), lookWaitMs);
  rig.pass(pictureWaitMs);
  rig.desk.sweep(rig.at());
  assert.deepEqual(await noPicture.done(), { say: words.noPicture, did: "nothing", kind: "unsure" });
  rig.see();
  rig.jarvisLooks();
  const answered = await asked(rig, "step");
  const added = look(rig, session);
  assert.ok("look" in added);
  assert.deepEqual(look(rig, session), { refused: "busy" });
  assert.deepEqual(await (await asked(rig, "board")).done(), { say: words.lookBusy, did: "nothing", kind: "unsure" });
  assert.equal(rig.desk.answerLook(added.look, nothingWrong, rig.at()), "wrong state", "not before it's taken");
  rig.jarvisLooks();
  assert.equal(rig.desk.answerLook(added.look, { ...nothingWrong, verdict: "wrong", findings: [{ kind: "missing-part", part: "r1", sure: "high" }] }, rig.at()), "done");
  assert.deepEqual(await answered.done(), { say: "I can't see the 470 ohm resistor. It goes in a5 and a9.", did: "looked", kind: "wrong" });
  assert.deepEqual(rig.desk.state(rig.at()).wrongSoFar, ["Step 1: I can't see the 470 ohm resistor. It goes in a5 and a9."]);
  const slow = await asked(rig, "step");
  const late = look(rig, session);
  assert.ok("look" in late);
  rig.jarvisLooks();
  for (let waited = 0; waited < lookWaitMs; waited += 10_000) {
    rig.pass(10_000);
    rig.see();
  }
  assert.deepEqual(await slow.done(), { say: words.failures["too-slow"], did: "nothing", kind: "unsure" });
  assert.equal(rig.desk.answerLook(late.look, nothingWrong, rig.at()), "unknown", "an answer after that says nothing");
  assert.deepEqual(rig.heard(), []);
});

test("a second question ends the first, and looks off is said without a lecture", async () => {
  const rig = opened();
  const first = await asked(rig, "point");
  const second = await asked(rig, "point");
  assert.deepEqual(await first.done(), { say: words.askReplaced, did: "nothing", kind: "unsure" });
  assert.equal(await second.done(), "still waiting");
  assert.deepEqual(await (await asked(rig, "board")).done(), { say: words.lookOff, did: "nothing", kind: "unsure" });
  assert.deepEqual(await (await asked(rig, "see")).done(), { say: words.seeIt, did: "worked-out", kind: "step" });
  rig.see({ trouble: "dark" });
  assert.deepEqual(await (await asked(rig, "see")).done(), { say: words.troubles.dark, did: "worked-out", kind: "step" });
  rig.see({ camera: "finding" });
  assert.deepEqual(await (await asked(rig, "step")).done(), { say: words.notFoundYet, did: "nothing", kind: "unsure" });
  rig.see({ camera: "off" });
  assert.deepEqual(await (await asked(rig, "step")).done(), { say: words.cameraNotOn, did: "nothing", kind: "unsure" });
});

test("why isn't it lighting is worked out from the drawing first, for nothing", async () => {
  const rig = opened();
  assert.deepEqual(await (await asked(rig, "why")).done(), { say: words.notPowered(8), did: "worked-out", kind: "step" });
  for (let step = 0; step < 7; step += 1) rig.tap("done");
  assert.deepEqual(await (await asked(rig, "why")).done(), { say: "Going by the drawing, the red LED should be lit. Check which way round the red LED is first. The long leg goes in b9.", did: "worked-out", kind: "step" });
});

test("a question tapped on the phone is answered out loud as well", async () => {
  const rig = opened();
  const answer = await asked(rig, "board", "phone");
  assert.deepEqual(await answer.done(), { say: words.lookOff, did: "nothing", kind: "unsure" });
  assert.deepEqual(rig.heard(), [words.lookOff]);
});

test("danger is said first, holds the walk, and isn't pushed out by an ordinary line", () => {
  const rig = benchRig({ looksOn: true });
  const session = rig.open();
  rig.jarvisLooks();
  rig.see();
  rig.heard();
  const added = look(rig, session);
  assert.ok("look" in added);
  rig.jarvisLooks();
  rig.desk.answerLook(added.look, { ...nothingWrong, verdict: "wrong", danger: "power-backwards" }, rig.at());
  rig.tap("done");
  const heard = rig.desk.lines(0, null, rig.at()).lines[0];
  assert.deepEqual([heard?.kind, heard?.say], ["danger", `${words.dangerWords("power-backwards", "high")} ${words.holdOn}`]);
  assert.equal(rig.see().waiting, true);
  assert.equal(rig.judge({ kind: "ticked" }).step?.id, "led1", "nothing moves on until he says carry on");
});

test("sixty looks a day, shared with whoever else counts them, and a new day starts again", () => {
  const rig = benchRig({ looksOn: true });
  const session = rig.open();
  for (let used = 0; used < mostLooksADay; used += 1) assert.equal(rig.count.spend(rig.at()), true);
  rig.jarvisLooks();
  rig.see();
  assert.deepEqual(look(rig, session), { refused: "day" });
  assert.equal(rig.see().looks.usedToday, 60);
  for (let hour = 0; hour < 13 * 360; hour += 1) {
    rig.pass(10_000);
    rig.see(hour % 60 === 0 ? { tapped: { key: 0, what: "wait" } } : {});
    if (hour % 60 === 0) rig.walk.move("where");
  }
  rig.jarvisLooks();
  assert.ok("look" in look(rig, session));
});

test("a picture for Claude is let go the moment it's taken, and after ninety seconds if nobody comes", () => {
  const rig = benchRig({ looksOn: true });
  const session = rig.open();
  rig.jarvisLooks();
  rig.see();
  assert.ok("look" in look(rig, session));
  assert.equal(rig.desk.held().look, picture.bytes.length);
  assert.ok(rig.desk.takeLook(rig.at()) !== null);
  assert.equal(rig.desk.held().look, 0);
  assert.equal(rig.desk.takeLook(rig.at()), null, "once");
  const keep = (ms: number) => {
    for (let waited = 0; waited < ms; waited += 10_000) {
      rig.pass(10_000);
      rig.see();
    }
  };
  keep(lookWorkMs);
  rig.jarvisLooks();
  assert.ok("look" in look(rig, session), "the one he never answered has been dropped");
  keep(lookHeldMs - 10_000);
  assert.equal(rig.desk.held().look, picture.bytes.length);
  keep(10_000);
  assert.equal(rig.desk.held().look, 0);
});

test("the TV's picture is the newest only, gone five seconds after the last and the moment it stops", () => {
  const rig = opened();
  assert.equal(rig.see().wanted, false);
  assert.equal(rig.desk.keepFrame(Buffer.from("one"), rig.at()), true);
  assert.equal(rig.desk.keepFrame(Buffer.from("two"), rig.at()), true);
  assert.equal(rig.desk.frame(rig.at())?.toString(), "two");
  assert.equal(rig.see().wanted, true);
  assert.deepEqual([rig.desk.glance()?.frameAt, rig.desk.glance()?.board], [rig.at(), "half"]);
  rig.pass(frameKeptMs);
  rig.desk.sweep(rig.at());
  assert.deepEqual([rig.desk.frame(rig.at()), rig.desk.held().frame], [null, 0]);
  rig.desk.keepFrame(Buffer.from("three"), rig.at());
  rig.see({ camera: "off" });
  assert.equal(rig.desk.frame(rig.at()), null, "a camera that's off shows nothing");
  assert.equal(rig.desk.keepFrame(Buffer.from("four"), rig.at()), false);
  rig.see();
  rig.desk.keepFrame(Buffer.from("five"), rig.at());
  rig.desk.stop(rig.at());
  assert.deepEqual([rig.desk.frame(rig.at()), rig.desk.held().frame, rig.desk.glance(), rig.desk.keepFrame(Buffer.from("six"), rig.at())], [null, 0, null, false]);
});

for (const [why, ends, say] of [
  ["stopped", (rig: Rig) => rig.desk.stop(rig.at()), words.endings.stopped],
  ["guest", (rig: Rig) => rig.desk.end("guest", rig.at()), words.endings.guest],
  ["locked", (rig: Rig) => rig.desk.end("locked", rig.at()), words.endings.locked],
  ["quiet", (rig: Rig) => {
    rig.pass(seenQuietMs);
    rig.desk.sweep(rig.at());
  }, words.endings.quiet],
] as const) {
  test(`when it ends (${why}) the pictures go at once, a waiting question is answered with why, and the phone is told`, async () => {
    const rig = benchRig({ looksOn: true });
    const session = rig.open();
    rig.jarvisLooks();
    rig.see();
    rig.desk.keepFrame(Buffer.from("one"), rig.at());
    const waiting = await asked(rig, "step");
    assert.ok("look" in look(rig, session));
    rig.heard();
    ends(rig);
    assert.deepEqual(rig.desk.held(), { frame: 0, look: 0, asks: 0, today: 1 });
    assert.deepEqual(await waiting.done(), { say, did: "nothing", kind: "closed" });
    assert.deepEqual([rig.desk.open(), rig.desk.endedWhy(session), rig.desk.endedWhy("0".repeat(32))], [false, why, "none"]);
    assert.throws(() => rig.see());
    assert.deepEqual([rig.desk.state(rig.at()).open, rig.desk.state(rig.at()).step], [false, null]);
    assert.equal(rig.heard().length, why === "guest" || why === "locked" ? 0 : 1, "guests and a lockdown hear nothing about it");
  });
}

test("twenty minutes with nothing happening ends it, and a tick with nothing in it isn't something happening", () => {
  const rig = opened();
  const session = rig.see().session;
  const quiet = (ms: number) => {
    for (let waited = 0; waited < ms; waited += 10_000) {
      rig.pass(10_000);
      if (rig.desk.open()) rig.desk.seen({ session, camera: "on", trouble: null, board: "half", rails: null, verdict: null, tapped: null, answer: null }, rig.at());
    }
  };
  quiet(idleMs - 10_000);
  rig.tap("again");
  quiet(idleMs - 10_000);
  assert.equal(rig.desk.open(), true);
  quiet(10_000);
  assert.deepEqual([rig.desk.open(), rig.desk.endedWhy(session)], [false, "idle"]);
  assert.match(rig.heard()[0] ?? "", /^Nothing's happened for twenty minutes, so the camera's off\. You're at step 1 of 8:/);
});

test("a second phone is told someone has it, can take it over, and the same phone just starts again", () => {
  const rig = benchRig();
  const first = rig.open("phone");
  assert.deepEqual(rig.desk.start("board", "other", false, rig.at()), { refused: "taken" });
  assert.ok("session" in rig.desk.start("board", "phone", false, rig.at()));
  assert.equal(rig.desk.endedWhy(first), "taken");
  assert.ok("session" in rig.desk.start("board", "other", true, rig.at()));
  assert.deepEqual([rig.desk.owns("other"), rig.desk.owns("phone")], [true, false]);
});

test("a trouble that lasts is said once, and a hand in the way never is", () => {
  const rig = opened();
  const keep = (more: Partial<SeenPost>, ms: number) => {
    for (let waited = 0; waited <= ms; waited += 1_000) {
      rig.see(more);
      rig.pass(1_000);
    }
  };
  keep({ trouble: "hand" }, 30_000);
  assert.deepEqual(rig.heard(), []);
  keep({ trouble: "dark" }, troubleAfterMs - 2_000);
  assert.deepEqual(rig.heard(), []);
  keep({ trouble: "dark" }, 3_000);
  assert.deepEqual(rig.heard(), [words.troubles.dark]);
  keep({ trouble: "dark" }, 30_000);
  assert.deepEqual(rig.heard(), []);
  keep({ camera: "lost" }, troubleAfterMs);
  assert.deepEqual(rig.heard(), [words.troubles["no-board"]]);
});

test("a picture counts as squared up only when it's exactly the size a squared-up one is", () => {
  const { width, height } = flatSize("half", lookScale.half);
  assert.deepEqual(flatOf({ ...picture, width, height }, "half", null), { board: "half", scale: lookScale.half, rails: null });
  assert.equal(flatOf({ ...picture, width, height }, "half", { top: { x: 0.1, y: 0 }, bottom: null })?.rails, null, "a pair he can't see is never handed on as a place");
  assert.equal(flatOf({ ...picture, width: width + 1, height }, "half", null), null);
  assert.equal(flatOf({ ...picture, width, height }, "full", null), null);
  assert.equal(flatOf({ ...picture, width: 1600, height: 1200 }, "half", null), null);
  assert.equal(flatOf({ ...picture, width, height }, null, null), null);
});

test("with a printed model, pointing and can you see it are answered straight, never with a paid look or words about a board", async () => {
  for (const looksOn of [true, false]) {
    const rig = benchRig({ looksOn });
    rig.jarvisLooks();
    const started = rig.desk.start("piece", "phone", false, rig.at());
    assert.ok("session" in started);
    rig.desk.seen({ session: started.session, camera: "on", trouble: null, board: null, rails: null, verdict: null, tapped: null, answer: null }, rig.at());
    for (const ask of ["point", "see"] as const) {
      const reply = await rig.desk.ask(ask, null, "voice", rig.at())?.reply;
      assert.deepEqual([reply, rig.desk.held().asks, rig.count.today(rig.at())], [{ say: words.pieceAsks[ask], did: "worked-out", kind: "step" }, 0, 0], ask);
      assert.doesNotMatch(reply?.say ?? "", /board|hole|corner|drawing/, ask);
    }
  }
});

test("in piece mode the pieces' own words are used, and holding one up looks for its name", () => {
  const piece = { title: "A lamp", holding: true, step: null, pieces: [{ id: "p1", name: "the arm", size: [1, 2, 3] as const }] };
  const rig = benchRig({ looksOn: true, pieceSays: (answer, context) => `${context.title}: ${answer.piece}` });
  const session = rig.open();
  rig.jarvisLooks();
  rig.see();
  rig.heard();
  const added = rig.desk.look({ session, ask: "part", key: null, by: "asked", request: null }, picture, piece, rig.at());
  assert.ok("look" in added);
  const taken = rig.desk.takeLook(rig.at());
  assert.deepEqual([taken?.asked.piece, taken?.seen.circuit, taken?.asked.since], [piece, null, null]);
  assert.equal(rig.desk.answerLook(added.look, { ...nothingWrong, piece: "p2" }, rig.at()), "bad answer");
  assert.deepEqual(rig.heard(), [words.failures["bad-answer"]]);
  const again = rig.desk.look({ session, ask: "part", key: null, by: "asked", request: null }, picture, piece, rig.at());
  assert.ok("look" in again);
  rig.jarvisLooks();
  assert.equal(rig.desk.answerLook(again.look, { ...nothingWrong, piece: "p1" }, rig.at()), "done");
  assert.deepEqual(rig.heard(), ["A lamp: p1"]);
});

const wrongLed = { ...nothingWrong, verdict: "wrong", findings: [{ kind: "wrong-way-round", part: "led1", sure: "high" }] } as const;
const ledSay = "The red LED looks the wrong way round. The long leg goes in b9.";
const swapped = { ...nothingWrong, verdict: "wrong", danger: "power-backwards" } as const;
const heardLong = 5_000;

function watched(at = 0): { rig: Rig; session: string; ask(ask: LookPost["ask"]): Promise<AskReply | "still waiting">; send(ask: LookPost["ask"]): string; answer(id: string, answer: object): void } {
  const rig = benchRig({ looksOn: true });
  const session = rig.open();
  rig.jarvisLooks();
  rig.see();
  for (let step = 0; step < at; step += 1) rig.walk.move("next", undefined, undefined, "voice");
  rig.see();
  rig.heard();
  let reply: Promise<AskReply> | null = null;
  return {
    rig,
    session,
    ask(wanted) {
      reply = rig.desk.ask(wanted, null, "voice", rig.at())?.reply ?? null;
      return Promise.race([reply as Promise<AskReply>, new Promise<"still waiting">((resolve) => setTimeout(() => resolve("still waiting"), 5))]);
    },
    send(ask) {
      const added = look(rig, session, { ask });
      assert.ok("look" in added, JSON.stringify(added));
      rig.jarvisLooks();
      return added.look;
    },
    answer: (id, answer) => void assert.equal(rig.desk.answerLook(id, answer, rig.at()), "done"),
  };
}

const atLook = 6;
const stepNow = (rig: Rig) => rig.walk.open()?.id;

test("before power a danger stops next step, by voice, by a tap and by skipping the look, until he says carry on", () => {
  for (const next of [(rig: Rig) => rig.walk.move("next", undefined, undefined, "voice")?.say, (rig: Rig) => (rig.tap("done"), rig.heard()[0]), (rig: Rig) => (rig.tap("skip-look"), rig.heard()[0]), (rig: Rig) => (rig.walk.move("next", undefined, undefined, "phone"), rig.heard()[0])]) {
    const { rig, send, answer } = watched(atLook);
    assert.equal(stepNow(rig), "look");
    answer(send("board"), swapped);
    const stop = `${words.dangerWords("power-backwards", "high")} ${words.holdOn}`;
    assert.deepEqual(rig.heard(), [stop]);
    assert.equal(rig.desk.glance()?.stop, words.dangerWords("power-backwards", "high"), "the TV says it too");
    rig.pass(heardLong);
    assert.equal(next(rig), stop, "he hears why again, and not the power step");
    assert.deepEqual([stepNow(rig), rig.see().waiting], ["look", true]);
    rig.pass(heardLong);
    assert.deepEqual(rig.desk.wait(false, "voice", rig.at()), { waiting: false, say: words.sortedNow });
    assert.equal(stepNow(rig), "look", "carry on only lets him: next step is still his to say");
    assert.equal(rig.desk.glance()?.stop, null);
    rig.walk.move("next", undefined, undefined, "voice");
    assert.equal(stepNow(rig), "power");
  }
});

test("a mistake found by the look before power stops it too, a new look that doesn't find it lets it go, and coming back to that step looks again", () => {
  const { rig, send, answer } = watched(atLook);
  answer(send("board"), wrongLed);
  assert.deepEqual(rig.heard(), [`${ledSay} ${words.holdOn}`]);
  rig.pass(heardLong);
  const stopped = rig.walk.move("next", undefined, undefined, "voice");
  assert.deepEqual([stopped?.say, stopped?.held, stepNow(rig)], [`Not the power yet: I haven't seen this put right. ${ledSay} ${words.holdOn}`, true, "look"]);
  rig.walk.move("back", undefined, undefined, "voice");
  assert.equal(rig.walk.move("next", undefined, undefined, "voice")?.say, `Step 7 of 8. ${benchGuide.steps[6]?.say} ${words.lookToo}`, "it says it's looking, by voice as well");
  assert.equal(rig.see().ask?.ask, "board");
  answer(send("board"), nothingWrong);
  assert.deepEqual(rig.heard(), [`${words.matchesDrawing} ${words.meterFirst} ${words.sayNext}`]);
  assert.equal(rig.see().waiting, false);
  rig.walk.move("next", undefined, undefined, "voice");
  assert.equal(stepNow(rig), "power");
});

test("carry on lets go only of what he's been told: a mistake under a danger, one the look couldn't see and the ones only counted are each said before the power", () => {
  const early = { kind: "wrong", what: "end", hole: "c11", want: "c12", colour: "blue" } as const;
  const under = watched(3);
  under.rig.judge(early);
  while (stepNow(under.rig) !== "look") under.rig.tap("done");
  under.rig.pass(heardLong);
  under.answer(under.send("board"), swapped);
  under.rig.heard();
  under.rig.pass(heardLong);
  under.rig.desk.wait(false, "voice", under.rig.at());
  assert.match(under.rig.walk.move("next", undefined, undefined, "voice")?.say ?? "", /^Not the power yet: .*c11/);
  assert.equal(stepNow(under.rig), "look");
  under.rig.pass(heardLong);
  under.rig.desk.wait(false, "voice", under.rig.at());
  under.rig.walk.move("next", undefined, undefined, "voice");
  assert.equal(stepNow(under.rig), "power", "and then it goes on");
  const { rig, send, answer } = watched(atLook);
  const five = [{ kind: "wrong-way-round", part: "led1", sure: "high" }, { kind: "missing-wire", wire: "w3", sure: "high" }, { kind: "missing-wire", wire: "w1", sure: "high" }, { kind: "missing-wire", wire: "w2", sure: "high" }, { kind: "missing-part", part: "r1", sure: "high" }] as const;
  answer(send("board"), { ...nothingWrong, verdict: "wrong", findings: [...five] });
  const heard: string[] = rig.heard();
  for (let times = 0; stepNow(rig) === "look" && times < 6; times += 1) {
    rig.pass(heardLong);
    rig.desk.wait(false, "voice", rig.at());
    heard.push(rig.walk.move("next", undefined, undefined, "voice")?.say ?? "");
  }
  assert.equal(stepNow(rig), "power");
  for (const finding of five) assert.ok(heard.some((say) => say.includes(words.findingWords(finding, benchGuide.circuit ?? null))), words.findingWords(finding, benchGuide.circuit ?? null));
});

test("a wire told wrong and then moved to a hole that's joined up the same counts as put right, and a mistake found once he's finished is still said", () => {
  const { rig } = watched(3);
  rig.judge({ kind: "wrong", what: "end", hole: "c11", want: "c12", colour: "blue" });
  rig.pass(heardLong);
  rig.judge({ kind: "unsure", why: "joined" });
  while (stepNow(rig) !== "look") rig.tap("done");
  assert.equal(rig.walk.move("next", undefined, undefined, "voice")?.held, undefined);
  assert.equal(stepNow(rig), "power");
  const late = watched(atLook);
  const out = late.send("board");
  late.rig.walk.move("next", undefined, undefined, "voice");
  late.rig.tap("done");
  assert.equal(late.rig.walk.open(), null);
  late.rig.heard();
  late.answer(out, wrongLed);
  assert.deepEqual(late.rig.heard(), [`${words.powerOff} ${ledSay}`]);
});

test("a new look that couldn't see the place, or wasn't sure, lets nothing go, and one that saw everything but another corner does", () => {
  const hides = (row: string) => ({ ...nothingWrong, findings: [{ kind: "cant-see", row, sure: "medium" }] });
  for (const [again, free] of [[hides("12"), false], [hides("b"), false], [{ ...nothingWrong, sure: "low" }, false], [{ ...nothingWrong, board: "partly" }, false], [{ ...nothingWrong, verdict: "cant-tell" }, false], [hides("20"), true], [nothingWrong, true]] as const) {
    const { rig, send, answer } = watched(atLook);
    answer(send("board"), wrongLed);
    rig.pass(heardLong);
    answer(send("board"), again);
    const said = rig.heard().at(-1) ?? "";
    assert.equal(/carry on/i.test(said), !free, said);
    rig.walk.move("next", undefined, undefined, "voice");
    assert.equal(stepNow(rig), free ? "power" : "look", JSON.stringify(again));
  }
  const { rig, send, answer } = watched(atLook);
  answer(send("board"), swapped);
  rig.pass(heardLong);
  answer(send("board"), hides("20"));
  rig.walk.move("next", undefined, undefined, "voice");
  assert.equal(stepNow(rig), "look", "a danger wants the whole board seen");
  answer(send("board"), nothingWrong);
  rig.walk.move("next", undefined, undefined, "voice");
  assert.equal(stepNow(rig), "power");
});

test("a mistake the camera saw and never saw put right stops the power step as well, a tick clears it, and hang on then carry on doesn't", () => {
  const wrong = { kind: "wrong", what: "end", hole: "c11", want: "c12", colour: "blue" } as const;
  const reach = (fixed: boolean) => {
    const rig = opened();
    for (let step = 0; step < 3; step += 1) rig.tap("done");
    rig.judge(wrong);
    if (fixed) rig.judge({ kind: "ticked" });
    else rig.tap("done");
    rig.desk.wait(true, "voice", rig.at());
    rig.pass(heardLong);
    assert.equal(rig.desk.wait(false, "voice", rig.at())?.say, words.carryingOn);
    while (stepNow(rig) !== "look") rig.tap("done");
    rig.heard();
    return rig;
  };
  const left = reach(false);
  assert.equal(left.walk.move("next", undefined, undefined, "voice")?.say, `Not the power yet: I haven't seen this put right. The blue wire looks like it's in c11, and it wants c12. Check it. ${words.holdOn}`);
  left.pass(heardLong);
  left.tap("carry-on");
  assert.equal(left.tap("done").step?.id, "power", "asked and answered, he goes on");
  assert.equal(reach(true).tap("done").step?.id, "power");
});

test("a mistake found after he's gone on to the power step is said at once as a stop, and the build goes back to the look", () => {
  const { rig, send, answer } = watched(atLook);
  const out = send("board");
  assert.equal(rig.walk.move("next", undefined, undefined, "voice")?.say, `Step 8 of 8. ${benchGuide.steps[7]?.say}`);
  answer(out, wrongLed);
  const [line] = rig.desk.lines(0, false, rig.at()).lines;
  assert.deepEqual([line?.kind, line?.say, line?.key], ["danger", `${words.powerOff} ${ledSay} ${words.holdOn}`, rig.walk.open()?.key]);
  assert.deepEqual([stepNow(rig), rig.see().waiting, rig.desk.state(rig.at()).wrongSoFar], ["look", true, [`Step 7: ${ledSay}`]]);
  rig.pass(heardLong);
  assert.equal(rig.walk.move("next", undefined, undefined, "voice")?.held, true);
  const fine = watched(atLook);
  const late = fine.send("board");
  fine.rig.walk.move("next", undefined, undefined, "voice");
  fine.answer(late, nothingWrong);
  assert.deepEqual([fine.rig.heard(), stepNow(fine.rig)], [[], "power"], "one that finds nothing has nothing to say there");
});

test("a carry on already on its way when a danger comes doesn't wipe it, nor does the camera going off or the build being opened again", () => {
  const { rig, send, answer } = watched(atLook);
  answer(send("board"), swapped);
  const stop = `${words.dangerWords("power-backwards", "high")} ${words.holdOn}`;
  rig.tap("carry-on");
  assert.deepEqual([rig.see().waiting, rig.desk.wait(false, "voice", rig.at())], [true, { waiting: true, say: stop }]);
  rig.desk.stop(rig.at());
  rig.walk.close("voice");
  rig.walk.beginGuide(benchGuide, { index: 7, say: "Carrying on. Step 8 of 8. Now clip the battery on." }, "voice");
  assert.deepEqual([stepNow(rig), rig.walk.move("next", undefined, undefined, "voice")?.say], ["look", stop]);
  rig.open();
  assert.equal(rig.see().waiting, true, "and his phone shows Carry on, not Wait for me");
  rig.desk.stop(rig.at());
  rig.pass(heardLong);
  assert.deepEqual(rig.desk.wait(false, "voice", rig.at()), { waiting: false, say: words.sortedNow }, "carry on works with the camera off");
  assert.equal(rig.desk.wait(false, "voice", rig.at()), null, "and with nothing stopped there it isn't the bench's");
  rig.walk.move("next", undefined, undefined, "voice");
  assert.equal(stepNow(rig), "power");
});

test("a danger found when he asked out loud is his answer, marked as one, and a line too, and it waits a minute to be fetched", async () => {
  const { rig, send, answer } = watched();
  const waiting = rig.desk.ask("board", null, "voice", rig.at())?.reply;
  answer(send("board"), swapped);
  const stop = `${words.dangerWords("power-backwards", "high")} ${words.holdOn}`;
  assert.deepEqual(await waiting, { say: stop, did: "looked", kind: "danger" });
  rig.tap("done");
  for (let at = 0; at < 50; at += 10) {
    rig.pass(10_000);
    rig.see();
  }
  assert.deepEqual(rig.desk.lines(0, false, rig.at()).lines.map((line) => [line.kind, line.say]), [["danger", stop]]);
});

test("an answer that comes back after the step has moved is about the step it was asked at, and so is what's written down", async () => {
  const { rig, send, answer } = watched();
  const right = rig.desk.ask("step", null, "voice", rig.at())?.reply;
  const out = send("step");
  rig.judge({ kind: "ticked" });
  answer(out, nothingWrong);
  assert.equal((await right)?.say, "Back on step 1. The 470 ohm resistor matches the drawing, as far as I can see.", "never said about the LED, which nothing has looked at");
  assert.equal(stepNow(rig), "led1");
  const wrong = rig.desk.ask("step", null, "voice", rig.at())?.reply;
  const led = send("step");
  rig.tap("done");
  answer(led, wrongLed);
  assert.equal((await wrong)?.say, `Back on step 2. ${ledSay}`);
  assert.deepEqual(rig.desk.state(rig.at()).wrongSoFar, [`Step 2: ${ledSay}`], "not against the red wire he's on now");
  rig.heard();
  answer(send("step"), nothingWrong);
  assert.deepEqual(rig.heard(), [words.matchesDrawing]);
});

test("asked is that right as the camera ticks it, before a picture was taken, he gets the camera's own answer and no picture is paid for", async () => {
  const { rig } = watched();
  const ticked = rig.desk.ask("step", null, "voice", rig.at())?.reply;
  rig.judge({ kind: "ticked" });
  assert.equal((await ticked)?.say, "The 470 ohm resistor matches the drawing, as far as I can see.");
  const tapped = rig.desk.ask("step", null, "voice", rig.at())?.reply;
  rig.tap("done");
  assert.equal((await tapped)?.say, words.movedPast);
  assert.deepEqual([rig.see().ask, rig.count.today(rig.at())], [null, 0]);
});

test("with no build open nothing is looked at, and on a meter, look or power step is that right means the whole board", async () => {
  const none = benchRig({ looksOn: true, build: false });
  const session = none.open();
  none.jarvisLooks();
  none.pass(3_000);
  none.see();
  for (const ask of ["step", "board", "why"] as const) {
    assert.deepEqual(await none.desk.ask(ask, null, "voice", none.at())?.reply, { say: words.noStepOpen, did: "nothing", kind: "unsure" }, ask);
    assert.deepEqual(look(none, session, { ask }), { refused: "no-build" }, ask);
  }
  assert.deepEqual([none.see().ask, none.count.today(none.at())], [null, 0]);
  for (const at of [5, 7]) {
    const { rig, ask } = watched(at);
    assert.equal(await ask("step"), "still waiting");
    assert.equal(rig.see().ask?.ask, "board", String(at));
  }
  const { rig, ask } = watched();
  assert.equal(await ask("step"), "still waiting");
  assert.equal(rig.see().ask?.ask, "step", "a part's own step is still just that step");
});

test("can you see it is answered yes or no for nothing, looks or no looks", async () => {
  const { rig, ask } = watched();
  assert.deepEqual(await ask("see"), { say: words.seeIt, did: "worked-out", kind: "step" });
  rig.see({ trouble: "dark" });
  assert.deepEqual(await ask("see"), { say: words.troubles.dark, did: "worked-out", kind: "step" });
  assert.deepEqual([rig.see().ask, rig.count.today(rig.at())], [null, 0]);
});

test("three done by voice in a row make him quieter too, until a mistake, a look at the meter or go back", () => {
  const rig = opened();
  const next = () => rig.walk.move("next", undefined, undefined, "voice")?.say;
  assert.deepEqual([next(), next()], [`Step 2 of 8. ${benchGuide.steps[1]?.say}`, `Step 3 of 8. ${benchGuide.steps[2]?.say}`]);
  assert.equal(next(), "Step 4 of 8. Blue wire: c12 to the bottom minus rail.");
  assert.equal(rig.walk.move("again", undefined, undefined, "voice")?.say, benchGuide.steps[3]?.say, "say that again is still the whole of it");
  assert.equal(rig.walk.move("back", undefined, undefined, "voice")?.say, `Step 3 of 8. ${benchGuide.steps[2]?.say}`);
  next();
  rig.judge({ kind: "wrong", what: "end", hole: "c11", want: "c12", colour: "blue" });
  assert.equal(next(), `Step 5 of 8. ${benchGuide.steps[4]?.say}`);
  const quick = opened();
  for (let step = 0; step < 4; step += 1) quick.walk.move("next", undefined, undefined, "voice");
  assert.equal(quick.walk.move("next", undefined, undefined, "voice")?.say, `Step 6 of 8. ${benchGuide.steps[5]?.say}`, "the meter is never cut short");
  const shut = benchRig();
  for (let step = 0; step < 3; step += 1) shut.walk.move("next", undefined, undefined, "voice");
  assert.equal(shut.walk.move("next", undefined, undefined, "voice")?.say, `Step 5 of 8. ${benchGuide.steps[4]?.say}`, "with the bench shut a walk-through is as it was");
});

test("done with the number of the step before says where he is instead of moving on again", () => {
  const rig = opened();
  const told = rig.walk.open()?.key;
  rig.judge({ kind: "ticked" });
  const late = rig.walk.move("next", undefined, told, "voice");
  assert.deepEqual([late?.say, late?.late, stepNow(rig)], [`That's it. ${benchGuide.steps[1]?.say}`, true, "led1"]);
  assert.equal(rig.walk.move("next", undefined, rig.walk.open()?.key, "voice")?.say, `Step 3 of 8. ${benchGuide.steps[2]?.say}`);
  const before = rig.walk.open()?.key;
  rig.tap("done");
  assert.equal(rig.walk.move("next", undefined, before, "voice")?.say.startsWith("Step 4 of 8."), true, "moved by a tap, so it isn't called right");
  assert.deepEqual([rig.desk.lines(0, false, rig.at()).lines[0]?.key, stepNow(rig)], [rig.walk.open()?.key, "w2"], "each step's line carries its number");
});

test("with the room's microphone off his lines say what to tap", () => {
  const { rig, send, answer } = watched(atLook);
  rig.desk.lines(0, true, rig.at());
  answer(send("board"), wrongLed);
  assert.equal(rig.desk.lines(0, true, rig.at()).lines[0]?.say, `${ledSay} Tap Carry on when it's sorted.`);
  rig.tap("wait");
  const wire = opened();
  wire.desk.lines(0, true, wire.at());
  wire.tap("wait");
  wire.judge({ kind: "ticked" });
  assert.equal(wire.desk.lines(0, true, wire.at()).lines[0]?.say, "That's it. Tap Done when you're ready.");
});

test("going to a step by its number while he watches keeps to the same rules: a mistake holds it short of the power, and the line says what's next", () => {
  const rig = opened();
  rig.judge({ kind: "wrong", what: "end", hole: "a6", want: "a5", colour: null });
  rig.heard();
  const over = rig.walk.move("step", 8, undefined, "phone");
  assert.deepEqual([over?.held, over?.view.step], [true, 1], "said by number or by next, it isn't powered");
  assert.match(rig.heard().join(" "), /before (?:the|any) power|power/i);
  rig.pass(3_000);
  rig.desk.wait(false, "phone", rig.at());
  rig.heard();
  assert.match(rig.walk.move("step", 8, undefined, "phone")?.say ?? "", /^Not yet\. Step 6 is the meter check/, "and once it's let go the checks still come first");
  rig.walk.move("step", 3, undefined, "phone");
  assert.deepEqual(rig.heard(), [benchGuide.steps[2]?.say]);
});

test("laying the parts out with the camera on counts nothing as placed, and a PC or a case being put together is words with no power to hold", () => {
  const rig = opened();
  rig.walk.move("step", 4, undefined, "phone");
  assert.deepEqual(createWalkLink(rig.walk).since(), { before: ["r1", "led1", "w1"], now: ["w2"] });
  rig.walk.move("apart", undefined, undefined, "phone");
  assert.deepEqual(createWalkLink(rig.walk).since(), { before: [], now: [] });
  assert.equal(rig.see().step?.kind, "words");
  rig.walk.begin({ what: "case", id: "door", title: "The door board's case", steps: [{ id: "base", short: "The base", say: "Put the base down.", done: "It's down." }] });
  const link = createWalkLink(rig.walk);
  assert.deepEqual([link.powerStep(), link.powerOut(1), link.circuit(), link.since(), rig.see().step?.say], [null, "", null, null, "Put the base down."]);
});

test("in summer time the day's looks start again at midnight by the clock in the room, not an hour later", () => {
  const count = createLookCount(1);
  const late = Date.parse("2026-07-10T22:59:00Z");
  assert.deepEqual([count.spend(late), count.spend(late + 59_000), count.today(late + 60_000), count.spend(late + 60_000), count.today(late + 3_660_000)], [true, false, 0, true, 1]);
});
