import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { glowBriefMs, glowState, glowStates } from "./glow-state.js";
import { activityOf, createWall, heldMostMs, type Counts, type WallReport } from "./wall.js";

const still: Counts = { needs: 0, playing: 0, speakingUntil: 0, looking: 0, thinking: 0, listening: false, heardUntil: 0, doneUntil: 0 };
const none = { listening: 0, thinking: 0, speaking: 0 };

function recorder() {
  const sent: WallReport[] = [];
  const clock = { at: 1000 };
  const wall = createWall({ send: async (report) => void sent.push(report), now: () => clock.at, gapMs: 0, heartbeatMs: 60_000 });
  return { wall, sent, clock, last: () => sent[sent.length - 1] };
}

async function settled() {
  for (let i = 0; i < 30; i++) await new Promise((resolve) => setImmediate(resolve));
}

test("a held listening is the quietest thing he does: anything real he's doing shows over it, and it shows over waiting and done", () => {
  const held = { ...none, listening: 1 };
  assert.equal(activityOf({ ...still, held }, 100), "listening");
  assert.equal(activityOf({ ...still, held, doneUntil: 200 }, 100), "done");
  assert.equal(activityOf({ ...still, held, thinking: 1 }, 100), "thinking");
  assert.equal(activityOf({ ...still, held, looking: 1 }, 100), "looking");
  assert.equal(activityOf({ ...still, held, playing: 1 }, 100), "speaking");
  assert.equal(activityOf({ ...still, held, needs: 1 }, 100), "needs");
  assert.equal(activityOf({ ...still, held: { ...none, thinking: 1 } }, 100), "thinking");
  assert.equal(activityOf({ ...still, held: { ...none, speaking: 1 }, listening: true }, 100), "speaking");
  assert.equal(activityOf({ ...still, held: none }, 100), "waiting");
});

test("glowState holds listening on the wall until idle, through answers, and only fixed words go to the hub", async () => {
  const { wall, sent, last } = recorder();
  glowState({ wall: wall.chat }, "listening", { held: true });
  await settled();
  assert.equal(last().activity, "listening");
  const answer = wall.chat.answer();
  await settled();
  assert.equal(last().activity, "thinking");
  answer.end(false);
  await settled();
  assert.equal(last().activity, "listening", "back to listening after the answer, still held");
  glowState({ wall: wall.chat }, "idle");
  await settled();
  assert.equal(last().activity, "waiting");
  for (const report of sent) assert.ok(["waiting", "listening", "thinking"].includes(report.activity));
  wall.close();
});

test("one release lets go of only its own hold; idle lets go of every one, the quiet chat's too", async () => {
  const { wall, last } = recorder();
  const first = glowState({ wall: wall.chat }, "listening", { held: true });
  glowState({ wall: wall.chat.quiet }, "listening", { held: true });
  first();
  first();
  await settled();
  assert.equal(last().activity, "listening");
  glowState({ wall: wall.chat }, "idle");
  await settled();
  assert.equal(last().activity, "waiting");
  wall.close();
});

test("a state that isn't held goes by itself after a few seconds, and a held one after ten minutes at most", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const { wall, last } = recorder();
    glowState({ wall: wall.chat }, "thinking");
    await settled();
    assert.equal(last().activity, "thinking");
    assert.equal(wall.quiet(), false, "a held thinking is busy");
    mock.timers.tick(glowBriefMs);
    await settled();
    assert.equal(last().activity, "waiting");
    glowState({ wall: wall.chat }, "listening", { held: true });
    await settled();
    assert.equal(last().activity, "listening");
    assert.equal(wall.quiet(), true, "a held listening doesn't stop the done flash or the brain's news");
    mock.timers.tick(heldMostMs);
    await settled();
    assert.equal(last().activity, "waiting");
    wall.close();
  } finally {
    mock.timers.reset();
  }
});

test("with no wall (JARVIS_HUB_TOOLS off) glowState does nothing and never throws", () => {
  for (const state of glowStates) glowState({}, state, { held: true })();
  glowState({ wall: {} }, "listening")();
});
