import assert from "node:assert/strict";
import { test } from "node:test";
import { clockText, londonNow } from "../trains/alerts.js";
import type { UpdatesRead } from "../updates/types.js";
import { backupItem } from "./picture.js";
import { dockerSocket, hostNetwork, lanPorts, mostKnocks, mostWhy, privileged, securityPage, updatesCard, type SecurityCard, type SecurityInput, type SecurityPage, type SecurityRing, type SecurityRow, type Tone } from "./security.js";

const dayWordsToday = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short" });

function sinceWordsToday(at: Date, now: Date): string {
  const clock = clockText(londonNow(at).minutes);
  return londonNow(at).day === londonNow(now).day ? `today, ${clock}` : `${dayWordsToday.format(at)}, ${clock}`;
}

function countWordsToday(count: number): string {
  return count === 0 ? "None" : count.toLocaleString("en-GB");
}

function securityPageToday(input: SecurityInput): SecurityPage {
  const { guard, wallOn, tally, backup, bootAt, apiAt, now } = input;
  const tokens = tally.token + tally.login;
  const wrong = tokens + tally.pairing;
  const named = (list: string[]) => (list.length === 0 ? "None" : list.join(", "));
  const listTone = (list: string[]): Tone => (list.length === 0 ? "good" : "warn");
  const backupRow = (): SecurityRow => {
    if (backup === null) return { k: "Last backup", v: "Couldn't read it", tone: "plain" };
    const item = backupItem(backup, now);
    if (item.value === "failed") return { k: "Last backup", v: "Failed", tone: "warn" };
    if (item.value === "never") return { k: "Last backup", v: "None yet", tone: "warn" };
    if (item.value === "?") return { k: "Last backup", v: "Couldn't read its time", tone: "plain" };
    return { k: "Last backup", v: `${item.value} \u00b7 ${item.note}`, tone: "good" };
  };
  const drafts: SecurityCard[] = [
    {
      id: "ways",
      title: "Ways in",
      rows: [
        { k: "From the internet", v: "Only Claude's page, if it's on", tone: "plain" },
        { k: "From anywhere else", v: "Tailscale only", tone: "plain" },
        { k: "Docker's ports at home", v: lanPorts.join(", "), tone: "plain" },
      ],
      look: false,
    },
    {
      id: "keys",
      title: "Keys",
      rows: [
        { k: "Hub token \u00b7 everything", v: "Set", tone: "good" },
        { k: "Wall token \u00b7 reads the wall", v: wallOn ? "Set" : "Wall off", tone: wallOn ? "good" : "plain" },
        { k: "Login guard", v: guard ? "On" : "Off", tone: guard ? "good" : "warn" },
      ],
      look: false,
    },
    {
      id: "risky",
      title: "Risky settings, from the compose file",
      rows: [
        { k: "Docker socket mounted", v: named(dockerSocket), tone: listTone(dockerSocket) },
        { k: "The server's own network", v: named(hostNetwork), tone: listTone(hostNetwork) },
        { k: "Privileged containers", v: named(privileged), tone: listTone(privileged) },
      ],
      look: false,
    },
    {
      id: "secrets",
      title: "Secrets",
      rows: [
        { k: "The .env files", v: "Git ignores them", tone: "good" },
        { k: "Every push", v: "Scanned for secrets", tone: "good" },
        { k: "The repo", v: "Public, so it matters", tone: "plain" },
      ],
      look: false,
    },
    {
      id: "today",
      title: "Today",
      rows: [
        { k: "Wrong tokens tried", v: countWordsToday(tokens), tone: tokens === 0 ? "good" : "warn" },
        { k: "Wrong pairing codes", v: countWordsToday(tally.pairing), tone: tally.pairing === 0 ? "good" : "warn" },
        { k: "Counting since", v: tally.since === null ? "midnight" : `the hub started, ${tally.since}`, tone: "plain" },
      ],
      look: false,
    },
    {
      id: "running",
      title: "Backups and running time",
      rows: [
        backupRow(),
        { k: "Server running since", v: bootAt === null ? "Couldn't read it" : sinceWordsToday(bootAt, now), tone: "plain" },
        { k: "The hub running since", v: sinceWordsToday(apiAt, now), tone: "plain" },
      ],
      look: false,
    },
  ];
  const cards = drafts.map((card) => ({ ...card, look: card.rows.some((row) => row.tone === "warn") }));
  const rings: SecurityRing[] = [
    { id: "internet", label: "Internet: no ports open", tone: "plain" },
    { id: "tailscale", label: "Tailscale", tone: "plain" },
    { id: "home", label: "Home network", tone: "plain" },
    { id: "caddy", label: guard ? "Caddy \u00b7 https" : "Caddy \u00b7 login guard off", tone: guard ? "good" : "warn" },
    { id: "tokens", label: wrong === 0 ? "Tokens" : `Tokens \u00b7 ${countWordsToday(wrong)} wrong today`, tone: wrong === 0 ? "good" : "warn" },
    { id: "networks", label: "Separate networks", tone: "good" },
  ];
  return {
    kind: "security",
    quiet: wrong === 0,
    wrong,
    look: cards.reduce((sum, card) => sum + card.rows.filter((row) => row.tone === "warn").length, 0),
    rings,
    cards,
    knocks: Math.min(mostKnocks, wrong),
  };
}

const now = new Date("2026-11-30T10:00:00.000Z");
const base: SecurityInput = {
  guard: true,
  wallOn: true,
  tally: { token: 0, login: 0, pairing: 0, since: null },
  backup: { lastRun: { time: "2026-11-30T03:10:00.000Z", problem: null }, lastSuccess: "2026-11-30T03:10:00.000Z" },
  bootAt: new Date("2026-11-24T09:12:00.000Z"),
  apiAt: new Date("2026-11-30T07:05:00.000Z"),
  now,
};
const read = (extra: Partial<UpdatesRead> = {}): UpdatesRead => ({ source: { state: "ok", why: null }, checkedAt: "2026-11-30T09:20:00.000Z", total: 12, security: 0, reboot: false, stale: false, ...extra });
const failed = (why: string | null): UpdatesRead => ({ source: { state: "failed", why }, checkedAt: null, total: null, security: null, reboot: null, stale: false });
const fitsWall = (card: SecurityCard) => card.id === "updates" && card.title.length > 0 && card.title.length <= 60 && card.rows.length > 0 && card.rows.length <= 4 && card.rows.every((row) => row.k.length > 0 && row.k.length <= 40 && row.v.length > 0 && row.v.length <= 80 && ["good", "warn", "plain"].includes(row.tone));
const inputs: SecurityInput[] = [base, { ...base, guard: false }, { ...base, wallOn: false, tally: { token: 3, login: 1, pairing: 2, since: "07:05" } }, { ...base, backup: null, bootAt: null }, { ...base, backup: { lastRun: null, lastSuccess: null } }];

test("with the update count off or not wired in, the page is exactly today's", () => {
  for (const input of inputs) {
    const today = securityPageToday(input);
    assert.deepEqual(securityPage(input), today);
    assert.deepEqual(securityPage({ ...input, updates: undefined }), today);
    assert.deepEqual(securityPage({ ...input, updates: { ...failed(null), source: { state: "off", why: null } } }), today, "a reader that says off is the same as none");
    assert.equal(JSON.stringify(securityPage(input)), JSON.stringify(today));
  }
});

test("the updates card comes last, with what's waiting, the security ones, a restart and when they were counted", () => {
  const page = securityPage({ ...base, updates: read() });
  assert.deepEqual(page.cards.map((card) => card.id), ["ways", "keys", "risky", "secrets", "today", "running", "updates"]);
  assert.deepEqual(page.cards[6], {
    id: "updates",
    title: "Updates",
    rows: [
      { k: "Waiting", v: "12", tone: "plain" },
      { k: "Security", v: "None", tone: "good" },
      { k: "Restart needed", v: "No", tone: "good" },
      { k: "Counted", v: "today, 09:20", tone: "plain" },
    ],
    look: false,
  });
  assert.deepEqual([page.look, page.quiet], [securityPageToday(base).look, true], "nothing more to look at");
  assert.deepEqual(securityPage({ ...base, updates: read({ total: 0 }) }).cards[6].rows[0], { k: "Waiting", v: "None", tone: "good" });
  assert.equal(securityPage({ ...base, updates: read({ total: 12345 }) }).cards[6].rows[0].v, "12,345");
  assert.equal(updatesCard(read({ checkedAt: "2026-11-29T23:50:00.000Z" }), now).rows[3].v, "Sun 29 Nov, 23:50");
  assert.equal(updatesCard(read({ checkedAt: "2026-06-29T23:50:00.000Z" }), new Date("2026-06-30T08:00:00.000Z")).rows[3].v, "today, 00:50", "London's day, in summer too");
});

test("security updates, a restart and a stale count are each one thing to look at, and the card looks", () => {
  const look = securityPageToday(base).look;
  const security = securityPage({ ...base, updates: read({ security: 3 }) });
  assert.deepEqual(security.cards[6].rows[1], { k: "Security", v: "3", tone: "warn" });
  assert.deepEqual([security.cards[6].look, security.look], [true, look + 1]);
  const reboot = securityPage({ ...base, updates: read({ reboot: true }) });
  assert.deepEqual(reboot.cards[6].rows[2], { k: "Restart needed", v: "Yes", tone: "warn" });
  assert.deepEqual([reboot.cards[6].look, reboot.look], [true, look + 1]);
  const stale = securityPage({ ...base, updates: read({ stale: true, checkedAt: "2026-11-29T21:00:00.000Z" }) });
  assert.deepEqual(stale.cards[6].rows[3], { k: "Counted", v: "Sun 29 Nov, 21:00 \u00b7 over 3 hours ago", tone: "warn" });
  assert.deepEqual([stale.cards[6].look, stale.look], [true, look + 1]);
  const all = securityPage({ ...base, updates: read({ security: 2, reboot: true, stale: true }) });
  assert.deepEqual([all.cards[6].look, all.look, all.quiet], [true, look + 3, true], "quiet is about wrong tokens, so updates never break it");
  const many = securityPage({ ...base, updates: read({ total: 0, security: 0 }) });
  assert.deepEqual([many.cards[6].look, many.look], [false, look]);
  assert.equal(securityPage({ ...base, tally: { token: 2, login: 0, pairing: 0, since: null }, updates: read({ security: 1 }) }).look, securityPageToday({ ...base, tally: { token: 2, login: 0, pairing: 0, since: null } }).look + 1);
});

test("parts that can't be read say so, and are never something to look at", () => {
  const card = updatesCard(read({ total: null, security: null, reboot: null, checkedAt: null }), now);
  assert.deepEqual(card.rows, [
    { k: "Waiting", v: "Couldn't read it", tone: "plain" },
    { k: "Security", v: "Couldn't read it", tone: "plain" },
    { k: "Restart needed", v: "Couldn't read it", tone: "plain" },
    { k: "Counted", v: "Couldn't read its time", tone: "plain" },
  ]);
  assert.equal(updatesCard(read({ checkedAt: "not a date" }), now).rows[3].v, "Couldn't read its time");
  assert.deepEqual(updatesCard(read({ checkedAt: null, stale: true }), now).rows[3], { k: "Counted", v: "Over 3 hours ago", tone: "warn" });
  assert.equal(updatesCard(read({ total: -1, security: 1.5 }), now).rows.slice(0, 2).map((row) => row.v).join(), "Couldn't read it,Couldn't read it");
});

test("a count that failed shows its why on one row, cut to the wall's limit, and is one thing to look at", () => {
  const why = "The server hasn't counted its updates yet: see home-hub-updates.timer";
  const page = securityPage({ ...base, updates: failed(why) });
  assert.deepEqual(page.cards[6], { id: "updates", title: "Updates", rows: [{ k: "Not counted", v: why, tone: "warn" }], look: true });
  assert.equal(page.look, securityPageToday(base).look + 1);
  assert.equal(page.quiet, true, "a failed count never breaks quiet, which is about wrong tokens");
  assert.deepEqual(updatesCard(null, now).rows, [{ k: "Not counted", v: "The hub couldn't read the update count", tone: "warn" }]);
  assert.equal(securityPage({ ...base, updates: null }).look, securityPageToday(base).look + 1);
  assert.equal(updatesCard(failed(null), now).rows[0].v, "The hub couldn't read the update count");
  assert.equal(updatesCard(failed("w".repeat(300)), now).rows[0].v.length, mostWhy);
  assert.equal(updatesCard(failed("a\u0000b\u202ec"), now).rows[0].v, "a b c");
});

test("every updates card fits the wall's limits", () => {
  const reads: (UpdatesRead | null)[] = [null, failed(null), failed("x".repeat(500)), read(), read({ total: 100000, security: 100000, reboot: true, stale: true, checkedAt: "2026-09-30T23:59:00.000Z" }), read({ total: null, security: null, reboot: null, checkedAt: null, stale: true })];
  for (const one of reads) assert.ok(fitsWall(updatesCard(one, now)), JSON.stringify(updatesCard(one, now)));
});
