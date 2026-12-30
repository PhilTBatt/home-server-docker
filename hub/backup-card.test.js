// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { backupLook, oldAfterDays } from "./backup-card.js";
import { iconNames } from "./icons.js";
import { away, pageReplies } from "./page-replies.js";
import { openPage, replied } from "./page-rig.js";

const now = Date.parse("2026-12-14T08:05:00.000Z");
const hour = 3_600_000;
const good = { lastRun: { time: away(-5 * hour), problem: null }, lastSuccess: away(-5 * hour) };
const failed = { lastRun: { time: away(-5 * hour), problem: "the drive wasn't there" }, lastSuccess: away(-300 * hour) };
const old = { lastRun: { time: away(-24 * 24 * hour), problem: null }, lastSuccess: away(-24 * 24 * hour) };

test("only a good backup that's recent gets the green tick", () => {
  const style = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  const looks = [good, failed, old, { lastRun: null, lastSuccess: null }].map((backup) => backupLook(backup, now));
  assert.deepEqual(looks.map((look) => [look.icon, look.tone, look.ring, look.at]), [["tick", "mint", "ok", "03:05"], ["warning", "warm", "problem", "03:05"], ["warning", "warm", "problem", "20 Nov"], ["clock", "yellow", "off", null]]);
  for (const look of looks) assert.ok(iconNames.includes(look.icon) && style.includes(`\n.tone-${look.tone} {\n`), look.icon);
  assert.equal(looks[0].words, "Last ran today, 03:05.");
  assert.equal(looks[1].words, "The last run (today, 03:05) failed: the drive wasn't there. Last good backup: 1 Dec, 20:05.");
  assert.match(looks[2].words, /, 24 days ago\. That's too old to count on\.$/);
  assert.match(backupLook({ ...failed, lastSuccess: null }, now).words, /failed: the drive wasn't there\. No good backup yet\.$/);
  assert.match(backupLook({ lastRun: { time: away(-30 * hour), problem: null }, lastSuccess: null, expected: { staleDays: 1, missing: true } }, now).words, /, 1 day ago\. /);
});

test("how old is too old is the doctor's own answer: a week, or what the hub says it expects", () => {
  const doctor = readFileSync(new URL("../api/src/modules/system/doctor.ts", import.meta.url), "utf8");
  assert.equal(oldAfterDays, Number(/export const backupStaleDays = (\d+);/.exec(doctor)?.[1]));
  const three = { lastRun: { time: away(-72 * hour), problem: null }, lastSuccess: away(-72 * hour) };
  assert.equal(backupLook(three, now).ring, "ok");
  assert.equal(backupLook({ ...three, expected: { staleDays: 2, missing: true } }, now).ring, "problem");
  assert.equal(backupLook({ ...old, expected: { staleDays: 30, missing: false } }, now).ring, "ok");
  assert.deepEqual([backupLook({ lastRun: null, lastSuccess: null, expected: { staleDays: 2, missing: true } }, now)].map((look) => [look.words, look.ring]), [["No backup has run yet, and one should have.", "problem"]]);
  assert.deepEqual([backupLook({ lastRun: { time: "soon", problem: null }, lastSuccess: null }, now)].map((look) => [look.words, look.icon]), [["Couldn't read when the last backup ran.", "clock"]]);
});

test("Health and More show it: the icon turns with the backup, an old one has its day, and one that can't be read loses its tick", async () => {
  const page = await openPage({ replies: { ...pageReplies(), "/api/system/backup": good }, hash: "#health" });
  const tone = () => page.byId("backup-icon").className;
  assert.deepEqual([tone(), page.text("backup").startsWith("Last ran ")], ["door-icon tone-mint", true]);
  page.replies["/api/system/backup"] = failed;
  await page.pass(90_000);
  assert.deepEqual([tone(), page.text("health-line").split(" \u00b7 ")[0]], ["door-icon tone-warm", "Backup failed 03:05"]);
  page.replies["/api/system/backup"] = () => replied(500, { error: "Pretend trouble" });
  await page.pass(90_000);
  assert.deepEqual([tone(), page.text("backup")], ["door-icon tone-muted", "Couldn't load the backup status: Pretend trouble."]);
  page.replies["/api/system/backup"] = old;
  await page.open("more");
  await page.pass(90_000);
  assert.match(page.text("health-line"), /^Backup 20 Nov · /);
  assert.equal(readFileSync(new URL("./index.html", import.meta.url), "utf8").includes('id="backup-icon" class="door-icon tone-mint"'), false, "no tick before it's been read");
});

test("the disk's share free goes when the server's status can't be read, instead of staying as it was", async () => {
  const page = await openPage({ replies: pageReplies(), hash: "#more" });
  assert.match(page.text("health-line"), /% disk free/);
  page.replies["/api/system/status"] = () => replied(500, { error: "Pretend trouble" });
  await page.pass(90_000);
  assert.doesNotMatch(page.text("health-line"), /disk/);
});

test("the Wi-Fi row never stays at Loading when the hub has no times for its reconnects", async () => {
  const page = await openPage({ replies: { ...pageReplies(), "/api/system/wifi-reconnects": { total: 14, recent: [] } }, hash: "#health" });
  assert.equal(page.text("wifi"), "14 reconnects, with no times kept.");
  page.replies["/api/system/wifi-reconnects"] = { total: 1, recent: [] };
  await page.pass(90_000);
  assert.equal(page.text("wifi"), "1 reconnect, with no times kept.");
  page.replies["/api/system/wifi-reconnects"] = { total: 0, recent: [] };
  await page.pass(90_000);
  assert.equal(page.text("wifi"), "No reconnects logged.");
});
