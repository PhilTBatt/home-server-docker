import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer, type AddressInfo, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { againBeforeText, movedOn, slowAgain, slowText } from "./ears.js";
import { notAsking, wakeOffError } from "./server.js";
import { chooseRecorder, gatedWords, nightWords, notOwnersSoFar, notYoursSoFar, pretendMic, startService, type Service } from "./service.js";
import type { SileroStep } from "./silero.js";
import { nightNotYours, notYourVoice } from "./ears.js";
import { createEventReader, encodeEvent } from "./wyoming.js";
import { connectWyoming } from "./wyoming-client.js";

const token = "t".repeat(64);
const folders: string[] = [];
const services: Service[] = [];
after(async () => {
  for (const service of services) await service.close();
  for (const folder of folders) await rm(folder, { recursive: true, force: true });
});

async function started(...options: Parameters<typeof startService>): Promise<Service> {
  const service = await startService(...options);
  services.push(service);
  return service;
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function recorders(): number[] {
  const found: number[] = [];
  for (const name of readdirSync("/proc")) {
    if (!/^\d+$/.test(name)) continue;
    try {
      const parent = Number(readFileSync(`/proc/${name}/stat`, "utf8").replace(/^.*\) /s, "").split(" ")[1]);
      if (parent === process.pid && readFileSync(`/proc/${name}/cmdline`, "utf8").includes("pretend-mic-run.js")) found.push(Number(name));
    } catch {}
  }
  return found;
}

async function until(done: () => boolean, ms = 3000): Promise<number> {
  const began = performance.now();
  while (!done() && performance.now() - began < ms) await pause(5);
  return performance.now() - began;
}

async function setUp(atStart: string | null, limitMs?: number) {
  const folder = await mkdtemp(join(tmpdir(), "ears-"));
  folders.push(folder);
  const switchAt = join(folder, "mute");
  if (atStart !== null) await writeFile(switchAt, atStart);
  const lines: string[] = [];
  const start = async () => {
    const started = await startService({ config: { token, microphone: "pretend", micLevel: 80, micControl: "Capture", micBoost: "keep", micBoostControl: "Internal Mic Boost", wake: false, wakeEnd: "loudness", wakePauseMs: 1500, turnWords: false, interrupt: "off", voiceId: { mode: "off" as const, threshold: 0.5 } }, log: (line) => lines.push(line), switchAt, everyMs: 20, port: 0, host: "127.0.0.1", limitMs });
    services.push(started);
    return started;
  };
  const service = await start();
  const call = async (method: string, path: string, which = service) => (await fetch(`http://127.0.0.1:${(which.server.address() as AddressInfo).port}${path}`, { method, headers: { authorization: `Bearer ${token}` } })).json();
  return { service, call, flip: (text: string) => writeFile(switchAt, text), remove: () => rm(switchAt), lines, start };
}

test("the pretend microphone is a process of its own, run by this Node", () => {
  assert.equal(pretendMic.command, process.execPath);
  assert.match(pretendMic.args[0], /pretend-mic-run\.js$/);
});

test("it starts muted even when the file already says unmuted, and a new unmute is what counts", { timeout: 15_000 }, async () => {
  const { service, call, flip } = await setUp("unmuted 5\n");
  await pause(100);
  assert.equal((await call("GET", "/state")).state, "muted");
  assert.equal((await call("POST", "/recording/start")).error, "ears is muted");
  await flip("unmuted 6\n");
  await until(() => service.ears.view().state === "idle");
  assert.equal((await call("GET", "/state")).state, "idle");
  await service.close();
});

test("muting through the file ends the recording process: it's gone within a poll and the time it takes to exit", { timeout: 15_000 }, async () => {
  const { service, call, flip, lines } = await setUp("muted\n");
  await flip("unmuted 100\n");
  await until(() => service.ears.view().state === "idle");
  assert.equal((await call("POST", "/recording/start")).state, "recording");
  await until(() => recorders().length === 1);
  const [pid] = recorders();
  assert.ok(pid > 0);
  await pause(300);
  await flip("muted\n");
  const took = await until(() => recorders().length === 0);
  assert.deepEqual(recorders(), []);
  assert.ok(took < 1000, `the recorder was gone ${took} ms after the mute`);
  await until(() => service.ears.view().last !== null);
  assert.throws(() => process.kill(pid, 0), { code: "ESRCH" }, "once ears has logged the stop, the process is gone for good, not just stopped");
  assert.deepEqual([service.ears.view().state, service.ears.view().last?.reason], ["muted", "muted"]);
  assert.deepEqual(lines.slice(0, 3), ["Unmuted.", "Recording started.", "Muted."]);
  assert.match(lines[3], /^Recording stopped after 0\.\d seconds: muted\.$/);
  await service.close();
});

test("a mute and an unmute between two looks at the switch still end the recording", { timeout: 15_000 }, async () => {
  const { service, call, flip } = await setUp(null);
  await flip("unmuted 1\n");
  await until(() => service.ears.view().state === "idle");
  await call("POST", "/recording/start");
  await until(() => recorders().length === 1);
  await flip("muted\n");
  await flip("unmuted 2\n");
  const took = await until(() => recorders().length === 0);
  assert.deepEqual(recorders(), []);
  assert.ok(took < 1000, `${took} ms`);
  await until(() => service.ears.view().last !== null);
  await until(() => service.ears.view().state === "idle");
  assert.equal(service.ears.view().state, "idle", "ears ends up unmuted, whether it saw the mute or only the new unmute");
  await service.close();
});

test("a switch file that disappears mutes too, and ends the recording", { timeout: 15_000 }, async () => {
  const { service, call, flip, remove } = await setUp(null);
  await flip("unmuted 1\n");
  await until(() => service.ears.view().state === "idle");
  await call("POST", "/recording/start");
  await until(() => recorders().length === 1);
  await remove();
  await until(() => recorders().length === 0);
  assert.deepEqual(recorders(), []);
  assert.equal(service.ears.view().state, "muted");
  await service.close();
});

test("asked to stop, the recording process is gone before the answer comes", { timeout: 15_000 }, async () => {
  const { service, call, flip } = await setUp(null);
  await flip("unmuted 1\n");
  await until(() => service.ears.view().state === "idle");
  await call("POST", "/recording/start");
  await until(() => recorders().length === 1);
  await pause(250);
  const stopped = await call("POST", "/recording/stop");
  assert.deepEqual(recorders(), []);
  assert.equal(stopped.state, "idle");
  assert.ok(stopped.seconds >= 0.2 && stopped.seconds < 2, String(stopped.seconds));
  await service.close();
});

test("EARS_VOICE_QUIET_LOG reaches the voice check: on, the service's log line for a scored recording has no voiceprint's name while its result still does, and off, the name is logged as before", { timeout: 30_000 }, async () => {
  for (const quietLog of [true, false]) {
    const folder = await mkdtemp(join(tmpdir(), "ears-"));
    folders.push(folder);
    const switchAt = join(folder, "mute");
    const lines: string[] = [];
    const service = await started({
      config: { token, microphone: "pretend", micLevel: 80, micControl: "Capture", micBoost: "keep", micBoostControl: "Internal Mic Boost", wake: false, wakeEnd: "loudness", wakePauseMs: 1500, turnWords: false, interrupt: "off", voiceId: { mode: "observe", threshold: 0.5, ...(quietLog ? { quietLog: true as const } : {}) } },
      log: (line) => lines.push(line),
      switchAt,
      everyMs: 20,
      port: 0,
      host: "127.0.0.1",
      toText: async () => "What time is it?",
      loadVoice: async () => async () => ({ verdict: "match", score: 0.81, speechMs: 2_000, who: "plantedvisitor", owner: false, against: 2 }),
    });
    const call = async (method: string, path: string) => (await fetch(`http://127.0.0.1:${(service.server.address() as AddressInfo).port}${path}`, { method, headers: { authorization: `Bearer ${token}` } })).json();
    await writeFile(switchAt, "unmuted 1\n");
    await until(() => service.ears.view().state === "idle");
    await call("POST", "/recording/start");
    await until(() => recorders().length === 1);
    await pause(250);
    await call("POST", "/recording/stop");
    await until(() => service.ears.view().state === "idle" && service.ears.view().last?.text !== null && service.ears.view().last?.text !== undefined, 8000);
    assert.deepEqual(service.ears.view().last?.voice, { who: "plantedvisitor", owner: false, score: 0.81 });
    assert.deepEqual(lines.filter((line) => line.startsWith("Voice: ")), [quietLog ? "Voice: Best score of 2 voiceprints: 0.81. At the threshold of 0.5, that counts as another person's voiceprint." : "Voice: Best score of 2 voiceprints: 0.81, plantedvisitor's. At the threshold of 0.5, that counts as plantedvisitor."]);
    assert.equal(lines.join("\n").includes("planted"), !quietLog);
    await service.close();
  }
});

test("a recording left running is ended at the time limit, process and all", { timeout: 15_000 }, async () => {
  const { service, call, flip, lines } = await setUp(null, 400);
  await flip("unmuted 1\n");
  await until(() => service.ears.view().state === "idle");
  await call("POST", "/recording/start");
  await until(() => recorders().length === 1);
  const took = await until(() => recorders().length === 0 && service.ears.view().state === "idle");
  assert.ok(took < 2000, `${took} ms`);
  assert.equal(service.ears.view().last?.reason, "it reached the 0.4-second limit");
  assert.match(lines.at(-1) ?? "", /^Recording stopped after 0\.\d seconds: it reached the 0\.4-second limit\.$/);
  await service.close();
});

test("shutting down ends any recording and its process, and a restart with the same file comes back muted", { timeout: 15_000 }, async () => {
  const { service, call, flip, lines, start } = await setUp(null);
  await flip("unmuted 1\n");
  await until(() => service.ears.view().state === "idle");
  await call("POST", "/recording/start");
  await until(() => recorders().length === 1);
  await service.close();
  assert.deepEqual(recorders(), []);
  assert.equal(lines.includes("Muted: ears is shutting down."), true);
  await flip("unmuted 99\n");
  await pause(100);
  assert.equal(service.ears.view().state, "muted", "once it's shut down, it stops reading the switch");
  const again = await start();
  await pause(100);
  assert.equal(again.ears.view().state, "muted");
  assert.equal((await call("POST", "/recording/start", again)).error, "ears is muted");
  await flip("unmuted 2\n");
  await until(() => again.ears.view().state === "idle");
  assert.equal(again.ears.view().state, "idle");
  await again.close();
  await again.close();
});

test("a restarted ears numbers its recordings after the ones it made before, so a chat still holding an old number can't stop or cancel a new one", { timeout: 15_000 }, async () => {
  const { service, call, flip, start } = await setUp(null);
  await flip("unmuted 1\n");
  await until(() => service.ears.view().state === "idle");
  const old = (await call("POST", "/recording/start")).id;
  await call("POST", "/recording/stop");
  await service.close();
  const before = Date.now();
  const again = await start();
  await flip("unmuted 2\n");
  await until(() => again.ears.view().state === "idle");
  const started = await call("POST", "/recording/start", again);
  try {
    assert.ok(Number.isInteger(old) && started.id > old, `${started.id} after ${old}`);
    assert.ok(started.id > before, "numbered from the clock, not from how long this ears has run");
    const stale = [await call("POST", `/recording/stop?id=${old}`, again), await call("POST", `/recording/cancel?id=${old}`, again)];
    assert.deepEqual(stale.map((answer) => answer.error), [movedOn, movedOn]);
    assert.deepEqual([again.ears.view().state, again.ears.current()?.id], ["recording", started.id]);
  } finally {
    await again.close();
  }
});

test("if the port is taken, starting fails and leaves nothing running", { timeout: 15_000 }, async (t) => {
  const taken = createServer();
  await new Promise<void>((resolve) => taken.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => taken.close(resolve)));
  const port = (taken.address() as AddressInfo).port;
  await assert.rejects(started({ config: { token, microphone: "pretend", micLevel: 80, micControl: "Capture", micBoost: "keep", micBoostControl: "Internal Mic Boost", wake: false, wakeEnd: "loudness", wakePauseMs: 1500, turnWords: false, interrupt: "off", voiceId: { mode: "off" as const, threshold: 0.5 } }, log: () => {}, switchAt: "/no/such/switch", everyMs: 20, port, host: "127.0.0.1" }), { code: "EADDRINUSE" });
  await new Promise((resolve) => taken.close(resolve));
});

const quietSwitch = async () => {
  const folder = await mkdtemp(join(tmpdir(), "ears-"));
  folders.push(folder);
  return join(folder, "mute");
};

test("each microphone setting says what ears records from: nothing, the pretend one, or the card passed in, at the level set", { timeout: 15_000 }, async () => {
  const switchAt = await quietSwitch();
  const base = { log: () => {}, switchAt, everyMs: 20, port: 0, host: "127.0.0.1" };
  const none = await startService({ ...base, config: { token, microphone: null, micLevel: 80, micControl: "Capture", micBoost: "keep", micBoostControl: "Internal Mic Boost", wake: false, wakeEnd: "loudness", wakePauseMs: 1500, turnWords: false, interrupt: "off", voiceId: { mode: "off" as const, threshold: 0.5 } } });
  services.push(none);
  assert.equal(none.microphone, "no microphone set");
  const pretend = await startService({ ...base, config: { token, microphone: "pretend", micLevel: 80, micControl: "Capture", micBoost: "keep", micBoostControl: "Internal Mic Boost", wake: false, wakeEnd: "loudness", wakePauseMs: 1500, turnWords: false, interrupt: "off", voiceId: { mode: "off" as const, threshold: 0.5 } } });
  services.push(pretend);
  assert.equal(pretend.microphone, "the pretend microphone");
  const levels: [number, string, number][] = [];
  const card = await startService({ ...base, config: { token, microphone: "card", micLevel: 65, micControl: "Mic", micBoost: "keep", micBoostControl: "Internal Mic Boost", wake: false, wakeEnd: "loudness", wakePauseMs: 1500, turnWords: false, interrupt: "off", voiceId: { mode: "off" as const, threshold: 0.5 } }, findCard: async () => ({ number: 2, device: "plughw:2,0", capture: "pcmC2D0c", mixer: "controlC2" }), setLevel: async (number, control, level) => void levels.push([number, control, level]) });
  services.push(card);
  assert.equal(card.microphone, "sound card 2's microphone (Mic set to 65%)");
  assert.deepEqual(levels, [[2, "Mic", 65]]);
  const kept = await startService({ ...base, config: { token, microphone: "card", micLevel: "keep", micControl: "Capture", micBoost: "keep", micBoostControl: "Internal Mic Boost", wake: false, wakeEnd: "loudness", wakePauseMs: 1500, turnWords: false, interrupt: "off", voiceId: { mode: "off" as const, threshold: 0.5 } }, findCard: async () => ({ number: 1, device: "plughw:1,0", capture: "pcmC1D0c", mixer: "controlC1" }), setLevel: async () => assert.fail("the level was set") });
  services.push(kept);
  assert.equal(kept.microphone, "sound card 1's microphone (at its own level)");
  const boosts: [number, string, number][] = [];
  const boosted = await startService({ ...base, config: { token, microphone: "card", micLevel: 100, micControl: "Capture", micBoost: 1, micBoostControl: "Internal Mic Boost", wake: false, wakeEnd: "loudness", wakePauseMs: 1500, turnWords: false, interrupt: "off", voiceId: { mode: "off" as const, threshold: 0.5 } }, findCard: async () => ({ number: 1, device: "plughw:1,0", capture: "pcmC1D0c", mixer: "controlC1" }), setLevel: async () => {}, setBoost: async (number, control, steps) => void boosts.push([number, control, steps]) });
  services.push(boosted);
  assert.equal(boosted.microphone, "sound card 1's microphone (Capture set to 100%, Internal Mic Boost set to 1)");
  assert.deepEqual(boosts, [[1, "Internal Mic Boost", 1]]);
});

test("with the card microphone, the card is found and its level set before anything listens, and either failing stops ears starting", { timeout: 15_000 }, async () => {
  const switchAt = await quietSwitch();
  const base = { log: () => {}, switchAt, everyMs: 20, port: 0, host: "127.0.0.1", config: { token, microphone: "card" as const, micLevel: 80, micControl: "Capture", micBoost: "keep" as const, micBoostControl: "Internal Mic Boost", wake: false, wakeEnd: "loudness" as const, wakePauseMs: 1500, turnWords: false, interrupt: "off" as const, voiceId: { mode: "off" as const, threshold: 0.5 } } };
  await assert.rejects(started({ ...base, findCard: async () => Promise.reject(new Error("No sound devices were passed in")) }), { message: "No sound devices were passed in" });
  await assert.rejects(started({ ...base, findCard: async () => ({ number: 1, device: "plughw:1,0", capture: "pcmC1D0c", mixer: "controlC1" }), setLevel: async () => Promise.reject(new Error("Couldn't set Capture on sound card 1")) }), { message: "Couldn't set Capture on sound card 1" });
  await assert.rejects(started({ ...base, config: { ...base.config, micBoost: 2 }, findCard: async () => ({ number: 1, device: "plughw:1,0", capture: "pcmC1D0c", mixer: "controlC1" }), setLevel: async () => {}, setBoost: async () => Promise.reject(new Error("Couldn't set Internal Mic Boost on sound card 1")) }), { message: "Couldn't set Internal Mic Boost on sound card 1" });
});

test("with the card microphone and nothing pretend given, ears records with arecord on that card", { timeout: 15_000 }, async () => {
  const switchAt = await quietSwitch();
  await writeFile(switchAt, "muted");
  const folder = await mkdtemp(join(tmpdir(), "ears-bin-"));
  folders.push(folder);
  const argsFile = join(folder, "args");
  await writeFile(join(folder, "arecord"), `#!/bin/sh\nprintf '%s\\n' "$@" > ${argsFile}\nexec sleep 30\n`, { mode: 0o755 });
  const path = process.env.PATH;
  process.env.PATH = `${folder}:${path}`;
  try {
    const service = await startService({ config: { token, microphone: "card", micLevel: 80, micControl: "Capture", micBoost: "keep", micBoostControl: "Internal Mic Boost", wake: false, wakeEnd: "loudness", wakePauseMs: 1500, turnWords: false, interrupt: "off", voiceId: { mode: "off" as const, threshold: 0.5 } }, log: () => {}, switchAt, everyMs: 20, port: 0, host: "127.0.0.1", findCard: async () => ({ number: 3, device: "plughw:3,0", capture: "pcmC3D0c", mixer: "controlC3" }), setLevel: async () => {} });
    services.push(service);
    await writeFile(switchAt, "unmuted 1");
    await until(() => service.ears.view().state === "idle");
    assert.equal(service.ears.start().ok, true);
    await until(() => {
      try {
        return readFileSync(argsFile, "utf8").length > 0;
      } catch {
        return false;
      }
    });
    assert.deepEqual(readFileSync(argsFile, "utf8").trim().split("\n"), ["-q", "-D", "plughw:3,0", "-t", "raw", "-f", "S16_LE", "-r", "16000", "-c", "1"]);
    await service.ears.stop();
  } finally {
    process.env.PATH = path;
  }
});

test("with Whisper given, a stopped recording's sound is turned into text, and the answer to the stop has it", { timeout: 15_000 }, async () => {
  const switchAt = await quietSwitch();
  await writeFile(switchAt, "muted");
  const folder = await mkdtemp(join(tmpdir(), "ears-bin-"));
  folders.push(folder);
  const sent = join(folder, "sent");
  await writeFile(join(folder, "mic"), `#!/bin/sh\nhead -c 6400 /dev/zero\n: > ${sent}\nexec sleep 30\n`, { mode: 0o755 });
  const heard: number[] = [];
  const service = await startService({ config: { token, microphone: "pretend", micLevel: 80, micControl: "Capture", micBoost: "keep", micBoostControl: "Internal Mic Boost", wake: false, wakeEnd: "loudness", wakePauseMs: 1500, turnWords: false, interrupt: "off", voiceId: { mode: "off" as const, threshold: 0.5 } }, log: () => {}, switchAt, everyMs: 20, port: 0, host: "127.0.0.1", recorder: { command: join(folder, "mic"), args: [] }, toText: async (sound) => (heard.push(sound.length), "Hello there.") });
  services.push(service);
  await writeFile(switchAt, "unmuted 2");
  await until(() => service.ears.view().state === "idle");
  service.ears.start();
  await until(() => existsSync(sent));
  const answer = await (await fetch(`http://127.0.0.1:${(service.server.address() as AddressInfo).port}/recording/stop`, { method: "POST", headers: { authorization: `Bearer ${token}` } })).json();
  assert.equal(answer.state, "idle");
  assert.equal(answer.last.text, "Hello there.");
  assert.ok(heard[0] > 3000, String(heard[0]));
});

async function standInWakeServer() {
  const heard: { types: string[]; names: unknown[]; bytes: number; since: number; sockets: Socket[] } = { types: [], names: [], bytes: 0, since: 0, sockets: [] };
  const server = createServer((socket) => {
    heard.sockets.push(socket);
    const reader = createEventReader();
    socket.on("error", () => {});
    socket.on("data", (bytes: Buffer) => {
      for (const event of reader.push(bytes)) {
        heard.types.push(event.type);
        if (event.type === "detect") heard.names.push(event.data.names);
        if (event.type === "audio-start") heard.since = 0;
        if (event.type === "audio-chunk") {
          heard.bytes += event.payload?.length ?? 0;
          heard.since += event.payload?.length ?? 0;
        }
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  return {
    heard,
    connect: (signal: AbortSignal) => connectWyoming({ host: "127.0.0.1", port, signal }),
    fire() {
      for (const socket of heard.sockets) if (!socket.destroyed) socket.write(encodeEvent({ type: "detection", data: { name: "hey_jarvis", timestamp: Math.floor(heard.since / 32) }, payload: null }));
    },
    async close() {
      for (const socket of heard.sockets) socket.destroy();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

test("with the wake word on, a waiting chat opens the microphone and sends it to the wake-word server, and a detection becomes a recording the chat can claim and get the text of", { timeout: 20_000 }, async (t) => {
  const stand = await standInWakeServer();
  t.after(() => stand.close());
  const switchAt = await quietSwitch();
  const lines: string[] = [];
  const turned: number[] = [];
  const service = await startService({
    config: { token, microphone: "pretend", micLevel: 80, micControl: "Capture", micBoost: "keep", micBoostControl: "Internal Mic Boost", wake: true, wakeEnd: "loudness", wakePauseMs: 1500, turnWords: false, interrupt: "off", voiceId: { mode: "off" as const, threshold: 0.5 } },
    log: (line) => lines.push(line),
    switchAt,
    everyMs: 20,
    port: 0,
    host: "127.0.0.1",
    toText: async (sound) => (turned.push(sound.length), "What's the time?"),
    wake: { connect: stand.connect, startWithinMs: 400, settleMs: 0, presenceMs: 200 },
  });
  services.push(service);
  const base = `http://127.0.0.1:${(service.server.address() as AddressInfo).port}`;
  const call = async (method: string, path: string) => (await fetch(`${base}${path}`, { method, headers: { authorization: `Bearer ${token}` } })).json();
  const first = await call("GET", "/wait");
  assert.deepEqual([first.state, first.wake, first.lastId, first.current, typeof first.run, typeof first.version], ["muted", { on: true, listening: false, held: false, problem: null, late: { count: 0, behindMs: null }, guests: false }, null, null, "string", "number"]);
  assert.match(first.run, /^[0-9a-f]{16}$/);
  const began = performance.now();
  const elsewhere = await call("GET", "/wait?after=1000000&run=0123456789abcdef");
  assert.ok(performance.now() - began < 1000 && elsewhere.run === first.run, "a chat that knew another start of ears is answered at once, with this one's id");
  assert.deepEqual(recorders(), [], "muted, so nothing is open even with a chat waiting");
  await writeFile(switchAt, "unmuted 1\n");
  const unmuted = await call("GET", `/wait?after=${first.version}&run=${first.run}`);
  assert.equal(unmuted.state, "idle");
  await call("POST", "/wake/hold?by=aa");
  await call("POST", "/wake/hold?by=bb");
  assert.equal((await call("POST", "/wake/release?by=aa")).wake.held, true, "each chat's hold is its own");
  assert.equal((await call("POST", "/wake/release?by=bb")).wake.held, false);
  const keepWaiting = (async () => {
    for (let round = 0; round < 40; round++) await call("GET", `/wait?after=1000000&run=${first.run}`);
  })();
  await until(() => stand.heard.bytes > 6400, 5000);
  assert.equal(recorders().length, 1);
  assert.deepEqual(stand.heard.names, [["hey_jarvis"]]);
  assert.deepEqual(stand.heard.types.slice(0, 3), ["detect", "audio-start", "audio-chunk"]);
  assert.equal(service.wake.full().wake && (service.wake.full().wake as { listening: boolean }).listening, true);
  stand.fire();
  await until(() => service.ears.current() !== null);
  const id = service.ears.current()?.id ?? 0;
  assert.deepEqual(service.ears.current(), { id, by: "wake", claimed: false });
  const claimed = await call("POST", `/wake/claim?id=${id}`);
  assert.deepEqual([claimed.state, claimed.current], ["recording", { id, by: "wake", claimed: true }]);
  await until(() => service.ears.view().state === "idle", 5000);
  const quiet = await call("GET", "/wait?after=0");
  assert.deepEqual([quiet.state, quiet.lastId, quiet.current, quiet.last.reason, quiet.last.text, quiet.last.pauseMs], ["idle", id, null, "nothing loud enough to be speech came within 0.4 seconds, so it wasn't sent to Whisper", null, 1500]);
  assert.deepEqual(turned, [], "the pretend microphone's steady tone is never speech, so nothing went to Whisper");
  await pause(800);
  stand.fire();
  await until(() => service.ears.current()?.id === id + 1);
  assert.equal((await call("POST", `/wake/claim?id=${id + 1}`)).current.claimed, true);
  await pause(200);
  const stopped = await call("POST", "/recording/stop");
  assert.deepEqual([stopped.state, stopped.last.text, stopped.last.reason], ["idle", "What's the time?", "asked to stop"]);
  assert.ok(turned[0] >= 16_000 + 6_400, "the half second before the detection is kept");
  assert.ok(lines.includes("Heard the wake word. The room's background is 707, so speech is anything above 2121."), lines.join("\n"));
  assert.equal(lines.some((line) => line.includes("What's the time")), false);
  await writeFile(switchAt, "muted\n");
  await until(() => recorders().length === 0);
  await service.close();
  await keepWaiting.catch(() => {});
});

test("with EARS_WAKE_END=silero, a wake-word recording is judged by the speech detector loaded at start, which ends it and says so", { timeout: 20_000 }, async (t) => {
  const stand = await standInWakeServer();
  t.after(() => stand.close());
  const switchAt = await quietSwitch();
  const turned: number[] = [];
  let judged = 0;
  const service = await startService({
    config: { token, microphone: "pretend", micLevel: 80, micControl: "Capture", micBoost: "keep", micBoostControl: "Internal Mic Boost", wake: true, wakeEnd: "silero", wakePauseMs: 1500, turnWords: false, interrupt: "off", voiceId: { mode: "off" as const, threshold: 0.5 } },
    log: () => {},
    switchAt,
    everyMs: 20,
    port: 0,
    host: "127.0.0.1",
    toText: async (sound) => (turned.push(sound.length), "What's the time?"),
    wake: { connect: stand.connect, startWithinMs: 400, settleMs: 0, presenceMs: 200 },
    loadSilero: async () => async (_input, state) => (judged++, { probability: 0, state }),
  });
  services.push(service);
  const base = `http://127.0.0.1:${(service.server.address() as AddressInfo).port}`;
  const call = async (method: string, path: string) => (await fetch(`${base}${path}`, { method, headers: { authorization: `Bearer ${token}` } })).json();
  const first = await call("GET", "/wait");
  await writeFile(switchAt, "unmuted 1\n");
  await call("GET", `/wait?after=${first.version}&run=${first.run}`);
  const keepWaiting = (async () => {
    for (let round = 0; round < 40; round++) await call("GET", `/wait?after=1000000&run=${first.run}`);
  })();
  await until(() => stand.heard.bytes > 6400, 5000);
  stand.fire();
  await until(() => service.ears.current() !== null);
  const id = service.ears.current()?.id ?? 0;
  await call("POST", `/wake/claim?id=${id}`);
  await until(() => service.ears.view().state === "idle", 5000);
  const ended = await call("GET", "/wait?after=0");
  assert.deepEqual([ended.lastId, ended.last.reason, ended.last.ender], [id, "the speech detector heard no speech within 0.4 seconds, so it wasn't sent to Whisper", "silero"]);
  assert.ok(judged > 0, "the detector it loaded judged the recording");
  assert.deepEqual(turned, []);
  await writeFile(switchAt, "muted\n");
  await until(() => recorders().length === 0);
  await service.close();
  await keepWaiting.catch(() => {});
});

test("with the wake word on, a chat can ask for a follow-up: refused while a chat holds the wake word, and otherwise a recording it has already taken, dropped unheard if no speech comes in time", { timeout: 20_000 }, async (t) => {
  const stand = await standInWakeServer();
  t.after(() => stand.close());
  const switchAt = await quietSwitch();
  const lines: string[] = [];
  const turned: number[] = [];
  const service = await startService({
    config: { token, microphone: "pretend", micLevel: 80, micControl: "Capture", micBoost: "keep", micBoostControl: "Internal Mic Boost", wake: true, wakeEnd: "loudness", wakePauseMs: 900, turnWords: false, interrupt: "off", voiceId: { mode: "off" as const, threshold: 0.5 } },
    log: (line) => lines.push(line),
    switchAt,
    everyMs: 20,
    port: 0,
    host: "127.0.0.1",
    toText: async (sound) => (turned.push(sound.length), "And tomorrow?"),
    wake: { connect: stand.connect, settleMs: 0, presenceMs: 200 },
  });
  services.push(service);
  const base = `http://127.0.0.1:${(service.server.address() as AddressInfo).port}`;
  const call = async (method: string, path: string) => {
    const response = await fetch(`${base}${path}`, { method, headers: { authorization: `Bearer ${token}` } });
    return { status: response.status, body: await response.json() };
  };
  await writeFile(switchAt, "unmuted 1\n");
  await until(() => service.ears.view().state === "idle");
  const keepWaiting = (async () => {
    for (let round = 0; round < 40; round++) await call("GET", "/wait?after=1000000");
  })();
  await until(() => stand.heard.bytes > 6400, 5000);
  await call("POST", "/wake/hold?by=aa");
  const refused = await call("POST", "/wake/follow?within=1000");
  assert.deepEqual([refused.status, refused.body.error, service.ears.view().state], [409, "a Jarvis chat is still speaking, so ears can't listen for a follow-up yet", "idle"]);
  await call("POST", "/wake/release?by=aa");
  await until(() => (service.wake.full().wake as { listening: boolean }).listening, 5000);
  const started = await call("POST", "/wake/follow?within=1000");
  const id = started.body.id;
  assert.deepEqual([started.status, started.body.state, service.ears.current(), recorders().length], [200, "recording", { id, by: "follow", claimed: true }, 1]);
  assert.equal(lines.at(-1), "Recording started to hear a follow-up.");
  assert.ok((await until(() => service.ears.view().state === "idle", 5000)) < 5000);
  const quiet = await call("GET", "/wait?after=0");
  assert.deepEqual([quiet.body.lastId, quiet.body.last.reason, quiet.body.last.text, quiet.body.last.textProblem, quiet.body.last.ender, quiet.body.last.pauseMs, turned], [id, "nothing loud enough to be speech came within 1 second, so it wasn't sent to Whisper", null, null, "loudness", 900, []], "the pause comes from EARS_WAKE_PAUSE's setting");
  await writeFile(switchAt, "muted\n");
  await until(() => recorders().length === 0);
  await service.close();
  await keepWaiting.catch(() => {});
});

test("with the wake word on, a talk-button press starts a recording that waits for a chat to take it, judged like a wake one, and a second press before any speech just says it's listening", { timeout: 20_000 }, async (t) => {
  const stand = await standInWakeServer();
  t.after(() => stand.close());
  const switchAt = await quietSwitch();
  const lines: string[] = [];
  const service = await startService({
    config: { token, microphone: "pretend", micLevel: 80, micControl: "Capture", micBoost: "keep", micBoostControl: "Internal Mic Boost", wake: true, wakeEnd: "loudness", wakePauseMs: 900, turnWords: false, interrupt: "off", voiceId: { mode: "off" as const, threshold: 0.5 } },
    log: (line) => lines.push(line),
    switchAt,
    everyMs: 20,
    port: 0,
    host: "127.0.0.1",
    toText: async () => "What's the time?",
    wake: { connect: stand.connect, settleMs: 0, presenceMs: 200 },
  });
  services.push(service);
  const base = `http://127.0.0.1:${(service.server.address() as AddressInfo).port}`;
  const call = async (method: string, path: string) => {
    const response = await fetch(`${base}${path}`, { method, headers: { authorization: `Bearer ${token}` } });
    return { status: response.status, body: await response.json() };
  };
  await writeFile(switchAt, "unmuted 1\n");
  await until(() => service.ears.view().state === "idle");
  const keepWaiting = (async () => {
    for (let round = 0; round < 40; round++) await call("GET", "/wait?after=1000000");
  })();
  await until(() => stand.heard.bytes > 64000, 5000);
  const pressing = call("POST", "/wake/talk");
  await until(() => service.ears.current() !== null);
  const id = service.ears.current()?.id;
  assert.deepEqual(service.ears.current(), { id, by: "button", claimed: false });
  assert.deepEqual(lines.slice(-2).map((line) => line.replace(/[0-9]+/g, "N")), ["The talk button was pressed. The room's background is N, so speech is anything above N.", "Recording started by the talk button."]);
  assert.equal((await call("POST", `/wake/claim?id=${id}`)).status, 200);
  const pressed = await pressing;
  assert.deepEqual([pressed.status, pressed.body.sent, pressed.body.id], [200, false, id]);
  const again = await call("POST", "/wake/talk");
  assert.deepEqual([again.status, again.body.error, service.ears.view().state], [409, "ears is already listening, so just speak: it sends what you say when you stop talking", "recording"], "the pretend microphone's steady tone is the room, not speech");
  const ended = await call("POST", `/recording/cancel?id=${id}`);
  assert.deepEqual([ended.status, ended.body.lastId, ended.body.last.reason, ended.body.last.ender, ended.body.last.pauseMs], [200, id, "asked to cancel", "loudness", 900]);
  await writeFile(switchAt, "muted\n");
  await until(() => recorders().length === 0);
  await service.close();
  await keepWaiting.catch(() => {});
});

test("with no chat waiting, the microphone closes a moment later, and with the wake word off nothing opens and holds are refused", { timeout: 20_000 }, async (t) => {
  const stand = await standInWakeServer();
  t.after(() => stand.close());
  const switchAt = await quietSwitch();
  const service = await startService({ config: { token, microphone: "pretend", micLevel: 80, micControl: "Capture", micBoost: "keep", micBoostControl: "Internal Mic Boost", wake: true, wakeEnd: "loudness", wakePauseMs: 1500, turnWords: false, interrupt: "off", voiceId: { mode: "off" as const, threshold: 0.5 } }, log: () => {}, switchAt, everyMs: 20, port: 0, host: "127.0.0.1", wake: { connect: stand.connect, presenceMs: 150, waitMs: 50 } });
  services.push(service);
  const base = `http://127.0.0.1:${(service.server.address() as AddressInfo).port}`;
  const call = async (method: string, path: string) => (await fetch(`${base}${path}`, { method, headers: { authorization: `Bearer ${token}` } })).json();
  await writeFile(switchAt, "unmuted 1\n");
  await until(() => service.ears.view().state === "idle");
  await call("GET", "/wait?after=1000");
  await until(() => recorders().length === 1);
  await until(() => recorders().length === 0, 2000);
  await service.close();
  const off = await startService({ config: { token, microphone: "pretend", micLevel: 80, micControl: "Capture", micBoost: "keep", micBoostControl: "Internal Mic Boost", wake: false, wakeEnd: "loudness", wakePauseMs: 1500, turnWords: false, interrupt: "off", voiceId: { mode: "off" as const, threshold: 0.5 } }, log: () => {}, switchAt, everyMs: 20, port: 0, host: "127.0.0.1", wake: { waitMs: 50 } });
  services.push(off);
  const offBase = `http://127.0.0.1:${(off.server.address() as AddressInfo).port}`;
  await writeFile(switchAt, "unmuted 2\n");
  await until(() => off.ears.view().state === "idle");
  const view = await (await fetch(`${offBase}/wait?after=100`, { headers: { authorization: `Bearer ${token}` } })).json();
  assert.deepEqual(view.wake, { on: false, listening: false, held: false, problem: null, late: { count: 0, behindMs: null }, guests: false });
  assert.equal((await fetch(`${offBase}/wake/hold?by=aa`, { method: "POST", headers: { authorization: `Bearer ${token}` } })).status, 409);
  const follow = await fetch(`${offBase}/wake/follow?within=5000`, { method: "POST", headers: { authorization: `Bearer ${token}` } });
  assert.deepEqual([follow.status, (await follow.json()).error, off.ears.view().state], [409, wakeOffError, "idle"]);
  const press = await fetch(`${offBase}/wake/talk`, { method: "POST", headers: { authorization: `Bearer ${token}` } });
  assert.deepEqual([press.status, (await press.json()).error, off.ears.view().state], [409, wakeOffError, "idle"]);
  assert.deepEqual(recorders(), []);
  await off.close();
});

test("with the wake word on and EARS_NOISE_CHECK=on, the speech detector is loaded once for the check even when recordings end on loudness, not without the wake word, and one that won't load says to turn the check off", { timeout: 20_000 }, async () => {
  const switchAt = await quietSwitch();
  const base = { log: () => {}, switchAt, everyMs: 20, port: 0, host: "127.0.0.1", wake: { waitMs: 50 } };
  const plain = { token, microphone: "pretend" as const, micLevel: 80, micControl: "Capture", micBoost: "keep" as const, micBoostControl: "Internal Mic Boost", wake: true, wakeEnd: "loudness" as const, wakePauseMs: 1500, turnWords: false, interrupt: "off" as const, voiceId: { mode: "off" as const, threshold: 0.5 } };
  let loads = 0;
  const loaded = await startService({ ...base, config: { ...plain, noiseCheck: true }, loadSilero: async () => (loads++, async (_input, state) => ({ probability: 0, state })) });
  services.push(loaded);
  assert.equal(loads, 1);
  const noWake = await startService({ ...base, config: { ...plain, wake: false, noiseCheck: true }, loadSilero: async () => assert.fail("it loaded the detector") });
  services.push(noWake);
  await assert.rejects(started({ ...base, config: { ...plain, noiseCheck: true }, loadSilero: async () => Promise.reject(new Error("no such file")) }), {
    message: "the speech detector couldn't load: no such file. Set EARS_NOISE_CHECK=off to go without the check",
  });
  await assert.rejects(started({ ...base, config: { ...plain, wakeEnd: "silero", noiseCheck: true }, loadSilero: async () => Promise.reject(new Error("no such file")) }), {
    message: "the speech detector couldn't load: no such file. Set EARS_WAKE_END=loudness to go back to the loudness check",
  });
});

test("the noise check's two extra settings reach the listener only when they're set, and show in ears's view", { timeout: 20_000 }, async () => {
  const switchAt = await quietSwitch();
  const base = { log: () => {}, switchAt, everyMs: 20, port: 0, host: "127.0.0.1", wake: { waitMs: 50 }, loadSilero: async (): Promise<SileroStep> => async (_input, state) => ({ probability: 0, state }) };
  const plain = { token, microphone: "pretend" as const, micLevel: 80, micControl: "Capture", micBoost: "keep" as const, micBoostControl: "Internal Mic Boost", wake: true, wakeEnd: "loudness" as const, wakePauseMs: 1500, turnWords: false, interrupt: "wake" as const, voiceId: { mode: "off" as const, threshold: 0.5 }, noiseCheck: true as const };
  const usual = await startService({ ...base, config: plain });
  services.push(usual);
  assert.deepEqual(usual.wake.full().wake, { on: true, listening: false, held: false, problem: null, late: { count: 0, behindMs: null }, interrupt: "wake", noise: 0, guests: false });
  const set = await startService({ ...base, config: { ...plain, noiseRunMs: 400, interruptCheck: true } });
  services.push(set);
  assert.deepEqual(set.wake.full().wake, { on: true, listening: false, held: false, problem: null, late: { count: 0, behindMs: null }, interrupt: "wake", noise: 0, noiseRunMs: 400, interruptCheck: true, guests: false });
});

test("a slow Whisper shows as the wake word's problem while ears waits for it, and reopening the microphone reaches the listener only when it's set", { timeout: 20_000 }, async () => {
  const switchAt = await quietSwitch();
  let answer: (text: string) => void = () => {};
  const base = { log: () => {}, switchAt, everyMs: 20, port: 0, host: "127.0.0.1", wake: { waitMs: 50, slowTextMs: 30 }, toText: () => new Promise<string>((resolve) => (answer = resolve)) };
  const plain = { token, microphone: "pretend" as const, micLevel: 80, micControl: "Capture", micBoost: "keep" as const, micBoostControl: "Internal Mic Boost", wake: true, wakeEnd: "loudness" as const, wakePauseMs: 1500, turnWords: false, interrupt: "off" as const, voiceId: { mode: "off" as const, threshold: 0.5 } };
  const service = await startService({ ...base, config: plain });
  services.push(service);
  const wake = () => service.wake.full().wake as { problem: string | null; micReopen?: true };
  assert.deepEqual([wake().problem, "micReopen" in wake()], [null, false]);
  await writeFile(switchAt, "unmuted 2");
  await until(() => service.ears.view().state === "idle");
  service.ears.start();
  const stopping = service.ears.stop();
  await until(() => wake().problem !== null, 8_000);
  assert.equal(wake().problem, slowText(30));
  answer("Hello there.");
  await stopping;
  assert.equal(wake().problem, null);
  const reopening = await startService({ ...base, config: { ...plain, micReopen: true } });
  services.push(reopening);
  assert.equal((reopening.wake.full().wake as { micReopen?: true }).micReopen, true);
});

test("with the wake word off, a slow Whisper isn't put in the wake word's view, which stays off", { timeout: 20_000 }, async () => {
  const switchAt = await quietSwitch();
  let answer: (text: string) => void = () => {};
  const config = { token, microphone: "pretend" as const, micLevel: 80, micControl: "Capture", micBoost: "keep" as const, micBoostControl: "Internal Mic Boost", wake: false, wakeEnd: "loudness" as const, wakePauseMs: 1500, turnWords: false, interrupt: "off" as const, voiceId: { mode: "off" as const, threshold: 0.5 } };
  const service = await startService({ log: () => {}, switchAt, everyMs: 20, port: 0, host: "127.0.0.1", wake: { waitMs: 50, slowTextMs: 30 }, toText: () => new Promise<string>((resolve) => (answer = resolve)), config });
  services.push(service);
  await writeFile(switchAt, "unmuted 2");
  await until(() => service.ears.view().state === "idle");
  service.ears.start();
  const stopping = service.ears.stop();
  await until(() => service.ears.trouble() !== null, 8_000);
  assert.deepEqual(service.wake.full().wake, { on: false, listening: false, held: false, problem: null, late: { count: 0, behindMs: null }, guests: false });
  answer("Hello there.");
  await stopping;
});

test("with the wake word on and EARS_WAKE_END=silero, the speech detector is loaded once at start, and one that won't load stops ears, saying how to go back", { timeout: 20_000 }, async () => {
  const switchAt = await quietSwitch();
  const base = { log: () => {}, switchAt, everyMs: 20, port: 0, host: "127.0.0.1", wake: { waitMs: 50 } };
  let loads = 0;
  const loaded = await startService({ ...base, config: { token, microphone: "pretend", micLevel: 80, micControl: "Capture", micBoost: "keep", micBoostControl: "Internal Mic Boost", wake: true, wakeEnd: "silero", wakePauseMs: 1500, turnWords: false, interrupt: "off", voiceId: { mode: "off" as const, threshold: 0.5 } }, loadSilero: async () => (loads++, async (_input, state) => ({ probability: 0, state })) });
  services.push(loaded);
  assert.equal(loads, 1);
  for (const config of [
    { token, microphone: "pretend" as const, micLevel: 80, micControl: "Capture", micBoost: "keep" as const, micBoostControl: "Internal Mic Boost", wake: true, wakeEnd: "loudness" as const, wakePauseMs: 1500, turnWords: false, interrupt: "off" as const, voiceId: { mode: "off" as const, threshold: 0.5 } },
    { token, microphone: "pretend" as const, micLevel: 80, micControl: "Capture", micBoost: "keep" as const, micBoostControl: "Internal Mic Boost", wake: false, wakeEnd: "silero" as const, wakePauseMs: 1500, turnWords: false, interrupt: "off" as const, voiceId: { mode: "off" as const, threshold: 0.5 } },
  ]) {
    const service = await startService({ ...base, config, loadSilero: async () => assert.fail("it loaded the detector") });
    services.push(service);
  }
  await assert.rejects(started({ ...base, config: { token, microphone: "pretend", micLevel: 80, micControl: "Capture", micBoost: "keep", micBoostControl: "Internal Mic Boost", wake: true, wakeEnd: "silero", wakePauseMs: 1500, turnWords: false, interrupt: "off", voiceId: { mode: "off" as const, threshold: 0.5 } }, loadSilero: async () => Promise.reject(new Error("no such file")) }), {
    message: "the speech detector couldn't load: no such file. Set EARS_WAKE_END=loudness to go back to the loudness check",
  });
});

test("with EARS_TURN_WORDS on, words that read as finished are offered to a waiting chat as early, before the recording ends, and the recording ends with the same words", { timeout: 30_000 }, async (t) => {
  const stand = await standInWakeServer();
  t.after(() => stand.close());
  const switchAt = await quietSwitch();
  const speakNow = `${switchAt}-speak`;
  const mic = `const fs = require("node:fs"); let left = -1; setInterval(() => { if (left === -1 && fs.existsSync(${JSON.stringify(speakNow)})) left = 6; const level = left > 0 ? 6000 : 50; if (left > 0) left--; const sound = Buffer.alloc(3200); for (let index = 0; index < 1600; index++) sound.writeInt16LE(index % 2 === 0 ? level : -level, index * 2); process.stdout.write(sound); }, 100);`;
  const lines: string[] = [];
  const turned: number[] = [];
  const service = await startService({
    config: { token, microphone: "pretend", micLevel: 80, micControl: "Capture", micBoost: "keep", micBoostControl: "Internal Mic Boost", wake: true, wakeEnd: "loudness", wakePauseMs: 1500, turnWords: true, interrupt: "off", voiceId: { mode: "off" as const, threshold: 0.5 } },
    log: (line) => lines.push(line),
    switchAt,
    everyMs: 20,
    port: 0,
    host: "127.0.0.1",
    recorder: { command: process.execPath, args: ["-e", mic] },
    toText: async (sound) => (turned.push(sound.length), "What time is my train?"),
    wake: { connect: stand.connect, settleMs: 0, presenceMs: 400 },
  });
  services.push(service);
  const base = `http://127.0.0.1:${(service.server.address() as AddressInfo).port}`;
  const call = async (method: string, path: string) => {
    const response = await fetch(`${base}${path}`, { method, headers: { authorization: `Bearer ${token}` } });
    return { status: response.status, body: await response.json() };
  };
  await writeFile(switchAt, "unmuted 1\n");
  await until(() => service.ears.view().state === "idle");
  let waiting = true;
  t.after(() => void (waiting = false));
  const keepWaiting = (async () => {
    while (waiting) await call("GET", "/wait?after=1000000").catch(() => pause(20));
  })();
  await until(() => stand.heard.bytes > 6400, 5000);
  stand.fire();
  await until(() => service.ears.current() !== null);
  const id = service.ears.current()?.id ?? 0;
  const claimed = (await call("POST", `/wake/claim?id=${id}`)).body;
  assert.deepEqual([claimed.current.claimed, "early" in claimed], [true, false]);
  const waited = call("GET", `/wait?after=${claimed.version}`);
  await writeFile(speakNow, "");
  let offered: { state: string; early?: unknown; version: number } = (await waited).body;
  while (offered.early === undefined && offered.state === "recording") offered = (await call("GET", `/wait?after=${offered.version}`)).body;
  assert.deepEqual([offered.state, offered.early], ["recording", { id, n: 1, text: "What time is my train?" }], "the waiting chat is woken with the words while ears is still recording");
  await until(() => service.ears.view().state === "idle", 5000);
  const done = (await call("GET", "/wait?after=0")).body;
  assert.deepEqual([done.state, done.last.text, done.last.reason, "early" in done], ["idle", "What time is my train?", "it went quiet for 0.7 seconds after you spoke", false]);
  assert.equal(turned.length, 1, "Whisper was asked once");
  assert.equal(lines.some((line) => line.includes("train")), false, "the words never reach the log");
  waiting = false;
  await service.close();
  await keepWaiting;
});

test("with EARS_TURN_WORDS on, a wake-word recording looks at your words in a pause, asks a judging chat when unsure, ends on its answer, and uses the text it already made", { timeout: 30_000 }, async (t) => {
  const stand = await standInWakeServer();
  t.after(() => stand.close());
  const switchAt = await quietSwitch();
  const speakNow = `${switchAt}-speak`;
  const mic = `const fs = require("node:fs"); let left = -1; setInterval(() => { if (left === -1 && fs.existsSync(${JSON.stringify(speakNow)})) left = 6; const level = left > 0 ? 6000 : 50; if (left > 0) left--; const sound = Buffer.alloc(3200); for (let index = 0; index < 1600; index++) sound.writeInt16LE(index % 2 === 0 ? level : -level, index * 2); process.stdout.write(sound); }, 100);`;
  const lines: string[] = [];
  const turned: number[] = [];
  const service = await startService({
    config: { token, microphone: "pretend", micLevel: 80, micControl: "Capture", micBoost: "keep", micBoostControl: "Internal Mic Boost", wake: true, wakeEnd: "loudness", wakePauseMs: 1500, turnWords: true, interrupt: "off", voiceId: { mode: "off" as const, threshold: 0.5 } },
    log: (line) => lines.push(line),
    switchAt,
    everyMs: 20,
    port: 0,
    host: "127.0.0.1",
    recorder: { command: process.execPath, args: ["-e", mic] },
    toText: async (sound) => (turned.push(sound.length), "turn the lights off"),
    wake: { connect: stand.connect, settleMs: 0, presenceMs: 400 },
  });
  services.push(service);
  const base = `http://127.0.0.1:${(service.server.address() as AddressInfo).port}`;
  const call = async (method: string, path: string) => {
    const response = await fetch(`${base}${path}`, { method, headers: { authorization: `Bearer ${token}` } });
    return { status: response.status, body: await response.json() };
  };
  await writeFile(switchAt, "unmuted 1\n");
  await until(() => service.ears.view().state === "idle");
  let waiting = true;
  t.after(() => void (waiting = false));
  const keepWaiting = (async () => {
    while (waiting) await call("GET", "/wait?after=1000000&judge=on").catch(() => pause(20));
  })();
  await until(() => stand.heard.bytes > 6400, 5000);
  stand.fire();
  await until(() => service.ears.current() !== null);
  const id = service.ears.current()?.id ?? 0;
  assert.equal((await call("POST", `/wake/claim?id=${id}`)).body.current.claimed, true);
  assert.equal((await call("POST", `/wake/turn?id=${id}&n=1&verdict=done`)).status, 409, "nothing has been asked yet");
  await writeFile(speakNow, "");
  await until(() => "asking" in service.wake.full(), 8000);
  const asked = (await call("GET", "/wait?after=0")).body;
  assert.deepEqual([asked.state, asked.asking], ["recording", { id, n: 1, text: "turn the lights off" }]);
  assert.equal((await call("POST", `/wake/turn?id=${id + 1}&n=1&verdict=done`)).status, 409, "another recording's number isn't this one");
  const answered = await call("POST", `/wake/turn?id=${id}&n=1&verdict=done`);
  assert.deepEqual([answered.status, "asking" in answered.body], [200, false]);
  await until(() => service.ears.view().state === "idle", 5000);
  const done = (await call("GET", "/wait?after=0")).body;
  assert.deepEqual([done.state, done.last.text, done.last.reason, "asking" in done], ["idle", "turn the lights off", "it went quiet for 0.7 seconds after you spoke", false]);
  assert.equal(turned.length, 1, "Whisper was asked once, for the look, and not again at the end");
  assert.ok(lines.includes("Judged by your words: finished, by a Jarvis chat (1 look)."), lines.join("\n"));
  assert.ok(lines.includes("Turned into text in 0 seconds: the text made while you paused was used."), lines.join("\n"));
  assert.equal(lines.some((line) => line.includes("lights")), false, "the words never reach the log");
  const late = await call("POST", `/wake/turn?id=${id}&n=1&verdict=more`);
  assert.deepEqual([late.status, late.body.error], [409, notAsking]);
  waiting = false;
  await service.close();
  await keepWaiting;
});

test("with EARS_TURN_WORDS off, a wake-word recording is never turned into text while it runs, nothing is asked, and it ends on the usual pause", { timeout: 30_000 }, async (t) => {
  const stand = await standInWakeServer();
  t.after(() => stand.close());
  const switchAt = await quietSwitch();
  const speakNow = `${switchAt}-speak`;
  const mic = `const fs = require("node:fs"); let left = -1; setInterval(() => { if (left === -1 && fs.existsSync(${JSON.stringify(speakNow)})) left = 6; const level = left > 0 ? 6000 : 50; if (left > 0) left--; const sound = Buffer.alloc(3200); for (let index = 0; index < 1600; index++) sound.writeInt16LE(index % 2 === 0 ? level : -level, index * 2); process.stdout.write(sound); }, 100);`;
  const lines: string[] = [];
  const turned: number[] = [];
  const service = await startService({
    config: { token, microphone: "pretend", micLevel: 80, micControl: "Capture", micBoost: "keep", micBoostControl: "Internal Mic Boost", wake: true, wakeEnd: "loudness", wakePauseMs: 1000, turnWords: false, interrupt: "off", voiceId: { mode: "off" as const, threshold: 0.5 } },
    log: (line) => lines.push(line),
    switchAt,
    everyMs: 20,
    port: 0,
    host: "127.0.0.1",
    recorder: { command: process.execPath, args: ["-e", mic] },
    toText: async (sound) => (turned.push(sound.length), "turn the lights off"),
    wake: { connect: stand.connect, settleMs: 0, presenceMs: 400 },
  });
  services.push(service);
  const base = `http://127.0.0.1:${(service.server.address() as AddressInfo).port}`;
  const call = async (method: string, path: string) => {
    const response = await fetch(`${base}${path}`, { method, headers: { authorization: `Bearer ${token}` } });
    return { status: response.status, body: await response.json() };
  };
  await writeFile(switchAt, "unmuted 1\n");
  await until(() => service.ears.view().state === "idle");
  let waiting = true;
  t.after(() => void (waiting = false));
  const keepWaiting = (async () => {
    while (waiting) await call("GET", "/wait?after=1000000&judge=on").catch(() => pause(20));
  })();
  await until(() => stand.heard.bytes > 6400, 5000);
  stand.fire();
  await until(() => service.ears.current() !== null);
  const id = service.ears.current()?.id ?? 0;
  await call("POST", `/wake/claim?id=${id}`);
  await writeFile(speakNow, "");
  let asked = false;
  await until(() => ((asked ||= "asking" in service.wake.full()), service.ears.view().state === "idle"), 8000);
  const done = (await call("GET", "/wait?after=0")).body;
  assert.deepEqual([done.state, done.last.text, done.last.reason, asked], ["idle", "turn the lights off", "it went quiet for 1 second after you spoke", false]);
  assert.equal(turned.length, 1, "Whisper was asked once, at the end");
  assert.equal(lines.some((line) => /^(Judged by your words|Your words)/.test(line)), false, lines.join("\n"));
  waiting = false;
  await service.close();
  await keepWaiting;
});

test("with EARS_INTERRUPT=wake, the wake word is still listened for while a chat holds it, hearing it there starts a recording, and the view says he can be interrupted; with it off, nothing is heard in a hold", { timeout: 30_000 }, async (t) => {
  for (const interrupt of ["wake", "off"] as const) {
    const stand = await standInWakeServer();
    t.after(() => stand.close());
    const switchAt = await quietSwitch();
    const lines: string[] = [];
    const service = await startService({
      config: { token, microphone: "pretend", micLevel: 80, micControl: "Capture", micBoost: "keep", micBoostControl: "Internal Mic Boost", wake: true, wakeEnd: "loudness", wakePauseMs: 1500, turnWords: false, interrupt, voiceId: { mode: "off" as const, threshold: 0.5 } },
      log: (line) => lines.push(line),
      switchAt,
      everyMs: 20,
      port: 0,
      host: "127.0.0.1",
      wake: { connect: stand.connect, settleMs: 0, presenceMs: 400 },
    });
    services.push(service);
    const base = `http://127.0.0.1:${(service.server.address() as AddressInfo).port}`;
    const call = async (method: string, path: string) => (await fetch(`${base}${path}`, { method, headers: { authorization: `Bearer ${token}` } })).json();
    await writeFile(switchAt, "unmuted 1\n");
    await until(() => service.ears.view().state === "idle");
    let waiting = true;
    t.after(() => void (waiting = false));
    const keepWaiting = (async () => {
      while (waiting) await call("GET", "/wait?after=1000000").catch(() => pause(20));
    })();
    await until(() => stand.heard.bytes > 6400, 5000);
    const held = await call("POST", "/wake/hold?by=aa");
    assert.deepEqual([held.wake.held, held.wake.interrupt], [true, interrupt === "wake" ? "wake" : undefined]);
    await pause(150);
    const before = stand.heard.bytes;
    await pause(400);
    assert.equal(stand.heard.bytes > before + 3200, interrupt === "wake", `${interrupt}: ${stand.heard.bytes - before} more bytes went to the wake-word server during the hold`);
    stand.fire();
    await until(() => service.ears.current() !== null, interrupt === "wake" ? 3000 : 400);
    assert.equal(service.ears.current() !== null, interrupt === "wake");
    assert.equal(lines.includes("It came while Jarvis was speaking, so it cuts in."), interrupt === "wake", lines.join("\n"));
    waiting = false;
    await service.close();
    await keepWaiting;
  }
});

test("while voice ID is required, the words so far are only read when the voice so far counts as the voiceprint's, and not when it's different, too short, too quiet or can't be checked", async () => {
  const read: number[] = [];
  const answers = ["different", "too short", "no speech", "match"] as const;
  let at = 0;
  const words = gatedWords(async () => ({ verdict: answers[at++], score: null, speechMs: 0 }), async (sound) => (read.push(sound.length), "some words"));
  for (let turn = 0; turn < 3; turn++) await assert.rejects(words(new Uint8Array(4), new AbortController().signal), { message: notYoursSoFar }, answers[turn]);
  assert.deepEqual(read, []);
  assert.equal(await words(new Uint8Array(8), new AbortController().signal), "some words");
  assert.deepEqual(read, [8]);
  const broken = gatedWords(async () => Promise.reject(new Error("the model broke")), async () => assert.fail("it read the words"));
  await assert.rejects(broken(new Uint8Array(4), new AbortController().signal), { message: "the model broke" });
  assert.deepEqual(read, [8]);
  assert.equal(notYoursSoFar, "the voice so far hasn't counted as any voiceprint's");
});

test("voice ID is loaded before ears starts only when it's switched on, and ears won't start if it can't load, saying why and how to go without it", { timeout: 15_000 }, async () => {
  const switchAt = await quietSwitch();
  const config = { token, microphone: "pretend" as const, micLevel: 80, micControl: "Capture", micBoost: "keep" as const, micBoostControl: "Internal Mic Boost", wake: false, wakeEnd: "loudness" as const, wakePauseMs: 1500, turnWords: false, interrupt: "off" as const };
  for (const mode of ["observe", "require"] as const) {
    const failed = await startService({ config: { ...config, voiceId: { mode, threshold: 0.5 } }, log: () => {}, switchAt, everyMs: 20, port: 0, host: "127.0.0.1", loadVoice: async () => Promise.reject(new Error("There's no voiceprint at /voice/voiceprint.json")) }).then(
      (made) => (services.push(made), "it started"),
      (error: Error) => error.message,
    );
    assert.equal(failed, "voice ID couldn't start: There's no voiceprint at /voice/voiceprint.json. Set EARS_VOICE_ID=off to go without it", mode);
  }
  const off = await started({ config: { ...config, voiceId: { mode: "off", threshold: 0.5 } }, log: () => {}, switchAt, everyMs: 20, port: 0, host: "127.0.0.1", loadVoice: async () => assert.fail("it loaded voice ID") });
  await off.close();
});

test("with EARS_VOICE_ID=require, a wake-word recording in a different voice is never read for its words, ends on the usual pause and isn't turned into text, and the chat is told why; with observe it's read, judged and turned into text as usual, with its score logged", { timeout: 60_000 }, async (t) => {
  for (const mode of ["require", "observe"] as const) {
    const stand = await standInWakeServer();
    t.after(() => stand.close());
    const switchAt = await quietSwitch();
    const speakNow = `${switchAt}-speak`;
    const mic = `const fs = require("node:fs"); let left = -1; setInterval(() => { if (left === -1 && fs.existsSync(${JSON.stringify(speakNow)})) left = 6; const level = left > 0 ? 6000 : 50; if (left > 0) left--; const sound = Buffer.alloc(3200); for (let index = 0; index < 1600; index++) sound.writeInt16LE(index % 2 === 0 ? level : -level, index * 2); process.stdout.write(sound); }, 100);`;
    const lines: string[] = [];
    const turned: number[] = [];
    let checks = 0;
    const service = await startService({
      config: { token, microphone: "pretend", micLevel: 80, micControl: "Capture", micBoost: "keep", micBoostControl: "Internal Mic Boost", wake: true, wakeEnd: "loudness", wakePauseMs: 1000, turnWords: true, interrupt: "off", voiceId: { mode, threshold: 0.5 } },
      log: (line) => lines.push(line),
      switchAt,
      everyMs: 20,
      port: 0,
      host: "127.0.0.1",
      recorder: { command: process.execPath, args: ["-e", mic] },
      toText: async (sound) => (turned.push(sound.length), "What time is it?"),
      loadVoice: async () => async () => (checks++, { verdict: "different", score: 0.12, speechMs: 600 }),
      wake: { connect: stand.connect, settleMs: 0, presenceMs: 400 },
    });
    services.push(service);
    const base = `http://127.0.0.1:${(service.server.address() as AddressInfo).port}`;
    const call = async (method: string, path: string) => (await fetch(`${base}${path}`, { method, headers: { authorization: `Bearer ${token}` } })).json();
    await writeFile(switchAt, "unmuted 1\n");
    await until(() => service.ears.view().state === "idle");
    let waiting = true;
    t.after(() => void (waiting = false));
    const keepWaiting = (async () => {
      while (waiting) await call("GET", "/wait?after=1000000&judge=on").catch(() => pause(20));
    })();
    await until(() => stand.heard.bytes > 6400, 5000);
    stand.fire();
    await until(() => service.ears.current() !== null);
    await call("POST", `/wake/claim?id=${service.ears.current()?.id ?? 0}`);
    await writeFile(speakNow, "");
    await until(() => service.ears.view().state === "idle" && service.ears.view().last !== null, 8000);
    const done = await call("GET", "/wait?after=0");
    const told = lines.filter((line) => /^(Voice|Not turned|Judged|Your words|Turned)/.test(line));
    if (mode === "require") {
      assert.deepEqual([done.last.text, done.last.textProblem, done.last.reason], [null, notYourVoice, "it went quiet for 1 second after you spoke"]);
      assert.deepEqual(turned, [], "Whisper never heard it, neither at the pause nor at the end");
      assert.ok(checks >= 2, `the voice was checked at the pause and at the end (${checks})`);
      assert.deepEqual(told, ["Your words weren't judged in time (1 look).", "Voice: Best score: 0.12. At the threshold of 0.5, that counts as nobody's voiceprint.", `Not turned into text: ${notYourVoice}.`]);
    } else {
      assert.deepEqual([done.last.text, done.last.textProblem, done.last.reason], ["What time is it?", null, "it went quiet for 0.7 seconds after you spoke"]);
      assert.deepEqual([turned.length, checks], [1, 1], "the words were read at the pause as usual, and the voice was scored once, at the end");
      assert.deepEqual(told, ["Judged by your words: finished, by the rules (1 look).", "Voice: Best score: 0.12. At the threshold of 0.5, that counts as nobody's voiceprint.", "Turned into text in 0 seconds: the text made while you paused was used."]);
    }
    waiting = false;
    await service.close();
    await keepWaiting;
  }
});

test("while guests are on, the words so far are read whoever is speaking, and the voice isn't even checked", async () => {
  let checked = 0;
  let guests = true;
  const check = async () => (checked++, { verdict: "different" as const, score: 0.1, speechMs: 2_000, who: null, owner: false });
  const words = gatedWords(check, async () => "some words", () => guests);
  assert.equal(await words(new Uint8Array(10), new AbortController().signal), "some words");
  assert.equal(checked, 0);
  guests = false;
  await assert.rejects(words(new Uint8Array(10), new AbortController().signal), { message: notYoursSoFar });
  assert.equal(checked, 1);
});

test("ears's own recorder takes the channel EARS_MIC_CHANNEL names and says so, and with none it is the recorder from before", async () => {
  const config = { token: "t".repeat(32), microphone: "card" as const, micLevel: "keep" as const, micControl: "Capture", micBoost: "keep" as const, micBoostControl: "Internal Mic Boost", wake: false, wakeEnd: "loudness" as const, wakePauseMs: 1500, turnWords: false, interrupt: "off" as const, voiceId: { mode: "off" as const, threshold: 0.5 } };
  const findCard = async () => ({ number: 2, device: "plughw:2,0", capture: "pcmC2D0c", mixer: "controlC2" });
  assert.deepEqual(await chooseRecorder({ config, log: () => {}, findCard }), { recorder: { command: "arecord", args: ["-q", "-D", "plughw:2,0", "-t", "raw", "-f", "S16_LE", "-r", "16000", "-c", "1"] }, microphone: "sound card 2's microphone (at its own level)" });
  assert.deepEqual(await chooseRecorder({ config: { ...config, micChannel: { take: 1, of: 6 } }, log: () => {}, findCard }), { recorder: { command: "arecord", args: ["-q", "-D", "plughw:2,0", "-t", "raw", "-f", "S16_LE", "-r", "16000", "-c", "6"], pick: { take: 1, of: 6 } }, microphone: "sound card 2's microphone (at its own level, channel 1 of its 6)" });
  assert.deepEqual((await chooseRecorder({ config: { ...config, microphone: "pretend", micChannel: { take: 1, of: 6 } }, log: () => {} })).recorder, pretendMic);
});

test("at night the words so far are read only once the voice so far counts as the owner's, and by day or with guests on they're read as before", async () => {
  let dark = true;
  let guests = false;
  let verdict: { verdict: "match" | "different" | "too short"; score: number | null; speechMs: number; who?: string | null; owner?: boolean } = { verdict: "match", score: 0.7, speechMs: 2_000, who: "visitor", owner: false };
  let checked = 0;
  const read: number[] = [];
  const words = nightWords(async () => (checked++, verdict), async (sound) => (read.push(sound.length), "some words"), () => dark, () => guests);
  const signal = new AbortController().signal;
  await assert.rejects(words(new Uint8Array(10), signal), { message: notOwnersSoFar });
  verdict = { verdict: "too short", score: null, speechMs: 400 };
  await assert.rejects(words(new Uint8Array(10), signal), { message: notOwnersSoFar });
  verdict = { verdict: "different", score: 0.2, speechMs: 2_000, who: null, owner: false };
  await assert.rejects(words(new Uint8Array(10), signal), { message: notOwnersSoFar });
  assert.deepEqual([read, checked], [[], 3]);
  verdict = { verdict: "match", score: 0.7, speechMs: 2_000, who: "voiceprint", owner: true };
  assert.equal(await words(new Uint8Array(12), signal), "some words");
  verdict = { verdict: "different", score: 0.2, speechMs: 2_000, who: null, owner: false };
  guests = true;
  assert.equal(await words(new Uint8Array(14), signal), "some words");
  guests = false;
  dark = false;
  assert.equal(await words(new Uint8Array(16), signal), "some words");
  assert.deepEqual([read, checked], [[12, 14, 16], 4], "by day and with guests on the voice isn't even checked here");
  assert.equal(notOwnersSoFar, "it's night, and the voice so far hasn't counted as the owner's");
});

test("with EARS_NIGHT_VOICE, ears itself ignores a wake-word recording in another voice at night, words unread, and takes the same one by day; with the setting off the clock is never asked", { timeout: 90_000 }, async (t) => {
  for (const hour of ["night", "day", "off"] as const) {
    const stand = await standInWakeServer();
    t.after(() => stand.close());
    const switchAt = await quietSwitch();
    const speakNow = `${switchAt}-speak`;
    const mic = `const fs = require("node:fs"); let left = -1; setInterval(() => { if (left === -1 && fs.existsSync(${JSON.stringify(speakNow)})) left = 6; const level = left > 0 ? 6000 : 50; if (left > 0) left--; const sound = Buffer.alloc(3200); for (let index = 0; index < 1600; index++) sound.writeInt16LE(index % 2 === 0 ? level : -level, index * 2); process.stdout.write(sound); }, 100);`;
    const lines: string[] = [];
    const turned: number[] = [];
    let asked = 0;
    const service = await startService({
      config: { token, microphone: "pretend", micLevel: 80, micControl: "Capture", micBoost: "keep", micBoostControl: "Internal Mic Boost", wake: true, wakeEnd: "loudness", wakePauseMs: 1000, turnWords: true, interrupt: "off", voiceId: { mode: "observe", threshold: 0.5 }, ...(hour === "off" ? {} : { nightVoice: { from: 1380, to: 420 } }) },
      log: (line) => lines.push(line),
      switchAt,
      everyMs: 20,
      port: 0,
      host: "127.0.0.1",
      recorder: { command: process.execPath, args: ["-e", mic] },
      toText: async (sound) => (turned.push(sound.length), "What time is it?"),
      loadVoice: async () => async () => ({ verdict: "different", score: 0.12, speechMs: 600 }),
      clock: () => (asked++, new Date(hour === "night" ? "2026-12-15T02:00:00Z" : "2026-12-15T12:00:00Z")),
      wake: { connect: stand.connect, settleMs: 0, presenceMs: 400 },
    });
    services.push(service);
    const base = `http://127.0.0.1:${(service.server.address() as AddressInfo).port}`;
    const call = async (method: string, path: string) => (await fetch(`${base}${path}`, { method, headers: { authorization: `Bearer ${token}` } })).json();
    await writeFile(switchAt, "unmuted 1\n");
    await until(() => service.ears.view().state === "idle");
    let waiting = true;
    t.after(() => void (waiting = false));
    const keepWaiting = (async () => {
      while (waiting) await call("GET", "/wait?after=1000000&judge=on").catch(() => pause(20));
    })();
    await until(() => stand.heard.bytes > 6400, 5000);
    stand.fire();
    await until(() => service.ears.current() !== null);
    await call("POST", `/wake/claim?id=${service.ears.current()?.id ?? 0}`);
    await writeFile(speakNow, "");
    await until(() => service.ears.view().state === "idle" && service.ears.view().last !== null, 8000);
    const done = await call("GET", "/wait?after=0");
    if (hour === "night") {
      assert.deepEqual([done.last.text, done.last.textProblem], [null, nightNotYours]);
      assert.deepEqual(turned, [], "Whisper never heard it, neither at the pause nor at the end");
      assert.ok(lines.includes("Night rule: ignored, not the owner's voice (score 0.12)."));
      assert.ok(asked >= 2, "the clock was asked at the pause and at the end");
    } else {
      assert.deepEqual([done.last.text, done.last.textProblem], ["What time is it?", null]);
      assert.equal(turned.length, 1);
      assert.equal(lines.some((line) => line.startsWith("Night rule")), false);
      assert.equal(asked > 0, hour === "day");
    }
    waiting = false;
    await service.close();
    await keepWaiting;
  }
});

test("a second Hey Jarvis while Whisper is still on the first starts a new recording, the waiting chat is told the first came to nothing, and only the second's words are ever given", { timeout: 30_000 }, async (t) => {
  const stand = await standInWakeServer();
  t.after(() => stand.close());
  const switchAt = await quietSwitch();
  const answers: ((text: string) => void)[] = [];
  let speech = false;
  const service = await startService({
    config: { token, microphone: "pretend", micLevel: 80, micControl: "Capture", micBoost: "keep", micBoostControl: "Internal Mic Boost", wake: true, wakeEnd: "silero", wakePauseMs: 1500, turnWords: false, interrupt: "off", voiceId: { mode: "off" as const, threshold: 0.5 } },
    log: () => {},
    switchAt,
    everyMs: 20,
    port: 0,
    host: "127.0.0.1",
    toText: () => new Promise<string>((resolve) => answers.push(resolve)),
    wake: { connect: stand.connect, settleMs: 0, presenceMs: 5_000, slowTextMs: 30 },
    loadSilero: async () => async (_input, state) => ({ probability: speech ? 0.9 : 0, state }),
  });
  services.push(service);
  const base = `http://127.0.0.1:${(service.server.address() as AddressInfo).port}`;
  const call = async (method: string, path: string) => (await fetch(`${base}${path}`, { method, headers: { authorization: `Bearer ${token}` } })).json();
  await call("GET", "/wait");
  await writeFile(switchAt, "unmuted 1\n");
  const chatWaits = async (done: () => boolean) => {
    const began = performance.now();
    while (!done()) {
      if (performance.now() - began > 8_000) throw new Error("waited too long");
      const gone = new AbortController();
      setTimeout(() => gone.abort(), 100);
      await fetch(`${base}/wait?after=1000000&run=${service.wake.full().run}`, { headers: { authorization: `Bearer ${token}` }, signal: gone.signal }).catch(() => {});
    }
  };
  await chatWaits(() => stand.heard.since > 6400);
  stand.fire();
  await until(() => service.ears.current() !== null);
  const id = service.ears.current()?.id ?? 0;
  await call("POST", `/wake/claim?id=${id}`);
  const stopping = call("POST", `/recording/stop?id=${id}`);
  await until(() => answers.length === 1);
  await until(() => "slow" in (service.wake.full().wake as object), 8_000);
  const slow = service.wake.full().wake as { problem: string | null; slow: string };
  assert.deepEqual([slow.problem, slow.slow], [null, slowAgain(30)], "the wake word still works, so it's no problem of its");
  const starts = () => stand.heard.types.filter((type) => type === "audio-start").length;
  await chatWaits(() => starts() === 2 && stand.heard.since > 48_000);
  stand.fire();
  await pause(200);
  assert.deepEqual([service.ears.view().state, service.ears.current()], ["working", null], "a sound with no speech in it doesn't take the first one's place");
  speech = true;
  await chatWaits(() => stand.heard.since > 80_000);
  stand.fire();
  await until(() => service.ears.current() !== null);
  assert.deepEqual(service.ears.current(), { id: id + 1, by: "wake", claimed: false });
  const first = await stopping;
  assert.deepEqual([first.last.text, first.last.textProblem, first.lastId], [null, againBeforeText, id]);
  answers[0]("Turn the lights off.");
  await call("POST", `/wake/claim?id=${id + 1}`);
  const ending = call("POST", `/recording/stop?id=${id + 1}`);
  await until(() => answers.length === 2);
  assert.equal(service.ears.view().last?.text, null);
  answers[1]("What's the time?");
  const second = await ending;
  assert.deepEqual([second.last.text, second.lastId, "slow" in (service.wake.full().wake as object)], ["What's the time?", id + 1, false]);
  assert.equal(slowAgain(10_000), "Whisper has taken over 10 seconds on the last recording. Say Hey Jarvis again to drop it and start over");
  await writeFile(switchAt, "muted\n");
  await until(() => recorders().length === 0);
});
