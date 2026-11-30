import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import type { Speaker } from "./answer-speech.js";
import { readConfig } from "./config.js";
import type { Player } from "./player.js";
import { playSound } from "./speech.js";
import { switchesOf } from "./switches.js";
import { morningWiring } from "./morning.js";
import { readFileSync } from "node:fs";
import { hubClips, hubStops, mostClipSeconds, speakingOnWall, wallVoiceBackNote, wallVoiceLine, wallVoiceNote, type ClipSent, type WallVoiceDeps } from "./wall-voice.js";

const rate = 24_000;
const base = { ANTHROPIC_API_KEY: "sk-ant-test-key", JARVIS_LOG: "off" };

type Played = { writes: Uint8Array[]; finished: boolean; stopped: boolean };

function fakeSpeaker() {
  const played: Played[] = [];
  const startPlayer = (): Player => {
    const one: Played = { writes: [], finished: false, stopped: false };
    played.push(one);
    return {
      write: async (sound) => void one.writes.push(sound),
      finish: async () => void (one.finished = true),
      stop: () => void (one.stopped = true),
      ended: Promise.resolve(),
    };
  };
  const speaker: Speaker = { engine: { name: "Fake", sampleRate: rate, splitsSentences: true, speak: async function* () {}, check: async () => {} }, device: "plughw:9,0", startPlayer, lastPlayer: { ended: Promise.resolve() } };
  return { speaker, played };
}

function onWall(where: "wall" | "both", answers: ClipSent[] = ["sent"], guest = false, server = false) {
  const { speaker, played } = fakeSpeaker();
  const sent: Uint8Array[] = [];
  const stops: number[] = [];
  const notes: string[] = [];
  const waited: number[] = [];
  const deps: WallVoiceDeps = {
    where,
    send: async (wav) => {
      sent.push(wav);
      return answers.length > 1 ? (answers.shift() as ClipSent) : answers[0];
    },
    guest: () => guest,
    server: () => server,
    stop: async () => void stops.push(sent.length),
    note: (line) => notes.push(line),
    lagMs: 500,
    wait: async (ms) => void waited.push(ms),
  };
  return { wall: speakingOnWall(speaker, deps), speaker, played, sent, notes, waited, stops };
}

const second = new Uint8Array(rate * 2).fill(7);

test("on the wall, a sentence goes to the hub as one WAV, the server plays nothing, and he waits as long as it plays and a little more", async () => {
  const { wall, played, sent, waited, notes } = onWall("wall");
  await playSound(second, wall.device, rate, wall.startPlayer, new AbortController().signal);
  assert.equal(played.length, 0, "the server's speaker stays quiet");
  assert.equal(sent.length, 1);
  const wav = Buffer.from(sent[0]);
  assert.deepEqual([wav.toString("latin1", 0, 4), wav.toString("latin1", 8, 12), wav.readUInt16LE(22), wav.readUInt32LE(24), wav.readUInt16LE(34), wav.readUInt32LE(40), wav.length], ["RIFF", "WAVE", 1, rate, 16, rate * 2, 44 + rate * 2]);
  assert.deepEqual(waited, [1500]);
  assert.deepEqual(notes, []);
});

test("a sentence written in pieces goes as one clip", async () => {
  const { wall, sent } = onWall("wall");
  const player = wall.startPlayer({ device: wall.device, rate });
  await player.write(second.subarray(0, 1000));
  await player.write(second.subarray(1000, 3000));
  await player.finish();
  assert.equal(sent[0].length, 44 + 3000);
});

test("in guest mode he speaks on the server as today, and nothing goes to the hub", async () => {
  const { wall, played, sent } = onWall("wall", ["sent"], true);
  await playSound(second, wall.device, rate, wall.startPlayer, new AbortController().signal);
  assert.equal(sent.length, 0);
  assert.equal(played.length, 1);
  assert.equal(played[0].writes[0].length, second.length);
});

test("when the hub won't take it, he says it on the server instead, notes why once, and notes when it's back", async () => {
  const { wall, played, sent, notes, waited } = onWall("wall", ["off", "off", "guest", "sent", "sent"]);
  for (let turn = 0; turn < 5; turn++) await playSound(second, wall.device, rate, wall.startPlayer, new AbortController().signal);
  assert.equal(sent.length, 5);
  assert.equal(played.length, 3, "the three refused sentences played on the server");
  assert.ok(played.every((one) => one.finished && one.writes[0].length === second.length));
  assert.deepEqual(notes, [wallVoiceNote("off", "wall"), wallVoiceNote("guest", "wall"), wallVoiceBackNote]);
  assert.deepEqual(waited, [1500, 1500]);
});

test("a hub that can't be reached counts as refused, and a sentence too long for one clip plays on the server", async () => {
  const { speaker, played } = fakeSpeaker();
  const notes: string[] = [];
  const wall = speakingOnWall(speaker, { where: "wall", send: async () => Promise.reject(new Error("connection refused")), guest: () => false, note: (line) => notes.push(line), wait: async () => {} });
  await playSound(second, wall.device, rate, wall.startPlayer, new AbortController().signal);
  assert.equal(played.length, 1);
  assert.deepEqual(notes, [wallVoiceNote({ refused: 0 }, "wall")]);
  const long = onWall("wall");
  await playSound(new Uint8Array(rate * 2 * mostClipSeconds + 2), long.wall.device, rate, long.wall.startPlayer, new AbortController().signal);
  assert.deepEqual([long.sent.length, long.played.length], [0, 1]);
  assert.match(long.notes[0], /longer than 40 seconds/);
});

test("with both, the server plays it as it comes and the same sound goes to the wall", async () => {
  const { wall, played, sent, waited, notes } = onWall("both", ["off"]);
  await playSound(second, wall.device, rate, wall.startPlayer, new AbortController().signal);
  assert.equal(played.length, 1);
  assert.deepEqual([played[0].writes[0].length, played[0].finished], [second.length, true]);
  assert.equal(sent[0].length, 44 + second.length);
  assert.deepEqual(waited, [], "the server's own playing sets the pace");
  assert.deepEqual(notes, [wallVoiceNote("off", "both")]);
  assert.match(notes[0], /only the server played him/);
});

test("stopping him while the wall plays ends his wait and his player", async () => {
  const { speaker } = fakeSpeaker();
  const wall = speakingOnWall(speaker, { where: "wall", send: async () => "sent", guest: () => false, lagMs: 0 });
  const stop = new AbortController();
  const playing = playSound(new Uint8Array(rate * 2 * 30), wall.device, rate, wall.startPlayer, stop.signal);
  await new Promise((resolve) => setTimeout(resolve, 20));
  const began = Date.now();
  stop.abort();
  await assert.rejects(playing);
  assert.ok(Date.now() - began < 1000);
});

test("his clips go to POST /wall/voice with his token as audio/wav, and the hub's answers are read", async () => {
  const seen: { url?: string; auth?: string; type?: string; bytes: number }[] = [];
  const statuses = [200, 409, 404, 500];
  const server = createServer((request, response) => {
    let bytes = 0;
    request.on("data", (chunk: Buffer) => (bytes += chunk.length));
    request.on("end", () => {
      seen.push({ url: request.url, auth: request.headers.authorization, type: request.headers["content-type"], bytes });
      response.writeHead(statuses.shift() ?? 500, { "content-type": "application/json" }).end("{}");
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const send = hubClips("hub-token", `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
    const wav = new Uint8Array(144);
    const answers = [];
    for (let turn = 0; turn < 4; turn++) answers.push(await send(wav, new AbortController().signal));
    assert.deepEqual(answers, ["sent", "guest", "off", { refused: 500 }]);
    assert.deepEqual(seen[0], { url: "/wall/voice", auth: "Bearer hub-token", type: "audio/wav", bytes: 144 });
  } finally {
    server.close();
  }
});

test("with no wall listening the hub refuses, and he says it on the server instead, noting why once", async () => {
  const { wall, played, sent, notes } = onWall("wall", ["no wall", "no wall", "sent"]);
  for (let turn = 0; turn < 3; turn++) await playSound(second, wall.device, rate, wall.startPlayer, new AbortController().signal);
  assert.equal(sent.length, 3);
  assert.equal(played.length, 2, "both refused sentences played on the server, so he's never silent");
  assert.deepEqual(notes, [wallVoiceNote("no wall", "wall"), wallVoiceBackNote]);
  assert.match(notes[0], /no wall is listening/);
});

test("while the morning's wake-up keeps his sound on the server, nothing goes to the hub, so its volume ramp is heard", async () => {
  const { wall, played, sent } = onWall("wall", ["sent"], false, true);
  await playSound(second, wall.device, rate, wall.startPlayer, new AbortController().signal);
  assert.deepEqual([sent.length, played.length], [0, 1]);
  const levels: (number | null)[] = [];
  const kept: boolean[] = [];
  const { speaker } = fakeSpeaker();
  const morning = morningWiring({ token: "t", signal: AbortSignal.abort(), speaker, volume: 60, setVolume: async (level) => void levels.push(level), onServer: (on) => kept.push(on), url: "http://127.0.0.1:9" });
  await morning.loud(40);
  await morning.loud(null);
  assert.deepEqual([levels, kept], [[40, 60], [true, false]], "the ramp holds his sound on the server, and letting go of it lets go");
  const jarvis = readFileSync(new URL("../src/jarvis.ts", import.meta.url), "utf8");
  assert.match(jarvis, /server: \(\) => morningLoud/);
  assert.match(jarvis, /morningWiring\(\{ token: config\.hubToken, signal: closing\.signal, speaker, volume/, "the wake-up sound is given the server's own speaker, never the wall's");
  assert.match(jarvis, /onServer: \(on\) => \(morningLoud = on\)/);
});

test("stopping him after a clip went to the wall tells the hub to stop it there, and a player that sent nothing doesn't", async () => {
  const { speaker } = fakeSpeaker();
  const stops: string[] = [];
  const wall = speakingOnWall(speaker, { where: "wall", send: async () => "sent", stop: async () => void stops.push("stop"), guest: () => false, lagMs: 0 });
  const stop = new AbortController();
  const playing = playSound(new Uint8Array(rate * 2 * 30), wall.device, rate, wall.startPlayer, stop.signal);
  await new Promise((resolve) => setTimeout(resolve, 20));
  stop.abort();
  await assert.rejects(playing);
  assert.deepEqual(stops, ["stop"]);
  wall.startPlayer({ device: wall.device, rate }).stop();
  assert.deepEqual(stops, ["stop"]);
  const both = onWall("both");
  const player = both.wall.startPlayer({ device: both.wall.device, rate });
  await player.write(second);
  await player.finish();
  player.stop();
  assert.deepEqual(both.stops, [1], "with both, the wall's copy stops too");
});

test("his clips and his stop go to the hub with his token, and the hub's 409s are told apart by what they say", async () => {
  const seen: { method?: string; url?: string; auth?: string }[] = [];
  const answers: [number, string][] = [
    [409, '{"error":"No wall is listening for his voice just now, so Jarvis speaks on the server"}'],
    [409, '{"error":"The hub is in guest mode, so Jarvis speaks on the server, not the wall"}'],
    [409, "not json"],
    [200, '{"seq":4}'],
  ];
  const server = createServer((request, response) => {
    request.resume();
    request.on("end", () => {
      seen.push({ method: request.method, url: request.url, auth: request.headers.authorization });
      const [status, body] = answers.shift() ?? [500, "{}"];
      response.writeHead(status, { "content-type": "application/json" }).end(body);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const send = hubClips("hub-token", url);
    const got = [];
    for (let turn = 0; turn < 3; turn++) got.push(await send(new Uint8Array(144), new AbortController().signal));
    assert.deepEqual(got, ["no wall", "guest", "guest"]);
    await hubStops("hub-token", url)();
    assert.deepEqual(seen[3], { method: "POST", url: "/wall/voice/stop", auth: "Bearer hub-token" });
  } finally {
    server.close();
  }
});

test("JARVIS_SPEAKS_ON is server unless set, needs his voice and the hub's tools, and is told to the hub only when it isn't server", () => {
  const ready = { ...base, JARVIS_HUB_TOOLS: "on", API_TOKEN: "a-token", JARVIS_VOICE: "kokoro" };
  for (const value of [undefined, "", "server", " server "]) assert.equal(readConfig({ ...ready, JARVIS_SPEAKS_ON: value }).speaksOn, undefined, JSON.stringify(value));
  assert.equal(readConfig({ ...ready, JARVIS_SPEAKS_ON: " wall " }).speaksOn, "wall");
  assert.equal(readConfig({ ...ready, JARVIS_SPEAKS_ON: "both" }).speaksOn, "both");
  for (const value of ["on", "Wall", "projector"]) assert.throws(() => readConfig({ ...ready, JARVIS_SPEAKS_ON: value }), { message: `JARVIS_SPEAKS_ON must be server, wall or both, not "${value}"` });
  assert.throws(() => readConfig({ ...ready, JARVIS_VOICE: "off", JARVIS_SPEAKS_ON: "wall" }), /his voice is off/);
  assert.throws(() => readConfig({ ...ready, JARVIS_HUB_TOOLS: "off", JARVIS_SPEAKS_ON: "both" }), /needs JARVIS_HUB_TOOLS=on/);
  assert.equal("JARVIS_SPEAKS_ON" in switchesOf(readConfig(ready)), false);
  assert.equal(switchesOf(readConfig({ ...ready, JARVIS_SPEAKS_ON: "wall" })).JARVIS_SPEAKS_ON, "wall");
  assert.match(wallVoiceLine("wall"), /server's speaker stays quiet/);
  assert.match(wallVoiceLine("both"), /both play him/);
});
