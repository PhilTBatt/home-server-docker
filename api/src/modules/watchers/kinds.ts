import { unseenCharacters } from "../../unseen.js";
import { couldBeSecret, isPlain } from "../expiry/list.js";
import type { Finished } from "../media/routes.js";
import { appLinks } from "../notify/app-links.js";
import type { Notification } from "../notify/notifier.js";
import { describeTrain, sameTrain, trainExpiredMessage, trainKey, trainNotification, type TrainReading, type TrainWatch } from "./train.js";

export const kinds = ["download-finished", "disk-free-below", "service-answering"] as const;
export const services = ["qbittorrent", "jellyfin"] as const;

export type Kind = (typeof kinds)[number];
export type Service = (typeof services)[number];

export type WatchFor = { kind: "download-finished"; name: string } | { kind: "disk-free-below"; percent: number } | { kind: "service-answering"; service: Service } | TrainWatch;

export type Asked = { watch: WatchFor; hours: number; until?: number; then?: string };

export type Disk = { freeGB: number; totalGB: number };

export type Readings = {
  finished?: Finished[];
  disk?: Disk;
  answering?: Partial<Record<Service, boolean>>;
  trains?: Map<string, TrainReading>;
  at?: number;
};

export const nameShortest = 2;
export const nameLongest = 40;
export const thenShortest = 3;
export const thenLongest = 200;
export const thenOff = "Doing something when it happens is switched off: it needs REMINDERS_LATER=on in api/.env";
export const percentLowest = 1;
export const percentHighest = 99;
export const hoursDefault = 24;
export const hoursLongest = 7 * 24;

const serviceNames: Record<Service, string> = { qbittorrent: "qBittorrent", jellyfin: "Jellyfin" };
const fieldOf: Record<Kind, string> = { "download-finished": "name", "disk-free-below": "percent", "service-answering": "service" };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isWhole(value: unknown, lowest: number, highest: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= lowest && value <= highest;
}

function readThen(value: unknown): string | { refused: string } {
  if (typeof value !== "string" || value.length < thenShortest || value.length > thenLongest || value.trim() !== value || new RegExp(unseenCharacters.source, "u").test(value)) return { refused: `then must be ${thenShortest} to ${thenLongest} characters of plain words, with no line breaks` };
  if (couldBeSecret(value)) return { refused: "then was refused because it could be a key or token" };
  return value;
}

export function readAsked(body: unknown, act = false): Asked | { refused: string } {
  if (!isObject(body)) return { refused: "Send a JSON object with a kind" };
  const kind = kinds.find((known) => known === body.kind);
  if (kind === undefined) return { refused: `kind must be one of ${kinds.join(", ")}` };
  const field = fieldOf[kind];
  if (body.then !== undefined && !act) return { refused: thenOff };
  if (Object.keys(body).some((key) => key !== "kind" && key !== "hours" && key !== field && key !== "then")) return { refused: `A ${kind} watcher takes only ${act ? `kind, ${field}, hours and then` : `kind, ${field} and hours`}` };
  const then = body.then === undefined ? null : readThen(body.then);
  if (then !== null && typeof then !== "string") return then;
  const plus = then === null ? {} : { then };
  if (body.hours !== undefined && !isWhole(body.hours, 1, hoursLongest)) return { refused: `hours must be a whole number from 1 to ${hoursLongest}` };
  const hours = body.hours === undefined ? hoursDefault : body.hours;
  if (kind === "download-finished") {
    const name = body.name;
    if (typeof name !== "string" || name.length < nameShortest || !isPlain(name, nameLongest) || name.includes("  ")) return { refused: `name must be ${nameShortest} to ${nameLongest} characters of letters, digits, single spaces and ' - . , ( ) & / + : _, with no space at either end` };
    if (couldBeSecret(name)) return { refused: "name was refused because it could be a key or token" };
    return { watch: { kind, name }, hours, ...plus };
  }
  if (kind === "disk-free-below") {
    if (!isWhole(body.percent, percentLowest, percentHighest)) return { refused: `percent must be a whole number from ${percentLowest} to ${percentHighest}` };
    return { watch: { kind, percent: body.percent }, hours, ...plus };
  }
  const service = services.find((known) => known === body.service);
  if (service === undefined) return { refused: `service must be one of ${services.join(", ")}` };
  return { watch: { kind, service }, hours, ...plus };
}

export function sameWatch(a: WatchFor, b: WatchFor): boolean {
  if (a.kind === "download-finished" && b.kind === "download-finished") return a.name.toLowerCase() === b.name.toLowerCase();
  if (a.kind === "disk-free-below" && b.kind === "disk-free-below") return a.percent === b.percent;
  if (a.kind === "service-answering" && b.kind === "service-answering") return a.service === b.service;
  if (a.kind === "train-due" && b.kind === "train-due") return sameTrain(a, b);
  return false;
}

export function describe(watch: WatchFor): string {
  if (watch.kind === "download-finished") return `a download matching "${watch.name}" to finish`;
  if (watch.kind === "disk-free-below") return `free disk space to fall below ${watch.percent}%`;
  if (watch.kind === "train-due") return describeTrain(watch);
  return `${serviceNames[watch.service]} to answer`;
}

export function sourceOf(watch: WatchFor): string {
  if (watch.kind === "download-finished") return "qBittorrent";
  if (watch.kind === "disk-free-below") return "the disk";
  if (watch.kind === "train-due") return "Realtime Trains";
  return serviceNames[watch.service];
}

export function freePercent(disk: Disk): number | null {
  return disk.totalGB > 0 ? (disk.freeGB / disk.totalGB) * 100 : null;
}

export function happened(watch: WatchFor, createdAt: number, readings: Readings): boolean | null {
  if (watch.kind === "download-finished") {
    if (readings.finished === undefined) return null;
    const fragment = watch.name.toLowerCase();
    const since = Math.floor(createdAt / 1000) * 1000;
    return readings.finished.some((download) => download.completedAt >= since && download.name.toLowerCase().includes(fragment));
  }
  if (watch.kind === "disk-free-below") {
    if (readings.disk === undefined) return null;
    const free = freePercent(readings.disk);
    return free === null ? null : free < watch.percent;
  }
  if (watch.kind === "train-due") return readings.trains?.get(trainKey(watch))?.due ?? null;
  const answering = readings.answering?.[watch.service];
  return answering === undefined ? null : answering;
}

export function firedNotification(watch: WatchFor, readings: Readings): Notification {
  if (watch.kind === "download-finished") return { title: "Home Hub: download finished", message: `A download matching "${watch.name}" has finished.`, tags: "bell", click: appLinks.downloads };
  if (watch.kind === "disk-free-below") {
    const disk = readings.disk ?? { freeGB: 0, totalGB: 0 };
    const free = Math.floor(freePercent(disk) ?? 0);
    return { title: `Home Hub: free disk space below ${watch.percent}%`, message: `Free disk space is down to ${disk.freeGB} of ${disk.totalGB} GB (${free}%), below the ${watch.percent}% you asked about.`, tags: "bell", click: appLinks.health };
  }
  if (watch.kind === "train-due") return trainNotification(watch, readings.trains?.get(trainKey(watch)), readings.at ?? Date.now());
  const name = serviceNames[watch.service];
  return { title: `Home Hub: ${name} is answering`, message: `${name} answered the hub's check.`, tags: "bell", click: appLinks.health };
}

export function expiredNotification(watch: WatchFor, hours: number, unread: boolean): Notification {
  const span = hours % 24 === 0 ? `${hours / 24} day${hours === 24 ? "" : "s"}` : `${hours} hour${hours === 1 ? "" : "s"}`;
  if (watch.kind === "train-due") return { title: "Home Hub: stopped watching", message: trainExpiredMessage(watch, unread), tags: "hourglass", priority: 2, click: appLinks.watching };
  const lastCheck = unread ? ` The last check couldn't read ${sourceOf(watch)}.` : "";
  return { title: "Home Hub: stopped watching", message: `Stopped watching for ${describe(watch)}: it didn't happen within ${span}.${lastCheck}`, tags: "hourglass", priority: 2, click: appLinks.watching };
}
