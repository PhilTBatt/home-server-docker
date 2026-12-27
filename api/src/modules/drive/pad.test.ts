import assert from "node:assert/strict";
import { test } from "node:test";
import { createPadReader, padButtonsMost, padKeeps, padLeaves, padName, padWho } from "./pad.js";
import { createSession } from "./session.js";
import { buttons, times } from "./shared.js";
import { leaveButtons, takenButtons } from "../robots/drive-routes.js";
import { mostHeld } from "../robots/drive.js";

function rig() {
  let at = 1_000_000;
  let boots = 0;
  return { read: createPadReader(() => (boots += 1).toString(16).padStart(8, "0"), () => at), skip: (ms: number) => void (at += ms), now: () => at };
}

test("a pad's six numbers become the contract's sticks: the right trigger is go, the left stick forwards and sideways, the right one turns", () => {
  const { read } = rig();
  assert.deepEqual(read([1, -1, 1, 1, 1, 1], 3), { v: 1, boot: "00000001", n: 1, kind: "pad", go: true, drive: -1, slide: 1, spin: 1, buttons: 3 });
  const second = read([0.05, 0.5, -0.05, 0, 0, 0], 0);
  assert.deepEqual([second.n, second.go, second.slide, second.spin, second.drive > 0.2 && second.drive < 0.5], [2, false, 0, 0, true]);
});

test("the trigger has to be pulled half way to go and let up past two fifths to stop, so it doesn't flicker", () => {
  const { read } = rig();
  assert.deepEqual([0.49, 0.5, 0.41, 0.4, 0.39, 0.45, 0.6].map((squeeze) => read([0, 0, 0, 0, 0, squeeze], 0).go), [false, true, true, true, false, false, true]);
});

test("one that's been quiet for half a second is heard afresh, so a trigger held all that while has to be let go first", () => {
  const { read, skip, now } = rig();
  const session = createSession({ now });
  session.start("real");
  const say = (squeeze: number) => session.sticks(padWho, padName, read([0, 1, 0, 0, 0, squeeze], 0)).yours && session.order().go;
  say(0);
  assert.equal(say(1), true);
  skip(times.handOverMs);
  assert.equal(say(1), true);
  skip(times.handOverMs + 1);
  assert.equal(say(1), false);
  say(0);
  assert.equal(say(1), true);
});

test("a pad that's back within half a second says everything's held until it has looked, and none of that is a press", () => {
  const { read, skip, now } = rig();
  const session = createSession({ now });
  session.start("real");
  const say = (squeeze: number, held: number) => session.sticks(padWho, padName, read([0, 0, 0, 0, 0, squeeze], held));
  say(0, 0);
  const top = session.setup().top;
  skip(300);
  say(1, padButtonsMost);
  assert.deepEqual([session.isOn(), session.look().menu, session.setup().top, session.order().go], [true, false, top, false]);
  say(1, buttons.leave);
  assert.deepEqual([session.isOn(), session.order().go], [true, false], "what was down as it came back isn't a press either");
  say(0, 0);
  assert.equal(say(1, 0).yours, true);
  say(0, buttons.leave);
  assert.equal(session.isOn(), false);
});

test("the buttons it keeps from the wall are the ones the other drive keeps, and the contract's five", () => {
  assert.equal(padButtonsMost, mostHeld);
  assert.deepEqual(Object.values(buttons), [1, 2, 4, 8, 16]);
  for (const button of takenButtons) assert.ok(padKeeps.includes(button), button);
  assert.deepEqual([leaveButtons.includes(padLeaves), padKeeps.includes(padLeaves)], [true, false]);
});
