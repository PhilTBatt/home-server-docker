// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { bundled } from "./forge-rig.js";

const mp4 = await bundled("./src/explainer/mp4.ts");
const video = await bundled("./src/explainer/save-video.ts");

const sequence = [0x67, 0x64, 0x00, 0x28, 0xac, 0xd9];
const pictureSet = [0x68, 0xeb, 0xe3, 0xcb];
const goodSettings = Uint8Array.from([1, 0x64, 0x00, 0x28, 0xff, 0xe1, 0, 6, ...sequence, 1, 0, 4, ...pictureSet, 0xfd, 0xf8, 0xf8, 0]);
const firefoxSettings = Uint8Array.from([1, 0x64, 0x00, 0x28, 0xff, 0xe1, 0, 7, 0x67, ...sequence, 1, 0, 5, 0x68, ...pictureSet]);
const opusHead = Uint8Array.from([...Buffer.from("OpusHead"), 1, 1, 0x38, 0x01, 0x80, 0xbb, 0, 0, 0, 0, 0]);
const holders = new Set(["moov", "trak", "edts", "mdia", "minf", "dinf", "stbl"]);
const agents = {
  chrome: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36",
  linux: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36",
  firefox: "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:162.0) Gecko/20100101 Firefox/162.0",
  firefoxPhone: "Mozilla/5.0 (Android 16; Mobile; rv:162.0) Gecko/162.0 Firefox/162.0",
  safari: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Safari/605.1.15",
  iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0 Mobile/15E148 Safari/604.1",
};

/** @typedef {{ type: string, at: number, size: number, body: Uint8Array, view: DataView, inside: Box[] }} Box */

/**
 * @param {Uint8Array} bytes
 * @param {number} [from]
 * @returns {Box[]}
 */
function boxesIn(bytes, from = 0) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  /** @type {Box[]} */
  const found = [];
  let at = 0;
  while (at < bytes.length) {
    const size = view.getUint32(at);
    const type = Buffer.from(bytes.subarray(at + 4, at + 8)).toString("latin1");
    assert.ok(size >= 8 && at + size <= bytes.length, `${type} fits inside what holds it`);
    const body = bytes.subarray(at + 8, at + size);
    found.push({ type, at: from + at, size, body, view: new DataView(body.buffer, body.byteOffset, body.byteLength), inside: holders.has(type) ? boxesIn(body, from + at + 8) : [] });
    at += size;
  }
  assert.equal(at, bytes.length, "the boxes add up to the whole");
  return found;
}

/**
 * @param {Box[]} boxes
 * @param {string} path
 * @returns {Box}
 */
function boxAt(boxes, path) {
  const [first, ...rest] = path.split("/");
  const found = boxes.find((one) => one.type === first);
  assert.ok(found, `there is a ${first}`);
  return rest.length === 0 ? found : boxAt(found.inside, rest.join("/"));
}

/** @param {Box} trak */
function tableOf(trak) {
  const tables = boxAt(trak.inside, "mdia/minf/stbl").inside;
  const numbers = (/** @type {string} */ type, /** @type {number} */ skip) => {
    const { view, body } = boxAt(tables, type);
    return Array.from({ length: (body.length - skip) / 4 }, (_one, n) => view.getUint32(skip + n * 4));
  };
  const pairs = (/** @type {string} */ type) => numbers(type, 8).flatMap((value, n, all) => (n % 2 === 0 ? Array(value).fill(all[n + 1]) : []));
  const sizes = numbers("stsz", 12);
  const places = numbers("stco", 8);
  const groups = numbers("stsc", 8);
  /** @type {{ at: number, size: number }[]} */
  const samples = [];
  for (const [chunk, place] of places.entries()) {
    let count = 0;
    for (let n = 0; n < groups.length; n += 3) if (groups[n] <= chunk + 1) count = groups[n + 1];
    let at = place;
    for (let n = 0; n < count; n += 1) {
      const size = sizes[samples.length];
      samples.push({ at, size });
      at += size;
    }
  }
  assert.equal(samples.length, sizes.length, "every sample is in a chunk");
  const has = (/** @type {string} */ type) => tables.some((one) => one.type === type);
  return { tables, samples, places, steps: pairs("stts"), offsets: has("ctts") ? pairs("ctts") : null, keys: has("stss") ? numbers("stss", 8) : null, entry: boxAt(tables, "stsd").body.subarray(8) };
}

/** @param {Box} trak */
function timesOf(trak) {
  const edit = boxAt(trak.inside, "edts/elst").view;
  const media = boxAt(trak.inside, "mdia/mdhd").view;
  return { ms: boxAt(trak.inside, "tkhd").view.getUint32(20), editMs: edit.getUint32(8), skip: edit.getUint32(12), timescale: media.getUint32(12), length: media.getUint32(16) };
}

/** @param {number} n @param {number} long @param {number} salt */
function bytesFor(n, long, salt) {
  return Uint8Array.from({ length: long }, (_one, at) => (n * 31 + at * 7 + salt) & 0xff);
}

/** @param {any} [sound] */
function madeFilm(sound = null) {
  /** @type {Uint8Array[]} */
  const pieces = [];
  const pictures = Array.from({ length: 75 }, (_one, n) => bytesFor(n, 40 + (n % 9), 1));
  const woven = mp4.weaver((/** @type {Uint8Array} */ piece) => pieces.push(piece), 30000, sound?.track.timescale ?? 48000, sound?.packets ?? []);
  for (const [n, data] of pictures.entries()) woven.add(data, n * 1000, 1000, n % 60 === 0);
  woven.finish();
  const tracks = [{ kind: "picture", settings: goodSettings, width: 1920, height: 1080, timescale: 30000, colour: { primaries: 1, transfer: 13, matrix: 1, full: true }, ...woven.picture }];
  if (sound !== null) tracks.push({ ...sound.track, ...woven.sound });
  const start = mp4.mp4Start(tracks, woven.size());
  return { file: new Uint8Array(Buffer.concat([start, ...pieces])), pictures };
}

/** @param {"aac" | "opus"} codec */
function madeSound(codec) {
  const lasts = codec === "aac" ? 1024 : 960;
  const skip = codec === "aac" ? 1024 : 312;
  const packets = Array.from({ length: Math.ceil((120000 + skip) / lasts) }, (_one, n) => ({ data: bytesFor(n, 11 + (n % 5), 99), lasts }));
  const settings = codec === "aac" ? mp4.aacSettings(48000, 1) : mp4.opusSettings(opusHead, 1, 48000).settings;
  return { packets, track: { kind: "sound", codec, settings, channels: 1, rate: 48000, timescale: 48000, skip, length: 120000 } };
}

/** @param {Uint8Array} file @param {{ at: number, size: number }[]} samples @param {Uint8Array[]} wanted */
function assertBytes(file, samples, wanted) {
  assert.equal(samples.length, wanted.length);
  for (const [n, one] of samples.entries()) assert.deepEqual(file.subarray(one.at, one.at + one.size), wanted[n], `sample ${n + 1} is where the header says`);
}

test("a silent film is ftyp, moov, mdat with one track, and every picture is where the header says", () => {
  const { file, pictures } = madeFilm();
  const boxes = boxesIn(file);
  assert.deepEqual(boxes.map((one) => one.type), ["ftyp", "moov", "mdat"], "the header comes first, so it plays before it has all arrived");
  const moov = boxAt(boxes, "moov");
  assert.deepEqual(moov.inside.map((one) => one.type), ["mvhd", "trak"]);
  const trak = moov.inside[1];
  assert.deepEqual(trak.inside.map((one) => one.type), ["tkhd", "edts", "mdia"]);
  assert.deepEqual(boxAt(trak.inside, "mdia/minf").inside.map((one) => one.type), ["vmhd", "dinf", "stbl"]);
  const table = tableOf(trak);
  assert.deepEqual(table.tables.map((one) => one.type), ["stsd", "stts", "stss", "stsc", "stsz", "stco"]);
  assertBytes(file, table.samples, pictures);
  assert.deepEqual(table.keys, [1, 61], "only the key frames are marked");
  assert.deepEqual(table.steps, Array(75).fill(1000));
  assert.deepEqual(timesOf(trak), { ms: 2500, editMs: 2500, skip: 0, timescale: 30000, length: 75000 });
  assert.equal(boxAt(moov.inside, "mvhd").view.getUint32(16), 2500);
  const size = boxAt(trak.inside, "tkhd").view;
  assert.deepEqual([size.getUint32(76) / 65536, size.getUint32(80) / 65536], [1920, 1080]);
});

test("the picture's entry carries the encoder's settings and colours just as they were given", () => {
  const { file } = madeFilm();
  const { entry } = tableOf(boxAt(boxesIn(file), "moov/trak"));
  const [avc1] = boxesIn(entry);
  assert.equal(avc1.type, "avc1");
  assert.deepEqual([avc1.view.getUint16(24), avc1.view.getUint16(26)], [1920, 1080]);
  const inner = boxesIn(avc1.body.subarray(78));
  assert.deepEqual(inner.map((one) => one.type), ["avcC", "colr", "pasp", "btrt"]);
  assert.deepEqual(boxAt(inner, "avcC").body, goodSettings);
  assert.deepEqual([...boxAt(inner, "colr").body], [...Buffer.from("nclx"), 0, 1, 0, 13, 0, 1, 0x80]);
  assert.deepEqual(mp4.colourOf({ primaries: "smpte170m", transfer: "smpte170m", matrix: "smpte170m", fullRange: false }), { primaries: 6, transfer: 6, matrix: 6, full: false });
  assert.deepEqual(mp4.colourOf({ primaries: null, transfer: null, matrix: null, fullRange: null }), { primaries: 1, transfer: 1, matrix: 1, full: false }, "an encoder that won't say means ordinary HD video");
});

for (const codec of /** @type {const} */ (["aac", "opus"])) {
  test(`a film with ${codec} sound has both tracks, laid in half seconds, with the encoder's filler skipped`, () => {
    const sound = madeSound(codec);
    const { file, pictures } = madeFilm(sound);
    const moov = boxAt(boxesIn(file), "moov");
    const [picture, heard] = moov.inside.filter((one) => one.type === "trak");
    const seen = tableOf(picture);
    const table = tableOf(heard);
    assertBytes(file, seen.samples, pictures);
    assertBytes(file, table.samples, sound.packets.map((one) => one.data));
    assert.deepEqual(boxAt(heard.inside, "mdia/minf").inside.map((one) => one.type), ["smhd", "dinf", "stbl"]);
    assert.equal(seen.places.length, 5);
    assert.deepEqual([...seen.places, ...table.places].sort((a, b) => a - b), [...seen.places.flatMap((place, n) => [place, table.places[n]]), ...table.places.slice(5)], "picture, sound, picture, sound");
    assert.ok(table.places.length <= 6);
    const lasts = sound.packets[0].lasts;
    assert.deepEqual(timesOf(heard), { ms: 2500, editMs: 2500, skip: codec === "aac" ? 1024 : 312, timescale: 48000, length: sound.packets.length * lasts });
    assert.deepEqual(table.steps, Array(sound.packets.length).fill(lasts));
    assert.equal(table.keys, null, "every packet of sound can be started from");
    const [entry] = boxesIn(table.entry);
    assert.deepEqual([entry.view.getUint16(16), entry.view.getUint32(24) / 65536], [1, 48000]);
    const inner = boxesIn(entry.body.subarray(28));
    if (codec === "aac") {
      assert.equal(entry.type, "mp4a");
      const told = Buffer.from(boxAt(inner, "esds").body);
      assert.deepEqual([...told.subarray(told.indexOf(Buffer.from([5, 0x80, 0x80, 0x80, 2])) + 5)].slice(0, 2), [0x11, 0x88], "AAC-LC, 48 kHz, one channel");
      assert.equal(told[4 + 5 + 3], 4);
    } else {
      assert.equal(entry.type, "Opus");
      assert.deepEqual([...boxAt(inner, "dOps").body], [0, 1, 0x01, 0x38, 0, 0, 0xbb, 0x80, 0, 0, 0], "the same facts as OpusHead with the bytes the other way round");
      assert.deepEqual(table.tables.map((one) => one.type), ["stsd", "stts", "sgpd", "sbgp", "stsc", "stsz", "stco"]);
    }
  });
}

test("pictures that come out of order keep their own times, and the shift is skipped at the start", () => {
  const order = [0, 3, 1, 2, 6, 4, 5];
  const samples = order.map((n) => ({ size: 1, at: (n + 1) * 1000, lasts: 1000, key: n === 0 }));
  const start = mp4.mp4Start([{ kind: "picture", settings: goodSettings, width: 640, height: 360, timescale: 30000, colour: mp4.colourOf(null), samples, chunks: [{ offset: 0, count: 7 }] }], 7);
  const trak = boxAt(boxesIn(new Uint8Array(Buffer.concat([start, new Uint8Array(7)]))), "moov/trak");
  const table = tableOf(trak);
  const { skip, length } = timesOf(trak);
  assert.ok(table.offsets);
  let decode = 0;
  const shown = table.offsets.map((offset, n) => {
    const at = decode + offset - skip;
    decode += table.steps[n];
    return at;
  });
  assert.deepEqual(shown, order.map((n) => n * 1000));
  assert.ok(table.offsets.every((offset) => offset < 0x80000000), "nothing is shown before it is decoded");
  assert.equal(length, 7000);
});

test("a film over 4 GB gets long offsets and a long mdat", () => {
  const far = 5 * 2 ** 30;
  const samples = [0, 1].map((n) => ({ size: 10, at: n * 1000, lasts: 1000, key: true }));
  const start = mp4.mp4Start([{ kind: "picture", settings: goodSettings, width: 640, height: 360, timescale: 30000, colour: mp4.colourOf(null), samples, chunks: [{ offset: 0, count: 1 }, { offset: far, count: 1 }] }], far + 10);
  const view = new DataView(start.buffer);
  assert.equal(view.getUint32(start.length - 16), 1);
  assert.equal(Number(view.getBigUint64(start.length - 8)), far + 10 + 16);
  const places = boxAt(boxAt(boxesIn(start.subarray(0, start.length - 16)), "moov/trak/mdia/minf/stbl").inside, "co64").view;
  assert.deepEqual([Number(places.getBigUint64(8)), Number(places.getBigUint64(16))], [start.length, start.length + far]);
});

test("H.264 with start codes is measured instead, and settings are built from it; wrong settings are spotted", () => {
  const picture = [0x65, 0x88, 0x00, 0x00, 0x03, 0x01];
  const stream = Uint8Array.from([0, 0, 0, 1, 9, 0xf0, 0, 0, 0, 1, ...sequence, 0, 0, 0, 1, ...pictureSet, 0, 0, 1, ...picture]);
  const units = mp4.unitsOf(stream);
  assert.deepEqual(units.map((/** @type {Uint8Array} */ one) => [...one]), [[9, 0xf0], sequence, pictureSet, picture]);
  assert.deepEqual([...mp4.measured(units)], [0, 0, 0, 6, ...picture], "only the picture itself goes in the film");
  assert.deepEqual(mp4.settingsFrom(units), goodSettings);
  assert.equal(mp4.settingsFrom(units.slice(3)), null);
  assert.equal(mp4.settingsLookRight(goodSettings), true);
  assert.equal(mp4.settingsLookRight(firefoxSettings), false, "doubled type bytes");
  assert.equal(mp4.settingsLookRight(Uint8Array.from([...goodSettings.subarray(0, 14), 1, 0, 5, 0x68, ...pictureSet, 0xfd, 0xf8, 0xf8, 0])), false, "only the second type byte doubled");
  assert.equal(mp4.settingsLookRight(Uint8Array.from([1, 0x4d, ...goodSettings.subarray(2)])), false, "a profile that isn't the film's own");
  assert.equal(mp4.settingsLookRight(goodSettings.subarray(0, goodSettings.length - 4)), false, "High needs its ending");
  assert.equal(mp4.settingsLookRight(Uint8Array.from([...goodSettings.subarray(0, 4), 3, ...goodSettings.subarray(5)])), false, "wrong spare bits");
  assert.equal(mp4.settingsLookRight(goodSettings.subarray(0, 12)), false, "cut short");
  assert.equal(mp4.aacSettings(47000, 1), null, "AAC has no such rate");
  assert.deepEqual(mp4.opusSettings(null, 1, 48000).skip, 312);
});

/**
 * @typedef {{ secure?: boolean, agent?: string, picture?: string[] | null, broken?: string[], settings?: Uint8Array, sound?: string[] | null, badSound?: string[], failAt?: number, loseAt?: number, stuck?: boolean, slowFlush?: boolean, lamp?: boolean }} Kind
 */

/** @param {Kind} [kind] */
function browser(kind = {}) {
  const { secure = true, agent = agents.chrome, picture = ["avc1.640028", "avc1.4d0028", "avc1.420028"], broken = [], settings = goodSettings, sound = ["mp4a.40.2", "opus"], badSound = [], failAt = -1, loseAt = -1, stuck = false, slowFlush = false, lamp = true } = kind;
  /** @type {{ asked: any[], opened: any[], closedEncoders: number, frames: any[], openFrames: number, longest: number, blocks: Float32Array[], openBlocks: number, lamps: any[] }} */
  const log = { asked: [], opened: [], closedEncoders: 0, frames: [], openFrames: 0, longest: 0, blocks: [], openBlocks: 0, lamps: [] };

  class Encoder extends EventTarget {
    /** @param {any} hooks */
    constructor(hooks) {
      super();
      this.hooks = hooks;
      this.state = "unconfigured";
      this.encodeQueueSize = 0;
      this.count = 0;
      /** @type {any} */
      this.config = null;
      /** @type {(() => void)[]} */
      this.idle = [];
      /** @type {((why: Error) => void)[]} */
      this.lost = [];
    }
    /** @param {any} config */
    configure(config) {
      this.config = config;
      this.state = "configured";
      log.opened.push(config);
    }
    /** @param {() => void} work */
    later(work) {
      assert.equal(this.state, "configured");
      this.encodeQueueSize += 1;
      log.longest = Math.max(log.longest, this.encodeQueueSize);
      if (stuck && this.config.width !== undefined && log.opened.length > 1) return;
      setImmediate(() => setImmediate(() => {
        if (this.state === "closed") return;
        this.encodeQueueSize -= 1;
        this.dispatchEvent(new Event("dequeue"));
        work();
        if (this.encodeQueueSize === 0) for (const done of this.idle.splice(0)) done();
      }));
    }
    /** @param {string} words */
    fail(words) {
      this.state = "closed";
      log.closedEncoders += 1;
      const why = new DOMException(words, "EncodingError");
      for (const no of this.lost.splice(0)) no(why);
      this.hooks.error(why);
    }
    flush() {
      return new Promise((yes, no) => {
        this.lost.push(no);
        if (slowFlush && log.opened.length > 1) return;
        if (this.encodeQueueSize === 0) yes(undefined);
        else this.idle.push(() => yes(undefined));
      });
    }
    close() {
      this.state = "closed";
      log.closedEncoders += 1;
      for (const no of this.lost.splice(0)) no(new DOMException("closed", "AbortError"));
    }
  }

  class PictureEncoder extends Encoder {
    /** @param {any} config */
    static async isConfigSupported(config) {
      log.asked.push(config);
      return { supported: picture?.includes(config.codec) ?? false, config };
    }
    /** @param {any} frame @param {any} options */
    encode(frame, options) {
      assert.equal(frame.closed, false);
      const n = this.count;
      this.count += 1;
      this.later(() => {
        if (broken.includes(this.config.codec)) return this.fail("no such encoder");
        const real = log.opened.length > 1 && frame.from !== "bytes";
        if (real && n === failAt) return this.fail("The GPU went away.");
        if (real && n === loseAt) return undefined;
        const unit = [options.keyFrame ? 0x65 : 0x41, ...bytesFor(n, 20 + (n % 6), 5).map((one) => one | 1)];
        const annexb = this.config.avc.format === "annexb";
        const data = Uint8Array.from(annexb ? [...(options.keyFrame ? [0, 0, 0, 1, ...sequence, 0, 0, 0, 1, ...pictureSet] : []), 0, 0, 0, 1, ...unit] : [0, 0, 0, unit.length, ...unit]);
        const meta = n === 0 ? { decoderConfig: { codec: this.config.codec, colorSpace: { primaries: "bt709", transfer: "iec61966-2-1", matrix: "bt709", fullRange: false }, ...(annexb ? {} : { description: settings }) } } : {};
        this.hooks.output({ type: options.keyFrame ? "key" : "delta", timestamp: frame.timestamp, duration: frame.duration, byteLength: data.length, copyTo: (/** @type {Uint8Array} */ out) => out.set(data) }, meta);
      });
    }
  }

  class SoundEncoder extends Encoder {
    /** @param {any} config */
    static async isConfigSupported(config) {
      if (config.numberOfChannels !== 1) throw new TypeError("odd");
      return { supported: sound?.includes(config.codec) ?? false, config };
    }
    /** @param {any} data */
    encode(data) {
      assert.equal(data.closed, false);
      const { codec, sampleRate } = this.config;
      const first = this.count === 0;
      this.count += data.numberOfFrames;
      if (!badSound.includes(codec)) log.blocks.push(data.samples);
      this.later(() => {
        if (badSound.includes(codec)) return this.fail("no sound today");
        const long = codec === "opus" ? 960 : 1024;
        const bytes = Uint8Array.from([7, 7, 7]);
        for (let at = 0; at < data.numberOfFrames; at += long) this.hooks.output({ type: "key", timestamp: 0, duration: codec === "opus" ? 20000 : (1024 * 1e6) / sampleRate, byteLength: 3, copyTo: (/** @type {Uint8Array} */ out) => out.set(bytes) }, first && at === 0 && codec === "opus" ? { decoderConfig: { description: opusHead } } : {});
      });
    }
  }

  class Frame {
    /** @param {any} from @param {any} init */
    constructor(from, init) {
      if (from === "broken") throw new DOMException("The canvas is empty.", "InvalidStateError");
      this.from = ArrayBuffer.isView(from) ? "bytes" : from;
      this.timestamp = init.timestamp;
      this.duration = init.duration;
      this.closed = false;
      log.openFrames += 1;
      if (this.from !== "bytes") log.frames.push(this);
    }
    close() {
      if (!this.closed) log.openFrames -= 1;
      this.closed = true;
    }
  }

  class Block {
    /** @param {any} init */
    constructor(init) {
      assert.deepEqual([init.format, init.numberOfChannels, init.data.length], ["f32-planar", 1, init.numberOfFrames]);
      this.numberOfFrames = init.numberOfFrames;
      this.samples = init.data;
      this.closed = false;
      log.openBlocks += 1;
    }
    close() {
      this.closed = true;
      log.openBlocks -= 1;
    }
  }

  const wakeLock = {
    request: async (/** @type {string} */ what) => {
      if (!lamp) throw new DOMException("Low battery", "NotAllowedError");
      const one = { what, released: false, release: async () => { one.released = true; } };
      log.lamps.push(one);
      return one;
    },
  };
  const env = { isSecureContext: secure, navigator: { userAgent: agent, wakeLock }, ...(picture === null ? {} : { VideoEncoder: PictureEncoder }), VideoFrame: Frame, ...(sound === null ? {} : { AudioEncoder: SoundEncoder, AudioData: Block }) };
  return { env, log };
}

/** @param {any} [over] */
function shoot(over = {}) {
  const stop = new AbortController();
  /** @type {number[]} */
  const drawn = [];
  /** @type {[number, number][]} */
  const told = [];
  const asked = { width: 1920, height: 1080, fps: 30, frames: 75, draw: (/** @type {number} */ n) => (drawn.push(n), `picture ${n}`), sound: null, progress: (/** @type {number} */ done, /** @type {number} */ all) => told.push([done, all]), stop: stop.signal, ...over };
  return { asked, stop, drawn, told };
}

/** @param {any} saved */
async function fileOf(saved) {
  assert.equal(saved.problem, undefined);
  const file = new Uint8Array(await saved.blob.arrayBuffer());
  return { file, traks: boxAt(boxesIn(file), "moov").inside.filter((one) => one.type === "trak") };
}

/** @param {any} log */
function assertTidy(log) {
  assert.equal(log.openFrames, 0, "every picture is let go");
  assert.equal(log.openBlocks, 0, "every block of sound is let go");
  assert.equal(log.closedEncoders, log.opened.length, "every encoder is closed");
  assert.ok(log.lamps.every((/** @type {any} */ one) => one.released), "the screen may sleep again");
}

test("each kind of browser is told what it will get, or what to use instead", async () => {
  /** @type {[string, Kind, any, RegExp[], RegExp?][]} */
  const table = [
    ["Chrome on Windows", {}, { ok: true, codec: "avc1.640028", sound: "aac" }, [/1920 by 1080 MP4 film with sound/, /phones, computers and TVs/]],
    ["Chrome on Linux", { agent: agents.linux, sound: ["opus"] }, { ok: true, codec: "avc1.640028", sound: "opus" }, [/Chrome on Linux can only make its sound as Opus/, /may not play on iPhones or some TVs/, /Windows/]],
    ["Firefox", { agent: agents.firefox, sound: ["opus"], settings: firefoxSettings }, { ok: true, codec: "avc1.640028", sound: "opus" }, [/Firefox can only make its sound as Opus/]],
    ["Safari 17", { agent: agents.safari, sound: null }, { ok: true, codec: "avc1.640028", sound: "none" }, [/no sound, because Safari can't/, /update to Safari 26/]],
    ["an iPhone on iOS 17", { agent: agents.iphone, sound: null }, { ok: true, codec: "avc1.640028", sound: "none" }, [/because this iPhone or iPad can't/, /iOS 26/]],
    ["a plain address", { secure: false, picture: null }, { ok: false }, [/secure address: open https:\/\/hub\.home/]],
    ["Firefox on Android", { agent: agents.firefoxPhone, picture: null }, { ok: false }, [/^Firefox on Android can't make films/, /Chrome on this device/]],
    ["an old Firefox", { agent: agents.firefox, picture: null }, { ok: false }, [/version of Firefox/, /Chrome or Edge/]],
    ["an old Safari", { agent: agents.safari, picture: null }, { ok: false }, [/version of Safari/, /Safari 26/]],
    ["an old iPhone", { agent: agents.iphone, picture: null }, { ok: false }, [/iOS 26/]],
    ["something ancient", { agent: "", picture: null }, { ok: false }, [/too old/]],
    ["Chrome with no H.264", { agent: agents.linux, picture: [] }, { ok: false }, [/Chrome on Linux can't make an H\.264 film at 1920 by 1080 and 30 frames a second/, /1280 by 720/]],
  ];
  for (const [who, kind, wanted, patterns] of table) {
    const { env, log } = browser(kind);
    const answer = await video.canSave(1920, 1080, 30, env);
    const { words, ...rest } = answer;
    assert.deepEqual(rest, wanted, who);
    for (const pattern of patterns) assert.match(words, pattern, who);
    assertTidy(log);
  }
  const small = await video.canSave(1280, 720, 30, browser({ picture: [] }).env);
  assert.doesNotMatch(small.words, /smaller/);
  const odd = await video.canSave(1919, 1080, 30, browser().env);
  assert.equal(odd.ok, false);
  assert.match(odd.words, /even numbers/);
});

test("H.264 is tried from High down to Baseline at the level the film needs, and only believed once it has made two pictures", async () => {
  const { env, log } = browser({ picture: ["avc1.640028", "avc1.420028"], broken: ["avc1.640028"] });
  assert.equal((await video.canSave(1920, 1080, 30, env)).codec, "avc1.420028", "High said yes and then broke, Main said no");
  assert.deepEqual([...new Set(log.asked.map((one) => one.codec))], ["avc1.640028", "avc1.4d0028", "avc1.420028"]);
  const { width, height, bitrate, framerate, latencyMode, avc } = log.asked[0];
  assert.deepEqual({ width, height, bitrate, framerate, latencyMode, avc }, { width: 1920, height: 1080, bitrate: 12_000_000, framerate: 30, latencyMode: "quality", avc: { format: "avc" } });
  assert.deepEqual([video.codecsFor(1920, 1080, 60)[0], video.codecsFor(1080, 1920, 30)[0], video.codecsFor(1280, 720, 30)[2], video.codecsFor(3840, 2160, 30)[0]], ["avc1.64002a", "avc1.640028", "avc1.420028", "avc1.640033"]);
  assert.deepEqual([video.bitrateFor(1920, 1080, 60), video.bitrateFor(1280, 720, 30), video.bitrateFor(320, 180, 10)], [24_000_000, 5_333_333, 1_000_000]);
});

test("every frame is drawn once, in order, at its own time, with a key frame every two seconds", async () => {
  const { env, log } = browser();
  const { asked, drawn, told } = shoot({ frames: 125 });
  const saved = await video.saveVideo(asked, env);
  const { file, traks } = await fileOf(saved);
  const all = Array.from({ length: 125 }, (_one, n) => n);
  assert.deepEqual(drawn, all);
  assert.deepEqual(log.frames.map((one) => one.from), all.map((n) => `picture ${n}`));
  assert.deepEqual(log.frames.map((one) => one.timestamp), all.map((n) => Math.round((n * 1e6) / 30)));
  assert.ok(log.frames.every((one, n) => one.timestamp + one.duration === Math.round(((n + 1) * 1e6) / 30)), "no gaps");
  assert.equal(traks.length, 1);
  const table = tableOf(traks[0]);
  assert.deepEqual(table.keys, [1, 61, 121]);
  assert.deepEqual(table.steps, Array(125).fill(1000));
  assert.deepEqual(table.samples.map((one) => file[one.at + 4] & 31), all.map((n) => (n % 60 === 0 ? 5 : 1)));
  assert.deepEqual(table.samples.map((one) => one.size), all.map((n) => 25 + (n % 6)));
  assert.equal(timesOf(traks[0]).ms, 4167);
  const inner = boxesIn(boxesIn(table.entry)[0].body.subarray(78));
  assert.deepEqual([...boxAt(inner, "colr").body.subarray(4)], [0, 1, 0, 13, 0, 1, 0]);
  assert.deepEqual([saved.type, saved.blob.type, saved.name, saved.sound], ["video/mp4", "video/mp4", "explainer.mp4", "none"]);
  assert.ok(Number.isInteger(saved.ms) && saved.ms >= 0);
  assert.deepEqual([told[0], told.at(-1)], [[0, 125], [125, 125]]);
  assert.ok(told.length < 125, "told now and then, not every frame");
  assertTidy(log);
});

test("it waits for the encoder, gives the page a turn every frame, and never uses a timer or the screen's own rhythm", async () => {
  const { env, log } = browser();
  const scope = /** @type {any} */ (globalThis);
  const kept = { setTimeout: scope.setTimeout, setInterval: scope.setInterval, MessageChannel: scope.MessageChannel };
  let turns = 0;
  const never = () => assert.fail("no timers");
  scope.setTimeout = never;
  scope.setInterval = never;
  scope.requestAnimationFrame = never;
  scope.MessageChannel = class {
    constructor() {
      const real = new kept.MessageChannel();
      this.port1 = real.port1;
      this.port2 = { postMessage: (/** @type {unknown} */ what) => (turns += 1, real.port2.postMessage(what)) };
    }
  };
  try {
    await fileOf(await video.saveVideo(shoot().asked, env));
  } finally {
    Object.assign(scope, kept);
    delete scope.requestAnimationFrame;
  }
  assert.ok(log.longest <= video.mostWaiting + 1, `${log.longest} frames were waiting at once`);
  assert.equal(turns, 75);
});

test("a drawing that takes its time is waited for", async () => {
  const { env } = browser();
  let busy = 0;
  const draw = async (/** @type {number} */ n) => {
    busy += 1;
    assert.equal(busy, 1, "one at a time");
    await new Promise((done) => setImmediate(done));
    busy -= 1;
    return `late ${n}`;
  };
  const { traks } = await fileOf(await video.saveVideo(shoot({ frames: 12, draw }).asked, env));
  assert.equal(tableOf(traks[0]).samples.length, 12);
});

for (const [sound, given] of /** @type {[string, number][]} */ ([["too short", 30000], ["too long", 200000]])) {
  test(`sound that is ${sound} is made the length of the film`, async () => {
    const { env, log } = browser();
    const samples = Float32Array.from({ length: given }, (_one, n) => ((n % 100) + 1) / 200);
    const saved = await video.saveVideo(shoot({ sound: { rate: 48000, samples } }).asked, env);
    const { traks } = await fileOf(saved);
    assert.equal(saved.sound, "aac");
    const heard = Float32Array.from(log.blocks.flatMap((one) => [...one]));
    const real = Math.min(given, 120000);
    assert.deepEqual(heard.subarray(0, real), samples.subarray(0, real));
    assert.ok(heard.length > 120000 + 1024 && heard.subarray(real).every((one) => one === 0), "silence after it, and enough to push the last sound out");
    const times = timesOf(traks[1]);
    assert.deepEqual([times.ms, times.editMs, times.skip, times.timescale], [2500, 2500, 1024, 48000]);
    assert.equal(times.length, Math.ceil((120000 + 1024) / 1024) * 1024, "no packets past the end");
    assertTidy(log);
  });
}

test("AAC that breaks turns into Opus, no sound encoder makes a silent film, and one that always breaks says so", async () => {
  const sound = { rate: 44100, samples: new Float32Array(110250) };
  const opus = browser({ badSound: ["mp4a.40.2"] });
  const saved = await video.saveVideo(shoot({ sound }).asked, opus.env);
  assert.equal(saved.sound, "opus");
  const times = timesOf((await fileOf(saved)).traks[1]);
  assert.deepEqual([times.editMs, times.skip, times.timescale], [2500, 312, 48000]);
  assertTidy(opus.log);
  const silent = await video.saveVideo(shoot({ sound }).asked, browser({ sound: null }).env);
  assert.equal(silent.sound, "none");
  assert.equal((await fileOf(silent)).traks.length, 1);
  const none = browser({ badSound: ["mp4a.40.2", "opus"] });
  assert.match((await video.saveVideo(shoot({ sound }).asked, none.env)).problem, /sound encoder stopped/);
  assertTidy(none.log);
});

test("Firefox's wrong settings are left behind and right ones built from the film itself", async () => {
  const { env, log } = browser({ settings: firefoxSettings });
  const { traks, file } = await fileOf(await video.saveVideo(shoot({ frames: 6 }).asked, env));
  assert.equal(log.opened.at(-1).avc.format, "annexb");
  const table = tableOf(traks[0]);
  assert.deepEqual(boxAt(boxesIn(boxesIn(table.entry)[0].body.subarray(78)), "avcC").body, goodSettings);
  const first = table.samples[0];
  assert.deepEqual([...file.subarray(first.at, first.at + 5)], [0, 0, 0, first.size - 4, 0x65], "no start codes or settings inside the pictures");
});

test("stop ends it at once and tidies up, whatever it was in the middle of", async () => {
  const early = browser();
  const before = shoot();
  before.stop.abort();
  assert.deepEqual(await video.saveVideo(before.asked, early.env), { problem: video.stoppedWords });
  assert.deepEqual([before.drawn, early.log.opened], [[], []]);
  /** @type {[string, Kind, (stop: AbortController) => any][]} */
  const moments = [
    ["between frames", {}, (stop) => ({ draw: (/** @type {number} */ n) => (n === 10 && stop.abort(), `picture ${n}`) })],
    ["while a picture is being drawn", {}, (stop) => ({ draw: (/** @type {number} */ n) => (n === 10 ? (setImmediate(() => stop.abort()), new Promise(() => undefined)) : `picture ${n}`) })],
    ["while the encoder is behind", { stuck: true }, (stop) => ({ draw: (/** @type {number} */ n) => (n === 4 && setImmediate(() => setImmediate(() => setImmediate(() => stop.abort()))), `picture ${n}`) })],
    ["while it finishes off", { slowFlush: true }, (stop) => ({ frames: 5, draw: (/** @type {number} */ n) => (n === 4 && setImmediate(() => setImmediate(() => setImmediate(() => stop.abort()))), `picture ${n}`) })],
    ["while the sound is packed", { slowFlush: true }, (stop) => ({ sound: { get rate() { return setImmediate(() => setImmediate(() => stop.abort())), 48000; }, samples: new Float32Array(120000) } })],
  ];
  for (const [when, kind, over] of moments) {
    const { env, log } = browser(kind);
    const one = shoot();
    const counted = { adds: 0, takes: 0 };
    const { signal } = one.stop;
    const { addEventListener, removeEventListener } = signal;
    signal.addEventListener = (/** @type {any[]} */ ...all) => (counted.adds += 1, addEventListener.apply(signal, /** @type {any} */ (all)));
    signal.removeEventListener = (/** @type {any[]} */ ...all) => (counted.takes += 1, removeEventListener.apply(signal, /** @type {any} */ (all)));
    const asked = Object.defineProperties({ ...one.asked }, Object.getOwnPropertyDescriptors(over(one.stop)));
    assert.deepEqual(await video.saveVideo(asked, env), { problem: video.stoppedWords }, when);
    assertTidy(log);
    assert.ok(log.frames.length <= 11, when);
    assert.deepEqual(counted, { adds: 1, takes: 1 }, "it stops listening for the stop");
  }
});

test("trouble comes back as a plain sentence, with everything let go", async () => {
  /** @type {[Kind, any, RegExp][]} */
  const table = [
    [{ failAt: 40 }, {}, /^The browser's film encoder stopped 1\.\d seconds in \(The GPU went away\), so nothing was saved\. Close other tabs and try again\.$/],
    [{ failAt: 74 }, {}, /^The browser's film encoder stopped/],
    [{ loseAt: 12 }, {}, /lost some of the pictures \(74 of 75 came back\)/],
    [{}, { draw: (/** @type {number} */ n) => (n === 30 ? "broken" : `picture ${n}`) }, /^The picture 1\.0 seconds in couldn't be drawn \(The canvas is empty\), so nothing was saved\.$/],
    [{}, { draw: () => { throw new Error("The graphics card gave up"); } }, /^The picture 0\.0 seconds in couldn't be drawn \(The graphics card gave up\)/],
    [{ secure: false }, {}, /secure address/],
    [{}, { frames: 0 }, /nothing to film/],
  ];
  for (const [kind, over, words] of table) {
    const { env, log } = browser(kind);
    const answer = await video.saveVideo(shoot(over).asked, env);
    assert.deepEqual(Object.keys(answer), ["problem"]);
    assert.match(answer.problem, words);
    assertTidy(log);
  }
});

test("the screen is kept on while it films, asked for again if the browser lets it go, and not needed", async () => {
  const { env, log } = browser();
  /** @type {boolean[]} */
  const lit = [];
  const draw = (/** @type {number} */ n) => {
    lit.push(log.lamps.some((one) => !one.released));
    if (n === 20) log.lamps[0].released = true;
    return `picture ${n}`;
  };
  await fileOf(await video.saveVideo(shoot({ draw }).asked, env));
  assert.deepEqual([lit[0], lit[25], lit[40], log.lamps.length, log.lamps[0].what], [true, false, true, 2, "screen"]);
  assertTidy(log);
  const refused = browser({ lamp: false });
  await fileOf(await video.saveVideo(shoot({ frames: 5 }).asked, refused.env));
  const without = browser();
  await fileOf(await video.saveVideo(shoot({ frames: 5 }).asked, { ...without.env, navigator: undefined }));
});
