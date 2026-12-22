import assert from "node:assert/strict";
import { mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createBoards, hashOf, mostBoards, readBoards, tidyName, tokenPattern } from "./boards.js";

const now = new Date("2026-12-22T10:00:00.000Z");

async function store() {
  const file = join(await mkdtemp(join(tmpdir(), "boards-")), "sensor-boards.json");
  const boards = createBoards({ file });
  await boards.load();
  return { file, boards };
}

test("a board's token is made by the hub, given once, and only its SHA-256 is kept, in a file nobody else can read", async () => {
  const { file, boards } = await store();
  const added = await boards.add({ id: "room", name: "My room", role: "room" }, now);
  assert.ok(typeof added === "object");
  assert.match(added.token, tokenPattern);
  assert.deepEqual(added.board, { id: "room", name: "My room", role: "room", addedAt: now.toISOString(), tokenAt: now.toISOString() });
  const text = await readFile(file, "utf8");
  assert.equal(text.includes(added.token), false, "the token itself is never written down");
  assert.equal(text.includes(hashOf(added.token)), true);
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  assert.equal(JSON.stringify(boards.list()).includes(added.token), false);
  assert.equal(JSON.stringify(boards.list()).includes(hashOf(added.token)), false, "nor does a list ever carry the hash");
  assert.equal(boards.whose(added.token), "room");
  for (const wrong of ["", "x", added.token.slice(1), `${added.token}x`, added.token.toLowerCase(), hashOf(added.token)]) assert.equal(boards.whose(wrong), null, wrong.slice(0, 8));
  const again = createBoards({ file });
  await again.load();
  assert.equal(again.whose(added.token), "room", "and it still works after a restart");
});

test("two boards never share a token, an id is used once, and there's a most", async () => {
  const { boards } = await store();
  const one = await boards.add({ id: "room", name: "My room", role: "room" }, now);
  const two = await boards.add({ id: "room-door", name: "Door", role: "door" }, now);
  assert.ok(typeof one === "object" && typeof two === "object");
  assert.notEqual(one.token, two.token);
  assert.deepEqual([boards.whose(one.token), boards.whose(two.token)], ["room", "room-door"]);
  assert.equal(await boards.add({ id: "room", name: "Again", role: "other" }, now), "taken");
  for (let i = 2; i < mostBoards; i++) assert.ok(typeof (await boards.add({ id: `b${i}`, name: `Board ${i}`, role: "other" }, now)) === "object");
  assert.equal(await boards.add({ id: "one-more", name: "One more", role: "other" }, now), "full");
  assert.equal(boards.list().length, mostBoards);
});

test("a new token stops the old one at once, and removing a board stops its token and tells whoever watches", async () => {
  const { file, boards } = await store();
  const gone: string[] = [];
  boards.watch((id) => gone.push(id));
  const added = await boards.add({ id: "room-window", name: "Window", role: "window" }, now);
  assert.ok(typeof added === "object");
  const later = new Date("2026-12-23T10:00:00.000Z");
  const fresh = await boards.reissue("room-window", later);
  assert.match(fresh, tokenPattern);
  assert.notEqual(fresh, added.token);
  assert.deepEqual([boards.whose(added.token), boards.whose(fresh)], [null, "room-window"]);
  assert.deepEqual(boards.find("room-window"), { ...added.board, tokenAt: later.toISOString() });
  assert.equal(await boards.reissue("nope", later), "unknown");
  assert.equal(await boards.remove("nope"), "unknown");
  assert.equal(await boards.remove("room-window"), "removed");
  assert.deepEqual([boards.whose(fresh), boards.list(), gone], [null, [], ["room-window"]]);
  assert.equal((await readFile(file, "utf8")).includes(hashOf(fresh)), false);
});

test("a change that can't be saved changes nothing, and a damaged file takes no token and no new board", async () => {
  let fail = false;
  const file = join(await mkdtemp(join(tmpdir(), "boards-")), "sensor-boards.json");
  const notes: string[] = [];
  const boards = createBoards({ file, save: async () => {
    if (fail) throw new Error("disk full");
  }, note: (facts) => notes.push(facts.event) });
  const added = await boards.add({ id: "room", name: "My room", role: "room" }, now);
  assert.ok(typeof added === "object");
  fail = true;
  assert.equal(await boards.add({ id: "door", name: "Door", role: "door" }, now), "not saved");
  assert.equal(await boards.reissue("room", now), "not saved");
  assert.equal(await boards.remove("room"), "not saved");
  assert.deepEqual([boards.list().length, boards.whose(added.token)], [1, "room"]);
  assert.equal(notes.filter((event) => event === "not saved").length, 3);

  await writeFile(file, "{ not json");
  const damaged = createBoards({ file, note: (facts) => notes.push(facts.event) });
  await damaged.load();
  assert.deepEqual(damaged.list(), []);
  assert.equal(await damaged.add({ id: "room", name: "My room", role: "room" }, now), "not saved");
  assert.equal(await readFile(file, "utf8"), "{ not json", "the damaged file is left for a look");
  assert.equal(notes.includes("bad store"), true);
});

test("the boards file is read strictly: one wrong key, id, role, hash or time and none of it is used", () => {
  const board = { id: "room", name: "My room", role: "room", hash: "a".repeat(64), addedAt: now.toISOString(), tokenAt: now.toISOString() };
  assert.equal(readBoards(JSON.stringify({ v: 1, boards: [board] }))?.length, 1);
  assert.deepEqual(readBoards(JSON.stringify({ v: 1, boards: [] })), []);
  for (const odd of [{ v: 2, boards: [board] }, { v: 1, boards: [board], more: 1 }, { v: 1, boards: [{ ...board, token: "x" }] }, { v: 1, boards: [{ ...board, id: "Room" }] }, { v: 1, boards: [{ ...board, role: "garage" }] }, { v: 1, boards: [{ ...board, hash: "A".repeat(64) }] }, { v: 1, boards: [{ ...board, hash: "a".repeat(63) }] }, { v: 1, boards: [{ ...board, name: " padded " }] }, { v: 1, boards: [{ ...board, addedAt: "today" }] }, { v: 1, boards: [board, board] }, { v: 1, boards: [board, { ...board, id: "other" }] }, { v: 1, boards: Array.from({ length: mostBoards + 1 }, (_, i) => ({ ...board, id: `b${i}`, hash: String(i).padStart(64, "0") })) }, [board], null, "x"]) assert.equal(readBoards(JSON.stringify(odd)), null, JSON.stringify(odd).slice(0, 90));
});

test("a board's name is cleaned of characters nobody can see and cut off at 40", () => {
  assert.equal(tidyName("  My\u202e  room\u0000 "), "My room");
  assert.equal(tidyName("r".repeat(40)), "r".repeat(40));
  for (const odd of ["", "   ", "\u200b", "r".repeat(41), 5, null, undefined, ["room"]]) assert.equal(tidyName(odd), null, String(odd).slice(0, 20));
});
