// @ts-check

import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";
import { createReplay, doorHost, doorPort, recordingMostBytes, readRecording, writeRecording } from "./hands-door.js";
import { makeRecording } from "./hands-sim.js";

/**
 * @typedef {import("./hands-format.js").HandFrame} HandFrame
 * @typedef {{ opcode: number, payload: Buffer }} SocketFrame
 * @typedef {{ frames: HandFrame[], port?: number, origin?: string, fps?: number, say?: (line: string) => void }} SensorAsk
 * @typedef {{ port: number, sent: () => number, connected: () => number, close: () => Promise<void> }} Sensor
 * @typedef {{ file: string, sim: boolean, print: boolean, port: number, origin: string, fps: number } | { wrong: string }} Asked
 */

export const hubOrigin = "https://hub.home";
export const socketGuid = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
export const simMoves = Object.freeze(["aim", "tap", "grab-throw", "flick", "stretch-apart"]);
export const simSeed = 7;
export const sampleMoves = Object.freeze(["tap", "grab-throw"]);
export const sampleSeed = 10;
export const tickMs = 4;
export const clientsMost = 4;
export const waitingMost = 1_000_000;
export const incomingMost = 65_536;
export const places = 100_000;
export const usage = "node hub/hands-replay.mjs recording.txt [--port 8787] [--origin https://hub.home] [--fps N]\nnode hub/hands-replay.mjs --sim [--port 8787] [--origin https://hub.home] [--fps N]\nnode hub/hands-replay.mjs --sim --print > recording.txt";

/**
 * @param {readonly string[]} [moves]
 * @param {number} [seed]
 * @returns {HandFrame[]}
 */
export function simFrames(moves = simMoves, seed = simSeed) {
  return makeRecording({ seed, kind: "deliberate", moves: [...moves], clean: true, fps: 30, handed: "right", odd: false, edge: false }).frames;
}

/**
 * @param {HandFrame} frame
 * @returns {HandFrame}
 */
export function rounded(frame) {
  return { ...frame, hands: frame.hands.map((hand) => ({ side: hand.side, sure: Math.round(hand.sure * 1000) / 1000, points: hand.points.map(([x, y, z]) => /** @type {[number, number, number]} */ ([Math.round(x * places) / places, Math.round(y * places) / places, Math.round(z * places) / places])) })) };
}

/**
 * @param {string} key
 * @returns {string}
 */
export function acceptKey(key) {
  return createHash("sha1").update(key + socketGuid).digest("base64");
}

/**
 * @param {number} opcode
 * @param {Buffer} payload
 * @returns {Buffer}
 */
export function serverFrame(opcode, payload) {
  const size = payload.length;
  /** @type {Buffer} */
  let head;
  if (size < 126) head = Buffer.from([0x80 | opcode, size]);
  else if (size < 65_536) {
    head = Buffer.alloc(4);
    head[0] = 0x80 | opcode;
    head[1] = 126;
    head.writeUInt16BE(size, 2);
  } else {
    head = Buffer.alloc(10);
    head[0] = 0x80 | opcode;
    head[1] = 127;
    head.writeBigUInt64BE(BigInt(size), 2);
  }
  return Buffer.concat([head, payload]);
}

/**
 * @param {string} text
 * @returns {Buffer}
 */
export function textFrame(text) {
  return serverFrame(1, Buffer.from(text, "utf8"));
}

/**
 * @param {Buffer} buffer
 * @returns {{ frames: SocketFrame[], rest: Buffer, wrong: boolean }}
 */
export function clientFrames(buffer) {
  /** @type {SocketFrame[]} */
  const frames = [];
  let at = 0;
  while (buffer.length - at >= 2) {
    const opcode = buffer[at] & 0x0f;
    const masked = (buffer[at + 1] & 0x80) !== 0;
    let size = buffer[at + 1] & 0x7f;
    let head = 2;
    if (size === 126) {
      if (buffer.length - at < 4) break;
      size = buffer.readUInt16BE(at + 2);
      head = 4;
    } else if (size === 127) return { frames, rest: Buffer.alloc(0), wrong: true };
    if (!masked || size > incomingMost) return { frames, rest: Buffer.alloc(0), wrong: true };
    if (buffer.length - at < head + 4 + size) break;
    const mask = buffer.subarray(at + head, at + head + 4);
    const payload = Buffer.alloc(size);
    for (let index = 0; index < size; index += 1) payload[index] = buffer[at + head + 4 + index] ^ mask[index % 4];
    frames.push({ opcode, payload });
    at += head + 4 + size;
  }
  return { frames, rest: buffer.subarray(at), wrong: false };
}

/**
 * @param {{ method?: string, headers: Record<string, string | string[] | undefined> }} request
 * @param {string} origin
 * @returns {string}
 */
export function upgradeRefusal(request, origin) {
  const header = (/** @type {string} */ name) => {
    const value = request.headers[name];
    return typeof value === "string" ? value : "";
  };
  if (request.method !== "GET") return "Only a GET can open the socket.";
  if (header("upgrade").toLowerCase() !== "websocket") return "Only a WebSocket is answered here.";
  if (header("sec-websocket-version") !== "13") return "Only WebSocket version 13 is answered.";
  if (!/^[A-Za-z0-9+/]{22}==$/.test(header("sec-websocket-key"))) return "The WebSocket key is missing or wrong.";
  if (header("origin") !== origin) return `Only a page from ${origin} may connect.`;
  return "";
}

/**
 * @param {SensorAsk} ask
 * @returns {Promise<Sensor>}
 */
export function startSensor(ask) {
  const origin = ask.origin ?? hubOrigin;
  const say = ask.say ?? (() => undefined);
  let sent = 0;
  let connected = 0;
  /** @type {Set<import("node:stream").Duplex>} */
  const sockets = new Set();
  /** @type {Set<ReturnType<typeof setInterval>>} */
  const timers = new Set();
  const server = createServer((request, response) => {
    response.writeHead(426, { "Content-Type": "text/plain; charset=utf-8", Upgrade: "websocket" });
    response.end("This is a stand-in hand sensor. The hub's hand page connects to it with a WebSocket.\n");
  });
  server.on("upgrade", (request, socket) => {
    const refusal = sockets.size >= clientsMost ? "Too many pages are connected already." : upgradeRefusal(request, origin);
    if (refusal !== "") {
      say(`Turned a connection away: ${refusal}`);
      socket.on("error", () => socket.destroy());
      socket.end(`HTTP/1.1 403 Forbidden\r\nContent-Type: text/plain; charset=utf-8\r\nConnection: close\r\n\r\n${refusal}\n`);
      return;
    }
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${acceptKey(String(request.headers["sec-websocket-key"]))}\r\n\r\n`);
    sockets.add(socket);
    connected += 1;
    say("The hand page connected.");
    const replay = createReplay(ask.frames, { perSecond: ask.fps });
    let pending = Buffer.alloc(0);
    const timer = setInterval(() => {
      if (socket.writableLength > waitingMost) return socket.destroy();
      for (const frame of replay.due(Date.now())) {
        socket.write(textFrame(JSON.stringify(rounded(frame))));
        sent += 1;
      }
    }, tickMs);
    timers.add(timer);
    const done = () => {
      if (!sockets.delete(socket)) return;
      clearInterval(timer);
      timers.delete(timer);
      say("The hand page went away.");
    };
    socket.on("data", (chunk) => {
      const read = clientFrames(Buffer.concat([pending, chunk]));
      pending = Buffer.from(read.rest);
      for (const frame of read.frames) {
        if (frame.opcode === 9) socket.write(serverFrame(10, frame.payload));
        else if (frame.opcode === 8) {
          socket.end(serverFrame(8, frame.payload.subarray(0, 2)));
          done();
        }
      }
      if (read.wrong || pending.length > incomingMost) socket.destroy();
    });
    socket.on("close", done);
    socket.on("error", done);
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(ask.port ?? doorPort, doorHost, () => {
      const address = server.address();
      resolve({
        port: typeof address === "object" && address !== null ? address.port : 0,
        sent: () => sent,
        connected: () => connected,
        close: () =>
          new Promise((closed) => {
            for (const timer of timers) clearInterval(timer);
            for (const socket of sockets) socket.destroy();
            server.close(() => closed(undefined));
          }),
      });
    });
  });
}

/**
 * @param {string[]} args
 * @returns {Asked}
 */
export function readArgs(args) {
  /** @type {{ file: string, sim: boolean, print: boolean, port: number, origin: string, fps: number }} */
  const asked = { file: "", sim: false, print: false, port: doorPort, origin: hubOrigin, fps: 0 };
  for (let at = 0; at < args.length; at += 1) {
    const arg = args[at];
    if (arg === "--sim") asked.sim = true;
    else if (arg === "--print") asked.print = true;
    else if (arg === "--port" || arg === "--fps") {
      const value = Number(args[at + 1]);
      at += 1;
      if (arg === "--port" && !(Number.isInteger(value) && value >= 0 && value <= 65_535)) return { wrong: "--port needs a number from 0 to 65535." };
      if (arg === "--fps" && !(value >= 1 && value <= 120)) return { wrong: "--fps needs a number from 1 to 120." };
      if (arg === "--port") asked.port = value;
      else asked.fps = value;
    } else if (arg === "--origin") {
      const value = args[at + 1] ?? "";
      at += 1;
      if (!/^https?:\/\/[a-z0-9.-]+(:\d+)?$/.test(value)) return { wrong: "--origin needs an address like https://hub.home, with no path." };
      asked.origin = value;
    } else if (arg.startsWith("--")) return { wrong: `There's no ${arg}.` };
    else if (asked.file === "") asked.file = arg;
    else return { wrong: "One recording file at a time." };
  }
  if (asked.sim === (asked.file !== "")) return { wrong: "Give a recording file, or --sim for the built-in session: one or the other." };
  if (asked.print && !asked.sim) return { wrong: "--print goes with --sim." };
  return asked;
}

/**
 * @param {string[]} args
 * @returns {Promise<number>}
 */
export async function main(args) {
  const asked = readArgs(args);
  if ("wrong" in asked) {
    console.error(`${asked.wrong}\n\n${usage}`);
    return 2;
  }
  /** @type {HandFrame[]} */
  let frames;
  if (asked.sim) frames = simFrames();
  else {
    try {
      if (statSync(asked.file).size > recordingMostBytes) throw new Error("too big");
      const read = readRecording(readFileSync(asked.file, "utf8"));
      if ("refused" in read) {
        console.error(read.refused);
        return 1;
      }
      frames = read.frames;
    } catch {
      console.error(`Couldn't read ${asked.file} as a hand recording.`);
      return 1;
    }
  }
  if (asked.print) {
    process.stdout.write(writeRecording(frames));
    return 0;
  }
  try {
    const sensor = await startSensor({ frames, port: asked.port, origin: asked.origin, fps: asked.fps === 0 ? undefined : asked.fps, say: (line) => console.log(line) });
    const seconds = Math.round((frames[frames.length - 1].t - frames[0].t) / 100) / 10;
    console.log(`Replaying ${frames.length} hand frames (${seconds} seconds, over and over) at ws://${doorHost}:${sensor.port} for the hand page at ${asked.origin}.`);
    console.log("This is a stand-in sensor: drawn hands, not a camera. Ctrl+C stops it.");
  } catch {
    console.error(`Couldn't listen on ${doorHost}:${asked.port}. Is another sensor program already running?`);
    return 1;
  }
  return -1;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const code = await main(process.argv.slice(2));
  if (code >= 0) process.exitCode = code;
}
