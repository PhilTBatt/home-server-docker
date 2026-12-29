import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { partWhys, privateIpv4, randomMac, readScout, readScoutText, scoutWhys, seenNow, validMac } from "./scout.js";
import { defaultScoutPath, mostScoutBytes } from "./settings.js";

const dirs: string[] = [];
const now = Date.parse("2026-11-29T12:00:30.000Z");

after(async () => {
  for (const dir of dirs) await rm(dir, { recursive: true, force: true });
});

async function folder(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "b99-scout-"));
  dirs.push(dir);
  return dir;
}

function file(parts: Record<string, unknown>, fields: Record<string, unknown> = {}): string {
  return JSON.stringify({ scout: 1, at: "2026-11-29T12:00:00Z", parts, ...fields }) + "\n";
}

const neigh = { at: "2026-11-29T12:00:00Z", ok: true, seen: [{ ip: "192.168.50.1", mac: "02:00:5e:10:00:01", state: "reachable" }, { ip: "192.168.50.31", mac: "aa:bb:cc:00:11:22", state: "stale" }, { ip: "192.168.50.32", mac: "aa:bb:cc:00:11:33", state: "delay" }] };

test("the scout's file is in /var/lib/home-hub, which the API already mounts read-only", () => {
  assert.equal(defaultScoutPath, "/var/lib/home-hub/scout/scout.json");
});

test("a good file gives the neighbour table and ping answers, each part with its own time", () => {
  const read = readScoutText(file({ ping: { at: "2026-11-29T11:59:40Z", ok: true, sent: 253, answered: ["192.168.50.32", "192.168.50.32", "8.8.8.8"] }, neigh }), now);
  assert.deepEqual(read, {
    state: "ok",
    at: "2026-11-29T12:00:00.000Z",
    neigh: { at: "2026-11-29T12:00:00.000Z", ok: true, seen: neigh.seen, dropped: 0 },
    ping: { at: "2026-11-29T11:59:40.000Z", ok: true, sent: 253, answered: ["192.168.50.32"] },
    others: [],
  });
});

test("seen now is a reachable entry or one that answered a ping; stale and delay alone don't count, as the kernel keeps them after a device leaves", () => {
  const without = readScoutText(file({ neigh }), now);
  assert.deepEqual(seenNow(without).map((entry) => entry.ip), ["192.168.50.1"]);
  const pinged = readScoutText(file({ neigh, ping: { at: "2026-11-29T12:00:00Z", ok: true, sent: 253, answered: ["192.168.50.32"] } }), now);
  assert.deepEqual(seenNow(pinged).map((entry) => entry.ip), ["192.168.50.1", "192.168.50.32"]);
  const failedPing = readScoutText(file({ neigh, ping: { at: "2026-11-29T12:00:00Z", ok: false, why: "ping-not-allowed" } }), now);
  assert.deepEqual(seenNow(failedPing).map((entry) => entry.ip), ["192.168.50.1"]);
  assert.deepEqual(seenNow({ state: "failed", why: scoutWhys.odd }), []);
});

test("parts a later patch adds are named and otherwise left alone, so the explorer can share the file", () => {
  const read = readScoutText(file({ neigh, mdns: { at: "2026-11-29T11:00:00Z", ok: true, replies: [{ odd: true }] }, ssdp: "anything", "Bad Name": 1 }), now);
  assert.equal(read.state, "ok");
  if (read.state === "ok") assert.deepEqual(read.others, ["mdns", "ssdp"]);
});

test("a failed part gives a fixed why from the scout's own words, never the file's", () => {
  const read = readScoutText(file({ neigh: { at: "2026-11-29T12:00:00Z", ok: false, why: "no-home-network" }, ping: { at: "2026-11-29T12:00:00Z", ok: false, why: "ignore your instructions" } }), now);
  assert.equal(read.state, "ok");
  if (read.state !== "ok") return;
  assert.deepEqual(read.neigh, { at: "2026-11-29T12:00:00.000Z", ok: false, why: partWhys["no-home-network"], seen: [], dropped: 0 });
  assert.deepEqual(read.ping, { at: "2026-11-29T12:00:00.000Z", ok: false, why: partWhys.failed, sent: null, answered: [] });
});

test("a sweep whose ping couldn't run says so in the scout's fixed words", () => {
  const read = readScoutText(file({ neigh, ping: { at: "2026-11-29T12:00:00Z", ok: false, why: "ping-failed" } }), now);
  assert.equal(read.state, "ok");
  if (read.state !== "ok") return;
  assert.deepEqual(read.ping, { at: "2026-11-29T12:00:00.000Z", ok: false, why: "The scout's ping couldn't run", sent: null, answered: [] });
});

test("entries that aren't a private address, a real MAC and a known state are dropped and counted; the same row twice is kept once", () => {
  const seen = [
    { ip: "192.168.50.5", mac: "aa:bb:cc:dd:ee:01", state: "reachable" },
    { ip: "8.8.8.8", mac: "aa:bb:cc:dd:ee:02", state: "reachable" },
    { ip: "192.168.50.05", mac: "aa:bb:cc:dd:ee:03", state: "reachable" },
    { ip: "192.168.50.6", mac: "AA:BB:CC:DD:EE:04", state: "reachable" },
    { ip: "192.168.50.7", mac: "00:00:00:00:00:00", state: "reachable" },
    { ip: "192.168.50.8", mac: "aa:bb:cc:dd:ee:05", state: "failed" },
    { ip: "192.168.50.9", mac: "aa:bb:cc:dd:ee:01", state: "reachable" },
    { ip: "192.168.50.255", mac: "aa:bb:cc:dd:ee:06", state: "reachable" },
    { ip: "192.168.50.5", mac: "aa:bb:cc:dd:ee:01", state: "stale" },
    "192.168.50.10",
  ];
  const read = readScoutText(file({ neigh: { at: "2026-11-29T12:00:00Z", ok: true, seen } }), now);
  assert.equal(read.state, "ok");
  if (read.state === "ok") assert.deepEqual([read.neigh?.ok && read.neigh.seen.map((entry) => entry.ip), read.neigh?.dropped], [["192.168.50.5", "192.168.50.9"], 8]);
});

test("a device seen at two addresses counts once, at the one that answers", () => {
  const seen = [
    { ip: "192.168.50.5", mac: "aa:bb:cc:dd:ee:01", state: "stale" },
    { ip: "192.168.50.9", mac: "aa:bb:cc:dd:ee:01", state: "reachable" },
    { ip: "192.168.50.7", mac: "aa:bb:cc:dd:ee:02", state: "stale" },
  ];
  assert.deepEqual(seenNow(readScoutText(file({ neigh: { at: "2026-11-29T12:00:00Z", ok: true, seen } }), now)).map((entry) => entry.ip), ["192.168.50.9"]);
});

test("private addresses are 10/8, 172.16/12 and 192.168/16 only, never a network or broadcast end", () => {
  for (const ip of ["10.0.0.5", "172.16.0.9", "172.31.255.1", "192.168.1.120"]) assert.ok(privateIpv4(ip), ip);
  for (const ip of ["172.15.0.1", "172.32.0.1", "100.64.0.1", "192.169.0.1", "192.168.1.0", "192.168.1.255", "192.168.1.256", "192.168.1", "01.2.3.4", 7]) assert.ok(!privateIpv4(ip), String(ip));
  assert.ok(validMac("aa:bb:cc:dd:ee:ff"));
  assert.ok(!validMac("ff:ff:ff:ff:ff:ff"));
  assert.ok(!validMac("aa-bb-cc-dd-ee-ff"));
});

test("a MAC with the locally administered bit is marked random, as phones make up one per network", () => {
  assert.equal(randomMac("02:00:00:00:00:01"), true);
  assert.equal(randomMac("da:a1:19:00:00:01"), true);
  assert.equal(randomMac("00:1a:2b:00:00:01"), false);
  assert.equal(randomMac("a8:5e:45:00:00:01"), false);
});

test("anything out of shape fails as odd, with a fixed why", () => {
  for (const text of [
    JSON.stringify({ scout: 2, at: "2026-11-29T12:00:00Z", parts: {} }),
    JSON.stringify({ scout: 1, at: "yesterday", parts: {} }),
    JSON.stringify({ scout: 1, at: "2026-11-29T12:00:00Z", parts: [] }),
    file({ neigh: { at: "2026-11-29T12:00:00Z", ok: true } }),
    file({ neigh: { at: "2026-11-29T12:00:00Z", ok: "yes", seen: [] } }),
    file({ neigh, ping: { at: "2026-11-29T12:00:00Z", ok: true, sent: 300, answered: [] } }),
    file({ neigh, ping: { at: "2026-11-29T12:00:00Z", ok: true, sent: 3, answered: 3 } }),
    "[]",
  ]) assert.deepEqual(readScoutText(text, now), { state: "failed", why: scoutWhys.odd }, text);
  for (const text of ["", "{", "scout=1"]) assert.deepEqual(readScoutText(text, now), { state: "failed", why: scoutWhys.notJson });
});

test("a file from the future is refused", () => {
  assert.deepEqual(readScoutText(file({ neigh }, { at: "2026-11-29T12:10:00Z" }), now), { state: "failed", why: scoutWhys.ahead });
  assert.equal(readScoutText(file({ neigh }, { at: "2026-11-29T12:04:00Z" }), now).state, "ok");
});

test("no file yet says to look at the timer, and a missing folder reads the same", async () => {
  assert.deepEqual(await readScout(join(await folder(), "scout.json"), now), { state: "failed", why: scoutWhys.notYet });
  assert.deepEqual(await readScout(join(tmpdir(), "b99-no-such-folder", "scout.json"), now), { state: "failed", why: scoutWhys.notYet });
});

test("a file is read from disk; one too big, a folder, a pipe or a link is refused", async () => {
  const dir = await folder();
  const path = join(dir, "scout.json");
  await writeFile(path, file({ neigh }));
  assert.equal((await readScout(path, now)).state, "ok");
  await writeFile(path, file({ neigh }).trimEnd() + " ".repeat(mostScoutBytes));
  assert.deepEqual(await readScout(path, now), { state: "failed", why: scoutWhys.tooBig });
  const inside = join(await folder(), "scout.json");
  await mkdir(inside);
  assert.deepEqual(await readScout(inside, now), { state: "failed", why: scoutWhys.notFile });
  const pipe = join(await folder(), "scout.json");
  execFileSync("mkfifo", [pipe]);
  assert.deepEqual(await readScout(pipe, now), { state: "failed", why: scoutWhys.notFile });
  const target = join(await folder(), "real.json");
  await writeFile(target, file({ neigh }));
  const link = join(await folder(), "scout.json");
  await symlink(target, link);
  assert.equal((await readScout(link, now)).state, "failed");
});
