import assert from "node:assert/strict";
import { test } from "node:test";
import type { BeszelContainer, BeszelRead } from "../beszel/types.js";
import type { KumaMonitor, KumaRead, MonitorState } from "../kuma/types.js";
import type { Status } from "../system/alerts.js";
import type { Check, DoctorReport } from "../system/doctor.js";
import { containerTiles, joinState } from "./container-states.js";
import { cut, healthGroups, healthPage, kumaCard, kumaOff, mostCardNote, mostCardValue, meanUptime, mostLine, mostOthers, shownElsewhere, type HealthCard, type HealthPage, type HealthTile, type Use } from "./health.js";
import { serverNodes, type MapState } from "./server-map.js";

function cutToday(text: string, most: number): string {
  const flat = text.replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ").replace(/\s+/g, " ").trim();
  return flat.length > most ? `${flat.slice(0, most - 1)}\u2026` : flat;
}

function pluralToday(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

function headlineOfToday(report: DoctorReport | null, tiles?: HealthTile[], vitals: MapState[] = []): { state: HealthPage["state"]; headline: string } {
  if (report === null) return { state: "unknown", headline: "Couldn't run the server check" };
  const tiled = new Set(serverNodes.filter((node) => tiles?.some((tile) => tile.id === node.id) && node.check !== undefined).map((node) => node.check));
  const counted = report.checks.filter((check) => !tiled.has(check.name));
  const states = [...counted.map((check) => check.state), ...(tiles ?? []).map((tile) => tile.state), ...vitals];
  const problems = states.filter((state) => state === "problem").length;
  const looks = states.filter((state) => state === "warn").length;
  if (problems > 0) return { state: "problem", headline: pluralToday(problems, "problem", "problems") };
  if (looks > 0) return { state: "warn", headline: pluralToday(looks, "thing to look at", "things to look at") };
  return { state: "ok", headline: "Everything's healthy" };
}

function cardFromToday(id: "heartbeat" | "backups", title: string, check: Check | undefined, ran: boolean, words: Record<Check["state"], string>): HealthCard {
  if (check === undefined) return { id, title, state: "unchecked", value: "Not checked", note: ran ? "The server check didn't include it" : "The server check couldn't be run" };
  return { id, title, state: check.state, value: words[check.state], note: cutToday(check.detail, 70) };
}

function vitalsOfToday(beszel: BeszelRead | null | undefined): Pick<HealthPage, "beszel" | "beszelWhy" | "cpu" | "heat" | "cpuState" | "heatState"> {
  if (beszel === undefined || (beszel !== null && beszel.source.state === "off")) return { beszel: "off", beszelWhy: null, cpu: null, heat: null, cpuState: "unchecked", heatState: "unchecked" };
  if (beszel === null || beszel.source.state === "failed") return { beszel: "failed", beszelWhy: beszel?.source.why ? cutToday(beszel.source.why, 80) : null, cpu: null, heat: null, cpuState: "unchecked", heatState: "unchecked" };
  const raw = beszel.host?.cpu ?? null;
  const cpu = raw === null || !Number.isFinite(raw) ? null : Math.min(100, Math.max(0, Math.round(raw)));
  const hottest = beszel.host?.hottest ?? null;
  const heat = hottest === null || !Number.isFinite(hottest.celsius) || hottest.celsius < -50 || hottest.celsius > 150 ? null : { sensor: cutToday(hottest.sensor, 40), celsius: hottest.celsius };
  return {
    beszel: "ok",
    beszelWhy: null,
    cpu,
    heat,
    cpuState: cpu === null ? "unchecked" : cpu >= 90 ? "warn" : "ok",
    heatState: heat === null ? "unchecked" : heat.celsius >= 85 ? "problem" : heat.celsius >= 75 ? "warn" : "ok",
  };
}

function healthPageToday(report: DoctorReport | null, status: Status | null, beszel?: BeszelRead | null): HealthPage {
  const checks = new Map((report?.checks ?? []).map((check) => [check.name, check]));
  const containers = containerTiles(beszel ?? null);
  const doctorTile = (id: string): HealthTile => {
    const spec = serverNodes.find((node) => node.id === id);
    const note = spec?.note ?? "";
    if (spec?.answering === true) return { id, state: "ok", line: "Answering", note };
    const check = spec?.check === undefined ? undefined : checks.get(spec.check);
    if (check === undefined) return { id, state: "unchecked", line: "Not checked", note };
    if (check.state === "off") return { id, state: "off", line: "Switched off", note };
    return { id, state: check.state, line: cutToday(check.detail, mostLine), note };
  };
  const tileOf = (id: string): HealthTile => {
    const doctor = doctorTile(id);
    const joined = joinState(doctor, containers.get(id), serverNodes.find((node) => node.id === id)?.answering === true);
    return { id, state: joined.state, line: joined.line, note: doctor.note };
  };
  const groups = healthGroups.map((group) => ({
    id: group.id,
    title: group.title,
    note: group.note,
    tiles: serverNodes.filter((node) => (group.from as readonly string[]).includes(node.group) && node.id !== "tailscale").map((node) => tileOf(node.id)),
  }));
  const cards: HealthCard[] = [
    { id: "kuma", title: "Uptime Kuma", state: "unchecked", value: "Not read by the hub", note: "Its own page, uptime.home, has every monitor" },
    cardFromToday("heartbeat", "Heartbeat", checks.get("Heartbeat"), report !== null, { ok: "Pinging", warn: "Waiting", problem: "Failed", off: "Switched off" }),
    cardFromToday("backups", "Backups", checks.get("Backups"), report !== null, { ok: "OK", warn: "Needs a look", problem: "Failed", off: "None yet" }),
  ];
  const others = (report?.checks ?? []).filter((check) => !shownElsewhere.includes(check.name)).slice(0, mostOthers).map((check) => ({ name: cutToday(check.name, 24), state: check.state }));
  const use = (total: number, available: number): Use | null => (Number.isFinite(total) && Number.isFinite(available) && total > 0 && available >= 0 && available <= total ? { used: total - available, total } : null);
  const vitals = vitalsOfToday(beszel);
  return {
    kind: "health",
    ...headlineOfToday(report, containers.size === 0 ? undefined : groups.flatMap((group) => group.tiles), [vitals.cpuState, vitals.heatState]),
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
    ...vitals,
  };
}

function report(checks: DoctorReport["checks"], state: DoctorReport["state"] = "ok"): DoctorReport {
  return { state, summary: "", checkedAt: "2026-11-30T07:00:00.000Z", checks };
}
const status: Status = { uptimeSeconds: 4 * 86400 + 3600, memoryTotalMB: 7800, memoryAvailableMB: 2600, diskTotalGB: 230, diskAvailableGB: 180 } as Status;
const fine = report([
  { name: "Disk", state: "ok", detail: "180 of 230 GB free.", next: null },
  { name: "Memory", state: "ok", detail: "2.5 of 7.6 GB available.", next: null },
  { name: "Backups", state: "ok", detail: "The last good backup was today at 03:10.", next: null },
  { name: "Heartbeat", state: "ok", detail: "The last ping to Healthchecks.io went today at 06:55.", next: null },
  { name: "qBittorrent", state: "ok", detail: "Answering, 2 downloads.", next: null },
  { name: "Jellyfin", state: "ok", detail: "Answering, 120 films.", next: null },
]);
const late = report([...fine.checks.filter((check) => check.name !== "Heartbeat"), { name: "Heartbeat", state: "warn", detail: "Late.", next: null }], "warn");
const down = report([...fine.checks.filter((check) => check.name !== "qBittorrent"), { name: "qBittorrent", state: "problem", detail: "Down.", next: "x" }], "problem");
const seenAt = "2026-11-30T07:00:00.000Z";
const box = (name: string, extra: Partial<BeszelContainer> = {}): BeszelContainer => ({ name, health: "none", status: "Up 3 hours", cpu: 2, memoryMB: 100, image: "example/image:1", seenAt, ...extra });
const beszel: BeszelRead = { source: { state: "ok", why: null }, host: null, containers: serverNodes.filter((node) => node.container !== undefined && node.id !== "radarr").map((node) => box(`docker-${node.id}-1`)), dropped: 0, stale: 0 };
const monitor = (id: number, name: string, state: MonitorState, uptime24: number | null = 0.998): KumaMonitor => ({ id, name, group: "Services", type: "http", state, pingMs: 40, uptime24, seenAt });
const kuma = (states: MonitorState[], extra: Partial<KumaRead> = {}): KumaRead => {
  const monitors = states.map((state, i) => monitor(i + 1, `Monitor ${i + 1}`, state));
  const count = (state: MonitorState) => monitors.filter((one) => one.state === state).length;
  return { source: { state: "ok", why: null }, title: "Home", monitors, up: count("up"), down: count("down"), pending: count("pending"), maintenance: count("maintenance"), unknown: count("unknown"), incident: null, dropped: 0, ...extra };
};
const ups = (count: number): MonitorState[] => Array.from({ length: count }, () => "up");
const fitsWall = (card: HealthCard) => card.title.length > 0 && card.title.length <= 30 && card.value.length > 0 && card.value.length <= 30 && card.note.length > 0 && card.note.length <= 80 && ["ok", "warn", "problem", "off", "unchecked"].includes(card.state);

test("with Kuma off or not wired in, the page is exactly today's, whatever else it shows", () => {
  for (const one of [fine, null, report([]), late, down]) for (const reading of [status, null]) for (const vitals of [undefined, null, beszel]) {
    const today = healthPageToday(one, reading, vitals);
    assert.deepEqual(healthPage(one, reading, vitals), today);
    assert.deepEqual(healthPage(one, reading, vitals, undefined), today);
    assert.deepEqual(healthPage(one, reading, vitals, kuma(["down"], { source: { state: "off", why: null } })), today, "a reader that says off is the same as none");
    assert.equal(JSON.stringify(healthPage(one, reading, vitals)), JSON.stringify(today));
  }
  assert.deepEqual(kumaCard(undefined), { id: "kuma", title: "Uptime Kuma", state: "unchecked", value: "Not read by the hub", note: "Its own page, uptime.home, has every monitor" });
  assert.deepEqual(kumaOff, kumaCard(undefined));
});

test("every monitor up is ok, with the mean 24-hour uptime, and maintenance counts as fine", () => {
  assert.deepEqual(kumaCard(kuma(ups(12))), { id: "kuma", title: "Uptime Kuma", state: "ok", value: "12 of 12 up", note: "24-hour uptime 99.8%" });
  const mixed = kuma(ups(3));
  mixed.monitors = [monitor(1, "A", "up", 1), monitor(2, "B", "up", 0.95), monitor(3, "C", "up", null), monitor(4, "D", "up", 7)];
  assert.equal(kumaCard(mixed).note, "24-hour uptime 97.5%", "the mean of the known uptimes only, to one decimal");
  assert.deepEqual(kumaCard({ ...mixed, monitors: mixed.monitors.map((one) => ({ ...one, uptime24: null })) }).note, "Every monitor is up");
  assert.deepEqual(kumaCard(kuma(["up", "maintenance", "up"])), { id: "kuma", title: "Uptime Kuma", state: "ok", value: "3 of 3 up", note: "1 in maintenance \u00b7 24-hour uptime 99.8%" });
  assert.equal(kumaCard({ ...kuma(["maintenance"]), monitors: [monitor(1, "A", "maintenance", null)] }).note, "1 in maintenance");
});

test("the mean 24-hour uptime leaves out monitors whose state is unknown, as Kuma says 0 for one with no beats", () => {
  assert.equal(meanUptime([monitor(1, "A", "up", 1), monitor(2, "B", "unknown", 0), monitor(3, "C", "down", 0.5)]), 0.75);
  assert.equal(meanUptime([monitor(1, "A", "unknown", 0)]), null);
  assert.equal(meanUptime([monitor(1, "A", "maintenance", 0.9), monitor(2, "B", "pending", 0.7)]), 0.8);
});

test("cut never splits an emoji's surrogate pair and stays within the limit the wall checks", () => {
  const name = "\u{1F680}".repeat(50);
  for (const most of [mostCardNote, mostCardValue, 24, 2, 3]) {
    const done = cut(name, most);
    assert.ok(done.length <= most, `${done.length} <= ${most}`);
    assert.ok(done.endsWith("\u2026"));
    assert.equal(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(done), false, "no lone surrogates");
  }
  assert.equal(cut("a" + "\u{1F600}".repeat(5), 4), "a\u{1F600}\u2026");
  assert.equal(cut("\u{1F600}\u{1F600}", 4), "\u{1F600}\u{1F600}");
  const long = kuma(["pending"]);
  long.monitors = [monitor(1, "\u{1F680}".repeat(45), "pending")];
  const note = kumaCard(long).note;
  assert.ok(note.length <= mostCardNote && note.endsWith("\u2026"));
  assert.equal(note, `${"\u{1F680}".repeat(39)}\u2026`);
});

test("pending or unknown monitors are something to look at, named in the note", () => {
  assert.deepEqual(kumaCard(kuma(["up", "pending", "up", "unknown"])), { id: "kuma", title: "Uptime Kuma", state: "warn", value: "2 of 4 up", note: "Monitor 2, Monitor 4" });
  assert.deepEqual(kumaCard(kuma(["unknown"])), { id: "kuma", title: "Uptime Kuma", state: "warn", value: "0 of 1 up", note: "Monitor 1" });
  assert.equal(kumaCard(kuma(["pending", "maintenance", "up"])).value, "2 of 3 up");
});

test("a monitor down is a problem, and its name beats the pending ones in the note", () => {
  assert.deepEqual(kumaCard(kuma(["up", "down", "pending", "up"])), { id: "kuma", title: "Uptime Kuma", state: "problem", value: "1 down of 4", note: "Monitor 2" });
  assert.deepEqual(kumaCard(kuma(["down", "down", "down"])), { id: "kuma", title: "Uptime Kuma", state: "problem", value: "3 down of 3", note: "Monitor 1, Monitor 2, Monitor 3" });
});

test("a pinned incident's title replaces the note, whatever the monitors say", () => {
  assert.deepEqual(kumaCard(kuma(ups(5), { incident: "Router swap tonight" })), { id: "kuma", title: "Uptime Kuma", state: "ok", value: "5 of 5 up", note: "Incident: Router swap tonight" });
  assert.equal(kumaCard(kuma(["down", "up"], { incident: "Router swap tonight" })).note, "Incident: Router swap tonight");
  assert.equal(kumaCard(kuma(["pending"], { incident: "Router swap tonight" })).note, "Incident: Router swap tonight");
  assert.equal(kumaCard(kuma(ups(2), { incident: " \u0007 " })).note, "24-hour uptime 99.8%", "an incident with no words left is no incident");
});

test("Kuma failing or not answering shows as not checked, with the why", () => {
  assert.deepEqual(kumaCard(kuma([], { source: { state: "failed", why: "Kuma has no status page called that" } })), { id: "kuma", title: "Uptime Kuma", state: "unchecked", value: "Couldn't read Kuma", note: "Kuma has no status page called that" });
  assert.deepEqual(kumaCard(kuma([], { source: { state: "failed", why: null } })), { id: "kuma", title: "Uptime Kuma", state: "unchecked", value: "Couldn't read Kuma", note: "The hub couldn't read Kuma's status page" });
  assert.deepEqual(kumaCard(null), { id: "kuma", title: "Uptime Kuma", state: "unchecked", value: "Couldn't read Kuma", note: "The hub couldn't read Kuma's status page" });
  assert.equal(kumaCard(kuma([], { source: { state: "failed", why: "w".repeat(200) } })).note.length, mostCardNote);
  assert.deepEqual(kumaCard(kuma([])), { id: "kuma", title: "Uptime Kuma", state: "unchecked", value: "No monitors", note: "Kuma's status page shows no monitors" });
});

test("every state of the card fits the wall's limits, with long names, many monitors and a long incident", () => {
  const long = (state: MonitorState) => Array.from({ length: 200 }, (_, i) => monitor(i + 1, `${"Monitor with a very long name ".repeat(3)}\u202e${i}`, i < 199 ? state : "up"));
  const reads: (KumaRead | null | undefined)[] = [undefined, null];
  for (const state of ["up", "maintenance", "pending", "unknown", "down"] as MonitorState[]) {
    reads.push({ ...kuma([]), monitors: long(state) });
    reads.push({ ...kuma([]), monitors: long(state), incident: "i".repeat(200) });
  }
  reads.push(kuma([], { source: { state: "failed", why: "x".repeat(300) } }), kuma([]));
  const states = new Set<MapState>();
  for (const read of reads) {
    const card = kumaCard(read);
    states.add(card.state);
    assert.ok(fitsWall(card), JSON.stringify(card));
    assert.ok(card.value.length <= mostCardValue && card.note.length <= mostCardNote);
    assert.ok(!/[\u0000-\u001f\u007f-\u009f]/.test(card.note));
    assert.ok(fitsWall(healthPage(fine, status, undefined, read).cards[0]));
  }
  assert.deepEqual([...states].sort(), ["ok", "problem", "unchecked", "warn"]);
  assert.equal(kumaCard({ ...kuma([]), monitors: long("down") }).value, "199 down of 200");
  assert.ok(kumaCard({ ...kuma([]), monitors: long("down") }).note.endsWith("\u2026"));
});

test("the headline counts the Kuma card once when Kuma is read and isn't fine", () => {
  const headline = (one: DoctorReport | null, read: KumaRead | null | undefined) => { const page = healthPage(one, status, undefined, read); return [page.state, page.headline]; };
  assert.deepEqual(headline(fine, kuma(ups(4))), ["ok", "Everything's healthy"]);
  assert.deepEqual(headline(fine, kuma(["up", "maintenance"])), ["ok", "Everything's healthy"]);
  assert.deepEqual(headline(fine, kuma(["down", "down", "up"])), ["problem", "1 problem"], "two monitors down are one card, one problem");
  assert.deepEqual(headline(fine, kuma(["pending", "unknown"])), ["warn", "1 thing to look at"]);
  assert.deepEqual(headline(down, kuma(["down"])), ["problem", "2 problems"]);
  assert.deepEqual(headline(late, kuma(["down"])), ["problem", "1 problem"]);
  assert.deepEqual(headline(late, kuma(["pending"])), ["warn", "2 things to look at"]);
  assert.deepEqual(headline(fine, kuma([], { source: { state: "failed", why: "x" } })), ["ok", "Everything's healthy"], "Kuma that can't be read is not checked, not a problem");
  assert.deepEqual(headline(fine, null), ["ok", "Everything's healthy"]);
  assert.deepEqual(headline(fine, kuma([])), ["ok", "Everything's healthy"]);
  assert.deepEqual(headline(null, kuma(["down"])), ["unknown", "Couldn't run the server check"]);
  const both = healthPage(fine, status, beszel, kuma(["pending"]));
  assert.deepEqual([both.state, both.headline], ["problem", "1 problem"], "radarr not running, and Kuma's pending card under it");
  assert.equal(healthPage(fine, status, beszel, kuma(["down"])).headline, "2 problems");
});

test("the page's other parts don't change when Kuma is read", () => {
  const plain = healthPage(fine, status);
  const read = healthPage(fine, status, undefined, kuma(["down"]));
  assert.deepEqual({ ...read, cards: read.cards.slice(1), state: plain.state, headline: plain.headline }, { ...plain, cards: plain.cards.slice(1) });
  assert.deepEqual(read.cards.map((card) => card.id), ["kuma", "heartbeat", "backups"]);
});
