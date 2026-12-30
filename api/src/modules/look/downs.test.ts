import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import type { BeszelRead } from "../beszel/types.js";
import { createDowns, readDowns } from "./downs.js";

function read(names: string[], state: "ok" | "failed" = "ok"): BeszelRead {
  return { source: { state, why: null }, host: null, containers: names.map((name) => ({ name, health: "none", status: "Up", cpu: null, memoryMB: null, image: "", seenAt: "" })), dropped: 0, stale: 0 };
}

async function folder(t: TestContext): Promise<string> {
  const made = await mkdtemp(join(tmpdir(), "downs-"));
  t.after(() => rm(made, { recursive: true, force: true }));
  return made;
}

test("an app that stops between two looks has the time of the look that missed it, and a restart of the hub keeps it", async (t) => {
  const file = join(await folder(t), "kept", "apps-down.json");
  let at = Date.parse("2026-05-12T16:51:00Z");
  let up = ["jellyfin", "kuma"];
  const make = () => createDowns({ file, now: () => new Date(at), read: async () => read(up) });
  const downs = make();
  await downs.look();
  assert.equal(downs.since("jellyfin"), null);
  assert.equal(downs.since("radarr"), null, "one that was already down has no time");
  at += 60_000;
  up = ["kuma"];
  await downs.look();
  assert.equal(downs.since("jellyfin"), "2026-05-12T16:52:00.000Z");
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  at += 3 * 60 * 60_000;
  const again = make();
  await again.look();
  assert.equal(again.since("jellyfin"), "2026-05-12T16:52:00.000Z");
  up = ["kuma", "jellyfin"];
  at += 60_000;
  await again.look();
  assert.equal(again.since("jellyfin"), null);
  assert.equal(await readFile(file, "utf8"), "{}\n");
});

test("a look that failed, or a long gap, never makes up when something stopped", async (t) => {
  const file = join(await folder(t), "apps-down.json");
  let at = Date.parse("2026-05-12T16:51:00Z");
  let answer = read(["jellyfin"]);
  const downs = createDowns({ file, now: () => new Date(at), read: async () => answer });
  await downs.look();
  at += 60_000;
  answer = read([], "failed");
  await downs.look();
  assert.equal(downs.since("jellyfin"), null);
  at += 60 * 60_000;
  answer = read([]);
  await downs.look();
  assert.equal(downs.since("jellyfin"), null, "it stopped some time in an hour nobody looked");
});

test("a damaged file is put aside, and only the names of the hub's own apps are kept", async (t) => {
  const dir = await folder(t);
  const file = join(dir, "apps-down.json");
  await writeFile(file, "{ not json");
  const told: string[] = [];
  const downs = createDowns({ file, read: async () => read([]), log: (facts) => told.push(String(facts.event)) });
  await downs.look();
  assert.deepEqual(await readdir(dir), ["apps-down.json.bad"]);
  assert.deepEqual(told, ["bad file"]);
  assert.deepEqual(readDowns('{"jellyfin":"2026-05-12T16:52:00Z","someone":"2026-05-12T16:52:00Z"}'), { jellyfin: "2026-05-12T16:52:00.000Z" });
  for (const bad of ["[]", "null", '{"jellyfin":4}', '{"jellyfin":"soon"}']) assert.equal(readDowns(bad), null, bad);
});

test("Beszel going quiet stamps no stop time on anything", async (t) => {
  const file = join(await folder(t), "apps-down.json");
  let at = Date.parse("2026-05-12T16:51:00Z");
  let answer = read(["jellyfin", "kuma", "caddy"]);
  const downs = createDowns({ file, now: () => new Date(at), read: async () => answer });
  await downs.look();
  at += 60_000;
  answer = { ...read([]), stale: 3 };
  await downs.look();
  assert.deepEqual(["jellyfin", "kuma", "caddy"].map((id) => downs.since(id)), [null, null, null]);
  assert.deepEqual((await readdir(join(file, ".."))).filter((name) => name === "apps-down.json"), []);
  at += 60_000;
  answer = read(["jellyfin", "kuma", "caddy"]);
  await downs.look();
  assert.deepEqual(["jellyfin", "kuma", "caddy"].map((id) => downs.since(id)), [null, null, null]);
});

test("a time that couldn't be saved is saved by a later look, though nothing has changed since", async (t) => {
  const kept = join(await folder(t), "kept");
  const file = join(kept, "apps-down.json");
  let at = Date.parse("2026-05-12T16:51:00Z");
  let up = ["jellyfin", "kuma"];
  const said: string[] = [];
  const make = () => createDowns({ file, now: () => new Date(at), read: async () => read(up), log: (_facts, line) => void said.push(line) });
  const downs = make();
  await downs.look();
  await writeFile(kept, "in the way");
  at += 60_000;
  up = ["kuma"];
  await downs.look();
  assert.deepEqual([downs.since("jellyfin"), said.length], ["2026-05-12T16:52:00.000Z", 1]);
  await rm(kept);
  at += 60_000;
  await downs.look();
  assert.equal(await readFile(file, "utf8"), '{"jellyfin":"2026-05-12T16:52:00.000Z"}\n');
  const again = make();
  await again.look();
  assert.equal(again.since("jellyfin"), "2026-05-12T16:52:00.000Z");
});
