import assert from "node:assert/strict";
import { test } from "node:test";
import { achievementSay, achievementsBackNote, achievementsOf, achievementsOldHubNote, achievementsUnreachableNote, watchAchievements, type AchievementEvent, type AchievementReply } from "./achievement-news.js";
import { speaksUnprompted, modes } from "./modes.js";

const one = { seq: 3, platform: "steam", game: "Test Fortress", name: "Won one", unlockedAt: "2026-12-02T19:00:30.000Z", seenAt: "2026-12-02T19:01:00.000Z" };

test("the hub's news is read strictly, names tidied and cut, and one without a name dropped", () => {
  assert.deepEqual(achievementsOf({ seq: 3, quiet: false, news: [one] }), { seq: 3, quiet: false, news: [{ seq: 3, platform: "steam", game: "Test Fortress", name: "Won one" }] });
  assert.deepEqual(achievementsOf({ seq: 3, quiet: true, news: [{ ...one, name: "  Line\nbreak\u0007 ", game: "x".repeat(200) }] })?.news[0], { seq: 3, platform: "steam", game: "x".repeat(80), name: "Line break" });
  assert.deepEqual(achievementsOf({ seq: 3, quiet: false, news: [{ ...one, name: "\u200b" }] })?.news, []);
  for (const bad of [{}, { seq: -1, quiet: false, news: [] }, { seq: 1, news: [] }, { seq: 1, quiet: false, news: [{ ...one, platform: "psn" }] }, { seq: 1, quiet: false, news: [{ ...one, seq: 0 }] }, { seq: 1, quiet: false, news: [null] }]) assert.equal(achievementsOf(bad), null, JSON.stringify(bad));
});

test("he says it once, in the game's words: one, or a few with a count", () => {
  assert.equal(achievementSay([{ seq: 1, platform: "steam", game: "Test Fortress", name: "Won one" }]), "Achievement unlocked in Test Fortress: Won one.");
  assert.equal(achievementSay([{ seq: 1, platform: "xbox", game: "", name: "First lap!" }]), "Achievement unlocked: First lap!");
  const four = [1, 2, 3, 4].map((seq) => ({ seq, platform: "xbox" as const, game: "Test Racer", name: `Lap ${seq}` }));
  assert.equal(achievementSay(four), "4 achievements unlocked: Lap 1 in Test Racer, Lap 2 in Test Racer, Lap 3 in Test Racer, and 1 more.");
});

test("not in bedtime, away (standby) or guest mode; in normal, coding and gaming he says it", () => {
  for (const mode of modes) assert.equal(speaksUnprompted(mode, "achievement"), ["normal", "coding", "gaming"].includes(mode), mode);
  assert.equal(speaksUnprompted("gaming", "trains"), false, "gaming still keeps train news to itself");
});

test("the first answer only sets where he's up to, so a restart never repeats old news; later news is queued once, with the hub's quiet flag", async () => {
  const controller = new AbortController();
  const replies: AchievementReply[] = [
    { status: 200, fields: { seq: 3, quiet: false, news: [one] } },
    { status: 200, fields: { seq: 4, quiet: true, news: [{ ...one, seq: 4, name: "Won two" }] } },
    { status: 404, fields: { error: "Achievements are switched off: set ACHIEVEMENTS to on" } },
    { status: 404, fields: { error: "Not Found" } },
    { status: 500, fields: { error: "broken" } },
    { status: 200, fields: { seq: 4, quiet: false, news: [] } },
  ];
  const asked: number[] = [];
  const watch = watchAchievements({ ask: async (after) => (asked.push(after), replies.shift() ?? (controller.abort(), { status: 200, fields: { seq: 4, quiet: false, news: [] } })), signal: controller.signal, pollMs: 1, nudgeMs: 1, wait: async () => {} });
  const seen: AchievementEvent[] = [];
  let took: ReturnType<typeof watch.take> | null = null;
  for await (const event of watch.events) {
    seen.push(event);
    if (event.kind === "achievements" && took === null) took = watch.take();
    if (controller.signal.aborted) break;
  }
  assert.deepEqual(took, { got: [{ seq: 4, platform: "steam", game: "Test Fortress", name: "Won two" }], quiet: true });
  assert.deepEqual(asked.slice(0, 3), [0, 3, 4]);
  assert.deepEqual(seen.filter((event) => event.kind === "achievements note").map((event) => (event as { line: string }).line), [achievementsOldHubNote, achievementsUnreachableNote("broken"), achievementsBackNote]);
});

test("switched off at the hub he drops what's waiting and keeps asking with nothing said; on again, the first answer only sets where he's up to", async () => {
  const controller = new AbortController();
  const off = { status: 404, fields: { error: "Achievements are switched off: they need STEAM_API_KEY and STEAM_ID, or XBOX=on, in api/.env" } };
  const news = (seq: number) => ({ status: 200, fields: { seq, quiet: false, news: [{ ...one, seq }] } });
  const replies = [{ status: 200, fields: { seq: 3, quiet: false, news: [] } }, news(4), off, off, news(9), news(10)];
  const asked: number[] = [];
  const watch = watchAchievements({ ask: async (after) => (asked.push(after), replies.shift() ?? (controller.abort(), off)), signal: controller.signal, pollMs: 1, nudgeMs: 1, wait: async () => {} });
  const seen: AchievementEvent[] = [];
  const had: number[][] = [];
  for await (const event of watch.events) {
    seen.push(event);
    if (asked.length === 6) had.push(watch.take().got.map((got) => got.seq));
  }
  assert.ok(seen.every((event) => event.kind === "achievements"), "nothing is printed for a switch that's off");
  assert.deepEqual(asked.slice(0, 6), [0, 3, 4, 0, 0, 9]);
  assert.deepEqual(had.flat(), [10], "what was waiting when it went off is gone, and what came while it was off isn't news");
});

test("switched off at the hub, the hub starting again says nothing either; once it's on, a hub that can't be asked is said", async () => {
  const control = new AbortController();
  const off = { status: 404, fields: { error: "Achievements are switched off: they need STEAM_API_KEY and STEAM_ID, or XBOX=on, in api/.env" } };
  const replies = [off, new TypeError("fetch failed"), new TypeError("fetch failed"), off, { status: 200, fields: { seq: 1, quiet: false, news: [] } }, new TypeError("fetch failed")];
  const seen: string[] = [];
  const news = watchAchievements({ ask: async () => { const next = replies.shift(); if (next === undefined) { control.abort(); throw new Error("done"); } if (next instanceof Error) throw next; return next; }, signal: control.signal, wait: async () => {} });
  for await (const event of news.events) seen.push(event.kind === "achievements note" ? event.line : event.kind);
  assert.deepEqual(seen, [achievementsUnreachableNote("fetch failed")]);
});
