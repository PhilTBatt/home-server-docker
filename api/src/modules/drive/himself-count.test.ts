import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { createPictureCount } from "./himself-count.js";

const noon = Date.parse("2026-12-29T12:00:00Z");
const nap = () => new Promise((done) => setTimeout(done, 40));
async function holds(file: string, text: string): Promise<void> {
  for (let tries = 0; tries < 250 && (await readFile(file, "utf8").catch(() => "")) !== text; tries += 1) await nap();
  assert.equal(await readFile(file, "utf8"), text);
}
async function folder(t: TestContext): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "drive-count-"));
  t.after(() => rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }));
  return dir;
}

test("the day's pictures are remembered over a restart, and a new day in London starts again", async (t) => {
  const file = join(await folder(t), "count.json");
  const count = createPictureCount({ most: 3, file, now: () => noon });
  assert.deepEqual([count.today(noon), count.spend(noon), count.spend(noon), count.today(noon)], [0, true, true, 2]);
  await holds(file, '{"date":"2026-12-29","count":2}\n');
  const again = createPictureCount({ most: 3, file, now: () => noon });
  assert.deepEqual([again.spend(noon), again.spend(noon)], [true, false]);
  await holds(file, '{"date":"2026-12-29","count":3}\n');
  assert.equal(again.today(noon + 86_400_000), 0);
  const summer = Date.parse("2027-07-01T23:30:00Z");
  const july = createPictureCount({ most: 3, now: () => summer });
  july.spend(summer);
  assert.equal(july.today(summer + 3_600_000), 1, "half past midnight and half past one there are the same day");
});

test("a file that can't be made sense of counts as a full day, never as none, and a missing one is a new start", async (t) => {
  const dir = await folder(t);
  const file = join(dir, "count.json");
  for (const text of ["", '{"date":"2026-12-29","cou', "[]", '{"date":"2026-99-99","count":1}']) {
    await writeFile(file, text);
    const count = createPictureCount({ most: 3, file, now: () => noon });
    assert.deepEqual([count.today(noon), count.spend(noon)], [3, false], JSON.stringify(text));
    assert.equal(count.today(noon + 86_400_000), 0, "and tomorrow's a new day");
  }
  await mkdir(join(dir, "folder.json"));
  assert.equal(createPictureCount({ most: 3, file: join(dir, "folder.json"), now: () => noon }).spend(noon), false);
  assert.equal(createPictureCount({ most: 3, file: join(dir, "missing.json"), now: () => noon }).spend(noon), true);
  await holds(join(dir, "missing.json"), '{"date":"2026-12-29","count":1}\n');
});

test("if the count can't be saved he gets no more pictures until it can, and it's said once", async () => {
  let broken = true;
  let notes = 0;
  const saved: string[] = [];
  const count = createPictureCount({ most: 9, file: "/nowhere/count.json", now: () => noon, note: () => void (notes += 1), save: async (_file, text) => { if (broken) throw new Error("full"); saved.push(text); } });
  assert.equal(count.spend(noon), true);
  await nap();
  assert.deepEqual([count.spend(noon), count.today(noon), notes], [false, 9, 1]);
  await nap();
  assert.deepEqual([count.spend(noon), notes], [false, 1]);
  await nap();
  broken = false;
  await nap();
  assert.equal(count.spend(noon), false, "this one only finds out that it saves again");
  await nap();
  assert.deepEqual([count.spend(noon), count.today(noon)], [true, 2]);
  assert.ok(saved.length >= 1);
});

test("one save that failed is tried again just by asking what's left, so it doesn't shut him out for good or for tomorrow", async () => {
  let broken = true;
  const count = createPictureCount({ most: 9, file: "/nowhere/count.json", now: () => noon, save: async () => { if (broken) throw new Error("full"); } });
  count.spend(noon);
  await nap();
  assert.equal(count.today(noon), 9);
  await nap();
  broken = false;
  count.today(noon);
  await nap();
  assert.deepEqual([count.today(noon), count.today(noon + 86_400_000)], [1, 0]);
});

test("a clock put back over midnight doesn't hand the day out again, and one that was years ahead doesn't shut him out", () => {
  const count = createPictureCount({ most: 3, now: () => noon });
  const late = Date.parse("2026-12-30T00:05:00Z");
  count.spend(late);
  count.spend(late);
  assert.equal(count.today(late - 600_000), 2);
  count.spend(late - 600_000);
  assert.equal(count.today(late), 3);
  const ahead = createPictureCount({ most: 3, now: () => noon });
  ahead.spend(Date.parse("2031-01-01T12:00:00Z"));
  assert.equal(ahead.today(noon), 1);
  assert.equal(ahead.today(noon + 86_400_000), 0);
});
