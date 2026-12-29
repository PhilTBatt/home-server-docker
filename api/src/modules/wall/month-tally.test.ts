import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { Bins } from "../bins/collections.js";
import type { EventFeed } from "../events/feed.js";
import { createMonthTally, monthTallyStore, readMonthTally, talliedBins, talliedFeed, type MonthKind, type MonthTally } from "./month-tally.js";

const at = (day: string, time = "12:00") => new Date(`${day}T${time}:00Z`);

async function inFolder(work: (file: string, folder: string) => Promise<void>) {
  const folder = await mkdtemp(join(tmpdir(), "month-tally-"));
  try {
    await work(join(folder, "month-tally.json"), folder);
  } finally {
    await rm(folder, { recursive: true });
  }
}

test("it counts four things a day, keeps them across a restart, and says since when until it has a whole month", async () => {
  await inFolder(async (file) => {
    const tally = createMonthTally({ file, now: () => at("2026-12-18") });
    assert.deepEqual(await tally.view(at("2026-12-18")), { since: "2026-12-18", whole: false, counts: { mornings: 0, trains: 0, reminders: 0, bins: 0 } });
    await tally.add("mornings", 1, at("2026-12-18", "07:00"));
    await tally.add("mornings", 1, at("2026-12-18", "07:05"));
    await tally.add("trains", 3, at("2026-12-18"));
    await tally.add("reminders", 1, at("2026-12-18"));
    await tally.add("reminders", 1, at("2026-12-19"));
    await tally.add("bins", 1, at("2026-12-19"));
    for (const bad of [0, -2, 1.5, Number.NaN]) await tally.add("trains", bad, at("2026-12-19"));
    const counts = { mornings: 1, trains: 3, reminders: 2, bins: 1 };
    assert.deepEqual(await tally.view(at("2026-12-19")), { since: "2026-12-18", whole: false, counts }, "a morning counts once however many times it's answered");
    const again = createMonthTally({ file, now: () => at("2026-12-20") });
    assert.deepEqual(await again.view(at("2026-12-20")), { since: "2026-12-18", whole: false, counts });
    assert.equal((await stat(file)).mode & 0o777, 0o600);
    assert.equal(await readFile(file, "utf8"), `${JSON.stringify({ since: "2026-12-18", days: { "2026-12-18": { mornings: 1, trains: 3, reminders: 1 }, "2026-12-19": { reminders: 1, bins: 1 } } })}\n`, "numbers and days, nothing else");
  });
});

test("after 30 days it's a whole month, and older days stop counting and are dropped", async () => {
  await inFolder(async (file) => {
    const tally = createMonthTally({ file, now: () => at("2026-12-18") });
    await tally.add("trains", 5, at("2026-12-18"));
    assert.equal((await tally.view(at("2027-01-15"))).whole, false);
    assert.deepEqual(await tally.view(at("2027-01-16")), { since: "2026-12-18", whole: true, counts: { mornings: 0, trains: 5, reminders: 0, bins: 0 } });
    assert.deepEqual(await tally.view(at("2027-01-17")), { since: "2026-12-19", whole: true, counts: { mornings: 0, trains: 0, reminders: 0, bins: 0 } });
    await tally.add("trains", 1, at("2027-01-17"));
    assert.deepEqual([...(readMonthTally(await readFile(file, "utf8"))?.days.keys() ?? [])], ["2027-01-17"]);
  });
});

test("a file of the wrong shape is kept as .bad and it starts again; one that can't be saved loses that count only", async () => {
  for (const bad of ["", "[]", "{}", '{"since":"2026-12-18"}', '{"since":"today","days":{}}', '{"since":"2026-12-18","days":{"2026-12-18":{"names":1}}}', '{"since":"2026-12-18","days":{"2026-12-18":{"trains":"3"}}}', '{"since":"2026-12-18","days":{"2026-12-18":{"trains":0}}}', '{"since":"2026-12-18","days":{"x":{"trains":1}}}']) assert.equal(readMonthTally(bad), null, bad);
  await inFolder(async (file, folder) => {
    await writeFile(file, "not json");
    const notes: string[] = [];
    const tally = createMonthTally({ file, now: () => at("2026-12-18"), log: (_facts, line) => notes.push(line) });
    await tally.add("trains", 2, at("2026-12-18"));
    assert.equal((await tally.view(at("2026-12-18"))).counts.trains, 2);
    assert.deepEqual((await readdir(folder)).sort(), ["month-tally.json", "month-tally.json.bad"]);
    assert.equal(notes.length, 1);
    await tally.forget(at("2026-12-18"));
    assert.deepEqual(await readdir(folder), ["month-tally.json"], "forgetting takes the damaged copy too");
  });
  await inFolder(async (file) => {
    let fail = false;
    const notes: string[] = [];
    const tally = createMonthTally({
      file,
      now: () => at("2026-12-18"),
      log: (_facts, line) => notes.push(line),
      save: async () => {
        if (fail) throw new Error("full");
      },
    });
    await tally.add("trains", 2, at("2026-12-18"));
    fail = true;
    await tally.add("trains", 2, at("2026-12-18"));
    fail = false;
    assert.equal((await tally.view(at("2026-12-18"))).counts.trains, 2);
    assert.equal(notes.length, 1);
  });
});

function counting() {
  const added: [MonthKind, number][] = [];
  return { added, tally: { add: async (kind, count) => void added.push([kind, count]) } as Pick<MonthTally, "add"> as MonthTally };
}

test("the feed counts the events it's told about and passes everything on as it was", () => {
  const { added, tally } = counting();
  const posts: unknown[][] = [];
  const feed = { post: (...args: unknown[]) => (posts.push(args), null), waiters: () => 4 } as unknown as EventFeed;
  const wrapped = talliedFeed(feed, tally);
  wrapped.post("morning.up", { by: "phone" });
  wrapped.post("reminder.due", { id: "a1", urgent: false, late: false });
  wrapped.post("trains.changed", { count: 3 }, at("2026-12-18"));
  wrapped.post("hub.started");
  wrapped.post("dogs.fed");
  assert.deepEqual(added, [["mornings", 1], ["reminders", 1], ["trains", 3]]);
  assert.deepEqual(posts.map((one) => one[0]), ["morning.up", "reminder.due", "trains.changed", "hub.started", "dogs.fed"]);
  assert.deepEqual(posts[2], ["trains.changed", { count: 3 }, at("2026-12-18")]);
  assert.equal(wrapped.waiters(), 4);
});

test("a bin night counts only when the hub took it as said", async () => {
  const { added, tally } = counting();
  let took = true;
  const bins = talliedBins({ said: async () => took } as unknown as Bins, tally);
  assert.equal(await bins.said("2026-12-19", "normal"), true);
  took = false;
  assert.equal(await bins.said("2026-12-19", "normal"), false);
  assert.deepEqual(added, [["bins", 1]]);
});

test("What the hub knows about me lists it and forgets it", async () => {
  await inFolder(async (file) => {
    const tally = createMonthTally({ file, now: () => at("2026-12-18") });
    await tally.add("trains", 2, at("2026-12-18"));
    const store = monthTallyStore(tally, file);
    const held = await store.count(at("2026-12-18"));
    assert.deepEqual([store.id, held.items, held.unit, held.oldest], ["month-tally", 1, "days", "2026-12-18T00:00:00.000Z"]);
    assert.ok((held.bytes ?? 0) > 0);
    assert.equal(await store.forget?.(at("2026-12-18")), "forgot");
    assert.deepEqual((await tally.view(new Date())).counts, { mornings: 0, trains: 0, reminders: 0, bins: 0 });
    assert.ok(!(await readFile(file, "utf8")).includes("trains"));
  });
});
