import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { readConfig } from "./config.js";
import { switchesOf } from "./switches.js";
import { noVolumes, tellVolumes, type Volumes } from "./volumes.js";
import { tellHubVolumes, toldOf, volumesNotTakenWhy, volumesOwnTokenWhy, volumesToHub, watchedVolumes, type ToldVolumes } from "./volumes-told.js";

const base = { ANTHROPIC_API_KEY: "sk-ant-test-key", JARVIS_LOG: "off" };
const withWall = { ...base, JARVIS_HUB_TOOLS: "on", API_TOKEN: "hub-token-secret", JARVIS_WALL: "on", JARVIS_VOLUMES: "on" };

async function until(done: () => boolean, most = 2_000): Promise<void> {
  for (let waited = 0; !done() && waited < most; waited += 5) await new Promise((resolve) => setTimeout(resolve, 5));
}

test("JARVIS_VOLUMES_SHOWN is off unless on, needs his volumes and the wall's news, and is one of the switches he tells the hub", () => {
  assert.equal("volumesShown" in readConfig(withWall), false);
  assert.equal("volumesShown" in readConfig({ ...withWall, JARVIS_VOLUMES_SHOWN: "off" }), false);
  assert.equal(readConfig({ ...withWall, JARVIS_VOLUMES_SHOWN: "on" }).volumesShown, true);
  assert.throws(() => readConfig({ ...withWall, JARVIS_VOLUMES_SHOWN: "yes" }), /JARVIS_VOLUMES_SHOWN must be on or off/);
  assert.throws(() => readConfig({ ...withWall, JARVIS_VOLUMES: "off", JARVIS_VOLUMES_SHOWN: "on" }), /JARVIS_VOLUMES_SHOWN is on, but it sends his volumes to the hub/);
  assert.throws(() => readConfig({ ...withWall, JARVIS_WALL: "off", JARVIS_VOLUMES_SHOWN: "on" }), /needs JARVIS_VOLUMES=on and JARVIS_WALL=on too/);
  assert.deepEqual([switchesOf(readConfig(withWall)).JARVIS_VOLUMES_SHOWN, switchesOf(readConfig({ ...withWall, JARVIS_VOLUMES_SHOWN: "on" })).JARVIS_VOLUMES_SHOWN], ["off", "on"]);
  const off = { ...switchesOf(readConfig({ ...withWall, JARVIS_VOLUMES_SHOWN: "on" })), JARVIS_VOLUMES_SHOWN: "off" };
  assert.deepEqual(switchesOf(readConfig(withWall)), off, "the switch changes nothing else he tells the hub");
});

test("what he sends is what he'd say aloud: the three levels as they play now, quiet mode, and which he's never been told to change", () => {
  assert.deepEqual(toldOf(noVolumes, 80), { voice: 80, alarm: 50, reminders: 80, quiet: false, defaults: ["voice", "alarm", "reminders"] });
  assert.deepEqual(toldOf({ answers: 60, morning: null, alerts: 30, quiet: false }, 80), { voice: 60, alarm: 50, reminders: 30, quiet: false, defaults: ["alarm"] });
  assert.deepEqual(toldOf({ answers: 60, morning: 40, alerts: null, quiet: true }, 80), { voice: 25, alarm: 40, reminders: 25, quiet: true, defaults: ["reminders"] }, "quiet mode holds his voice and the alerts down and leaves the morning alone");
  assert.deepEqual(toldOf(noVolumes, 0), { voice: 0, alarm: 10, reminders: 0, quiet: false, defaults: ["voice", "alarm", "reminders"] });
  for (const volumes of [noVolumes, { answers: 60, morning: 40, alerts: 30, quiet: true }, { answers: 100, morning: null, alerts: 10, quiet: false }] as Volumes[]) {
    for (const usual of [0, 35, 80, 100]) {
      const told = toldOf(volumes, usual);
      assert.equal(tellVolumes(volumes, usual), `My voice ${told.voice}, the morning ${told.alarm}, reminders and alerts ${told.reminders}${told.quiet ? ", and quiet mode is on" : ""}.`, "the page and his own answer never disagree");
      assert.deepEqual(Object.keys(told), ["voice", "alarm", "reminders", "quiet", "defaults"]);
      for (const level of [told.voice, told.alarm, told.reminders]) assert.ok(Number.isInteger(level) && level >= 0 && level <= 100);
    }
  }
});

test("the hub is told with his token at its own route, as JSON holding only the five fields, and its answers are read in plain words", async () => {
  const seen: { auth: string | undefined; type: string | undefined; body: string; url: string | undefined; method: string | undefined }[] = [];
  const statuses = [200, 404, 403, 401, 400, 500];
  const server = createServer((request, response) => {
    let body = "";
    request.on("data", (part) => (body += part));
    request.on("end", () => {
      seen.push({ auth: request.headers.authorization, type: request.headers["content-type"], body, url: request.url, method: request.method });
      response.statusCode = statuses.shift() ?? 200;
      response.end("{}");
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const send = volumesToHub("the-token", `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  const told: ToldVolumes = { voice: 60, alarm: 50, reminders: 30, quiet: false, defaults: ["alarm"] };
  try {
    await send(told, new AbortController().signal);
    await assert.rejects(send(told, new AbortController().signal), { message: volumesNotTakenWhy });
    await assert.rejects(send(told, new AbortController().signal), { message: volumesOwnTokenWhy });
    await assert.rejects(send(told, new AbortController().signal), { message: "the hub refused his token" });
    await assert.rejects(send(told, new AbortController().signal), { message: "the hub didn't take them, so the API and Jarvis may be from different updates" });
    await assert.rejects(send(told, new AbortController().signal), { message: "the hub answered 500" });
  } finally {
    server.close();
  }
  assert.deepEqual(seen[0], { auth: "Bearer the-token", type: "application/json", body: '{"volumes":{"voice":60,"alarm":50,"reminders":30,"quiet":false,"defaults":["alarm"]}}', url: "/wall/jarvis/volumes", method: "POST" });
});

test("he sends nothing until his volumes are read, then at once, again every few minutes, and straight after each change, one send at a time with the newest numbers", async () => {
  const told: ToldVolumes[] = [];
  const notes: string[] = [];
  const gates: (() => void)[] = [];
  let held = true;
  const teller = tellHubVolumes({
    send: async (volumes) => {
      told.push(volumes);
      if (held) await new Promise<void>((resolve) => gates.push(resolve));
    },
    usual: 80,
    note: (line) => notes.push(line),
    everyMs: 60_000,
  });
  await new Promise((resolve) => setTimeout(resolve, 60));
  assert.equal(told.length, 0, "nothing to send before his volumes are loaded, however long it waits");
  teller.now(noVolumes);
  await until(() => gates.length === 1);
  assert.deepEqual(told, [{ voice: 80, alarm: 50, reminders: 80, quiet: false, defaults: ["voice", "alarm", "reminders"] }]);
  teller.now({ ...noVolumes, answers: 70 });
  teller.now({ ...noVolumes, answers: 60 });
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.equal(told.length, 1, "a change during a send waits for it, so an older send can never land after a newer one");
  held = false;
  gates[0]();
  await until(() => told.length >= 2, 500);
  assert.deepEqual(told.map((one) => one.voice), [80, 60], "and then goes straight away, once, with the newest numbers only");
  teller.now({ ...noVolumes, answers: 55 });
  await until(() => told.length >= 3, 500);
  assert.deepEqual(told.map((one) => one.voice), [80, 60, 55], "a change while nothing is being sent goes at once, long before the next round");
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.equal(told.length, 3, "and nothing is sent twice");
  teller.close();
  teller.now({ ...noVolumes, answers: 50 });
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(told.length, 3, "nothing more once closed, not even for a change");
  assert.deepEqual(notes, []);
  const rounds: number[] = [];
  const later: string[] = [];
  const steady = tellHubVolumes({ send: async (volumes) => void rounds.push(volumes.voice), usual: 80, note: (line) => later.push(line), everyMs: 10 });
  steady.now({ ...noVolumes, answers: 45 });
  await until(() => rounds.length >= 4);
  steady.close();
  const count = rounds.length;
  assert.ok(count >= 4 && rounds.every((voice) => voice === 45), "with nothing changing he still sends every few minutes, so the hub's 15 minutes never run out while he's up");
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(rounds.length, count, "and stops when closed");
  assert.deepEqual(later, []);
});

test("a failure is said once in plain words with no number in it, and once more when it works again; a slow hub counts as a failure; closing mid-send says nothing", async () => {
  const notes: string[] = [];
  const answers: (string | null)[] = [volumesOwnTokenWhy, volumesOwnTokenWhy, "the hub answered 500", null, null];
  let sent = 0;
  const teller = tellHubVolumes({
    send: async () => {
      sent++;
      const why = answers.shift() ?? null;
      if (why !== null) throw new Error(why);
    },
    usual: 80,
    note: (line) => notes.push(line),
    everyMs: 10,
  });
  teller.now({ answers: 37, morning: 41, alerts: 43, quiet: true });
  await until(() => sent >= 5);
  teller.close();
  assert.deepEqual(notes, [`couldn't tell the hub his volumes for the Settings page: ${volumesOwnTokenWhy}; trying again every minute`, "couldn't tell the hub his volumes for the Settings page: the hub answered 500; trying again every minute", "told the hub his volumes again, for the Settings page"]);
  assert.doesNotMatch(notes.join(" "), /37|41|43|25/, "his notes never hold a level");
  const slow: string[] = [];
  const waiting = tellHubVolumes({ send: (_told, signal) => new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(signal.reason))), usual: 80, note: (line) => slow.push(line), everyMs: 5 * 60_000, timeoutMs: 20 });
  waiting.now(noVolumes);
  await until(() => slow.length >= 1);
  waiting.close();
  assert.deepEqual(slow, ["couldn't tell the hub his volumes for the Settings page: the hub didn't answer in time; trying again every 5 minutes"]);
  const quiet: string[] = [];
  let started = false;
  const closing = tellHubVolumes({
    send: (_told, signal) =>
      new Promise((_resolve, reject) => {
        started = true;
        signal.addEventListener("abort", () => reject(new Error("aborted")));
      }),
    usual: 80,
    note: (line) => quiet.push(line),
  });
  closing.now(noVolumes);
  await until(() => started);
  closing.close();
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.deepEqual(quiet, []);
});

test("the store he's given is watched only with the switch on: every load and every save is seen, a save that fails included, and with it off the store is the plain file", async () => {
  const seen: Volumes[] = [];
  const saved: Volumes[] = [];
  let fail = false;
  const store = watchedVolumes(
    {
      load: async () => ({ ...noVolumes, answers: 70 }),
      save: async (volumes) => {
        if (fail) throw new Error("disk full");
        saved.push(volumes);
      },
    },
    (volumes) => seen.push(volumes),
  );
  assert.deepEqual(await store.load(), { ...noVolumes, answers: 70 });
  await store.save({ ...noVolumes, answers: 60 });
  fail = true;
  await assert.rejects(store.save({ ...noVolumes, answers: 50 }), /disk full/);
  assert.deepEqual(seen.map((one) => one.answers), [70, 60, 50], "what he's playing at now is what's sent, even if it couldn't be written down");
  assert.deepEqual(saved.map((one) => one.answers), [60]);
  const wiring = readFileSync(new URL("../src/jarvis.ts", import.meta.url), "utf8");
  assert.match(wiring, /volumesTeller = config\.volumesShown === true && config\.volumes === true && config\.wall && config\.hubToken !== null \? tellHubVolumes\(\{ send: volumesToHub\(config\.hubToken\), usual: config\.volume, note: noteLine \}\) : undefined;/, "nothing is made, so nothing is sent, unless the switch, his volumes and the wall's news are all on");
  assert.match(wiring, /store: volumesSeen === undefined \? fileVolumes\(\) : watchedVolumes\(fileVolumes\(\), \(volumes\) => volumesSeen\.now\(volumes\)\),/, "off, his volumes are kept exactly as they were");
  assert.match(wiring, /volumesTeller\?\.close\(\);/);
  assert.equal(wiring.split("volumesToHub(").length - 1, 1);
  const chat = readFileSync(new URL("../src/chat.ts", import.meta.url), "utf8");
  assert.equal(chat.split("state.volumes = ").length - 1, 3, "his volumes change in three places in chat.ts: the load, a volume word and an undo");
  assert.match(chat, /state\.volumes = await deps\.volumes\.store\.load\(\);/);
  assert.match(chat, /state\.volumes = next;\n  await volumes\.store\.save\(next\)/);
  assert.match(chat, /state\.volumes = last\.undo\.before;\n        await deps\.volumes\.store\.save\(last\.undo\.before\)/, "and each goes through the store, so the hub is never left with numbers he's moved on from");
});
