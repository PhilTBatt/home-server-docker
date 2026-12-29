import assert from "node:assert/strict";
import { test } from "node:test";
import type { DealPage, DealPageRow } from "../../deals/page.js";
import { wideSlot } from "../../deals/page.js";
import { bigMost, kickMost, rowNameMost, rowValueMost, subMost } from "../parts.js";
import type { LookAsk, LookPage, LookWords } from "../types.js";
import { apartWords, bestShown, dealsLook, groupsOf, oneOf, parkedOf, poundsOf, wordsFor } from "./deals.js";

const at = new Date("2026-05-12T17:24:00Z");
const ask: LookAsk = { tab: null, guest: false, now: at, picked: null };
const row = (id: string, more: Partial<DealPageRow> = {}): DealPageRow => ({ id, name: `Thing ${id}`, group: "ram", source: "ebay", snoozed: false, problem: false, checked: "2026-05-12T17:20:00.000Z", matches: 14, best: 1099, under: 27, verdict: "great", guide: 1500, history: [], ...more });
const over = (id: string, by: number, more: Partial<DealPageRow> = {}): DealPageRow => row(id, { under: -by, best: 1500 + by * 15, verdict: "over", ...more });
const empty = (id: string, matches: number | null): DealPageRow => row(id, { matches, best: null, under: null, verdict: "empty" });
const pla = row("pla", { name: "PLA filament, 1 kg", group: null, history: [{ pence: 1900, from: "2025-09-10" }, { pence: 1750, from: "2025-10-20" }, { pence: 1500, from: "2025-11-03" }] });
const pageWith = (rows: DealPageRow[], more: Partial<DealPage> = {}): DealPage => ({ kind: "dealwatch", at: "2026-05-12T17:20:00.000Z", checked: "2026-05-12T17:20:00.000Z", unread: false, watching: rows.length, worth: rows.filter((one) => one.verdict === "great" || one.verdict === "under").length, great: 1, prices: true, rows, wide: wideSlot, ...more });
const all = [pla, row("mem", { name: "32 GB laptop memory", best: 4100, guide: 5200, under: 21, verdict: "under" }), over("ssd", 4, { group: "storage" }), over("fan", 12), over("pc", 60, { group: "whole pc" }), empty("none", 0), empty("asleep", null), row("free", { guide: null, under: null, verdict: "none" }), row("pick", { best: null, under: null, verdict: "check" })];

function fine(words: LookWords): void {
  assert.ok(words.kick.length <= kickMost && words.big.length <= bigMost && words.sub.length <= subMost && words.rows.length <= 3 && words.rows.every(([name, value]) => name.length <= rowNameMost && value.length <= rowValueMost), JSON.stringify(words));
  assert.equal(/['"]|undefined|null|NaN/.test([words.kick, words.big, words.sub, ...words.rows.flat()].join(" ")), false, JSON.stringify(words));
}

async function read(deals: DealPage | null, asked: Partial<LookAsk> = {}, alerts: number | null = 3): Promise<LookPage> {
  const look = dealsLook({ page: async () => deals, alertsToday: () => alerts });
  assert.ok(look !== undefined);
  const page = await look({ ...ask, ...asked });
  for (const { body } of page.tabs) {
    assert.ok(body !== null);
    fine(body);
    for (const words of Object.values((body.draw?.picks ?? {}) as Record<string, LookWords>)) fine(words);
  }
  return page;
}
const body = (page: LookPage, id: string) => page.tabs.find((tab) => tab.id === id)?.body ?? null;

test("with the deal watcher's page off there's no page, and a guest is told nothing about what's watched", async () => {
  assert.equal(dealsLook({}), undefined);
  const page = await read(pageWith(all), { guest: true, picked: "pla" });
  assert.deepEqual([page.tabs.length, page.guest, /PLA|£|\d of/.test(JSON.stringify(page.tabs))], [1, true, false]);
});

test("the best six under his price come first, each with his own price beside it, and never a listing, a link or a seller", async () => {
  const page = await read(pageWith(all));
  assert.deepEqual([page.title, page.under, page.opens, page.tabs.map((tab) => tab.id)], ["Deals", "9 things he’s watching for you", "dealwatch", ["dealwatch", "everydeal"]]);
  const best = body(page, "dealwatch");
  assert.deepEqual([best?.kick, best?.big, best?.sub, best?.rows], ["Best right now", "27% under", "PLA filament, 1 kg, £10.99. Your price is £15.", [["Under your price", "2 of 9"], ["Alerts today", "3"], ["The links", "are on your phone"]]]);
  assert.deepEqual(best?.draw?.rows, [{ key: "pla", name: "PLA filament, 1 kg", price: "£10.99", yours: "your £15", under: 27, words: "27% under" }, { key: "mem", name: "32 GB laptop memory", price: "£41", yours: "your £52", under: 21, words: "21% under" }]);
  assert.equal(/https?:|seller|itemId|"title"/.test(JSON.stringify(best?.draw)), false);
  const many = await read(pageWith(Array.from({ length: 20 }, (_, i) => row(`a${i}`, { snoozed: i === 0 }))));
  const rows = body(many, "dealwatch")?.draw?.rows as { key: string }[];
  assert.deepEqual([rows.length, rows[0].key], [bestShown, "a1"], "a snoozed one isn't pushed at him");
  assert.equal(body(await read(pageWith(all), {}, null), "dealwatch")?.rows.length, 2, "no count of alerts when it isn't known");
});

test("electronics stay off Worth it now, have a group of their own under Everything, and he never says he'll buzz for one", async () => {
  const scrap = { group: "electronics" };
  const page = await read(pageWith([row("servo", { ...scrap, under: 90 }), pla, over("wheel", 5, scrap), { ...empty("lidar", 0), ...scrap }]));
  const best = body(page, "dealwatch");
  assert.deepEqual([(best?.draw?.rows as { key: string }[]).map((one) => one.key), best?.rows[0]], [["pla"], ["Under your price", "1 of 1"]]);
  const every = body(page, "everydeal");
  assert.deepEqual((every?.draw?.groups as { name: string }[]).map((one) => one.name), ["Electronics", "Other bits"]);
  const picks = every?.draw?.picks as Record<string, LookWords>;
  assert.deepEqual([picks.lidar.sub, picks.wheel.sub], ["I looked and there’s none just now. I don’t buzz you for these.", "5% over your price. The cheapest of 14."]);
  const only = body(await read(pageWith([row("servo", scrap)])), "dealwatch");
  assert.deepEqual([only?.big, /buzz you when/.test(only?.sub ?? "")], ["Only electronics on", false]);
});

test("one opened by pointing has his own price over time and today's cheapest, and nothing about what it used to cost", async () => {
  const page = await read(pageWith(all));
  const words = (body(page, "dealwatch")?.draw?.picks as Record<string, LookWords>).pla;
  assert.deepEqual(words, { kick: "PLA filament, 1 kg", big: "£10.99", sub: "27% under your price. The cheapest of 14.", rows: [["Your price", "£15"], ["Since", "3 November 2025"], ["The link", "is on your phone"]] });
  const one = oneOf(pla, new Date("2025-12-23T12:00:00Z"));
  assert.deepEqual([one.price, one.tone, one.from, one.at, one.steps.map((step) => step.words), one.steps.map((step) => step.at < 1)], ["£10.99", "watch", "September", 0, ["£19", "£17.50", "£15"], [true, true, true]]);
  assert.deepEqual([one.steps[0].at, one.steps[0].to], [0, 1]);
  const said = await read(pageWith(all), { picked: "pla" });
  assert.deepEqual([said.opens, said.tabs.map((tab) => [tab.id, tab.of]), body(said, "onedeal")?.big], ["onedeal", [["dealwatch", undefined], ["everydeal", undefined], ["onedeal", "dealwatch"]], "£10.99"]);
  assert.equal((await read(pageWith(all), { picked: "gone" })).tabs.length, 2);
});

test("not checked, nothing listed, no price of his and a price that depends are four different things", async () => {
  const picks = body(await read(pageWith(all)), "everydeal")?.draw?.picks as Record<string, LookWords>;
  assert.deepEqual([picks.none.big, picks.asleep.big, picks.pick.big, picks.free.big], ["Nothing listed", "Not checked", "Check the options", "£10.99"]);
  assert.ok(picks.free.sub.includes("haven’t set a price") && picks.ssd.sub.startsWith("4% over your price."));
  assert.deepEqual(parkedOf(all).map((spot) => [spot.name, spot.keys]), [["Nothing listed", ["none"]], ["Not checked", ["asleep"]], ["No price set", ["free"]], ["Check options", ["pick"]]]);
});

test("everything is on one picture: the four biggest groups, then other bits, each dot by how far from his price", async () => {
  const page = body(await read(pageWith(all)), "everydeal");
  assert.deepEqual([page?.kick, page?.big, page?.sub, page?.rows], ["All 9", "2 worth it", "Left of the line is under your price.", [["Getting close", "2"], ["Nothing listed", "1"], ["Checked", "18:20"]]]);
  assert.deepEqual(page?.draw?.best, { key: "pla", name: "PLA filament, 1 kg", price: "£10.99" });
  const groups = groupsOf(all);
  assert.deepEqual(groups.map((group) => [group.name, group.dots.length]), [["Memory", 2], ["PCs", 1], ["Storage", 1], ["Other bits", 1]]);
  assert.equal(groups[1].dots[0].under, -50, "further than fifty is drawn at the edge");
  const kinds = ["ram", "storage", "cpu", "case", "cooling", "network", null];
  const wide = groupsOf(kinds.flatMap((group, i) => Array.from({ length: 8 - i }, (_, j) => row(`g${i}x${j}`, { group: group as DealPageRow["group"] }))));
  assert.deepEqual(wide.map((group) => [group.name, group.dots.length]), [["Memory", 8], ["Storage", 7], ["Processors", 6], ["Cases", 5], ["Other bits", 9]]);
  assert.deepEqual(groupsOf([]), []);
});

test("every size of list fits: none, five, eighty and a hundred and fifty", async () => {
  for (const count of [1, 5, 80, 150]) {
    const rows = Array.from({ length: count }, (_, i) => (i % 3 === 0 ? row(`r${i}`) : over(`r${i}`, i % 60)));
    const page = await read(pageWith(rows));
    const draw = body(page, "everydeal")?.draw as { groups: { dots: unknown[] }[]; ones: object };
    assert.equal(draw.groups.reduce((sum, group) => sum + group.dots.length, 0), count);
    assert.equal(Object.keys(draw.ones).length, count);
    assert.ok(JSON.stringify(page).length < 130_000, `${count}: ${JSON.stringify(page).length}`);
  }
  const off = await read(pageWith([]));
  assert.deepEqual([off.tabs.length, off.tabs[0].body?.big, off.tabs[0].body?.state], [1, "No searches on", "empty"]);
});

test("a snoozed one isn't counted as worth it on one tab and missing from the other", async () => {
  const page = await read(pageWith([row("asleep", { snoozed: true }), over("near", 4, { snoozed: true }), over("far", 40)]));
  assert.deepEqual([body(page, "dealwatch")?.big, body(page, "dealwatch")?.rows[0]], ["None just now", ["Under your price", "0 of 3"]]);
  assert.deepEqual([body(page, "everydeal")?.big, body(page, "everydeal")?.rows.map(([name]) => name)], ["None under yet", ["Checked"]]);
});

test("none worth it says what's nearest, and one that can't be read never passes for nothing listed", async () => {
  const none = body(await read(pageWith([over("ssd", 4, { name: "1 TB SSD" }), over("fan", 12), over("pc", 60)])), "dealwatch");
  assert.deepEqual([none?.state, none?.big, none?.sub, none?.draw], ["empty", "None just now", "2 are getting close. The nearest is 1 TB SSD, 4% over.", null]);
  const dead = await read(pageWith([empty("a", null), empty("b", null)]));
  assert.deepEqual([dead.tabs.length, dead.tabs[0].body?.state, dead.tabs[0].body?.big], [1, "failed", "From the deals"]);
  assert.equal((await read(pageWith([empty("a", null)], { at: null }))).tabs[0].body?.state, "waiting");
  assert.equal((await read(null)).tabs[0].body?.state, "failed");
});

test("money and distance read the way they're said", () => {
  assert.deepEqual([1500, 1099, 9, 123_400].map(poundsOf), ["£15", "£10.99", "£0.09", "£1,234"]);
  assert.deepEqual([27, 0, -8].map(apartWords), ["27% under", "At your price", "8% over"]);
});

test("a list of searches that can't be read is never no searches on, and a hub that's just started is having a look", async () => {
  const lost = body(await read(pageWith([], { unread: true })), "dealwatch");
  assert.deepEqual([lost?.state, lost?.kick, lost?.big, lost?.sub], ["failed", "No answer", "From your searches", "I can’t read your list of searches. Your phone says why, under Deals."]);
  assert.equal(body(await read(pageWith([], { at: null, checked: null })), "dealwatch")?.big, "Having a look");
  assert.equal(body(await read(pageWith([])), "dealwatch")?.big, "No searches on");
});

test("what's checked is the last real look, with its day, and he never says he's looking when he can't", async () => {
  const night = new Date("2026-05-12T23:05:00Z");
  const page = await read(pageWith(all, { at: "2026-05-12T23:04:00.000Z" }), { now: night });
  assert.deepEqual(body(page, "everydeal")?.rows.at(-1), ["Checked", "18:20 yesterday"]);
  const best = body(page, "dealwatch");
  assert.equal(best?.kick, "Best when I last looked");
  assert.equal((best?.draw?.picks as Record<string, LookWords>).pla.sub, "27% under your price. The cheapest of 14 at 18:20 yesterday.");
  assert.equal(oneOf(pla, night).when, "cheapest at 18:20 yesterday");
  assert.equal(oneOf(pla, at).when, "cheapest right now");
  const refused = [empty("none", 0), over("ssd", 4)].map((one) => ({ ...one, problem: true }));
  const none = body(await read(pageWith(refused)), "dealwatch");
  assert.deepEqual([none?.big, none?.sub, none?.rows], ["None that I know of", "I can’t look just now. Your phone says why, under Deals.", [["Under your price", "0 of 2"], ["Checked", "18:20"]]]);
  assert.equal(body(await read(pageWith([over("ssd", 4)], { unread: true })), "dealwatch")?.big, "None that I know of", "a list that's broken since stops every check");
  assert.deepEqual(refused.map((one) => /buzz/.test(wordsFor(one, at).sub)), [false, false]);
});

test("alerts today aren't yesterday's still, before the first check after midnight", async () => {
  const rows = async (now: string) => body(await read(pageWith(all, { at: "2026-05-12T22:58:00.000Z" }), { now: new Date(now) }), "dealwatch")?.rows.map(([name]) => name);
  assert.deepEqual(await rows("2026-05-12T22:59:00Z"), ["Under your price", "Alerts today", "The links"]);
  assert.deepEqual(await rows("2026-05-12T23:01:00Z"), ["Under your price", "The links"]);
});

test("prices are written without setting the format up again for each one", () => {
  const real = Number.prototype.toLocaleString;
  let setUp = 0;
  Number.prototype.toLocaleString = function counted(this: number, ...given: Parameters<typeof real>) {
    setUp += 1;
    return real.apply(this, given);
  };
  try {
    assert.deepEqual([1_050, 100, 123_456_700, 123_456_789, 0, -250].map(poundsOf), ["£10.50", "£1", "£1,234,567", "£1,234,567.89", "£0", "£-2.50"]);
  } finally {
    Number.prototype.toLocaleString = real;
  }
  assert.equal(setUp, 0);
});
