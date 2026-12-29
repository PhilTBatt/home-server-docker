import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import type { NetworkPage } from "../network/network.js";
import type { Notification } from "../notify/notifier.js";
import { createDevices, devicesPage, floodAlert, newDeviceAlert, scoutView, unnamed, type DevicesFacts, type DevicesPage } from "./devices.js";
import { readScoutText, scoutWhys } from "./scout.js";
import { deviceKinds, mostNewPerLook, mostShown, mostTracked } from "./settings.js";
import { mergeSeen, emptyState, readState } from "./track.js";

const dirs: string[] = [];
after(async () => {
  for (const dir of dirs) await rm(dir, { recursive: true, force: true });
});

async function folder(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "b99-devices-"));
  dirs.push(dir);
  return dir;
}

function scoutFile(at: string, seen: { ip: string; mac: string; state: string }[], ping?: unknown): string {
  return JSON.stringify({ scout: 1, at, parts: { ...(ping === undefined ? {} : { ping }), neigh: { at, ok: true, seen } } }) + "\n";
}

const phone = { ip: "192.168.50.31", mac: "da:a1:19:00:11:22", state: "reachable" };
const box = { ip: "192.168.50.40", mac: "00:1a:2b:00:11:33", state: "reachable" };
const telly = { ip: "192.168.50.41", mac: "00:1a:2b:00:11:44", state: "stale" };

function counter(): () => string {
  let n = 0;
  return () => (++n).toString(16).padStart(12, "a");
}

async function setUp(start: number) {
  const dir = await folder();
  const clock = { now: start };
  const sent: Notification[] = [];
  const logs: [DevicesFacts, string][] = [];
  const scoutPath = join(dir, "scout.json");
  const tracker = createDevices({ scoutPath, file: join(dir, "data", "devices.json"), namesFile: join(dir, "data", "names.json"), now: () => clock.now, makeId: counter(), send: async (one) => void sent.push(one), log: (facts, line) => void logs.push([facts, line]) });
  return { dir, clock, sent, logs, scoutPath, tracker };
}

test("a new device buzzes the phone once, with no name or address in the words, and never on the first look", async () => {
  const at = Date.parse("2026-11-29T12:00:30.000Z");
  const { clock, sent, scoutPath, tracker } = await setUp(at);
  await writeFile(scoutPath, scoutFile("2026-11-29T12:00:00Z", [phone, box]));
  await tracker.check();
  assert.deepEqual(sent, []);
  await tracker.check();
  assert.deepEqual(sent, [], "the same file twice is looked at once");
  await writeFile(scoutPath, scoutFile("2026-11-29T12:05:00Z", [phone, box, { ...telly, state: "reachable" }]));
  clock.now = Date.parse("2026-11-29T12:05:30.000Z");
  await tracker.check();
  assert.deepEqual(sent, [newDeviceAlert(1)]);
  assert.doesNotMatch(JSON.stringify(sent), /192\.168|00:1a|da:a1/);
  assert.equal((sent as Notification[])[0].urgent, undefined, "bedtime holds it like any other alert");
});

test("several new devices at once are one message; past 20 it says 20+", () => {
  assert.equal(newDeviceAlert(3).title, "3 new devices on the home network");
  assert.equal(newDeviceAlert(25).title, "20+ new devices on the home network");
  assert.match(newDeviceAlert(1).message, /in the app, under Around the house/);
});

test("the page lists what was seen, online now from the latest look, named by Phil, then by the network page's names, then as unnamed", async () => {
  const at = Date.parse("2026-11-29T12:00:30.000Z");
  const { scoutPath, tracker, dir } = await setUp(at);
  await writeFile(scoutPath, scoutFile("2026-11-29T12:00:00Z", [phone, box, { ...telly, state: "reachable" }]));
  await tracker.check();
  await writeFile(scoutPath, scoutFile("2026-11-29T12:05:00Z", [phone, box, telly]));
  await tracker.check();
  const before = await tracker.page(false);
  const ids = Object.fromEntries(before.devices.map((device) => [device.ip, device.id]));
  assert.equal(await tracker.name(ids["192.168.50.40"], "Xbox", "console"), "ok");
  const network: NetworkPage = { kind: "network", guest: false, adguard: { state: "ok", why: null, queries: 1, blocked: 0, statsHours: 24, logCapped: false }, tailscale: { state: "off", why: null }, devices: [{ name: "living-room-tv", addresses: ["192.168.50.41"], adguard: true, tailscale: false, online: null, lastSeen: null, os: null, kind: "tv", queries: 1, blocked: 0, topBlocked: [] }, { name: "192.168.50.31", addresses: ["192.168.50.31"], adguard: true, tailscale: false, online: null, lastSeen: null, os: null, kind: "other", queries: 1, blocked: 0, topBlocked: [] }] };
  const page = await tracker.page(false, async () => network);
  assert.deepEqual(page.devices.map((device) => [device.name, device.named, device.kind, device.online, device.ip, device.random]), [
    ["Xbox", true, "console", true, "192.168.50.40", false],
    [unnamed, false, "other", true, "192.168.50.31", true],
    ["living-room-tv", false, "tv", false, "192.168.50.41", false],
  ]);
  assert.deepEqual(page.counts, { known: 3, online: 2, newToday: 3, named: 1 });
  assert.equal(page.devices[0].today, "000000000000100000000000");
  assert.equal(page.devices[0].days.length, 7);
  assert.equal(page.devices[0].days[6].date, "2026-11-29");
  const names = JSON.parse(await readFile(join(dir, "data", "names.json"), "utf8"));
  assert.deepEqual(names, { [ids["192.168.50.40"]]: { name: "Xbox", kind: "console" } });
  assert.equal((await stat(join(dir, "data", "names.json"))).mode & 0o777, 0o600);
  assert.equal((await stat(join(dir, "data", "devices.json"))).mode & 0o777, 0o600);
  assert.equal((await stat(join(dir, "data"))).mode & 0o777, 0o700);
});

test("a name from the network page goes only to the device last seen at that address, never to an older one that had it before", async () => {
  const at = Date.parse("2026-11-29T12:00:30.000Z");
  const { clock, scoutPath, tracker } = await setUp(at);
  await writeFile(scoutPath, scoutFile("2026-11-29T12:00:00Z", [phone, telly, { ...box, ip: "192.168.50.41" }]));
  await tracker.check();
  await writeFile(scoutPath, scoutFile("2026-11-29T12:05:00Z", [phone, { ...telly, state: "reachable" }]));
  clock.now = Date.parse("2026-11-29T12:05:30.000Z");
  await tracker.check();
  const network: NetworkPage = { kind: "network", guest: false, adguard: { state: "ok", why: null, queries: 1, blocked: 0, statsHours: 24, logCapped: false }, tailscale: { state: "off", why: null }, devices: [{ name: "living-room-tv", addresses: ["192.168.50.41"], adguard: true, tailscale: false, online: null, lastSeen: null, os: null, kind: "tv", queries: 1, blocked: 0, topBlocked: [] }] };
  const shown = async (guest: boolean) => Object.fromEntries((await tracker.page(guest, async () => network)).devices.map((device) => [device.id, [device.name, device.kind]]));
  const ids = Object.fromEntries((await tracker.page(false)).devices.map((device) => [device.mac, device.id]));
  for (const guest of [false, true]) {
    const devices = await shown(guest);
    assert.deepEqual([devices[ids[telly.mac]], devices[ids[box.mac]]], [["living-room-tv", "tv"], [unnamed, "other"]]);
  }
  await writeFile(scoutPath, scoutFile("2026-11-29T12:10:00Z", [phone]));
  clock.now = Date.parse("2026-11-29T12:10:30.000Z");
  await tracker.check();
  assert.deepEqual((await shown(false))[ids[telly.mac]], ["living-room-tv", "tv"], "it keeps it while it's away");
});

test("in guest mode the page keeps names, kinds and online only: no addresses, times or timeline", async () => {
  const at = Date.parse("2026-11-29T12:00:30.000Z");
  const { scoutPath, tracker } = await setUp(at);
  await writeFile(scoutPath, scoutFile("2026-11-29T12:00:00Z", [phone, box]));
  await tracker.check();
  const page = await tracker.page(true);
  assert.equal(page.guest, true);
  for (const device of page.devices) assert.deepEqual([device.ip, device.mac, device.random, device.firstSeen, device.lastSeen, device.today, device.days], [null, null, null, null, null, null, []]);
  assert.doesNotMatch(JSON.stringify(page), /192\.168|00:1a|da:a1/);
});

test("in guest mode MAC-like, Cisco-dotted, 12-hex and IPv4-like text is taken out of names from AdGuard or Tailscale, never out of Phil's names", async () => {
  const at = Date.parse("2026-11-29T12:00:30.000Z");
  const { scoutPath, tracker } = await setUp(at);
  const four = { ip: "192.168.50.42", mac: "00:1a:2b:00:11:66", state: "reachable" };
  const five = { ip: "192.168.50.43", mac: "00:1a:2b:00:11:77", state: "reachable" };
  await writeFile(scoutPath, scoutFile("2026-11-29T12:00:00Z", [phone, box, { ...telly, state: "reachable" }, four, five]));
  await tracker.check();
  const ids = Object.fromEntries((await tracker.page(false)).devices.map((device) => [device.ip, device.id]));
  assert.equal(await tracker.name(ids["192.168.50.40"], "Den 10-0-0-1", "console"), "ok");
  const seen = (name: string, address: string) => ({ name, addresses: [address], adguard: true, tailscale: false, online: null, lastSeen: null, os: null, kind: "other" as const, queries: 1, blocked: 0, topBlocked: [] });
  const network: NetworkPage = { kind: "network", guest: false, adguard: { state: "ok", why: null, queries: 1, blocked: 0, statsHours: 24, logCapped: false }, tailscale: { state: "off", why: null }, devices: [seen("Chromecast-AABBCC001122", "192.168.50.31"), seen("printer-192-168-50-41", "192.168.50.41"), seen("esp_aa:bb:cc:00:11:22 (aabb.ccdd.eeff)", "192.168.50.42"), seen("192_168_50_43", "192.168.50.43")] };
  const ipOf = Object.fromEntries(Object.entries(ids).map(([ip, id]) => [id, ip]));
  const names = (page: DevicesPage) => Object.fromEntries(page.devices.map((device) => [ipOf[device.id], device.name]));
  assert.deepEqual(names(await tracker.page(true, async () => network)), {
    "192.168.50.31": "Chromecast",
    "192.168.50.40": "Den 10-0-0-1",
    "192.168.50.41": "printer",
    "192.168.50.42": "esp",
    "192.168.50.43": unnamed,
  });
  const open = names(await tracker.page(false, async () => network));
  assert.equal(open["192.168.50.31"], "Chromecast-AABBCC001122", "outside guest mode nothing is taken out");
});

test("naming refuses a bad kind, an unknown id or words that tidy to nothing; an empty name clears it", async () => {
  const at = Date.parse("2026-11-29T12:00:30.000Z");
  const { scoutPath, tracker } = await setUp(at);
  await writeFile(scoutPath, scoutFile("2026-11-29T12:00:00Z", [box]));
  await tracker.check();
  const id = (await tracker.page(false)).devices[0].id;
  assert.equal(await tracker.name(id, "Xbox", "toaster"), "bad");
  assert.equal(await tracker.name(id, 7, "tv"), "bad");
  assert.equal(await tracker.name(id, "\u200b\u0000", "tv"), "bad");
  assert.equal(await tracker.name("000000000000", "Xbox", "tv"), "unknown");
  assert.equal(await tracker.name(id, "  Xbox  ", undefined), "ok");
  assert.deepEqual([(await tracker.page(false)).devices[0].name, (await tracker.page(false)).devices[0].kind], ["Xbox", "other"]);
  assert.equal(await tracker.name(id, "", undefined), "ok");
  assert.deepEqual((await tracker.page(false)).devices[0].named, false);
});

test("a name that can't be saved is undone and says so", async () => {
  const at = Date.parse("2026-11-29T12:00:30.000Z");
  const dir = await folder();
  const scoutPath = join(dir, "scout.json");
  await writeFile(scoutPath, scoutFile("2026-11-29T12:00:00Z", [box]));
  const tracker = createDevices({ scoutPath, file: join(dir, "devices.json"), namesFile: join(dir, "names.json"), now: () => at, save: async (file) => { if (file.endsWith("names.json")) throw new Error("disk full"); } });
  await tracker.check();
  const id = (await tracker.page(false)).devices[0].id;
  assert.equal(await tracker.name(id, "Xbox", "console"), "not saved");
  assert.equal((await tracker.page(false)).devices[0].named, false);
});

test("what's tracked and named survives a restart", async () => {
  const at = Date.parse("2026-11-29T12:00:30.000Z");
  const { dir, scoutPath, tracker } = await setUp(at);
  await writeFile(scoutPath, scoutFile("2026-11-29T12:00:00Z", [box]));
  await tracker.check();
  const id = (await tracker.page(false)).devices[0].id;
  await tracker.name(id, "Xbox", "console");
  const again = createDevices({ scoutPath, file: join(dir, "data", "devices.json"), namesFile: join(dir, "data", "names.json"), now: () => at });
  const page = await again.page(false);
  assert.deepEqual([page.devices[0].id, page.devices[0].name, page.devices[0].firstSeen], [id, "Xbox", "2026-11-29T12:00:00.000Z"]);
});

test("a scout file older than 12 minutes isn't merged and shows as stale, with online unknown", async () => {
  const { scoutPath, tracker } = await setUp(Date.parse("2026-11-29T12:20:00.000Z"));
  await writeFile(scoutPath, scoutFile("2026-11-29T12:00:00Z", [box]));
  await tracker.check();
  const page = await tracker.page(false);
  assert.deepEqual([page.scout.state, page.devices.length], ["stale", 0]);
  assert.match(page.scout.why ?? "", /home-hub-scout@<user>\.timer/);
});

test("logs hold counts and fixed words only, never an address or a name", async () => {
  const at = Date.parse("2026-11-29T12:00:30.000Z");
  const { scoutPath, tracker, logs } = await setUp(at);
  await writeFile(scoutPath, scoutFile("2026-11-29T12:00:00Z", [phone, box]));
  await tracker.check();
  const id = (await tracker.page(false)).devices[0].id;
  await tracker.name(id, "Secret Name", "phone");
  assert.ok(logs.length >= 2);
  assert.doesNotMatch(JSON.stringify(logs), /192\.168|00:1a|da:a1|Secret|[0-9a-f]{12}/);
  for (const [facts] of logs) for (const value of Object.values(facts)) assert.ok(typeof value === "number" || /^[a-z ]+$/.test(value), String(value));
});

test("the scout's state says why in fixed words", () => {
  const now = Date.parse("2026-11-29T12:00:30.000Z");
  assert.deepEqual(scoutView(null, now).state, "failed");
  assert.deepEqual(scoutView({ state: "failed", why: scoutWhys.notYet }, now), { state: "failed", why: scoutWhys.notYet, at: null, ping: "off", pingWhy: null, answered: null, others: [] });
  const pingless = scoutView(readScoutText(scoutFile("2026-11-29T12:00:00Z", [box], { at: "2026-11-29T12:00:00Z", ok: false, why: "ping-not-allowed" }), now), now);
  assert.deepEqual([pingless.state, pingless.ping, pingless.pingWhy], ["ok", "failed", "Ubuntu's ping_group_range doesn't let the scout ping"]);
  const pinged = scoutView(readScoutText(scoutFile("2026-11-29T12:00:00Z", [box], { at: "2026-11-29T12:00:00Z", ok: true, sent: 253, answered: ["192.168.50.40"] }), now), now);
  assert.deepEqual([pinged.ping, pinged.answered], ["ok", 1]);
});

type Shape = string | readonly string[] | { orNull: Shape } | { list: Shape; most: number } | { [key: string]: Shape };

const instant = { orNull: "instant" } as const;
const hubShape: Shape = {
  kind: ["devices"],
  guest: "boolean",
  scout: { state: ["ok", "stale", "failed"], why: { orNull: "text80" }, at: instant, ping: ["off", "ok", "failed"], pingWhy: { orNull: "text80" }, answered: { orNull: "count" }, others: { list: "part", most: 16 } },
  counts: { known: "count", online: "count", newToday: "count", named: "count" },
  devices: {
    list: {
      id: "id",
      name: "name",
      named: "boolean",
      kind: deviceKinds,
      online: { orNull: "boolean" },
      firstSeen: instant,
      lastSeen: instant,
      today: { orNull: "hours" },
      days: { list: { date: "date", hours: "hours" }, most: 7 },
      ip: { orNull: "ip" },
      mac: { orNull: "mac" },
      random: { orNull: "boolean" },
    },
    most: mostShown,
  },
};

function fits(value: unknown, shape: Shape, where: string): void {
  if (Array.isArray(shape)) return assert.ok(shape.includes(value as string), `${where}: ${String(value)}`);
  if (typeof shape === "string") {
    const ok = {
      text80: typeof value === "string" && value.length > 0 && value.length <= 80,
      name: typeof value === "string" && value.length > 0 && value.length <= 32,
      instant: typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value),
      date: typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value),
      hours: typeof value === "string" && /^[01]{24}$/.test(value),
      id: typeof value === "string" && /^[0-9a-f]{12}$/.test(value),
      ip: typeof value === "string" && /^\d{1,3}(\.\d{1,3}){3}$/.test(value),
      mac: typeof value === "string" && /^[0-9a-f]{2}(:[0-9a-f]{2}){5}$/.test(value),
      part: typeof value === "string" && /^[a-z]{1,16}$/.test(value),
      boolean: typeof value === "boolean",
      count: typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 1000,
    }[shape];
    return assert.ok(ok, `${where}: ${JSON.stringify(value)} is not ${shape}`);
  }
  const record = shape as Record<string, Shape>;
  if ("orNull" in record) return value === null ? undefined : fits(value, record.orNull, where);
  if ("list" in record && "most" in record && Object.keys(record).length === 2) {
    assert.ok(Array.isArray(value) && value.length <= (record.most as unknown as number), `${where} is a list of at most ${String(record.most)}`);
    return (value as unknown[]).forEach((one, i) => fits(one, record.list, `${where}[${i}]`));
  }
  assert.ok(typeof value === "object" && value !== null && !Array.isArray(value), `${where} is an object`);
  assert.deepEqual(Object.keys(value).sort(), Object.keys(record).sort(), `${where} has exactly the keys the hub takes`);
  for (const key of Object.keys(record)) fits((value as Record<string, unknown>)[key], record[key], `${where}.${key}`);
}

function fixturePage(): DevicesPage {
  const at = "2026-11-29T12:00:00.000Z";
  let state = mergeSeen(emptyState, [{ ip: "192.168.50.31", mac: "da:a1:19:00:11:22", state: "reachable" }, { ip: "192.168.50.40", mac: "00:1a:2b:00:11:33", state: "reachable" }], "2026-11-29T08:00:00.000Z", counter()).state;
  state = mergeSeen(state, [{ ip: "192.168.50.40", mac: "00:1a:2b:00:11:33", state: "reachable" }, { ip: "192.168.50.52", mac: "00:1a:2b:00:11:55", state: "reachable" }], at, counter()).state;
  const read = readScoutText(scoutFile(at.replace(".000", ""), [{ ip: "192.168.50.40", mac: "00:1a:2b:00:11:33", state: "reachable" }, { ip: "192.168.50.52", mac: "00:1a:2b:00:11:55", state: "reachable" }], { at: at.replace(".000", ""), ok: true, sent: 253, answered: ["192.168.50.40"] }), Date.parse(at));
  return devicesPage(state, { aaaaaaaaaaa2: { name: "Xbox", kind: "console" } }, read, new Map([["192.168.50.52", { name: "living-room-tv", guestName: "living-room-tv", kind: "tv" }]]), false, Date.parse(at) + 30_000);
}

test("every devices page has exactly the keys and types of the fixture in hub/wall-devices.test.js, so the wall takes it", async () => {
  const at = Date.parse("2026-11-29T12:00:30.000Z");
  const { scoutPath, tracker } = await setUp(at);
  const pages: DevicesPage[] = [fixturePage(), await tracker.page(false)];
  await writeFile(scoutPath, scoutFile("2026-11-29T12:00:00Z", [phone, box]));
  await tracker.check();
  pages.push(await tracker.page(false), await tracker.page(true));
  for (const [i, page] of pages.entries()) fits(page, hubShape, `page ${i}`);
  assert.deepEqual(fixturePage(), pastedFixture, "the fixture pasted in hub/wall-devices.test.js is this page, so update both together");
});

const pastedFixture: DevicesPage = {"kind":"devices","guest":false,"scout":{"state":"ok","why":null,"at":"2026-11-29T12:00:00.000Z","ping":"ok","pingWhy":null,"answered":1,"others":[]},"counts":{"known":3,"online":2,"newToday":3,"named":1},"devices":[{"id":"aaaaaaaaaaa2","name":"Xbox","named":true,"kind":"console","online":true,"firstSeen":"2026-11-29T08:00:00.000Z","lastSeen":"2026-11-29T12:00:00.000Z","today":"000000001000100000000000","days":[{"date":"2026-11-23","hours":"000000000000000000000000"},{"date":"2026-11-24","hours":"000000000000000000000000"},{"date":"2026-11-25","hours":"000000000000000000000000"},{"date":"2026-11-26","hours":"000000000000000000000000"},{"date":"2026-11-27","hours":"000000000000000000000000"},{"date":"2026-11-28","hours":"000000000000000000000000"},{"date":"2026-11-29","hours":"000000001000100000000000"}],"ip":"192.168.50.40","mac":"00:1a:2b:00:11:33","random":false},{"id":"aaaaaaaaaaa3","name":"living-room-tv","named":false,"kind":"tv","online":true,"firstSeen":"2026-11-29T12:00:00.000Z","lastSeen":"2026-11-29T12:00:00.000Z","today":"000000000000100000000000","days":[{"date":"2026-11-23","hours":"000000000000000000000000"},{"date":"2026-11-24","hours":"000000000000000000000000"},{"date":"2026-11-25","hours":"000000000000000000000000"},{"date":"2026-11-26","hours":"000000000000000000000000"},{"date":"2026-11-27","hours":"000000000000000000000000"},{"date":"2026-11-28","hours":"000000000000000000000000"},{"date":"2026-11-29","hours":"000000000000100000000000"}],"ip":"192.168.50.52","mac":"00:1a:2b:00:11:55","random":false},{"id":"aaaaaaaaaaa1","name":"Unnamed device","named":false,"kind":"other","online":false,"firstSeen":"2026-11-29T08:00:00.000Z","lastSeen":"2026-11-29T08:00:00.000Z","today":"000000001000000000000000","days":[{"date":"2026-11-23","hours":"000000000000000000000000"},{"date":"2026-11-24","hours":"000000000000000000000000"},{"date":"2026-11-25","hours":"000000000000000000000000"},{"date":"2026-11-26","hours":"000000000000000000000000"},{"date":"2026-11-27","hours":"000000000000000000000000"},{"date":"2026-11-28","hours":"000000000000000000000000"},{"date":"2026-11-29","hours":"000000001000000000000000"}],"ip":"192.168.50.31","mac":"da:a1:19:00:11:22","random":true}]};

test("consoleOn says Xbox on while a device Phil named as a console is online, since the scout first saw it there, and nothing once it's gone or the scout is stale", async () => {
  const at = Date.parse("2026-11-29T12:00:30.000Z");
  const { clock, scoutPath, tracker } = await setUp(at);
  assert.equal(tracker.consoleOn?.(), null, "nothing read yet");
  await writeFile(scoutPath, scoutFile("2026-11-29T12:00:00Z", [phone, box]));
  await tracker.check();
  assert.equal(tracker.consoleOn?.(), null, "online, but not named as a console");
  const ids = Object.fromEntries((await tracker.page(false)).devices.map((device) => [device.ip, device.id]));
  assert.equal(await tracker.name(ids["192.168.50.40"], "Box", "console"), "ok");
  assert.deepEqual(tracker.consoleOn?.(), { name: "", since: "2026-11-29T12:00:00.000Z" });
  await writeFile(scoutPath, scoutFile("2026-11-29T12:05:00Z", [phone, box]));
  clock.now = Date.parse("2026-11-29T12:05:30.000Z");
  await tracker.check();
  assert.deepEqual(tracker.consoleOn?.(), { name: "", since: "2026-11-29T12:00:00.000Z" }, "still the first time it was seen on");
  await writeFile(scoutPath, scoutFile("2026-11-29T12:10:00Z", [phone, { ...box, state: "stale" }]));
  clock.now = Date.parse("2026-11-29T12:10:30.000Z");
  await tracker.check();
  assert.equal(tracker.consoleOn?.(), null, "off the network");
  await writeFile(scoutPath, scoutFile("2026-11-29T12:15:00Z", [phone, box]));
  clock.now = Date.parse("2026-11-29T12:15:30.000Z");
  await tracker.check();
  assert.deepEqual(tracker.consoleOn?.(), { name: "", since: "2026-11-29T12:15:00.000Z" }, "a new session");
  clock.now = Date.parse("2026-11-29T13:15:30.000Z");
  assert.equal(tracker.consoleOn?.(), null, "a stale scout says nothing");
});

test("forgetting the device history clears every device's hours online but keeps the devices, their ids and your names, so nothing buzzes as new", async () => {
  const start = Date.parse("2026-11-29T12:00:30.000Z");
  const { dir, clock, sent, scoutPath, tracker } = await setUp(start);
  await writeFile(scoutPath, scoutFile("2026-11-29T12:00:00Z", [phone, box]));
  await tracker.check();
  const id = (await tracker.page(false)).devices[0]?.id ?? "";
  assert.equal(await tracker.name(id, "Made-up phone", "phone"), "ok");
  assert.deepEqual(await tracker.history?.(), { devices: 2, days: 2, oldest: "2026-11-29" });
  await tracker.forgetHistory?.();
  assert.deepEqual(await tracker.history?.(), { devices: 0, days: 0, oldest: null });
  const saved = JSON.parse(await readFile(join(dir, "data", "devices.json"), "utf8"));
  assert.deepEqual(saved.devices.map((device: { days: object }) => device.days), [{}, {}]);
  const page = await tracker.page(false);
  assert.equal(page.counts.known, 2);
  assert.equal(page.devices.find((device) => device.id === id)?.name, "Made-up phone");
  await writeFile(scoutPath, scoutFile("2026-11-29T12:05:00Z", [phone, box]));
  clock.now = Date.parse("2026-11-29T12:05:30.000Z");
  await tracker.check();
  assert.deepEqual(sent, []);
  assert.equal((await tracker.history?.())?.days, 2, "hours are noted again from now");
});

function madeUp(count: number, from = 0) {
  return Array.from({ length: count }, (_, n) => {
    const i = n + from;
    return { ip: `192.168.50.${(i % 200) + 50}`, mac: `02:00:00:00:${(i >> 8).toString(16).padStart(2, "0")}:${(i & 255).toString(16).padStart(2, "0")}`, state: "reachable" };
  });
}

async function look(scoutPath: string, clock: { now: number }, at: string, seen: { ip: string; mac: string; state: string }[], tracker: { check(): Promise<void> }) {
  await writeFile(scoutPath, scoutFile(at, seen));
  clock.now = Date.parse(at) + 30_000;
  await tracker.check();
}

test("a flood sends one possible-flood alert, with no name or address in it, and no more new-device alerts that London day", async () => {
  const { clock, sent, logs, scoutPath, tracker } = await setUp(Date.parse("2026-11-29T12:00:30.000Z"));
  await look(scoutPath, clock, "2026-11-29T12:00:00Z", [phone], tracker);
  await look(scoutPath, clock, "2026-11-29T12:05:00Z", [phone, ...madeUp(250)], tracker);
  assert.deepEqual(sent, [floodAlert()]);
  assert.doesNotMatch(JSON.stringify(sent), /192\.168|02:00|da:a1/);
  assert.deepEqual(logs.filter(([facts]) => facts.event === "flood").map(([facts]) => facts), [{ event: "flood", addedToday: 16, heldBack: 234 }]);
  assert.equal(logs.filter(([facts]) => facts.event === "looked").at(-1)?.[0].heldBack, 234);
  for (const minute of ["10", "15", "20"]) await look(scoutPath, clock, `2026-11-29T12:${minute}:00Z`, [phone, ...madeUp(250)], tracker);
  await look(scoutPath, clock, "2026-11-29T12:25:00Z", [phone, box], tracker);
  assert.deepEqual(sent, [floodAlert()], "nothing more that day, not even for one real new device");
  await look(scoutPath, clock, "2026-11-30T00:05:00Z", [phone, box, { ...telly, state: "reachable" }], tracker);
  assert.deepEqual(sent, [floodAlert(), newDeviceAlert(1)], "the next London day starts afresh");
});

test("a few new devices at a time are alerted as before, until more than 16 have come in one day", async () => {
  const { clock, sent, scoutPath, tracker } = await setUp(Date.parse("2026-11-29T12:00:30.000Z"));
  await look(scoutPath, clock, "2026-11-29T12:00:00Z", [phone], tracker);
  for (const [minute, count] of [["05", 5], ["10", 10], ["15", 15], ["20", 20]] as const) await look(scoutPath, clock, `2026-11-29T12:${minute}:00Z`, [phone, ...madeUp(count)], tracker);
  assert.deepEqual(sent, [newDeviceAlert(5), newDeviceAlert(5), newDeviceAlert(5), floodAlert()]);
});

test("the possible-flood alert says what's happening and what the hub does about it, in fixed words", () => {
  assert.deepEqual(floodAlert(), {
    title: "Many new devices on the home network: possible flood",
    message: "More than 16 devices the hub hasn't seen before joined today. It could be a party, or someone on the Wi-Fi faking devices. Named devices are always kept, at most 16 new ones are added each look, and there are no more new-device alerts today.",
    tags: "warning", click: "https://hub.home/#house/devices",
    priority: 4,
  });
});

test("a device Phil named is kept through a flood that fills the list, and still has its name when it comes back", async () => {
  const { clock, scoutPath, tracker } = await setUp(Date.parse("2026-11-20T12:00:30.000Z"));
  await look(scoutPath, clock, "2026-11-20T12:00:00Z", [phone, box, ...madeUp(mostTracked - 2, 1000)], tracker);
  const id = (await tracker.page(false)).devices.find((device) => device.ip === box.ip)?.id;
  assert.ok(id !== undefined);
  assert.equal(await tracker.name(id, "Xbox", "console"), "ok");
  for (let n = 0; n < 25; n++) await look(scoutPath, clock, new Date(Date.parse("2026-11-29T12:00:00Z") + n * 300_000).toISOString().replace(".000", ""), [phone, ...madeUp(16, n * 16)], tracker);
  await look(scoutPath, clock, "2026-11-29T15:00:00Z", [phone, box], tracker);
  const page = await tracker.page(false);
  assert.deepEqual(page.devices.filter((device) => device.ip === box.ip).map((device) => [device.id, device.name, device.named]), [[id, "Xbox", true]]);
});

async function shaky(seen: { ip: string; mac: string; state: string }[]) {
  const dir = await folder();
  const clock = { now: Date.parse("2026-11-29T12:00:30.000Z") };
  const sent: Notification[] = [];
  const logs: [DevicesFacts, string][] = [];
  const line = { down: true };
  const scoutPath = join(dir, "scout.json");
  const file = join(dir, "devices.json");
  const makeId = counter();
  const start = () =>
    createDevices({
      scoutPath,
      file,
      namesFile: join(dir, "names.json"),
      now: () => clock.now,
      makeId,
      send: async (one) => {
        if (line.down) throw new Error("ntfy replied 503");
        sent.push(one);
      },
      log: (facts, words) => void logs.push([facts, words]),
    });
  let minute = 0;
  const look = async (tracker: ReturnType<typeof createDevices>, devices: { ip: string; mac: string; state: string }[]) => {
    const at = Date.parse("2026-11-29T12:00:00.000Z") + minute++ * 60_000;
    clock.now = at + 30_000;
    await writeFile(scoutPath, scoutFile(new Date(at).toISOString(), devices));
    await tracker.check();
  };
  const first = start();
  await look(first, seen);
  return { start, first, look, sent, logs, line, file };
}

test("a new-device alert that couldn't be sent is kept, and goes at the next look, after a restart too, counting any that came since", async () => {
  const { start, first, look, sent, logs, line, file } = await shaky([phone]);
  await look(first, [phone, box]);
  assert.deepEqual(sent, []);
  assert.deepEqual(readState(await readFile(file, "utf8"))?.unsent, { added: 1, flood: false });
  assert.equal(logs.filter(([facts]) => facts.event === "not sent").length, 1);
  const again = start();
  await look(again, [phone, box]);
  assert.deepEqual(readState(await readFile(file, "utf8"))?.unsent, { added: 1, flood: false }, "still owed");
  line.down = false;
  await look(again, [phone, box, { ...telly, state: "reachable" }]);
  assert.deepEqual(sent, [newDeviceAlert(2)]);
  assert.equal(readState(await readFile(file, "utf8"))?.unsent, undefined);
  await look(again, [phone, box]);
  assert.equal(sent.length, 1, "once");
});

test("a possible-flood alert that couldn't be sent is tried again too, and then not repeated", async () => {
  const { start, first, look, sent, line, file } = await shaky([phone]);
  const crowd = Array.from({ length: mostNewPerLook + 5 }, (_, i) => ({ ip: `192.168.50.${100 + i}`, mac: `00:1a:2b:11:22:${(16 + i).toString(16)}`, state: "reachable" }));
  await look(first, [phone, ...crowd]);
  assert.deepEqual(readState(await readFile(file, "utf8"))?.unsent, { added: 0, flood: true });
  line.down = false;
  const again = start();
  await look(again, [phone]);
  await look(again, [phone]);
  assert.deepEqual(sent, [floodAlert()]);
});

test("a devices file whose unsent count isn't one is read without it", () => {
  const good = { scoutAt: null, looked: true, devices: [] };
  for (const unsent of [null, 3, { added: -1, flood: false }, { added: 1.5, flood: false }, { added: mostTracked + 1, flood: false }, { added: 1 }, { added: 0, flood: false }, { added: "2", flood: false }]) assert.deepEqual(readState(JSON.stringify({ ...good, unsent })), good);
  assert.deepEqual(readState(JSON.stringify({ ...good, unsent: { added: 2, flood: false } })), { ...good, unsent: { added: 2, flood: false } });
});

test("forgetting the hours online takes a set-aside devices file with it, and leaves the names", async () => {
  const dir = await folder();
  const file = join(dir, "devices.json");
  const namesFile = join(dir, "names.json");
  await writeFile(file, "{half");
  await writeFile(namesFile, "{half");
  const tracker = createDevices({ scoutPath: join(dir, "scout.json"), file, namesFile });
  await tracker.check();
  assert.ok((await stat(`${file}.bad`)).isFile());
  await tracker.forgetHistory?.();
  await assert.rejects(stat(`${file}.bad`), { code: "ENOENT" });
  assert.ok((await stat(`${namesFile}.bad`)).isFile());
});

test("a device joining is said once, when it joins, not each time its alert is tried again", async () => {
  const dir = await folder();
  let minute = 0;
  let joined = 0;
  const at = () => Date.parse("2026-11-29T12:00:00.000Z") + minute * 60_000;
  const scoutPath = join(dir, "scout.json");
  const tracker = createDevices({ scoutPath, file: join(dir, "devices.json"), namesFile: join(dir, "names.json"), now: () => at() + 30_000, makeId: counter(), joined: () => void joined++, send: async () => Promise.reject(new Error("ntfy replied 503")) });
  const look = async (seen: { ip: string; mac: string; state: string }[]) => {
    minute++;
    await writeFile(scoutPath, scoutFile(new Date(at()).toISOString(), seen));
    await tracker.check();
  };
  await look([phone]);
  assert.equal(joined, 0, "never at the first look");
  await look([phone, box]);
  await look([phone, box]);
  await look([phone, box]);
  assert.equal(joined, 1);
});

test("a devices or names file that's damaged or can't be read is kept as .bad, never written over", async () => {
  const dir = await folder();
  const file = join(dir, "devices.json");
  const namesFile = join(dir, "names.json");
  await writeFile(file, "{half");
  await writeFile(namesFile, '{"typed":');
  const kept = createDevices({ scoutPath: join(dir, "scout.json"), file, namesFile });
  await kept.check();
  assert.ok(Date.parse((await kept.namesAside?.()) ?? "") > Date.now() - 60_000, "the phone is told his names were put aside");
  assert.deepEqual([await readFile(`${file}.bad`, "utf8"), await readFile(`${namesFile}.bad`, "utf8")], ["{half", '{"typed":']);
  const other = await folder();
  await mkdir(join(other, "devices.json"));
  await mkdir(join(other, "names.json"));
  await createDevices({ scoutPath: join(other, "scout.json"), file: join(other, "devices.json"), namesFile: join(other, "names.json") }).check();
  assert.ok((await stat(join(other, "devices.json.bad"))).isDirectory());
  assert.ok((await stat(join(other, "names.json.bad"))).isDirectory());
});
