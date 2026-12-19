import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { emptyBuild, nullFacts, type Build } from "./model.js";
import { copyName, createPcStore, mostBuilds, mostLessons, PcFileBad, pcFile, pcFileMostBytes, PcFull, pcView, readLessons, readPcFile, readSaved, Stale, type Saved } from "./store.js";

const at = new Date("2026-12-16T12:00:00.000Z");
const later = new Date("2026-12-16T12:05:00.000Z");

async function folder(): Promise<string> {
  return mkdtemp(join(tmpdir(), "pc-store-"));
}

function ids(): () => string {
  let n = 0;
  return () => (++n).toString(16).padStart(8, "0");
}

function example(): Build {
  return {
    v: 1,
    parts: [
      { id: "case1", kind: "case", name: "Example case", ref: null, guess: false, have: "need", paid: null, at: null, facts: { ...nullFacts("case"), boards: ["Micro ATX"] } },
      { id: "cpu1", kind: "cpu", name: "Example CPU", ref: null, guess: false, have: "bought", paid: 8999, at: null, facts: { ...nullFacts("cpu"), socket: "AM4", watts: 65 } },
    ],
    plugs: [],
    standoffs: false,
    budget: 40000,
  };
}

function saved(fields: Partial<Saved> = {}): Saved {
  return { id: "0000000a", name: "Example blink", rev: 1, changed: at.toISOString(), by: "phone", build: example(), ...fields };
}

function fileOf(builds: unknown[], open: unknown = null, lessons: unknown = []): string {
  return JSON.stringify({ builds, open, lessons });
}

test("the file lives in /data and the limits are the ones the notes give", () => {
  assert.deepEqual([pcFile, mostBuilds, mostLessons, pcFileMostBytes], ["/data/pc.json", 30, 40, 2 * 1024 * 1024]);
});

test("the file is read strictly: one odd key, a build the model refuses, a repeated id, an open id that isn't there or anything over a limit makes the whole file bad", () => {
  assert.deepEqual(readPcFile(fileOf([saved()], "0000000a", ["ohms-law", "first-led"])), { builds: [saved()], open: "0000000a", lessons: ["ohms-law", "first-led"] });
  assert.deepEqual(readPcFile(fileOf([])), { builds: [], open: null, lessons: [] });
  const bad: [string, string][] = [
    ["empty", ""],
    ["cut short", "{"],
    ["a list", "[]"],
    ["an extra key", JSON.stringify({ builds: [], open: null, lessons: [], more: 1 })],
    ["no lessons", JSON.stringify({ builds: [], open: null })],
    ["builds not a list", fileOf({} as never)],
    ["an extra key on a build", fileOf([{ ...saved(), extra: 1 }])],
    ["a missing key on a build", fileOf([{ id: "0000000a", name: "Example", rev: 1, changed: at.toISOString(), build: example() }])],
    ["a repeated id", fileOf([saved(), saved({ name: "Example two" })])],
    ["an id that isn't 8 hex", fileOf([saved({ id: "ZZ" })])],
    ["a padded name", fileOf([saved({ name: " padded" })])],
    ["a name with markup", fileOf([saved({ name: "<b>Example</b>" })])],
    ["a long name", fileOf([saved({ name: "x".repeat(41) })])],
    ["rev 0", fileOf([saved({ rev: 0 })])],
    ["a part rev", fileOf([saved({ rev: 1.5 })])],
    ["a rev in words", fileOf([saved({ rev: "1" as never })])],
    ["a loose time", fileOf([saved({ changed: "today" })])],
    ["an unknown writer", fileOf([saved({ by: "wall" as never })])],
    ["a build with an odd key", fileOf([saved({ build: { ...example(), extra: 1 } as never })])],
    ["a build with a plug to nothing", fileOf([saved({ build: { ...example(), plugs: [{ id: "c1", kind: "atx24", from: "psu1", to: "board1.atx24" }] } })])],
    ["a build of another version", fileOf([saved({ build: { ...example(), v: 2 } as never })])],
    ["a name past 40", fileOf([saved({ name: "x".repeat(41) })])],
    ["open naming nothing", fileOf([saved()], "0000000b")],
    ["open not a string", fileOf([saved()], 1)],
    ["lessons not a list", fileOf([], null, "ohms-law")],
    ["a lesson with a space", fileOf([], null, ["ohms law"])],
    ["a lesson in capitals", fileOf([], null, ["Ohms"])],
    ["a long lesson", fileOf([], null, ["x".repeat(33)])],
    ["a repeated lesson", fileOf([], null, ["a", "a"])],
    ["too many lessons", fileOf([], null, Array.from({ length: mostLessons + 1 }, (_, i) => `lesson-${i}`))],
    ["too many builds", fileOf(Array.from({ length: mostBuilds + 1 }, (_, i) => saved({ id: i.toString(16).padStart(8, "0") })))],
    ["too big", `${fileOf([saved()])}${" ".repeat(pcFileMostBytes)}`],
  ];
  for (const [why, text] of bad) assert.equal(readPcFile(text), null, why);
  assert.notEqual(readPcFile(fileOf(Array.from({ length: mostBuilds }, (_, i) => saved({ id: i.toString(16).padStart(8, "0") })), null, Array.from({ length: mostLessons }, (_, i) => `lesson-${i}`))), null);
  assert.equal(readSaved(saved({ by: "claude" }))?.by, "claude");
  assert.equal(readLessons(["a", 1]), null);
});

test("the list sorts by name and gives counts, never a build's parts or names", () => {
  const view = pcView({ builds: [saved({ id: "0000000b", name: "nas test" }), saved({ name: "Example blink" }), saved({ id: "0000000c", name: "Empty", build: emptyBuild() })], open: "0000000b", lessons: ["first-led"] });
  assert.deepEqual(view.builds.map((one) => [one.name, one.parts, one.plugs]), [["Empty", 0, 0], ["Example blink", 2, 0], ["nas test", 2, 0]]);
  assert.deepEqual(Object.keys(view.builds[0] ?? {}).sort(), ["by", "changed", "id", "name", "parts", "plugs", "rev"]);
  assert.doesNotMatch(JSON.stringify(view), /Example CPU/);
  assert.deepEqual([view.open, view.lessons, view.most], ["0000000b", ["first-led"], mostBuilds]);
});

test("a copy's name says so, fits in 40 characters and never repeats another's", () => {
  assert.equal(copyName("Example blink", ["Example blink"]), "Copy of Example blink");
  assert.equal(copyName("Example blink", ["Example blink", "Copy of Example blink"]), "Copy of Example blink 2");
  assert.equal(copyName("Example blink", ["Copy of Example blink", "Copy of Example blink 2"]), "Copy of Example blink 3");
  const long = "x".repeat(40);
  assert.equal(copyName(long, []), `Copy of ${"x".repeat(32)}`);
  assert.equal(copyName(long, [`Copy of ${"x".repeat(32)}`]), `Copy of ${"x".repeat(30)} 2`);
  assert.equal(copyName(`${"x".repeat(31)} yz`, []), `Copy of ${"x".repeat(31)}`);
  for (const name of [copyName(long, []), copyName(long, [`Copy of ${"x".repeat(32)}`])]) assert.equal(name.length, 40);
});

test("adding, saving, copying, opening, lessons and removing are saved whole to a file only the API can read, and read back by a new store", async () => {
  const dir = await folder();
  const file = join(dir, "data", "pc.json");
  const store = createPcStore({ file, newId: ids() });
  assert.deepEqual(await store.list(), { builds: [], open: null, lessons: [], most: mostBuilds });
  assert.equal(await store.get("00000001"), null);
  const added = await store.add("Example blink", example(), "phone", at);
  assert.deepEqual(added, { id: "00000001", name: "Example blink", rev: 1, changed: at.toISOString(), by: "phone", build: example() });
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  assert.equal((await stat(join(dir, "data"))).mode & 0o777, 0o700);
  assert.equal(await store.setOpen("00000001"), true);
  assert.equal(await store.setOpen("0000ffff"), false);
  assert.deepEqual((await store.opened())?.id, "00000001");
  const renamed = await store.save("00000001", { name: "Example fade" }, 1, "phone", later);
  assert.deepEqual([renamed?.name, renamed?.rev, renamed?.changed, renamed?.build], ["Example fade", 2, later.toISOString(), example()]);
  const drawn = await store.save("00000001", { build: emptyBuild() }, 2, "phone", later);
  assert.deepEqual([drawn?.name, drawn?.rev, drawn?.build], ["Example fade", 3, emptyBuild()]);
  assert.equal(await store.save("0000ffff", { name: "Example" }, 1, "phone", later), null);
  const copy = await store.copy("00000001", later);
  assert.deepEqual([copy?.id, copy?.name, copy?.rev, copy?.by, copy?.build], ["00000002", "Copy of Example fade", 1, "phone", emptyBuild()]);
  assert.equal(await store.copy("0000ffff", later), null);
  assert.deepEqual(await store.setLessons(["first-led", "ohms-law"]), ["first-led", "ohms-law"]);
  await assert.rejects(store.setLessons(["Not An Id"]), RangeError);
  const text = await readFile(file, "utf8");
  assert.equal(text.endsWith("\n"), true);
  assert.deepEqual(Object.keys(JSON.parse(text)), ["builds", "open", "lessons"]);
  const again = createPcStore({ file });
  assert.deepEqual(await again.list(), await store.list());
  assert.deepEqual((await again.list()).builds.map((one) => [one.id, one.name, one.rev]), [["00000002", "Copy of Example fade", 1], ["00000001", "Example fade", 3]]);
  assert.deepEqual([(await again.list()).open, (await again.list()).lessons], ["00000001", ["first-led", "ohms-law"]]);
  assert.equal(await store.remove("0000ffff"), false);
  assert.equal(await store.remove("00000002"), true);
  assert.equal((await store.list()).open, "00000001", "removing another build leaves the open one alone");
  assert.equal(await store.remove("00000001"), true);
  assert.deepEqual(await store.list(), { builds: [], open: null, lessons: ["first-led", "ohms-law"], most: mostBuilds });
  assert.equal(await store.opened(), null);
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { builds: [], open: null, lessons: ["first-led", "ohms-law"] });
  await store.add("Example", example(), "phone", at);
  assert.equal(await store.setOpen("00000003"), true);
  assert.equal(await store.setOpen(null), true);
  assert.equal((await store.list()).open, null);
});

test("a save from an old rev is refused with the stored build, changes nothing, and two saves at once can't both win", async () => {
  const dir = await folder();
  const file = join(dir, "pc.json");
  const store = createPcStore({ file, newId: ids() });
  await store.add("Example", example(), "phone", at);
  await store.ops("00000001", [{ op: "set", id: "cpu1", fact: "watts", value: 88 }], "jarvis", later);
  const before = await readFile(file, "utf8");
  await assert.rejects(store.save("00000001", { build: emptyBuild() }, 1, "phone", later), (error: unknown) => {
    assert.ok(error instanceof Stale);
    assert.deepEqual([error.current.rev, error.current.by, (error.current.build.parts[1]?.facts as { watts: number }).watts], [2, "jarvis", 88]);
    return true;
  });
  assert.equal(await readFile(file, "utf8"), before);
  for (const rev of [0, 3, 99]) await assert.rejects(store.save("00000001", { name: "Other" }, rev, "phone", later), Stale);
  const both = await Promise.allSettled([store.save("00000001", { name: "First" }, 2, "phone", later), store.save("00000001", { name: "Second" }, 2, "phone", later)]);
  assert.deepEqual(both.map((one) => one.status), ["fulfilled", "rejected"]);
  assert.deepEqual([(await store.get("00000001"))?.name, (await store.get("00000001"))?.rev], ["First", 3]);
});

test("ops are applied all or nothing, bump the rev once, say who made them and what was made", async () => {
  const dir = await folder();
  const file = join(dir, "pc.json");
  const store = createPcStore({ file, newId: ids() });
  await store.add("Example", example(), "phone", at);
  const done = await store.ops("00000001", [{ op: "add", kind: "board", facts: { socket: "AM4" }, at: "tray" }, { op: "add", kind: "psu" }, { op: "plug", kind: "atx24", from: "psu1", to: "board1.atx24" }], "claude", later);
  assert.ok(done !== null && !("problem" in done));
  assert.deepEqual([done.made, done.saved.rev, done.saved.by, done.saved.changed, done.saved.name], [["board1", "psu1", "c1"], 2, "claude", later.toISOString(), "Example"]);
  assert.deepEqual(done.before, example());
  assert.deepEqual([done.saved.build.parts.length, done.saved.build.plugs.length], [4, 1]);
  const before = await readFile(file, "utf8");
  const failed = await store.ops("00000001", [{ op: "add", kind: "gpu" }, { op: "remove", id: "gpu9" }], "jarvis", later);
  assert.deepEqual(failed, { problem: "There's no part called gpu9." });
  assert.equal(await readFile(file, "utf8"), before);
  assert.deepEqual([(await store.get("00000001"))?.rev, (await store.get("00000001"))?.by], [2, "claude"]);
  assert.equal(await store.ops("0000ffff", [{ op: "remove", id: "cpu1" }], "jarvis", later), null);
});

test("at 30 builds another add or copy is refused and nothing is written", async () => {
  const dir = await folder();
  const file = join(dir, "pc.json");
  await writeFile(file, fileOf(Array.from({ length: mostBuilds }, (_, i) => saved({ id: (i + 100).toString(16).padStart(8, "0") }))));
  const before = await readFile(file, "utf8");
  const store = createPcStore({ file });
  await assert.rejects(store.add("Example", example(), "phone", at), PcFull);
  await assert.rejects(store.copy((100).toString(16).padStart(8, "0"), at), PcFull);
  assert.equal(await readFile(file, "utf8"), before);
  assert.equal(await store.remove((100).toString(16).padStart(8, "0")), true);
  assert.equal((await store.add("Example", example(), "phone", at)).rev, 1);
  assert.equal((await store.list()).builds.length, mostBuilds);
});

test("a file that can't be read shows empty, refuses every change without touching it, is noted once, and works again once fixed or removed", async () => {
  const dir = await folder();
  const file = join(dir, "pc.json");
  const bad = fileOf([{ ...saved(), extra: 1 }]);
  await writeFile(file, bad);
  const notes: [string, string][] = [];
  const store = createPcStore({ file, newId: ids(), note: (facts, line) => notes.push([String(facts.event), line]) });
  assert.deepEqual(await store.list(), { builds: [], open: null, lessons: [], most: mostBuilds });
  assert.equal(await store.get("0000000a"), null);
  assert.equal(await store.opened(), null);
  await assert.rejects(store.add("Example", example(), "phone", at), PcFileBad);
  await assert.rejects(store.save("0000000a", { name: "Example" }, 1, "phone", at), PcFileBad);
  await assert.rejects(store.copy("0000000a", at), PcFileBad);
  await assert.rejects(store.remove("0000000a"), PcFileBad);
  await assert.rejects(store.setOpen(null), PcFileBad);
  await assert.rejects(store.setOpen("0000000a"), PcFileBad);
  await assert.rejects(store.ops("0000000a", [{ op: "remove", id: "cpu1" }], "jarvis", at), PcFileBad);
  await assert.rejects(store.setLessons(["first-led"]), PcFileBad);
  assert.equal(await readFile(file, "utf8"), bad);
  assert.deepEqual(notes, [["bad file", "the saved builds' file couldn't be read, so it shows empty and changes nothing until it's fixed"]]);
  await writeFile(file, fileOf([saved()], "0000000a"));
  assert.equal((await store.list()).open, "0000000a");
  assert.equal((await store.save("0000000a", { name: "Example fixed" }, 1, "phone", later))?.rev, 2);
  const other = join(dir, "other.json");
  await writeFile(other, "{");
  const removed = createPcStore({ file: other, newId: ids() });
  await assert.rejects(removed.add("Example", example(), "phone", at), PcFileBad);
  await rm(other);
  assert.equal((await removed.add("Example", example(), "phone", at)).id, "00000001");
  const asFolder = join(dir, "folder.json");
  await mkdir(asFolder);
  const unreadable = createPcStore({ file: asFolder, note: (facts) => notes.push([String(facts.event), ""]) });
  assert.deepEqual((await unreadable.list()).builds, []);
  await assert.rejects(unreadable.add("Example", example(), "phone", at), PcFileBad);
  assert.equal(notes.at(-1)?.[0], "unreadable");
  assert.equal(notes.length, 2);
});

test("when the save throws, as on a full disk, the change is not kept in memory: the store still shows the last saved state", async () => {
  const dir = await folder();
  const file = join(dir, "pc.json");
  await writeFile(file, fileOf([saved()], null, ["first-led"]));
  const state = { full: true, writes: 0 };
  const store = createPcStore({
    file,
    newId: ids(),
    save: async (path, text) => {
      state.writes += 1;
      if (state.full) throw Object.assign(new Error("no space left on device"), { code: "ENOSPC" });
      await writeFile(path, text);
    },
  });
  const before = await store.list();
  await assert.rejects(store.add("Example two", example(), "phone", later), /no space/);
  await assert.rejects(store.save("0000000a", { name: "Renamed" }, 1, "phone", later), /no space/);
  await assert.rejects(store.copy("0000000a", later), /no space/);
  await assert.rejects(store.remove("0000000a"), /no space/);
  await assert.rejects(store.setOpen("0000000a"), /no space/);
  await assert.rejects(store.ops("0000000a", [{ op: "remove", id: "cpu1" }], "jarvis", later), /no space/);
  await assert.rejects(store.setLessons([]), /no space/);
  assert.equal(state.writes, 7);
  assert.deepEqual(await store.list(), before);
  assert.deepEqual(await store.get("0000000a"), saved());
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { builds: [saved()], open: null, lessons: ["first-led"] });
  state.full = false;
  assert.equal((await store.save("0000000a", { name: "Renamed" }, 1, "phone", later))?.rev, 2, "the rev a failed save would have used is still free");
  assert.equal(await store.setOpen("0000000a"), true);
  assert.equal(await store.setOpen("0000000a"), true);
  assert.equal(state.writes, 9, "opening what's already open writes nothing");
});
