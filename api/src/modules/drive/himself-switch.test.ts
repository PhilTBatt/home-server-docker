import assert from "node:assert/strict";
import { access, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { sessionsOn } from "../auth/test-phone.js";
import { fewest, hub, jarvis } from "../gadgets/test-app.js";
import { startCheck } from "../settings/check.js";
import { hubSettings } from "../settings/registry.js";
import { featuresShown } from "../system/shown.js";

const on = { ...sessionsOn, PICO_GADGETS: "on", DRIVE_MODE: "on", JARVIS_DRIVES: "on" };

test("JARVIS_DRIVES is left out unless on, needs DRIVE_MODE, LOGIN_SESSIONS and Jarvis's own token, and takes only on or off", () => {
  assert.ok(!("jarvisDrives" in readConfig({ ...fewest, ...on, JARVIS_DRIVES: "" })));
  assert.ok(!("jarvisDrives" in readConfig({ ...fewest, ...on, JARVIS_DRIVES: "off" })), "drive mode alone doesn't let him drive");
  assert.deepEqual(readConfig({ ...fewest, ...on }).jarvisDrives, { on: true });
  const message = "Settings in api/.env with a value that isn't allowed: JARVIS_DRIVES (on needs DRIVE_MODE=on, LOGIN_SESSIONS=on and Jarvis's own token, JARVIS_API_TOKEN, too)";
  assert.throws(() => readConfig({ ...fewest, ...on, DRIVE_MODE: "off" }), { message });
  assert.throws(() => readConfig({ ...fewest, ...on, DRIVE_MODE: "" }), { message });
  assert.throws(() => readConfig({ ...fewest, DRIVE_MODE: "on", JARVIS_DRIVES: "on", LOGIN_SESSIONS: "off" }), /JARVIS_DRIVES \(on needs DRIVE_MODE=on, LOGIN_SESSIONS=on/, "or the hub's own token, sent as a cookie, would count as his login and see the pictures");
  assert.throws(() => readConfig({ ...fewest, ...on, JARVIS_API_TOKEN: "" }), { message }, "every ask of his comes with his own token");
  assert.deepEqual(startCheck({ ...fewest, ...on }, [{ key: "DRIVE_MODE", on: false }]).rows, [{ key: "DRIVE_MODE", missing: [], wrong: ["JARVIS_DRIVES"], with: ["JARVIS_API_TOKEN", "LOGIN_SESSIONS"], other: false }], "turning drive mode off with this still on is caught by name before the hub restarts");
  for (const value of ["yes", "On", "1", "true"]) assert.throws(() => readConfig({ ...fewest, ...on, JARVIS_DRIVES: value }), /JARVIS_DRIVES/, value);
});

test("the Switches page says he drives and that pictures go to Claude, and only the desk can change it", () => {
  assert.deepEqual(hubSettings.find((one) => one.key === "JARVIS_DRIVES"), { key: "JARVIS_DRIVES", name: "Jarvis driving the robot, pictures go to Claude", category: "making", phone: "desk" });
  assert.deepEqual(readConfig({ ...fewest, ...on }).settings?.seen.JARVIS_DRIVES, { value: "on", given: true });
  assert.deepEqual(readConfig(fewest).settings?.seen.JARVIS_DRIVES, { value: "off", given: false });
});

test("the features list has it only when it's on, a trial hub never does, and with it off nothing answers and no count is kept", async (t) => {
  assert.equal(featuresShown(readConfig({ ...fewest, ...on }), false).jarvisDrives, true);
  assert.ok(!("jarvisDrives" in readConfig({ ...fewest, ...on, TRIAL: "on" })));
  const dir = await mkdtemp(join(tmpdir(), "drive-himself-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const driveHimselfFile = join(dir, "drive-himself.json");
  const app = await buildApp({ logger: false, config: readConfig({ ...fewest, ...on, JARVIS_DRIVES: "off" }), driveFile: join(dir, "drive.json"), driveHimselfFile });
  t.after(() => app.close());
  const features = (await app.inject({ url: "/system/features", headers: hub })).json() as Record<string, unknown>;
  assert.deepEqual([features.driveMode, "jarvisDrives" in features], [true, false]);
  assert.equal((await app.inject({ url: "/drive/himself", headers: jarvis })).statusCode, 404);
  assert.equal((await app.inject({ method: "POST", url: "/drive/himself/go", headers: jarvis, payload: { goal: "look", words: "have a look round" } })).statusCode, 404);
  await assert.rejects(access(driveHimselfFile));
});

test("the real hub keeps the day's count beside its other files, so a restart doesn't hand out the day's pictures again", async () => {
  const server = await readFile(join(import.meta.dirname, "..", "..", "..", "src", "server.ts"), "utf8");
  assert.match(server, /driveHimselfFile: join\(dataDir, "drive-himself\.json"\)/);
});
