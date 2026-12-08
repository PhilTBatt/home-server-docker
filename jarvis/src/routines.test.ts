import assert from "node:assert/strict";
import { test } from "node:test";
import { createRoutineList, phoneRoutineSay, plainName, routineIn, routineNote, routinesFreshMs, type Routine } from "./routines.js";

const routines: Routine[] = [{ id: "0a1b2c3d", name: "I'm heading out", steps: ["I'm up"] }, { id: "1a1b2c3d", name: "Movie night!", steps: ["gaming mode", "keep the media up"] }];

test("a routine is run by its name alone, said with or without Jarvis, case and punctuation aside, never as a question", () => {
  assert.equal(routineIn("Jarvis, I'm heading out.", routines)?.id, "0a1b2c3d");
  assert.equal(routineIn("movie night", routines)?.id, "1a1b2c3d");
  for (const said of ["Movie night?", "I'm heading out to the shops", "night", ""]) assert.equal(routineIn(said, routines), null, said);
  assert.equal(plainName("  Movie   NIGHT!! "), "movie night");
});

test("the note says how many steps ran and which were skipped", () => {
  assert.equal(routineNote(routines[1], 2, []), 'the routine "Movie night!": 2 of 2 steps done in turn');
  assert.equal(routineNote(routines[0], 0, [1]), 'the routine "I\'m heading out": 0 of 1 step done in turn, step 1 skipped, as not something my code does');
  assert.equal(phoneRoutineSay, "Routines run in the room, by voice: say the routine's name there.");
});

test("the list comes from the hub with his token, is asked again once it's a minute old, one ask at a time, and keeps the last good list if the hub fails; switched off or guest empties it", async () => {
  let clock = 0;
  const asked: string[] = [];
  let reply: { status: number; fields: Record<string, unknown> } | Error = { status: 200, fields: { routines } };
  const list = createRoutineList("token-1", { url: "http://hub", now: () => clock, ask: async (path, init) => {
    asked.push(`${path} ${(init.headers as Record<string, string>).Authorization}`);
    if (reply instanceof Error) throw reply;
    return reply;
  } });
  assert.deepEqual(list.list(), [], "nothing yet, and it asks");
  await list.refresh();
  assert.deepEqual(list.list().map((one) => one.id), ["0a1b2c3d", "1a1b2c3d"]);
  assert.deepEqual(asked, ["/routines Bearer token-1"]);
  clock = routinesFreshMs - 1;
  list.list();
  assert.equal(asked.length, 1, "not asked again within a minute");
  reply = new Error("ECONNREFUSED");
  clock = routinesFreshMs * 3;
  list.list();
  await list.refresh();
  assert.equal(list.list().length, 2, "a failure keeps the last good list");
  reply = { status: 200, fields: { routines: [{ id: "x", name: 5, steps: [] }] } };
  await list.refresh();
  assert.equal(list.list().length, 2, "an odd answer is ignored");
  for (const status of [404, 403]) {
    reply = { status, fields: { error: "no" } };
    await list.refresh();
    assert.deepEqual(list.list(), [], String(status));
    reply = { status: 200, fields: { routines } };
    await list.refresh();
  }
});

test("a name that starts or ends with a word his code drops when it listens, like okay or now, still runs, said with or without it", () => {
  const routines: Routine[] = [{ id: "0a1b2c3d", name: "Bed now", steps: ["bedtime"] }, { id: "1a1b2c3d", name: "Okay team", steps: ["gaming mode"] }];
  for (const [said, id] of [["Jarvis, bed now.", "0a1b2c3d"], ["Bed now", "0a1b2c3d"], ["Okay team", "1a1b2c3d"], ["Hey Jarvis, okay team.", "1a1b2c3d"]] as const) assert.equal(routineIn(said, routines)?.id, id, said);
  assert.equal(routineIn("Bed now?", routines), null);
});
