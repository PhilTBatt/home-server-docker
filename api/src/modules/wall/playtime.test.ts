import assert from "node:assert/strict";
import { test } from "node:test";
import { playTimeView, type PlaySession } from "../playtime/log.js";
import { playTimePage } from "./playtime.js";

const s = (platform: PlaySession["platform"], id: string, name: string, start: string, end: string): PlaySession => ({ platform, id, name, start, end });

test("the play time page is the API's view with kind playtime, pinned here exactly as the wall's fixture has it", () => {
  const sessions = [
    s("steam", "440", "Test Fortress", "2026-11-24T19:00:00.000Z", "2026-11-24T20:30:00.000Z"),
    s("steam", "440", "Test Fortress", "2026-12-01T19:00:00.000Z", "2026-12-01T20:00:00.000Z"),
    s("xbox", "1111111111", "Test Racer", "2026-12-02T18:00:00.000Z", "2026-12-02T19:45:00.000Z"),
    s("xbox", "1111111111", "Test Racer", "2026-11-17T18:00:00.000Z", "2026-11-17T21:00:00.000Z"),
    s("xbox", "2222222222", "Test Quest", "2026-11-25T18:00:00.000Z", "2026-11-25T18:40:00.000Z"),
    s("steam", "620", "Puzzle Portals", "2026-11-30T21:00:00.000Z", "2026-11-30T21:25:00.000Z"),
    s("steam", "620", "Puzzle Portals", "2026-11-03T21:00:00.000Z", "2026-11-03T23:25:00.000Z"),
  ];
  const view = playTimeView(sessions, Date.parse("2026-12-02T20:00:00.000Z"), { playing: { platform: "xbox", id: "1111111111", name: "Test Racer", since: "2026-12-02T18:00:00.000Z" }, steam: [{ id: "440", name: "Test Fortress", minutes: 155 }, { id: "620", name: "Puzzle Portals", minutes: 25 }] });
  assert.equal(JSON.stringify(playTimePage(view)), '{"kind":"playtime","at":"2026-12-02T20:00:00.000Z","week":{"start":"2026-11-30","minutes":190,"games":[{"platform":"xbox","id":"1111111111","name":"Test Racer","minutes":105,"lastWeek":0},{"platform":"steam","id":"440","name":"Test Fortress","minutes":60,"lastWeek":90},{"platform":"steam","id":"620","name":"Puzzle Portals","minutes":25,"lastWeek":0},{"platform":"xbox","id":"2222222222","name":"Test Quest","minutes":0,"lastWeek":40}]},"lastWeek":{"start":"2026-11-23","minutes":130},"weeks":[{"start":"2026-10-12","minutes":0},{"start":"2026-10-19","minutes":0},{"start":"2026-10-26","minutes":0},{"start":"2026-11-02","minutes":145},{"start":"2026-11-09","minutes":0},{"start":"2026-11-16","minutes":180},{"start":"2026-11-23","minutes":130},{"start":"2026-11-30","minutes":190}],"playing":{"platform":"xbox","name":"Test Racer","since":"2026-12-02T18:00:00.000Z"},"check":[{"id":"440","name":"Test Fortress","ours":150,"steam":155},{"id":"620","name":"Puzzle Portals","ours":25,"steam":25}],"kept":{"sessions":7,"from":"2026-11-03T21:00:00.000Z"}}');
});
