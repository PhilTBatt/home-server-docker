// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";

const here = new URL("./", import.meta.url).pathname;
/** @param {string} contents @param {string} from */
async function bundled(contents, from) {
  const built = await build({ stdin: { contents, resolveDir: `${here}${from}`, loader: "ts" }, bundle: true, format: "esm", platform: "node", write: false, logLevel: "silent" });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}
const F = await bundled('export * from "./measure.ts"; export * from "./mp4.ts"; export * from "./clip.ts"; export * from "./film.ts"; export * from "./link.ts"; export * from "./hub.ts"; export * from "./words.ts"; export * from "./review.ts"; export * from "./saver.ts"; export * from "./follow.ts";', "src/flight");
const api = await bundled('export { readFilm } from "./film.ts"; export { readFlight } from "./flights.ts";', "../api/src/modules/flights");

const near = (/** @type {number} */ got, /** @type {number} */ want, /** @type {number} */ by, /** @type {string} */ what) => assert.ok(Math.abs(got - want) <= by, `${what}: ${got}, not ${want}`);
/** @param {(t: number) => { x: number, y: number, long?: number, slim?: number, lean?: number }} at @param {number} many */
const traces = (at, many) => Array.from({ length: many }, (_, n) => ({ seconds: 2 + n / 30, X: 0, Y: 0, size: 60, lean: 0, long: 20, slim: 4, ...at(n / 30) }));
const fell = (/** @type {number} */ t) => ({ x: 50 + 400 * t, y: 100 + 490.5 * t * t, lean: Math.atan2(981 * t, 400) });
const setup = { view: "side", from: { x: 300, y: 400 }, to: { x: 300, y: 202 }, known: 1.98, landing: 0.5, eyeHeight: 1.5, upright: true };

test("something dropped at a steady 4 m/s measures as exactly that from the side, whichever way it flew", () => {
  for (const way of [1, -1]) {
    const out = F.measure(traces((t) => ({ ...fell(t), x: 300 + way * (fell(t).x - 300), lean: way * fell(t).lean }), 19), setup, 640, 360);
    near(out.sums.distance, 2.4, 0.001, "distance");
    near(out.sums.air, 0.6, 0.001, "time");
    near(out.sums.release, 0.5 + 4.905 * 0.36, 0.001, "height it left at, over what it landed on");
    near(out.sums.speed, 4.0, 0.15, "speed");
    near(out.sums.angle, -9, 4, "angle over the first tenth of a second");
    near(out.path[18][4], -55.8, 0.5, "the nose, which points the way it's going");
    near(out.sums.dropAt, 0, 0.1, "and it dropped from the start");
    assert.ok(out.sums.spread > 0.1 && out.sums.spread < 0.5);
    assert.equal(out.path[3][3], null, "side to side can't be told from the side");
  }
});

test("a phone held crooked is put right by the door, and one that isn't upright can't do that", () => {
  const turn = (/** @type {{ x: number, y: number }} */ { x, y }) => ({ x: x * Math.cos(0.1) - y * Math.sin(0.1), y: x * Math.sin(0.1) + y * Math.cos(0.1) });
  const crooked = traces((t) => ({ ...turn(fell(t)), lean: fell(t).lean + 0.1 }), 19);
  const marks = { ...setup, from: turn(setup.from), to: turn(setup.to) };
  near(F.measure(crooked, marks, 640, 360).sums.distance, 2.4, 0.001, "with the door");
  near(F.measure(crooked, marks, 640, 360).path[18][4], -55.8, 0.5, "and the nose");
  assert.ok(Math.abs(F.measure(crooked, { ...marks, upright: null }, 640, 360).sums.distance - 2.4) > 0.1);
});

test("a level glide never dropped, and one that stalls half way says when", () => {
  const level = F.measure(traces((t) => ({ x: 50 + 400 * t, y: 100 + 60 * t }), 31), setup, 640, 360).sums;
  assert.deepEqual([level.dropAt, Math.round(level.steepest), Math.round(level.glide)], [null, 9, 7]);
  const stalled = F.measure(traces((t) => ({ x: 50 + 400 * t - (t > 0.5 ? 200 * (t - 0.5) : 0), y: 100 + 30 * t + (t > 0.5 ? 900 * (t - 0.5) ** 2 + 120 * (t - 0.5) : 0) }), 31), setup, 640, 360).sums;
  near(stalled.dropAt, 0.5, 0.15, "when it dropped");
  assert.ok(stalled.steepest > 60);
});

test("from behind, a drawn flight down the room gives back how far it got, and nonsense marks give nothing", () => {
  const f = 480 * F.phoneLens;
  const eye = 1.5;
  const tip = 0.25;
  const shown = (/** @type {number} */ ahead, /** @type {number} */ up) => {
    const z = ahead * Math.cos(tip) - (up - eye) * Math.sin(tip);
    return { x: 134.5, y: 239.5 - (f * (ahead * Math.sin(tip) + (up - eye) * Math.cos(tip))) / z };
  };
  const flight = traces((t) => ({ ...shown(0.6 + 3 * t, 1.5 * (1 - t * t)), long: (f * 0.22) / (0.6 + 3 * t) }), 31);
  const marks = { view: "behind", from: shown(4, 0), to: shown(4, 1.98), known: 1.98, landing: 0, eyeHeight: eye, upright: true };
  const out = F.measure(flight, marks, 270, 480);
  near(out.sums.distance, 3, 0.1, "distance");
  near(out.path[30][2], 0, 0.01, "it landed on the floor");
  near(out.path[0][2], 1.5, 0.1, "and left at hand height");
  assert.deepEqual([out.sums.angle, out.sums.dropAt], [null, null]);
  assert.equal(F.measure(flight, { ...marks, to: { x: marks.from.x, y: marks.from.y - 2 } }, 270, 480), null);
  assert.equal(F.measure(flight.slice(0, 3), marks, 270, 480), null, "three pictures aren't a flight");
  assert.equal(F.measure(flight, { ...marks, known: 0 }, 270, 480), null);
});

test("nothing is measured until both ends of the size have been put somewhere", () => {
  const spots = Array.from({ length: 12 }, (_, n) => ({ frame: n, x: 50 + n * 10, y: 100, X: 50 + n * 10, Y: 100, size: 50, long: 20, slim: 4, lean: 0, tail: -10, nose: 10 }));
  const found = { width: 300, height: 200, fps: 30, filmed: null, times: spots.map((_, n) => n / 30), sheets: spots.map(() => [1, 0, 0, 0, 1, 0, 0, 0, 1]), tracks: [] };
  const track = { spots, start: 0, landed: 11 };
  const marks = F.firstMarks(found, track, "side", null, null);
  const cut = F.cutOf(track);
  assert.deepEqual([marks.known, F.isPlaced(marks)], ["door", false]);
  for (const placed of [{ from: true, to: false }, { from: false, to: true }]) assert.equal(F.measured(found, track, cut, { ...marks, placed }, null), null);
  assert.ok(F.measured(found, track, cut, { ...marks, placed: { from: true, to: true } }, null).sums.distance > 0);
  assert.equal(F.measured(found, track, cut, F.firstMarks(found, track, "side", 220, null), null), null, "a glider with no length measures nothing");
  const own = F.firstMarks(found, track, "side", 210, null);
  near(own.to.x - own.from.x, 21, 0.01, "nose to tail, counting both end dots");
  const plan = F.filmPlan(found, track, { release: 2, landed: 9 });
  assert.deepEqual([plan.frames[0], plan.frames.at(-1), plan.marks.length, plan.release], [0, 11, 8, 2 / 30]);
});

const box = (/** @type {string} */ kind, /** @type {Uint8Array[]} */ ...inside) => {
  const size = 8 + inside.reduce((sum, one) => sum + one.length, 0);
  return Buffer.concat([words(size), Buffer.from(kind, "latin1"), ...inside]);
};
const words = (/** @type {number[]} */ ...all) => Buffer.concat(all.map((one) => {
  const four = Buffer.alloc(4);
  four.writeInt32BE(one | 0);
  return four;
}));
const hevc = Buffer.from([1, 2, 32, 0, 0, 0, 176, 0, 0, 0, 0, 0, 123, 240, 0]);

/** @param {{ codec?: string, extra?: Uint8Array, turn?: number[], made?: number, offset?: number, meta?: Uint8Array[] }} [how] */
function film({ codec = "hvc1", extra = box("hvcC", hevc), turn = [0, 65536, 0, -65536], made = 3_900_000_000, offset, meta = [] } = {}) {
  const entry = Buffer.alloc(78);
  entry.writeUInt16BE(1920, 24);
  entry.writeUInt16BE(1080, 26);
  const start = box("ftyp", Buffer.from("isom")).length + 8;
  const at = offset ?? start;
  const table = box("stbl", box("stsd", words(0, 1), box(codec, entry, extra)), box("stts", words(0, 1, 4, 1000)), box("ctts", words(0, 2, 2, 2000, 2, 0)), box("stsc", words(0, 2, 1, 3, 1, 2, 1, 1)), box("stsz", words(0, 0, 4, 10, 20, 30, 40)), box("stco", words(0, 2, at, at + 60)), box("stss", words(0, 1, 1)));
  const trak = (/** @type {string} */ kind, /** @type {Uint8Array} */ ...more) => box("trak", box("tkhd", words(0, 0, 0, 1, 0, 0, 0, 0, 0, 0, turn[0], turn[1], 0, turn[2], turn[3], 0, 0, 0, 1 << 30, 0, 0)), box("mdia", box("mdhd", words(0, 0, 0, 30000, 4000)), box("hdlr", words(0, 0), Buffer.from(kind)), ...more));
  const bytes = Buffer.concat([box("ftyp", Buffer.from("isom")), box("mdat", Buffer.alloc(100)), box("moov", box("mvhd", words(0, made, 0, 1000, 4)), trak("soun"), trak("vide", box("minf", table)), ...meta)]);
  return { size: bytes.length, start, slice: (/** @type {number} */ from, /** @type {number} */ to) => ({ arrayBuffer: async () => Uint8Array.from(bytes.subarray(from, to)).buffer }) };
}

test("a phone's MP4 is read for where each picture is, when it's shown, which way up it goes and when it was filmed", async () => {
  const file = film();
  const clip = await F.readClip(file);
  assert.equal(clip.codec, "hvc1.2.4.L123.B0");
  assert.deepEqual([clip.width, clip.height, clip.turned, clip.filmed], [1920, 1080, 90, (3_900_000_000 - 2_082_844_800) * 1000]);
  assert.deepEqual(F.upright(clip), { width: 1080, height: 1920 });
  assert.deepEqual(clip.samples.map((/** @type {any} */ one) => [one.at - file.start, one.size, Math.round(one.seconds * 30000), one.whole]), [[0, 10, 0, true], [10, 20, 1000, false], [30, 30, 0, false], [60, 40, 1000, false]]);
  assert.deepEqual([...clip.describes], [...hevc]);
  assert.equal((await F.readClip(film({ turn: [65536, 0, 0, 65536] }))).turned, 0);
  assert.equal((await F.readClip(film({ made: 0 }))).filmed, null);
});

test("a file that isn't one, one cut short and a kind it doesn't know are each refused, never guessed at", async () => {
  const junk = (/** @type {Uint8Array} */ bytes) => ({ size: bytes.length, slice: (/** @type {number} */ a, /** @type {number} */ b) => ({ arrayBuffer: async () => Uint8Array.from(bytes.subarray(a, b)).buffer }) });
  for (const bytes of [Buffer.alloc(0), Buffer.from("hello, this is not a video at all"), Buffer.alloc(400), box("moov", Buffer.alloc(30))]) assert.deepEqual(await F.readClip(junk(bytes)), { why: "odd" });
  assert.deepEqual(await F.readClip(film({ offset: 1_000_000 })), { why: "odd" }, "a picture past the end of the file");
  assert.deepEqual(await F.readClip(film({ codec: "mp4v", extra: box("esds", Buffer.alloc(4)) })), { why: "codec" });
  assert.deepEqual(await F.readClip(film({ extra: box("free", Buffer.alloc(4)) })), { why: "codec" });
  assert.equal(F.codecOf("avc1", Uint8Array.from([1, 0x64, 0, 0x28])), "avc1.640028");
});

test("a 60 a second video is thinned to about 30, and reading starts from a whole picture", () => {
  const clip = { samples: Array.from({ length: 120 }, (_, n) => ({ at: 0, size: 1, seconds: n / 60, whole: n % 50 === 0 })) };
  assert.equal(F.kept(clip, 1 / 33).length, 60);
  assert.equal(F.startFor(clip, 55 / 60), 50);
  assert.equal(F.startFor(clip, 0), 0);
  assert.deepEqual([F.fitted({ width: 1080, height: 1920 }, 480), F.fitted({ width: 100, height: 50 }, 480)], [{ width: 270, height: 480 }, { width: 100, height: 50 }]);
});

const float = (/** @type {number} */ value) => {
  const four = Buffer.alloc(4);
  four.writeFloatBE(value);
  return four;
};
/** @param {number} rate @param {Uint8Array} [head] */
const filmedAt = (rate, head = Buffer.alloc(0)) => box("meta", head, box("hdlr", words(0, 0)), box("keys", words(0, 2), box("mdta", Buffer.from("com.android.version")), box("mdta", Buffer.from("com.android.capture.fps"))), box("ilst", box("\0\0\0\x01", box("data", words(1, 0), Buffer.from("16"))), box("\0\0\0\x02", box("data", words(23, 0), float(rate)))));

test("slow motion is put back to the speed it was filmed at, and an ordinary video is left alone", async () => {
  const last = async (/** @type {Uint8Array[]} */ ...meta) => Math.max(...(await F.readClip(film({ meta }))).samples.map((/** @type {any} */ one) => one.seconds));
  const plain = await last();
  near(await last(filmedAt(240)), 3 / 240, 1e-6, "three steps at 240 a second");
  near(await last(filmedAt(240, words(0))), 3 / 240, 1e-6, "whichever way the box is written");
  assert.equal(await last(filmedAt(3 / plain)), plain);
  for (const odd of [0, -5, NaN, Infinity]) assert.equal(await last(filmedAt(odd)), plain);
});

test("a picture shown before the next whole one but kept after it in the file is still read", async () => {
  const order = [0, 4, 1, 2, 3, 8, 5, 6, 7, 12, 9, 10, 11];
  const clip = { codec: "x", describes: null, width: 2, height: 2, samples: order.map((n) => ({ at: 0, size: 1, seconds: n / 30, whole: n === 0 || n === 8 })) };
  const was = [globalThis.VideoDecoder, globalThis.EncodedVideoChunk];
  Object.assign(globalThis, { EncodedVideoChunk: class { constructor(/** @type {any} */ one) { Object.assign(this, one); } }, VideoDecoder: class {
    constructor(/** @type {any} */ to) { this.to = to; this.state = "on"; this.decodeQueueSize = 0; }
    configure() {}
    decode(/** @type {any} */ one) { this.to.output({ timestamp: one.timestamp, close() {} }); }
    async flush() {}
    close() { this.state = "closed"; }
  } });
  /** @type {number[]} */
  const got = [];
  await F.readFrames({ size: 1, slice: () => ({ arrayBuffer: async () => new ArrayBuffer(1) }) }, clip, { from: 4 / 30, to: 7 / 30 }, (/** @type {any} */ _, /** @type {number} */ at) => got.push(Math.round(at * 30)), () => true);
  Object.assign(globalThis, { VideoDecoder: was[0], EncodedVideoChunk: was[1] });
  assert.deepEqual(got.sort(), [4, 5, 6, 7]);
});

test("looking at another moment never changes the size, even where the door's out of the picture", () => {
  const spots = Array.from({ length: 12 }, (_, n) => ({ frame: n, x: 50 + n * 10, y: 100, X: 50 + n * 10, Y: 100, size: 50, long: 20, slim: 4, lean: 0, tail: -10, nose: 10 }));
  const found = { width: 300, height: 200, fps: 30, filmed: null, times: spots.map((_, n) => n / 30), sheets: spots.map((_, n) => [1, 0, 0, 0, 1, n * 15, 0, 0, 1]), tracks: [] };
  const track = { spots, start: 0, landed: 11 };
  const marks = { view: "side", known: "door", size: null, eyeHeight: 150, landing: 0, frame: 0, from: { x: 200, y: 20 }, to: { x: 200, y: 180 }, placed: { from: true, to: true } };
  const there = F.moved(found, marks, 11);
  near(Math.hypot(there.to.x - there.from.x, there.to.y - there.from.y), 160, 0.001, "the line's as long");
  const back = F.moved(found, there, 0);
  near(back.to.y, 180, 0.001, "and it comes back where it was");
});

const busy = (/** @type {number} */ many) => Array.from({ length: many }, (_, n) => Array.from({ length: 14 }, (_, k) => {
  const x = 60 + 40 * Math.sin(n / 9 + k) + k * 6;
  const y = 120 + 25 * Math.cos(n / 7 + k * 2) + k * 9;
  return { frame: n, x, y, X: x, Y: y, size: 60, strength: 40, left: x - 4, right: x + 4, top: y - 4, bottom: y + 4, long: 9, slim: 5, lean: 0, tail: -4, nose: 4 };
}));

test("somebody walking about for a minute doesn't keep it looking for minutes", () => {
  const began = performance.now();
  F.flightsIn(busy(1800), 270, 480);
  const long = performance.now() - began;
  assert.ok(long < 15_000, `${Math.round(long)} ms`);
});

/** @param {Record<string, any>} [how] */
function saving({ save = async () => ({ ok: true, value: { id: "f1" } }), saveFilm = async () => ({ ok: true, value: true }) } = {}) {
  /** @type {any[]} */
  const sent = [];
  /** @type {any[]} */
  const told = [];
  const saver = F.createSaver({ save: (/** @type {any} */ one) => (sent.push(["flight", one.note]), save()), saveFilm: (/** @type {string} */ id, /** @type {any} */ film) => (sent.push(["film", id, film]), saveFilm()) }, (/** @type {any} */ one) => told.push(one));
  return { saver, sent, now: () => told.at(-1) };
}

test("a film that didn't get there is tried again on its own, without saving the flight twice", async () => {
  let works = false;
  const { saver, sent, now } = saving({ saveFilm: async () => (works ? { ok: true, value: true } : { ok: false, words: "The disk's full." }) });
  await saver.save(0, { note: "a" }, "strip");
  assert.deepEqual([now().now, now().done.has(0)], ["film", true]);
  assert.match(now().trouble, /^The numbers are saved.*The disk's full\.$/);
  works = true;
  await saver.save(0, { note: "a" }, "strip");
  assert.deepEqual([sent, now().now, now().trouble], [[["flight", "a"], ["film", "f1", "strip"], ["film", "f1", "strip"]], "no", null]);
});

test("leaving while it saves still sends the film, and its answer never touches the next video", async () => {
  /** @type {(out: any) => void} */
  let answer = () => undefined;
  const { saver, sent, now } = saving({ save: () => new Promise((done) => (answer = done)), saveFilm: async () => ({ ok: false, words: "Away." }) });
  const first = saver.save(0, { note: "a" }, "strip");
  saver.fresh();
  answer({ ok: true, value: { id: "f1" } });
  await first;
  assert.deepEqual([now(), sent.length], [F.notSaving, 2]);
  const second = saver.save(0, { note: "b" }, null);
  answer({ ok: true, value: { id: "f2" } });
  await second;
  assert.deepEqual(sent.at(-1), ["flight", "b"], "not the last video's film");
});

test("a film that failed is let go when a new video's opened", async () => {
  const { saver, sent } = saving({ saveFilm: async () => ({ ok: false, words: "Away." }) });
  await saver.save(0, { note: "a" }, "strip");
  saver.fresh();
  await saver.save(0, { note: "b" }, null);
  assert.deepEqual(sent.at(-1), ["flight", "b"]);
});

test("Save waits for the film, says so once it's saved, and opens again when a number changes", () => {
  assert.deepEqual(F.saveSays("no", true, undefined, "a"), { words: "Cutting out the flight...", off: true });
  assert.deepEqual(F.saveSays("no", false, undefined, "a"), { words: "Save this flight", off: false });
  assert.deepEqual(F.saveSays("no", false, undefined, null), { words: "Save this flight", off: true });
  assert.deepEqual(F.saveSays("no", false, "a", "a"), { words: "Saved", off: true });
  assert.deepEqual(F.saveSays("no", false, "a", "b"), { words: "Save as another", off: false });
  assert.deepEqual(F.saveSays("film", false, "a", "a"), { words: "Try the film again", off: false });
});

const jpeg = (/** @type {number} */ size) => Uint8Array.from({ length: size }, (_, n) => [0xff, 0xd8, 0xff][n] ?? n % 200);
const strip = { width: 360, height: 640, frames: [{ seconds: -0.1, x: NaN, y: NaN, jpeg: jpeg(40) }, { seconds: 0, x: 0.25, y: 0.5, jpeg: jpeg(70) }] };

test("a packed film is one the hub takes, comes back the same, and a broken one isn't opened", () => {
  const bytes = F.packed(strip);
  assert.deepEqual(api.readFilm(Buffer.from(bytes)), { frames: 2, width: 360, height: 640, bytes: bytes.length });
  const back = F.unpacked(bytes);
  assert.deepEqual([back.width, back.height, back.frames.map((/** @type {any} */ one) => one.jpeg.length), back.frames[1].x, Number.isNaN(back.frames[0].x)], [360, 640, [40, 70], 0.25, true]);
  assert.deepEqual([F.unpacked(bytes.subarray(0, bytes.length - 1)), F.unpacked(new Uint8Array(40)), F.unpacked(new Uint8Array(3))], [null, null, null]);
});

test("a film is held still and big enough for the whole path, with the mark where the thing was", () => {
  const still = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const moved = [1, 0, -50, 0, 1, 0, 0, 0, 1];
  const out = F.steadied({ width: 200, height: 100 }, [still, still, moved], [0, 1, 2], new Map([[2, { x: 190, y: 50 }]]), 640);
  near(out.frames[2].move.e - out.frames[1].move.e, 50 * out.frames[1].move.a, 0.01, "the picture that moved is slid back");
  assert.ok(out.width > out.height * 2, "it's wider than the video, to fit a path that left the first view");
  const mark = out.frames[2].mark;
  assert.ok(mark !== null && mark.x > 0.8 && mark.x < 1);
  assert.equal(out.frames[0].mark, null);
});

const sums = { distance: 2.43219, air: 0.63333, speed: 4.1049, angle: -0.04, release: 1.52222, top: 1.6, glide: null, steepest: 40.04, dropAt: 0.2, landSpeed: 5, spread: 0.2 };
const point = (/** @type {number} */ n) => [n / 30, n * 0.1, 1.5 - n * 0.001, null, -0.01];
const whole = (/** @type {number} */ many) => ({ at: "2027-01-01T12:00:00.000Z", craft: null, craftId: null, note: "flaps flatter", view: "side", launch: { by: "launcher", pull: 10, angle: null }, fps: 30, landing: 0, ...F.tidy({ path: Array.from({ length: many }, (_, n) => point(n)), sums }) });

test("what the page saves is what the hub takes, and a long flight is thinned to fit with both its ends kept", () => {
  assert.notEqual(api.readFlight(whole(20)), null);
  const long = whole(900);
  assert.equal(long.path.length, 400);
  assert.deepEqual([long.path[0][0], long.path[399][0]], [0, Number((899 / 30).toFixed(4))]);
  assert.notEqual(api.readFlight(long), null);
  assert.equal(api.readFlight({ ...whole(20), path: Array.from({ length: 900 }, (_, n) => point(n)) }), null, "or the hub would turn it away");
  assert.deepEqual([long.sums.distance, long.sums.angle, long.sums.glide], [2.432, 0, null]);
});

test("the numbers file has a line for each picture and blanks for what couldn't be told", () => {
  assert.equal(F.csvOf({ view: "side", path: [[0, 0, 1.5, null, -3], [0.033, 0.13, 1.49, null, null]] }), "seconds,metres forward,metres above floor,metres sideways,nose degrees\n0,0,1.5,,-3\n0.033,0.13,1.49,,\n");
});

test("a save that got no answer is tried again under the same key, and one that was answered isn't", async () => {
  /** @type {{ path: string, method: string, key: string | null }[]} */
  const asked = [];
  let answer = () => /** @type {Promise<Response>} */ (Promise.reject(new Error("away")));
  const hub = F.createFlightsHub(async (/** @type {string} */ path, /** @type {RequestInit} */ init) => {
    asked.push({ path, method: init.method ?? "GET", key: new Headers(init.headers).get("Save-Key") });
    return answer();
  });
  const flight = whole(20);
  assert.deepEqual(await hub.save(flight), { ok: false, words: F.offlineWords, answered: false });
  answer = async () => Response.json({ flight: { id: "a" } }, { status: 201 });
  assert.equal((await hub.save(flight)).ok, true);
  assert.equal((await hub.save(flight)).ok, true);
  assert.deepEqual(asked.map(({ path, method }) => `${method} ${path}`), Array(3).fill("POST /api/flights"));
  assert.ok(asked[0].key !== null && asked[0].key === asked[1].key && asked[1].key !== asked[2].key, JSON.stringify(asked));
  for (const [status, said, words] of /** @type {[number, unknown, string][]} */ ([[401, {}, F.lostWords], [423, {}, F.lockedWords], [409, { error: "Guest mode is on" }, "Guest mode is on."], [500, "x", F.oddWords]])) {
    answer = async () => Response.json(said, { status });
    assert.equal((await hub.list()).words, words);
  }
  answer = async () => new Response("nonsense");
  assert.equal((await hub.film("a")).ok, false, "a film that isn't one is a failure, not an empty screen");
});

test("the reader gives up on a video at Cancel, a new pick or a worker that stops, and never answers for an old one", async () => {
  /** @type {any[]} */
  const workers = [];
  const reader = F.createReader(() => {
    const one = { sent: /** @type {any[]} */ ([]), ended: false, onmessage: null, onerror: null, postMessage: (/** @type {any} */ said) => one.sent.push(said), terminate: () => (one.ended = true) };
    workers.push(one);
    return one;
  });
  const first = reader.read(new Blob(["a"]), () => undefined);
  const second = reader.read(new Blob(["b"]), () => undefined);
  assert.deepEqual([await first, workers[0].ended], [{ why: "cancelled" }, true]);
  workers[0].onmessage({ data: { kind: "failed", why: "odd" } });
  workers[1].onmessage({ data: { kind: "found", found: { times: [0] } } });
  assert.deepEqual(await second, { times: [0] });
  const still = reader.still(3);
  const film = reader.film([0], [], 0);
  workers[1].onmessage({ data: { kind: "still", id: workers[1].sent[1].id, picture: "here" } });
  assert.equal(await still, "here");
  workers[1].onerror();
  assert.deepEqual([await film, workers[1].ended, await reader.still(1)], [null, true, null]);
});

test("two flights closer than they can be measured are too close to call", () => {
  const one = (/** @type {string} */ name, /** @type {number} */ distance) => ({ name, distance, spread: 0.2 });
  assert.match(F.betweenWords(one("Flight A", 3), one("Flight B", 3.2)), /^Too close to call/);
  assert.equal(F.betweenWords(one("Flight A", 3), one("Flight B", 4)), "Flight B went 1.0 m further than Flight A.");
  assert.deepEqual([F.throwWords(1), F.throwWords(12), F.throwWords(-5), F.metres(-0.001)], ["level", "12° up", "5° down", "0.00 m"]);
});
