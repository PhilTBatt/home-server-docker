import assert from "node:assert/strict";
import { test } from "node:test";
import type { BeszelRead } from "../../beszel/types.js";
import { restartApps } from "../../chores/restart.js";
import type { DevicesPage } from "../../devices/devices.js";
import type { NetworkPage } from "../../network/network.js";
import type { DoctorReport } from "../../system/doctor.js";
import type { Vitals } from "../../system/vitals.js";
import type { KumaRead } from "../../kuma/types.js";
import { growthPage } from "../../wall/growth.js";
import { appName, appNames, cityApps, downLine, whenShort, whenWords } from "../apps.js";
import { bigMost, kickMost, partMs, rowNameMost, rowValueMost, subMost } from "../parts.js";
import type { LookAsk, LookBody, LookPage } from "../types.js";
import { answersWords, codeBody, codeDays, heldPartMs, hoursWords, lookupSplit, mondayOf, namedDays, nightlyWords, rarePartMs, serverLook, serverLooks, shareWords, upFor, yearDays, type ServerParts } from "./server.js";

const now = new Date("2026-05-12T17:24:00Z");
const ask: LookAsk = { tab: null, guest: false, now, picked: null };
const always = cityApps.filter((app) => app.container === "always").map((app) => app.id);

function beszel(gone: string[] = [], sick: string[] = [], more: string[] = ["whisper", "jarvis"]): BeszelRead {
  return { source: { state: "ok", why: null }, host: { name: "h", status: "up", cpu: 22, memoryPct: 70, diskPct: 35, load: null, hottest: { sensor: "c", celsius: 58 }, temperatures: [], uptimeSeconds: 1, updates: null, agent: null, seenAt: now.toISOString(), swap: { totalMB: 4096, usedMB: 1331 } }, containers: [...always, ...more].filter((id) => !gone.includes(id)).map((name) => ({ name, health: sick.includes(name) ? "unhealthy" : "none", status: "Up", cpu: 4, memoryMB: name === "whisper" ? 1640 : name === "jarvis" ? 1100 : 100, image: "", seenAt: now.toISOString() })), dropped: 0, stale: 0 };
}

const failed: BeszelRead = { source: { state: "failed", why: "Beszel can't reach its agent just now" }, host: null, containers: [], dropped: 0, stale: 0 };

function report(...odd: DoctorReport["checks"]): DoctorReport {
  const usual: DoctorReport["checks"] = ["Disk", "Memory", "Wi-Fi"].map((name) => ({ name, state: "ok" as const, detail: "", next: null }));
  return { state: "ok", summary: "", checkedAt: "2026-05-12T17:20:00Z", checks: [...usual.filter((one) => !odd.some((other) => other.name === one.name)), { name: "Backups", state: "off" as const, detail: "Off on purpose", next: null }, ...odd].filter((one, i, all) => all.findIndex((other) => other.name === one.name) === i) };
}

type Known = { name: string; queries?: number | null; blocked?: number | null; named?: boolean; first?: string; shield?: boolean };
function network(list: Known[], more: Partial<NetworkPage["adguard"]> = {}): NetworkPage {
  return { kind: "network", guest: false, adguard: { state: "ok", why: null, queries: 45_840, blocked: 6_066, statsHours: 24, logCapped: false, ...more }, tailscale: { state: "off", why: null }, devices: list.map((one, i) => ({ name: one.name, addresses: [`192.0.2.${i + 1}`], adguard: one.shield !== false, tailscale: false, online: null, lastSeen: null, os: null, kind: "other", queries: one.queries ?? null, blocked: one.blocked ?? null, topBlocked: ["ads.example"] })) };
}
function devices(list: Known[], state: "ok" | "stale" = "ok"): DevicesPage {
  return { kind: "devices", guest: false, scout: { state, why: null, at: null, ping: "ok", pingWhy: null, answered: null, others: [] }, counts: { known: list.length, online: list.length, newToday: list.filter((one) => one.first !== undefined).length, named: 0 }, devices: list.map((one, i) => ({ id: String(i), name: one.name, named: one.named !== false, kind: "other", online: state === "ok" ? true : null, firstSeen: one.first ?? "2026-04-01T09:00:00Z", lastSeen: null, today: null, days: [], ip: `192.0.2.${i + 1}`, mac: "02:00:00:00:00:01", random: null })) };
}
const usual: Known[] = [{ name: "Laptop", queries: 14_000, blocked: 1_300 }, { name: "Lounge TV", queries: 8_500, blocked: 2_200 }, { name: "Printer", shield: false, first: "2026-05-12T09:00:00Z", named: false }];

const parts: ServerParts = {
  doctor: async () => report(),
  status: async () => ({ uptimeSeconds: 4 * 86_400 + 60, memoryTotalMB: 7_782, memoryAvailableMB: 2_150, diskTotalGB: 460, diskAvailableGB: 299 }),
  beszel: async () => beszel(["jellyfin", "qbittorrent"]),
  updates: async () => ({ source: { state: "ok", why: null }, checkedAt: now.toISOString(), total: 3, security: 2, reboot: false, stale: false }),
  restarts: { canRestart: () => true, setUp: () => true },
  since: () => "2026-05-12T16:52:00Z",
  answers: () => ({ state: "answering", ms: 120 }),
  memoryDay: async () => ({ yesterdayMB: 5_222, busiest: { usedMB: 6_000, at: "2026-05-12T17:00:00Z" } }),
  network: async () => network(usual),
  devices: async () => devices(usual),
  kinds: async () => [{ id: "streaming", name: "Streaming", count: 14_200 }, { id: "games", name: "Games", count: 5_200 }, { id: "rest", name: "The rest", count: 26_440 }],
  growth: async () => growthPage([], now),
  code: async () => ({ at: "2026-05-12T10:00:00Z", commits: 60, patches: 0, tests: null, days: [["2026-04-14", 10, 0], ["2026-05-09", 45, 0], ["2026-05-11", 60, 0]] }),
  nightly: () => ({ at: "04:00", day: "2026-05-12", fresh: true, state: "passed", endedAt: null, failed: [], timedOut: false, missed: null }),
  named: async () => [{ date: "2026-05-09", words: "The big one" }],
};

async function page(more: Partial<ServerParts> = {}, asked: Partial<LookAsk> = {}): Promise<LookPage> {
  const reader = serverLook({ ...parts, ...more });
  assert.ok(reader);
  return reader({ ...ask, ...asked });
}
const bodyOn = (from: LookPage, id: string): LookBody => {
  const body = from.tabs.find((tab) => tab.id === id)?.body;
  assert.ok(body, id);
  return body;
};
const rowsOn = (from: LookPage, id: string) => Object.fromEntries(bodyOn(from, id).rows);
type Drawn = { buildings: { id: string; state: string; tall: number | null; name: string | null }[]; bands: { name: string; share: number }[]; cells: { name: string; says: string; tone: string }[]; dials: { name: string }[]; devices: { name: string; sparks: number; shield: boolean }[]; more: number; top: [string, string][]; split?: { bands: { name: string; share: number }[] }; stages: { when: string; adds: string[] }[]; days: (number | null)[]; best: { at: number; when: string; says: string } | null; pulse: string | null };
const drawn = (from: LookPage, id: string) => bodyOn(from, id).draw as unknown as Drawn;

test("the six tabs come in order, with what's blocked opened from Network and never on the bar", async () => {
  const all = await page();
  assert.deepEqual(all.tabs.map((tab) => [tab.id, tab.of]), [["server", undefined], ["health", undefined], ["memory", undefined], ["network", undefined], ["blocked", "network"], ["growth", undefined], ["code", undefined]]);
  assert.equal((await page({}, { tab: "memory" })).opens, "memory");
});

test("every sentence fits the panel, with everything wrong at once and forty long names", async () => {
  const long = Array.from({ length: 40 }, (_, i) => ({ name: `Somebody’s really very long phone name ${i}`, queries: 9_000 - i, blocked: 3_000 - i, first: now.toISOString(), named: false }));
  const worst = await page({ beszel: async () => beszel(always, []), since: () => null, network: async () => network(long, { logCapped: true, statsHours: 2_160 }), devices: async () => devices(long), restarts: { canRestart: () => false, setUp: () => false }, doctor: async () => report({ name: "Wi-Fi", state: "warn", detail: "Wi-Fi reconnected 13 times in the last 24 hours.", next: null }, { name: "Disk", state: "problem", detail: "", next: null }, { name: "Heartbeat", state: "problem", detail: "", next: null }) });
  for (const { id, body } of [...worst.tabs, ...(await page()).tabs]) {
    assert.ok(body, id);
    for (const words of [body, ...(body.flip === undefined ? [] : [body.flip.words])]) {
      assert.ok(words.kick.length <= kickMost && words.big.length <= bigMost && words.sub.length <= subMost && words.big !== "", `${id}: ${words.big}`);
      assert.ok(!/…/.test(words.big + words.sub), `${id} was cut: ${words.big} ${words.sub}`);
      for (const [name, value] of words.rows) assert.ok(name.length <= rowNameMost && value.length <= rowValueMost, `${name}: ${value}`);
      assert.doesNotMatch(JSON.stringify([words.kick, words.big, words.sub, words.rows]), /undefined|NaN|null|\d+\.\d+\.\d+\.\d+/);
    }
  }
  assert.equal(drawn(worst, "network").devices.length, 8);
  assert.equal(drawn(worst, "network").more, 32);
});

test("the city is the hub's real twenty-one, as tall as their memory, red only where one's really stopped", async () => {
  const all = await page();
  const city = drawn(all, "server").buildings;
  assert.deepEqual(city.map((one) => one.id), cityApps.map((app) => app.id));
  assert.equal(city.length, 21);
  assert.deepEqual(city.filter((one) => one.name !== null).map((one) => [one.name, one.state, one.tall]), [["Jellyfin", "down", null], ["qBittorrent", "down", null]]);
  assert.equal(city.find((one) => one.id === "piper")?.state, "off", "Piper is meant to be off while Kokoro talks");
  assert.ok((city.find((one) => one.id === "whisper")?.tall ?? 0) > (city.find((one) => one.id === "sonarr")?.tall ?? 1));
  const body = bodyOn(all, "server");
  assert.deepEqual([body.big, body.sub, body.tone], ["2 down", "Jellyfin and qBittorrent stopped at 17:52.", "bad"]);
  assert.deepEqual(body.rows, [["Running", "14 of 16"], ["Up for", "4\u00a0days"], ["To fix it, say", "“restart them”"]]);
});

test("an app the doctor also can't reach still counts as down, one that's ill isn't, and nothing wrong says All up", async () => {
  const both = await page({ doctor: async () => report({ name: "Jellyfin", state: "problem", detail: "Jellyfin didn't answer.", next: null }) });
  assert.equal(bodyOn(both, "server").big, "2 down");
  const ill = bodyOn(await page({ beszel: async () => beszel(["kuma"], ["jellyfin"]) }), "server");
  assert.deepEqual([ill.big, ill.sub], ["1 down, 1 unwell", "Uptime Kuma stopped at 17:52. Jellyfin isn’t well."]);
  const fine = bodyOn(await page({ beszel: async () => beszel() }), "server");
  assert.deepEqual([fine.big, fine.tone, fine.rows[2]], ["All up", "watch", ["Memory", "5.5 of 7.6\u00a0GB"]]);
});

test("without Beszel nothing is ever called up: the city goes grey and says why", async () => {
  const off = await page({ beszel: undefined });
  assert.deepEqual([bodyOn(off, "server").big, bodyOn(off, "server").sub, bodyOn(off, "server").tone], ["Can’t see the apps", "The hub needs Beszel’s login to see the apps.", "stone"]);
  assert.equal(drawn(off, "server").buildings.filter((one) => one.state === "unknown").length, 19);
  assert.ok(bodyOn(off, "server").rows.every(([name]) => name !== "Running"));
  assert.deepEqual(drawn(off, "health").cells[0], { name: "Apps", says: "can’t see them", tone: "stone" });
  assert.deepEqual([bodyOn(off, "health").big, bodyOn(off, "health").tone, drawn(off, "health").pulse], ["Can’t see it all", "stone", null]);
  const reader = serverLook({ ...parts, beszel: (() => { let first = true; return async () => { const was = first; first = false; return was ? beszel() : failed; }; })() });
  assert.ok(reader);
  await reader({ ...ask, now: new Date("2026-05-12T17:05:00Z") });
  const lost = (await reader(ask)).tabs[0].body;
  assert.equal(lost?.state, "failed");
  assert.equal(lost?.sub, "Beszel can’t reach its agent just now. It last worked at 18:05. I’ll keep trying.");
  assert.equal(lost?.draw, null);
  const unreached = await page({ beszel: async () => ({ ...failed, source: { state: "failed", why: "couldn't reach Beszel" } }) });
  assert.equal(bodyOn(unreached, "server").sub, "Couldn’t reach Beszel. I’ll keep trying.");
});

test("he's only told to say restart when a runner that can do it has been seen", async () => {
  const fix = async (restarts: ServerParts["restarts"]) => bodyOn(await page({ restarts }), "server").rows[2];
  assert.deepEqual(await fix({ setUp: () => false, canRestart: () => false }), ["Restarting apps", "isn’t set up yet"]);
  assert.deepEqual(await fix({ setUp: () => true, canRestart: (down) => down?.length === 1 && down[0] === "jellyfin" }), ["To fix it, say", "“restart Jellyfin”"]);
  assert.deepEqual(await fix(undefined), ["Memory", "5.5 of 7.6\u00a0GB"]);
  assert.deepEqual(bodyOn(await page({ beszel: async () => beszel(["jellyfin"]) }), "server").rows[2], ["To fix it, say", "“restart it”"]);
});

test("when it stopped is said plainly, and never guessed", () => {
  const app = (id: string) => ({ id, name: appName(id), district: "media" as const, state: "down" as const, mb: null, cpu: null });
  const two = [app("jellyfin"), app("radarr")];
  assert.equal(downLine(two, () => null, now), "Jellyfin and Radarr aren’t running.");
  assert.equal(downLine(two, (id) => (id === "jellyfin" ? "2026-05-12T16:52:00Z" : null), now), "Jellyfin and Radarr aren’t running.");
  assert.equal(downLine(two, (id) => (id === "jellyfin" ? "2026-05-12T16:52:00Z" : "2026-05-11T08:10:00Z"), now), "Jellyfin stopped at 17:52, and Radarr yesterday at 09:10.");
  assert.equal(downLine([...two, app("kuma"), app("seerr")], () => null, now), "Jellyfin, Radarr and 2 more aren’t running.");
  assert.equal(whenWords("2026-05-08T08:10:00Z", now), "on Friday at 09:10");
  assert.equal(whenWords("2026-04-02T08:10:00Z", now), "on 2 April");
});

test("Health says only what was read: no dial, no cell and no row for what wasn't", async () => {
  const all = await page();
  assert.deepEqual(drawn(all, "health").dials.map((dial) => dial.name), ["Heat", "Memory", "Disk", "CPU"]);
  assert.deepEqual(drawn(all, "health").cells.map((cell) => [cell.name, cell.says]), [["Apps", "14 of 16"], ["Front door", "answering"], ["Internet", "answers, 0.1\u00a0s"], ["Wi\u2011Fi", "steady"], ["Updates", "3 waiting"], ["Backups", "none yet"]]);
  assert.deepEqual([bodyOn(all, "health").big, bodyOn(all, "health").sub], ["Needs a look", "Two apps aren’t running. The rest’s fine."]);
  assert.deepEqual(rowsOn(all, "health"), { Backups: "none yet", Updates: "3\u00a0waiting, 2 security", "Last checked": "18:20" });
  const less = await page({ beszel: undefined, status: async () => null, updates: undefined, answers: undefined });
  assert.deepEqual(drawn(less, "health").dials, []);
  assert.deepEqual(drawn(less, "health").cells.map((cell) => cell.name), ["Apps", "Front door", "Wi\u2011Fi", "Backups"]);
  assert.equal(bodyOn(less, "memory").state, "failed");
  const quiet = await page({ answers: () => ({ state: "idle", ms: null }), updates: async () => ({ source: { state: "failed", why: null }, checkedAt: null, total: null, security: null, reboot: null, stale: false }) });
  assert.deepEqual(drawn(quiet, "health").cells.filter((cell) => ["Internet", "Updates"].includes(cell.name)).map((cell) => [cell.says, cell.tone]), [["not asked lately", "stone"], ["couldn’t count", "stone"]]);
  const silent = await page({ answers: () => ({ state: "silent", ms: null }) });
  assert.deepEqual(drawn(silent, "health").cells.find((cell) => cell.name === "Internet"), { name: "Internet", says: "not answering", tone: "bad" });
  const none = await page({ doctor: async () => null });
  assert.deepEqual([bodyOn(none, "health").state, bodyOn(none, "health").draw], ["failed", null]);
  assert.equal(answersWords(40), "answers, 40\u00a0ms");
});

test("Health's Backups ring is grey when they're off on purpose, and red when one's expected and none has run", async () => {
  const cell = async (backupExpected: boolean) => { const all = await page({ backupExpected }); return [drawn(all, "health").cells.find((one) => one.name === "Backups"), rowsOn(all, "health").Backups]; };
  assert.deepEqual(await cell(false), [{ name: "Backups", says: "off on purpose", tone: "stone" }, "off on purpose"]);
  assert.deepEqual(await cell(true), [{ name: "Backups", says: "none yet", tone: "bad" }, "none yet"]);
});

test("Memory's bands add up to all of it, the biggest three by name", async () => {
  const all = await page({ beszel: async () => beszel() });
  assert.deepEqual([bodyOn(all, "memory").big, bodyOn(all, "memory").sub], ["5.5 of 7.6\u00a0GB", "Whisper is the hungry one."]);
  const bands = drawn(all, "memory").bands;
  assert.deepEqual(bands.map((band) => band.name), ["Whisper", "Jarvis", "AdGuard", "Media", "The rest", "Free"]);
  assert.ok(Math.abs(bands.reduce((sum, band) => sum + band.share, 0) - 1) < 1e-9);
  assert.deepEqual(rowsOn(all, "memory"), { Yesterday: "about 5.1\u00a0GB", Busiest: "about 18:00", Swap: "1.3 of 4\u00a0GB" });
  const off = await page({ beszel: undefined, memoryDay: undefined });
  assert.deepEqual(drawn(off, "memory").bands.map((band) => band.name), ["In use", "Free"]);
  assert.deepEqual(bodyOn(off, "memory").rows, []);
});

test("Network counts who's here now, says who's behind the shield, and its other side is what's blocked", async () => {
  const all = await page();
  const body = bodyOn(all, "network");
  assert.deepEqual([body.big, body.sub], ["3 devices", "Two of them use the shield. More sparks, more blocked."]);
  assert.deepEqual(drawn(all, "network").devices.map((one) => [one.name, one.sparks, one.shield]), [["Laptop", 0.37, true], ["Lounge TV", 0.63, true], ["Printer", 0, false]]);
  assert.deepEqual(drawn(all, "network").top, [["Lounge TV", "2,200 blocked"], ["Laptop", "1,300"]]);
  assert.deepEqual(body.flip, { on: "What’s blocked?", off: "Back to the devices", words: { kick: "In the last 24 hours", big: "6,066", sub: "Blocked. About one in eight. The rest is anything I can’t put a kind to.", rows: [["Looked up", "45,840"], ["Most from", "Lounge TV"], ["New today", "1, not named yet"]] } });
  assert.deepEqual(bodyOn(all, "blocked"), body);
  assert.doesNotMatch(JSON.stringify(all), /ads\.example|192\.0\.2|02:00:00/, "no domain and no address ever leaves the hub");
});

test("an old look at the Wi-Fi counts nobody as here, and a shield that's off or silent has no other side", async () => {
  const stale = await page({ devices: async () => devices(usual, "stale") });
  assert.deepEqual([bodyOn(stale, "network").big, drawn(stale, "network").devices], ["Can’t see who’s here", []]);
  const off = await page({ network: undefined });
  assert.equal(bodyOn(off, "network").sub, "The shield isn’t connected.");
  const silent = await page({ network: async () => network(usual, { state: "failed", queries: null, blocked: null }) });
  assert.equal(bodyOn(silent, "network").sub, "The shield didn’t answer.");
  for (const one of [off, silent]) {
    assert.equal(bodyOn(one, "network").flip, undefined);
    assert.ok(one.tabs.every((tab) => tab.id !== "blocked"));
  }
  assert.ok((await page({ network: undefined, devices: undefined })).tabs.every((tab) => tab.id !== "network"));
});

test("with no scout's file and nothing it ever saw, the shield's own list is shown, or no Network tab without one; once it has seen something, a failed look says so", async () => {
  const failed = (list: Known[]): DevicesPage => ({ ...devices(list), scout: { ...devices([]).scout, state: "failed", why: "The hub hasn't read the scout's file yet" } });
  const never = await page({ devices: async () => failed([]) });
  const without = await page({ devices: undefined });
  assert.deepEqual(bodyOn(never, "network"), bodyOn(without, "network"));
  assert.notEqual(bodyOn(never, "network").big, "Can’t see who’s here");
  assert.ok((await page({ network: undefined, devices: async () => failed([]) })).tabs.every((tab) => tab.id !== "network"));
  assert.equal(bodyOn(await page({ devices: async () => failed(usual) }), "network").big, "Can’t see who’s here");
});

test("the split never counts a lookup twice, and a week's total isn't mixed with a day's", async () => {
  const split = lookupSplit(1_000, 100, [{ id: "phones", name: "Phones and updates", count: 300 }, { id: "rest", name: "The rest", count: 700 }]);
  assert.deepEqual(split.bands.map((band) => [band.name, band.says]), [["Phones, updates", "300"], ["The rest", "600"], ["Blocked", "100"]]);
  assert.deepEqual(lookupSplit(1_000, 300, [{ id: "work", name: "Work", count: 900 }]).bands.map((band) => band.name), ["Let through", "Blocked"], "kinds that can't fit aren't drawn");
  assert.ok(lookupSplit(0, 0, null).bands.every((band) => band.share === 0));
  const week = bodyOn(await page({ network: async () => network(usual, { statsHours: 168, logCapped: true }) }), "network");
  assert.equal(week.flip?.words.kick, "In the last 7 days");
  assert.equal(week.flip?.words.rows[1][0], "Most, last 24 h");
  assert.deepEqual([shareWords(0, 10), shareWords(6, 10), shareWords(1, 40)], ["Nothing blocked.", "Blocked. More than half.", "Blocked. About 3 in a hundred."]);
});

test("How it was built has the real stages in order and ends on what's there now", async () => {
  const all = await page();
  assert.deepEqual([bodyOn(all, "growth").kick, bodyOn(all, "growth").big], ["August to now", "21 buildings"]);
  assert.deepEqual(rowsOn(all, "growth"), { First: "AdGuard and Homepage", "Biggest jump": "the media district", Latest: "the voice quarter" });
  const { stages, buildings } = drawn(all, "growth");
  assert.deepEqual(stages.map((stage) => stage.when), ["25 Aug", "7 Sep", "21 Sep", "14 Nov", "21 Nov", "Now"]);
  assert.deepEqual(stages.flatMap((stage) => stage.adds).sort(), buildings.map((one) => one.id).sort());
});

test("The code has a tower for each day of the last sixteen weeks, a flat plot where there's nothing, and none where it isn't known", async () => {
  const all = await page();
  const { days, best } = drawn(all, "code");
  assert.equal(days.length, 112);
  assert.deepEqual([days[111 - 5], days[111 - 6], days[111 - 4]], [0, 15, null], "today is Tuesday, so the week's other days aren't there yet");
  assert.equal(days.indexOf(10), 78);
  assert.equal(days[77], null, "before the first day there's nothing to say");
  assert.deepEqual([best?.when, best?.says, days[best?.at ?? 0]], ["9 May", "The big one", 35]);
  assert.deepEqual(rowsOn(all, "code"), { "Best day": "9 May", "This week": "15", Tests: "passed last night" });
  assert.deepEqual([bodyOn(all, "code").big, bodyOn(all, "code").sub], ["60 changes", "Four weeks. Every tower is a day."]);
  const plain = await page({ named: async () => [] });
  assert.equal(drawn(plain, "code").best?.says, "35\u00a0changes", "a day nobody named has only its count");
});

test("old counts say how old they are, and with none at all GitHub's own year stands in, or the tab goes", async () => {
  const old = await page({}, { now: new Date("2026-05-20T17:24:00Z") });
  assert.match(bodyOn(old, "code").sub, /As of 12 May\.$/);
  assert.equal(rowsOn(old, "code")["This week"], undefined);
  const year = { weeks: [{ start: "2026-05-03", total: 5, days: [0, 0, 0, 0, 0, 0, 5] }, { start: "2026-05-10", total: 2, days: [0, 2, 0, 9, 0, 0, 0] }], total: 7, longestRunDays: 1, repos: 3, notReady: 0 };
  const theirs = await page({ code: async () => null, github: () => year });
  assert.deepEqual([bodyOn(theirs, "code").kick, bodyOn(theirs, "code").big], ["Your GitHub", "7 changes"]);
  assert.equal(yearDays(year, now)?.days.has("2026-05-13"), false, "a day that hasn't come has nothing in it");
  assert.ok((await page({ code: async () => null, github: () => null })).tabs.every((tab) => tab.id !== "code"));
  assert.equal(codeDays({ at: "2026-05-12T10:00:00Z", commits: 3, patches: 0, tests: null, days: [["2026-05-10", 3, 0], ["2026-05-11", 3, 1]] }).days.size, 1);
  assert.equal(mondayOf("2026-05-17"), "2026-05-11");
});

test("the tests' row says what the nightly run really did", () => {
  const view = { at: "04:00", day: "2026-05-12", fresh: true, state: "passed" as const, endedAt: null, failed: [], timedOut: false, missed: null };
  assert.equal(nightlyWords(view), "passed last night");
  assert.equal(nightlyWords({ ...view, state: "failed" }), "failed last night");
  assert.equal(nightlyWords({ ...view, fresh: false }), "not run last night");
  assert.equal(nightlyWords({ ...view, state: "missed" }), "not run last night");
  assert.equal(nightlyWords(null), null);
});

test("a guest gets one plain city: nothing's read, nothing's named, nothing's down", async () => {
  let asked = 0;
  const count = <T>(value: T) => async () => { asked += 1; return value; };
  const shown = await page({ doctor: count(report()), beszel: count(beszel(always)), network: count(network(usual)), devices: count(devices(usual)), code: count(null) }, { guest: true });
  assert.equal(asked, 0);
  assert.deepEqual(shown.tabs.map((tab) => tab.id), ["server"]);
  const body = bodyOn(shown, "server");
  assert.deepEqual([body.big, body.rows], ["21 buildings", []]);
  assert.ok(drawn(shown, "server").buildings.every((one) => one.state === "up" && one.name === null && one.tall === null));
});

test("one part that never answers blanks its own tab and leaves the rest", async () => {
  const some = await page({ doctor: async () => { throw new Error("no"); }, network: async () => { throw new Error("no"); }, growth: async () => { throw new Error("no"); } });
  assert.deepEqual(some.tabs.map((tab) => [tab.id, tab.body?.state]), [["server", "ok"], ["health", "failed"], ["memory", "ok"], ["network", "ok"], ["growth", "failed"], ["code", "ok"]]);
  assert.equal(serverLook({}), undefined);
});

test("the names on the city match the ones he restarts by, and every building has one", () => {
  for (const app of cityApps) assert.ok(appNames[app.id], app.id);
  for (const app of restartApps) assert.equal(appName(app.service), app.name);
  assert.deepEqual([upFor(90), upFor(4 * 3600), upFor(null)], ["1\u00a0minute", "4\u00a0hours", null]);
  assert.deepEqual(namedDays([{ file: "0020-jarvis-speaks-through-kokoro-in-its-own-container", number: "0020", date: "2026-11-15", title: "x" }]).filter((one) => one.date === "2026-11-15"), [{ date: "2026-11-15", words: "His voice" }]);
});

test("Beszel answering with every app's row gone old is can't see the apps, never a count of them down", async () => {
  const quiet: BeszelRead = { ...beszel(), containers: [], stale: 16 };
  const body = bodyOn(await page({ beszel: async () => quiet }), "server");
  assert.deepEqual([body.state, body.big, body.tone], ["failed", "Can’t see the apps", "stone"]);
  assert.match(body.sub, /^Beszel’s agent has gone quiet\./);
  assert.doesNotMatch(JSON.stringify(body), /\bdown\b|stopped/);
  const some: BeszelRead = { ...beszel(["jellyfin"]), stale: 1 };
  assert.equal(bodyOn(await page({ beszel: async () => some }), "server").big, "1 down", "one old row among fresh ones is still a stop");
});

const kuma = (state: "up" | "down" | "pending"): KumaRead => ({ source: { state: "ok", why: null }, title: "x", incident: null, monitors: [{ id: 1, name: "Films", group: null, state, uptime24: 0.99, checkedAt: now.toISOString() }] }) as unknown as KumaRead;
const warm = (celsius: number, cpu = 22): BeszelRead => { const read = beszel(); return { ...read, host: read.host === null ? null : { ...read.host, cpu, hottest: { sensor: "c", celsius } } }; };
const starting = (id: string): BeszelRead => { const read = beszel(); return { ...read, containers: read.containers.map((one) => (one.name === id ? { ...one, health: "starting" as const } : one)) }; };

test("whatever turns Health amber or red is named, so it never says nothing needs him beside something that does", async () => {
  const said = async (more: Partial<ServerParts>) => { const body = bodyOn(await page({ beszel: async () => beszel(), ...more }), "health"); return [body.big, body.sub]; };
  assert.deepEqual(await said({}), ["All fine", "Nothing needs you."]);
  assert.deepEqual(await said({ beszel: async () => warm(86) }), ["Needs a look", "The heat needs a look."]);
  assert.deepEqual(await said({ beszel: async () => warm(78, 97) }), ["Mostly fine", "The heat and the processor need a look."]);
  assert.deepEqual(await said({ kuma: async () => kuma("down") }), ["Needs a look", "Uptime Kuma needs a look."]);
  assert.deepEqual(await said({ beszel: async () => warm(78), kuma: async () => kuma("pending") }), ["Mostly fine", "The heat and Uptime Kuma need a look."]);
  assert.deepEqual(await said({ beszel: async () => starting("jellyfin") }), ["Mostly fine", "Jellyfin is still starting. The rest’s fine."]);
  const silent = await page({ beszel: async () => beszel(), answers: () => ({ state: "silent", ms: null }) });
  assert.deepEqual([bodyOn(silent, "health").big, bodyOn(silent, "health").sub, bodyOn(silent, "health").tone], ["Needs a look", "The internet needs a look.", "bad"]);
  const two = await said({ doctor: async () => report({ name: "Heartbeat", state: "warn", detail: "", next: null }, { name: "Phone alerts", state: "problem", detail: "", next: null }) });
  assert.equal(two[1], "Phone alerts and the heartbeat need a look.", "the worse one first, and no capital in the middle");
});

test("a test restore that failed shows on Health too, as Security says it does", async () => {
  const drill = (result: "pass" | "fail") => async () => ({ source: { state: "ok" as const, why: null }, checkedAt: now.toISOString(), result, bytes: null, step: null, stale: false });
  const fine = report();
  const good = { doctor: async () => ({ ...fine, checks: fine.checks.map((check) => (check.name === "Backups" ? { ...check, state: "ok" as const } : check)) }), beszel: async () => beszel() };
  const failed = await page({ ...good, drill: drill("fail") });
  assert.deepEqual([bodyOn(failed, "health").big, bodyOn(failed, "health").sub, rowsOn(failed, "health").Backups], ["Mostly fine", "Backups need a look.", "need a look"]);
  const passed = await page({ ...good, drill: drill("pass") });
  assert.deepEqual([bodyOn(passed, "health").big, rowsOn(passed, "health").Backups], ["All fine", "fine"]);
});

test("How it was built says which year once it's nearly a year ago", async () => {
  const later = new Date("2027-09-02T12:00:00Z");
  assert.equal(bodyOn(await page({ growth: async () => growthPage([], later) }), "growth").kick, "August 2026 to now");
});

test("an old count of updates says when it's from, in full, and never as if it were now", async () => {
  const counted = async (total: number, hours: number) => {
    const all = await page({ updates: async () => ({ source: { state: "ok", why: null }, checkedAt: new Date(now.getTime() - hours * 3_600_000).toISOString(), total, security: 0, reboot: false, stale: true }) });
    const { says, tone } = drawn(all, "health").cells.find((cell) => cell.name === "Updates") ?? {};
    return [rowsOn(all, "health").Updates, says, tone];
  };
  assert.deepEqual(await counted(0, 5), ["none waiting, at 13:24", "none at 13:24", "stone"]);
  assert.deepEqual(await counted(0, 26), ["none waiting, yesterday", "none yesterday", "stone"]);
  assert.deepEqual(await counted(12, 120), ["12\u00a0waiting, on Thursday", "12 on Thursday", "stone"]);
  assert.deepEqual(await counted(100_000, 240 * 24), ["100,000\u00a0waiting, on 14 Sep", "100,000 on 14 Sep", "stone"]);
});

test("the names beside the ring are who was blocked most of everyone here, and the other side calls it the same", async () => {
  const list: Known[] = Array.from({ length: 12 }, (_, i) => ({ name: `Thing ${i}`, queries: 1_000 - i * 10, blocked: i === 10 ? 900 : 5 }));
  const network12 = network(list.map((one, i) => (i === 10 ? { ...one, name: "tv-made-up" } : one)));
  const body = bodyOn(await page({ network: async () => network12, devices: async () => devices(list) }), "network");
  assert.deepEqual((body.draw as unknown as Drawn).top[0], ["Thing 10", "900 blocked"]);
  assert.deepEqual(body.flip?.words.rows[1], ["Most from", "Thing 10"]);
  assert.ok((body.draw as unknown as Drawn).devices.every((one) => one.name !== "Thing 10"), "it asks for too little to be one of the eight");
  const nameless = bodyOn(await page({ devices: async () => devices(usual.map((one) => ({ ...one, name: "Unnamed device" }))) }), "network");
  assert.ok((nameless.draw as unknown as Drawn).devices.every((one) => one.name === "Unnamed"), "short enough that it isn't cut");
  assert.deepEqual([nameless.flip?.words.rows[1], hoursWords(1), hoursWords(24)], [["Most from", "an unnamed device"], "In the last hour", "In the last 24 hours"]);
});

test("yesterday is the day before on the calendar, also in the hour after the clocks have changed", () => {
  const after = new Date("2027-03-28T23:30:00Z");
  assert.deepEqual([whenWords("2027-03-27T23:45:00Z", after), whenWords("2027-03-28T20:00:00Z", after)], ["on Saturday at 23:45", "yesterday at 21:00"]);
  const back = new Date("2026-10-25T23:30:00Z");
  assert.deepEqual([whenWords("2026-10-24T17:30:00Z", back), whenShort("2026-10-24T17:30:00Z", back), whenShort("2026-10-25T00:30:00Z", back)], ["yesterday at 18:30", "yesterday", "at 01:30"]);
});

test("a best day too long ago to be drawn isn't called the same as the one that's lit, and a very old count has its year", async () => {
  const days: [string, number, number][] = [["2025-09-01", 90, 0], ["2026-05-09", 120, 0]];
  const mine = await page({ code: async () => ({ at: "2026-05-12T10:00:00Z", commits: 120, patches: 0, tests: null, days }) });
  assert.deepEqual([drawn(mine, "code").best?.when, bodyOn(mine, "code").rows[0]], ["9 May", ["Best day ever", "1 September"]]);
  const ages = await page({ code: async () => ({ at: "2026-05-12T10:00:00Z", commits: 100, patches: 0, tests: null, days: [["2025-05-20", 90, 0], ["2026-05-09", 100, 0]] }) });
  assert.deepEqual(bodyOn(ages, "code").rows[0], ["Best day ever", "20 May 2025"]);
  const equal = await page({ code: async () => ({ at: "2026-05-12T10:00:00Z", commits: 180, patches: 0, tests: null, days: [["2025-09-01", 90, 0], ["2026-05-09", 180, 0]] }) });
  assert.deepEqual(bodyOn(equal, "code").rows[0], ["Best day", "9 May"], "two as good as each other: it's the one that's lit");
  const old = await page({ code: async () => ({ at: "2025-06-01T10:00:00Z", commits: 9, patches: 0, tests: null, days: [["2025-06-01", 9, 0]] }) });
  assert.match(bodyOn(old, "code").sub, /As of 1 June 2025\.$/);
});

test("tests that stopped part-way, or whose result was lost, aren't said not to have run", () => {
  const view = { at: "04:00", day: "2026-05-12", fresh: true, state: "missed" as const, endedAt: null, failed: [], timedOut: false, missed: "stopped" as const };
  assert.equal(nightlyWords(view), "didn’t finish last night");
  assert.equal(nightlyWords({ ...view, missed: "lost" }), "no result last night");
  assert.equal(nightlyWords({ ...view, fresh: false }), "not run last night");
});

test("a district's leftover memory is more of it when one of the three above is from there too", async () => {
  const read = beszel([], [], ["whisper", "jarvis", "kokoro", "ears"]);
  const his = await page({ beszel: async () => ({ ...read, containers: read.containers.map((one) => ({ ...one, memoryMB: ["whisper", "jarvis", "kokoro", "ears"].includes(one.name) ? 900 : 5 })) }) });
  assert.deepEqual(drawn(his, "memory").bands.slice(3, 4).map((band) => band.name), ["More of Jarvis’s"]);
});

test("the code's towers don't have a month's name before the month has begun", () => {
  const named = (to: string) => (codeBody({ total: 9, days: new Map([[to, 9]]), from: "2025-01-01", to, mine: true }, [], null, new Date(`${to}T10:00:00Z`)).draw as unknown as { months: [number, string][] }).months;
  assert.deepEqual([named("2026-04-30").at(-1), named("2026-05-01").at(-1)], [[11, "Apr"], [15, "May"]]);
});

test("Home is told exactly the names Health gives, and nothing when the server check couldn't be read", async () => {
  const parts = (more: Partial<ServerParts> = {}): ServerParts => ({ doctor: async () => report(), beszel: async () => beszel(), ...more });
  const names = async (more: Partial<ServerParts>) => serverLooks(parts(more))?.();
  assert.deepEqual(await names({}), []);
  assert.deepEqual([await names({ beszel: async () => warm(78, 97) }), await names({ kuma: async () => kuma("down") })], [["The heat", "the processor"], ["Uptime Kuma"]]);
  assert.deepEqual([await names({ beszel: async () => warm(86) }), await names({ answers: () => ({ state: "silent", ms: null }) })], [["The heat"], ["The internet"]]);
  assert.deepEqual(await names({ doctor: async () => report({ name: "Train times", state: "warn", detail: "", next: null }) }), [], "Home has the trains themselves");
  assert.equal(await names({ doctor: async () => { throw new Error("no"); } }), null);
  assert.equal(serverLooks({}), undefined);
});

const measured = [{ id: "whisper", name: "Whisper", mb: 1640 }, { id: "openscad", name: "openscad", mb: 1200 }, { id: "jarvis", name: "Jarvis", mb: 1100 }, { id: "jellyfin", name: "Jellyfin", mb: 300 }, { id: "stray", name: "stray", mb: 400 }];

test("with no Beszel, Memory is split by what the server measured, and the city and Health are as they were", async () => {
  let asked = 0;
  const memoryUse = async () => (asked++, { apps: measured, measuring: true });
  for (const read of [undefined, async () => failed]) {
    const all = await page({ beszel: read, memoryUse });
    const bands = drawn(all, "memory").bands;
    assert.deepEqual(bands.map((band) => band.name), ["Whisper", "openscad", "Jarvis", "Media", "The rest", "Free"], "one the hub doesn't know is named when it's big, and in the rest when it's small");
    assert.ok(Math.abs(bands.reduce((sum, band) => sum + band.share, 0) - 1) < 1e-9);
    assert.equal(bodyOn(all, "memory").sub, "Whisper is the hungry one.");
    const before = await page({ beszel: read });
    for (const id of ["server", "health"]) assert.deepEqual(bodyOn(all, id), bodyOn(before, id), id);
  }
  assert.equal(asked, 2);
  assert.equal(bodyOn(await page({ memoryUse }), "memory").sub, "Whisper is the hungry one.");
  await page({ beszel: undefined, memoryUse }, { guest: true });
  assert.equal(asked, 2, "nothing is measured while Beszel answers, or for guests");
});

test("Memory draws no split when what was measured comes to more than is in use, and says so when nothing was", async () => {
  const over = await page({ beszel: undefined, memoryUse: async () => ({ apps: [{ id: "jarvis", name: "Jarvis", mb: 5_700 }], measuring: false }) });
  assert.deepEqual(drawn(over, "memory").bands.map((band) => band.name), ["In use", "Free"]);
  for (const [measuring, says] of [[true, "Finding out what’s using it."], [false, "The hub couldn’t see what’s using it just now."]] as const) {
    const none = await page({ beszel: undefined, memoryUse: async () => ({ apps: null, measuring }) });
    assert.equal(bodyOn(none, "memory").sub, says);
    assert.ok(says.length <= subMost);
  }
  assert.equal(bodyOn(await page({ beszel: undefined }), "memory").sub, "The hub needs Beszel’s login to see what’s using it.");
});

const turn = () => new Promise<void>((done) => setImmediate(done));
const turns = async (count = 4) => {
  for (let n = 0; n < count; n++) await turn();
};
const soonest = async (asked: Promise<LookPage>): Promise<LookPage | "waiting"> => Promise.race([asked, turns().then(() => "waiting" as const)]);
const later = (ms: number) => new Date(now.getTime() + ms);
const restored = (result: "pass" | "fail") => ({ source: { state: "ok" as const, why: null }, checkedAt: now.toISOString(), result, bytes: null, step: null, stale: false });
const backedUp = (): DoctorReport => { const fine = report(); return { ...fine, checks: fine.checks.map((check) => (check.name === "Backups" ? { ...check, state: "ok" as const } : check)) }; };
type Slow = { [K in "doctor" | "beszel" | "kuma" | "memoryDay" | "network" | "kinds" | "drill"]: { first: Awaited<ReturnType<NonNullable<ServerParts[K]>>>; next: Awaited<ReturnType<NonNullable<ServerParts[K]>>> } };
const slowParts: Slow = {
  doctor: { first: backedUp(), next: report({ name: "Disk", state: "problem", detail: "", next: null }) },
  beszel: { first: beszel(), next: warm(86) },
  kuma: { first: kuma("up"), next: kuma("down") },
  memoryDay: { first: { yesterdayMB: 5_222, busiest: { usedMB: 6_000, at: "2026-05-12T17:00:00Z" } }, next: { yesterdayMB: 3_111, busiest: { usedMB: 7_000, at: "2026-05-12T16:00:00Z" } } },
  network: { first: network(usual), next: network([{ name: "Laptop", queries: 100, blocked: 90 }], { queries: 100, blocked: 90 }) },
  kinds: { first: [{ id: "streaming", name: "Streaming", count: 14_200 }, { id: "rest", name: "The rest", count: 31_640 }], next: [{ id: "games", name: "Games", count: 40_000 }, { id: "rest", name: "The rest", count: 5_840 }] },
  drill: { first: restored("pass"), next: restored("fail") },
};
const steady: Partial<ServerParts> = { doctor: async () => backedUp(), beszel: async () => beszel(), kuma: async () => kuma("up"), drill: async () => restored("pass") };
function handed<T>(first: T) {
  let wanted = 0;
  let quick: T | undefined = first;
  let give: (value: T) => void = () => undefined;
  const read = async (): Promise<T> => {
    wanted += 1;
    if (quick !== undefined) return quick;
    return new Promise<T>((resolve) => (give = resolve));
  };
  return { read, wanted: () => wanted, slow: () => void (quick = undefined), quick: (value: T) => void (quick = value), give: (value: T) => give(value) };
}

test("a part that answered in the last minute and a half doesn't hold the page up: what it said last is shown at once, and what it says this time the time after", async () => {
  for (const id of Object.keys(slowParts) as (keyof Slow)[]) {
    const { first, next } = slowParts[id];
    const part = handed<unknown>(first);
    const reader = serverLook({ ...parts, ...steady, [id]: part.read });
    assert.ok(reader);
    const fresh = async (value: unknown) => (await page({ ...steady, [id]: async () => value })).tabs;
    const before = await reader(ask);
    assert.deepEqual(before.tabs, await fresh(first), id);
    assert.notDeepEqual(await fresh(next), before.tabs, `${id}: the two answers look different`);
    part.slow();
    const held = await soonest(reader(ask));
    assert.notEqual(held, "waiting", `${id} was waited for`);
    assert.deepEqual((held as LookPage).tabs, before.tabs, id);
    assert.equal(part.wanted(), 2, `${id} is still asked`);
    part.give(next);
    await turns();
    const after = await soonest(reader(ask));
    assert.notEqual(after, "waiting", `${id} was waited for the time after`);
    assert.deepEqual((after as LookPage).tabs, await fresh(next), `${id} shows what came in meanwhile`);
    part.give(next);
    part.quick(first);
    assert.deepEqual((await reader(ask)).tabs, before.tabs, `${id}: an answer that comes straight away is the one shown`);
  }
  assert.equal(heldPartMs, 90_000);
});

test("a part with nothing to show from before is waited for: on the first ask, after an answer of nothing, once what it said is a minute and a half old, and when the clock's gone back", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const sub = (from: LookPage) => bodyOn(from, "health").sub;
  const never = handed(report());
  never.slow();
  const first = serverLook({ ...parts, ...steady, doctor: never.read });
  assert.ok(first);
  const opening = first(ask);
  assert.equal(await soonest(opening), "waiting", "nothing held on the first ask");
  never.give(report({ name: "Disk", state: "problem", detail: "", next: null }));
  assert.equal(sub(await opening), "The disk needs a look.");

  const nothing = handed<DoctorReport | null>(null);
  const second = serverLook({ ...parts, ...steady, doctor: nothing.read });
  assert.ok(second);
  assert.equal(bodyOn(await second(ask), "health").state, "failed");
  nothing.slow();
  const again = second(ask);
  assert.equal(await soonest(again), "waiting", "an answer of nothing isn't shown again");
  nothing.give(backedUp());
  assert.equal(sub(await again), "Nothing needs you.");

  const old = handed(backedUp());
  const third = serverLook({ ...parts, ...steady, doctor: old.read });
  assert.ok(third);
  await third(ask);
  old.slow();
  const nearly = await soonest(third({ ...ask, now: later(heldPartMs - 1) }));
  assert.notEqual(nearly, "waiting");
  assert.equal(sub(nearly as LookPage), "Nothing needs you.");
  const stale = third({ ...ask, now: later(heldPartMs) });
  assert.equal(await soonest(stale), "waiting", "too old to show");
  t.mock.timers.tick(partMs - 1);
  assert.equal(await soonest(stale), "waiting", "until the usual limit");
  t.mock.timers.tick(1);
  assert.equal(bodyOn(await stale, "health").state, "failed");

  const back = handed(backedUp());
  const fourth = serverLook({ ...parts, ...steady, doctor: back.read });
  assert.ok(fourth);
  await fourth(ask);
  back.slow();
  const earlier = fourth({ ...ask, now: later(-1) });
  assert.equal(await soonest(earlier), "waiting", "the clock went back");
  back.give(backedUp());
  assert.equal(sub(await earlier), "Nothing needs you.");
});

test("how it was built, the code's counts and the named days are asked for once a minute, an answer of nothing is asked for again, and the rest every time", async () => {
  const counts: Record<string, number> = {};
  const counted = <T>(id: keyof ServerParts, read: () => Promise<T>) => async () => {
    counts[id] = (counts[id] ?? 0) + 1;
    return read();
  };
  let code: Awaited<ReturnType<NonNullable<ServerParts["code"]>>> = null;
  const all = { ...parts, ...steady } as Required<Pick<ServerParts, "doctor" | "status" | "beszel" | "kuma" | "updates" | "memoryDay" | "network" | "kinds" | "devices" | "growth" | "named" | "drill">>;
  const reader = serverLook({
    ...parts,
    doctor: counted("doctor", all.doctor), status: counted("status", all.status), beszel: counted("beszel", all.beszel), kuma: counted("kuma", all.kuma), updates: counted("updates", all.updates), memoryDay: counted("memoryDay", all.memoryDay), network: counted("network", all.network), kinds: counted("kinds", all.kinds), devices: counted("devices", all.devices), drill: counted("drill", all.drill),
    growth: counted("growth", all.growth), named: counted("named", all.named), code: counted("code", async () => code),
  });
  assert.ok(reader);
  const rare = () => [counts.growth, counts.code, counts.named];
  const every = () => ["doctor", "status", "beszel", "kuma", "updates", "memoryDay", "network", "kinds", "devices", "drill"].map((id) => counts[id]);
  const none = await reader(ask);
  assert.deepEqual(rare(), [1, 1, 1]);
  assert.equal(none.tabs.some((tab) => tab.id === "code"), false, "no counts, so no tab");
  code = { at: "2026-05-12T10:00:00Z", commits: 60, patches: 0, tests: null, days: [["2026-05-11", 60, 0]] };
  const some = await reader({ ...ask, now: later(1_000) });
  assert.deepEqual(rare(), [1, 2, 1], "nothing isn't kept");
  assert.equal(bodyOn(some, "code").state, "ok");
  code = null;
  const kept = await reader({ ...ask, now: later(rarePartMs - 1) });
  assert.deepEqual(rare(), [1, 2, 1]);
  assert.equal(bodyOn(kept, "code").state, "ok", "the counts it kept are the ones shown");
  assert.deepEqual(every(), every().map(() => 3));
  await reader({ ...ask, now: later(rarePartMs) });
  assert.deepEqual(rare(), [2, 2, 2], "a minute after each was read");
  await reader({ ...ask, now: later(1_000 + rarePartMs) });
  assert.deepEqual(rare(), [2, 3, 2]);
  await reader({ ...ask, now: later(-1) });
  assert.deepEqual(rare(), [3, 4, 3], "and again when the clock goes back");
  assert.deepEqual(every(), every().map(() => 6));
  assert.equal(rarePartMs, 60_000);
});

test("a part that goes quiet or fails once doesn't lose what it said before: the asks after are still answered at once from it, until that's a minute and a half old", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const sub = (from: LookPage | "waiting") => (from === "waiting" ? from : bodyOn(from, "health").sub);
  const quiet = handed(backedUp());
  const reader = serverLook({ ...parts, ...steady, doctor: quiet.read });
  assert.ok(reader);
  await reader(ask);
  quiet.slow();
  assert.equal(sub(await soonest(reader({ ...ask, now: later(1_000) }))), "Nothing needs you.");
  t.mock.timers.tick(partMs);
  await turns();
  assert.equal(sub(await soonest(reader({ ...ask, now: later(2_000) }))), "Nothing needs you.", "the read that ran out of time didn't wipe it");
  t.mock.timers.tick(partMs);
  await turns();
  assert.equal(sub(await soonest(reader({ ...ask, now: later(heldPartMs - 1) }))), "Nothing needs you.", "right up to a minute and a half after it was said");
  t.mock.timers.tick(partMs);
  await turns();
  const old = reader({ ...ask, now: later(heldPartMs) });
  assert.equal(await soonest(old), "waiting", "by then it's too old to show");
  quiet.give(report({ name: "Disk", state: "problem", detail: "", next: null }));
  assert.equal(sub(await old), "The disk needs a look.");

  const slow = handed(backedUp());
  slow.slow();
  let wanted = 0;
  const failing = serverLook({ ...parts, ...steady, doctor: async () => {
    wanted += 1;
    if (wanted === 2) throw new Error("no");
    return wanted === 1 ? backedUp() : slow.read();
  } });
  assert.ok(failing);
  await failing(ask);
  assert.equal(bodyOn(await failing({ ...ask, now: later(1_000) }), "health").state, "failed", "a failure that comes straight away is said");
  assert.equal(sub(await soonest(failing({ ...ask, now: later(2_000) }))), "Nothing needs you.", "and the ask after that still has what it said before");
  slow.give(backedUp());
});

const gauges = (from: LookPage) => {
  const dials = (bodyOn(from, "health").draw as unknown as { dials: { name: string; says: string }[] }).dials;
  return [dials.find((dial) => dial.name === "CPU")?.says, dials.find((dial) => dial.name === "Heat")?.says, rowsOn(from, "memory").Swap];
};
const own = (cpu: number | null, celsius: number | null, usedMB: number | null = null): Vitals => ({ at: now.getTime(), cpu, load: null, swap: usedMB === null ? null : { totalMB: 4096, usedMB }, celsius });
const beszelsOwn = ["22%", "58°", "1.3 of 4\u00a0GB"];

test("every look carries the server's own numbers read during that same look, even while Beszel's answer is the one held from the look before", async () => {
  const part = handed<BeszelRead | null>(beszel());
  let mine: Vitals | null = own(31, 61, 2048);
  let reads = 0;
  const reader = serverLook({ ...parts, ...steady, beszel: part.read, vitals: async () => (reads++, mine) });
  assert.ok(reader);
  assert.deepEqual(gauges(await reader(ask)), ["31%", "61°", "2.0 of 4\u00a0GB"]);
  part.slow();
  mine = own(47, 70, 3072);
  const held = await soonest(reader(ask));
  assert.notEqual(held, "waiting", "Beszel being slow doesn't hold the page up");
  assert.deepEqual(gauges(held as LookPage), ["47%", "70°", "3.0 of 4\u00a0GB"], "this look's own numbers, not the ones from the look before");
  mine = own(52, 73, 1024);
  assert.deepEqual(gauges((await soonest(reader(ask))) as LookPage), ["52%", "73°", "1.0 of 4\u00a0GB"], "and again the look after, with Beszel still out");
  assert.deepEqual([reads, part.wanted()], [3, 3], "the server is read once a look, and Beszel is still asked each time");
  mine = null;
  assert.deepEqual(gauges((await soonest(reader(ask))) as LookPage), beszelsOwn, "what's held from Beszel was never changed by what was laid over it");
  part.give(warm(86, 90));
  await turns();
  mine = own(null, 64);
  assert.deepEqual(gauges((await soonest(reader(ask))) as LookPage), ["90%", "64°", "1.3 of 4\u00a0GB"], "Beszel's newer answer, with this look's heat over it and Beszel's own where the server has none");
});

test("a read of the server's own numbers that throws, answers nothing or never answers leaves Beszel's as they are, and with none asked for the page is as it was", async (t) => {
  const plain = await page(steady);
  assert.deepEqual(gauges(plain), beszelsOwn);
  const threw = await page({ ...steady, vitals: async () => { throw new Error("no /proc here"); } });
  assert.deepEqual(threw.tabs, plain.tabs);
  assert.deepEqual((await page({ ...steady, vitals: async () => null })).tabs, plain.tabs);
  assert.deepEqual((await page({ ...steady, vitals: undefined })).tabs, plain.tabs);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const stuck = page({ ...steady, vitals: () => new Promise<Vitals>(() => undefined) });
  assert.equal(await soonest(stuck), "waiting");
  t.mock.timers.tick(partMs);
  assert.deepEqual((await stuck).tabs, plain.tabs, "it is given up on like any other part");
  t.mock.timers.reset();
  let asked = 0;
  const vitals = async () => (asked++, own(99, 99, 4000));
  for (const read of [undefined, async () => failed, async () => null]) {
    const without = await page({ ...steady, beszel: read });
    assert.deepEqual((await page({ ...steady, beszel: read, vitals })).tabs, without.tabs, "with nothing good from Beszel there is nothing to lay them over");
  }
  assert.equal(asked, 3);
});
