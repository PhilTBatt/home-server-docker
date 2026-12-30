import assert from "node:assert/strict";
import { mkdtemp, readFile, stat, writeFile, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createOfficeDays, createOfficeStore, nextDay, readOneOffs, weekdayOf, type OneOff, type OfficeStore } from "./days.js";

const tuesday = new Date("2026-12-01T07:00:00.000Z");
const wednesday = new Date("2026-12-02T07:00:00.000Z");

function memoryStore(start: OneOff[] | "missing" | null = "missing") {
  const saves: OneOff[][] = [];
  const store: OfficeStore = { load: async () => start, save: async (oneOffs) => void saves.push(oneOffs) };
  return { store, saves };
}

test("days are counted in London, across a month end and a clock change", () => {
  assert.equal(nextDay("2026-11-30"), "2026-12-01");
  assert.equal(nextDay("2026-12-31"), "2027-01-01");
  assert.equal(nextDay("2027-03-27"), "2027-03-28");
  assert.equal(weekdayOf("2026-12-01"), "tue");
  assert.equal(weekdayOf("2026-12-06"), "sun");
  const office = createOfficeDays({ settings: { days: ["tue"] }, store: memoryStore().store });
  assert.equal(office.view(new Date("2026-12-01T23:30:00.000Z")).today.day, "2026-12-01");
  assert.equal(office.view(new Date("2027-06-01T23:30:00.000Z")).today.day, "2027-06-02", "after 23:00 UTC in summer it's already the next day in London");
});

test("the usual days come from OFFICE_DAYS, and today and tomorrow say which they are", async () => {
  const office = createOfficeDays({ settings: { days: ["tue", "thu"] }, store: memoryStore().store });
  await office.load(tuesday);
  assert.deepEqual(office.view(tuesday), { days: ["tue", "thu"], today: { day: "2026-12-01", weekday: "tue", office: true, oneOff: false }, tomorrow: { day: "2026-12-02", weekday: "wed", office: false, oneOff: false }, oneOffs: [] });
  assert.equal(office.officeToday(tuesday), true);
  assert.equal(office.officeToday(wednesday), false);
});

test("I'm going in tomorrow adds a one-off day that lasts that day only, and is saved", async () => {
  const { store, saves } = memoryStore();
  const office = createOfficeDays({ settings: { days: ["tue", "thu"] }, store });
  await office.load(tuesday);
  const answer = await office.set("tomorrow", true, tuesday);
  assert.deepEqual([answer.changed, answer.day], [true, { day: "2026-12-02", weekday: "wed", office: true, oneOff: true }]);
  assert.deepEqual(saves, [[{ day: "2026-12-02", office: true }]]);
  assert.equal(office.officeToday(wednesday), true);
  assert.equal(office.officeToday(new Date("2026-12-09T07:00:00.000Z")), false, "next Wednesday is a home day again");
  assert.deepEqual(office.view(new Date("2026-12-03T07:00:00.000Z")).oneOffs, [], "gone from the list once the day has passed");
});

test("I'm working from home tomorrow drops a usual day, and saying the usual thing takes a one-off away", async () => {
  const { store, saves } = memoryStore();
  const office = createOfficeDays({ settings: { days: ["tue", "thu"] }, store });
  await office.load(wednesday);
  assert.deepEqual((await office.set("tomorrow", false, wednesday)).day, { day: "2026-12-03", weekday: "thu", office: false, oneOff: true });
  assert.equal(office.officeToday(new Date("2026-12-03T07:00:00.000Z")), false);
  const back = await office.set("tomorrow", true, wednesday);
  assert.deepEqual([back.changed, back.day.oneOff, back.day.office], [true, false, true]);
  assert.deepEqual(saves, [[{ day: "2026-12-03", office: false }], []]);
});

test("asking for what the day already is changes nothing and saves nothing", async () => {
  const { store, saves } = memoryStore();
  const office = createOfficeDays({ settings: { days: ["tue"] }, store });
  await office.load(tuesday);
  const answer = await office.set("today", true, tuesday);
  assert.deepEqual([answer.changed, answer.day.office, answer.day.oneOff], [false, true, false]);
  assert.deepEqual(saves, []);
});

test("today can be changed too, which the train alerts follow straight away", async () => {
  const office = createOfficeDays({ settings: { days: ["tue"] }, store: memoryStore().store });
  await office.load(tuesday);
  await office.set("today", false, tuesday);
  assert.equal(office.officeToday(tuesday), false);
});

test("today and tomorrow set at the same moment are both kept, and a save that fails doesn't stop the next", async () => {
  const { store, saves } = memoryStore();
  let fail = false;
  const office = createOfficeDays({ settings: { days: ["tue"] }, store: { load: store.load, save: async (oneOffs) => (fail ? Promise.reject(new Error("Couldn't save the one-off day")) : store.save(oneOffs)) } });
  await office.load(tuesday);
  await Promise.all([office.set("today", false, tuesday), office.set("tomorrow", true, tuesday)]);
  const both = [{ day: "2026-12-01", office: false }, { day: "2026-12-02", office: true }];
  assert.deepEqual([office.view(tuesday).oneOffs, saves.at(-1)], [both, both]);
  fail = true;
  await assert.rejects(office.set("tomorrow", false, tuesday), /Couldn't save/);
  fail = false;
  assert.deepEqual((await office.set("today", true, tuesday)).view.oneOffs, [both[1]]);
});

test("loading keeps only one-offs from today on, and an unreadable file starts with none", async () => {
  const warned: string[] = [];
  const kept = createOfficeDays({ settings: { days: ["tue"] }, store: memoryStore([{ day: "2026-11-30", office: true }, { day: "2026-12-02", office: true }]).store });
  await kept.load(tuesday);
  assert.deepEqual(kept.view(tuesday).oneOffs, [{ day: "2026-12-02", office: true }]);
  const broken = createOfficeDays({ settings: { days: ["tue"] }, store: memoryStore(null).store, log: { warn: (_fields, message) => void warned.push(message) } });
  await broken.load(tuesday);
  assert.deepEqual(broken.view(tuesday).oneOffs, []);
  assert.equal(warned.length, 1);
});

test("a failed save leaves the day as it was and says so", async () => {
  const office = createOfficeDays({ settings: { days: ["tue"] }, store: { load: async () => "missing", save: async () => Promise.reject(new Error("Couldn't save the one-off day")) } });
  await office.load(tuesday);
  await assert.rejects(office.set("tomorrow", true, tuesday), /Couldn't save/);
  assert.equal(office.officeToday(wednesday), false);
});

test("the file holds only days and yes or no, is written mode 600, and anything else in it is refused", async () => {
  const folder = await mkdtemp(join(tmpdir(), "b95office-"));
  const path = join(folder, "office-days.json");
  const store = createOfficeStore(path);
  assert.equal(await store.load(), "missing");
  await store.save([{ day: "2026-12-02", office: true }]);
  assert.equal(await readFile(path, "utf8"), '{"oneOffs":[{"day":"2026-12-02","office":true}]}');
  assert.equal((await stat(path)).mode & 0o777, 0o600);
  assert.deepEqual(await store.load(), [{ day: "2026-12-02", office: true }]);
  await writeFile(path, "not json");
  assert.equal(await store.load(), null);
  for (const text of ['{"oneOffs":[{"day":"2026-02-30","office":true}]}', '{"oneOffs":[{"day":"2026-12-02","office":"yes"}]}', '{"oneOffs":[{"day":"2026-12-02","office":true,"note":"x"}]}', '{"oneOffs":[{"day":"2026-12-02","office":true},{"day":"2026-12-02","office":false}]}', '{"oneOffs":{}}', "[]"]) assert.equal(readOneOffs(text), null, text);
});

test("a one-off days file that's damaged or can't be read is moved aside, never written over", async () => {
  const folder = await mkdtemp(join(tmpdir(), "office-aside-"));
  const path = join(folder, "office-days.json");
  const store = createOfficeStore(path);
  await writeFile(path, "{half");
  assert.equal(await store.load(), null);
  assert.equal(await readFile(`${path}.bad`, "utf8"), "{half");
  await rm(`${path}.bad`);
  await mkdir(path);
  assert.equal(await store.load(), null);
  assert.ok((await stat(`${path}.bad`)).isDirectory());
  await rm(folder, { recursive: true, force: true });
});
