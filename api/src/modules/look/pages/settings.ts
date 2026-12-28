import type { ConnectionsPage, ConnectionsPageRow } from "../../wall/connections.js";
import type { SettingsPage } from "../../settings/page.js";
import type { WifiPage } from "../../wifi/wifi.js";
import { switchesTaken } from "../asks.js";
import { comesUpItself, type ListedView } from "../listed.js";
import { daysBetween } from "../media-words.js";
import { bodyOf, clockOf, emptyBody, failedBody, pageOf, rowValueMost, within } from "../parts.js";
import type { LookBody, LookReader, LookTone } from "../types.js";

export type SlowOne = { id: string; ms: number };
export type LastFlip = { name: string; others: number };
export type SettingsParts = {
  connections?: () => Promise<ConnectionsPage>;
  slowest?: () => SlowOne | null;
  switches: (now: Date) => SettingsPage | null;
  changed?: () => LastFlip | null;
  wifi?: (guest: boolean) => WifiPage;
  listed: (guest: boolean) => ListedView;
  most?: (now: Date) => Promise<string | null>;
  asks?: (now: Date) => boolean;
};

export type LinkCell = { name: string; line: string; state: "ok" | "bad" | "look" | "waiting" };
export type SwitchCell = { name: string; line: string; share: number };
export type PagesCell = { name: string; tone: LookTone; pages: { name: string; open: string; star?: true }[] };

export const mostLinks = 18;
export const mostLinkName = 16;
const cardNames: Readonly<Record<string, string>> = { spotifycovers: "Album covers", nasa: "Space station" };
const theNames: Readonly<Record<string, string>> = { trains: "The trains", tfgm: "The trams", planes: "The planes", bins: "The bin days", ntfy: "Phone alerts", naptan: "Station places", youtube: "YouTube’s pictures", ghcr: "GitHub’s images", spotifycovers: "Album covers" };
export const shortKinds: Readonly<Record<string, string>> = { scenes: "Maps and the city", media: "Music and films", games: "Games and parties", house: "The house", watching: "Alerts and health", safety: "Logins and privacy", making: "Cards and pages", lab: "Experiments" };
export const mostKind = 18;
const quietWhys: Readonly<Record<string, string>> = { "the key or sign-in was refused": "sign-in refused", "it said the hub asked too often": "asked too often", "the service had a problem at its end": "broken their end", "it gave an answer the hub didn't expect": "odd answer" };

export function shortName(name: string): string {
  return name.replace(/\s*\(.*\)\s*$/, "").replace(/'/g, "’").trim();
}

export function cardName(row: Pick<ConnectionsPageRow, "id" | "name">): string {
  return Object.hasOwn(cardNames, row.id) ? cardNames[row.id] : shortName(row.name);
}

function subject(row: ConnectionsPageRow): { name: string; many: boolean } {
  return Object.hasOwn(theNames, row.id) ? { name: theNames[row.id], many: true } : { name: shortName(row.name), many: false };
}

export function whenOf(at: string, now: Date, month: "long" | "short" = "long"): string {
  const then = new Date(at);
  const days = daysBetween(then, now);
  if (days === 0) return clockOf(then);
  return days === 1 ? "yesterday" : then.toLocaleDateString("en-GB", { timeZone: "Europe/London", day: "numeric", month }).replace(/Sept$/, "Sep");
}

export function secondsWords(ms: number): string {
  return ms < 50 ? "under 0.1\u00a0s" : `${(ms / 1000).toFixed(1)}\u00a0s`;
}

function brokenWords(row: ConnectionsPageRow): string {
  const { name, many } = subject(row);
  const why = row.lastFailure === null ? undefined : quietWhys[row.lastFailure];
  return why === undefined ? `${name} ${many ? "aren’t" : "isn’t"} answering.` : `${name}: ${why}.`;
}

function cellOf(row: ConnectionsPageRow, now: Date): LinkCell {
  const name = cardName(row);
  if (row.state === "failing") return { name, line: (row.lastFailure === null ? undefined : quietWhys[row.lastFailure]) ?? "not answering", state: "bad" };
  if (row.state === "waiting" || row.lastOkAt === null) return { name, line: "not asked yet", state: "waiting" };
  if (row.needsLook) return { name, line: lookWords(row), state: "look" };
  return { name, line: `answered ${whenOf(row.lastOkAt, now, "short")}`.replace("answered yesterday", "yesterday"), state: "ok" };
}

function lookWords(row: ConnectionsPageRow): string {
  if (row.expiry !== null && row.expiry.overdue) return "key’s run out";
  if (row.expiry !== null && row.expiry.near) return `key ends in ${row.expiry.daysLeft}\u00a0${row.expiry.daysLeft === 1 ? "day" : "days"}`;
  return row.limit?.near === true ? "limit nearly used" : "needs a look";
}

function lookRow(row: ConnectionsPageRow): string {
  const left = row.expiry?.overdue === true ? "run out" : row.expiry?.near === true ? `${row.expiry.daysLeft}\u00a0${row.expiry.daysLeft === 1 ? "day" : "days"}` : row.limit?.near === true ? "nearly used up" : "a look";
  return `${cardName(row)}, ${left}`;
}

function restOf(cells: readonly LinkCell[]): LinkCell {
  const name = `And ${cells.length} more`;
  const bad = cells.filter((cell) => cell.state === "bad" || cell.state === "look").length;
  const later = cells.filter((cell) => cell.state === "waiting").length;
  if (bad > 0) return { name, line: `${bad} ${bad === 1 ? "needs" : "need"} a look`, state: "look" };
  return later > 0 ? { name, line: `${later} not asked yet`, state: "waiting" } : { name, line: "all answering", state: "ok" };
}

export function connectionsBody(page: ConnectionsPage, slowest: SlowOne | null, now: Date): LookBody {
  const on = page.rows.filter((row) => row.state !== "off");
  const kick = "Connections";
  if (page.counts === null || on.length === 0) return emptyBody({ kick, big: "Nothing’s on", sub: "Services outside the house show here once one’s switched on.", tone: "jarvis" });
  const { ok, waiting } = page.counts;
  const failing = on.filter((row) => row.state === "failing");
  const asked = on.length - waiting;
  const more = failing.length > 1 ? ` ${failing.length - 1} more ${failing.length === 2 ? "isn’t" : "aren’t"} right either.` : "";
  const later = waiting === 0 || asked === 0 ? "" : ` ${waiting} not asked yet.`;
  const look = on.find((row) => row.needsLook && row.state !== "failing");
  const lastOk = on.flatMap((row) => (row.lastOkAt === null ? [] : [row.lastOkAt])).sort().at(-1);
  const slow = slowest === null ? undefined : on.find((row) => row.id === slowest.id);
  const cells = on.map((row) => cellOf(row, now));
  return bodyOf({
    kick,
    big: asked === 0 ? "Nothing asked yet" : failing.length === 0 ? `${ok} answering` : `${ok} of ${asked} answering`,
    sub: asked === 0 ? `Nothing’s been asked since I restarted${page.since === null ? "" : ` at ${clockOf(page.since)}`}.` : `${failing.length > 0 ? `${brokenWords(failing[0])}${more}` : waiting > 0 ? "Everything asked so far is answering." : asked === 1 ? "It’s answering." : "They’re all answering."}${later}`,
    tone: failing.length > 0 ? "next" : "jarvis",
    rows: [["Slowest", slow === undefined || slowest === null ? null : `${cardName(slow)}, ${secondsWords(slowest.ms)}`], ["Needs a look", look !== undefined ? lookRow(look) : failing.length > 0 ? null : "nothing"], ["Last answer", lastOk === undefined ? null : whenOf(lastOk, now)]],
    draw: { kind: "links", cells: cells.length > mostLinks ? [...cells.slice(0, mostLinks - 1), restOf(cells.slice(mostLinks - 1))] : cells },
  });
}

export function flipExample(page: SettingsPage): string | null {
  const rows = page.hub.groups.filter((group) => group.id !== "safety").flatMap((group) => group.rows).filter((row) => row.flip !== null && row.say !== null && !switchesTaken.includes(row.key));
  const row = rows.find((one) => one.on && one.tap && one.warning === null) ?? rows.find((one) => one.on) ?? rows[0];
  return row === undefined ? null : `turn ${row.on ? "off" : "on"} ${row.say}`;
}

export function switchesBody(page: SettingsPage, changed: LastFlip | null, canAsk: boolean): LookBody {
  const his = page.jarvis;
  const cells: SwitchCell[] = page.hub.groups.filter((group) => group.rows.length > 0).map((group) => ({ name: shortKinds[group.id] ?? group.name, line: `${group.on} of ${group.rows.length} on`, share: group.on / group.rows.length }));
  if (his !== null && his.on + his.off > 0) cells.push({ name: "Jarvis’s own", line: `${his.on} of ${his.on + his.off} on`, share: his.on / (his.on + his.off) });
  const example = canAsk ? flipExample(page) : null;
  return bodyOf({
    kick: "Switches",
    big: `${page.hub.on + (his?.on ?? 0)} on`,
    sub: example === null ? "Your phone’s Switches page has every one by name." : `Say “${example}”. He’ll ask first.`,
    tone: "watch",
    rows: [["Changed last", changed === null ? null : `${changed.name}${changed.others > 0 ? ` and ${changed.others} more` : ""}`], ["Asks first", example === null ? null : "every one"], ["Guests", "can’t see this"]],
    draw: { kind: "switches", cells },
  });
}

export function wifiBody(page: WifiPage | null): LookBody {
  const kick = "For guests";
  if (page === null || page.state === "failed") return bodyOf({ state: "failed", tone: "stone", kick, big: "No code just now", sub: "Couldn’t make the code. I’ll try again.", rows: [] });
  if (page.state === "guest-only") return emptyBody({ kick, big: "Join the Wi‑Fi", sub: "Turn on guest mode and the code shows here.", tone: "next", rows: [["Shows when", "guest mode’s on"]] });
  return bodyOf({ kick, big: "Join the Wi‑Fi", sub: `Point your phone’s camera at it. The network’s called ${page.network}.`, tone: "next", rows: [["Network", (page.network?.length ?? 0) > rowValueMost ? null : page.network], ["Shows when", "guest mode’s on"], ["Say", "“show me the Wi‑Fi”"]], draw: { kind: "code", size: page.size, rows: page.rows } });
}

const numberWords = ["None", "One", "Two", "Three", "Four", "Five", "Six"];

export function pagesBody(view: ListedView, most: string | null): LookBody {
  const cells: PagesCell[] = view.groups.map((group) => ({ name: group.name, tone: group.tone, pages: group.pages.map((page) => ({ name: page.title, open: page.id, ...(page.star === true ? { star: true as const } : {}) })) }));
  return bodyOf({
    kick: "Every page",
    big: `${view.there}\u00a0${view.there === 1 ? "page" : "pages"}`,
    sub: `And ${(numberWords[comesUpItself.length] ?? String(comesUpItself.length)).toLowerCase()} that come up by themselves.`,
    tone: "civic",
    rows: [["You open most", most], ["Comes up itself", String(comesUpItself.length)], ["Switched off", String(view.off)]],
    draw: { kind: "pages", cells },
  });
}

export function settingsLook(parts: SettingsParts): LookReader | undefined {
  return async (ask) => {
    const wifiAsked = parts.wifi !== undefined && (ask.guest || ask.tab === "wifi");
    const wifiNow = async () => (parts.wifi as NonNullable<SettingsParts["wifi"]>)(ask.guest);
    const wifi = wifiAsked ? { id: "wifi", name: "Join the Wi‑Fi", body: wifiBody(await within(wifiNow())) } : null;
    const frame = { id: "settings", title: "Settings", under: ask.guest ? "Get on the Wi‑Fi" : "What’s connected and what’s on", now: ask.now, guest: ask.guest };
    if (ask.guest) return pageOf({ ...frame, tabs: [wifi] });
    const [page, most] = await Promise.all([within(parts.connections?.()), within(parts.most?.(ask.now))]);
    const switches = parts.switches(ask.now);
    return pageOf({
      ...frame,
      tabs: [
        parts.connections !== undefined && { id: "settings", name: "Connections", body: page === null ? failedBody("the hub") : connectionsBody(page, parts.slowest?.() ?? null, ask.now) },
        switches !== null && { id: "switches", name: "Switches", body: switchesBody(switches, parts.changed?.() ?? null, parts.asks?.(ask.now) === true) },
        wifi,
        { id: "pages", name: "Every page", body: pagesBody(parts.listed(false), most) },
      ],
    });
  };
}
