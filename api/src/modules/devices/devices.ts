import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, rm } from "node:fs/promises";
import { dirname } from "node:path";
import { asideAt } from "../../aside.js";
import { saveAtomically } from "../auth/sessions.js";
import type { NetworkPage } from "../network/network.js";
import { londonTime } from "../notify/daily.js";
import { appLinks } from "../notify/app-links.js";
import type { Notification } from "../notify/notifier.js";
import { randomMac, readScout, seenNow, type ScoutRead } from "./scout.js";
import { defaultDevicesFile, defaultNamesFile, defaultScoutPath, isDeviceKind, mostAlertsCounted, mostNewPerLook, mostShown, mostTracked, scoutFreshMs, shownDays, type DeviceKind } from "./settings.js";
import { dayBefore, emptyState, hoursText, mergeSeen, readNames, readState, tidyDeviceName, withoutAddresses, type Names, type TrackState, type Tracked, type Unsent } from "./track.js";

export type DeviceDay = { date: string; hours: string };
export type DeviceView = {
  id: string;
  name: string;
  named: boolean;
  kind: DeviceKind;
  online: boolean | null;
  firstSeen: string | null;
  lastSeen: string | null;
  today: string | null;
  days: DeviceDay[];
  ip: string | null;
  mac: string | null;
  random: boolean | null;
};
export type ScoutView = { state: "ok" | "stale" | "failed"; why: string | null; at: string | null; ping: "off" | "ok" | "failed"; pingWhy: string | null; answered: number | null; others: string[] };
export type DevicesPage = {
  kind: "devices";
  guest: boolean;
  scout: ScoutView;
  counts: { known: number; online: number; newToday: number; named: number };
  devices: DeviceView[];
};
export type DevicesFacts = Record<string, number | string>;
export type NameResult = "ok" | "unknown" | "bad" | "not saved";
export type Devices = {
  check(): Promise<void>;
  page(guest: boolean, network?: () => Promise<NetworkPage>): Promise<DevicesPage>;
  name(id: string, name: unknown, kind: unknown): Promise<NameResult>;
  consoleOn?(): { name: string; since: string | null } | null;
  history?(): Promise<DeviceHistory>;
  forgetHistory?(): Promise<void>;
  namesAside?(): Promise<string | null>;
};
export type DeviceHistory = { devices: number; days: number; oldest: string | null };
export type DevicesOptions = {
  scoutPath?: string;
  file?: string;
  namesFile?: string;
  now?: () => number;
  makeId?: () => string;
  send?: (notification: Notification) => Promise<void>;
  joined?: () => void;
  save?: (file: string, text: string) => Promise<void>;
  log?: (facts: DevicesFacts, line: string) => void;
};

export const unnamed = "Unnamed device";

export function newDeviceAlert(count: number): Notification {
  const shown = Math.min(count, mostAlertsCounted);
  return {
    title: count === 1 ? "A new device on the home network" : `${shown}${count > mostAlertsCounted ? "+" : ""} new devices on the home network`,
    message: count === 1 ? "A device the hub hasn't seen before joined the home network. Name it in the app, under Around the house." : "Devices the hub hasn't seen before joined the home network. Name them in the app, under Around the house.",
    tags: "satellite",
    priority: 3,
    click: appLinks.everyDevice,
  };
}

export function floodAlert(): Notification {
  return {
    title: "Many new devices on the home network: possible flood",
    message: `More than ${mostNewPerLook} devices the hub hasn't seen before joined today. It could be a party, or someone on the Wi-Fi faking devices. Named devices are always kept, at most ${mostNewPerLook} new ones are added each look, and there are no more new-device alerts today.`,
    tags: "warning",
    priority: 4,
    click: appLinks.everyDevice,
  };
}

type Hint = { name: string; guestName: string; kind: DeviceKind };

function hintsOf(page: NetworkPage | null): Map<string, Hint> {
  const hints = new Map<string, Hint>();
  if (page === null) return hints;
  for (const device of page.devices) {
    if (device.name === "" || device.addresses.includes(device.name)) continue;
    for (const address of device.addresses) if (!hints.has(address)) hints.set(address, { name: tidyDeviceName(device.name), guestName: tidyDeviceName(withoutAddresses(device.name)), kind: device.kind });
  }
  return hints;
}

export function scoutView(read: ScoutRead | null, now: number): ScoutView {
  if (read === null) return { state: "failed", why: "The hub hasn't read the scout's file yet", at: null, ping: "off", pingWhy: null, answered: null, others: [] };
  if (read.state === "failed") return { state: "failed", why: read.why, at: null, ping: "off", pingWhy: null, answered: null, others: [] };
  const neighWhy = read.neigh === null ? "The scout's file has no neighbour table" : read.neigh.ok ? null : read.neigh.why;
  const stale = now - Date.parse(read.at) > scoutFreshMs;
  const ping = read.ping === null ? "off" : read.ping.ok ? "ok" : "failed";
  return {
    state: neighWhy !== null ? "failed" : stale ? "stale" : "ok",
    why: neighWhy ?? (stale ? "The scout hasn't written for a while: see home-hub-scout@<user>.timer" : null),
    at: read.at,
    ping,
    pingWhy: read.ping !== null && !read.ping.ok ? read.ping.why : null,
    answered: read.ping !== null && read.ping.ok ? read.ping.answered.length : null,
    others: read.others,
  };
}

export function devicesPage(state: TrackState, names: Names, read: ScoutRead | null, hints: Map<string, Hint>, guest: boolean, now: number): DevicesPage {
  const scout = scoutView(read, now);
  const fresh = scout.state === "ok";
  const online = new Set(fresh && read !== null ? seenNow(read).map((entry) => entry.mac) : []);
  const today = londonTime(new Date(now)).day;
  const days = Array.from({ length: shownDays }, (_, i) => dayBefore(today, shownDays - 1 - i));
  const newestAt = new Map<string, string>();
  for (const { ip, lastSeen } of state.devices) if (lastSeen > (newestAt.get(ip) ?? "")) newestAt.set(ip, lastSeen);
  const view = (device: Tracked): DeviceView => {
    const own = names[device.id];
    const hint = device.lastSeen === newestAt.get(device.ip) ? hints.get(device.ip) : undefined;
    return {
      id: device.id,
      name: own?.name ?? ((guest ? hint?.guestName : hint?.name) || unnamed),
      named: own !== undefined,
      kind: own?.kind ?? hint?.kind ?? "other",
      online: fresh ? online.has(device.mac) : null,
      firstSeen: guest ? null : device.firstSeen,
      lastSeen: guest ? null : device.lastSeen,
      today: guest ? null : hoursText(device.days[today]),
      days: guest ? [] : days.map((date) => ({ date, hours: hoursText(device.days[date]) })),
      ip: guest ? null : device.ip,
      mac: guest ? null : device.mac,
      random: guest ? null : randomMac(device.mac),
    };
  };
  const all = state.devices.map(view);
  all.sort((a, b) => Number(b.online === true) - Number(a.online === true) || Number(b.named) - Number(a.named) || ((b.lastSeen ?? "") < (a.lastSeen ?? "") ? -1 : (b.lastSeen ?? "") > (a.lastSeen ?? "") ? 1 : 0));
  const startOfToday = state.devices.filter((device) => londonTime(new Date(device.firstSeen)).day === today).length;
  return {
    kind: "devices",
    guest,
    scout,
    counts: { known: state.devices.length, online: all.filter((device) => device.online === true).length, newToday: startOfToday, named: state.devices.filter((device) => names[device.id] !== undefined).length },
    devices: all.slice(0, mostShown),
  };
}

const setAside = (file: string) => rename(file, `${file}.bad`).catch(() => undefined);

async function readText(file: string): Promise<string | null> {
  try {
    return await readFile(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export function createDevices(options: DevicesOptions = {}): Devices {
  const scoutPath = options.scoutPath ?? defaultScoutPath;
  const file = options.file ?? defaultDevicesFile;
  const namesFile = options.namesFile ?? defaultNamesFile;
  const now = options.now ?? Date.now;
  const makeId = options.makeId ?? (() => randomBytes(6).toString("hex"));
  const save =
    options.save ??
    (async (path: string, text: string) => {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await saveAtomically(path, text);
    });
  const log = options.log ?? (() => undefined);
  let state: TrackState | null = null;
  let names: Names | null = null;
  let latest: ScoutRead | null = null;
  const onSince = new Map<string, string>();
  let today: { day: string; added: number; flood: boolean } | null = null;
  let queue: Promise<unknown> = Promise.resolve();

  const serial = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };

  const loaded = async (): Promise<{ state: TrackState; names: Names }> => {
    if (state === null) {
      const text = await readText(file).catch(async () => {
        log({ event: "unreadable" }, "the devices file couldn't be read, so it's kept as .bad and the hub starts again");
        await setAside(file);
        return null;
      });
      const read = text === null ? null : readState(text);
      if (text !== null && read === null) {
        log({ event: "bad file" }, "the devices file wasn't the right shape, so it's kept as .bad and the hub starts again");
        await setAside(file);
      }
      state = read ?? emptyState;
    }
    if (names === null) {
      const text = await readText(namesFile).catch(() => "");
      const read = text === null ? null : readNames(text);
      if (text !== null && read === null) {
        log({ event: "bad names" }, "the device names file couldn't be read, so it's kept as .bad and no names are shown");
        await setAside(namesFile);
      }
      names = read ?? {};
    }
    return { state, names };
  };

  const check = () =>
    serial(async () => {
      const held = await loaded();
      const before = held.state;
      const read = await readScout(scoutPath, now());
      latest = read;
      const online = read.state === "ok" && now() - Date.parse(read.at) <= scoutFreshMs ? new Set(seenNow(read).map((entry) => entry.mac)) : new Set<string>();
      for (const mac of [...onSince.keys()]) if (!online.has(mac)) onSince.delete(mac);
      if (read.state === "ok") for (const mac of online) if (!onSince.has(mac)) onSince.set(mac, read.at);
      if (read.state !== "ok" || read.at === before.scoutAt || read.neigh === null || !read.neigh.ok) return;
      if (now() - Date.parse(read.at) > scoutFreshMs) return;
      const merged = mergeSeen(before, seenNow(read), read.at, makeId, new Set(Object.keys(held.names)));
      const day = londonTime(new Date(read.at)).day;
      if (today === null || today.day !== day) today = { day, added: 0, flood: false };
      today.added += merged.added;
      const flooding = merged.heldBack > 0 || today.added > mostNewPerLook;
      const waiting = before.unsent ?? { added: 0, flood: false };
      let unsent: Unsent = { added: flooding ? 0 : Math.min(waiting.added + merged.added, mostTracked), flood: waiting.flood || (flooding && !today.flood) };
      const keep = async () => {
        state = { ...merged.state, ...(options.send === undefined || (unsent.added === 0 && !unsent.flood) ? {} : { unsent }) };
        try {
          await save(file, `${JSON.stringify(state)}\n`);
        } catch {
          log({ event: "not saved" }, "the devices file couldn't be saved");
        }
      };
      await keep();
      log({ event: "looked", known: merged.state.devices.length, seen: seenNow(read).length, added: merged.added, heldBack: merged.heldBack, dropped: read.neigh.dropped }, "looked at the scout's file");
      if (merged.added > 0) options.joined?.();
      if (flooding && !today.flood) {
        today.flood = true;
        log({ event: "flood", addedToday: today.added, heldBack: merged.heldBack }, `more than ${mostNewPerLook} new devices today, so one possible-flood alert and no more new-device alerts today`);
      }
      if (options.send === undefined || (unsent.added === 0 && !unsent.flood)) return;
      const due = unsent;
      if (due.flood) {
        await options.send(floodAlert()).then(
          () => void (unsent = { ...unsent, flood: false }),
          () => log({ event: "not sent" }, "the possible-flood alert couldn't be sent, so it's tried again at the next look"),
        );
      }
      if (due.added > 0) {
        await options.send(newDeviceAlert(due.added)).then(
          () => void (unsent = { ...unsent, added: 0 }),
          () => log({ event: "not sent" }, "the new device alert couldn't be sent, so it's tried again at the next look"),
        );
      }
      if (unsent !== due) await keep();
    });

  return {
    check,
    async page(guest, network) {
      if (latest === null) await check();
      const held = await loaded();
      const read = network === undefined ? null : await network().catch(() => null);
      return devicesPage(held.state, held.names, latest, hintsOf(read), guest, now());
    },
    namesAside: () => asideAt(namesFile),
    consoleOn() {
      const held = state;
      const own = names;
      if (held === null || own === null || scoutView(latest, now()).state !== "ok") return null;
      const since = held.devices.filter((device) => own[device.id]?.kind === "console" && onSince.has(device.mac)).map((device) => onSince.get(device.mac) ?? "").sort()[0];
      return since === undefined ? null : { name: "", since: since === "" ? null : since };
    },
    history() {
      return serial(async () => {
        const held = (await loaded()).state;
        const dates = held.devices.flatMap((device) => Object.keys(device.days));
        return { devices: held.devices.filter((device) => Object.keys(device.days).length > 0).length, days: dates.length, oldest: dates.length === 0 ? null : (dates.sort()[0] as string) };
      });
    },
    forgetHistory() {
      return serial(async () => {
        const held = (await loaded()).state;
        const next: TrackState = { ...held, devices: held.devices.map((device) => ({ ...device, days: {} })) };
        await save(file, `${JSON.stringify(next)}\n`);
        state = next;
        await rm(`${file}.bad`, { force: true }).catch(() => undefined);
        log({ event: "forgot history", known: next.devices.length }, "the devices' hours online were forgotten");
      });
    },
    name(id, name, kind) {
      return serial(async () => {
        const held = await loaded();
        if (typeof name !== "string" || (kind !== undefined && !isDeviceKind(kind))) return "bad";
        const tidy = tidyDeviceName(name);
        if (name.trim() !== "" && tidy === "") return "bad";
        if (!held.state.devices.some((device) => device.id === id)) return "unknown";
        const next: Names = { ...held.names };
        if (tidy === "") delete next[id];
        else next[id] = { name: tidy, kind: isDeviceKind(kind) ? kind : (held.names[id]?.kind ?? "other") };
        try {
          await save(namesFile, `${JSON.stringify(next)}\n`);
        } catch {
          log({ event: "names not saved" }, "the device names file couldn't be saved");
          return "not saved";
        }
        names = next;
        log({ event: "named", named: Object.keys(next).length }, "a device was named");
        return "ok";
      });
    },
  };
}
