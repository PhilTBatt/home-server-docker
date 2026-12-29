import assert from "node:assert/strict";
import { mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { hubSettings, type Seen } from "./registry.js";
import { createSwitchChanges, mostSwitchChanges, readSwitchChanges, switchesNow } from "./switch-changes.js";

const on: Seen = { value: "on", given: true };
const off: Seen = { value: "off", given: true };

async function hub() {
  const file = join(await mkdtemp(join(tmpdir(), "switch-changes-")), "switch-changes.json");
  const start = async (seen: Record<string, Seen>, day: string) => {
    const lines: string[] = [];
    const changes = createSwitchChanges({ seen, file, now: () => new Date(`${day}T12:00:00Z`), log: (facts) => lines.push(String(facts.event)) });
    await changes.note();
    return { last: changes.last(), lines };
  };
  return { file, start };
}

test("the first start only takes note of how the switches are, and says nothing changed", async () => {
  const { file, start } = await hub();
  assert.deepEqual(await start({ MORNING: on, BENCH_CAMERA: off }, "2026-12-20"), { last: null, lines: [] });
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { on: { MORNING: true, BENCH_CAMERA: false }, changes: [] });
  assert.equal((await stat(file)).mode & 0o777, 0o600);
});

test("a switch that's different at the next start is the last one changed, by its plain name, with the day, however it was changed", async () => {
  const { start } = await hub();
  await start({ MORNING: on, BENCH_CAMERA: off }, "2026-12-20");
  assert.deepEqual((await start({ MORNING: on, BENCH_CAMERA: on }, "2026-12-21")).last, { name: "Jarvis watching a build through your phone", on: true, day: "2026-12-21", others: 0 });
  assert.equal((await start({ MORNING: on, BENCH_CAMERA: on }, "2026-12-22")).last?.day, "2026-12-21", "a restart with nothing changed keeps it");
  assert.deepEqual((await start({ MORNING: off, BENCH_CAMERA: off }, "2026-12-23")).last, { name: "the wake-up in the morning", on: false, day: "2026-12-23", others: 1 });
});

test("a switch that's new to the hub isn't one he changed", async () => {
  const { start } = await hub();
  await start({ MORNING: on }, "2026-12-20");
  assert.equal((await start({ MORNING: on, BENCH_CAMERA: on }, "2026-12-21")).last, null);
});

test("only names, on or off and the day are ever kept: never a value, a key or a setting with words", async () => {
  const { file, start } = await hub();
  const seen = { MORNING: on, FORECAST_SOURCE: { value: "metoffice", given: true }, NTFY_TOPIC: { value: "set", given: true }, API_TOKEN: { value: "secret-value", given: true } };
  await start(seen, "2026-12-20");
  await start({ ...seen, MORNING: off, FORECAST_SOURCE: { value: "both", given: true } }, "2026-12-21");
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { on: { MORNING: false }, changes: [{ key: "MORNING", on: false, day: "2026-12-21" }] });
  assert.ok(Object.keys(switchesNow(Object.fromEntries(hubSettings.map((entry) => [entry.key, on])))).length > 50);
});

test("a protection that was switched off is never named on a screen", async () => {
  const { start } = await hub();
  await start({ LOGIN_GUARD: on, LOCKDOWN: on, WALL_PAIR_WINDOW: on, MORNING: on }, "2026-12-20");
  assert.equal((await start({ LOGIN_GUARD: off, LOCKDOWN: off, WALL_PAIR_WINDOW: off, MORNING: on }, "2026-12-21")).last, null);
});

test("a damaged file is started again and said once, and only so many changes are kept", async () => {
  const { file, start } = await hub();
  await writeFile(file, "{ not json");
  assert.deepEqual((await start({ MORNING: on }, "2026-12-20")).lines, ["unreadable"]);
  assert.deepEqual((await start({ MORNING: off }, "2026-12-21")).last?.name, "the wake-up in the morning");
  const many = readSwitchChanges(JSON.stringify({ on: {}, changes: Array.from({ length: 90 }, () => ({ key: "MORNING", on: true, day: "2026-12-20" })) }));
  assert.equal(many?.changes.length, mostSwitchChanges);
  assert.deepEqual(readSwitchChanges('{"on":{"MORNING":"yes","EVIL":true},"changes":[{"key":"EVIL","on":true,"day":"2026-12-20"},{"key":"MORNING","on":true,"day":"today"}]}'), { on: {}, changes: [] });
});
