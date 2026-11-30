import assert from "node:assert/strict";
import { test } from "node:test";
import type { BeszelContainer, BeszelHost, BeszelRead } from "../beszel/types.js";
import type { DoctorReport } from "../system/doctor.js";
import { mapEffects, mapGroups, serverLinks, serverMapPage, serverNodes, type MapChip, type MapNode, type MapState, type ServerMap } from "./server-map.js";

const composeServices = ["adguard", "homepage", "kuma", "caddy", "jellyfin", "qbittorrent", "prowlarr", "sonarr", "radarr", "byparr", "seerr", "beszel", "beszel-agent", "api", "mcp", "jarvis", "kokoro", "piper", "ears", "whisper", "openwakeword"];

function report(checks: DoctorReport["checks"], state: DoctorReport["state"] = "ok", summary = "Everything's OK: 9 checks fine."): DoctorReport {
  return { state, summary, checkedAt: "2026-11-30T07:00:00.000Z", checks };
}

test("every service in the compose file, as listed here when the map was drawn, is on the map once, with tailscale on the host and the services out on the internet", () => {
  const ids = serverNodes.map((node) => node.id);
  assert.equal(new Set(ids).size, ids.length, "no node twice");
  for (const service of composeServices) assert.ok(ids.includes(service), service);
  assert.deepEqual(serverNodes.filter((node) => node.group === "outside").map((node) => node.id), ["rail data", "eBay", "Healthchecks.io", "ntfy.sh", "Spotify", "GitHub", "Claude"]);
  assert.ok(ids.includes("tailscale"));
});

test("every node sits on the wall's stage with a known effect and group, and every link joins two nodes", () => {
  for (const node of serverNodes) {
    assert.ok(node.x >= 0 && node.x <= 1280 && node.y >= 0 && node.y <= 720 && node.size > 0 && node.size <= 40, node.id);
    assert.ok((mapEffects as readonly string[]).includes(node.fx) && (mapGroups as readonly string[]).includes(node.group), node.id);
  }
  const ids = new Set(serverNodes.map((node) => node.id));
  for (const link of serverLinks) assert.ok(ids.has(link.from) && ids.has(link.to), `${link.from} to ${link.to}`);
  assert.deepEqual(serverLinks.filter((link) => link.outside).map((link) => link.to).sort(), ["Claude", "GitHub", "Healthchecks.io", "Spotify", "eBay", "ntfy.sh", "rail data"].sort(), "links out to the internet are marked");
  assert.ok(serverLinks.some((link) => link.from === "ears" && link.to === "whisper" && link.packets));
});

test("each node's state is the hub's own check of it, the API and Caddy are answering, and anything the hub can't see isn't checked", () => {
  const map = serverMapPage(report([
    { name: "qBittorrent", state: "problem", detail: "Not answering.", next: "x" },
    { name: "Jellyfin", state: "ok", detail: "Answering.", next: null },
    { name: "Heartbeat", state: "warn", detail: "Late.", next: null },
    { name: "Phone alerts", state: "ok", detail: "Sent.", next: null },
    { name: "Train times", state: "ok", detail: "Answered.", next: null },
    { name: "Deal watcher", state: "off", detail: "Off.", next: null },
  ], "problem", "1 problem: qBittorrent."));
  const state = (id: string) => map.nodes.find((node) => node.id === id)?.state;
  assert.deepEqual([state("qbittorrent"), state("jellyfin"), state("Healthchecks.io"), state("ntfy.sh"), state("rail data"), state("eBay"), state("api"), state("caddy")], ["problem", "ok", "warn", "ok", "ok", "off", "ok", "ok"]);
  for (const id of ["sonarr", "kokoro", "jarvis", "kuma", "Spotify", "Claude", "GitHub"]) assert.equal(state(id), "unchecked", id);
  assert.equal(map.watched, 7, "one switched off isn't watched");
  assert.equal(serverMapPage(report([])).nodes.find((node) => node.id === "qbittorrent")?.state, "unchecked", "a check that isn't in the report isn't made up");
});

test("the chips are the server check's summary, then memory, disk and backups in the hub's own words, toned by how they are", () => {
  const map = serverMapPage(report([
    { name: "Memory", state: "ok", detail: "2.1 of 6.6 GB available.", next: null },
    { name: "Disk", state: "warn", detail: "40 of 230 GB free, under a fifth.", next: null },
    { name: "Backups", state: "off", detail: "Off on purpose: BACKUP_EXPECTED is off, and no backup has run yet.", next: null },
  ], "warn", "1 thing to look at: Disk."));
  assert.deepEqual(map.chips, [
    { text: "1 thing to look at: Disk.", tone: "warn" },
    { text: "Memory: 2.1 of 6.6 GB available.", tone: "plain" },
    { text: "Disk: 40 of 230 GB free, under a fifth.", tone: "warn" },
  ]);
  const long = serverMapPage(report([{ name: "Memory", state: "problem", detail: `Low\u0007 ${"x".repeat(200)}`, next: null }], "problem", "1 problem: Memory."));
  assert.equal(long.chips[1].tone, "warm");
  assert.ok(long.chips[1].text.length <= 90 && long.chips[1].text.endsWith("…") && !long.chips[1].text.includes("\u0007"));
  assert.equal(serverMapPage(report([], "ok")).chips[0].tone, "good");
});

test("when the server check can't be run, the map still comes, says so, and only the API and Caddy count as answering", () => {
  const map = serverMapPage(null);
  assert.deepEqual(map.chips, [{ text: "Couldn't run the server check just now", tone: "warm" }]);
  assert.deepEqual(map.nodes.filter((node) => node.state !== "unchecked").map((node) => node.id), ["caddy", "api"]);
  assert.equal(map.kind, "server");
  assert.equal(map.host, "your-server");
});

test("the server check's advice, with its commands and paths, never reaches the map", () => {
  const map = serverMapPage(report([
    { name: "Backups", state: "problem", detail: "The last backup failed.", next: "Look at journalctl -u home-hub-backup and /var/lib/home-hub/backup-state" },
    { name: "Disk", state: "warn", detail: "12 of 230 GB free.", next: "Run docker system prune to free space" },
    { name: "qBittorrent", state: "problem", detail: "Not answering.", next: "Check docker compose logs qbittorrent" },
  ], "problem", "2 problems: Backups, qBittorrent."));
  const shown = JSON.stringify(map);
  for (const advice of ["journalctl", "/var/lib/home-hub", "prune", "docker compose logs"]) assert.ok(!shown.includes(advice), advice);
  assert.ok(shown.includes("The last backup failed."), "the detail itself still shows");
});

const mostChipBefore = 90;

function chipTextBefore(text: string): string {
  const flat = text.replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ").replace(/\s+/g, " ").trim();
  return flat.length > mostChipBefore ? `${flat.slice(0, mostChipBefore - 1)}…` : flat;
}

function toneOfBefore(state: string): MapChip["tone"] {
  return state === "ok" ? "good" : state === "warn" ? "warn" : state === "problem" ? "warm" : "plain";
}

function serverMapBefore(report: DoctorReport | null): ServerMap {
  const checks = new Map((report?.checks ?? []).map((check) => [check.name, check]));
  const nodes = serverNodes.map((spec): MapNode => {
    const check = spec.check === undefined ? undefined : checks.get(spec.check);
    const state: MapState = spec.answering === true ? "ok" : check === undefined ? "unchecked" : check.state;
    return { id: spec.id, group: spec.group, x: spec.x, y: spec.y, size: spec.size, fx: spec.fx, side: spec.side, note: spec.note ?? "", state };
  });
  const chips: MapChip[] = [];
  if (report === null) chips.push({ text: "Couldn't run the server check just now", tone: "warm" });
  else {
    chips.push({ text: chipTextBefore(report.summary), tone: toneOfBefore(report.state) });
    for (const name of ["Memory", "Disk", "Backups"]) {
      const check = checks.get(name);
      if (check !== undefined && check.state !== "off") chips.push({ text: chipTextBefore(`${name}: ${check.detail}`), tone: check.state === "ok" ? "plain" : toneOfBefore(check.state) });
    }
  }
  return { kind: "server", host: "your-server", nodes, links: serverLinks.map((link) => ({ ...link })), chips, watched: nodes.filter((node) => node.state !== "unchecked" && node.state !== "off").length };
}

const seenAt = "2026-11-30T07:00:00.000Z";
const box = (name: string, extra: Partial<BeszelContainer> = {}): BeszelContainer => ({ name, health: "none", status: "Up 3 hours", cpu: 2, memoryMB: 100, image: "example/image:1", seenAt, ...extra });
const host = (extra: Partial<BeszelHost> = {}): BeszelHost => ({ name: "your-server", status: "up", cpu: 12.4, memoryPct: 40, diskPct: 22, load: [0.5, 0.4, 0.3], hottest: { sensor: "coretemp", celsius: 54.2 }, temperatures: [{ sensor: "coretemp", celsius: 54.2 }], uptimeSeconds: 3600, updates: null, agent: "0.21.2", seenAt, ...extra });
const read = (containers: BeszelContainer[], extra: Partial<BeszelRead> = {}): BeszelRead => ({ source: { state: "ok", why: null }, host: host(), containers, dropped: 0, stale: 0, ...extra });
const everything = serverNodes.filter((node) => node.container !== undefined).map((node) => box(`docker-${node.id}-1`));
const reports: (DoctorReport | null)[] = [
  null,
  report([]),
  report([{ name: "qBittorrent", state: "problem", detail: "Not answering.", next: "x" }, { name: "Jellyfin", state: "ok", detail: "Answering.", next: null }, { name: "Heartbeat", state: "warn", detail: "Late.", next: null }, { name: "Deal watcher", state: "off", detail: "Off.", next: null }], "problem", "1 problem: qBittorrent."),
  report([{ name: "Memory", state: "ok", detail: "2.1 of 6.6 GB available.", next: null }, { name: "Disk", state: "warn", detail: "40 of 230 GB free.", next: null }, { name: "Backups", state: "off", detail: "None.", next: null }], "warn", "1 thing to look at: Disk."),
  report([{ name: "Memory", state: "problem", detail: `Low\u0007 ${"x".repeat(200)}`, next: null }], "problem", "1 problem: Memory."),
];

test("with Beszel off the map is exactly what it was before container states", () => {
  for (const one of reports) assert.equal(JSON.stringify(serverMapPage(one)), JSON.stringify(serverMapBefore(one)));
  for (const one of reports) assert.equal(JSON.stringify(serverMapPage(one, undefined)), JSON.stringify(serverMapBefore(one)));
});

test("with Beszel read, each container node takes the worse of the hub's check and its container, and watched counts them", () => {
  const map = serverMapPage(reports[2], read([...everything.filter((one) => !["docker-jellyfin-1", "docker-radarr-1", "docker-kokoro-1", "docker-api-1", "docker-sonarr-1"].includes(one.name)), box("docker-jellyfin-1", { health: "unhealthy" }), box("docker-api-1", { health: "starting" }), box("docker-sonarr-1", { health: "healthy" })]));
  const state = (id: string) => map.nodes.find((node) => node.id === id)?.state;
  assert.equal(state("qbittorrent"), "problem", "the check's problem beats a running container");
  assert.equal(state("jellyfin"), "problem", "an unhealthy container beats the check's OK");
  assert.equal(state("radarr"), "problem", "always runs, isn't running");
  assert.equal(state("kokoro"), "off", "a profile's container that isn't running is off");
  assert.equal(state("api"), "warn", "answering, but Beszel says starting");
  assert.equal(state("caddy"), "ok");
  assert.equal(state("sonarr"), "ok");
  assert.equal(state("tailscale"), "unchecked");
  assert.equal(state("Healthchecks.io"), "warn");
  assert.equal(state("eBay"), "off");
  assert.equal(state("Spotify"), "unchecked");
  const counted = (nodes: MapNode[]) => nodes.filter((node) => node.state !== "unchecked" && node.state !== "off").length;
  assert.equal(map.watched, counted(map.nodes));
  assert.ok(map.watched > serverMapPage(reports[2]).watched);
  const all = serverMapPage(reports[1], read(everything));
  for (const node of all.nodes) assert.equal(node.state, serverNodes.find((spec) => spec.id === node.id)?.container === undefined ? (node.group === "outside" || node.id === "tailscale" ? "unchecked" : "ok") : "ok", node.id);
});

test("the CPU and heat chip comes after the summary, toned by how busy and hot", () => {
  const chips = (extra: Partial<BeszelHost>, one: DoctorReport | null = reports[3]): MapChip[] => serverMapPage(one, read(everything, { host: host(extra) })).chips;
  assert.deepEqual(chips({}), [
    { text: "1 thing to look at: Disk.", tone: "warn" },
    { text: "CPU 12% \u00b7 54\u00b0C", tone: "plain" },
    { text: "Memory: 2.1 of 6.6 GB available.", tone: "plain" },
    { text: "Disk: 40 of 230 GB free.", tone: "warn" },
  ]);
  const tone = (extra: Partial<BeszelHost>) => chips(extra)[1];
  assert.deepEqual(tone({ cpu: 89.4 }), { text: "CPU 89% \u00b7 54\u00b0C", tone: "plain" });
  assert.equal(tone({ cpu: 90 }).tone, "warn");
  assert.equal(tone({ hottest: { sensor: "cpu", celsius: 74.9 } }).tone, "plain");
  assert.equal(tone({ hottest: { sensor: "cpu", celsius: 75 } }).tone, "warn");
  assert.equal(tone({ hottest: { sensor: "cpu", celsius: 85 }, cpu: 95 }).tone, "warm");
  assert.deepEqual(tone({ hottest: null }), { text: "CPU 12%", tone: "plain" });
  assert.deepEqual(tone({ cpu: null }), { text: "54\u00b0C", tone: "plain" });
  assert.equal(chips({ cpu: null, hottest: null }).length, 3, "nothing to say, no chip");
  assert.deepEqual(chips({}, null).map((chip) => chip.text), ["Couldn't run the server check just now", "CPU 12% \u00b7 54\u00b0C"]);
  assert.ok(serverMapPage(reports[3], read(everything)).chips.length <= 6, "the wall takes at most 6 chips");
});

test("when Beszel can't be read the map says why, warm, and leaves the containers to the hub's own checks", () => {
  const failed = serverMapPage(reports[2], read([], { source: { state: "failed", why: "Beszel can't reach its agent just now" }, host: host({ status: "down" }) }));
  assert.deepEqual(failed.chips[1], { text: "Beszel couldn't be read: Beszel can't reach its agent just now", tone: "warm" });
  const before = serverMapBefore(reports[2]);
  assert.deepEqual(failed.nodes, before.nodes);
  assert.equal(failed.watched, before.watched);
  assert.deepEqual(serverMapPage(reports[2], null).chips[1], { text: "Beszel couldn't be read", tone: "warm" });
  const long = serverMapPage(reports[2], read([], { source: { state: "failed", why: "w".repeat(80) } }));
  assert.ok(long.chips[1].text.length <= 90 && long.chips[1].text.endsWith("\u2026"));
  const off: ServerMap = serverMapPage(reports[2], read(everything, { source: { state: "off", why: null } }));
  assert.equal(JSON.stringify(off), JSON.stringify(before));
  const states: MapState[] = off.nodes.map((node) => node.state);
  assert.ok(states.length > 0);
});
