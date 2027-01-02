import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { createFilmStore, freeLeastBytes } from "./film.js";
import { createLogStore, drivesPersonal, mostLogs } from "./log-store.js";
import type { DriveLog } from "./log.js";

const [one, two] = ["0000000a", "0000000b"];
const folderFor = async (t: TestContext) => {
  const dir = await mkdtemp(join(tmpdir(), "drive-films-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return join(dir, "films");
};

test("a video is read back a picture at a time, after a restart too, and only its owner can open the files", async (t) => {
  const folder = await folderFor(t);
  const films = createFilmStore({ folder });
  const film = films.write(one);
  assert.deepEqual([film.add(0, Buffer.from("first")), film.add(80, Buffer.from("second one")), film.add(160, Buffer.from("3"))], ["kept", "kept", "kept"]);
  film.end(true);
  assert.deepEqual([...(await films.list()).keys()], [one], "one that's still being saved is waited for, not left out");
  await films.settled();
  assert.deepEqual([(await stat(join(folder, `${one}.film`))).mode & 0o777, (await stat(folder)).mode & 0o777], [0o600, 0o700]);
  for (const store of [films, createFilmStore({ folder })]) {
    assert.deepEqual([[...(await store.list())], await store.times(one)], [[[one, { frames: 3, bytes: 16 }]], [0, 80, 160]]);
    assert.deepEqual(await Promise.all([0, 1, 2, 3].map(async (n) => (await store.frame(one, n))?.toString() ?? null)), ["first", "second one", "3", null]);
    assert.deepEqual([await store.times(two), await store.frame(two, 0)], [null, null]);
  }
});

test("a video for a drive that wasn't kept leaves nothing behind, nor does one with no pictures", async (t) => {
  const folder = await folderFor(t);
  const films = createFilmStore({ folder });
  const film = films.write(one);
  film.add(0, Buffer.from("first"));
  film.end(false);
  films.write(two).end(true);
  await films.settled();
  assert.deepEqual([await readdir(folder), (await films.list()).size], [[], 0]);
});

test("pictures left by a hub that was cut off are taken away when it's back, and a whole video beside them stays", async (t) => {
  const folder = await folderFor(t);
  const films = createFilmStore({ folder });
  const film = films.write(one);
  film.add(0, Buffer.from("first"));
  film.end(true);
  await films.settled();
  await writeFile(join(folder, `${two}.film.part`), "a picture of a room");
  await writeFile(join(folder, "0000000c.film"), "a picture of a room");
  await writeFile(join(folder, "0000000d.json"), "{}");
  await writeFile(join(folder, "0000000d.film"), "a picture of a room");
  const said: string[] = [];
  assert.deepEqual([...(await createFilmStore({ folder, note: (event) => void said.push(event) }).list()).keys()], [one]);
  assert.deepEqual([(await readdir(folder)).sort(), said], [[`${one}.film`, `${one}.json`], ["unfinished videos removed"]]);
});

test("one that gets too long stops there and keeps what it has, and a full disk refuses a new one", async (t) => {
  const folder = await folderFor(t);
  let free = freeLeastBytes;
  const films = createFilmStore({ folder, most: 10, free: async () => free });
  const film = films.write(one);
  assert.deepEqual([film.add(0, Buffer.from("123456")), film.add(80, Buffer.from("123456")), film.add(160, Buffer.from("1234"))], ["kept", "full", "kept"]);
  film.end(true);
  await films.settled();
  assert.deepEqual(await films.times(one), [0, 160]);
  assert.equal(await films.room(), true);
  free -= 1;
  assert.equal(await films.room(), false);
  assert.equal(await createFilmStore({ folder }).room().then((is) => typeof is), "boolean", "the real disk can be asked");
});

test("a disk that breaks says so, stops the recording and leaves nothing half done", async (t) => {
  const folder = await folderFor(t);
  await mkdir(join(folder, ".."), { recursive: true });
  await writeFile(folder, "a file where the folder should be");
  const said: string[] = [];
  const films = createFilmStore({ folder, note: (event) => void said.push(event) });
  const film = films.write(one);
  film.add(0, Buffer.from("first"));
  await new Promise((done) => setTimeout(done, 50));
  assert.equal(film.add(80, Buffer.from("second")), "gone");
  film.end(true);
  await films.settled();
  assert.deepEqual(said, ["video not saved"]);
  assert.equal(await readFile(folder, "utf8"), "a file where the folder should be");
});

test("forgetting takes every video, one that's being made too", async (t) => {
  const folder = await folderFor(t);
  const films = createFilmStore({ folder });
  const done = films.write(one);
  done.add(0, Buffer.from("first"));
  done.end(true);
  const going = films.write(two);
  going.add(0, Buffer.from("first"));
  await films.settled();
  await writeFile(join(folder, "0000000c.film.part"), "a picture of a room");
  await films.forget();
  assert.deepEqual(await readdir(folder), [], "gone by the time it says so, not when the drive ends");
  assert.equal(going.add(80, Buffer.from("second")), "gone");
  going.end(true);
  await films.settled();
  assert.deepEqual([await readdir(folder), (await films.list()).size], [[], 0]);
  assert.equal(await films.remove(one), false);
});

test("something in the folder that can't be read or removed takes no good video with it, and hides none", async (t) => {
  const folder = await folderFor(t);
  const films = createFilmStore({ folder });
  for (const id of [one, two]) {
    const film = films.write(id);
    film.add(0, Buffer.from("first"));
    film.end(true);
  }
  await films.settled();
  await mkdir(join(folder, "lost+found"));
  await mkdir(join(folder, "0000000c.film.part"));
  await rm(join(folder, `${two}.json`));
  await mkdir(join(folder, `${two}.json`));
  assert.deepEqual([...(await createFilmStore({ folder }).list()).keys()], [one]);
  assert.ok((await readdir(folder)).includes(`${two}.film`), "one that can't be read this time is left for the next");
});

test("videos that can't be listed don't stop a drive being saved, and then no old drive is dropped", async (t) => {
  const folder = await folderFor(t);
  const logs = createLogStore({ folder, held: () => Promise.reject(new Error("the disk is broken")) });
  const like = (index: number) => ({ head: { v: 1, id: index.toString(16).padStart(8, "0"), started: new Date(index * 60_000).toISOString(), pretend: false }, body: {} }) as unknown as DriveLog;
  for (let index = 1; index <= mostLogs + 2; index += 1) await logs.add(like(index));
  assert.equal((await logs.list()).length, mostLogs + 2);
});

test("a drive with a video is never dropped to make room, and forgetting the drives forgets the videos first", async (t) => {
  const folder = await folderFor(t);
  const held = new Set(["00000001"]);
  const logs = createLogStore({ folder, held: async () => held });
  const like = (index: number) => ({ head: { v: 1, id: index.toString(16).padStart(8, "0"), started: new Date(index * 60_000).toISOString(), pretend: false }, body: {} }) as unknown as DriveLog;
  for (let index = 1; index <= mostLogs + 5; index += 1) await logs.add(like(index));
  const ids = (await logs.list()).map((head) => head.id);
  assert.deepEqual([ids.includes("00000001"), ids.includes("00000002")], [true, false]);
  const order: string[] = [];
  await drivesPersonal({ ...logs, forget: async () => void order.push("drives") }, { forget: async () => void order.push("videos") }, { forget: async () => void order.push("best laps") }, [folder]).forget?.(new Date());
  assert.deepEqual(order, ["videos", "best laps", "drives"]);
});
