import assert from "node:assert/strict";
import { mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createPrivacyStores } from "../privacy/stores.js";
import { wallPages } from "../wall/pages.js";
import { retiredPages, wallTabs } from "../wall/tabs.js";
import { createMissed, isMissedWhy, missedDays, missedMostBytes, missedSaveMs, missedWhys, mostMissed, readMissed } from "./missed.js";
import { missedStore } from "./privacy.js";

const day = (n: number, clock = "12:00:00") => new Date(Date.parse(`2026-12-01T${clock}Z`) + n * 86_400_000);
const fresh = async () => join(await mkdtemp(join(tmpdir(), "missed-")), "wall-missed.json");

function held(file: string, more: Partial<NonNullable<Parameters<typeof createMissed>[0]>> = {}) {
  const lines: string[] = [];
  const waits: { work: () => void; ms: number }[] = [];
  const missed = createMissed({ file, later: (work, ms) => void waits.push({ work, ms }), note: (line) => void lines.push(line), ...more });
  const save = async () => {
    for (const wait of waits.splice(0)) wait.work();
    await missed.settled();
  };
  return { missed, lines, waits, save };
}

test("presses that did nothing are counted by day, page and reason, the most first, and a burst of them is one save", async () => {
  const file = await fresh();
  const { missed, waits, save } = held(file);
  await missed.load();
  assert.deepEqual(missed.view(day(0)), { days: [] }, "nothing yet");
  missed.add("home", "nothing to choose", day(0));
  for (let n = 0; n < 3; n++) missed.add("server", "nothing that way", day(0));
  missed.add("home", "too late", day(1));
  assert.deepEqual(waits.map((wait) => wait.ms), [missedSaveMs]);
  const expected = { days: [{ day: "2026-12-02", pages: [{ page: "home", why: "too late", count: 1 }] }, { day: "2026-12-01", pages: [{ page: "server", why: "nothing that way", count: 3 }, { page: "home", why: "nothing to choose", count: 1 }] }] };
  assert.deepEqual(missed.view(day(1)), expected, "the newest day first");
  await save();
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  const next = held(file);
  await next.missed.load(day(1));
  assert.deepEqual([next.missed.view(day(1)), next.lines], [expected, []], "there again after a restart");
  missed.add("home", "too late", day(1));
  assert.equal(waits.length, 1, "and the next one after a save asks for another");
});

test("fourteen days are kept by the calendar, so a day with no presses still counts and an old one goes even if nothing came after it", async () => {
  const { missed, save } = held(await fresh());
  for (const n of [0, 1, 5, missedDays]) missed.add("home", "too late", day(n));
  assert.deepEqual(missed.view(day(missedDays)).days.map((one) => one.day), ["2026-12-15", "2026-12-06", "2026-12-02"]);
  assert.deepEqual(missed.view(day(40)), { days: [] }, "a look a month later isn't shown last month");
  const file = await fresh();
  const other = held(file);
  other.missed.add("home", "too late", day(0));
  other.missed.add("home", "too late", day(missedDays));
  await other.save();
  assert.deepEqual(Object.keys(JSON.parse(await readFile(file, "utf8"))), ["2026-12-15"], "nor is it kept in the file");
  const late = held(await fresh());
  late.missed.add("home", "too late", new Date("2027-06-10T23:30:00Z"));
  assert.deepEqual(late.missed.view(new Date("2027-06-11T09:00:00Z")).days.map((one) => one.day), ["2027-06-11"], "a day is London's");
  await save();
});

test("days that are too old by the time the hub starts are dropped from the file there and then, so nothing's kept that the privacy page doesn't show", async () => {
  const file = await fresh();
  await writeFile(file, JSON.stringify({ "2026-12-01": { home: { "too late": 2 } }, "2026-12-20": { home: { "too late": 1 } } }));
  const { missed } = held(file);
  await missed.load(day(20));
  await missed.settled();
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { "2026-12-20": { home: { "too late": 1 } } });
  assert.deepEqual(missed.view(day(20)).days.map((one) => one.day), ["2026-12-20"]);
});

test("a count stops at its most, and the fullest file there could be is still one it can read", async () => {
  const pages = [...new Set([...wallPages, ...wallTabs, ...retiredPages].map((page) => page.id)), "home"];
  const whys = Object.fromEntries(missedWhys.map((why) => [why, mostMissed]));
  const fullest = `${JSON.stringify(Object.fromEntries(Array.from({ length: missedDays }, (_, n) => [day(n).toISOString().slice(0, 10), Object.fromEntries(pages.map((page) => [page, whys]))])))}\n`;
  assert.ok(Buffer.byteLength(fullest) <= missedMostBytes, `${Buffer.byteLength(fullest)} bytes`);
  assert.equal(Object.keys(readMissed(fullest) ?? {}).length, missedDays, "every page's and tab's name fits");
  const { missed } = held("/nowhere", { read: async () => fullest });
  await missed.load(day(0));
  missed.add("home", "too late", day(0));
  assert.equal(missed.view(day(0)).days.at(-1)?.pages.find((one) => one.page === "home" && one.why === "too late")?.count, mostMissed);
});

test("a damaged file starts the count again and says so without a word of it, and anything but days, pages, reasons and counts is damaged", async () => {
  const good = { "2026-12-01": { home: { "too late": 2 } } };
  assert.deepEqual(readMissed(JSON.stringify(good)), good);
  assert.deepEqual(readMissed("{}"), {});
  const bad = ["", "{ broken", "null", "[]", JSON.stringify({ yesterday: { home: { "too late": 1 } } }), JSON.stringify({ "2026-12-01": [] }), JSON.stringify({ "2026-12-01": null }), JSON.stringify({ "2026-12-01": { "Secret words": { "too late": 1 } } }), JSON.stringify({ "2026-12-01": { home: { "secret reason": 1 } } }), JSON.stringify({ "2026-12-01": { home: 4 } }), ...[0, -1, 1.5, "2", mostMissed + 1].map((count) => JSON.stringify({ "2026-12-01": { home: { "too late": count } } })), `{}${" ".repeat(missedMostBytes)}`];
  const file = await fresh();
  for (const words of bad) {
    assert.equal(readMissed(words), null, words.slice(0, 60));
    await writeFile(file, words);
    const { missed, lines, save } = held(file);
    await missed.load();
    assert.deepEqual([missed.view(day(0)), lines.length], [{ days: [] }, 1]);
    assert.doesNotMatch(lines[0], /secret|broken/i);
    missed.add("home", "too late", day(0));
    await save();
    assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { "2026-12-01": { home: { "too late": 1 } } });
  }
  const { missed, lines } = held(file, { read: async () => Promise.reject(Object.assign(new Error("no"), { code: "EACCES" })) });
  await missed.load();
  assert.deepEqual([missed.view(day(0)), lines.length], [{ days: [] }, 1]);
  assert.deepEqual([isMissedWhy("not drawn"), isMissedWhy("because"), isMissedWhy(undefined), isMissedWhy(["not drawn"])], [true, false, false, false]);
});

test("a count that can't be saved is still counted, says so, and is tried again at the next press", async () => {
  let full = true;
  const wrote: string[] = [];
  const { missed, lines, save } = held(await fresh(), { save: async (_file, text) => {
    if (full) throw new Error("full disk");
    wrote.push(text);
  } });
  missed.add("home", "too late", day(0));
  await save();
  assert.deepEqual([lines.length, missed.view(day(0)).days[0].pages[0].count], [1, 1]);
  full = false;
  missed.add("home", "too late", day(0));
  await save();
  assert.deepEqual([wrote.map((text) => JSON.parse(text)), lines.length], [[{ "2026-12-01": { home: { "too late": 2 } } }], 1]);
});

test("the count is on what the hub knows about him once there is one, and forgetting it there empties the file too, unless it can't be written", async () => {
  const file = await fresh();
  const { missed, save } = held(file);
  const stores = createPrivacyStores({ forgetOn: true });
  stores.add(missedStore(missed, file));
  assert.deepEqual(stores.ids(), [], "nothing counted, nothing listed");
  const now = new Date();
  missed.add("home", "too late", new Date(now.getTime() - 3 * 86_400_000));
  missed.add("home", "too late", now);
  await save();
  const [row] = await stores.list(now);
  assert.deepEqual([row.id, row.items, row.unit, (row.bytes ?? 0) > 0, row.forget, row.oldest?.slice(10)], ["wall-missed", 2, "days", true, "yes", "T00:00:00.000Z"]);
  missed.add("home", "too late", now);
  assert.equal("done" in (await stores.forget("wall-missed", now)), true);
  await save();
  assert.deepEqual([await readFile(file, "utf8"), missed.view(now), stores.ids()], ["{}\n", { days: [] }, []], "one that was waiting to be saved doesn't bring them back");
  const full = held(file, { save: async () => Promise.reject(new Error("full disk")) });
  full.missed.add("home", "too late", now);
  await assert.rejects(full.missed.forget());
  assert.equal(full.missed.view(now).days.length, 1, "what's still in the file is still shown");
});
