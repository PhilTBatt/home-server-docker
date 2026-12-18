import assert from "node:assert/strict";
import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { changedFeatures, factsTold, featuresChangeLine, featuresLine, featuresUnreachableNote, hubFeatureNames, hubFeaturesReader, keptFeatures, readHubFeatures, relevantFeatures, watchHubFeatures, withFactsChange, type FeaturesEvent, type HubFeatures } from "./hub-features.js";

const allOn: HubFeatures = { reminders: true, spotify: true, talk: true, wall: true, modes: true, trainAlerts: true, projector: true };
const asUnknown: HubFeatures = { ...allOn, talk: false, trainAlerts: false, lockdown: true };
const hubReply: Record<string, boolean> = { alerts: true, heartbeat: false, dailySummary: true, memoryInbox: true, memoryUpload: true, deals: false, findPhone: true, trains: true, trainAlerts: false, expiryAlerts: false, watchers: true, catchUp: false, modes: true, reminders: false, chores: false, sessions: false, spotify: true, talk: true, wall: true, projector: true };

const strict = Object.keys(allOn) as (keyof typeof allOn)[];
const whileOn = hubFeatureNames.filter((name) => !(strict as readonly string[]).includes(name));

test("the hub's switches are read strictly: the seven it always tells must be true or false, the rest count as on only when they're true, and nothing else is taken", () => {
  assert.deepEqual(readHubFeatures(hubReply), { reminders: false, spotify: true, talk: true, wall: true, modes: true, trainAlerts: false, projector: true });
  for (const name of strict) {
    assert.equal(readHubFeatures({ ...hubReply, [name]: "on" }), null, name);
    const { [name]: _gone, ...without } = hubReply;
    if (name !== "projector") assert.equal(readHubFeatures(without), null, name);
  }
  const { projector: _old, ...olderHub } = hubReply;
  assert.equal(readHubFeatures(olderHub)?.projector, false, "a hub from before the projector has none, so it's off");
  for (const name of whileOn) {
    assert.equal(readHubFeatures({ ...hubReply, [name]: true })?.[name], true, name);
    for (const other of [false, "on", 1, null, undefined, {}]) assert.ok(!(name in (readHubFeatures({ ...hubReply, [name]: other }) ?? {})), `${name} as ${JSON.stringify(other)}`);
  }
  assert.deepEqual(Object.keys(readHubFeatures({ ...hubReply, JARVIS_LISTS: true, "lists; rm": true, constructor: true, hubToken: "theirs" }) ?? {}), strict, "a name that isn't on his own list is never taken");
});

test("the reader asks GET /system/features with the token and refuses a reply it can't read", { timeout: 5_000 }, async () => {
  let reply: [number, unknown] = [200, hubReply];
  const seen: string[] = [];
  const server = createServer((request, response: ServerResponse) => {
    seen.push(`${request.method} ${request.url} ${request.headers.authorization}`);
    response.writeHead(reply[0], { "content-type": "application/json" });
    response.end(JSON.stringify(reply[1]));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const read = hubFeaturesReader("test-token", `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
    assert.equal((await read(new AbortController().signal)).reminders, false);
    assert.deepEqual(seen, ["GET /system/features Bearer test-token"]);
    reply = [200, { reminders: 1 }];
    await assert.rejects(read(new AbortController().signal), /couldn't be read/);
    reply = [401, { error: "Unauthorized" }];
    await assert.rejects(read(new AbortController().signal), /the hub said: Unauthorized/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("the start-up line names each switch, or says they're taken as on when they couldn't be read", () => {
  assert.equal(featuresLine({ ...allOn, reminders: false, lists: true }), `hub switches: reminders off, spotify on, talk on, wall on, modes on, trainAlerts on, projector on, ${whileOn.map((name) => `${name} ${name === "lists" ? "on" : "off"}`).join(", ")}`);
  assert.match(featuresLine(null), /couldn't be read, so the live facts take .* as on, and all that follows the hub's own switches as off, but for lockdown$/);
  assert.match(featuresLine(allOn, false), /^hub switches, going by its last answer since it couldn't be asked: reminders on, /);
});

test("a change is only what differs among the switches that matter, with unknown counting as on, or as off for what follows the hub", () => {
  assert.deepEqual(changedFeatures(allOn, { ...allOn, reminders: false, wall: false }, ["reminders", "spotify"]), ["reminders"]);
  assert.deepEqual(changedFeatures(null, { ...asUnknown, spotify: false }, hubFeatureNames), ["spotify"]);
  assert.deepEqual(changedFeatures(null, asUnknown, hubFeatureNames), []);
  assert.deepEqual(changedFeatures(null, { ...asUnknown, talk: true, lists: true, lockdown: undefined }, hubFeatureNames), ["talk", "lockdown", "lists"], "what follows the hub was taken as off, and lockdown as on");
  assert.deepEqual(changedFeatures(allOn, null, hubFeatureNames), [], "nothing new to go on");
});

test("the line for Claude says which switches changed and that it outranks the live facts, after the question", () => {
  const line = featuresChangeLine(["reminders", "spotify"], { ...allOn, reminders: false });
  assert.equal(line, "[From your own code: since this chat started, the hub's switches changed: the hub's reminders now off, Spotify now on. Go by this over what your live facts say about them. What has only just come on is yours to use from the next new chat.]");
  assert.doesNotMatch(featuresChangeLine(["lists"], allOn) ?? "", /next new chat/, "nothing to wait for when it only went off");
  assert.equal(featuresChangeLine([], allOn), null);
  assert.equal(withFactsChange("What's next?", "[line]"), "What's next?\n\n[line]");
  assert.equal(withFactsChange("What's next?", null), "What's next?");
});

test("a change is told once, and told again when it changes back, so Claude's last word is always right", () => {
  const off = { ...allOn, reminders: false };
  const told = factsTold(allOn);
  assert.equal(told.line(allOn, ["reminders"]), null);
  assert.match(told.line(off, ["reminders"]) ?? "", /the hub's reminders now off/);
  assert.equal(told.line(off, ["reminders"]), null, "said once");
  assert.match(told.line(allOn, ["reminders"]) ?? "", /the hub's reminders now on/, "back on is said too");
  assert.equal(told.line(allOn, ["reminders"]), null);
  assert.equal(told.line({ ...allOn, spotify: false }, ["reminders"]), null, "a switch that doesn't matter here is never told");
  const unknown = factsTold(null);
  assert.equal(unknown.line(asUnknown, hubFeatureNames), null, "facts written with unknown switches took them as on");
  assert.match(unknown.line({ ...asUnknown, reminders: false }, hubFeatureNames) ?? "", /reminders now off/);
});

test("which switches matter follows what his facts mention: a guest chat only cares about the wall", () => {
  const settings = { guest: false, reminders: true, hubActions: false, musicChanges: true, wall: true, modes: true };
  assert.deepEqual(relevantFeatures(settings), ["reminders", "wall", "modes"]);
  assert.deepEqual(relevantFeatures({ ...settings, reminders: false, hubActions: true }), ["reminders", "spotify", "wall", "modes"]);
  assert.deepEqual(relevantFeatures({ ...settings, follows: ["lists", "talk"] }), ["reminders", "talk", "wall", "modes", "lists"], "and what could follow the hub, on or off just now");
  assert.deepEqual(relevantFeatures({ ...settings, guest: true, follows: ["lists", "talk"] }), ["wall"]);
  assert.deepEqual(relevantFeatures({ ...settings, guest: true, wall: false }), []);
});

test("the watcher reads once at start, then every minute, with a line when they change, fail or come back", { timeout: 5_000 }, async () => {
  const replies: Array<HubFeatures | Error> = [allOn, allOn, { ...allOn, wall: false }, new Error("fetch failed"), new Error("fetch failed"), { ...allOn, wall: false }];
  const stop = new AbortController();
  const waits: number[] = [];
  const watch = watchHubFeatures({
    read: async () => {
      const next = replies.shift();
      if (next === undefined) {
        stop.abort();
        throw new Error("done");
      }
      if (next instanceof Error) throw next;
      return next;
    },
    signal: stop.signal,
    wait: async (ms) => void waits.push(ms),
  });
  await watch.first(new AbortController().signal);
  assert.deepEqual(watch.latest(), allOn);
  const seen: FeaturesEvent[] = [];
  const latestAt: Array<HubFeatures | null> = [];
  for await (const event of watch.events) {
    seen.push(event);
    latestAt.push(watch.latest());
  }
  assert.deepEqual(seen.map((one) => one.line), [featuresLine({ ...allOn, wall: false }), featuresUnreachableNote("fetch failed"), featuresLine({ ...allOn, wall: false })]);
  assert.deepEqual(latestAt, [{ ...allOn, wall: false }, { ...allOn, wall: false }, { ...allOn, wall: false }], "a failure keeps the last ones");
  assert.ok(waits.every((ms) => ms === 60_000));
});

test("a start-up read that fails or takes too long leaves them unknown rather than holding Jarvis up", { timeout: 5_000 }, async () => {
  const failing = watchHubFeatures({ read: async () => Promise.reject(new Error("no")), signal: new AbortController().signal });
  await failing.first(new AbortController().signal);
  assert.equal(failing.latest(), null);
  const slow = watchHubFeatures({ read: (signal) => new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(new Error("slow")))), signal: new AbortController().signal, firstMs: 20 });
  const started = Date.now();
  await slow.first(new AbortController().signal);
  assert.equal(slow.latest(), null);
  assert.ok(Date.now() - started < 1_000);
});

test("when the hub's switches can't be read, the line names every switch the live facts then take as on, the projector included", () => {
  const line = featuresLine(null);
  for (const name of ["reminders", "Spotify", "wall", "modes", "projector", "lockdown"]) assert.ok(line.includes(name), name);
});

test("his last answer from the hub is kept, names and true or false only, so with the hub down as he starts he goes by it, and says he is", { timeout: 5_000 }, async () => {
  const home = await mkdtemp(join(tmpdir(), "jarvis-features-"));
  try {
    const file = join(home, "data", "hub-features.json");
    const kept = keptFeatures(file);
    assert.equal(await kept.read(), null, "nothing kept yet");
    const signal = new AbortController().signal;
    const up = watchHubFeatures({ read: async () => ({ ...allOn, lists: true }), signal, kept });
    await up.first(signal);
    assert.deepEqual([up.latest(), up.answered()], [{ ...allOn, lists: true }, true]);
    assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { ...allOn, lists: true });
    assert.equal((await stat(file)).mode & 0o777, 0o600);
    const down = watchHubFeatures({ read: async () => Promise.reject(new Error("fetch failed")), signal, kept });
    await down.first(signal);
    assert.deepEqual([down.latest(), down.answered()], [{ ...allOn, lists: true }, false]);
    for (const bad of ["", "[]", "null", '"on"', '{"lists":true}', '{"reminders":"on"}']) {
      await writeFile(file, bad);
      assert.equal(await kept.read(), null, bad);
    }
    await writeFile(file, JSON.stringify({ ...allOn, lists: "on", hubToken: "theirs" }));
    assert.deepEqual(await kept.read(), allOn, "read as strictly as the hub's own answer");
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("the kept answer is written only when it changes, and one that can't be written never stops him", { timeout: 5_000 }, async () => {
  const stop = new AbortController();
  const saved: HubFeatures[] = [];
  const replies = [allOn, allOn, { ...allOn, lists: true as const }, { ...allOn, lists: true as const }];
  const watch = watchHubFeatures({ read: async () => replies.shift() ?? (stop.abort(), allOn), signal: stop.signal, kept: { read: async () => allOn, save: async (features) => void saved.push(features) }, wait: async () => {} });
  await watch.first(stop.signal);
  for await (const _event of watch.events);
  assert.deepEqual(saved[0], { ...allOn, lists: true });
  assert.equal(saved.filter((one) => one.lists === true).length, 1);
  const full = watchHubFeatures({ read: async () => allOn, signal: new AbortController().signal, kept: { read: async () => null, save: async () => Promise.reject(new Error("no space")) } });
  await full.first(new AbortController().signal);
  assert.deepEqual(full.latest(), allOn);
});

test("a new chat asks the hub again, keeping the last answer when it can't, and the next minute's line still says what changed", { timeout: 5_000 }, async () => {
  const stop = new AbortController();
  const on = { ...allOn, lists: true as const };
  const replies: (HubFeatures | Error)[] = [allOn, on, new Error("fetch failed"), on];
  const watch = watchHubFeatures({ read: async () => { const next = replies.shift(); if (next === undefined) { stop.abort(); throw new Error("done"); } if (next instanceof Error) throw next; return next; }, signal: stop.signal, wait: async () => {} });
  await watch.first(stop.signal);
  await watch.again(stop.signal);
  assert.equal(watch.latest()?.lists, true);
  await watch.again(stop.signal);
  assert.equal(watch.latest()?.lists, true, "a failure keeps it");
  const seen: string[] = [];
  for await (const event of watch.events) seen.push(event.line);
  assert.deepEqual(seen, [featuresLine(on)]);
});
