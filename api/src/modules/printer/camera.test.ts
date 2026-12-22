import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import net from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import tls from "node:tls";
import { cameraPort, createFrameReader, frameEmpty, frameHeader, frameTooBig, headerBytes, isJpeg, loginBytes, loginPacket, mostFrameBytes, notJpeg, readLogin } from "./camera.js";
import { cameraPin, cameraUser, createCamera, firstFrameMs, frameQuietMs, offWaitMs, openCameraWith, watchMs, type Camera } from "./camera-link.js";
import { makeCertificate } from "./cert.js";
import { cameraPicture, cameraPictures } from "./fixtures.js";
import type { WireEvents } from "./mqtt.js";
import { readPrinterSettings } from "./settings.js";
import { createStandIn, type StandIn } from "./stand-in.js";
import { rigCode, rigEnv, settled } from "./test-rig.js";
import { certificateChanged, createPin, notTrustedYet, pinNotSaved } from "./tls.js";

const settings = readPrinterSettings(rigEnv).settings!;
const recorded = Buffer.concat(cameraPictures.flatMap((_, index) => [frameHeader(cameraPicture(index).length), cameraPicture(index)]));
const pictures = cameraPictures.map((_, index) => cameraPicture(index));

test("the login is 80 bytes: four little-endian numbers, then bblp and the access code each padded with zeros to 32 bytes", () => {
  const packet = loginPacket("bblp", "Zx81Qw7k")!;
  assert.equal(packet.length, loginBytes);
  assert.equal(packet.subarray(0, 16).toString("hex"), "40000000003000000000000000000000");
  assert.equal(packet.subarray(16, 48).toString("hex"), `${Buffer.from("bblp").toString("hex")}${"00".repeat(28)}`);
  assert.equal(packet.subarray(48, 80).toString("hex"), `${Buffer.from("Zx81Qw7k").toString("hex")}${"00".repeat(24)}`);
  assert.deepEqual(readLogin(packet), { user: "bblp", accessCode: "Zx81Qw7k" });
  assert.equal(loginPacket("bblp", "x".repeat(33)), null);
  assert.equal(loginPacket("", "Zx81Qw7k"), null);
  assert.equal(readLogin(packet.subarray(0, 79)), null);
  const wrongKind = Buffer.from(packet);
  wrongKind.writeUInt32LE(0x3001, 4);
  assert.equal(readLogin(wrongKind), null);
  const afterZero = Buffer.from(packet);
  afterZero[30] = 0x41;
  assert.equal(readLogin(afterZero), null, "nothing may follow the padding");
  assert.equal(cameraPort, 6000);
});

test("the stand-in's pictures are real JPEGs, and a frame's 16-byte header starts with its length", () => {
  assert.ok(pictures.length >= 3);
  for (const picture of pictures) assert.ok(isJpeg(picture) && picture.length < 4096);
  assert.equal(frameHeader(761).length, headerBytes);
  assert.equal(frameHeader(761).readUInt32LE(0), 761);
});

test("a recorded stream split in two at every offset gives the same pictures", () => {
  for (let cut = 0; cut <= recorded.length; cut++) {
    const reader = createFrameReader();
    const first = reader.push(recorded.subarray(0, cut));
    const second = reader.push(recorded.subarray(cut));
    assert.deepEqual([first.problem, second.problem], [null, null], `cut at ${cut}`);
    const frames = [...first.frames, ...second.frames];
    assert.equal(frames.length, pictures.length, `cut at ${cut}`);
    for (const [index, frame] of frames.entries()) assert.ok(frame.equals(pictures[index]), `cut at ${cut}`);
    assert.equal(reader.waiting(), 0);
  }
});

test("a byte at a time and in made-up chunkings, the pictures are the same", () => {
  const single = createFrameReader();
  const one: Buffer[] = [];
  for (const byte of recorded) one.push(...single.push(Buffer.from([byte])).frames);
  assert.equal(one.length, pictures.length);
  let seed = 12345;
  const random = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let round = 0; round < 200; round++) {
    const reader = createFrameReader();
    const frames: Buffer[] = [];
    for (let at = 0; at < recorded.length; ) {
      const take = 1 + Math.floor(random() * 300);
      const framed = reader.push(recorded.subarray(at, at + take));
      assert.equal(framed.problem, null);
      frames.push(...framed.frames);
      at += take;
    }
    assert.ok(frames.length === pictures.length && frames.every((frame, index) => frame.equals(pictures[index])));
  }
});

test("a picture over the cap is refused from its length alone, and so is an empty one, something that doesn't start as a JPEG and something that doesn't end as one", () => {
  const big = createFrameReader();
  assert.deepEqual(big.push(frameHeader(mostFrameBytes + 1)), { frames: [], problem: frameTooBig });
  assert.deepEqual(big.push(recorded), { frames: [], problem: frameTooBig }, "a reader that has refused stays refused");
  assert.equal(createFrameReader().push(frameHeader(mostFrameBytes)).problem, null);
  assert.equal(createFrameReader(100).push(frameHeader(101)).problem, frameTooBig);
  assert.equal(createFrameReader().push(frameHeader(0)).problem, frameEmpty);
  assert.equal(createFrameReader().push(Buffer.concat([frameHeader(500), Buffer.from([0x47])])).problem, notJpeg, "the first byte is enough");
  assert.equal(createFrameReader().push(Buffer.concat([frameHeader(500), Buffer.from([0xff, 0xd9])])).problem, notJpeg);
  const cutShort = Buffer.from(pictures[0]);
  cutShort[cutShort.length - 1] = 0;
  assert.equal(createFrameReader().push(Buffer.concat([frameHeader(cutShort.length), cutShort])).problem, notJpeg);
  const good = createFrameReader().push(Buffer.concat([frameHeader(pictures[0].length), pictures[0], frameHeader(4), Buffer.from("junk")]));
  assert.deepEqual([good.frames.length, good.problem], [1, notJpeg], "the good picture before the bad one is still given");
});

type Heard = { data: Buffer[]; closed: number; events: WireEvents };
function listener(): Heard {
  const heard: Heard = { data: [], closed: 0, events: { data: (chunk) => void heard.data.push(Buffer.from(chunk)), closed: () => void (heard.closed += 1) } };
  return heard;
}

test("the stand-in's camera takes the login split at every offset, sends pictures only after it, and hangs up on a wrong code or anything extra", async () => {
  const packet = loginPacket(cameraUser, rigCode)!;
  for (let cut = 0; cut <= packet.length; cut++) {
    const standIn = createStandIn({ serial: "03919ZTESTSERIAL", accessCode: rigCode });
    const heard = listener();
    const wire = standIn.camera(heard.events);
    assert.equal(standIn.cameraFrame(), 0, "nothing before the login");
    wire.write(packet.subarray(0, cut));
    wire.write(packet.subarray(cut));
    assert.equal(standIn.cameraFrame(), 1, `cut at ${cut}`);
    await settled();
    const framed = createFrameReader().push(Buffer.concat(heard.data));
    assert.ok(framed.problem === null && framed.frames.length === 1 && framed.frames[0].equals(pictures[0]));
  }
  const standIn = createStandIn({ serial: "03919ZTESTSERIAL", accessCode: rigCode, chunk: 7 });
  const wrong = listener();
  standIn.camera(wrong.events).write(loginPacket(cameraUser, "Wrong123")!);
  await settled();
  assert.deepEqual([wrong.closed, wrong.data.length, standIn.cameraFrame(), standIn.seen().cameraRefused], [1, 0, 0, 1]);
  const extra = listener();
  standIn.camera(extra.events).write(Buffer.concat([packet, Buffer.from([1])]));
  await settled();
  assert.deepEqual([extra.closed, standIn.cameraWatchers()], [1, 0]);
  const chunked = listener();
  standIn.camera(chunked.events).write(packet);
  standIn.cameraFrame();
  standIn.cameraFrame();
  await settled();
  assert.ok(chunked.data.length > 100, "sent in small pieces");
  assert.equal(createFrameReader().push(Buffer.concat(chunked.data)).frames.length, 2);
  standIn.setVideo(false);
  assert.equal(standIn.cameraFrame(), 0, "with Video off on the printer nothing is sent");
});

type Bench = { camera: Camera; standIn: StandIn; logs: string[]; facts: { now: number; printing: boolean; shut: boolean; fail: string | null; opens: number }; tick(ms?: number): Promise<void> };

function bench(code: string = rigCode, chunk?: number): Bench {
  const standIn = createStandIn({ serial: "03919ZTESTSERIAL", accessCode: code, ...(chunk === undefined ? {} : { chunk }) });
  const facts = { now: Date.parse("2026-12-30T10:00:00.000Z"), printing: false, shut: false, fail: null as string | null, opens: 0 };
  const logs: string[] = [];
  const camera = createCamera({
    settings,
    now: () => facts.now,
    printing: () => facts.printing,
    shut: () => facts.shut,
    random: () => 1,
    log: { info: (fields, message) => void logs.push(`${JSON.stringify(fields)} ${message}`) },
    open: async (events) => {
      facts.opens += 1;
      return facts.fail !== null ? { ok: false, why: facts.fail } : { ok: true, wire: standIn.camera(events) };
    },
  });
  return {
    camera,
    standIn,
    logs,
    facts,
    async tick(ms = 0) {
      facts.now += ms;
      camera.tick();
      await settled();
    },
  };
}

test("nothing is opened until someone looks or a print runs; then one connection, the newest picture only, and it's dropped and forgotten 20 seconds after the last look", async () => {
  const on = bench();
  for (let second = 0; second < 30; second++) await on.tick(1000);
  assert.deepEqual([on.facts.opens, on.camera.view().state, on.camera.latest()], [0, "idle", null]);
  on.camera.watched();
  await on.tick(1000);
  assert.deepEqual([on.facts.opens, on.standIn.cameraWatchers(), on.camera.view().state], [1, 1, "connecting"]);
  on.standIn.cameraFrame();
  on.standIn.cameraFrame();
  await on.tick(1000);
  assert.equal(on.camera.view().state, "live");
  assert.ok(on.camera.latest()?.jpeg.equals(pictures[1]), "only the newest is held");
  for (let second = 0; second < 10; second++) {
    on.standIn.cameraFrame();
    await on.tick(1000);
  }
  assert.deepEqual([on.facts.opens, on.standIn.cameraWatchers()], [1, 1], "still the one connection");
  for (let second = 0; second < watchMs / 1000; second++) {
    on.standIn.cameraFrame();
    await on.tick(1000);
  }
  assert.deepEqual([on.standIn.cameraWatchers(), on.camera.view(), on.camera.latest()], [0, { state: "idle", frameAt: null }, null]);
  on.facts.printing = true;
  await on.tick(1000);
  on.standIn.cameraFrame();
  await on.tick(1000);
  assert.deepEqual([on.facts.opens, on.camera.view().state], [2, "live"], "a print keeps it open with nobody looking");
  for (let second = 0; second < 60; second++) {
    on.standIn.cameraFrame();
    await on.tick(1000);
  }
  assert.equal(on.standIn.cameraWatchers(), 1);
  on.facts.printing = false;
  await on.tick(1000);
  assert.deepEqual([on.standIn.cameraWatchers(), on.camera.latest()], [0, null]);
});

test("locked down, the camera's line is closed at once, its picture forgotten, and nothing is opened however much it's asked for", async () => {
  const on = bench();
  on.facts.printing = true;
  await on.tick(1000);
  on.standIn.cameraFrame();
  await on.tick(1000);
  assert.equal(on.camera.view().state, "live");
  on.facts.shut = true;
  await on.tick(1000);
  assert.deepEqual([on.standIn.cameraWatchers(), on.camera.view(), on.camera.latest()], [0, { state: "shut", frameAt: null }, null]);
  for (let second = 0; second < 120; second++) {
    on.camera.watched();
    await on.tick(1000);
  }
  assert.equal(on.facts.opens, 1);
  on.camera.stop();
  on.facts.shut = false;
  on.camera.watched();
  await on.tick(1000);
  assert.equal(on.facts.opens, 1, "stopped is stopped");
});

test("no picture after the login (Video off, or a wrong code) is called off, and tried again only every half minute or slower", async () => {
  const off = bench();
  off.standIn.setVideo(false);
  off.facts.printing = true;
  await off.tick(1000);
  for (let second = 0; second < firstFrameMs / 1000; second++) await off.tick(1000);
  assert.deepEqual([off.camera.view().state, off.standIn.cameraWatchers(), off.facts.opens], ["off", 0, 1]);
  for (let second = 0; second < offWaitMs / 1000 - 2; second++) await off.tick(1000);
  assert.equal(off.facts.opens, 1);
  await off.tick(3000);
  assert.equal(off.facts.opens, 2);
  const wrong = bench("Wrong123");
  wrong.facts.printing = true;
  await wrong.tick(1000);
  await wrong.tick(1000);
  assert.deepEqual([wrong.camera.view().state, wrong.standIn.seen().cameraRefused, wrong.standIn.seen().cameraFrames], ["off", 1, 0]);
  for (let second = 0; second < 25; second++) await wrong.tick(1000);
  assert.equal(wrong.facts.opens, 1, "a refusal isn't hammered");
  assert.ok(!wrong.logs.join("\n").includes(rigCode) && !off.logs.join("\n").includes(rigCode));
});

test("a camera that can't be reached is not answering and is tried again with a growing wait; a different certificate is its own state", async () => {
  const on = bench();
  on.facts.fail = "the printer couldn't be reached";
  on.facts.printing = true;
  const opensAt: number[] = [];
  let seen = 0;
  for (let second = 0; second < 200; second++) {
    await on.tick(1000);
    if (on.facts.opens !== seen) opensAt.push(second);
    seen = on.facts.opens;
  }
  assert.equal(on.camera.view().state, "not answering");
  const gaps = opensAt.slice(1).map((at, index) => at - opensAt[index]);
  assert.ok(gaps.length >= 5 && gaps.every((gap, index) => index === 0 || gap >= gaps[index - 1]) && gaps[gaps.length - 1] >= 60, JSON.stringify(gaps));
  on.facts.fail = certificateChanged;
  for (let second = 0; second < 70; second++) await on.tick(1000);
  assert.equal(on.camera.view().state, "certificate");
  on.facts.fail = null;
  for (let second = 0; second < 70; second++) {
    on.standIn.cameraFrame();
    await on.tick(1000);
  }
  assert.equal(on.camera.view().state, "live");
});

test("anything odd on the line drops it: not a JPEG, a picture over the cap, or pictures that stop coming", async () => {
  for (const bad of [Buffer.from("not a picture at all, just words"), Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.alloc(40)])]) {
    const on = bench(rigCode, 5);
    on.facts.printing = true;
    await on.tick(1000);
    on.standIn.cameraFrame();
    await on.tick(1000);
    assert.equal(on.camera.view().state, "live");
    on.standIn.cameraFrame(bad);
    await on.tick(1000);
    assert.deepEqual([on.camera.view().state, on.standIn.cameraWatchers(), on.camera.latest()], ["not answering", 0, null]);
  }
  const quiet = bench();
  quiet.facts.printing = true;
  await quiet.tick(1000);
  quiet.standIn.cameraFrame();
  await quiet.tick(1000);
  for (let second = 0; second < frameQuietMs / 1000 - 2; second++) await quiet.tick(1000);
  assert.equal(quiet.camera.view().state, "live");
  await quiet.tick(3000);
  assert.deepEqual([quiet.camera.view().state, quiet.standIn.cameraWatchers(), quiet.camera.latest()], ["not answering", 0, null]);
  const dropped = bench();
  dropped.facts.printing = true;
  await dropped.tick(1000);
  dropped.standIn.cameraFrame();
  await dropped.tick(1000);
  dropped.standIn.dropCamera();
  await dropped.tick(1000);
  assert.equal(dropped.camera.view().state, "not answering");
  dropped.standIn.cameraFrame();
  for (let second = 0; second < 5; second++) await dropped.tick(1000);
  dropped.standIn.cameraFrame();
  await dropped.tick(1000);
  assert.deepEqual([dropped.camera.view().state, dropped.facts.opens], ["live", 2]);
});

const leftOpen: (() => void)[] = [];
after(() => {
  for (const close of leftOpen) close();
});

test("the camera's line is pinned with the printer's own pin and never trusts a certificate first: no pin, or another certificate, and not a byte is sent", async () => {
  const made = makeCertificate("03919ZTESTSERIAL");
  const other = makeCertificate("03919ZTESTSERIAL");
  const got: Buffer[] = [];
  const open = new Set<tls.TLSSocket>();
  const server = tls.createServer({ key: made.key, cert: made.cert }, (socket) => {
    open.add(socket);
    socket.on("error", () => undefined);
    socket.on("data", (chunk: Buffer) => void got.push(chunk));
  });
  server.on("tlsClientError", () => undefined);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  leftOpen.push(() => {
    for (const socket of open) socket.destroy();
    server.close();
  });
  const port = (server.address() as net.AddressInfo).port;
  const file = join(await mkdtemp(join(tmpdir(), "printer-camera-pin-")), "printer", "pin.json");
  const pin = createPin(file);
  const here = readPrinterSettings({ ...rigEnv, PRINTER_HOST: "127.0.0.1" }).settings ?? settings;
  const connect = (options: { host: string; port: number; rejectUnauthorized: false }) => {
    assert.equal(options.port, cameraPort);
    return tls.connect({ host: "127.0.0.1", port, rejectUnauthorized: false }) as never;
  };
  const openCamera = openCameraWith(here, pin, connect);
  const none = await openCamera(listener().events);
  assert.deepEqual(none, { ok: false, why: notTrustedYet });
  assert.equal(await pin.read(), null, "the camera never writes the pin");
  await pin.keep(other.fingerprint);
  assert.deepEqual(await openCamera(listener().events), { ok: false, why: certificateChanged });
  await pin.keep(made.fingerprint);
  const good = await openCamera(listener().events);
  assert.equal(good.ok, true);
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(got.length, 0, "nothing was sent by the refused tries, and the pinned one sends only when asked");
  if (good.ok) good.wire.close();
  await assert.rejects(cameraPin(pin).keep("a".repeat(64)), { message: pinNotSaved });
});
