import assert from "node:assert/strict";
import { test } from "node:test";
import { achievementSay, achievementsBackNote, achievementsOf, achievementsOffNote, achievementsOldHubNote, achievementsUnreachableNote, watchAchievements, type AchievementEvent, type AchievementReply } from "./achievement-news.js";
import { speaksUnprompted, modes } from "./modes.js";
import { readConfig } from "./config.js";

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
  assert.deepEqual(seen.filter((event) => event.kind === "achievements note").map((event) => (event as { line: string }).line), [achievementsOffNote, achievementsOldHubNote, achievementsUnreachableNote("broken"), achievementsBackNote]);
});

test("JARVIS_ACHIEVEMENTS is off unless on, is left out of the settings while off, and needs the hub's tools", () => {
  const base = { ANTHROPIC_API_KEY: "sk-ant-api03-test", JARVIS_LOG: "off" };
  assert.equal("achievements" in readConfig(base), false);
  assert.equal(readConfig({ ...base, JARVIS_HUB_TOOLS: "on", API_TOKEN: "a-token", JARVIS_ACHIEVEMENTS: " on " }).achievements, true);
  assert.throws(() => readConfig({ ...base, JARVIS_ACHIEVEMENTS: "on" }), /needs JARVIS_HUB_TOOLS=on/);
  assert.throws(() => readConfig({ ...base, JARVIS_ACHIEVEMENTS: "yes" }), /JARVIS_ACHIEVEMENTS must be on or off/);
});
