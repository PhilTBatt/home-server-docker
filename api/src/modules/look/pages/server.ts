import type { BeszelRead, MemoryHistory } from "../../beszel/types.js";
import { withVitals, type Vitals } from "../../system/vitals.js";
import type { NightlyView } from "../../chores/nightly.js";
import type { InternetAnswer } from "../../connections/answer-times.js";
import { unnamed, type DevicesPage, type DeviceView } from "../../devices/devices.js";
import type { DrillRead } from "../../drill/types.js";
import type { GithubYear } from "../../github/types.js";
import type { KumaRead } from "../../kuma/types.js";
import type { KindCount } from "../../network/lookup-kinds.js";
import type { NetworkDevice, NetworkPage } from "../../network/network.js";
import { londonTime } from "../../notify/daily.js";
import type { Status } from "../../system/alerts.js";
import type { DoctorReport } from "../../system/doctor.js";
import { clockText, londonNow } from "../../trains/alerts.js";
import type { UpdatesRead } from "../../updates/types.js";
import type { MeasuredApp } from "../../use/parts.js";
import type { AppsUse } from "../../use/use.js";
import type { CodeCounts } from "../../wall/code-counts.js";
import { cityStages, type GrowthPage } from "../../wall/growth.js";
import { milestones, type DecisionRecord } from "../../wall/timeline.js";
import { healthPage, type HealthPage } from "../../wall/health.js";
import { seeing } from "../../wall/container-states.js";
import { appName, appNames, appsBig, appsNow, cityApps, countWord, downLine, namesOf, toFix, whenShort, type App, type Apps, type RestartWays } from "../apps.js";
import { dateWords, daysBetween } from "../media-words.js";
import { bodyOf, clockOf, cut, emptyBody, failedBody, pageOf, within } from "../parts.js";
import type { LookBody, LookReader, LookTone, LookWords } from "../types.js";

export type NamedDay = { date: string; words: string };
export type ServerParts = {
  doctor?: () => Promise<DoctorReport | null>;
  status?: () => Promise<Status | null>;
  beszel?: () => Promise<BeszelRead | null>;
  vitals?: () => Promise<Vitals | null>;
  kuma?: () => Promise<KumaRead | null>;
  updates?: () => Promise<UpdatesRead | null>;
  drill?: () => Promise<DrillRead | null>;
  backupExpected?: boolean;
  restarts?: RestartWays;
  since?: (id: string) => string | null;
  answers?: () => InternetAnswer;
  memoryDay?: () => Promise<MemoryHistory | null>;
  memoryUse?: () => Promise<AppsUse | null>;
  network?: () => Promise<NetworkPage>;
  kinds?: () => Promise<KindCount[] | null>;
  devices?: () => Promise<DevicesPage>;
  growth?: () => Promise<GrowthPage>;
  code?: () => Promise<CodeCounts | null>;
  github?: () => GithubYear | null;
  nightly?: () => NightlyView | null;
  named?: () => Promise<NamedDay[]>;
};

export type Band = { name: string; says: string; share: number; tone: string; cut?: true };
export type Split = { head: string; under: string; bands: Band[] };

const gap = "\u00a0";
const dayMs = 24 * 60 * 60 * 1000;
export const mostRing = 8;
export const codeWeeks = 16;
export const nearFull = 0.85;
const dayShort = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short" });
const monthLong = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", month: "long" });
const monthShort = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", month: "short" });

function sep(words: string): string {
  return words.replace("Sept", "Sep");
}

function shortDay(at: Date): string {
  return sep(dayShort.format(at));
}

function noon(day: string): Date {
  return new Date(`${day}T12:00:00Z`);
}

function plus(day: string, days: number): string {
  return new Date(noon(day).getTime() + days * dayMs).toISOString().slice(0, 10);
}

export function mondayOf(day: string): string {
  return plus(day, -((noon(day).getUTCDay() + 6) % 7));
}

function thousands(count: number): string {
  return Math.round(count).toLocaleString("en-GB");
}

function plural(count: number, one: string, many = `${one}s`): string {
  return `${thousands(count)}${gap}${count === 1 ? one : many}`;
}

function gb(mb: number): string {
  return (mb / 1024).toFixed(1);
}

function wholeGb(mb: number): string {
  return gb(mb).replace(/\.0$/, "");
}

function gbWords(mb: number): string {
  return mb >= 100 ? `${gb(mb)}${gap}GB` : `${Math.round(mb)}${gap}MB`;
}

export function upFor(seconds: number | null): string | null {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return null;
  if (seconds >= 2 * 86_400) return plural(Math.floor(seconds / 86_400), "day");
  if (seconds >= 2 * 3600) return plural(Math.floor(seconds / 3600), "hour");
  return plural(Math.max(1, Math.floor(seconds / 60)), "minute");
}

function lower(words: string): string {
  return words.replace(/^The /, "the ");
}

export function memoryLine(health: HealthPage): string | null {
  return health.memory === null ? null : `${gb(health.memory.used)} of ${wholeGb(health.memory.total)}${gap}GB`;
}

const tallMost = 1600;
export const heldPartMs = 90_000;
export const rarePartMs = 60_000;

function sentenceOf(why: string): string {
  return `${why.charAt(0).toUpperCase()}${why.slice(1)}`.replace(/'/g, "’");
}

export function cityDraw(apps: Apps): Record<string, unknown> {
  return {
    kind: "city",
    buildings: apps.all.map((app) => ({ id: app.id, district: app.district, state: app.state, tall: app.mb === null ? null : Math.round(Math.min(1, Math.sqrt(app.mb / tallMost)) * 100) / 100, lit: app.cpu === null ? null : Math.round(Math.min(1, Math.sqrt(app.cpu / 25)) * 100) / 100, name: app.state === "down" || app.state === "unwell" ? app.name : null })),
  };
}

export function cityBody(health: HealthPage, apps: Apps, more: Pick<ServerParts, "restarts" | "since">, now: Date, worked: string | null = null): LookBody {
  const bad = apps.down.length + apps.unwell.length > 0;
  if (!bad && apps.sees === "failed") return { ...failedBody("the apps", worked, [["Up for", upFor(health.upSeconds)], ["Memory", memoryLine(health)]]), kick: "The server", big: appsBig(apps), sub: cut(`${sentenceOf(apps.why ?? "Beszel didn't answer")}. ${failedBody("the apps", worked).sub}`, 200) };
  const running = apps.sees === "ok" ? `${apps.running} of ${apps.meant}` : null;
  const lines = [
    downLine(apps.down, more.since ?? (() => null), now),
    apps.unwell.length === 0 ? "" : `${namesOf(apps.unwell)} ${apps.unwell.length === 1 ? "isn’t" : "aren’t"} well.`,
    apps.sees === "ok" ? "" : apps.sees === "off" ? "The hub needs Beszel’s login to see the apps." : "Beszel didn’t answer, so there may be more.",
    !bad && apps.sees === "ok" ? "Everything that should be running is." : "",
  ].filter((line) => line !== "");
  const fix = apps.down.length === 0 ? null : toFix(apps.down, more.restarts);
  return bodyOf({
    kick: "The server",
    big: appsBig(apps),
    sub: lines.join(" "),
    rows: [running === null ? null : ["Running", running], ["Up for", upFor(health.upSeconds)], fix ?? ["Memory", memoryLine(health)]],
    tone: bad ? "bad" : apps.sees === "ok" ? "watch" : "stone",
    draw: cityDraw(apps),
  });
}

export function guestCity(): LookBody {
  const { all } = appsNow(healthPage(null, null), null);
  return bodyOf({
    kick: "The server",
    big: `${all.length} buildings`,
    sub: "One for each app that runs this house.",
    tone: "civic",
    draw: { kind: "city", buildings: all.map((app) => ({ id: app.id, district: app.district, state: "up", tall: null, lit: null, name: null })) },
  });
}

const stateBig: Record<HealthPage["state"], string> = { ok: "All fine", warn: "Mostly fine", problem: "Needs a look", unknown: "Couldn’t check" };
const stateTone: Record<HealthPage["state"], LookTone> = { ok: "watch", warn: "next", problem: "bad", unknown: "stone" };
const checkTone: Record<string, string> = { ok: "watch", warn: "next", problem: "bad", off: "stone", unchecked: "stone" };
const sayChecks: Readonly<Record<string, string>> = { "Wi-Fi": "The Wi\u2011Fi", Disk: "The disk", Memory: "The memory", "Expiry list": "The expiry list", Watchers: "A watcher", Heartbeat: "The heartbeat", "Brain inbox": "The brain’s inbox", "Phone alerts": "Phone alerts", "Deal watcher": "The deal watcher", "Train times": "The train times" };

const worthALook: ReadonlySet<string> = new Set(["warn", "problem"]);

function looksOf(health: HealthPage, report: DoctorReport, answers: InternetAnswer | undefined): string[] {
  const kuma = health.cards.find((card) => card.id === "kuma");
  const all = [
    { name: "The internet", state: answers?.state === "silent" ? "problem" : "ok" },
    { name: "The heat", state: health.heatState },
    { name: "The processor", state: health.cpuState },
    ...report.checks.filter((check) => check.name !== "Jellyfin" && check.name !== "qBittorrent").map((check) => ({ name: sayChecks[check.name] ?? check.name, state: check.state })),
    { name: appNames.kuma, state: kuma?.state ?? "unchecked" },
  ].filter((one) => worthALook.has(one.state));
  return [...all.filter((one) => one.state === "problem"), ...all.filter((one) => one.state === "warn")].map((one, i) => (i === 0 || one.name === appNames.kuma ? one.name : `${one.name.charAt(0).toLowerCase()}${one.name.slice(1)}`));
}

export function lookWords(names: readonly string[]): string {
  return `${namesOf(names.map((name) => ({ name })))} ${names.length === 1 && !names[0].endsWith("s") ? "needs" : "need"} a look.`;
}

export function serverLooks(parts: Pick<ServerParts, "doctor" | "status" | "beszel" | "kuma" | "drill" | "answers">): (() => Promise<string[] | null>) | undefined {
  if (parts.doctor === undefined) return undefined;
  const { doctor } = parts;
  return async () => {
    const read = async <T>(asked: (() => Promise<T | null>) | undefined): Promise<T | null | undefined> => (asked === undefined ? undefined : within(asked()));
    const [asked, status, heard, kuma, drill] = await Promise.all([read(doctor), read(parts.status), read(parts.beszel), read(parts.kuma), read(parts.drill)]);
    if (asked === null || asked === undefined) return null;
    const report = withDrill(asked, drill);
    return looksOf(healthPage(report, status ?? null, seeing(heard), kuma), { ...report, checks: report.checks.filter((check) => check.name !== "Train times") }, parts.answers?.());
  };
}

export function healthLine(apps: Apps, report: DoctorReport, health: HealthPage, answers?: InternetAnswer): string {
  const lines: string[] = [];
  if (apps.down.length > 0) lines.push(`${countWord(apps.down.length)} ${apps.down.length === 1 ? "app isn’t" : "apps aren’t"} running.`);
  if (apps.unwell.length > 0) lines.push(`${namesOf(apps.unwell)} ${apps.unwell.length === 1 ? "isn’t" : "aren’t"} well.`);
  const starting = health.groups.flatMap((group) => group.tiles).filter((tile) => tile.state === "warn").map((tile) => ({ name: appName(tile.id) }));
  if (starting.length > 0) lines.push(`${namesOf(starting)} ${starting.length === 1 ? "is" : "are"} still starting.`);
  const others = looksOf(health, report, answers);
  if (others.length > 0) lines.push(lookWords(others));
  if (lines.length === 0) return apps.sees === "ok" ? "Nothing needs you." : "Nothing the hub can check needs you. It can’t see the apps.";
  if (others.length === 0 && apps.sees === "ok") lines.push("The rest’s fine.");
  return lines.join(" ");
}

export function updatesWords(updates: UpdatesRead | null | undefined, now: Date): string | null {
  if (updates === undefined || updates?.source.state === "off") return null;
  if (updates === null || updates.source.state !== "ok" || updates.total === null) return "couldn’t count them";
  const said = updates.total === 0 ? "none waiting" : `${thousands(updates.total)}${gap}waiting`;
  if (updates.stale && updates.checkedAt !== null) return `${said}, ${whenShort(updates.checkedAt, now)}`;
  return updates.total > 0 && (updates.security ?? 0) > 0 ? `${said}, ${updates.security} security` : said;
}

export function withDrill(report: DoctorReport, drill: DrillRead | null | undefined): DoctorReport {
  if (drill?.source.state !== "ok" || drill.result !== "fail") return report;
  return { ...report, checks: report.checks.map((check) => (check.name === "Backups" && check.state === "ok" ? { ...check, state: "warn" as const } : check)) };
}

function updatesCell(updates: UpdatesRead | null, now: Date): { name: string; says: string; tone: string } {
  const cell = (says: string, tone: string) => ({ name: "Updates", says, tone });
  if (updates === null || updates.total === null) return cell("couldn’t count", "stone");
  const count = updates.total === 0 ? "none" : thousands(updates.total);
  if (updates.stale && updates.checkedAt !== null) return cell(`${count} ${whenShort(updates.checkedAt, now)}`, "stone");
  return cell(`${count} waiting`, updates.total > 0 ? "next" : "watch");
}

export function wifiWords(report: DoctorReport): { says: string; tone: string } | null {
  const check = report.checks.find((one) => one.name === "Wi-Fi");
  if (check === undefined || check.state === "off") return null;
  if (check.state === "ok") return { says: "steady", tone: "watch" };
  const times = /reconnected (\d+) time/.exec(check.detail)?.[1];
  return { says: times === undefined ? "needs a look" : times === "1" ? "dropped once" : times.length > 1 ? `${times} drops` : `dropped ${times} times`, tone: "next" };
}

export function answersWords(ms: number): string {
  return ms >= 95 ? `answers, ${(ms / 1000).toFixed(1)}${gap}s` : `answers, ${Math.max(1, Math.round(ms))}${gap}ms`;
}

const backupWords: Record<string, string> = { "None yet": "none yet", OK: "fine", "Needs a look": "need a look", Failed: "failed", "Not checked": "couldn’t check" };

export function healthBody(health: HealthPage, apps: Apps, report: DoctorReport, updates: UpdatesRead | null | undefined, answers: InternetAnswer | undefined, now: Date, backupExpected = true): LookBody {
  const backups = health.cards.find((card) => card.id === "backups");
  const backupsOff = backups?.value === "None yet" && !backupExpected;
  const backupSays = backups === undefined ? null : backupsOff ? "off on purpose" : (backupWords[backups.value] ?? backups.value);
  const waiting = updatesWords(updates, now);
  const share = (use: { used: number; total: number } | null) => (use === null ? null : use.used / use.total);
  const memory = share(health.memory), disk = share(health.disk);
  const dials = [
    health.heat === null ? null : { name: "Heat", says: `${Math.round(health.heat.celsius)}°`, share: Math.max(0, health.heat.celsius) / 100, tone: checkTone[health.heatState] },
    memory === null ? null : { name: "Memory", says: `${Math.round(memory * 100)}%`, share: memory, tone: health.memoryState === "problem" ? "bad" : memory >= nearFull ? "next" : "watch" },
    disk === null ? null : { name: "Disk", says: `${Math.round(disk * 100)}%`, share: disk, tone: health.diskState === "problem" ? "bad" : health.diskState === "warn" || disk >= nearFull ? "next" : "watch" },
    health.cpu === null ? null : { name: "CPU", says: `${health.cpu}%`, share: health.cpu / 100, tone: health.cpuState === "ok" ? "jarvis" : checkTone[health.cpuState] },
  ].filter((dial) => dial !== null);
  const front = apps.all.find((app) => app.id === "caddy");
  const wifi = wifiWords(report);
  const cells = [
    apps.sees !== "ok" ? { name: "Apps", says: "can’t see them", tone: "stone" } : { name: "Apps", says: `${apps.running} of ${apps.meant}`, tone: apps.down.length + apps.unwell.length > 0 ? "bad" : "watch" },
    front === undefined ? null : { name: "Front door", says: front.state === "up" ? "answering" : "needs a look", tone: front.state === "up" ? "watch" : "bad" },
    answers === undefined ? null : answers.state === "answering" ? { name: "Internet", says: answersWords(answers.ms), tone: "watch" } : answers.state === "silent" ? { name: "Internet", says: "not answering", tone: "bad" } : { name: "Internet", says: "not asked lately", tone: "stone" },
    wifi === null ? null : { name: "Wi\u2011Fi", ...wifi },
    waiting === null || updates === undefined ? null : updatesCell(updates, now),
    backups === undefined || backupSays === null ? null : { name: "Backups", says: backupSays, tone: backupsOff ? "stone" : backups.value === "None yet" ? "bad" : checkTone[backups.state] },
  ].filter((cell) => cell !== null);
  const state = answers?.state === "silent" ? "problem" : health.state;
  const blind = state === "ok" && apps.sees !== "ok";
  const tone = blind ? "stone" : stateTone[state];
  return bodyOf({
    kick: "Health",
    big: blind ? "Can’t see it all" : stateBig[state],
    sub: healthLine(apps, report, health, answers),
    rows: [["Backups", backupSays], ["Updates", waiting], ["Last checked", clockOf(report.checkedAt)]],
    tone,
    draw: { kind: "health", dials, cells, pulse: health.state === "unknown" || blind ? null : tone },
  });
}

const districtBand: Record<App["district"], [string, string]> = { media: ["Media", "More media"], voice: ["Jarvis’s things", "More of Jarvis’s"], civic: ["The hub’s things", "More of the hub’s"], watch: ["The watchers", "More watchers"] };
const topTones = ["voice", "next", "civic"];

export function memorySplit(health: HealthPage, apps: Apps): Split | null {
  if (health.memory === null) return null;
  const { used, total } = health.memory;
  const sized = apps.all.filter((app): app is App & { mb: number } => app.mb !== null && app.mb > 0).sort((a, b) => b.mb - a.mb || (a.id < b.id ? -1 : 1));
  const band = (name: string, mb: number, tone: string): Band => ({ name, says: gbWords(mb), share: mb / total, tone });
  const inUse = sized.reduce((sum, app) => sum + app.mb, 0) <= used ? sized : [];
  const top = inUse.slice(0, 3);
  const left = new Map<App["district"], number>();
  for (const app of inUse.slice(3)) if (cityApps.some((node) => node.id === app.id)) left.set(app.district, (left.get(app.district) ?? 0) + app.mb);
  const most = [...left.entries()].sort((a, b) => b[1] - a[1])[0];
  const bands = top.map((app, i) => band(app.name, app.mb, topTones[i]));
  if (most !== undefined) bands.push(band(districtBand[most[0]][top.some((app) => app.district === most[0]) ? 1 : 0], most[1], "media"));
  const rest = Math.max(0, used - top.reduce((sum, app) => sum + app.mb, 0) - (most?.[1] ?? 0));
  bands.push(band(inUse.length === 0 ? "In use" : "The rest", rest, "stone"), band("Free", total - used, "watch"));
  return { head: `${wholeGb(total)}${gap}GB`, under: "", bands };
}

export function withMeasured(apps: Apps, measured: readonly MeasuredApp[]): Apps {
  const known = apps.all.map((app) => ({ ...app, mb: measured.find((one) => one.id === app.id)?.mb ?? null }));
  const more = measured.filter((one) => !apps.all.some((app) => app.id === one.id)).map((one): App => ({ ...one, district: "civic", state: "up", cpu: null }));
  return { ...apps, sees: "ok", all: [...known, ...more] };
}

export function memoryBody(health: HealthPage, seen: Apps, day: MemoryHistory | null, swap: { usedMB: number; totalMB: number } | null | undefined, use?: AppsUse | null): LookBody {
  const apps = seen.sees !== "ok" && use?.apps ? withMeasured(seen, use.apps) : seen;
  const split = memorySplit(health, apps);
  if (split === null) return failedBody("the server");
  const hungry = apps.all.reduce<App | null>((best, app) => (app.mb !== null && (best === null || app.mb > (best.mb ?? 0)) ? app : best), null);
  const sub = apps.sees !== "ok" && use != null ? (use.measuring ? "Finding out what’s using it." : "The hub couldn’t see what’s using it just now.") : apps.sees === "off" ? "The hub needs Beszel’s login to see what’s using it." : apps.sees === "failed" ? "Beszel didn’t answer, so I can’t say what’s using it." : hungry === null ? "" : `${hungry.name} is the hungry one.`;
  return bodyOf({
    kick: "Memory",
    big: memoryLine(health) ?? "",
    sub,
    rows: [
      ["Yesterday", day?.yesterdayMB == null ? null : `about ${gb(day.yesterdayMB)}${gap}GB`],
      ["Busiest", day?.busiest == null ? null : `about ${clockOf(day.busiest.at)}`],
      ["Swap", swap === null || swap === undefined || swap.totalMB <= 0 ? null : `${gb(swap.usedMB)} of ${wholeGb(swap.totalMB)}${gap}GB`],
    ],
    tone: "jarvis",
    draw: { kind: "split", ...split },
  });
}

export type Here = { name: string; queries: number | null; blocked: number | null; shield: boolean };

export function joined(views: readonly DeviceView[], network: NetworkPage | null): Here[] {
  const taken = new Set<NetworkDevice>();
  return views.map((view) => {
    const found = network?.devices.find((device) => !taken.has(device) && view.ip !== null && device.addresses.includes(view.ip));
    if (found !== undefined) taken.add(found);
    return { name: view.name, queries: found?.queries ?? null, blocked: found?.blocked ?? null, shield: found?.adguard === true };
  });
}

function shieldWords(here: readonly Here[]): string {
  const behind = here.filter((one) => one.shield).length;
  if (here.length === 0) return "Nothing’s on the Wi\u2011Fi just now.";
  if (behind === here.length) return here.length === 1 ? "It uses the shield." : here.length === 2 ? "Both of them use the shield." : "All of them use the shield.";
  if (behind === 0) return here.length === 1 ? "It doesn’t use the shield." : "None of them use the shield.";
  return `${countWord(behind)} of them ${behind === 1 ? "uses" : "use"} the shield.`;
}

export function hoursWords(hours: number | null): string {
  if (hours === null) return "On AdGuard’s own count";
  if (hours === 1) return "In the last hour";
  if (hours <= 48) return `In the last ${hours} hours`;
  return `In the last ${Math.round(hours / 24)} days`;
}

export function shareWords(part: number, whole: number): string {
  if (whole <= 0 || part <= 0) return "Nothing blocked.";
  const every = whole / part;
  if (every < 1.5) return "Blocked. That’s most of them.";
  if (every < 1.9) return "Blocked. More than half.";
  if (every < 12.5) return `Blocked. About one in ${countWord(Math.round(every)).toLowerCase()}.`;
  const percent = (part / whole) * 100;
  return `Blocked. ${percent < 1 ? "Less than 1" : `About ${Math.round(percent)}`} in a hundred.`;
}

const kindTones = ["jarvis", "civic", "media", "field", "next", "soft"];
const shortKinds: Readonly<Record<string, string>> = { phones: "Phones, updates" };
export const mostKinds = kindTones.length;

export function lookupSplit(queries: number, blocked: number, kinds: KindCount[] | null): Split {
  const real = (kinds ?? []).filter((kind) => kind.id !== "rest" && kind.count > 0).sort((a, b) => b.count - a.count).slice(0, mostKinds);
  const known = real.reduce((sum, kind) => sum + kind.count, 0);
  const most = Math.max(queries, 1);
  const bands: Band[] = known + blocked > queries || real.length === 0 ? [{ name: "Let through", says: thousands(queries - blocked), share: Math.max(0, queries - blocked) / most, tone: "jarvis" }] : [...real.map((kind, i): Band => ({ name: shortKinds[kind.id] ?? kind.name, says: thousands(kind.count), share: kind.count / most, tone: kindTones[i] })), { name: "The rest", says: thousands(queries - known - blocked), share: (queries - known - blocked) / most, tone: "stone" }];
  return { head: thousands(queries), under: queries === 1 ? "lookup" : "lookups", bands: [...bands, { name: "Blocked", says: thousands(blocked), share: Math.min(1, blocked / most), tone: "bad", cut: true }] };
}

export function newToday(page: DevicesPage, now: Date): string | null {
  if (page.scout.state !== "ok") return null;
  const count = page.counts.newToday;
  if (count === 0) return "none";
  const today = londonTime(now).day;
  const nameless = page.devices.filter((device) => !device.named && device.firstSeen !== null && londonTime(new Date(device.firstSeen)).day === today).length;
  if (nameless === 0) return thousands(count);
  return nameless === count ? `${count}, not named yet` : `${count}, ${nameless} not named`;
}

const short = (name: string) => (name === unnamed ? "Unnamed" : cut(name, 40));

export type NetworkRead = { network: NetworkPage | null | undefined; devices: DevicesPage | null | undefined; kinds: KindCount[] | null };

export function networkBodies(read: NetworkRead, now: Date): { network: LookBody; blocked: LookBody | null } | null {
  const devices = read.devices?.scout.state === "failed" && read.devices.counts.known === 0 ? undefined : read.devices;
  const network = read.network === undefined || read.network?.adguard.state === "off" ? undefined : read.network;
  if (network === undefined && devices === undefined) return null;
  const guard = network?.adguard.state === "ok" ? network.adguard : null;
  const shieldFailed = network !== undefined && guard === null;
  const scoutOk = devices?.scout.state === "ok";
  const here = scoutOk ? joined(devices.devices.filter((device) => device.online === true), guard === null ? null : network ?? null) : devices === undefined ? (network?.devices ?? []).filter((device) => device.adguard && device.queries !== null).map((device): Here => ({ name: device.addresses.includes(device.name) ? unnamed : device.name, queries: device.queries, blocked: device.blocked, shield: true })) : [];
  const count = scoutOk ? devices.counts.online : here.length;
  const ring = [...here].sort((a, b) => (b.queries ?? -1) - (a.queries ?? -1)).slice(0, mostRing);
  const busiest = Math.max(1, ...ring.map((one) => one.queries ?? 0));
  const allBlocked = ring.reduce((sum, one) => sum + (one.blocked ?? 0), 0);
  const plusSign = guard?.logCapped === true ? "+" : "";
  const top = here.filter((one) => (one.blocked ?? 0) > 0).sort((a, b) => (b.blocked ?? 0) - (a.blocked ?? 0)).slice(0, 3);
  const nobody = devices !== undefined && !scoutOk;
  const lines = [
    nobody ? (devices === null || devices.scout.state === "failed" ? "The list of who’s here couldn’t be read." : "Nothing’s looked at who’s here for a while.") : network === undefined ? "The shield isn’t connected." : shieldFailed ? "The shield didn’t answer." : devices === undefined ? "Each one that’s asked the shield for something." : shieldWords(here),
    allBlocked > 0 && ring.length > 1 ? "More sparks, more blocked." : "",
  ].filter((line) => line !== "");
  const words = { kick: "The network", big: nobody ? "Can’t see who’s here" : `${thousands(count)} ${count === 1 ? "device" : "devices"}`, sub: lines.join(" ") };
  const draw = {
    kind: "ring",
    devices: ring.map((one) => ({ name: short(one.name), size: one.queries === null ? 0 : Math.round(Math.sqrt(one.queries / busiest) * 100) / 100, sparks: allBlocked === 0 ? 0 : Math.round(((one.blocked ?? 0) / allBlocked) * 100) / 100, top: top[0] === one, shield: one.shield })),
    more: Math.max(0, count - ring.length),
    top: top.map((one, i) => [short(one.name), `${thousands(one.blocked ?? 0)}${plusSign}${i === 0 ? " blocked" : ""}`]),
  };
  if (guard === null || guard.queries === null || guard.blocked === null) return { network: bodyOf({ ...words, rows: [["New today", devices === undefined || devices === null ? null : newToday(devices, now)]], tone: "jarvis", draw }), blocked: null };
  const split = lookupSplit(guard.queries, guard.blocked, read.kinds);
  const from = (network?.devices ?? []).filter((device) => (device.blocked ?? 0) > 0).sort((a, b) => (b.blocked ?? 0) - (a.blocked ?? 0))[0];
  const known = devices?.devices.find((view) => view.ip !== null && from?.addresses.includes(view.ip))?.name ?? from?.name;
  const words2 = {
    kick: hoursWords(guard.statsHours),
    big: thousands(guard.blocked),
    sub: `${shareWords(guard.blocked, guard.queries)}${split.bands.some((band) => band.name === "The rest") ? " The rest is anything I can’t put a kind to." : ""}`,
    rows: [["Looked up", thousands(guard.queries)], [guard.statsHours === 24 ? "Most from" : "Most, last 24 h", from === undefined || known === undefined ? null : known === unnamed || from.addresses.includes(known) ? "an unnamed device" : known], ["New today", devices === undefined || devices === null ? null : newToday(devices, now)]] as [string, string | null][],
  };
  const flipWords: LookWords = bodyOf({ ...words2, tone: "jarvis" });
  const flip = { on: "What’s blocked?", off: "Back to the devices", words: { kick: flipWords.kick, big: flipWords.big, sub: flipWords.sub, rows: flipWords.rows } };
  const body = bodyOf({ ...words, tone: "jarvis", draw: { ...draw, split }, flip });
  return { network: body, blocked: body };
}

export function growthBody(page: GrowthPage): LookBody {
  const { stages, now } = page;
  const biggest = stages.reduce((best, stage) => (stage.added.length > best.added.length ? stage : best), stages[0]);
  const first = stages[0], last = stages[stages.length - 1];
  const since = [now.added.length === 0 ? null : `${namesOf(now.added.map((id) => ({ name: appName(id) })))} since then.`, now.gone.length === 0 ? null : `${namesOf(now.gone.map((id) => ({ name: appName(id) })))} came down.`].filter((line) => line !== null);
  return bodyOf({
    kick: `${monthLong.format(noon(first.date))}${daysBetween(noon(first.date), noon(now.date)) > 300 ? ` ${first.date.slice(0, 4)}` : ""} to now`,
    big: `${now.buildings.length} buildings`,
    sub: ["Watch it go up, one stage at a time.", ...since].join(" "),
    rows: [["First", namesOf(first.added.map((id) => ({ name: appName(id) })))], ["Biggest jump", lower(biggest.title)], ["Latest", lower(last.title)]],
    tone: "civic",
    draw: {
      kind: "growth",
      stages: [...stages.map((stage) => ({ when: shortDay(noon(stage.date)), name: stage.title, adds: stage.added })), { when: "Now", name: "Today’s city", adds: now.added }],
      buildings: [...new Map([...stages.flatMap((stage) => stage.built), ...now.buildings].map((one) => [one.id, one.district])).entries()].filter(([id]) => now.buildings.some((one) => one.id === id)).map(([id, district]) => ({ id, district })),
    },
  });
}

export function namedDays(records: DecisionRecord[] | null): NamedDay[] {
  const dates = new Map((records ?? []).map((record) => [record.file, record.date]));
  const steps = milestones.flatMap((one) => {
    const date = one.record === undefined ? null : (dates.get(one.record) ?? null);
    return date === null ? [] : [{ date, words: one.title }];
  });
  return [...steps, ...cityStages.map((stage) => ({ date: stage.date, words: stage.title }))];
}

export type CodeDays = { total: number; days: Map<string, number>; from: string; to: string; mine: boolean };

export function codeDays(counts: CodeCounts): CodeDays {
  let before = 0;
  const days = new Map<string, number>();
  for (const [day, commits] of counts.days) {
    if (commits > before) days.set(day, commits - before);
    before = commits;
  }
  const to = londonTime(new Date(counts.at)).day;
  return { total: counts.commits, days, from: counts.days[0]?.[0] ?? to, to, mine: true };
}

export function yearDays(year: GithubYear, now: Date): CodeDays | null {
  if (year.weeks.length === 0) return null;
  const today = londonTime(now).day;
  const days = new Map<string, number>();
  for (const week of year.weeks) week.days.forEach((count, i) => {
    const day = plus(week.start.slice(0, 10), i);
    if (count > 0 && day <= today) days.set(day, count);
  });
  return { total: year.total, days, from: year.weeks[0].start.slice(0, 10), to: today, mine: false };
}

export function nightlyWords(view: NightlyView | null | undefined): string | null {
  if (view === null || view === undefined) return null;
  if (view.state === "running" || view.state === "waiting") return "running now";
  if (view.fresh && view.state === "missed" && view.missed === "stopped") return "didn’t finish last night";
  if (view.fresh && view.state === "missed" && view.missed === "lost") return "no result last night";
  if (!view.fresh || view.state === "missed" || view.state === "none") return "not run last night";
  return view.state === "passed" ? "passed last night" : "failed last night";
}

export function codeBody(code: CodeDays, named: readonly NamedDay[], nightly: NightlyView | null | undefined, now: Date): LookBody {
  const today = londonTime(now).day;
  const best = [...code.days.entries()].reduce<[string, number] | null>((top, one) => (top === null || one[1] > top[1] ? one : top), null);
  const start = plus(mondayOf(code.to), -7 * (codeWeeks - 1));
  const days: (number | null)[] = Array.from({ length: codeWeeks * 7 }, (_, i) => {
    const day = plus(start, i);
    return day < code.from || day > code.to ? null : (code.days.get(day) ?? 0);
  });
  const seen = days.reduce<number>((top, count, i) => ((count ?? 0) > (top === -1 ? 0 : (days[top] ?? 0)) ? i : top), -1);
  const seenDay = seen === -1 ? null : plus(start, seen);
  const bestDay = best === null ? null : seenDay !== null && code.days.get(seenDay) === best[1] ? seenDay : best[0];
  const words = seenDay === null ? undefined : named.find((one) => one.date === seenDay)?.words;
  const months: [number, string][] = [];
  for (let week = 0; week < codeWeeks; week++) {
    const first = Array.from({ length: 7 }, (_, d) => plus(start, week * 7 + d)).find((day) => day.endsWith("-01") && day <= code.to);
    if (first !== undefined) months.push([week, sep(monthShort.format(noon(first)))]);
  }
  const weeks = Math.max(1, Math.round((noon(today).getTime() - noon(code.from).getTime()) / (7 * dayMs)));
  const monday = mondayOf(today);
  const week = [...code.days.entries()].reduce((sum, [day, count]) => (day >= monday && day <= today ? sum + count : sum), 0);
  const old = noon(today).getTime() - noon(code.to).getTime() > dayMs;
  return bodyOf({
    kick: code.mine ? "Your code" : "Your GitHub",
    big: `${thousands(code.total)} ${code.total === 1 ? "change" : "changes"}`,
    sub: [code.mine ? `${countWord(weeks)} ${weeks === 1 ? "week" : "weeks"}. Every tower is a day.` : "Your last year, over all your repos. Every tower is a day.", old ? `As of ${dateWords(noon(code.to), now)}.` : ""].filter((line) => line !== "").join(" "),
    rows: [[bestDay === seenDay ? "Best day" : code.mine ? "Best day ever" : "Best in the year", bestDay === null ? null : dateWords(noon(bestDay), now)], ["This week", old ? null : week === 0 ? "none yet" : thousands(week)], ["Tests", nightlyWords(nightly)]],
    tone: "watch",
    draw: { kind: "code", days, months, best: seenDay === null ? null : { at: seen, when: shortDay(noon(seenDay)), says: words === undefined ? plural(days[seen] ?? 0, "change") : cut(words, 34) } },
  });
}

export function serverLook(parts: ServerParts): LookReader | undefined {
  if (parts.doctor === undefined && parts.growth === undefined) return undefined;
  const worked = new Map<string, string>();
  const heldParts = new Map<string, { at: number; value: unknown }>();
  const rareParts = new Map<string, { at: number; value: Promise<unknown> }>();
  return async (ask) => {
    const { now, guest } = ask;
    const page = (tabs: Parameters<typeof pageOf>[0]["tabs"]) => pageOf({ id: "server", title: "The server", under: "Everything about it in one place", now, guest, opens: ask.tab, tabs });
    if (guest) return page([{ id: "server", name: "The city", body: guestCity() }]);
    const read = async <T>(asked: (() => Promise<T | null>) | undefined): Promise<T | null | undefined> => (asked === undefined ? undefined : within(asked()));
    const soon = async <T>(id: string, asked: (() => Promise<T | null>) | undefined): Promise<T | null | undefined> => {
      if (asked === undefined) return undefined;
      const at = now.getTime();
      const had = heldParts.get(id);
      const going = within(asked()).then((value) => {
        const held = heldParts.get(id);
        if (value !== null || held === undefined || held.value === null || at - held.at >= heldPartMs) heldParts.set(id, { at, value });
        return value;
      });
      if (had === undefined || had.value === null || at < had.at || at - had.at >= heldPartMs) return going;
      return Promise.race([going, new Promise<T | null>((resolve) => setImmediate(() => resolve(had.value as T | null)))]);
    };
    const rarely = async <T>(id: string, asked: (() => Promise<T | null>) | undefined): Promise<T | null | undefined> => {
      if (asked === undefined) return undefined;
      const at = now.getTime();
      const had = rareParts.get(id);
      if (had !== undefined && at >= had.at && at - had.at < rarePartMs) return had.value as Promise<T | null>;
      const value = within(asked());
      rareParts.set(id, { at, value });
      void value.then((got) => {
        if (got === null && rareParts.get(id)?.value === value) rareParts.delete(id);
      });
      return value;
    };
    const vitals = parts.vitals === undefined ? null : within(Promise.resolve().then(parts.vitals)).catch(() => null);
    const [asked, status, heard, kuma, updates, day, network, kinds, devices, growth, counts, named, drill] = await Promise.all([
      soon("doctor", parts.doctor), read(parts.status), soon("beszel", parts.beszel), soon("kuma", parts.kuma), read(parts.updates), soon("day", parts.memoryDay), soon("network", parts.network), soon("kinds", parts.kinds), read(parts.devices), rarely("growth", parts.growth), rarely("code", parts.code), rarely("named", parts.named), soon("drill", parts.drill),
    ]);
    const report = asked === null || asked === undefined ? asked : withDrill(asked, drill);
    const beszel = seeing(withVitals(heard, await vitals));
    const health = healthPage(report ?? null, status ?? null, beszel, kuma);
    const apps = appsNow(health, beszel);
    if (apps.sees === "ok") worked.set("apps", now.toISOString());
    const use = apps.sees === "ok" ? undefined : await read(parts.memoryUse);
    const keep = (id: string, good: boolean, body: () => LookBody, from: string): LookBody => {
      if (!good) return failedBody(from, worked.get(id) ?? null);
      worked.set(id, now.toISOString());
      return body();
    };
    const net = networkBodies({ network, devices, kinds: kinds ?? null }, now);
    const year = counts === null || counts === undefined ? (parts.github?.() ?? null) : null;
    const code = counts !== null && counts !== undefined ? codeDays(counts) : year === null ? null : yearDays(year, now);
    const hasDoctor = parts.doctor !== undefined;
    return page([
      { id: "server", name: "The city", body: cityBody(health, apps, parts, now, worked.get("apps") ?? null) },
      hasDoctor && { id: "health", name: "Health", body: keep("health", report !== null && report !== undefined, () => healthBody(health, apps, report as DoctorReport, updates, parts.answers === undefined ? undefined : parts.answers(), now, parts.backupExpected), "the server") },
      parts.status !== undefined && { id: "memory", name: "Memory", body: keep("memory", health.memory !== null, () => memoryBody(health, apps, day ?? null, beszel?.host?.swap, use), "the server") },
      net !== null && { id: "network", name: "Network", body: net.network },
      net?.blocked != null && { id: "blocked", name: "What’s blocked", of: "network", body: net.blocked },
      growth !== undefined && { id: "growth", name: "How it was built", body: growth === null ? failedBody("the hub") : growthBody(growth) },
      parts.code !== undefined && code !== null && { id: "code", name: "The code", body: code.days.size === 0 ? emptyBody({ kick: "Your code", big: "Nothing yet", sub: "Every tower here will be a day.", tone: "watch", draw: null }) : codeBody(code, named ?? [], parts.nightly?.(), now) },
    ]);
  };
}
