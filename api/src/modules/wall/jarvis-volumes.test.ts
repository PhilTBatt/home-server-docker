import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import Fastify from "fastify";
import cookie from "@fastify/cookie";
import { readConfig } from "../../config.js";
import { createJarvisVolumes, jarvisVolumesKeptMs, jarvisVolumesShape, readJarvisVolumes, volumeNames, volumesBodyLimit, volumesCallers, volumesNotTaken, type JarvisVolumes } from "./jarvis-volumes.js";
import { switchedOff, wall, wallReads } from "./routes.js";

const good = { voice: 60, alarm: 37, reminders: 41, quiet: false, defaults: ["alarm"] };
const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "off", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off" };

test("his volumes are taken only as three whole numbers from 0 to 100, quiet as true or false and which are defaults, with nothing else, or refused whole", () => {
  assert.deepEqual(readJarvisVolumes({ volumes: good }), good);
  assert.deepEqual(readJarvisVolumes({ volumes: { ...good, voice: 0, alarm: 100, quiet: true, defaults: ["reminders", "voice", "alarm"] } }), { voice: 0, alarm: 100, reminders: 41, quiet: true, defaults: ["voice", "alarm", "reminders"] }, "the defaults are kept in one order, so the same news twice reads as the same");
  assert.deepEqual(readJarvisVolumes({ volumes: { ...good, defaults: [] } })?.defaults, []);
  const bad: unknown[] = [
    null,
    [],
    "volumes",
    {},
    { volumes: null },
    { volumes: [60, 37, 41] },
    { volumes: good, switches: {} },
    { volumes: good, extra: 1 },
    { switches: good },
    { volumes: { ...good, more: 1 } },
    { volumes: { ...good, music: 40 } },
    { volumes: { voice: 60, alarm: 37, reminders: 41, quiet: false } },
    { volumes: { voice: 60, alarm: 37, quiet: false, defaults: [] } },
    { volumes: { voice: 60, alarm: 37, quiet: false, defaults: [], music: 40 } },
    { volumes: { ...good, voice: 101 } },
    { volumes: { ...good, alarm: -1 } },
    { volumes: { ...good, alarm: -0 } },
    { volumes: { ...good, reminders: 60.5 } },
    { volumes: { ...good, voice: "60" } },
    { volumes: { ...good, voice: null } },
    { volumes: { ...good, voice: true } },
    { volumes: { ...good, voice: [60] } },
    { volumes: { ...good, voice: 1e3 } },
    { volumes: { ...good, quiet: "false" } },
    { volumes: { ...good, quiet: 0 } },
    { volumes: { ...good, quiet: null } },
    { volumes: { ...good, defaults: "alarm" } },
    { volumes: { ...good, defaults: { 0: "alarm" } } },
    { volumes: { ...good, defaults: ["music"] } },
    { volumes: { ...good, defaults: ["alarm", "alarm"] } },
    { volumes: { ...good, defaults: ["voice", "alarm", "reminders", "voice"] } },
    { volumes: { ...good, defaults: [1] } },
    { volumes: { ...good, defaults: [["alarm"]] } },
    JSON.parse('{"volumes":{"voice":60,"alarm":37,"reminders":41,"quiet":false,"defaults":[],"__proto__":{"x":1}}}'),
    JSON.parse('{"volumes":{"alarm":37,"reminders":41,"quiet":false,"defaults":[],"__proto__":{"voice":60}}}'),
    JSON.parse('{"volumes":{"voice":60,"alarm":37,"reminders":41,"quiet":false,"defaults":[]},"__proto__":{"x":1}}'),
    { volumes: Object.assign(Object.create({ voice: 60 }), { alarm: 37, reminders: 41, quiet: false, defaults: [], music: 40 }) },
  ];
  for (const body of bad) assert.equal(readJarvisVolumes(body), null, JSON.stringify(body));
  assert.deepEqual([...volumeNames], ["voice", "alarm", "reminders"]);
});

test("the hub keeps his volumes in memory for 15 minutes with their age, then forgets the numbers and says they're old; before he's sent any it says never", () => {
  const volumes = createJarvisVolumes();
  assert.deepEqual(volumes.view(1_000), { state: "never" });
  assert.deepEqual(volumes.tell({ volumes: good }, 1_000), { defaults: 1, changed: true });
  assert.deepEqual(volumes.view(1_000 + 3 * 60_000), { state: "known", ageMs: 3 * 60_000, ...good });
  assert.deepEqual(volumes.tell({ volumes: { ...good, defaults: ["alarm"] } }, 2_000), { defaults: 1, changed: false });
  assert.deepEqual(volumes.tell({ volumes: { ...good, voice: 61 } }, 3_000), { defaults: 1, changed: true });
  assert.deepEqual(volumes.tell({ volumes: { ...good, voice: 999 } }, 4_000), { refused: jarvisVolumesShape });
  assert.equal((volumes.view(5_000) as { voice: number }).voice, 61, "a refused body leaves the last numbers and their age alone");
  assert.equal((volumes.view(5_000) as { ageMs: number }).ageMs, 2_000);
  assert.equal((volumes.view(2_000) as { ageMs: number }).ageMs, 0, "a clock that steps back never gives an age below nothing");
  assert.equal(volumes.view(3_000 + jarvisVolumesKeptMs).state, "known");
  assert.deepEqual(volumes.view(3_001 + jarvisVolumesKeptMs), { state: "old" });
  assert.deepEqual(volumes.view(3_000), { state: "old" }, "once they've aged out the numbers are gone, not hidden");
  assert.deepEqual(volumes.tell({ volumes: good }, 9_000_000), { defaults: 1, changed: true });
  assert.equal(volumes.view(9_000_000).state, "known");
  assert.equal(jarvisVolumesKeptMs, 15 * 60_000);
  const seen = volumes.view(9_000_000) as { defaults: string[] };
  seen.defaults.push("voice");
  assert.deepEqual((volumes.view(9_000_000) as { defaults: string[] }).defaults, ["alarm"], "a reader can't change what's kept");
});

async function routeApp(options: { volumes?: JarvisVolumes; wallOn?: boolean; logs?: string[] }) {
  const who = { caller: "jarvis" };
  const app = Fastify(options.logs === undefined ? {} : { logger: { level: "info", stream: { write: (line: string) => void options.logs?.push(line) } } });
  await app.register(cookie);
  app.decorateRequest("caller", "none");
  app.addHook("onRequest", async (request) => {
    (request as { caller: string }).caller = who.caller;
  });
  const config = readConfig(fewest);
  app.register(wall, { prefix: "/wall", features: { ...config.features, wall: options.wallOn !== false }, settings: config.wall, jarvisVolumes: options.volumes, now: () => 50_000 });
  return { app, who };
}

test("POST /wall/jarvis/volumes is a 404 unless the hub is keeping them, takes only Jarvis's own token, answers a count and never the numbers, and logs counts only", async () => {
  const logs: string[] = [];
  const volumes = createJarvisVolumes();
  const { app, who } = await routeApp({ volumes, logs });
  const post = (payload: unknown) => app.inject({ method: "POST", url: "/wall/jarvis/volumes", payload: payload as object });
  for (const caller of ["hub", "login", "wall", "deckbuilder", "location", "none"]) {
    who.caller = caller;
    const reply = await post({ volumes: good });
    assert.deepEqual([reply.statusCode, reply.json()], [403, volumesCallers], caller);
  }
  assert.deepEqual(volumes.view(50_000), { state: "never" }, "a refused caller's numbers are never kept");
  who.caller = "jarvis";
  const taken = await post({ volumes: good });
  assert.deepEqual([taken.statusCode, taken.json()], [200, { count: 3 }]);
  assert.deepEqual(volumes.view(50_000), { state: "known", ageMs: 0, ...good });
  await post({ volumes: good });
  await post({ volumes: { ...good, quiet: true, voice: 25 } });
  const lines = logs.filter((line) => line.includes("Jarvis told the hub his volumes"));
  assert.equal(lines.length, 2, "the same numbers again aren't logged");
  assert.deepEqual(lines.map((line) => JSON.parse(line).jarvisVolumes), [{ count: 3, defaults: 1 }, { count: 3, defaults: 1 }]);
  const logged = logs.map((line) => JSON.stringify(Object.fromEntries(Object.entries(JSON.parse(line) as Record<string, unknown>).filter(([key]) => !["time", "pid", "hostname"].includes(key)))));
  assert.ok(logged.length >= 2 && !/37|41|25|60|"voice"|"alarm"|reminders|quiet/.test(logged.join("")), "the log has counts, never a level or which is which");
  assert.ok(!logged.some((line) => line.includes("/wall/jarvis/volumes")), "and the requests themselves aren't logged");
  const refused = await post({ volumes: { ...good, voice: 101 } });
  assert.deepEqual([refused.statusCode, refused.json()], [400, { error: jarvisVolumesShape }]);
  assert.equal((await post({ volumes: good, switches: { JARVIS_WALL: "on" } })).statusCode, 400);
  assert.equal((volumes.view(50_000) as { voice: number }).voice, 25, "a refused body changes nothing");
  const big = await app.inject({ method: "POST", url: "/wall/jarvis/volumes", headers: { "content-type": "application/json" }, payload: JSON.stringify({ volumes: good, pad: "x".repeat(volumesBodyLimit) }) });
  assert.equal(big.statusCode, 413);
  assert.ok(JSON.stringify({ volumes: { voice: 100, alarm: 100, reminders: 100, quiet: false, defaults: ["voice", "alarm", "reminders"] } }).length < volumesBodyLimit / 2, "the fullest real body fits with room to spare");
  for (const method of ["GET", "PUT", "DELETE"] as const) assert.equal((await app.inject({ method, url: "/wall/jarvis/volumes" })).statusCode, 404, `${method}: there's no way to read them back here`);
  await app.close();
  const off = await routeApp({});
  const none = await off.app.inject({ method: "POST", url: "/wall/jarvis/volumes", payload: { volumes: good } });
  assert.deepEqual([none.statusCode, none.json()], [404, volumesNotTaken], "with the Settings page off the hub takes nothing, as before");
  await off.app.close();
  const noWall = await routeApp({ volumes: createJarvisVolumes(), wallOn: false });
  const walled = await noWall.app.inject({ method: "POST", url: "/wall/jarvis/volumes", payload: { volumes: good } });
  assert.deepEqual([walled.statusCode, walled.json()], [404, switchedOff]);
  await noWall.app.close();
  assert.ok(![...wallReads].some((route) => route.includes("volumes")), "the wall's own token reaches no volumes route");
});

test("only the Settings page's route reads his volumes: the wall's switches page, the how page and the Switches page are never handed them", () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
  const app = read("../../../src/app.ts");
  assert.deepEqual(
    app.split("\n").filter((line) => /jarvisVolumes/i.test(line)).map((line) => line.trim().slice(0, 60)),
    ['import { createJarvisVolumes } from "./modules/wall/jarvis-volumes.js";'.slice(0, 60), "const jarvisVolumes = options.config.settingsGeneral?.on === true ? createJarvisVolumes() : undefined;".slice(0, 60), 'app.register(settingsRoutes, { prefix: "/settings", general: generalFacts, jarvisVolumes,'.slice(0, 60), 'app.register(wall, { prefix: "/wall", features: options.config.features, settings: options.config.wall,'.slice(0, 60)],
    "app.ts makes the store only with SETTINGS_GENERAL on and hands it to two plugins, nothing else",
  );
  const wallRoutes = read("../../../src/modules/wall/routes.ts");
  assert.equal(wallRoutes.split("options.jarvisVolumes").length - 1, 2, "the wall's routes use it in the one POST handler: the off check and the tell");
  assert.doesNotMatch(wallRoutes, /jarvisVolumes[^;\n]*\.view\(/, "and never read it");
  const settingsRoutes = read("../../../src/modules/settings/routes.ts");
  assert.equal(settingsRoutes.split("jarvisVolumes?.view(").length - 1, 1, "one read, in GET /settings/general");
  assert.match(settingsRoutes.slice(settingsRoutes.indexOf('app.get("/general"'), settingsRoutes.indexOf('app.post("/flip"')), /jarvisVolumes\?\.view\(/);
  for (const file of ["switchboard.ts", "how.ts", "picture.ts", "jarvis.ts", "page-data.ts"]) assert.doesNotMatch(read(`../../../src/modules/wall/${file}`), /jarvis-volumes|JarvisVolumes/, file);
  for (const file of ["page.ts", "flip.ts", "registry.ts"]) assert.doesNotMatch(read(`../../../src/modules/settings/${file}`), /jarvis-volumes|JarvisVolumes/, file);
});
