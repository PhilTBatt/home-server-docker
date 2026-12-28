import type { BeszelRead } from "../beszel/types.js";
import type { DoctorReport } from "../system/doctor.js";
import { healthPage, type HealthPage } from "../wall/health.js";
import { districtOfGroup, type District } from "../wall/growth.js";
import { matchesContainer, seeing } from "../wall/container-states.js";
import { serverNodes, type MapGroup } from "../wall/server-map.js";
import { daysBetween } from "./media-words.js";
import { clockOf } from "./parts.js";

export const appNames: Readonly<Record<string, string>> = {
  caddy: "Caddy",
  api: "The hub",
  homepage: "Homepage",
  mcp: "The tools",
  adguard: "AdGuard",
  jarvis: "Jarvis",
  kokoro: "Kokoro",
  piper: "Piper",
  ears: "The ears",
  whisper: "Whisper",
  openwakeword: "The wake word",
  jellyfin: "Jellyfin",
  seerr: "Seerr",
  qbittorrent: "qBittorrent",
  sonarr: "Sonarr",
  radarr: "Radarr",
  prowlarr: "Prowlarr",
  byparr: "Byparr",
  kuma: "Uptime Kuma",
  beszel: "Beszel",
  "beszel-agent": "Beszel’s agent",
};

export const cityApps = serverNodes.filter((node) => node.container !== undefined);
export const alwaysOn: ReadonlySet<string> = new Set(cityApps.filter((node) => node.container === "always").map((node) => node.id));
export type AppState = "up" | "down" | "unwell" | "off" | "unknown";
export type App = { id: string; name: string; district: District; state: AppState; mb: number | null; cpu: number | null };
export type Apps = { sees: "ok" | "off" | "failed"; why: string | null; all: App[]; down: App[]; unwell: App[]; running: number; meant: number };

const counts = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen", "Twenty"];
const dayWords = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "long" });
const dateWords = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "numeric", month: "long" });
const shortDateWords = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short" });

export function countWord(count: number): string {
  return counts[count] ?? count.toLocaleString("en-GB");
}

export function appName(id: string): string {
  return appNames[id] ?? id;
}

function sum(values: (number | null)[]): number | null {
  const real = values.filter((value): value is number => value !== null && Number.isFinite(value) && value >= 0);
  return real.length === 0 ? null : real.reduce((all, value) => all + value, 0);
}

export function appsNow(health: HealthPage, beszel: BeszelRead | null | undefined): Apps {
  const tiles = new Map(health.groups.flatMap((group) => group.tiles).map((tile) => [tile.id, tile]));
  const sees = health.beszel;
  const all = cityApps.map((node): App => {
    const tile = tiles.get(node.id);
    const found = sees === "ok" ? (beszel?.containers.filter((container) => matchesContainer(node.id, container.name)) ?? []) : [];
    const missing = sees === "ok" && found.length === 0 && node.answering !== true;
    const state: AppState = missing ? (node.container === "always" ? "down" : "off") : tile === undefined || tile.state === "unchecked" ? "unknown" : tile.state === "problem" && (node.answering !== true || found.length > 0) ? "unwell" : tile.state === "off" ? "off" : "up";
    return { id: node.id, name: appName(node.id), district: districtOfGroup[node.group as Exclude<MapGroup, "outside">], state, mb: sum(found.map((one) => one.memoryMB)), cpu: sum(found.map((one) => one.cpu)) };
  });
  const down = all.filter((app) => app.state === "down");
  const running = all.filter((app) => app.state === "up" || app.state === "unwell").length;
  return { sees, why: health.beszelWhy, all, down, unwell: all.filter((app) => app.state === "unwell"), running, meant: running + down.length };
}

export function appsFrom(report: DoctorReport | null, beszel: BeszelRead | null | undefined): Apps {
  const seen = seeing(beszel);
  return appsNow(healthPage(report, null, seen), seen);
}

export function namesOf(apps: readonly { name: string }[]): string {
  if (apps.length === 0) return "";
  if (apps.length === 1) return apps[0].name;
  const second = apps[1].name.replace(/^The /, "the ");
  return apps.length === 2 ? `${apps[0].name} and ${second}` : `${apps[0].name}, ${second} and ${apps.length - 2} more`;
}

export function whenWords(at: string | Date, now: Date): string {
  const then = new Date(at);
  const clock = clockOf(then);
  const days = daysBetween(then, now);
  if (days === 0) return `at ${clock}`;
  if (days === 1) return `yesterday at ${clock}`;
  if (days < 6) return `on ${dayWords.format(then)} at ${clock}`;
  return `on ${dateWords.format(then)}`;
}

export function whenShort(at: string | Date, now: Date): string {
  const then = new Date(at);
  const days = daysBetween(then, now);
  if (days === 0) return `at ${clockOf(then)}`;
  if (days === 1) return "yesterday";
  return `on ${days < 6 ? dayWords.format(then) : shortDateWords.format(then).replace("Sept", "Sep")}`;
}

export function downLine(down: readonly App[], since: (id: string) => string | null, now: Date): string {
  if (down.length === 0) return "";
  const names = namesOf(down);
  const times = down.map((app) => since(app.id));
  const first = times[0];
  if (first !== null && times.every((time) => time !== null && whenWords(time, now) === whenWords(first, now))) return `${names} stopped ${whenWords(first, now)}.`;
  if (down.length === 2 && first !== null && times[1] !== null) return `${down[0].name} stopped ${whenWords(first, now)}, and ${down[1].name} ${whenWords(times[1], now)}.`;
  return `${names} ${down.length === 1 ? "isn’t" : "aren’t"} running.`;
}

export function appsBig(apps: Apps): string {
  if (apps.down.length === 0 && apps.unwell.length === 0) return apps.sees === "ok" ? "All up" : "Can’t see the apps";
  return [apps.down.length === 0 ? null : `${apps.down.length} down`, apps.unwell.length === 0 ? null : `${apps.unwell.length} unwell`].filter((part) => part !== null).join(", ");
}

export type RestartWays = { canRestart(down?: readonly string[]): boolean; setUp(): boolean };

export function toFix(down: readonly App[], ways: RestartWays | undefined): readonly [string, string] | null {
  if (down.length === 0 || ways === undefined) return null;
  if (!ways.setUp()) return ["Restarting apps", "isn’t set up yet"];
  if (ways.canRestart(down.map((app) => app.id))) return ["To fix it, say", down.length === 1 ? "“restart it”" : "“restart them”"];
  const one = down.find((app) => ways.canRestart([app.id]));
  return one === undefined ? null : ["To fix it, say", `“restart ${one.name}”`];
}
