// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { alertsLeft, faultOf, faultsLeft, healthVerdict, lineAt, roomLeft } from "./health-card.js";
import { londonWhen } from "./london.js";
import { featuresOf, pageReplies } from "./page-replies.js";
import { offline, openPage } from "./page-rig.js";

/** @type {import("./health-card.js").Check} */
const disk = { name: "Disk", state: "warn", detail: "30 of 231 GB free, under a fifth.", next: null };
/** @type {import("./health-card.js").Check} */
const fine = { name: "Memory", state: "ok", detail: "2.8 of 6.6 GB available.", next: null };
/** @type {import("./health-card.js").HealthSeen} */
const good = { checks: [fine], said: "", alerts: [], backup: "off" };

test("the verdict is only OK when the checks, the alerts and the backups have all been read and none needs a look", () => {
  assert.deepEqual(healthVerdict(good), { title: "Everything's OK", line: "1 fine, no alerts", mark: "ok", fine: 1, bad: 0 });
  assert.deepEqual([healthVerdict({ ...good, checks: [disk, fine] })].map((one) => [one.title, one.mark]), [["1 thing to look at", "look"]]);
  for (const [seen, title] of /** @type {const} */ ([[{ alerts: "unread" }, "Couldn't check the alerts"], [{ backup: "unread" }, "Couldn't check the backups"], [{ backup: "problem" }, "Look at the backups"], [{ alerts: null }, "Checking"], [{ backup: "unknown" }, "Checking"], [{ checks: null, said: "Couldn't reach the API." }, "Couldn't reach the API."]])) {
    const verdict = healthVerdict({ ...good, ...seen });
    assert.equal(verdict.title, title);
    assert.notEqual(verdict.mark, "ok", title);
  }
});

test("an alert that says what a fault above it already says isn't said twice, and any other counts as one more thing", () => {
  const low = "Disk is low: 8 of 231 GB free.";
  const seen = { ...good, checks: [{ ...disk, state: /** @type {const} */ ("problem"), detail: low }], alerts: [{ code: "disk-low", message: low }, { code: "deals-list", message: "The deal list is damaged." }] };
  assert.deepEqual(alertsLeft(seen).map((one) => one.code), ["deals-list"]);
  assert.deepEqual([healthVerdict(seen).title, healthVerdict(seen).line], ["2 things to look at", "0 fine, 2 alerts"]);
});

test("a full disk is a bar with the doctor's own line on it, the one fact, and no advice", () => {
  const doctor = readFileSync(new URL("../api/src/modules/system/doctor.ts", import.meta.url), "utf8");
  assert.equal(Math.round((1 - lineAt.Disk) * 10) / 10, Number(/export const diskWarnFraction = ([\d.]+);/.exec(doctor)?.[1]));
  assert.doesNotMatch(doctor, /docker system df/);
  const fault = faultOf(disk);
  assert.deepEqual([fault.fact, fault.advice, Math.round(Number(fault.used?.used) * 100)], ["30 of 231 GB free", null, 87]);
  assert.equal(faultOf({ ...disk, state: "problem", detail: "Disk is low: 8 of 231 GB free." }).fact, "8 of 231 GB free");
  assert.equal(Math.round(Number(faultOf({ ...fine, state: "problem", detail: "Memory is low: 200 of 6758 MB available." }).used?.used) * 100), 97);
  assert.deepEqual(faultOf({ ...disk, detail: "Couldn't read the disk." }), { name: "Disk", fact: "Couldn't read the disk.", problem: false, used: null, advice: null });
  assert.equal(faultOf({ name: "Jellyfin", state: "problem", detail: "Didn't answer.", next: "docker compose ps jellyfin." }).advice, "docker compose ps jellyfin.");
  assert.equal(roomLeft({ memoryAvailableMB: 0, memoryTotalMB: 0, diskAvailableGB: 30, diskTotalGB: 231 })[0].used, null, "no size, no bar");
  assert.deepEqual(faultsLeft({ ...good, checks: [disk], low: ["Disk"] }), [], "the picture below shows it");
  assert.equal(faultsLeft({ ...good, checks: [disk], low: [] }).length, 1, "nothing below shows it as low");
  assert.equal(faultsLeft({ ...good, checks: [{ ...disk, detail: "Couldn't read the disk." }], low: ["Disk"] }).length, 1, "it says more than the picture");
  assert.equal(faultsLeft({ ...good, checks: [{ ...fine, state: "problem", detail: "Memory is low: 200 of 6758 MB available.", next: "docker stats" }], low: ["Memory"] }).length, 1, "its advice is only here");
});

test("Health says no alerts in its one line, gives an alert a row, and says when they can't be read", async () => {
  const good = { ...pageReplies(), "/api/system/doctor": { summary: "", state: "ok", checks: [fine] }, "/api/system/alerts": { ok: true, problems: [] } };
  const page = await openPage({ features: featuresOf("most"), replies: good, hash: "#health" });
  const rows = () => page.byId("alerts").querySelectorAll(".health-fault").map((/** @type {any} */ one) => one.textContent);
  assert.deepEqual([page.text("doctor-summary"), page.text("doctor-line"), rows()], ["Everything's OK", "1 fine, no alerts", []]);
  page.replies["/api/system/alerts"] = { ok: false, problems: [{ code: "deals-list", message: "The deal list is damaged." }] };
  await page.pass(61_000);
  assert.deepEqual([page.text("doctor-summary"), rows()], ["1 thing to look at", ["AlertThe deal list is damaged."]]);
  page.replies["/api/system/alerts"] = offline;
  await page.pass(61_000);
  assert.deepEqual([page.text("doctor-summary"), rows()], ["Couldn't check the alerts", ["AlertsCouldn't reach the API."]]);
  page.replies["/api/system/alerts"] = good["/api/system/alerts"];
  await page.pass(61_000);
  assert.deepEqual([page.text("doctor-summary"), rows()], ["Everything's OK", []]);
});

test("Health's days are the UK's whatever language the phone is in, and its picture goes when the server can't be read", async () => {
  const at = Date.parse("2026-12-23T17:36:49.000Z");
  assert.deepEqual([londonWhen(at, at + 6 * 86_400_000), londonWhen(at, at + 60_000), londonWhen(at, at + 30 * 86_400_000)], ["23 Dec, 17:36", "today, 17:36", "23 Dec 2026, 17:36"]);
  const page = await openPage({ features: featuresOf("most"), replies: pageReplies(), hash: "#health" });
  assert.equal(page.text("wifi"), "14 reconnects, last 12 Dec, 08:05");
  assert.equal(page.byId("server-room").querySelectorAll(".room-rest").length, 2);
  assert.equal(page.text("server-up"), "Up 4 days");
  page.replies["/api/system/status"] = offline;
  await page.pass(61_000);
  assert.deepEqual([page.text("server"), page.shown("server"), page.byId("server-room").hidden, page.text("server-up")], ["Memory and disk couldn't be read", true, true, ""]);
  const source = ["app.js", "backup-card.js", "devices-card.js", "updates-card.js", "privacy-card.js"].map((name) => readFileSync(new URL(name, import.meta.url), "utf8"));
  for (const one of source.slice(1)) assert.doesNotMatch(one, /toLocale\w*String\((?:undefined)?[,)]/);
});
