// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { houseLine } from "./home-devices.js";
import { iconNames } from "./icons.js";
import { securityLine } from "./lockdown-card.js";
import { featuresOf, fixture, pageReplies } from "./page-replies.js";
import { offline, openPage, replied, silent } from "./page-rig.js";
import { healthFace, newRing, ringColour, worstFirst } from "./ring.js";
import { pages } from "./sections.js";
import { updatesLine } from "./updates-card.js";

/**
 * @param {Awaited<ReturnType<typeof openPage>>} page
 * @param {string} place
 * @returns {Record<string, string>}
 */
function doors(page, place) {
  return Object.fromEntries(page.page.querySelectorAll(`[data-doors="${place}"] > :not(.is-away)`).map((/** @type {any} */ one) => [one.querySelector(".pic-name").textContent, one.querySelector(".pic-line").textContent]));
}

test("the ring's words come from what's been read: how many are fine, the worst one's name, and the backup, disk and alerts only once they're known", () => {
  const ring = newRing();
  assert.deepEqual(healthFace(ring), { title: "Checking", count: "-", line: "", look: false });
  const good = { ...ring, services: /** @type {const} */ ("ok"), backup: /** @type {const} */ ("ok"), alerts: /** @type {const} */ ("ok"), fine: 18, counted: 18, backupAt: "03:05", diskFree: 65, alertsUp: 0 };
  assert.deepEqual(healthFace(good), { title: "All good", count: "18/18", line: "Backup 03:05 · 65% disk free · no alerts", look: false });
  assert.deepEqual(healthFace({ ...good, services: "problem", worst: "Jellyfin", fine: 17, alerts: "problem", alertsUp: 1 }), { title: "Needs a look: Jellyfin", count: "17/18", line: "Backup 03:05 · 65% disk free · 1 alert", look: true });
  assert.equal(healthFace({ ...good, backup: "problem" }).title, "The backup failed");
  assert.equal(healthFace({ ...good, backup: "problem" }).line, "Backup failed 03:05 · 65% disk free · no alerts");
  const old = healthFace({ ...good, backup: "problem", backupOld: true });
  assert.deepEqual([old.title, old.line], ["No recent backup", "Backup 03:05 · 65% disk free · no alerts"], "one that's only old didn't fail");
  assert.equal(healthFace({ ...good, alerts: "problem", alertsUp: 2 }).title, "An alert is up");
  assert.equal(healthFace({ ...good, backup: "unknown", backupAt: null }).title, "Checking", "one it can't read isn't all good");
  assert.equal(healthFace({ ...good, backup: "unread", backupAt: null }).title, "Couldn't check everything");
  assert.equal(healthFace({ ...good, backup: "unread", services: "unknown" }).title, "Checking", "the rest is still on its way");
  assert.equal(healthFace({ ...good, backup: "unread", alerts: "problem", alertsUp: 1 }).title, "An alert is up");
  assert.equal(healthFace({ ...good, services: "unread", backup: "unread", alerts: "unread" }).title, "Couldn't read the hub");
  assert.equal(ringColour({ ...good, backup: "unread" }, "backup"), ringColour(newRing(), "backup"));
  assert.deepEqual(healthFace({ ...good, backup: "off", backupAt: null }), { title: "All good", count: "18/18", line: "65% disk free \u00b7 no alerts", look: false }, "no backup has run yet, which isn't still being checked");
  assert.equal(ringColour({ ...good, backup: "off" }, "backup"), ringColour(newRing(), "backup"));
  assert.deepEqual(["services", "backup"].map((part) => ringColour({ ...good, services: "problem" }, /** @type {"services" | "backup"} */ (part))), ["#FF9F5A", "#8FA8FF"]);
});

test("a health check that can't be read says so on Home and on More instead of Checking for good, and comes right by itself", async () => {
  const good = pageReplies();
  const checks = ["/api/system/doctor", "/api/system/alerts", "/api/system/backup"];
  const page = await openPage({ features: featuresOf("none"), replies: { ...good, "/api/system/alerts": { ok: true, problems: [] }, "/api/system/doctor": offline } });
  assert.deepEqual([page.text("ring-title"), page.text("health-title")], ["Couldn't check everything", "Couldn't check everything"]);
  for (const path of checks) page.replies[path] = offline;
  await page.pass(65_000);
  assert.deepEqual([page.text("ring-title"), page.text("health-title")], ["Couldn't read the hub", "Couldn't read the hub"]);
  for (const path of checks) page.replies[path] = good[path];
  await page.pass(31_000);
  assert.equal(page.text("ring-title"), "Needs a look: Jellyfin");
});

/** @param {boolean} modes */
async function healthyPage(modes) {
  const good = pageReplies();
  const doctor = { summary: "Everything's OK", state: "ok", checks: [{ name: "Caddy", state: "ok", detail: "", next: null }] };
  const well = { ...good, "/api/system/alerts": { ok: true, problems: [] }, "/api/system/doctor": doctor };
  const page = await openPage({ features: { ...featuresOf("none"), modes }, replies: well });
  assert.equal(page.text("ring-title"), "All good");
  const replyAll = (/** @type {unknown} */ reply) => {
    for (const path of Object.keys(page.replies)) page.replies[path] = reply;
  };
  return { page, says: () => [page.text("ring-title"), page.text("health-title"), page.text("doctor-summary")], down: () => replyAll(offline), hang: () => replyAll(silent), up: () => void Object.assign(page.replies, well) };
}

const allWell = ["All good", "All good", "Everything's OK"];
const unreached = ["Couldn't read the hub", "Couldn't read the hub", "Couldn't reach the API."];

test("when the hub goes away Home and Health stop saying all's well after two asks in a row are missed, with the modes on or off, and come right soon after it's back", async () => {
  for (const modes of [true, false]) {
    const { page, says, down, hang, up } = await healthyPage(modes);
    for (const [gone, most] of /** @type {const} */ ([[down, 20_000], [hang, 30_000]])) {
      await page.pass(1_000);
      gone();
      await page.pass(most);
      assert.deepEqual(says(), unreached, `modes ${modes}, within ${most}`);
      up();
      await page.pass(11_000);
      assert.deepEqual(says(), allWell, `modes ${modes}, back`);
    }
  }
});

test("one ask the phone loses changes nothing and asks nothing more, and neither does one either side of a sleep", async () => {
  const { page, says, down, up } = await healthyPage(true);
  const doctors = () => page.asked("/api/system/doctor");
  await page.pass(1_000);
  const before = doctors();
  down();
  await page.pass(10_000);
  await page.hide(true);
  await page.pass(1_000);
  up();
  await page.hide(false);
  down();
  await page.pass(9_000);
  assert.deepEqual(says(), allWell, "one either side of a sleep");
  up();
  await page.pass(10_000);
  down();
  await page.pass(10_000);
  assert.deepEqual(says(), allWell);
  up();
  await page.pass(10_000);
  assert.deepEqual(says(), allWell);
  assert.equal(doctors(), before);
});

test("while the hub answers, the health checks are asked no oftener than once a minute", async () => {
  const { page } = await healthyPage(true);
  page.forget();
  await page.pass(300_000);
  assert.ok(page.asked("/api/system/doctor") <= 5, String(page.asked("/api/system/doctor")));
  assert.ok(page.asked("/api/lockdown") <= 30);
  assert.ok(page.asked("/api/system/doctor") >= 3);
});

test("the services are listed problems first, then what needs a look, then the rest as the doctor gave them, without what's switched off", () => {
  const checks = /** @type {{ name: string, state: "ok" | "warn" | "problem" | "off" }[]} */ ([{ name: "Caddy", state: "ok" }, { name: "Lab", state: "off" }, { name: "Jellyfin", state: "warn" }, { name: "API", state: "ok" }, { name: "Disk", state: "problem" }]);
  assert.deepEqual(worstFirst(checks).map((one) => one.name), ["Disk", "Jellyfin", "Caddy", "API"]);
});

test("the rows' lines say what the hub said, and what needs doing stands out", () => {
  assert.deepEqual(securityLine({ locked: false, logins: 3 }), { text: "Not locked down · 3 logins", look: false });
  assert.deepEqual(securityLine({ locked: true, logins: 1 }), { text: "Locked down · 1 login", look: true });
  assert.deepEqual(securityLine({ locked: null, logins: 2 }), { text: "2 logins", look: false });
  assert.equal(securityLine({ locked: null, logins: null }), null);
  const updates = fixture("updates-card", "fixture");
  assert.deepEqual(updatesLine({ ...updates, newer: 1 }), { text: "1 container waiting", look: true });
  assert.deepEqual(updatesLine({ ...updates, newer: 2 }), { text: "2 containers waiting", look: true });
  const same = updates.images.filter((/** @type {{ newer: boolean | null }} */ row) => row.newer === false);
  const unknown = updates.images.filter((/** @type {{ newer: boolean | null }} */ row) => row.newer === null);
  assert.deepEqual(updatesLine({ ...updates, newer: 0, images: same, check: { ...updates.check, state: "ok" } }), { text: "Nothing newer", look: false });
  assert.deepEqual(updatesLine({ ...updates, newer: 0, check: { ...updates.check, state: "ok" } }), { text: "Nothing newer \u00b7 can't tell for 1", look: false }, "the one the registry didn't answer for is said");
  assert.deepEqual(updatesLine({ ...updates, newer: 0, images: unknown.filter((/** @type {{ why: string | null }} */ row) => row.why !== "Not running"), check: { ...updates.check, state: "ok" } }), { text: "Couldn't tell for any of them", look: true });
  assert.deepEqual(updatesLine({ ...updates, newer: 0, check: { ...updates.check, state: "failed" } }), { text: "The last check failed", look: true });
  assert.deepEqual(updatesLine({ ...updates, newer: 0, check: { ...updates.check, state: "never" } }), { text: "Not checked yet", look: false });
  const devices = fixture("home-devices", "page");
  assert.equal(houseLine({ ...devices, counts: { ...devices.counts, online: 14, newToday: 1 } }).text, "14 devices here · 1 new today");
  assert.equal(houseLine({ ...devices, counts: { ...devices.counts, online: 1, newToday: 0 } }).text, "1 device here");
});

test("every page behind a tile or a row has an icon that's been drawn and a colour the style sheet has", () => {
  const style = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  for (const page of pages.filter((one) => one.place !== "tab")) {
    assert.ok(iconNames.includes(page.icon), `${page.id}: ${page.icon}`);
    assert.ok(style.includes(`\n.tone-${page.tone} {\n`), `${page.id}: ${page.tone}`);
    assert.ok(page.about !== "", page.id);
  }
});

test("Server is the ring with every service under it, problems first, then a tile for each of its pages, with live lines", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  await page.click("tab-button-more");
  assert.deepEqual([page.text("health-title"), page.text("health-line")], ["Needs a look: Jellyfin", "Backup 03:05 · 65% disk free · 1 alert"]);
  assert.equal(page.byId("health-ring").querySelector("text").textContent, "17/18");
  const arcs = ["services", "backup", "alerts"].map((part) => page.byId("health-ring").querySelector(`.ring-${part}`));
  assert.deepEqual(arcs.map((arc) => [Number(arc.getAttribute("stroke-dasharray").split(" ")[0]) > 0, Math.abs(Number(arc.getAttribute("stroke-dashoffset")))]), [[true, 0], [true, 218], [true, 366]], "each arc starts with its own line, as a dash of nothing is drawn as a dot of its colour at the top");
  const services = page.byId("health-services").children.map((/** @type {any} */ one) => [one.textContent, one.className]);
  assert.deepEqual(services.slice(0, 2), [["Jellyfin", "service service-warn"], ["Caddy", "service service-ok"]]);
  assert.equal(services.length, 18);
  const server = doors(page, "more");
  assert.deepEqual(Object.keys(server), ["Health", "Security", "Updates"]);
  assert.equal(server.Security, "Not locked down");
  assert.equal(server.Updates, "2 containers waiting");
  assert.deepEqual(Object.keys(doors(page, "settings")), ["What I use"]);
  await page.click("tab-button-room");
  assert.match(doors(page, "room")["Around the house"], /^\d+ devices? here/);
  await page.click("tab-button-more");
  await page.click("health-card");
  assert.equal(page.shown("page-health"), true);
});

test("a page's tile is there exactly when one of its cards is on: Health, Security and What I use always", async () => {
  const of = async (/** @type {Record<string, boolean>} */ features, replies = pageReplies()) => {
    const page = await openPage({ features, replies });
    await page.click("tab-button-more");
    return { page, rows: ["room", "workshop", "more", "settings"].flatMap((place) => Object.keys(doors(page, place))) };
  };
  const none = await of({});
  assert.ok(["Gadgets", "Projects", "Health", "Security", "What I use"].every((name) => none.rows.includes(name)));
  for (const [flag, name] of /** @type {const} */ ([["deals", "Deals"], ["devices", "Around the house"], ["explorer", "Around the house"], ["houseMap", "Around the house"], ["roomTwin", "Around the house"], ["imageUpdates", "Updates"]])) {
    const on = await of({ [flag]: true });
    assert.deepEqual(on.rows.filter((one) => !none.rows.includes(one)), [name], flag);
  }
  const { "/api/lockdown": _off, ...unlocked } = pageReplies();
  assert.deepEqual((await of({}, unlocked)).rows, none.rows.filter((name) => name !== "Security"), "with the lockdown's routes off and nothing else on, Security goes");
  const knows = await of({ privacy: true }, unlocked);
  assert.ok(knows.rows.includes("Security"), "its one row is still reached through it");
  await knows.page.open("privacy");
  assert.equal(knows.page.shown("privacy"), true);
  await knows.page.back();
  assert.equal(knows.page.shown("page-security"), true);
});

test("Around the house says what it's for until the hub has counted the devices, and goes back to that when it can't", async () => {
  const page = await openPage({ features: { devices: true, houseMap: true }, replies: { ...pageReplies(), "/api/devices": offline } });
  await page.click("tab-button-room");
  assert.equal(doors(page, "room")["Around the house"], "Who's on");
  page.replies["/api/devices"] = pageReplies()["/api/devices"];
  await page.pass(31_000);
  assert.match(doors(page, "room")["Around the house"], /here/);
  for (const bad of [() => replied(500, { error: "starting" }), offline]) {
    page.replies["/api/devices"] = bad;
    await page.pass(61_000);
    assert.equal(doors(page, "room")["Around the house"], "Who's on");
    page.replies["/api/devices"] = pageReplies()["/api/devices"];
    await page.pass(61_000);
    assert.match(doors(page, "room")["Around the house"], /here/);
  }
});

test("locking down shows on Security's tile without waiting for the next refresh", async () => {
  const page = await openPage({ features: {}, replies: { ...pageReplies(), "POST /api/lockdown": { ...fixture("lockdown-card", "open"), locked: true, since: "2026-12-14T08:05:00.000Z", by: "phone" } } });
  await page.open("security");
  await page.click("lockdown-lock");
  if (page.shown("lockdown-lock-yes")) await page.click("lockdown-lock-yes");
  await page.back();
  const row = page.page.querySelector('#page-more [data-page="security"]');
  assert.match(row.textContent, /Locked down/);
  assert.equal(row.classList.contains("is-bad"), true);
});

test("Health shows what needs a look with what to try, and folds the fine and the switched-off away with their counts", async () => {
  const page = await openPage({ features: featuresOf("most"), replies: pageReplies() });
  await page.open("health");
  assert.deepEqual(page.byId("doctor-checks").children.map((/** @type {any} */ one) => one.children.map((/** @type {any} */ part) => part.textContent)), [["JellyfinTranscode folder is 23 GB.Clear old transcodes in Jellyfin's dashboard."]]);
  const fault = () => page.byId("doctor-checks").querySelector("details");
  assert.equal(fault().open, false, "what to try waits for a tap");
  fault().open = true;
  await page.pass(61_000);
  assert.equal(fault().open, true, "and stays open while the page is read again");
  assert.deepEqual(["doctor-fine-count", "doctor-off-count"].map(page.text), ["Fine: 17", "Switched off: 4"]);
  assert.equal(page.byId("doctor-fine").open, false);
  assert.match(page.text("doctor-fine-all"), /^Caddy, AdGuard, .*Disk\.$/);
  page.replies["/api/system/doctor"] = offline;
  await page.pass(61_000);
  assert.equal(page.text("doctor-summary"), "Couldn't reach the API.");
  assert.deepEqual(["doctor-fine", "doctor-off", "health-services"].map((id) => page.byId(id).hidden), [true, true, true], "no old list is left standing");
});

test("when the hub can't be reached the devices card says so above what it last read, and stops once it can", async () => {
  const page = await openPage({ features: { devices: true }, replies: pageReplies() });
  await page.open("house");
  const look = () => [page.shown("home-devices-summary"), page.text("home-devices-summary"), page.byId("home-devices-app").querySelector(".dva-row") !== null];
  assert.deepEqual(look(), [false, "", true]);
  page.replies["/api/devices"] = offline;
  await page.pass(61_000);
  assert.deepEqual(look(), [true, "Couldn't reach the API.", true]);
  page.replies["/api/devices"] = pageReplies()["/api/devices"];
  await page.pass(61_000);
  assert.deepEqual(look(), [false, "", true]);
});

test("a device's own page is a level of its own: back goes to the list, and so does leaving for another view or tab", async () => {
  const page = await openPage({ features: { devices: true, houseMap: true }, replies: pageReplies() });
  await page.open("house");
  const row = () => page.byId("home-devices-app").querySelector(".dva-row");
  assert.ok(row());
  const at = page.view.history.at;
  for (const way of ["back", "button", "view", "tab"]) {
    await page.click(row());
    assert.equal(row(), null, "the device's page");
    assert.equal(page.view.history.at, at + 1);
    if (way === "back") await page.back();
    if (way === "button") await page.click(page.byId("home-devices-app").querySelector(".dva-back"));
    if (way === "view") await page.click(page.page.querySelector('#segments-house [data-view="map"]'));
    if (way === "tab") await page.click("tab-button-home");
    await page.pass(5);
    if (way === "back" || way === "button") assert.deepEqual([row() !== null, page.view.history.at], [true, at], way);
    if (way === "view") assert.deepEqual([page.shown("house-map"), page.view.history.at], [true, at]);
    if (way === "tab") assert.deepEqual([page.shown("page-home"), page.view.history.at], [true, 0]);
    await page.open("house/devices");
    assert.ok(row(), way);
    assert.equal(page.view.history.at, at, way);
  }
});
