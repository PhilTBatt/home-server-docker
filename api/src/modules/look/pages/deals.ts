import type { DealPage, DealPageRow } from "../../deals/page.js";
import type { GuideStep } from "../../deals/guides.js";
import { isElectronics } from "../../deals/searches.js";
import { dayOf, sinceClock } from "../media-words.js";
import { bodyOf, cut, emptyBody, failedBody, pageOf, within, wordsOf } from "../parts.js";
import type { LookBody, LookReader, LookTone, LookWords } from "../types.js";

export const bestShown = 6;
export const groupsShown = 4;
export const closeWithin = 15;
export const furthest = 50;
export const otherBits = "Other bits";
export const nameMost = 40;

export type DealsLookParts = { page?: () => Promise<DealPage | null>; alertsToday?: () => number | null };
export type DealRow = { key: string; name: string; price: string; yours: string; under: number; words: string };
export type DealOne = { name: string; price: string | null; tone: LookTone; at: number | null; steps: { at: number; to: number; words: string }[]; from: string; when: string };
export type DealDot = { key: string; under: number };

const groupNames: Record<string, string> = { "whole pc": "PCs", server: "Servers", cpu: "Processors", motherboard: "Motherboards", ram: "Memory", storage: "Storage", graphics: "Graphics", "power supply": "Power supplies", case: "Cases", cooling: "Cooling", network: "Network", expansion: "Cards to add", ups: "Battery backup", electronics: "Electronics" };
const months = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", month: "long" });
const days = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "numeric", month: "long" });

const whole = new Intl.NumberFormat("en-GB");
const withPence = new Intl.NumberFormat("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function poundsOf(pence: number): string {
  return `£${(pence % 100 === 0 ? whole : withPence).format(pence / 100)}`;
}

export function apartWords(under: number): string {
  return under === 0 ? "At your price" : under > 0 ? `${under}% under` : `${-under}% over`;
}

function priced(row: DealPageRow): row is DealPageRow & { best: number; under: number; guide: number } {
  return row.best !== null && row.under !== null && row.guide !== null;
}

function worthIt(row: DealPageRow): boolean {
  return row.verdict === "great" || row.verdict === "under";
}

function worthCount(page: DealPage): number {
  return page.rows.filter((row) => priced(row) && worthIt(row) && !row.snoozed).length;
}

function dayWords(day: string, now: Date): string {
  const at = new Date(`${day}T12:00:00Z`);
  return `${days.format(at)}${at.getUTCFullYear() === now.getUTCFullYear() ? "" : ` ${at.getUTCFullYear()}`}`;
}

function asOf(row: Pick<DealPageRow, "checked">, now: Date): string | null {
  return row.checked === null || dayOf(Date.parse(row.checked)) === dayOf(now) ? null : sinceClock(row.checked, now);
}

export function wordsFor(row: DealPageRow, now: Date): LookWords {
  const since = row.history.at(-1)?.from;
  const link: [string, string | null] = ["The link", row.matches === null || row.matches === 0 ? null : "is on your phone"];
  const rows: [string, string | null][] = [["Your price", row.guide === null ? "not set yet" : poundsOf(row.guide)], ["Since", row.guide === null || since === undefined ? null : dayWords(since, now)], link];
  const kick = row.name;
  if (row.matches === null) return wordsOf({ kick, big: "Not checked", sub: row.problem ? "I couldn’t look for this one. Your phone says why, under Deals." : "I haven’t had an answer for it in the last six hours.", rows });
  if (row.matches === 0) return wordsOf({ kick, big: "Nothing listed", sub: row.problem ? "There was none when I last looked. I can’t look just now, and your phone says why." : `I looked and there’s none just now. ${row.snoozed ? "It’s snoozed." : isElectronics(row) ? "I don’t buzz you for these." : "I’ll buzz you when one turns up."}`, rows });
  if (row.best === null) return wordsOf({ kick, big: "Check the options", sub: `${row.matches} listed, but the price depends on which one you pick.`, rows });
  const when = asOf(row, now);
  const of = `${row.matches === 1 ? "The only one listed" : `The cheapest of ${row.matches}`}${when === null ? "" : ` at ${when}`}.`;
  if (!priced(row)) return wordsOf({ kick, big: poundsOf(row.best), sub: `${of} You haven’t set a price for it, so I can’t say if it’s good.`, rows });
  const apart = row.under === 0 ? "Right at your price." : `${apartWords(row.under)} your price.`;
  return wordsOf({ kick, big: poundsOf(row.best), sub: `${apart} ${of}${row.under < 0 && !row.snoozed && !row.problem && !isElectronics(row) ? " I’ll buzz you when a cheaper one turns up." : ""}`, rows });
}

export function toneFor(row: DealPageRow): LookTone {
  return worthIt(row) ? "watch" : row.under !== null && row.under >= -closeWithin ? "next" : "soft";
}

export function oneOf(row: DealPageRow, now: Date): DealOne {
  const steps: GuideStep[] = row.guide === null ? [] : row.history.length > 0 ? row.history : [];
  const starts = steps.map((step) => Date.parse(`${step.from}T00:00:00Z`));
  const first = starts[0] ?? now.getTime();
  const long = Math.max(1, now.getTime() - first);
  const at = (time: number) => Math.round(Math.max(0, Math.min(1, (time - first) / long)) * 1000) / 1000;
  const all = [...steps.map((step) => step.pence), ...(row.guide === null ? [] : [row.guide]), ...(row.best === null ? [] : [row.best])];
  const low = all.length === 0 ? 0 : Math.min(...all);
  const high = all.length === 0 ? 1 : Math.max(...all);
  const level = (pence: number) => (high === low ? 0.5 : Math.round(((pence - low) / (high - low)) * 1000) / 1000);
  const last = asOf(row, now);
  const drawn = steps.length > 0 ? steps.map((step, index) => ({ at: at(starts[index]), to: level(step.pence), words: poundsOf(step.pence) })) : row.guide === null ? [] : [{ at: 0, to: level(row.guide), words: poundsOf(row.guide) }];
  return { name: cut(row.name, nameMost), price: row.best === null ? null : poundsOf(row.best), tone: toneFor(row), at: row.best === null ? null : level(row.best), steps: drawn, from: steps.length === 0 || long < 20 * 86_400_000 ? "" : months.format(new Date(first)), when: last === null ? "cheapest right now" : `cheapest at ${last}` };
}

function rowOf(row: DealPageRow & { best: number; under: number; guide: number }): DealRow {
  return { key: row.id, name: cut(row.name, nameMost), price: poundsOf(row.best), yours: `your ${poundsOf(row.guide)}`, under: row.under, words: apartWords(row.under) };
}

export function groupsOf(rows: readonly DealPageRow[]): { name: string; dots: DealDot[] }[] {
  const held = new Map<string, DealDot[]>();
  for (const row of rows) {
    if (!priced(row)) continue;
    const name = row.group === null ? otherBits : (groupNames[row.group] ?? otherBits);
    held.set(name, [...(held.get(name) ?? []), { key: row.id, under: Math.max(-furthest, Math.min(furthest, row.under)) }]);
  }
  const loose = held.get(otherBits) ?? [];
  held.delete(otherBits);
  const named = [...held].map(([name, dots]) => ({ name, dots })).sort((a, b) => b.dots.length - a.dots.length || a.name.localeCompare(b.name, "en-GB"));
  const shown = named.length === groupsShown + 1 && loose.length === 0 ? named : named.slice(0, groupsShown);
  const other = [...named.slice(shown.length).flatMap((group) => group.dots), ...loose];
  return other.length === 0 ? shown : [...shown, { name: otherBits, dots: other }];
}

export function parkedOf(rows: readonly DealPageRow[]): { name: string; keys: string[] }[] {
  const spots: [string, (row: DealPageRow) => boolean][] = [
    ["Nothing listed", (row) => row.matches === 0],
    ["Not checked", (row) => row.matches === null],
    ["No price set", (row) => row.verdict === "none"],
    ["Check options", (row) => row.verdict === "check"],
  ];
  return spots.map(([name, fits]) => ({ name, keys: rows.filter(fits).map((row) => row.id) })).filter((spot) => spot.keys.length > 0);
}

function picked(rows: readonly DealPageRow[], now: Date): { picks: Record<string, LookWords>; ones: Record<string, DealOne> } {
  return { picks: Object.fromEntries(rows.map((row) => [row.id, wordsFor(row, now)])), ones: Object.fromEntries(rows.map((row) => [row.id, oneOf(row, now)])) };
}

const notLooking = "I can’t look just now. Your phone says why, under Deals.";

function stopped(page: DealPage): boolean {
  return page.unread || page.rows.every((row) => row.problem);
}

export function worthBody(page: DealPage, alerts: number | null, now: Date): LookBody {
  const own = page.rows.filter((row) => !isElectronics(row));
  const good = own.filter(priced).filter((row) => worthIt(row) && !row.snoozed);
  const close = own.filter(priced).filter((row) => row.under < 0 && row.under >= -closeWithin && !row.snoozed).sort((a, b) => b.under - a.under);
  const rows: [string, string | null][] = [["Under your price", `${good.length} of ${own.length}`], ["Alerts today", alerts === null ? null : String(alerts)]];
  if (own.length === 0) return emptyBody({ kick: "Deals", big: "Only electronics on", sub: "They’re under Everything, and I don’t buzz you for them.", tone: "watch" });
  if (good.length === 0) {
    const near = close[0];
    if (stopped(page)) return emptyBody({ kick: "Nothing under your prices", big: "None that I know of", sub: notLooking, rows: [rows[0], ["Checked", page.checked === null ? null : sinceClock(page.checked, now)]], tone: "watch" });
    return emptyBody({ kick: "Nothing under your prices", big: "None just now", sub: near === undefined ? "I’m still looking, and I’ll buzz you when one turns up." : `${close.length === 1 ? "One is" : `${close.length} are`} getting close. The nearest is ${cut(near.name, 40)}, ${-near.under}% over.`, rows, tone: "watch" });
  }
  const best = good[0];
  return bodyOf({ kick: asOf(best, now) === null ? "Best right now" : "Best when I last looked", big: best.under === 0 ? "At your price" : `${best.under}% under`, sub: `${cut(best.name, 60)}, ${poundsOf(best.best)}. Your price is ${poundsOf(best.guide)}.`, rows: [...rows, ["The links", "are on your phone"]], tone: "watch", draw: { kind: "best", rows: good.slice(0, bestShown).map(rowOf), ...picked(good.slice(0, bestShown), now) } });
}

export function everyBody(page: DealPage, now: Date): LookBody {
  const close = page.rows.filter((row) => priced(row) && row.under < 0 && row.under >= -closeWithin && !row.snoozed).length;
  const none = page.rows.filter((row) => row.matches === 0).length;
  const groups = groupsOf(page.rows);
  const worth = worthCount(page);
  const top = page.rows.filter(priced).find((row) => worthIt(row) && !row.snoozed) ?? null;
  return bodyOf({ kick: page.watching === 1 ? "The one I’m watching" : `All ${page.watching}`, big: worth === 0 ? "None under yet" : `${worth} worth it`, sub: groups.length === 0 ? "None of them has a price to compare just now." : "Left of the line is under your price.", rows: [["Getting close", close === 0 ? null : String(close)], ["Nothing listed", none === 0 ? null : String(none)], ["Checked", page.checked === null ? null : sinceClock(page.checked, now)]], tone: "jarvis", draw: { kind: "all", groups, parked: parkedOf(page.rows), best: top === null ? null : { key: top.id, name: cut(top.name, 24), price: poundsOf(top.best) }, ...picked(page.rows, now) } });
}

export function dealsLook(parts: DealsLookParts): LookReader | undefined {
  if (parts.page === undefined) return undefined;
  const read = parts.page;
  return async ({ guest, now, picked: pick }) => {
    const page = { id: "dealwatch", title: "Deals", now, guest };
    if (guest) return pageOf({ ...page, under: "Private while guests are here", tabs: [{ id: "dealwatch", name: "Worth it now", body: emptyBody({ kick: "Deals", big: "Not just now", sub: "What’s being watched is private while guests are here." }) }] });
    const deals = await within(read());
    if (deals === null) return pageOf({ ...page, under: "Not answering", tabs: [{ id: "dealwatch", name: "Worth it now", body: failedBody("the deals") }] });
    const under = deals.watching === 1 ? "One thing he’s watching for you" : `${deals.watching} things he’s watching for you`;
    if (deals.unread && deals.watching === 0) return pageOf({ ...page, under: "Not answering", tabs: [{ id: "dealwatch", name: "Worth it now", body: { ...failedBody("your searches"), sub: "I can’t read your list of searches. Your phone says why, under Deals." } }] });
    if (deals.at === null) return pageOf({ ...page, under: deals.watching === 0 ? "Just starting" : under, tabs: [{ id: "dealwatch", name: "Worth it now", body: bodyOf({ state: "waiting", kick: "Deals", big: "Having a look", sub: "I’ve only just started, so nothing’s been checked yet.", tone: "watch" }) }] });
    if (deals.watching === 0) return pageOf({ ...page, under: "Nothing’s being watched", tabs: [{ id: "dealwatch", name: "Worth it now", body: emptyBody({ kick: "Deals", big: "No searches on", sub: "Switch some on in your list of searches, and what’s worth buying turns up here." }) }] });
    if (deals.rows.every((row) => row.matches === null)) return pageOf({ ...page, under, tabs: [{ id: "dealwatch", name: "Worth it now", body: failedBody("the deals", null, [["Last try", sinceClock(deals.at, now)]]) }] });
    const one = pick === null ? undefined : deals.rows.find((row) => row.id === pick);
    return pageOf({
      ...page,
      under,
      opens: one === undefined ? null : "onedeal",
      tabs: [
        { id: "dealwatch", name: "Worth it now", body: worthBody(deals, dayOf(Date.parse(deals.at)) === dayOf(now) ? (parts.alertsToday?.() ?? null) : null, now) },
        { id: "everydeal", name: "Everything", body: everyBody(deals, now) },
        one === undefined ? null : { id: "onedeal", name: cut(one.name, nameMost), of: "dealwatch", body: bodyOf({ ...wordsFor(one, now), tone: toneFor(one), draw: { kind: "one", one: oneOf(one, now) } }) },
      ],
    });
  };
}
