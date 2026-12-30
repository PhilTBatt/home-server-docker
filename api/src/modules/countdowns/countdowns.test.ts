import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Fastify from "fastify";
import { aheadMostDays, CountdownFileBad, countdownView, createCountdowns, dateFor, daysBetween, mostCountdowns, nameMost, nextDate, readCountdownFile, countdownName, type Countdown } from "./countdowns.js";
import { countdownBadId, countdownBadName, countdownFileBad, countdownMissing, countdownNotSaved, countdownRoutes, countdownsOff, countdownShape, readCountdownAsk } from "./routes.js";
import { wallCountdowns, wallCountdownsMost, withCountdowns } from "./wall.js";

const at = new Date("2026-12-03T12:00:00.000Z");
const dayAfter = (days: number, from = at) => new Date(from.getTime() + days * 86_400_000);

async function folder(): Promise<string> {
  return mkdtemp(join(tmpdir(), "p233-countdowns-"));
}

function ids(): () => string {
  let next = 0;
  return () => (++next).toString(16).padStart(8, "0");
}

test("the 20th means the next 20th: later this month, or next month once it's gone or today", () => {
  assert.equal(nextDate(20, null, "2026-12-03"), "2026-12-20");
  assert.equal(nextDate(3, null, "2026-12-03"), "2027-01-03", "today's own day number is next month's");
  assert.equal(nextDate(1, null, "2026-12-03"), "2027-01-01", "across the year end");
  assert.equal(nextDate(31, null, "2027-01-31"), "2027-03-31", "February has no 31st, so it's March's");
  assert.equal(nextDate(30, null, "2027-01-31"), "2027-03-30", "nor a 30th");
  assert.equal(nextDate(29, null, "2027-01-31"), "2027-03-29", "2027 isn't a leap year");
  assert.equal(nextDate(29, null, "2028-01-31"), "2028-02-29");
});

test("a day and a month means the next one: this year if it's still to come, else next year; never today", () => {
  assert.equal(nextDate(25, 12, "2026-12-03"), "2026-12-25", "Christmas");
  assert.equal(nextDate(14, 1, "2026-12-03"), "2027-01-14", "the 14th of January");
  assert.equal(nextDate(3, 12, "2026-12-03"), "2027-12-03", "today's date is next year's");
  assert.equal(nextDate(2, 12, "2026-12-03"), "2027-12-02");
  assert.equal(nextDate(29, 2, "2026-12-03"), "2028-02-29", "the next leap day");
  assert.equal(nextDate(31, 4, "2026-12-03"), null, "a day that never comes");
});

test("days between two London dates are whole days, across the clocks changing", () => {
  assert.equal(daysBetween("2026-12-03", "2026-12-25"), 22);
  assert.equal(daysBetween("2027-03-27", "2027-03-29"), 2);
  assert.equal(daysBetween("2027-10-30", "2027-11-01"), 2);
  assert.equal(daysBetween("2026-12-03", "2026-12-03"), 0);
});

test("a date given whole can be today but never gone, never a date that doesn't exist, and at most so far ahead", () => {
  assert.equal(dateFor({ name: "x", date: "2026-12-03" }, "2026-12-03"), "2026-12-03");
  assert.deepEqual(dateFor({ name: "x", date: "2026-12-02" }, "2026-12-03"), { refused: "That date has already gone" });
  assert.deepEqual(dateFor({ name: "x", date: "2027-02-29" }, "2026-12-03"), { refused: "That day doesn't exist in the next few years" });
  assert.equal(typeof dateFor({ name: "x", date: "2029-12-07" }, "2026-12-03"), "string");
  assert.deepEqual(dateFor({ name: "x", date: "2029-12-08" }, "2026-12-03"), { refused: `A countdown can be at most ${aheadMostDays} days ahead` });
  assert.deepEqual(dateFor({ name: "x", day: 31, month: 4 }, "2026-12-03"), { refused: "That day doesn't exist in the next few years" });
});

test("a name is Phil's text: spaces folded, hidden characters taken out, 1 to 40 characters", () => {
  assert.equal(countdownName("  Japan   trip "), "Japan trip");
  assert.equal(countdownName(`${"n".repeat(nameMost)} and more`), null, "a space just past the end doesn't let it in cut short");
  const hidden = `Mum${String.fromCharCode(0x200b)}'s birthday${String.fromCharCode(0x202e)}`;
  assert.equal(countdownName(hidden), "Mum's birthday");
  assert.equal(countdownName(`Line one${String.fromCharCode(10)}line two`), "Line one line two");
  assert.equal(countdownName("a".repeat(nameMost)), "a".repeat(nameMost));
  assert.equal(countdownName("a".repeat(nameMost + 1)), null);
  assert.equal(countdownName(String.fromCharCode(0x200b, 0x2060)), null, "only hidden characters is nothing");
  assert.equal(countdownName(""), null);
  assert.equal(countdownName(7), null);
});

test("the ask takes a name with a whole date, or a day with or without a month, and nothing else", () => {
  assert.deepEqual(readCountdownAsk({ name: "Christmas", day: 25, month: 12 }), { name: "Christmas", day: 25, month: 12 });
  assert.deepEqual(readCountdownAsk({ name: "Payday", day: 20 }), { name: "Payday", day: 20, month: null });
  assert.deepEqual(readCountdownAsk({ name: "Payday", day: 20, month: null }), { name: "Payday", day: 20, month: null });
  assert.deepEqual(readCountdownAsk({ name: "Trip", date: "2027-01-14" }), { name: "Trip", date: "2027-01-14" });
  for (const bad of [null, [], "Christmas", {}, { name: "x" }, { name: "x", day: 0 }, { name: "x", day: 32 }, { name: "x", day: 2.5 }, { name: "x", day: 20, month: 13 }, { name: "x", day: "20" }, { name: "x", date: "2027-1-14" }, { name: "x", date: "2027-02-30" }, { name: "x", date: "2027-01-14", day: 14 }, { name: "x", day: 1, by: "voice" }]) {
    assert.deepEqual(readCountdownAsk(bad), { refused: countdownShape }, JSON.stringify(bad));
  }
  assert.deepEqual(readCountdownAsk({ name: "", day: 1 }), { refused: countdownBadName });
  assert.deepEqual(readCountdownAsk({ name: "a".repeat(41), day: 1 }), { refused: countdownBadName });
});

test("the file is read strictly: a wrong key, a bad id, an odd name, a date that isn't real, a repeated id or too many and it's bad", () => {
  const one: Countdown = { id: "0000000a", name: "Christmas", date: "2026-12-25", createdAt: "2026-12-01T10:00:00.000Z" };
  assert.deepEqual(readCountdownFile(JSON.stringify({ countdowns: [one] })), [one]);
  assert.deepEqual(readCountdownFile(JSON.stringify({ countdowns: [] })), []);
  for (const bad of [{ ...one, extra: 1 }, { ...one, id: "XYZ" }, { ...one, name: " Christmas" }, { ...one, name: "" }, { ...one, date: "2026-02-30" }, { ...one, createdAt: "yesterday" }]) {
    assert.equal(readCountdownFile(JSON.stringify({ countdowns: [bad] })), null, JSON.stringify(bad));
  }
  assert.equal(readCountdownFile(JSON.stringify({ countdowns: [one, one] })), null);
  assert.equal(readCountdownFile(JSON.stringify({ countdowns: Array.from({ length: mostCountdowns + 1 }, (_, i) => ({ ...one, id: i.toString(16).padStart(8, "0") })) })), null);
  assert.equal(readCountdownFile(JSON.stringify({ countdowns: [one], more: true })), null);
  assert.equal(readCountdownFile("not json"), null);
});

test("the view counts days left in London time, soonest first, today as 0, and leaves out the ones gone", () => {
  const list: Countdown[] = [
    { id: "0000000a", name: "Trip", date: "2027-01-14", createdAt: "2026-12-01T10:00:00.000Z" },
    { id: "0000000b", name: "Christmas", date: "2026-12-25", createdAt: "2026-12-01T10:00:00.000Z" },
    { id: "0000000c", name: "Gone", date: "2026-12-02", createdAt: "2026-11-01T10:00:00.000Z" },
    { id: "0000000d", name: "Today", date: "2026-12-03", createdAt: "2026-11-01T10:00:00.000Z" },
  ];
  const view = countdownView(list, at);
  assert.equal(view.today, "2026-12-03");
  assert.equal(view.most, mostCountdowns);
  assert.deepEqual(view.countdowns.map((one) => [one.name, one.days]), [["Today", 0], ["Christmas", 22], ["Trip", 42]]);
  assert.equal(countdownView(list, new Date("2026-12-03T23:30:00.000Z")).today, "2026-12-03", "half eleven at night in London is still today");
  assert.equal(countdownView(list, new Date("2027-06-30T23:30:00.000Z")).today, "2027-07-01", "half twelve in summer is tomorrow in London");
});

test("setting saves the countdown to a file only the API can read, a repeat gives the same one back, and the day after its day it's gone from the file too", async () => {
  const file = join(await folder(), "countdowns.json");
  const notes: Record<string, string | number>[] = [];
  const countdowns = createCountdowns({ file, makeId: ids(), note: (facts) => notes.push(facts) });
  const set = await countdowns.add({ name: "Christmas", day: 25, month: 12 }, at);
  assert.deepEqual(set, { set: true, countdown: { id: "00000001", name: "Christmas", date: "2026-12-25", createdAt: at.toISOString(), days: 22 } });
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { countdowns: [{ id: "00000001", name: "Christmas", date: "2026-12-25", createdAt: at.toISOString() }] });
  const again = await countdowns.add({ name: "christmas", date: "2026-12-25" }, dayAfter(1));
  assert.ok(!("refused" in again) && again.set === false && again.countdown.id === "00000001" && again.countdown.days === 21);
  await countdowns.add({ name: "Payday", day: 20, month: null }, at);
  assert.deepEqual((await countdowns.view(new Date("2026-12-25T10:00:00.000Z"))).countdowns.map((one) => [one.name, one.days]), [["Christmas", 0]]);
  assert.deepEqual((await countdowns.view(new Date("2026-12-26T00:30:00.000Z"))).countdowns, []);
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { countdowns: [] });
  const again2 = createCountdowns({ file });
  assert.deepEqual((await again2.view(at)).countdowns, [], "a restart reads what was saved");
  assert.ok(notes.every((facts) => Object.values(facts).every((value) => typeof value === "number" || /^[a-z0-9 ]+$/.test(value))), "notes hold numbers, ids and fixed words");
  assert.ok(!JSON.stringify(notes).includes("Christmas") && !JSON.stringify(notes).includes("Payday"), "never a name");
  assert.ok(notes.some((facts) => facts.event === "gone" && facts.gone === 1));
});

test("the store checks the name itself too, so nothing it saves can make its own file unreadable", async () => {
  const file = join(await folder(), "countdowns.json");
  const countdowns = createCountdowns({ file, makeId: ids() });
  assert.deepEqual(await countdowns.add({ name: "a".repeat(nameMost + 1), day: 25, month: 12 }, at), { refused: `A countdown's name must be 1 to ${nameMost} characters once hidden characters are taken out` });
  const set = await countdowns.add({ name: `  Example${String.fromCharCode(0x200b)}  trip `, day: 25, month: 12 }, at);
  assert.ok(!("refused" in set) && set.countdown.name === "Example trip");
  assert.deepEqual((await createCountdowns({ file }).view(at)).countdowns.map((one) => one.name), ["Example trip"]);
});

test("cancelling removes one by id and says which, an unknown id is null, and the file follows", async () => {
  const file = join(await folder(), "countdowns.json");
  const countdowns = createCountdowns({ file, makeId: ids() });
  await countdowns.add({ name: "Christmas", day: 25, month: 12 }, at);
  await countdowns.add({ name: "Trip", date: "2027-01-14" }, at);
  assert.equal((await countdowns.cancel("00000001", at))?.name, "Christmas");
  assert.equal(await countdowns.cancel("00000001", at), null);
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")).countdowns.map((one: Countdown) => one.name), ["Trip"]);
});

test("at most 20 are set at once, and a 21st is refused in words", async () => {
  const countdowns = createCountdowns({ file: join(await folder(), "countdowns.json"), makeId: ids() });
  for (let i = 1; i <= mostCountdowns; i++) assert.ok(!("refused" in (await countdowns.add({ name: `Thing ${i}`, day: (i % 28) + 1, month: null }, at))));
  assert.deepEqual(await countdowns.add({ name: "One more", day: 5, month: null }, at), { refused: `${mostCountdowns} countdowns are already set, the most at once: cancel one first` });
  assert.equal((await countdowns.add({ name: "Thing 3", day: 4, month: null }, at) as { set: boolean }).set, false, "a repeat still answers");
});

test("a bad or unreadable file shows none and refuses changes rather than being written over, until it's removed", async () => {
  const dir = await folder();
  const file = join(dir, "countdowns.json");
  await writeFile(file, "{ broken", { mode: 0o600 });
  const notes: Record<string, string | number>[] = [];
  const countdowns = createCountdowns({ file, note: (facts) => notes.push(facts) });
  assert.deepEqual([(await countdowns.view(at)).countdowns, (await countdowns.view(at)).damaged], [[], true], "and the phone is told why there are none");
  await assert.rejects(countdowns.add({ name: "Christmas", day: 25, month: 12 }, at), CountdownFileBad);
  await assert.rejects(countdowns.cancel("00000001", at), CountdownFileBad);
  assert.equal(await readFile(file, "utf8"), "{ broken");
  assert.equal(notes.filter((facts) => facts.event === "bad file").length, 1, "said once");
  const unreadable = createCountdowns({ file: dir });
  await assert.rejects(unreadable.add({ name: "Christmas", day: 25, month: 12 }, at), CountdownFileBad);
  await writeFile(file, JSON.stringify({ countdowns: [] }));
  assert.ok(!("refused" in (await countdowns.add({ name: "Christmas", day: 25, month: 12 }, at))), "fixed, it works again");
});

test("a save that fails sets nothing, so the list and the file agree", async () => {
  const countdowns = createCountdowns({ file: join(await folder(), "countdowns.json"), save: async () => { throw new Error("disk full"); } });
  await assert.rejects(countdowns.add({ name: "Christmas", day: 25, month: 12 }, at));
  assert.deepEqual((await countdowns.view(at)).countdowns, []);
});

test("the wall gets the 3 soonest as names, dates and days, none in guest mode, and the picture is as it was with the switch off", async () => {
  const view = { countdowns: ["A", "B", "C", "D"].map((name, i) => ({ id: `0000000${i}`, name, date: `2026-12-1${i}`, createdAt: at.toISOString(), days: 7 + i })) };
  assert.equal(wallCountdownsMost, 3);
  assert.deepEqual(wallCountdowns(view, "normal"), [{ name: "A", date: "2026-12-10", days: 7 }, { name: "B", date: "2026-12-11", days: 8 }, { name: "C", date: "2026-12-12", days: 9 }]);
  assert.deepEqual(wallCountdowns(view, null).length, 3);
  assert.deepEqual(wallCountdowns(view, "guest"), []);
  const picture = { mode: "normal" as const, clock: "12:00" };
  const make = async () => picture;
  assert.equal(withCountdowns(make, undefined), make, "off, the very same picture maker");
  const countdowns = createCountdowns({ file: join(await folder(), "countdowns.json"), makeId: ids() });
  await countdowns.add({ name: "Christmas", day: 25, month: 12 }, at);
  assert.deepEqual(await withCountdowns(make, countdowns, () => at)(), { mode: "normal", clock: "12:00", countdowns: [{ name: "Christmas", date: "2026-12-25", days: 22 }] });
  assert.deepEqual(await withCountdowns(async () => ({ mode: "guest" as const }), countdowns, () => at)(), { mode: "guest", countdowns: [] });
  const failing = { view: async () => { throw new Error("no"); }, add: async () => ({ refused: "no" }), cancel: async () => null };
  assert.deepEqual(await withCountdowns(make, failing, () => at)(), { mode: "normal", clock: "12:00", countdowns: [] }, "a failed read never breaks the picture");
});

async function routesWith(countdowns: Parameters<typeof countdownRoutes>[1]["countdowns"], now = () => at) {
  const app = Fastify();
  await app.register(countdownRoutes, { prefix: "/countdowns", countdowns, now });
  return app;
}

test("without countdowns every route is a 404 that says so", async () => {
  const app = await routesWith(undefined);
  for (const [method, url] of [["GET", "/countdowns"], ["POST", "/countdowns"], ["DELETE", "/countdowns/00000001"]] as const) {
    const reply = await app.inject({ method, url, payload: method === "POST" ? { name: "x", day: 1 } : undefined });
    assert.deepEqual([reply.statusCode, reply.json()], [404, countdownsOff], `${method} ${url}`);
  }
});

test("the routes set (201, or 200 for a repeat), list soonest first, cancel by id, and refuse in words", async () => {
  const countdowns = createCountdowns({ file: join(await folder(), "countdowns.json"), makeId: ids() });
  const app = await routesWith(countdowns);
  const set = await app.inject({ method: "POST", url: "/countdowns", payload: { name: "Trip", date: "2027-01-14" } });
  assert.deepEqual([set.statusCode, set.json().countdown.days], [201, 42]);
  assert.equal((await app.inject({ method: "POST", url: "/countdowns", payload: { name: "Christmas", day: 25, month: 12 } })).statusCode, 201);
  assert.equal((await app.inject({ method: "POST", url: "/countdowns", payload: { name: "Christmas", day: 25, month: 12 } })).statusCode, 200);
  const list = await app.inject({ method: "GET", url: "/countdowns" });
  assert.equal(list.headers["cache-control"], "no-store");
  assert.deepEqual(list.json().countdowns.map((one: { name: string }) => one.name), ["Christmas", "Trip"]);
  assert.deepEqual((await app.inject({ method: "POST", url: "/countdowns", payload: { name: "x", day: 32 } })).json(), countdownShape);
  assert.deepEqual((await app.inject({ method: "POST", url: "/countdowns", payload: { name: "Gone", date: "2026-12-01" } })).json(), { error: "That date has already gone" });
  assert.equal((await app.inject({ method: "POST", url: "/countdowns", payload: { name: "Gone", date: "2026-12-01" } })).statusCode, 409);
  assert.equal((await app.inject({ method: "POST", url: "/countdowns", payload: "x".repeat(2000), headers: { "content-type": "application/json" } })).statusCode, 413);
  assert.deepEqual([(await app.inject({ method: "DELETE", url: "/countdowns/nope" })).statusCode, (await app.inject({ method: "DELETE", url: "/countdowns/nope" })).json()], [400, countdownBadId]);
  assert.deepEqual((await app.inject({ method: "DELETE", url: "/countdowns/00000009" })).json(), countdownMissing);
  const gone = await app.inject({ method: "DELETE", url: "/countdowns/00000001" });
  assert.deepEqual([gone.statusCode, gone.json().cancelled.name], [200, "Trip"]);
});

test("a bad file is a 409 saying so, and a failed save a 500 with fixed words", async () => {
  const dir = await folder();
  const file = join(dir, "countdowns.json");
  await writeFile(file, "[]");
  const app = await routesWith(createCountdowns({ file }));
  assert.deepEqual([(await app.inject({ method: "POST", url: "/countdowns", payload: { name: "x", day: 1 } })).statusCode, (await app.inject({ method: "POST", url: "/countdowns", payload: { name: "x", day: 1 } })).json()], [409, countdownFileBad]);
  assert.equal((await app.inject({ method: "DELETE", url: "/countdowns/00000001" })).statusCode, 409);
  const failing = await routesWith(createCountdowns({ file: join(dir, "other.json"), save: async () => { throw new Error("disk full"); } }));
  const reply = await failing.inject({ method: "POST", url: "/countdowns", payload: { name: "x", day: 1 } });
  assert.deepEqual([reply.statusCode, reply.json()], [500, countdownNotSaved]);
});
