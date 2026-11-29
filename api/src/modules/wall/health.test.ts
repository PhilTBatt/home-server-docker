import assert from "node:assert/strict";
import { test } from "node:test";
import type { BeszelContainer, BeszelHost, BeszelRead } from "../beszel/types.js";
import type { Status } from "../system/alerts.js";
import type { Check, DoctorReport } from "../system/doctor.js";
import { healthGroups, healthPage, mostLine, mostOthers, shownElsewhere, type HealthCard, type HealthPage, type HealthTile, type Use } from "./health.js";
import { serverNodes } from "./server-map.js";

function report(checks: DoctorReport["checks"], state: DoctorReport["state"] = "ok"): DoctorReport {
  return { state, summary: "", checkedAt: "2026-11-30T07:00:00.000Z", checks };
}
const status = { uptimeSeconds: 4 * 86400 + 3600, memoryTotalMB: 7800, memoryAvailableMB: 2600, diskTotalGB: 230, diskAvailableGB: 180 };
const fine = report([
  { name: "Disk", state: "ok", detail: "180 of 230 GB free.", next: null },
  { name: "Memory", state: "ok", detail: "2.5 of 7.6 GB available.", next: null },
  { name: "Wi-Fi", state: "ok", detail: "No reconnects in the last 24 hours.", next: null },
  { name: "Backups", state: "ok", detail: "The last good backup was today at 03:10.", next: null },
  { name: "Heartbeat", state: "ok", detail: "The last ping to Healthchecks.io went today at 06:55.", next: null },
  { name: "Phone alerts", state: "ok", detail: "The last alert check, today at 06:58, worked.", next: null },
  { name: "qBittorrent", state: "ok", detail: "Answering, 2 downloads.", next: null },
  { name: "Jellyfin", state: "ok", detail: "Answering, 120 films.", next: null },
]);
const tile = (page: ReturnType<typeof healthPage>, id: string) => page.groups.flatMap((group) => group.tiles).find((one) => one.id === id);

test("every container on the server map is a tile, in four groups, and only what the hub checks has a state", () => {
  const page = healthPage(fine, status);
  assert.equal(page.kind, "health");
  assert.deepEqual(page.groups.map((group) => [group.id, group.title]), [["front", "Front door"], ["media", "Media"], ["watching", "Watching"], ["jarvis", "Jarvis"]]);
  const ids = page.groups.flatMap((group) => group.tiles.map((one) => one.id));
  assert.deepEqual([...ids].sort(), serverNodes.filter((node) => node.group !== "outside" && node.id !== "tailscale").map((node) => node.id).sort());
  assert.deepEqual(tile(page, "caddy"), { id: "caddy", state: "ok", line: "Answering", note: "" });
  assert.deepEqual(tile(page, "jellyfin"), { id: "jellyfin", state: "ok", line: "Answering, 120 films.", note: "" });
  assert.deepEqual(tile(page, "sonarr"), { id: "sonarr", state: "unchecked", line: "Not checked", note: "" });
  assert.deepEqual(tile(page, "mcp"), { id: "mcp", state: "unchecked", line: "Not checked", note: "runs when used" });
  assert.equal(page.unchecked, ids.length - 4);
  assert.deepEqual([page.state, page.headline, page.beat], ["ok", "Everything's healthy", true]);
});

test("the three cards: Uptime Kuma, which the hub doesn't read, and the heartbeat and backups from the server check", () => {
  const page = healthPage(fine, status);
  assert.deepEqual(page.cards, [
    { id: "kuma", title: "Uptime Kuma", state: "unchecked", value: "Not read by the hub", note: "Its own page, uptime.home, has every monitor" },
    { id: "heartbeat", title: "Heartbeat", state: "ok", value: "Pinging", note: "The last ping to Healthchecks.io went today at 06:55." },
    { id: "backups", title: "Backups", state: "ok", value: "OK", note: "The last good backup was today at 03:10." },
  ]);
  assert.deepEqual(page.others, [{ name: "Wi-Fi", state: "ok" }, { name: "Phone alerts", state: "ok" }], "the rest of the server check, without what's shown elsewhere");
});

test("memory, disk and up time are the hub's own readings, as used and total", () => {
  const page = healthPage(fine, status);
  assert.deepEqual([page.memory, page.disk, page.upSeconds, page.memoryState, page.diskState], [{ used: 5200, total: 7800 }, { used: 50, total: 230 }, 4 * 86400 + 3600, "ok", "ok"]);
  const low = healthPage(report([...fine.checks.filter((check) => check.name !== "Disk" && check.name !== "Memory"), { name: "Disk", state: "warn", detail: "40 of 230 GB free, under a fifth.", next: "x" }, { name: "Memory", state: "problem", detail: "Low.", next: "y" }], "problem"), status);
  assert.deepEqual([low.diskState, low.memoryState], ["warn", "problem"], "a disk or memory warning shows on its own row");
  assert.deepEqual([healthPage(null, status).diskState, healthPage(null, status).memoryState], ["unchecked", "unchecked"]);
  const none = healthPage(fine, null);
  assert.deepEqual([none.memory, none.disk, none.upSeconds], [null, null, null]);
  const odd = healthPage(fine, { ...status, memoryAvailableMB: 9000, diskTotalGB: 0, uptimeSeconds: -1 });
  assert.deepEqual([odd.memory, odd.disk, odd.upSeconds], [null, null, null], "readings that can't be right show as unknown, never as a wrong bar");
});

test("problems and things to look at set the headline, and the heartbeat line goes flat when it isn't pinging", () => {
  const warn = healthPage(report([...fine.checks.filter((check) => check.name !== "Heartbeat"), { name: "Heartbeat", state: "warn", detail: "No ping to Healthchecks.io has finished since the API started.", next: "x" }], "warn"), status);
  assert.deepEqual([warn.state, warn.headline, warn.beat], ["warn", "1 thing to look at", false]);
  assert.deepEqual(warn.cards[1], { id: "heartbeat", title: "Heartbeat", state: "warn", value: "Waiting", note: "No ping to Healthchecks.io has finished since the API started." });
  const bad = healthPage(report([...fine.checks.filter((check) => check.name !== "qBittorrent" && check.name !== "Wi-Fi"), { name: "qBittorrent", state: "problem", detail: "Didn't answer: connect ECONNREFUSED 172.18.0.5:8081", next: "docker compose logs qbittorrent" }, { name: "Wi-Fi", state: "warn", detail: "2 reconnects.", next: null }], "problem"), status);
  assert.deepEqual([bad.state, bad.headline], ["problem", "1 problem"]);
  assert.deepEqual(tile(bad, "qbittorrent"), { id: "qbittorrent", state: "problem", line: "Didn't answer: connect ECONNREFUSED 172…", note: "" });
  assert.ok(bad.groups.every((group) => group.tiles.every((one) => one.line.length <= 40)), "a long check detail is cut to the 40 characters the wall accepts");
  assert.equal(tile(healthPage(report([{ name: "qBittorrent", state: "problem", detail: "Didn't answer: qBittorrent replied 401.", next: null }], "problem"), status), "qbittorrent")?.line, "Didn't answer: qBittorrent replied 401.", "a short reason is kept whole");
  assert.ok(!JSON.stringify(bad).includes("docker compose logs"), "the server check's advice never reaches the page");
  const short = healthPage(report([{ name: "qBittorrent", state: "problem", detail: "Down.", next: "docker compose logs qbittorrent" }, { name: "Heartbeat", state: "problem", detail: "Failed.", next: "docker compose logs api" }, { name: "Backups", state: "problem", detail: "Failed.", next: "journalctl -u home-hub-backup" }], "problem"), status);
  for (const advice of ["docker", "journalctl"]) assert.ok(!JSON.stringify(short).includes(advice), `${advice}, even when the line has room for it`);
  assert.deepEqual(healthPage(report([...fine.checks.filter((check) => check.name !== "qBittorrent"), { name: "qBittorrent", state: "off", detail: "Switched off (X).", next: null }]), status).groups[1].tiles.find((one) => one.id === "qbittorrent"), { id: "qbittorrent", state: "off", line: "Switched off", note: "" });
});

test("with no server check, every tile but the two that answered is unchecked, and the cards say so", () => {
  const page = healthPage(null, status);
  assert.deepEqual([page.state, page.headline], ["unknown", "Couldn't run the server check"]);
  assert.equal(tile(page, "jellyfin")?.state, "unchecked");
  assert.equal(tile(page, "api")?.state, "ok");
  assert.deepEqual(page.cards.slice(1).map((card) => [card.value, card.note]), [["Not checked", "The server check couldn't be run"], ["Not checked", "The server check couldn't be run"]]);
  assert.deepEqual(healthPage(report([]), status).cards.slice(1).map((card) => card.note), ["The server check didn't include it", "The server check didn't include it"]);
  assert.deepEqual(page.others, []);
  const many = healthPage(report(Array.from({ length: 20 }, (_, i) => ({ name: `Check ${i}`, state: "ok" as const, detail: "Fine.", next: null }))), status);
  assert.equal(many.others.length, mostOthers);
});

function cutBefore(text: string, most: number): string {
  const flat = text.replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ").replace(/\s+/g, " ").trim();
  return flat.length > most ? `${flat.slice(0, most - 1)}…` : flat;
}

function pluralBefore(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

function headlineOfBefore(report: DoctorReport | null): { state: HealthPage["state"]; headline: string } {
  if (report === null) return { state: "unknown", headline: "Couldn't run the server check" };
  const problems = report.checks.filter((check) => check.state === "problem").length;
  const looks = report.checks.filter((check) => check.state === "warn").length;
  if (problems > 0) return { state: "problem", headline: pluralBefore(problems, "problem", "problems") };
  if (looks > 0) return { state: "warn", headline: pluralBefore(looks, "thing to look at", "things to look at") };
  return { state: "ok", headline: "Everything's healthy" };
}

function cardFromBefore(id: "heartbeat" | "backups", title: string, check: Check | undefined, ran: boolean, words: Record<Check["state"], string>): HealthCard {
  if (check === undefined) return { id, title, state: "unchecked", value: "Not checked", note: ran ? "The server check didn't include it" : "The server check couldn't be run" };
  return { id, title, state: check.state, value: words[check.state], note: cutBefore(check.detail, 70) };
}

function healthBefore(report: DoctorReport | null, status: Status | null): Omit<HealthPage, "beszel" | "beszelWhy" | "cpu" | "heat" | "cpuState" | "heatState"> {
  const checks = new Map((report?.checks ?? []).map((check) => [check.name, check]));
  const tileOf = (id: string): HealthTile => {
    const spec = serverNodes.find((node) => node.id === id);
    const note = spec?.note ?? "";
    if (spec?.answering === true) return { id, state: "ok", line: "Answering", note };
    const check = spec?.check === undefined ? undefined : checks.get(spec.check);
    if (check === undefined) return { id, state: "unchecked", line: "Not checked", note };
    if (check.state === "off") return { id, state: "off", line: "Switched off", note };
    return { id, state: check.state, line: cutBefore(check.detail, 40), note };
  };
  const groups = healthGroups.map((group) => ({
    id: group.id,
    title: group.title,
    note: group.note,
    tiles: serverNodes.filter((node) => (group.from as readonly string[]).includes(node.group) && node.id !== "tailscale").map((node) => tileOf(node.id)),
  }));
  const cards: HealthCard[] = [
    { id: "kuma", title: "Uptime Kuma", state: "unchecked", value: "Not read by the hub", note: "Its own page, uptime.home, has every monitor" },
    cardFromBefore("heartbeat", "Heartbeat", checks.get("Heartbeat"), report !== null, { ok: "Pinging", warn: "Waiting", problem: "Failed", off: "Switched off" }),
    cardFromBefore("backups", "Backups", checks.get("Backups"), report !== null, { ok: "OK", warn: "Needs a look", problem: "Failed", off: "None yet" }),
  ];
  const others = (report?.checks ?? []).filter((check) => !shownElsewhere.includes(check.name)).slice(0, mostOthers).map((check) => ({ name: cutBefore(check.name, 24), state: check.state }));
  const use = (total: number, available: number): Use | null => (Number.isFinite(total) && Number.isFinite(available) && total > 0 && available >= 0 && available <= total ? { used: total - available, total } : null);
  return {
    kind: "health",
    ...headlineOfBefore(report),
    unchecked: groups.reduce((sum, group) => sum + group.tiles.filter((tile) => tile.state === "unchecked").length, 0),
    groups,
    cards,
    others,
    memory: status === null ? null : use(status.memoryTotalMB, status.memoryAvailableMB),
    disk: status === null ? null : use(status.diskTotalGB, status.diskAvailableGB),
    memoryState: checks.get("Memory")?.state ?? "unchecked",
    diskState: checks.get("Disk")?.state ?? "unchecked",
    upSeconds: status === null || !Number.isFinite(status.uptimeSeconds) || status.uptimeSeconds < 0 ? null : status.uptimeSeconds,
    beat: checks.get("Heartbeat")?.state === "ok",
  };
}

const seenAt = "2026-11-30T07:00:00.000Z";
const box = (name: string, extra: Partial<BeszelContainer> = {}): BeszelContainer => ({ name, health: "none", status: "Up 3 hours", cpu: 2, memoryMB: 100, image: "example/image:1", seenAt, ...extra });
const host = (extra: Partial<BeszelHost> = {}): BeszelHost => ({ name: "home-server", status: "up", cpu: 12.4, memoryPct: 40, diskPct: 22, load: [0.5, 0.4, 0.3], hottest: { sensor: "coretemp", celsius: 54.2 }, temperatures: [{ sensor: "coretemp", celsius: 54.2 }], uptimeSeconds: 3600, updates: null, agent: "0.21.2", seenAt, ...extra });
const read = (containers: BeszelContainer[], extra: Partial<BeszelRead> = {}): BeszelRead => ({ source: { state: "ok", why: null }, host: host(), containers, dropped: 0, stale: 0, ...extra });
const everything = serverNodes.filter((node) => node.container !== undefined).map((node) => box(`docker-${node.id}-1`));
const offFields = { beszel: "off", beszelWhy: null, cpu: null, heat: null, cpuState: "unchecked", heatState: "unchecked" };
const withoutNew = (page: HealthPage) => {
  const { beszel, beszelWhy, cpu, heat, cpuState, heatState, ...rest } = page;
  return { rest, added: { beszel, beszelWhy, cpu, heat, cpuState, heatState } };
};
const fits = (page: HealthPage) => page.groups.every((group) => group.tiles.length <= 7 && group.tiles.every((one) => one.line.length <= 40 && one.note.length <= 30)) && page.headline.length <= 60 && (page.beszelWhy === null || page.beszelWhy.length <= 80);

test("with Beszel off the page is what it was before container states, plus the new fields saying off", () => {
  const reports = [fine, null, report([]), report([...fine.checks.filter((check) => check.name !== "qBittorrent"), { name: "qBittorrent", state: "problem", detail: "Down.", next: "x" }], "problem"), report([{ name: "Heartbeat", state: "warn", detail: "Late.", next: null }], "warn")];
  for (const one of reports) for (const reading of [status, null]) {
    const { rest, added } = withoutNew(healthPage(one, reading));
    assert.equal(JSON.stringify(rest), JSON.stringify(healthBefore(one, reading)));
    assert.deepEqual(added, offFields);
    assert.deepEqual(withoutNew(healthPage(one, reading, undefined)).added, offFields);
    assert.deepEqual(withoutNew(healthPage(one, reading, read(everything, { source: { state: "off", why: null } }))).rest, healthBefore(one, reading));
  }
});

test("with Beszel read, tiles take container lines by the join, and the CPU and heat come with their states", () => {
  const page = healthPage(fine, status, read([...everything.filter((one) => !["docker-radarr-1", "docker-kokoro-1", "docker-sonarr-1", "docker-jellyfin-1"].includes(one.name)), box("docker-sonarr-1", { cpu: 3.2, memoryMB: 2048 }), box("docker-jellyfin-1", { health: "starting" })]));
  assert.deepEqual(tile(page, "sonarr"), { id: "sonarr", state: "ok", line: "Running \u00b7 3% CPU \u00b7 2.0 GB", note: "" });
  assert.deepEqual(tile(page, "radarr"), { id: "radarr", state: "problem", line: "Not running", note: "" });
  assert.deepEqual(tile(page, "kokoro"), { id: "kokoro", state: "off", line: "Not running", note: "" });
  assert.deepEqual(tile(page, "jellyfin"), { id: "jellyfin", state: "warn", line: "Starting", note: "" });
  assert.deepEqual(tile(page, "qbittorrent"), { id: "qbittorrent", state: "ok", line: "Answering, 2 downloads.", note: "" }, "a tie keeps the check's line");
  assert.deepEqual(tile(page, "caddy"), { id: "caddy", state: "ok", line: "Answering", note: "" });
  assert.deepEqual(tile(page, "mcp"), { id: "mcp", state: "ok", line: "Running \u00b7 2% CPU \u00b7 100 MB", note: "runs when used" });
  assert.equal(page.unchecked, 0);
  assert.deepEqual(withoutNew(page).added, { beszel: "ok", beszelWhy: null, cpu: 12, heat: { sensor: "coretemp", celsius: 54.2 }, cpuState: "ok", heatState: "ok" });
  assert.deepEqual([page.state, page.headline], ["problem", "1 problem"], "radarr not running, and jellyfin starting under it");
  assert.ok(fits(page));
  const down = healthPage(report([...fine.checks.filter((check) => check.name !== "qBittorrent"), { name: "qBittorrent", state: "problem", detail: "Down.", next: "x" }], "problem"), status, read([...everything.filter((one) => one.name !== "docker-qbittorrent-1"), box("docker-qbittorrent-1", { health: "unhealthy" })]));
  assert.deepEqual(tile(down, "qbittorrent"), { id: "qbittorrent", state: "problem", line: "Down.", note: "" }, "both say problem: the check's line");
  assert.deepEqual([down.state, down.headline], ["problem", "1 problem"], "one tile, counted once");
});

test("a container problem never reads as everything's healthy, and warnings count too", () => {
  const sick = healthPage(fine, status, read([...everything.filter((one) => one.name !== "docker-sonarr-1" && one.name !== "docker-radarr-1"), box("docker-sonarr-1", { health: "unhealthy" })]));
  assert.deepEqual([sick.state, sick.headline], ["problem", "2 problems"]);
  const slow = healthPage(fine, status, read([...everything.filter((one) => one.name !== "docker-api-1"), box("docker-api-1", { health: "starting" })]));
  assert.deepEqual([slow.state, slow.headline], ["warn", "1 thing to look at"]);
  assert.deepEqual(tile(slow, "api"), { id: "api", state: "warn", line: "Starting", note: "" });
  const well = healthPage(fine, status, read(everything));
  assert.deepEqual([well.state, well.headline], ["ok", "Everything's healthy"]);
  const quiet = healthPage(fine, status, read(everything.filter((one) => one.name !== "docker-jarvis-1")));
  assert.deepEqual([quiet.state, quiet.headline], ["ok", "Everything's healthy"], "a profile that isn't running is off, not a problem");
  const unknown = healthPage(null, status, read(everything.filter((one) => one.name !== "docker-radarr-1")));
  assert.deepEqual([unknown.state, unknown.headline], ["unknown", "Couldn't run the server check"]);
  assert.equal(tile(unknown, "radarr")?.state, "problem");
});

test("CPU and heat states: busy from 90%, warm from 75\u00b0C, a problem from 85\u00b0C, and not checked when unknown", () => {
  const vitals = (extra: Partial<BeszelHost>) => withoutNew(healthPage(fine, status, read(everything, { host: host(extra) }))).added;
  assert.deepEqual([vitals({ cpu: 89.4 }).cpu, vitals({ cpu: 89.4 }).cpuState], [89, "ok"]);
  assert.deepEqual([vitals({ cpu: 90 }).cpu, vitals({ cpu: 90 }).cpuState], [90, "warn"]);
  assert.equal(vitals({ cpu: 140 }).cpu, 100);
  assert.deepEqual([vitals({ cpu: null }).cpu, vitals({ cpu: null }).cpuState], [null, "unchecked"]);
  assert.equal(vitals({ hottest: { sensor: "cpu", celsius: 74.9 } }).heatState, "ok");
  assert.equal(vitals({ hottest: { sensor: "cpu", celsius: 75 } }).heatState, "warn");
  assert.equal(vitals({ hottest: { sensor: "cpu", celsius: 85 } }).heatState, "problem");
  assert.deepEqual([vitals({ hottest: null }).heat, vitals({ hottest: null }).heatState], [null, "unchecked"]);
  assert.deepEqual(vitals({ hottest: { sensor: "s".repeat(60), celsius: 50 } }).heat?.sensor.length, 40);
  assert.deepEqual(vitals({ hottest: { sensor: "cpu", celsius: 400 } }).heat, null);
  assert.deepEqual(withoutNew(healthPage(fine, status, read(everything, { host: null }))).added, { beszel: "ok", beszelWhy: null, cpu: null, heat: null, cpuState: "unchecked", heatState: "unchecked" });
});

test("when Beszel can't be read the page says so, and the tiles are the hub's own checks", () => {
  const failed = healthPage(fine, status, read(everything, { source: { state: "failed", why: "Beszel can't reach its agent just now" }, host: host({ status: "down" }) }));
  assert.deepEqual(withoutNew(failed).added, { beszel: "failed", beszelWhy: "Beszel can't reach its agent just now", cpu: null, heat: null, cpuState: "unchecked", heatState: "unchecked" });
  assert.deepEqual(withoutNew(failed).rest, healthBefore(fine, status));
  assert.deepEqual(withoutNew(healthPage(fine, status, null)).added, { beszel: "failed", beszelWhy: null, cpu: null, heat: null, cpuState: "unchecked", heatState: "unchecked" });
  assert.ok((withoutNew(healthPage(fine, status, read([], { source: { state: "failed", why: "w".repeat(120) } }))).added.beszelWhy ?? "").length <= 80);
});

test("every line fits the wall, with long names and images", () => {
  const page = healthPage(fine, status, read(serverNodes.filter((node) => node.container !== undefined).map((node) => box(`${"p".repeat(63)}-${node.id}-1`, { cpu: 99.9, memoryMB: 123_456_789, image: `example.org/${"i".repeat(68)}` }))));
  assert.ok(fits(page));
  assert.equal(tile(page, "sonarr")?.state, "ok");
  assert.ok(page.groups.every((group) => group.tiles.every((one) => one.id === "jellyfin" || one.id === "qbittorrent" || one.id === "caddy" || one.id === "api" || one.line.startsWith("Running"))));
});

test("a hot or busy server counts in the headline, so it never reads as everything's healthy", () => {
  const hot = healthPage(fine, status, read(everything, { host: host({ hottest: { sensor: "cpu", celsius: 90 }, cpu: 95 }) }));
  assert.deepEqual([hot.state, hot.headline], ["problem", "1 problem"]);
  const warm = healthPage(fine, status, read(everything, { host: host({ hottest: { sensor: "cpu", celsius: 78 } }) }));
  assert.deepEqual([warm.state, warm.headline], ["warn", "1 thing to look at"]);
  const busy = healthPage(fine, status, read(everything, { host: host({ cpu: 92 }) }));
  assert.deepEqual([busy.state, busy.headline], ["warn", "1 thing to look at"]);
});
