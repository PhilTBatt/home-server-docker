// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { connect } from "node:net";
import { doorHost, doorPort, readMessage, readRecording, writeRecording } from "./hands-door.js";
import { createHandEngine } from "./hands-engine.js";
import { readHandFrame } from "./hands-format.js";
import { acceptKey, clientFrames, hubOrigin, readArgs, rounded, sampleMoves, sampleSeed, serverFrame, simFrames, simMoves, startSensor, textFrame, upgradeRefusal } from "./hands-replay.mjs";
import { createSignals } from "./hands-send.js";

const read = (/** @type {string} */ name) => readFileSync(new URL(name, import.meta.url), "utf8");

/**
 * @param {number} opcode
 * @param {Buffer} payload
 * @returns {Buffer}
 */
function masked(opcode, payload) {
  const mask = randomBytes(4);
  const head = payload.length < 126 ? Buffer.from([0x80 | opcode, 0x80 | payload.length]) : Buffer.from([0x80 | opcode, 0x80 | 126, payload.length >> 8, payload.length & 255]);
  return Buffer.concat([head, mask, Buffer.from(payload.map((byte, at) => byte ^ mask[at % 4]))]);
}

/**
 * @param {import("./hands-format.js").HandFrame[]} frames
 * @returns {string[]}
 */
function seen(frames) {
  const engine = createHandEngine();
  const signals = createSignals();
  /** @type {string[]} */
  const kinds = [];
  for (const frame of frames) {
    for (const signal of signals.take(engine.push(frame), frame.t)) if (signal.kind !== "aim" && kinds[kinds.length - 1] !== signal.kind) kinds.push(signal.kind);
  }
  return kinds;
}

/**
 * @param {number} port
 * @param {string | null} origin
 * @param {number} count
 * @returns {Promise<string[]>}
 */
function listen(port, origin, count) {
  return new Promise((done, fail) => {
    /** @type {string[]} */
    const got = [];
    const socket = new WebSocket(`ws://${doorHost}:${port}`, /** @type {never} */ (origin === null ? {} : { headers: { Origin: origin } }));
    const timer = setTimeout(() => fail(new Error("no frames came")), 8000);
    socket.addEventListener("message", (event) => {
      got.push(/** @type {string} */ (event.data));
      if (got.length < count) return;
      clearTimeout(timer);
      socket.close();
      done(got);
    });
    socket.addEventListener("error", () => {
      clearTimeout(timer);
      fail(new Error("refused"));
    });
  });
}

test("the handshake answers a browser's key the way the WebSocket rules say", () => {
  assert.equal(acceptKey("dGhlIHNhbXBsZSBub25jZQ=="), "s3pPLMBiTxaQ9kYGzzhZRbK+xOo=");
});

test("the server's frames are whole, unmasked text of any length", () => {
  assert.deepEqual([...textFrame("Hi")], [0x81, 2, 0x48, 0x69]);
  const middling = textFrame("x".repeat(300));
  assert.deepEqual([...middling.subarray(0, 4)], [0x81, 126, 1, 44]);
  assert.equal(middling.length, 304);
  const big = textFrame("x".repeat(70_000));
  assert.deepEqual([...big.subarray(0, 10)], [0x81, 127, 0, 0, 0, 0, 0, 1, 0x11, 0x70]);
  assert.equal(big.length, 70_010);
  assert.deepEqual([...serverFrame(10, Buffer.from("ab"))], [0x8a, 2, 0x61, 0x62], "a pong");
  assert.deepEqual([...serverFrame(8, Buffer.alloc(0))], [0x88, 0], "a close");
});

test("a browser's frames are unmasked as they arrive, in pieces or together, and one that isn't masked or is huge ends the connection", () => {
  const ping = masked(9, Buffer.from("hello"));
  const close = masked(8, Buffer.from([3, 232]));
  const both = clientFrames(Buffer.concat([ping, close]));
  assert.deepEqual(both.frames.map((one) => [one.opcode, one.payload.toString("latin1")]), [[9, "hello"], [8, "\u0003è"]]);
  assert.equal(both.rest.length, 0);
  assert.equal(both.wrong, false);
  const half = clientFrames(ping.subarray(0, 5));
  assert.deepEqual([half.frames.length, half.rest.length, half.wrong], [0, 5, false], "half a frame waits for the rest");
  assert.equal(clientFrames(Buffer.concat([half.rest, ping.subarray(5)])).frames[0].payload.toString(), "hello");
  assert.equal(clientFrames(masked(1, Buffer.alloc(200, 65))).frames[0].payload.length, 200);
  assert.equal(clientFrames(Buffer.from([0x81, 2, 0x48, 0x69])).wrong, true, "a browser always masks");
  assert.equal(clientFrames(Buffer.from([0x81, 0xff, 0, 0, 0, 0, 0, 1, 0, 0])).wrong, true);
});

test("only a GET that upgrades to a WebSocket from the hub's own page is let in", () => {
  const good = { method: "GET", headers: { upgrade: "websocket", "sec-websocket-version": "13", "sec-websocket-key": "dGhlIHNhbXBsZSBub25jZQ==", origin: "https://hub.home" } };
  assert.equal(upgradeRefusal(good, hubOrigin), "");
  assert.equal(hubOrigin, "https://hub.home");
  assert.equal(upgradeRefusal({ ...good, headers: { ...good.headers, upgrade: "WebSocket" } }, hubOrigin), "");
  assert.equal(upgradeRefusal({ ...good, method: "POST" }, hubOrigin), "Only a GET can open the socket.");
  assert.equal(upgradeRefusal({ ...good, headers: { ...good.headers, upgrade: "h2c" } }, hubOrigin), "Only a WebSocket is answered here.");
  assert.equal(upgradeRefusal({ ...good, headers: { ...good.headers, "sec-websocket-version": "8" } }, hubOrigin), "Only WebSocket version 13 is answered.");
  assert.equal(upgradeRefusal({ ...good, headers: { ...good.headers, "sec-websocket-key": "short" } }, hubOrigin), "The WebSocket key is missing or wrong.");
  for (const origin of ["https://elsewhere.example", "http://hub.home", "https://hub.home.example", "https://hub.home:8443", "null", undefined]) {
    assert.equal(upgradeRefusal({ ...good, headers: { ...good.headers, origin } }, hubOrigin), "Only a page from https://hub.home may connect.", String(origin));
  }
  assert.equal(upgradeRefusal({ ...good, headers: { ...good.headers, origin: "http://127.0.0.1:18491" } }, "http://127.0.0.1:18491"), "", "the --origin name is the one let in instead");
  assert.equal(upgradeRefusal(good, "http://127.0.0.1:18491"), "Only a page from http://127.0.0.1:18491 may connect.");
});

test("the stand-in sensor serves hand frames to the hub's page over a real socket, at their recorded timing, on this computer's clock", async () => {
  const frames = simFrames(sampleMoves, sampleSeed);
  const sensor = await startSensor({ frames, port: 0, origin: "https://hub.home" });
  try {
    const began = Date.now();
    const got = await listen(sensor.port, "https://hub.home", 12);
    const took = Date.now() - began;
    const read = got.map((text) => readMessage(text));
    for (const one of read) assert.ok(!("refused" in one), JSON.stringify(one).slice(0, 120));
    const sent = /** @type {import("./hands-format.js").HandFrame[]} */ (read);
    for (const one of sent) assert.ok(!("refused" in readHandFrame(one)));
    for (let at = 1; at < sent.length; at += 1) assert.ok(sent[at].t > sent[at - 1].t, "times rise");
    assert.ok(Math.abs(sent[0].t - began) < 2000, "stamped with this computer's clock, so the page can show how late each is");
    const span = sent[11].t - sent[0].t;
    assert.ok(Math.abs(span - (frames[11].t - frames[0].t)) < 1, `eleven frames apart as recorded (${span} ms)`);
    assert.ok(took >= span - 5 && took < span + 3000, `sent as time passes, not all at once (${took} ms)`);
    assert.ok(got.every((text) => text.length < 3072));
    assert.equal(sensor.connected(), 1);
    await assert.rejects(listen(sensor.port, "https://elsewhere.example", 1), /refused/, "another site's page is turned away");
    await assert.rejects(listen(sensor.port, null, 1), /refused/, "and so is anything that doesn't say which page it is");
    assert.equal(sensor.connected(), 1);
    const plain = await fetch(`http://${doorHost}:${sensor.port}/`);
    assert.equal(plain.status, 426);
    assert.match(await plain.text(), /stand-in hand sensor/);
  } finally {
    await sensor.close();
  }
});

test("it answers a ping with a pong and a close with a close", async () => {
  const sensor = await startSensor({ frames: simFrames(sampleMoves, sampleSeed), port: 0 });
  try {
    const heard = await new Promise((done, fail) => {
      const socket = connect(sensor.port, doorHost);
      let data = Buffer.alloc(0);
      let upgraded = false;
      /** @type {number[]} */
      const opcodes = [];
      const timer = setTimeout(() => fail(new Error("no answer")), 5000);
      socket.on("error", fail);
      socket.on("connect", () => socket.write(`GET / HTTP/1.1\r\nHost: ${doorHost}:${sensor.port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\nOrigin: https://hub.home\r\n\r\n`));
      socket.on("data", (chunk) => {
        data = Buffer.concat([data, chunk]);
        if (!upgraded) {
          const end = data.indexOf("\r\n\r\n");
          if (end === -1) return;
          assert.match(data.subarray(0, end).toString(), /^HTTP\/1\.1 101 Switching Protocols\r\n[\s\S]*Sec-WebSocket-Accept: s3pPLMBiTxaQ9kYGzzhZRbK\+xOo=/);
          upgraded = true;
          data = data.subarray(end + 4);
          socket.write(masked(9, Buffer.from("are you there")));
        }
        while (data.length >= 2) {
          const size = data[1] === 126 ? data.readUInt16BE(2) : data[1];
          const head = data[1] === 126 ? 4 : 2;
          if (data.length < head + size) break;
          assert.equal(data[1] & 0x80, 0, "the server never masks");
          const opcode = data[0] & 0x0f;
          if (opcode === 10) {
            assert.equal(data.subarray(head, head + size).toString(), "are you there");
            opcodes.push(10);
            socket.write(masked(8, Buffer.from([3, 232])));
          } else if (opcode === 8) {
            opcodes.push(8);
            clearTimeout(timer);
            socket.destroy();
            done(opcodes);
          }
          data = data.subarray(head + size);
        }
      });
    });
    assert.deepEqual(heard, [10, 8]);
  } finally {
    await sensor.close();
  }
});

test("it listens on this computer only, never on the network, and logs counts and nothing about the hands", () => {
  const source = read("./hands-replay.mjs");
  assert.match(source, /server\.listen\(ask\.port \?\? doorPort, doorHost, \(\) => \{/);
  assert.equal(doorHost, "127.0.0.1");
  assert.equal(doorPort, 8787);
  assert.doesNotMatch(source, /0\.0\.0\.0|"::"|localhost/);
  assert.equal(source.split(".listen(").length, 2);
  assert.deepEqual([...source.matchAll(/from "([^"]+)"/g)].map(([, name]) => name), ["node:crypto", "node:fs", "node:http", "node:url", "./hands-door.js", "./hands-sim.js"], "plain Node and the hub's own two files: no packages");
  assert.deepEqual(source.split("\n").filter((line) => /^\s*\/\/(?! @ts-check)|\/\*(?!\*)/.test(line)), [], "no comments");
  for (const [, said] of source.matchAll(/(?:say|console\.log|console\.error)\(([^;]*)\);/g)) assert.doesNotMatch(said, /points|frame\.|JSON/, said);
});

test("its arguments are a recording or --sim, with a port, an origin and a frame rate if wanted", () => {
  assert.deepEqual(readArgs(["recording.txt"]), { file: "recording.txt", sim: false, print: false, port: 8787, origin: "https://hub.home", fps: 0 });
  assert.deepEqual(readArgs(["--sim", "--port", "9000", "--origin", "http://127.0.0.1:18491", "--fps", "7"]), { file: "", sim: true, print: false, port: 9000, origin: "http://127.0.0.1:18491", fps: 7 });
  assert.deepEqual(readArgs(["--sim", "--print"]), { file: "", sim: true, print: true, port: 8787, origin: "https://hub.home", fps: 0 });
  for (const wrong of [[], ["a.txt", "--sim"], ["a.txt", "b.txt"], ["--sim", "--port", "x"], ["--sim", "--port", "70000"], ["--sim", "--fps", "0"], ["--sim", "--fps", "500"], ["--sim", "--origin", "hub.home"], ["--sim", "--origin", "https://hub.home/path"], ["--sim", "--host", "0.0.0.0"], ["a.txt", "--print"]]) {
    assert.ok("wrong" in readArgs(wrong), wrong.join(" "));
  }
});

test("the built-in session wakes, taps, grabs and throws, flicks the orbit round, pulls two hands apart and back, and goes back to sleep", () => {
  const frames = simFrames();
  assert.deepEqual([...simMoves], ["aim", "tap", "grab-throw", "flick", "stretch-apart"]);
  for (const frame of frames) assert.ok(!("refused" in readHandFrame(rounded(frame))));
  assert.deepEqual(seen(frames), ["tap", "grab", "let-go", "spin", "stretch", "stretch-end", "rest"]);
  const engine = createHandEngine();
  const events = frames.flatMap((frame) => engine.push(frame));
  const zooms = events.flatMap((one) => (one.kind === "stretch" ? [one.zoom] : []));
  assert.ok(Math.max(...zooms) > 1.4, `the stretch pulls apart far enough to open the server in 3D: ${Math.max(...zooms)}`);
  assert.ok(Math.abs(zooms[zooms.length - 1] - 1) < 0.15, "and comes back together");
  assert.equal(events.filter((one) => one.kind === "wake").length, 1);
  assert.equal(events.filter((one) => one.kind === "sleep").length, 1);
  const thrown = events.find((one) => one.kind === "let-go");
  assert.ok(thrown !== undefined && thrown.kind === "let-go" && Math.hypot(thrown.vx, thrown.vy) > 2, "the let-go is a throw");
  assert.ok(Math.max(...frames.map((frame) => JSON.stringify(rounded(frame)).length)) < 3072, "every frame is under 3 KB as sent");
});

test("the sample recording in the repo is a short drawn session anyone can replay, and is exactly what the simulator makes", () => {
  const text = read("./hands-sample.txt");
  assert.equal(text, writeRecording(simFrames(sampleMoves, sampleSeed)), "made with: node hub/hands-replay.mjs --sim --print, for the sample's two moves");
  assert.ok(text.length < 40_000, `${text.length} bytes`);
  const recording = readRecording(text);
  assert.ok(!("refused" in recording));
  const seconds = (recording.frames[recording.frames.length - 1].t - recording.frames[0].t) / 1000;
  assert.ok(seconds > 5 && seconds < 15, `${seconds} seconds`);
  assert.deepEqual(seen(recording.frames), ["tap", "grab", "let-go", "rest"]);
});

test("a page that's turned away and drops its line doesn't stop the sensor for the one that's connected", async () => {
  /** @type {unknown[]} */
  const thrown = [];
  const note = (/** @type {unknown} */ error) => void thrown.push(error);
  const others = process.listeners("uncaughtException");
  process.removeAllListeners("uncaughtException");
  process.on("uncaughtException", note);
  const sensor = await startSensor({ frames: simFrames(sampleMoves, sampleSeed), port: 0 });
  try {
    await new Promise((done, fail) => {
      const socket = connect(sensor.port, doorHost);
      socket.on("error", fail);
      socket.on("connect", () => socket.write(`GET / HTTP/1.1\r\nHost: ${doorHost}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nOrigin: https://elsewhere.example\r\n\r\n`));
      socket.on("data", () => socket.resetAndDestroy());
      socket.on("close", done);
    });
    await new Promise((done) => setTimeout(done, 200));
    assert.deepEqual(thrown, []);
  } finally {
    process.off("uncaughtException", note);
    for (const one of others) process.on("uncaughtException", one);
    await sensor.close();
  }
});
