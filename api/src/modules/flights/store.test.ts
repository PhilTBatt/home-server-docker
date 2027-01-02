import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, rm, stat, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { saveAtomically } from "../auth/sessions.js";
import { mostCrafts, mostFlights, rowOf } from "./flights.js";
import { flightsPersonal } from "./privacy.js";
import { createFlightStore, freeLeastBytes, FlightsFileBad, FlightsRefused } from "./store.js";
import { craft, draft, film, ids, jpeg, path, savedAt } from "./test-kit.js";

async function folderFor(t: TestContext): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "flights-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return join(dir, "flights");
}
const why = (reason: FlightsRefused["why"]) => (error: unknown) => error instanceof FlightsRefused && error.why === reason;
const files = async (folder: string) => ({ paths: (await readdir(join(folder, "paths")).catch(() => [])).sort(), films: (await readdir(join(folder, "films")).catch(() => [])).sort() });
const filed = async (folder: string) => JSON.parse(await readFile(join(folder, "flights.json"), "utf8")) as { flights: { id: string; pathFile: string; film: { file: string } | null }[] };

test("a flight and its film come back after a restart, with only the owner able to open the files and no temporary one left", async (t) => {
  const folder = await folderFor(t);
  const store = createFlightStore({ folder, newId: ids() });
  const flight = await store.add(draft(), savedAt);
  const { path: points, ...row } = flight;
  assert.deepEqual([flight.savedAt, points, flight.film], [savedAt.toISOString(), path(), null]);
  const bytes = film();
  const about = await store.putFilm(flight.id, bytes);
  assert.deepEqual(about, { frames: 2, width: 320, height: 180, bytes: bytes.length });
  for (const one of [store, createFlightStore({ folder })]) {
    assert.deepEqual(await one.list(), { crafts: [], flights: [{ ...row, film: about }] });
    assert.deepEqual(await one.get(flight.id), { ...flight, film: about });
    assert.ok((await one.film(flight.id)).equals(bytes));
  }
  const held = await files(folder);
  assert.deepEqual([(await readdir(folder)).sort(), held.paths.length, held.films.length], [["films", "flights.json", "paths"], 1, 1]);
  for (const one of [folder, join(folder, "paths"), join(folder, "films")]) assert.equal((await stat(one)).mode & 0o777, 0o700, one);
  for (const one of ["flights.json", join("paths", String(held.paths[0])), join("films", String(held.films[0]))]) assert.equal((await stat(join(folder, one))).mode & 0o777, 0o600, one);
});

test("the same save sent twice is one flight, and one sent again with other words takes them and keeps its film", async (t) => {
  const folder = await folderFor(t);
  const store = createFlightStore({ folder });
  const own = "abcdefabcdef";
  const first = await store.add(draft(), savedAt, own);
  const before = await files(folder);
  assert.deepEqual(await store.add(draft(), new Date(), own), first);
  assert.deepEqual(await files(folder), before, "nothing's written again");
  const about = await store.putFilm(own, film());
  const again = await store.add(draft({ note: "mended", path: path(6) }), new Date(), own);
  assert.deepEqual([again.id, again.savedAt, again.note, again.path.length, again.film], [own, first.savedAt, "mended", 6, about]);
  assert.deepEqual([(await store.list()).flights.length, (await store.get(own)).path.length, (await files(folder)).paths.length], [1, 6, 1]);
});

test("a changed note or launch leaves the glider as it was then, even when its id is sent again; another glider brings its own sizes", async (t) => {
  const store = createFlightStore({ folder: await folderFor(t) });
  const one = await store.addCraft(craft());
  const two = await store.addCraft(craft({ name: "Example two", span: 300 }));
  const then = { name: "Example glider", length: 180, span: 200, weight: 9.3, balance: null };
  const flight = await store.add(draft({ craft: then, craftId: one.id }), savedAt);
  const launch = { by: "launcher" as const, pull: 12, angle: 30 };
  const same = await store.change(flight.id, { note: "new", launch, craftId: one.id });
  assert.deepEqual(same, { ...flight, note: "new", launch });
  const other = await store.change(flight.id, { craftId: two.id });
  assert.deepEqual([other.craftId, other.craft, other.note], [two.id, { name: "Example two", length: 180, span: 300, weight: 9.3, balance: 25 }, "new"]);
  await assert.rejects(store.change(flight.id, { craftId: "ffffffffffff", note: "lost" }), why("no such craft"));
  await store.putCraft(two.id, craft({ name: "Example three" }));
  await store.removeCraft(two.id);
  assert.deepEqual(await store.get(flight.id), other, "editing and deleting a glider leave its flights alone");
  const none = await store.change(flight.id, { craftId: null });
  assert.deepEqual([none.craftId, none.craft], [null, null]);
  assert.deepEqual((await store.list()).crafts, [one]);
  await assert.rejects(store.change("ffffffffffff", { note: "" }), why("no flight"));
  await assert.rejects(store.putCraft(two.id, craft()), why("no craft"));
  await assert.rejects(store.removeCraft(two.id), why("no craft"));
});

test("a glider sent twice is one, with the words sent last", async (t) => {
  const store = createFlightStore({ folder: await folderFor(t) });
  await store.addCraft(craft(), "abcdefabcdef");
  await store.addCraft(craft({ note: "again" }), "abcdefabcdef");
  assert.deepEqual((await store.list()).crafts, [{ id: "abcdefabcdef", ...craft({ note: "again" }) }]);
});

test("a new film takes the old one's place, one that isn't whole changes nothing, and both go with the flight", async (t) => {
  const folder = await folderFor(t);
  const store = createFlightStore({ folder });
  const flight = await store.add(draft(), savedAt);
  await assert.rejects(store.film(flight.id), why("no film"));
  await store.putFilm(flight.id, film());
  const better = film({ pictures: [jpeg(50)] });
  await store.putFilm(flight.id, better);
  assert.equal((await files(folder)).films.length, 1);
  await assert.rejects(store.putFilm(flight.id, better.subarray(0, -1)), why("not a film"));
  await assert.rejects(store.putFilm("ffffffffffff", better), why("no flight"));
  assert.ok((await store.film(flight.id)).equals(better));
  await store.remove(flight.id);
  assert.deepEqual([await files(folder), (await store.list()).flights], [{ paths: [], films: [] }, []]);
  await assert.rejects(store.remove(flight.id), why("no flight"));
  await assert.rejects(store.get(flight.id), why("no flight"));
});

test("a flight isn't taken off the list while its film can't be deleted", async (t) => {
  const folder = await folderFor(t);
  const store = createFlightStore({ folder });
  const flight = await store.add(draft(), savedAt);
  await store.putFilm(flight.id, film());
  const name = join(folder, "films", String((await files(folder)).films[0]));
  await rm(name);
  await mkdir(name);
  await assert.rejects(store.remove(flight.id));
  assert.deepEqual((await store.list()).flights.map((one) => one.id), [flight.id]);
});

test("when the list can't be saved nothing has changed, and no file is left behind", async (t) => {
  const folder = await folderFor(t);
  let broken = false;
  const store = createFlightStore({ folder, save: async (file, text) => (broken ? Promise.reject(Object.assign(new Error("full"), { code: "ENOSPC" })) : saveAtomically(file, text)) });
  const kept = await store.addCraft(craft());
  const flight = await store.add(draft(), savedAt);
  const bytes = film();
  await store.putFilm(flight.id, bytes);
  const [list, held, text] = [await store.list(), await files(folder), await readFile(join(folder, "flights.json"), "utf8")];
  broken = true;
  for (const work of [() => store.add(draft(), savedAt), () => store.change(flight.id, { note: "lost" }), () => store.putFilm(flight.id, film({ width: 10 })), () => store.addCraft(craft()), () => store.putCraft(kept.id, craft({ note: "lost" })), () => store.removeCraft(kept.id)]) await assert.rejects(work(), { code: "ENOSPC" });
  assert.deepEqual([await store.list(), await files(folder), await readFile(join(folder, "flights.json"), "utf8")], [list, held, text]);
  assert.ok((await store.film(flight.id)).equals(bytes));
  await assert.rejects(store.remove(flight.id), { code: "ENOSPC" });
  assert.deepEqual([(await store.list()).flights.map((one) => [one.id, one.film]), (await files(folder)).films], [[[flight.id, null]], []], "its film has gone, and it says so");
  broken = false;
  await store.remove(flight.id);
  assert.deepEqual((await store.list()).flights, []);
});

test("changes asked for at once are made one after another, so none is lost", async (t) => {
  const folder = await folderFor(t);
  const store = createFlightStore({ folder });
  await Promise.all(Array.from({ length: 12 }, (_, n) => (n % 2 === 0 ? store.add(draft({ note: String(n) }), savedAt) : store.addCraft(craft({ note: String(n) })))));
  const again = await createFlightStore({ folder }).list();
  assert.deepEqual([again.flights.length, again.crafts.length], [6, 6]);
});

test("a full list and a full shelf take no more, but still take one that's sent again", async (t) => {
  const folder = await folderFor(t);
  await mkdir(folder, { recursive: true });
  const { path: _, ...details } = draft();
  const hex = (n: number, size: number) => n.toString(16).padStart(size, "0");
  await writeFile(join(folder, "flights.json"), JSON.stringify({ v: 1, crafts: Array.from({ length: mostCrafts }, (__, n) => ({ id: hex(n, 12), ...craft() })), flights: Array.from({ length: mostFlights }, (__, n) => ({ id: hex(n, 12), savedAt: details.at, ...details, pathFile: hex(n, 16), film: null })) }));
  const store = createFlightStore({ folder });
  await assert.rejects(store.add(draft(), savedAt), why("full"));
  await assert.rejects(store.addCraft(craft()), why("crafts full"));
  assert.equal((await store.add(draft({ note: "again" }), savedAt, hex(1, 12))).note, "again");
  assert.equal((await store.addCraft(craft({ note: "again" }), hex(1, 12))).note, "again");
});

test("files no flight names, left by a save that was cut off, go when the list is read, and nothing else in the folder does", async (t) => {
  const folder = await folderFor(t);
  const first = createFlightStore({ folder });
  const flight = await first.add(draft(), savedAt);
  await first.putFilm(flight.id, film());
  const held = await files(folder);
  await writeFile(join(folder, "films", "00000000000000ee.film"), "a picture of a room");
  await writeFile(join(folder, "paths", "00000000000000ee.json"), "[]");
  const before = new Date(Date.now() - 60_000);
  for (const old of [join(folder, "films", "00000000000000ee.film"), join(folder, "paths", "00000000000000ee.json")]) await utimes(old, before, before);
  await writeFile(join(folder, "films", "00000000000000ff.film"), "newer than the list");
  for (const other of [["films", "notes.txt"], ["films", "00000000000000ee.film.bak"], ["paths", "kept.json"]] as const) await writeFile(join(folder, ...other), "his own");
  const said: unknown[] = [];
  const store = createFlightStore({ folder, note: (facts) => void said.push(facts) });
  assert.equal((await store.list()).flights.length, 1);
  assert.deepEqual(await files(folder), { films: [...held.films, "00000000000000ee.film.bak", "00000000000000ff.film", "notes.txt"].sort(), paths: [...held.paths, "kept.json"].sort() });
  assert.deepEqual(said, [{ event: "strays removed", count: 2 }]);
  assert.equal((await store.film(flight.id)).length, film().length);
});

test("with the list damaged, unreadable or gone not one film is touched; a damaged one shows none, refuses every change, says so once and works again when it's mended", async (t) => {
  const folder = await folderFor(t);
  const first = createFlightStore({ folder });
  const flight = await first.add(draft(), savedAt);
  await first.putFilm(flight.id, film());
  const file = join(folder, "flights.json");
  const [held, good] = [await files(folder), await readFile(file, "utf8")];
  await writeFile(file, "{ half");
  const said: unknown[] = [];
  const store = createFlightStore({ folder, note: (facts) => void said.push(facts) });
  assert.deepEqual(await store.list(), { crafts: [], flights: [], damaged: true });
  for (const work of [() => store.get(flight.id), () => store.add(draft(), savedAt), () => store.change(flight.id, { note: "" }), () => store.remove(flight.id), () => store.putFilm(flight.id, film()), () => store.film(flight.id), () => store.addCraft(craft()), () => store.putCraft(flight.id, craft()), () => store.removeCraft(flight.id), () => store.held()]) await assert.rejects(work(), FlightsFileBad);
  assert.deepEqual([said, await readFile(file, "utf8"), await files(folder)], [[{ event: "bad file" }], "{ half", held]);
  await writeFile(file, good);
  const mended = await store.list();
  assert.deepEqual([mended.flights.length, "damaged" in mended], [1, false]);
  await rm(file);
  await mkdir(file);
  assert.equal((await createFlightStore({ folder }).list()).damaged, true);
  assert.deepEqual(await files(folder), held);
  await rm(file, { recursive: true });
  const away = createFlightStore({ folder });
  assert.deepEqual(await away.list(), { crafts: [], flights: [], damaged: true }, "a list that's been moved away may be coming back");
  await assert.rejects(away.add(draft(), savedAt), FlightsFileBad, "one save over nothing would make every older film a stray");
  await writeFile(file, good);
  assert.equal((await away.list()).flights.length, 1, "and it's read again once it's back");
  await away.add(draft(), savedAt);
  const after = createFlightStore({ folder });
  assert.equal((await after.list()).flights.length, 2);
  assert.deepEqual((await files(folder)).films, held.films);
});

test("a nearly full disk keeps the flight and turns its film away", async (t) => {
  const folder = await folderFor(t);
  let free = freeLeastBytes - 1;
  const store = createFlightStore({ folder, free: async () => free });
  const flight = await store.add(draft(), savedAt);
  await assert.rejects(store.putFilm(flight.id, film()), why("no room"));
  assert.deepEqual((await files(folder)).films, []);
  free = freeLeastBytes;
  await store.putFilm(flight.id, film());
  assert.equal((await files(folder)).films.length, 1);
});

test("a film that isn't there, as after a backup, is dropped from its flight; a lost or damaged path says so and the flight can still go", async (t) => {
  const folder = await folderFor(t);
  const first = createFlightStore({ folder });
  const flight = await first.add(draft(), savedAt);
  await first.putFilm(flight.id, film());
  await rm(join(folder, "films"), { recursive: true });
  const store = createFlightStore({ folder });
  assert.deepEqual((await store.get(flight.id)).film, null);
  await assert.rejects(store.film(flight.id), why("no film"));
  const where = join(folder, "paths", String((await files(folder)).paths[0]));
  for (const text of ["{ half", "[]", JSON.stringify(path(4)) + " ".repeat(70_000)]) {
    await writeFile(where, text);
    await assert.rejects(store.get(flight.id), why("path lost"), text.slice(0, 10));
  }
  await rm(where);
  await assert.rejects(store.get(flight.id), why("path lost"));
  await store.remove(flight.id);
  assert.deepEqual((await store.list()).flights, []);
});

test("a film on the disk that isn't the size that was saved is never sent", async (t) => {
  const folder = await folderFor(t);
  const store = createFlightStore({ folder });
  const flight = await store.add(draft(), savedAt);
  await store.putFilm(flight.id, film());
  await writeFile(join(folder, "films", String((await files(folder)).films[0])), "half");
  await assert.rejects(store.film(flight.id), why("no film"));
});

test("it's a personal store: counted with its oldest flight and every file's bytes, and forgotten whole, a damaged list too", async (t) => {
  const folder = await folderFor(t);
  const store = createFlightStore({ folder });
  const personal = flightsPersonal(store, folder);
  await store.add(draft({ at: "2027-01-02T09:00:00.000Z" }), savedAt);
  const flight = await store.add(draft({ at: "2027-01-01T09:00:00.000Z" }), savedAt);
  await store.putFilm(flight.id, film());
  const sizes = await Promise.all([join(folder, "flights.json"), ...(await files(folder)).paths.map((name) => join(folder, "paths", name)), ...(await files(folder)).films.map((name) => join(folder, "films", name))].map(async (name) => (await stat(name)).size));
  assert.deepEqual(await personal.count(new Date()), { items: 2, unit: "flights", bytes: sizes.reduce((sum, one) => sum + one, 0), oldest: "2027-01-01T09:00:00.000Z" });
  await writeFile(join(folder, "flights.json"), "{ half");
  const damaged = createFlightStore({ folder });
  assert.equal((await flightsPersonal(damaged, folder).count(new Date())).items, null);
  assert.equal(await flightsPersonal(damaged, folder).forget?.(new Date()), "forgot");
  await assert.rejects(stat(folder), { code: "ENOENT" });
  assert.deepEqual(await damaged.list(), { crafts: [], flights: [] });
  assert.equal((await damaged.add(draft(), savedAt)).note, "flatter flaps");
});

test("where a flight's files are named never leaves the store", async (t) => {
  const folder = await folderFor(t);
  const store = createFlightStore({ folder });
  const flight = await store.add(draft(), savedAt);
  await store.putFilm(flight.id, film());
  const [saved] = (await filed(folder)).flights;
  assert.ok(saved !== undefined && saved.film !== null);
  const told = JSON.stringify([await store.list(), await store.get(flight.id), rowOf(saved as never)]);
  assert.ok(!told.includes(saved.pathFile) && !told.includes(saved.film.file));
});
