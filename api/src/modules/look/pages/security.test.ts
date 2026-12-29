import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { withForcedPrivate } from "../../wall/pages.js";
import { listedNow } from "../listed.js";
import { bigMost, kickMost, rowNameMost, rowValueMost, subMost } from "../parts.js";
import type { LookAsk, LookBody } from "../types.js";
import { drillWhys } from "../../drill/read.js";
import { drillWords, guestSight, loginsOf, securityLook, wallsBig, wallsLine, wallsOf, type SecurityFacts, type SecurityParts, type WallId } from "./security.js";

const now = new Date("2026-05-12T17:20:00Z");
const ask: LookAsk = { tab: null, guest: false, now, picked: null };
const lastNight = "2026-05-12T01:00:00Z";
const sight = { on: false, sees: 9, pages: 18, hidden: ["your day", "trains", "games", "the printer"] };

const good: SecurityFacts = {
  guard: true,
  sessions: true,
  tally: { token: 0, login: 0, pairing: 0, since: null },
  scan: { state: "passed", at: lastNight },
  expiries: [{ name: "a token called fern", date: "2026-06-22", note: "private note", daysLeft: 41, overdue: false }],
  guests: sight,
  adminReach: "tailnet",
  backup: { lastRun: { time: lastNight, problem: null }, lastSuccess: lastNight },
  backupDays: 2,
  drill: { source: { state: "ok", why: null }, checkedAt: "2026-05-10T03:00:00Z", result: "pass", bytes: 1, step: null, stale: false },
};
const state = (id: WallId, more: Partial<SecurityFacts>) => wallsOf({ ...good, ...more }, now).find((wall) => wall.id === id)?.state;

test("all four are up only when every check behind them was read and is good", () => {
  assert.deepEqual(wallsOf(good, now).map((wall) => [wall.id, wall.state, wall.says]), [["frontdoor", "up", "guarded"], ["keys", "up", "scan’s clear"], ["guests", "up", "pages hide"], ["backup", "up", "up to date"]]);
  assert.equal(wallsBig(wallsOf(good, now)), "4 of 4 up");
});

test("the front door needs the guard, named logins and no wrong tries today", () => {
  assert.equal(state("frontdoor", { guard: false }), "look");
  assert.equal(state("frontdoor", { sessions: false }), "look");
  assert.equal(state("frontdoor", { tally: { token: 1, login: 0, pairing: 0, since: null } }), "look");
  assert.equal(state("frontdoor", { tally: { token: 0, login: 1, pairing: 0, since: null } }), "look");
  assert.equal(state("frontdoor", { tally: null }), "unknown");
});

test("the passwords' wall is only what the scan and the list said, and unread is never up", () => {
  assert.equal(state("keys", { scan: { state: "failed", at: null } }), "look");
  assert.equal(state("keys", { scan: { state: "other", at: null } }), "unknown");
  assert.equal(state("keys", { scan: null }), "unknown");
  assert.equal(state("keys", { expiries: null }), "unknown");
  assert.equal(state("keys", { expiries: undefined }), "up", "no list is nothing overdue");
  assert.equal(state("keys", { expiries: [{ name: "x", date: "2026-05-01", note: null, daysLeft: -11, overdue: true }] }), "look");
  assert.equal(state("keys", { scan: null, expiries: [{ name: "x", date: "2026-05-01", note: null, daysLeft: -11, overdue: true }] }), "look");
});

test("the guests' wall needs guest mode, private pages and the admin pages off the Wi-Fi", () => {
  assert.equal(state("guests", { guests: null }), "look");
  assert.equal(state("guests", { guests: { ...sight, hidden: [] } }), "look");
  assert.equal(state("guests", { adminReach: "lan" }), "look");
  assert.equal(state("guests", { adminReach: null }), "unknown");
});

test("the backups' wall needs a recent good run and a test restore that didn't fail", () => {
  assert.equal(state("backup", { backup: { lastRun: null, lastSuccess: null } }), "down");
  assert.equal(state("backup", { backup: null }), "unknown");
  assert.equal(state("backup", { backup: { lastRun: { time: lastNight, problem: "no space" }, lastSuccess: "2026-05-11T01:00:00Z" } }), "look");
  const old = { lastRun: { time: "2026-05-08T01:00:00Z", problem: null }, lastSuccess: "2026-05-08T01:00:00Z" };
  assert.equal(state("backup", { backup: old }), "look");
  assert.equal(state("backup", { backup: old, backupDays: undefined }), "up", "a week is allowed when nothing's expected");
  const week = { time: new Date(now.getTime() - (7 * 24 + 1) * 3_600_000).toISOString(), problem: null };
  assert.equal(state("backup", { backup: { lastRun: week, lastSuccess: week.time }, backupDays: undefined }), "look", "and not an hour more, as the hub's own check on Health has it");
  assert.equal(state("backup", { backup: { lastRun: { time: "not a time", problem: null }, lastSuccess: null } }), "unknown");
  assert.equal(state("backup", { drill: { source: { state: "ok", why: null }, checkedAt: lastNight, result: "fail", bytes: null, step: "compare", stale: false } }), "look");
});

test("a test restore whose result can't be read says it couldn't be checked, not that none has run", () => {
  assert.equal(drillWords({ source: { state: "failed", why: drillWhys.odd }, checkedAt: null, result: null, bytes: null, step: null, stale: false }, now), "couldn\u2019t check");
  assert.equal(drillWords({ source: { state: "failed", why: drillWhys.notYet }, checkedAt: null, result: null, bytes: null, step: null, stale: false }, now), "not run yet");
});

test("what each wall says is short enough for its label", () => {
  const ways: Partial<SecurityFacts>[] = [{}, { guard: false }, { tally: { token: 900, login: 1, pairing: 0, since: null } }, { tally: null, scan: null, guests: null, backup: null }, { scan: { state: "failed", at: null }, adminReach: "lan", backup: { lastRun: { time: lastNight, problem: "x" }, lastSuccess: null } }, { expiries: [{ name: "x", date: "2026-05-01", note: null, daysLeft: -11, overdue: true }], backup: { lastRun: null, lastSuccess: null } }];
  for (const way of ways) for (const wall of wallsOf({ ...good, ...way }, now)) assert.ok(wall.says.length <= 12, wall.says);
});

test("what couldn't be checked is counted out loud and never as up", () => {
  const walls = wallsOf({ ...good, scan: null, backup: { lastRun: null, lastSuccess: null } }, now);
  assert.equal(wallsBig(walls), "2 of 3 up, 1 not checked");
  assert.equal(wallsLine(walls, false), "Backups are switched off on purpose for now. I couldn’t check passwords.");
  assert.equal(wallsLine(walls, true), "No backup has run yet. I couldn’t check passwords.");
  assert.equal(wallsLine(wallsOf({ ...good, guard: false, adminReach: "lan" }, now), true), "Front door and guests need a look.");
});

const parts: SecurityParts = {
  guard: good.guard, sessions: good.sessions, tally: () => good.tally as NonNullable<SecurityFacts["tally"]>, logins: async () => ({ count: 3, newest: "2026-04-20T10:00:00Z" }), adminReach: () => good.adminReach, scan: () => good.scan, expiries: async () => good.expiries as NonNullable<SecurityFacts["expiries"]>, guests: () => sight,
  devices: async () => ({ kind: "devices", guest: false, scout: { state: "ok", why: null, at: null, ping: "ok", pingWhy: null, answered: null, others: [] }, counts: { known: 2, online: 2, newToday: 0, named: 1 }, devices: [{ id: "a", name: "Fern’s phone", named: false, kind: "phone", online: true, firstSeen: null, lastSeen: null, today: null, days: [], ip: "192.0.2.7", mac: "02:00:00:00:00:07", random: null }] }),
  backup: async () => good.backup, backupDays: 2, drill: async () => good.drill as NonNullable<SecurityFacts["drill"]>,
  updates: async () => ({ source: { state: "ok", why: null }, checkedAt: now.toISOString(), total: 5, security: 2, reboot: false, stale: false }),
};
async function bodies(more: Partial<SecurityParts> = {}): Promise<Record<string, LookBody>> {
  const page = await securityLook({ ...parts, ...more })?.(ask);
  return Object.fromEntries((page?.tabs ?? []).map((tab) => [tab.id, tab.body as LookBody]));
}

const everyWay: Partial<SecurityParts>[] = [
  {},
  { guard: false, sessions: false, logins: undefined },
  { tally: () => ({ token: 1_200, login: 34, pairing: 2, since: "14:10" }), adminReach: () => "lan", scan: () => ({ state: "failed", at: lastNight }), guests: () => ({ ...sight, on: true }), expiries: async () => [{ name: "a token called fern", date: "2026-05-01", note: null, daysLeft: -11, overdue: true }], backup: async () => ({ lastRun: { time: lastNight, problem: "a path /srv/private" }, lastSuccess: null }) },
  { tally: () => { throw new Error("no"); }, scan: async () => null, expiries: async () => { throw new Error("no"); }, adminReach: undefined, guests: undefined, backup: async () => { throw new Error("no"); }, devices: async () => { throw new Error("no"); }, updates: async () => null, drill: undefined, logins: async () => null },
  { backup: async () => ({ lastRun: null, lastSuccess: null }), backupDays: undefined },
];

test("nothing on any tab ever claims more than a check can say, or gives away what mustn't be on the wall", async () => {
  for (const [i, way] of everyWay.entries()) {
    const all = await bodies(way);
    assert.deepEqual(Object.keys(all), ["security", "frontdoor", "keys", "guests", "backup"]);
    for (const body of Object.values(all)) {
      const words = JSON.stringify(body);
      assert.doesNotMatch(words, /\b(safe|secure|secured|locked|nobody can|kept out|all set)\b/i, `${i}: ${words}`);
      assert.doesNotMatch(words, /fern|private note|\/srv|192\.0\.2|02:00:00:00|LOGIN_|guard’s off|sessions/i, `${i}: ${words}`);
      assert.ok(body.kick.length <= kickMost && body.big.length <= bigMost && body.sub.length <= subMost && !/…/.test(body.big + body.sub), words);
      for (const [name, value] of body.rows) assert.ok(name.length <= rowNameMost && value.length <= rowValueMost && !value.includes("…"), `${name}: ${value}`);
      assert.doesNotMatch(words, /undefined|NaN/);
    }
  }
});

test("each tab says what was really read", async () => {
  const all = await bodies();
  assert.deepEqual(all.security.rows, [["Last checked", "18:20"], ["Wrong tries today", "none"], ["Security updates", "2\u00a0waiting"]]);
  assert.deepEqual([all.frontdoor.big, all.frontdoor.sub], ["Guarded", "The hub asks who you are first."]);
  assert.deepEqual(all.frontdoor.rows, [["Logged in", "3 places"], ["Last login", "3\u00a0weeks ago"], ["Admin pages", "Tailscale only"]]);
  assert.deepEqual(all.keys.rows, [["Scanned", "today, 02:00"], ["The hub’s own", "long enough"], ["Next to run out", "in 41\u00a0days"]]);
  assert.deepEqual([all.guests.big, all.guests.sub], ["Guest mode’s off", "When it’s on, your private pages hide. They’re still on your Wi\u2011Fi."]);
  assert.deepEqual(all.guests.rows, [["They’d see", "9 of 18 pages"], ["They wouldn’t", "your day, trains, games"], ["Not named", "1 device here"]]);
  assert.deepEqual(all.backup.rows, [["Last good one", "today, 02:00"], ["Test restore", "worked, 2\u00a0days ago"], ["Keeps", "7 days, 4 weeks, 6 months"]]);
  const script = readFileSync("../host/backup.sh", "utf8");
  assert.match(script, /--keep-daily 7 --keep-weekly 4 --keep-monthly 6\b/, "what the script keeps is what the wall says it keeps");
});

test("how long ago goes by the day on the calendar, so the day before yesterday is never called yesterday", async () => {
  const said = async (newest: string) => (await bodies({ logins: async () => ({ count: 1, newest }) })).frontdoor.rows[1][1];
  assert.deepEqual([await said("2026-05-12T08:00:00Z"), await said("2026-05-11T21:00:00Z"), await said("2026-05-11T09:00:00Z"), await said("2026-05-10T18:00:00Z")], ["today, 09:00", "yesterday, 22:00", "yesterday", "2\u00a0days ago"]);
});

test("wrong tries say since when they've been counted, and with no backups it says what would be lost", async () => {
  const tried = await bodies({ tally: () => ({ token: 2, login: 1, pairing: 1, since: "14:10" }) });
  assert.deepEqual(tried.security.rows[1], ["Wrong tries today", "4 since 14:10"]);
  assert.equal(tried.frontdoor.sub, "The hub asks who you are first. Four wrong tries at the hub today.");
  assert.equal(tried.frontdoor.tone, "next");
  const none = await bodies({ backup: async () => ({ lastRun: null, lastSuccess: null }), backupDays: undefined });
  assert.deepEqual([none.backup.big, none.backup.sub, none.backup.tone], ["None yet", "If the disk died, you’d lose what’s only on this server.", "bad"]);
  assert.deepEqual(none.backup.rows.slice(0, 2), [["Right now", "off on purpose"], ["When it’s on", "every night"]]);
});

test("a guest gets none of it, and nothing's read for them", async () => {
  let asked = 0;
  const page = await securityLook({ ...parts, tally: () => { asked += 1; return { token: 0, login: 0, pairing: 0, since: null }; } })?.({ ...ask, guest: true });
  assert.deepEqual([page?.tabs, asked], [[], 0]);
});

test("the pages a guest would see are counted from the ones that are really there and really hide", () => {
  const seen = guestSight((id) => ["daymap", "calendar", "weather", "server", "security", "train"].includes(id), false, withForcedPrivate(["weather"]));
  assert.deepEqual(seen, { on: false, sees: 3, pages: 7, hidden: ["your day", "trains", "security"] });
  assert.deepEqual(loginsOf([{ createdAt: "2026-05-01T09:00:00.000Z" }, { createdAt: "2026-05-04T09:00:00.000Z" }]), { count: 2, newest: "2026-05-04T09:00:00.000Z" });
  assert.deepEqual(loginsOf([]), { count: 0, newest: null });
});

test("walls that weren't checked, or only need a look, are never counted so it reads as if they were down", () => {
  const big = (more: Partial<SecurityFacts>) => wallsBig(wallsOf({ ...good, ...more }, now));
  const unread: Partial<SecurityFacts> = { tally: null, scan: null, adminReach: null, backup: null };
  assert.equal(big(unread), "Couldn’t check them");
  assert.equal(wallsLine(wallsOf({ ...good, ...unread }, now), true), "None of the checks behind them answered.");
  const half: Partial<SecurityFacts> = { guard: false, scan: null, adminReach: null, backup: { lastRun: { time: lastNight, problem: "x" }, lastSuccess: null } };
  assert.equal(big(half), "2 need a look");
  assert.equal(wallsLine(wallsOf({ ...good, ...half }, now), true), "Front door and backups need a look. I couldn’t check passwords and guests.");
  assert.equal(big({ ...unread, tally: { token: 1, login: 0, pairing: 0, since: null } }), "1 needs a look");
  assert.equal(big({ ...unread, tally: good.tally }), "1 of 1 up, 3 not checked");
  const none = { lastRun: null, lastSuccess: null };
  assert.deepEqual([true, false].map((expected) => wallsBig(wallsOf({ ...good, ...unread, guard: false, tally: good.tally, backup: none }, now), expected)), ["2 need a look", "1 needs a look"], "backups off on purpose don't need one");
  assert.deepEqual([true, false].map((expected) => wallsBig(wallsOf({ ...good, ...unread, backup: none }, now), expected)), ["1 needs a look", "Couldn’t check the rest"]);
  assert.match(wallsLine(wallsOf({ ...good, tally: null }, now), true), /couldn’t check the front door\.$/);
  for (const tally of [null, good.tally]) for (const scan of [null, good.scan]) for (const adminReach of [null, "lan", "tailnet"] as const) for (const backup of [null, good.backup]) assert.doesNotMatch(big({ tally, scan, adminReach, backup }), /\b0 of/);
});

test("backups that are off on purpose aren't counted among what needs a look, as the sentence beside the count says", async () => {
  const off = { guard: false, scan: () => null, adminReach: () => null, backup: async () => ({ lastRun: null, lastSuccess: null }) };
  const said = async (more: Partial<SecurityParts>) => { const { security } = await bodies({ ...off, ...more }); return [security.big, security.sub.split(". ")[0]]; };
  assert.deepEqual(await said({ backupDays: undefined }), ["1 needs a look", "Backups are switched off on purpose for now"]);
  assert.deepEqual(await said({}), ["2 need a look", "No backup has run yet"]);
});

test("the front door counts the same wrong tries as the row beside it, a wrong pairing code too", async () => {
  const all = await bodies({ tally: () => ({ token: 0, login: 0, pairing: 1, since: "09:10" }) });
  assert.deepEqual([all.security.rows[1], all.security.sub], [["Wrong tries today", "1 since 09:10"], "Front door needs a look."]);
  assert.equal(all.frontdoor.sub, "The hub asks who you are first. One wrong try at the hub today.");
});

test("the guests' tab says what couldn't be checked, and an old count of updates isn't cut off", async () => {
  assert.match((await bodies({ adminReach: () => null })).guests.sub, /I can’t check who can open the admin pages\.$/);
  const old = async (hours: number) => (await bodies({ updates: async () => ({ source: { state: "ok", why: null }, checkedAt: new Date(now.getTime() - hours * 3_600_000).toISOString(), total: 40, security: 31, reboot: false, stale: true }) })).security.rows[2][1];
  assert.deepEqual([await old(26), await old(120), await old(24 * 200)], ["31\u00a0waiting, yesterday", "31\u00a0waiting, on Thursday", "31\u00a0waiting, on 24 Oct"]);
});

test("the pages counted for guests are the ones Every page counts", () => {
  for (const missing of ["", "printer", "drive"]) {
    const has = (id: string) => id !== missing;
    assert.equal(guestSight(has, false, []).pages, listedNow(has, () => false).there, missing);
  }
});
