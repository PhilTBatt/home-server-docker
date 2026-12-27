import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { wakesTomorrow } from "../look/day-night.js";
import { createOfficeDays, type OneOff } from "../office/days.js";
import { createMorning, createMorningStore, type MorningDay, type MorningStore } from "./morning.js";

const weekdays = ["mon", "tue", "wed", "thu", "fri"];
const settings = { at: 6 * 60 + 45, days: weekdays };
const at = (day: string, clock: string) => new Date(`${day}T${clock}:00.000Z`);
const newYearsEve = (clock: string) => at("2026-12-31", clock);
const newYearsDay = (clock: string) => at("2027-01-01", clock);

function memoryStore(): { store: MorningStore; saves: MorningDay[]; fail(): void } {
  const saves: MorningDay[] = [];
  let failing = false;
  return { store: { load: async () => "missing", save: async (day) => (failing ? Promise.reject(new Error("no room")) : void saves.push(day)) }, saves, fail: () => void (failing = true) };
}

function officeOf(days: string[]) {
  let oneOffs: OneOff[] = [];
  const office = createOfficeDays({ settings: { days }, store: { load: async () => "missing", save: async (next) => void (oneOffs = next) } });
  return { office, kept: () => oneOffs, byDay: (day: string) => office.officeToday(at(day, "12:00")) };
}

test("a bank holiday is a day off with nobody saying so: no waking that day, said the night before, and the next day is as usual", () => {
  const morning = createMorning({ settings, store: memoryStore().store });
  assert.deepEqual([morning.view(newYearsDay("06:50")).phase, morning.view(newYearsDay("06:50")).dayOff], ["skipped", true]);
  assert.equal(morning.view(newYearsEve("06:50")).phase, "speaking", "New Year's Eve isn't one");
  assert.equal(morning.view(newYearsEve("22:00")).offTomorrow, true);
  assert.equal(wakesTomorrow(morning.view(newYearsEve("22:00")), weekdays, newYearsEve("22:00")), null);
  assert.equal(morning.view(at("2027-01-04", "06:50")).phase, "speaking");
  assert.deepEqual([morning.view(at("2026-12-25", "06:50")).phase, morning.view(at("2026-12-28", "06:50")).phase, morning.view(at("2026-12-29", "06:50")).phase], ["skipped", "skipped", "speaking"], "Christmas Day, and the Monday Boxing Day moves to");
  assert.equal(createMorning({ settings: { ...settings, days: ["mon"] }, store: memoryStore().store }).view(newYearsDay("06:50")).phase, "none", "a day he's never woken on is still that");
});

test("cancel my day off puts a bank holiday's morning back, it's kept through a restart, and a day off said after that wins", async () => {
  const { store, saves } = memoryStore();
  const morning = createMorning({ settings, store });
  assert.equal((await morning.setOff("tomorrow", true, newYearsEve("21:00"))).changed, false, "it's a day off already");
  const back = await morning.setOff("tomorrow", false, newYearsEve("21:01"));
  assert.deepEqual([back.changed, back.day, back.view.offTomorrow], [true, "2027-01-01", undefined]);
  assert.deepEqual(saves.at(-1), { day: "2026-12-31", upAt: null, by: null, snoozedUntil: null, on: ["2027-01-01"] });
  const again = createMorning({ settings, store: { load: async () => saves.at(-1) as MorningDay, save: store.save } });
  await again.load(newYearsDay("06:30"));
  assert.equal(again.view(newYearsDay("06:50")).phase, "speaking");
  await again.up("phone", newYearsDay("06:51"));
  assert.deepEqual(saves.at(-1)?.on, ["2027-01-01"], "I'm up keeps it");
  assert.equal((await again.setOff("today", true, newYearsDay("06:52"))).changed, true);
  assert.equal(again.view(newYearsDay("06:53")).dayOff, true);
  assert.deepEqual([saves.at(-1)?.off, saves.at(-1)?.on], [["2027-01-01"], undefined]);
  assert.equal((await again.setOff("today", false, at("2027-01-05", "06:00"))).changed, false);
  await again.setOff("today", true, at("2027-01-05", "06:00"));
  assert.deepEqual([saves.at(-1)?.off, saves.at(-1)?.on], [["2027-01-05"], undefined], "past days are dropped");
});

test("putting a bank holiday's morning back that couldn't be saved leaves it a day off", async () => {
  const { store, fail } = memoryStore();
  const morning = createMorning({ settings, store });
  fail();
  await assert.rejects(morning.setOff("tomorrow", false, newYearsEve("21:00")));
  assert.equal(morning.view(newYearsEve("21:01")).offTomorrow, true);
});

test("a bank holiday on an office weekday is a home day, saying he's going in wakes him as usual, and taking that back is a day off again", async () => {
  const { office, kept, byDay } = officeOf(["tue", "fri"]);
  const morning = createMorning({ settings, store: memoryStore().store, office: byDay });
  assert.deepEqual([office.view(newYearsEve("20:00")).tomorrow.office, office.officeToday(newYearsDay("07:00")), office.officeToday(at("2027-01-08", "07:00"))], [false, false, true]);
  assert.equal(morning.view(newYearsDay("06:50")).dayOff, true);
  const going = await office.set("tomorrow", true, newYearsEve("20:00"));
  assert.deepEqual([going.changed, going.day.office, going.day.oneOff, kept()], [true, true, true, [{ day: "2027-01-01", office: true }]]);
  assert.deepEqual([morning.view(newYearsEve("21:00")).offTomorrow, morning.view(newYearsDay("06:50")).phase], [undefined, "speaking"]);
  await morning.setOff("tomorrow", true, newYearsEve("21:00"));
  assert.equal(morning.view(newYearsDay("06:50")).dayOff, true, "a day off he's said wins over going in");
  await morning.setOff("tomorrow", false, newYearsEve("21:01"));
  await office.set("tomorrow", false, newYearsEve("21:02"));
  assert.deepEqual(kept(), []);
  const plain = createMorning({ settings, store: memoryStore().store, office: byDay });
  assert.equal(plain.view(newYearsDay("06:50")).dayOff, true);
});

test("the file reads back a morning put back, and a wrong list of them isn't used", async () => {
  const dir = await mkdtemp(join(tmpdir(), "morning-on-"));
  const path = join(dir, "morning.json");
  const store = createMorningStore(path);
  const day: MorningDay = { day: "2026-12-31", upAt: null, by: null, snoozedUntil: null, on: ["2027-01-01"] };
  await store.save(day);
  assert.deepEqual([await store.load(), JSON.parse(await readFile(path, "utf8"))], [day, day]);
  for (const on of [["1-1-2027"], "2027-01-01", ["2026-12-31", "2027-01-01", "2027-01-02"], [5]]) {
    await writeFile(path, JSON.stringify({ ...day, on }));
    assert.equal(await store.load(), null, JSON.stringify(on));
  }
  await rm(dir, { recursive: true, force: true });
});

test("the server hands the morning his office days, and the leave nudge a bank holiday when he has none", async () => {
  const server = await readFile(new URL("../../../src/server.ts", import.meta.url), "utf8");
  assert.match(server, /\}, events, dataDir, office === undefined \? undefined : \(day\) => office\.officeToday\(new Date\(`\$\{day\}T12:00:00Z`\)\)\)/);
  assert.match(server, /officeDay: \(now\) => goesIn\(office\?\.officeToday, now\)/);
});
