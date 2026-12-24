import assert from "node:assert/strict";
import { test } from "node:test";
import { connectionList } from "../connections/list.js";
import { kindOfDomain, kindsOf, lookupsOf, todayOf } from "./lookup-kinds.js";
import { createNetwork } from "./network.js";

test("a domain is sorted by its ending, the longest that fits, and never by a look-alike", () => {
  assert.deepEqual(["rr1.googlevideo.com", "YouTube.com.", "api.spotify.com", "cdn.steamstatic.com", "teams.microsoft.com", "play.googleapis.com", "sonarr.home", "4.3.2.10.in-addr.arpa"].map(kindOfDomain), ["streaming", "streaming", "music", "games", "work", "phones", "hub", "hub"]);
  assert.deepEqual(["youtubei.googleapis.com", "calendar.googleapis.com", "music.apple.com", "push.apple.com"].map(kindOfDomain), ["streaming", "hub", "music", "phones"]);
  assert.deepEqual(["notyoutube.com", "youtube.com.evil.example", "example.org", "", "com", "constructor"].map(kindOfDomain), [null, null, null, null, null, null]);
  for (const one of connectionList) for (const host of one.hosts) assert.notEqual(kindOfDomain(host), null, `${host}, which the hub asks itself, isn't in the rest`);
});

test("the split is counts by kind, with everything unmatched and everything below AdGuard's top list in the rest", () => {
  const kinds = kindsOf([{ "googlevideo.com": 300 }, { "netflix.com": 100 }, { "scdn.co": 150 }, { "something.example": 90 }, { "api.home": 20 }], 1_000);
  assert.deepEqual(kinds, [{ id: "streaming", name: "Streaming", count: 400 }, { id: "music", name: "Music", count: 150 }, { id: "hub", name: "The hub itself", count: 20 }, { id: "rest", name: "The rest", count: 430 }]);
  assert.doesNotMatch(JSON.stringify(kinds), /googlevideo|netflix|something|api\.home/);
  assert.deepEqual(kindsOf([], 50), [{ id: "rest", name: "The rest", count: 50 }]);
  for (const [top, total] of [[undefined, 50], [[], null], [[{ "netflix.com": 60 }], 50]] as const) assert.equal(kindsOf(top, total), null);
  assert.deepEqual(kindsOf([null, "x", { "netflix.com": -1 }, { "netflix.com": "5" }], 5)?.map((one) => one.id), ["rest"]);
});

test("today is the hours since London's midnight, the one going on included, in winter and in summer", () => {
  const list = Array.from({ length: 24 }, (_, i) => i + 1);
  const stats = { time_units: "hours", dns_queries: list.map((one) => one * 10), blocked_filtering: list };
  const sum = (hours: number) => list.slice(-hours).reduce((all, one) => all + one, 0);
  assert.deepEqual(todayOf(stats, Date.parse("2026-12-20T03:30:00Z")), { queries: sum(4) * 10, blocked: sum(4) });
  assert.deepEqual(todayOf(stats, Date.parse("2026-07-10T03:30:00Z")), { queries: sum(5) * 10, blocked: sum(5) }, "British Summer Time is an hour ahead");
  assert.deepEqual(todayOf(stats, Date.parse("2026-12-20T23:59:00Z")), { queries: sum(24) * 10, blocked: sum(24) });
});

test("without hourly figures that cover the day so far there's no today, never a smaller one", () => {
  const now = Date.parse("2026-12-20T12:00:00Z");
  const twelve = Array.from({ length: 12 }, () => 1);
  for (const stats of [{ time_units: "days", dns_queries: Array(30).fill(1), blocked_filtering: Array(30).fill(1) }, { time_units: "hours", dns_queries: twelve, blocked_filtering: twelve }, { time_units: "hours", dns_queries: Array(24).fill(1), blocked_filtering: Array(23).fill(1) }, { time_units: "hours", dns_queries: Array(24).fill("1"), blocked_filtering: Array(24).fill(1) }, { time_units: "hours", dns_queries: Array(24).fill(1), blocked_filtering: Array(24).fill(2) }, {}]) assert.equal(todayOf(stats, now), null, JSON.stringify(stats).slice(0, 60));
  assert.equal(lookupsOf({}, now), null);
});

test("the network's reader gives the split and today from the one read it already keeps, and nothing when AdGuard can't be read", async () => {
  const asked: string[] = [];
  let broken = false;
  let ms = Date.parse("2026-12-20T00:30:00Z");
  const fetcher = (async (input: string) => {
    const { pathname } = new URL(input);
    asked.push(pathname);
    if (broken) return new Response("no", { status: 500 });
    const body = pathname === "/control/stats" ? { num_dns_queries: 100, num_blocked_filtering: 12, time_units: "hours", dns_queries: [90, 10], blocked_filtering: [10, 2], top_queried_domains: [{ "netflix.com": 40 }] } : pathname === "/control/stats/config" ? { interval: 86_400_000 } : {};
    return new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;
  const network = createNetwork({ adguard: true, adguardUrl: "http://adguard.invalid", adguardUser: "u", adguardPassword: "p", tailscale: false } as never, { fetcher, now: () => new Date(ms) });
  assert.deepEqual(await network.lookups?.(), { today: { queries: 10, blocked: 2 }, kinds: [{ id: "streaming", name: "Streaming", count: 40 }, { id: "rest", name: "The rest", count: 60 }], statsHours: 24, queries: 100, blocked: 12 });
  const page = await network.page(false);
  assert.equal(asked.filter((path) => path === "/control/stats").length, 1);
  assert.doesNotMatch(JSON.stringify(page), /netflix|Streaming/, "the page's own shape is as it was");
  broken = true;
  ms += 61_000;
  assert.equal(await network.lookups?.(), null);
});
