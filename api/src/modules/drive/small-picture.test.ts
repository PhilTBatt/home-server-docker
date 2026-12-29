import assert from "node:assert/strict";
import { test } from "node:test";
import { apart, biggestBytes, mostSide, plain, sameView, smallLong, smallOf, smallShort, somethingMoved, type Small } from "./small-picture.js";
import { jpegOf } from "./test-jpeg.js";

type Box = { from: readonly number[]; to: readonly number[]; shade: number };
type Eye = { x: number; y: number; turn: number };
type Room = { wide: number; deep: number; floor: number; walls: number[]; boxes: Box[]; eye: Eye };
type Light = { gain?: number; offset?: number; cloud?: number; bands?: number; noise?: number; quality?: number };

const fromElsewhere =
  "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0//wAARCAAwAEADASIAAhEBAxEB/8QAFwABAQEBAAAAAAAAAAAAAAAAAAcEBv/EABQQAQAAAAAAAAAAAAAAAAAAAAD/xAAZAQEBAAMBAAAAAAAAAAAAAAAABAMFBgL/xAAbEQEAAgIDAAAAAAAAAAAAAAAAFGETFWKh4f/aAAwDAQACEQMRAD8A5MBUwAALAA1a4ABHxqFEumbW8uvWUagl0a3l16qwj49RrRZqWAR8I1mamoBC6AABlAbhzAAD/9k=";
const wide = 160;
const high = 120;
const rooms = Array.from({ length: 20 }, (_, i) => roomOf(i + 1));

function chance(seed: number): () => number {
  let at = seed >>> 0;
  return () => {
    at = (at + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(at ^ (at >>> 15), 1 | at);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

function roomOf(seed: number): Room {
  const next = chance(seed);
  const span = (low: number, top: number) => low + (top - low) * next();
  const room = { wide: span(3, 6), deep: span(3, 6), floor: span(0.15, 0.6), walls: [0, 1, 2, 3].map(() => span(0.45, 0.8)) };
  const eye = { x: span(0.8, room.wide - 0.8), y: span(0.8, room.deep - 0.8), turn: span(0, 2 * Math.PI) };
  const boxes = Array.from({ length: 9 }, () => {
    const [across, deep, tall] = [span(0.3, 1.6), span(0.3, 0.9), span(0.3, 1.9)];
    const [x, y] = [span(0, room.wide - across), span(0, room.deep - deep)];
    return { from: [x, y, 0], to: [x + across, y + deep, tall], shade: span(0.08, 0.85) };
  }).filter(({ from, to }) => from[0]! > eye.x + 0.45 || to[0]! < eye.x - 0.45 || from[1]! > eye.y + 0.45 || to[1]! < eye.y - 0.45);
  const hung = [0, 1, 2, 3].map((side) => {
    const [across, along] = side < 2 ? [room.deep, room.wide] : [room.wide, room.deep];
    const [start, end, low, top] = [span(0.1, 0.6) * across, span(0.65, 0.95) * across, span(0.1, 1.2), span(1.4, 2)];
    const [back, front] = side % 2 === 0 ? [along - 0.03, along] : [0, 0.03];
    return { from: side < 2 ? [back, start, low] : [start, back, low], to: side < 2 ? [front, end, top] : [end, front, top], shade: span(0.1, 0.9) };
  });
  return { ...room, boxes: [...boxes, ...hung], eye };
}

function seen({ wide: far, deep, floor, walls, boxes }: Room, eye: Eye, extra: readonly Box[] = []): Float32Array {
  const out = new Float32Array(wide * high);
  const long = wide / 2 / Math.tan((32.5 * Math.PI) / 180);
  const [cos, sin] = [Math.cos(eye.turn), Math.sin(eye.turn)];
  const from = [eye.x, eye.y, 0.16];
  const all = [{ from: [0, 0, 0], to: [far, deep, 2.4], shade: 0 }, ...boxes, ...extra];
  for (let i = 0; i < out.length; i += 1) {
    const side = ((i % wide) + 0.5 - wide / 2) / long;
    const way = [cos - side * sin, sin + side * cos, 0.05 - (Math.floor(i / wide) + 0.5 - high / 2) / long];
    let best = Infinity;
    let shade = 0;
    all.forEach((box, which) => {
      let [near, out, face] = [-Infinity, Infinity, 0];
      let end = 0;
      for (let k = 0; k < 3; k += 1) {
        const one = (box.from[k]! - from[k]!) / way[k]!;
        const two = (box.to[k]! - from[k]!) / way[k]!;
        if (Math.min(one, two) > near) [near, face] = [Math.min(one, two), k];
        if (Math.max(one, two) < out) [out, end] = [Math.max(one, two), k];
      }
      if (which === 0) [best, shade] = [out, end === 2 ? (way[2]! < 0 ? floor : 0.85) : 0.16 + way[2]! * out < 0.1 ? 0.9 : walls[2 * end + (way[end]! > 0 ? 1 : 0)]!];
      else if (near > 0 && near <= out && near < best) [best, shade] = [near, box.shade * [1, 0.85, 1.1][face]!];
    });
    out[i] = 235 * Math.min(1, shade * (0.75 + 0.35 / (1 + best * 0.3)));
  }
  return out;
}

function shot(view: Float32Array, seed: number, { gain = 1, offset = 0, cloud = 0, bands = 0, noise = 4, quality = 60 }: Light = {}): Small {
  const next = chance(seed);
  const small = smallOf(jpegOf(wide, high, (x, y) => view[y * wide + x]! * gain * (1 - (cloud * x) / wide) * (1 + bands * Math.sin((y / high) * 6 * Math.PI + seed)) + offset + noise * (2 * next() - 1), { quality, colour: true }));
  assert.ok(small);
  return small;
}

const ahead = (eye: Eye, much: number): Eye => ({ ...eye, x: eye.x + much * Math.cos(eye.turn), y: eye.y + much * Math.sin(eye.turn) });
const turned = (eye: Eye, degrees: number): Eye => ({ ...eye, turn: eye.turn + (degrees * Math.PI) / 180 });

function standing(eye: Eye, degrees: number, far: number, across: number, tall: number, shade: number): Box {
  const { x, y } = ahead(turned(eye, degrees), far);
  return { from: [x - across / 2, y - across / 2, 0], to: [x + across / 2, y + across / 2, tall], shade };
}

function place(bytes: Buffer, kind: number): number {
  let at = 2;
  while (bytes[at + 1] !== kind) at += 2 + bytes.readUInt16BE(at + 2);
  return at;
}

function changed(bytes: Buffer, at: number, ...values: number[]): Buffer {
  const copy = Buffer.from(bytes);
  copy.set(values, at);
  return copy;
}

const slope = (x: number, y: number) => 40 + x / 4 + y / 8;

test("a picture comes out as a small grid of how bright each part is, whatever its colours, its shape and its restart markers", () => {
  for (const options of [{}, { colour: true }, { colour: true, split: [2, 1] as const }, { colour: true, split: [1, 1] as const }, { restart: 3 }, { colour: true, restart: 1 }, { colour: true, quality: 95, restart: 40 }])
    for (const [across, tall] of [[640, 480], [160, 120], [480, 640], [331, 243]] as const) {
      const small = smallOf(jpegOf(across, tall, slope, options));
      assert.ok(small, JSON.stringify([options, across, tall]));
      assert.deepEqual([small.wide, small.high, small.light.length], [...(across > tall ? [smallLong, smallShort] : [smallShort, smallLong]), smallLong * smallShort]);
      small.light.forEach((value, i) => assert.ok(Math.abs(value - slope((((i % small.wide) + 0.5) * across) / small.wide, ((Math.floor(i / small.wide) + 0.5) * tall) / small.high)) <= 3, JSON.stringify([options, across, tall, i, value])));
    }
});

test("one made by another program, with its own tables, reads the same as that program reads it", () => {
  const small = smallOf(Buffer.from(fromElsewhere, "base64"));
  assert.ok(small);
  [[5, 5, 57], [25, 5, 213], [5, 19, 73], [25, 19, 57]].forEach(([x, y, light]) => assert.ok(Math.abs(small.light[y! * small.wide + x!]! - light!) <= 1));
});

test("what a camera leaves before or after the end mark does no harm", () => {
  const whole = jpegOf(wide, high, slope, { colour: true });
  const small = smallOf(whole);
  assert.ok(small);
  assert.deepEqual(smallOf(Buffer.concat([whole, Buffer.alloc(300)])), small);
  assert.deepEqual(smallOf(Buffer.concat([whole.subarray(0, -2), Buffer.from([0, 0, 0, 0, 0, 0xff, 0xff, 0xd9])])), small);
});

test("anything it can't read for certain is no picture at all", () => {
  const whole = jpegOf(wide, high, slope, { colour: true });
  const frame = place(whole, 0xc0);
  const scan = place(whole, 0xda);
  const steps = place(whole, 0xdb);
  const codes = place(whole, 0xc4);
  assert.ok(smallOf(whole) && smallOf(jpegOf(mostSide, 16, slope)));
  const bad: Record<string, Buffer> = {
    empty: Buffer.alloc(0),
    "not a picture": Buffer.from("<html>no camera here</html>"),
    "only a start": Buffer.from([0xff, 0xd8]),
    progressive: changed(whole, frame + 1, 0xc2),
    arithmetic: changed(whole, frame + 1, 0xc9),
    "twelve bits": changed(whole, frame + 4, 12),
    "no height": changed(whole, frame + 5, 0, 0),
    "no width": changed(whole, frame + 7, 0, 0),
    "far too big": changed(whole, frame + 5, (mostSide + 8) >> 8, (mostSide + 8) & 255),
    "bigger than what's there": changed(whole, frame + 5, 0, high + 16),
    "two colours": changed(whole, frame + 9, 2),
    "no sampling": changed(whole, frame + 11, 0),
    "colour finer than light": changed(whole, frame + 11, 0x11, 0, 2, 0x22),
    "red, green and blue": changed(changed(whole, frame + 10, 82, 0x22, 0, 71, 0x11, 1, 66), scan + 5, 82, 0, 71, 0x11, 66),
    "red, green and blue by its label": Buffer.concat([whole.subarray(0, frame), Buffer.from([0xff, 0xee, 0, 14]), Buffer.from("Adobe\0d\0\0\0\0\0", "latin1"), whole.subarray(frame)]),
    "a scan of something else": changed(whole, scan + 5, 9),
    "part of a scan": changed(whole, scan + 11, 0, 5),
    "a table that isn't there": changed(whole, scan + 6, 0x33),
    "steps that aren't there": changed(whole, frame + 12, 3),
    "a step of nothing": changed(whole, steps + 5, 0),
    "more codes than there's room for": Buffer.concat([changed(changed(whole, codes + 3, 36), codes + 14, 5).subarray(0, codes + 33), Buffer.from([12, 13, 14, 15, 16]), whole.subarray(codes + 33)]),
    "too wide by a block": jpegOf(mostSide + 8, 16, slope),
    "smaller than a camera's": jpegOf(8, 8, slope),
    "a table past its end": changed(whole, codes + 20, 200),
    "a length of nothing": changed(whole, steps + 2, 0, 0),
    "no tables": Buffer.concat([whole.subarray(0, 2), whole.subarray(frame, frame + 19), whole.subarray(scan)]),
    "two frames": Buffer.concat([whole.subarray(0, frame), whole.subarray(frame, frame + 19), whole.subarray(frame)]),
    "no end": whole.subarray(0, -2),
    "too many bytes": Buffer.concat([whole, Buffer.alloc(biggestBytes)]),
  };
  for (const [why, bytes] of Object.entries(bad)) assert.equal(smallOf(bytes), null, why);
});

test("the label a picture program leaves, and steps written two bytes long, read as they should", () => {
  const whole = jpegOf(wide, high, slope);
  const steps = place(whole, 0xdb);
  const long = Buffer.concat([Buffer.from([0xff, 0xdb, 0, 131, 0x10]), Buffer.from(Array.from(whole.subarray(steps + 5, steps + 69), (step) => [0, step]).flat())]);
  const label = Buffer.concat([Buffer.from([0xff, 0xee, 0, 14]), Buffer.from("Adobe\0d\0\0\0\0\u0001", "latin1")]);
  assert.ok(smallOf(whole));
  assert.deepEqual(smallOf(Buffer.concat([whole.subarray(0, steps), label, long, whole.subarray(steps + 69)])), smallOf(whole));
});

test("a restart marker that's missing or out of turn is no picture", () => {
  const whole = jpegOf(wide, high, slope, { restart: 10 });
  const second = whole.indexOf(Buffer.from([0xff, 0xd1]));
  assert.ok(second > 0 && smallOf(whole));
  assert.equal(smallOf(changed(whole, second + 1, 0xd2)), null);
  assert.equal(smallOf(Buffer.concat([whole.subarray(0, second), whole.subarray(second + 2)])), null);
});

test("one that was cut short, at any byte, is no picture", () => {
  const whole = jpegOf(96, 72, (x, y) => 128 + 90 * Math.sin(x / 5) * Math.cos(y / 7), { colour: true, restart: 4 });
  assert.ok(smallOf(whole));
  for (let long = 0; long < whole.length; long += 1) assert.equal(smallOf(whole.subarray(0, long)), null, String(long));
});

test("thousands of broken pictures never throw, never hang and never give half a grid", () => {
  const next = chance(9);
  const wholes = [{}, { colour: true }, { colour: true, restart: 2 }, { restart: 5 }].map((options) => jpegOf(96, 72, (x, y) => 128 + 90 * Math.sin(x / 5) * Math.cos(y / 7), options));
  let read = 0;
  for (let i = 0; i < 6000; i += 1) {
    const bytes = Buffer.from(wholes[i % 4]!);
    for (let flips = 1 + Math.floor(next() * 6); flips > 0; flips -= 1) bytes[Math.floor(next() ** (i % 3 === 0 ? 3 : 1) * bytes.length)] = i % 5 === 0 ? 0xff : Math.floor(next() * 256);
    const small = smallOf(i % 7 === 0 ? bytes.subarray(Math.floor(next() * 4), Math.floor(next() * bytes.length)) : bytes);
    if (small === null) continue;
    read += 1;
    assert.deepEqual([small.wide * small.high, small.light.length], [smallLong * smallShort, smallLong * smallShort]);
  }
  assert.ok(read > 0 && read < 5000, String(read));
});

test("one made to waste time doesn't: endless tables, and a huge size with hardly anything in it", () => {
  const whole = jpegOf(wide, high, slope);
  const codes = place(whole, 0xc4);
  const frame = place(whole, 0xc0);
  const table = whole.subarray(codes, codes + 2 + whole.readUInt16BE(codes + 2));
  const huge = Buffer.concat([changed(whole, frame + 5, mostSide >> 8, 0, mostSide >> 8, 0).subarray(0, -2), Buffer.alloc(biggestBytes - whole.length)]);
  const began = performance.now();
  assert.equal(smallOf(Buffer.concat([whole.subarray(0, 2), ...Array.from({ length: Math.floor((biggestBytes - 2) / table.length) }, () => table)])), null);
  assert.equal(smallOf(Buffer.concat([whole.subarray(0, 2), Buffer.alloc(biggestBytes - 2, 0xff)])), null);
  assert.equal(smallOf(huge), null);
  assert.ok(performance.now() - began < 2000);
});

test("two pictures from where he stands are the same view, through noise, a cloud, the camera's own exposure and lights that flicker", () => {
  const lights: Record<string, Light> = { noise: { noise: 12 }, squashed: { noise: 8, quality: 35 }, brighter: { gain: 1.25 }, darker: { gain: 0.8 }, lifted: { offset: 8 }, cloud: { gain: 1.05, cloud: 0.2 }, bands: { bands: 0.08 } };
  rooms.forEach((room, i) => {
    const view = seen(room, room.eye);
    const dim = i % 4 === 0 ? 0.35 : 1;
    const first = shot(view, i, { gain: dim });
    for (const [name, light] of Object.entries(lights)) {
      const far = apart(first, shot(view, i + 100, { ...light, gain: (light.gain ?? 1) * dim }));
      assert.ok(far < sameView && far < somethingMoved, JSON.stringify([i, name, far]));
    }
  });
});

test("a window that's washed out in one picture and not in the other is no difference", () => {
  const view = Float32Array.from({ length: wide * high }, (_, i) => (i % wide < 40 && i < 40 * wide ? 250 : 60 + 60 * Math.sin((i % wide) / 9) ** 2));
  assert.ok(apart(shot(view, 1), shot(view, 2, { gain: 1.3 })) < sameView);
});

test("a turn of 30 degrees is another view in every room, and 12 cm forward is in most of them, bare as they are", () => {
  let moved = 0;
  rooms.forEach((room, i) => {
    const first = shot(seen(room, room.eye), i);
    for (const degrees of [30, -30]) assert.ok(apart(first, shot(seen(room, turned(room.eye, degrees)), i + 200, { gain: 1.15 })) > sameView, JSON.stringify([i, degrees]));
    if (apart(first, shot(seen(room, ahead(room.eye, 0.12)), i + 300, { gain: 1.1 })) > sameView) moved += 1;
  });
  assert.ok(moved >= rooms.length - 3, String(moved));
});

test("a dog, or somebody's legs, coming into a third of the view is something that moved", () => {
  rooms.forEach((room, i) => {
    const view = seen(room, room.eye);
    const first = shot(view, i);
    const middle = [-20, 0, 20][i % 3]!;
    for (const [name, boxes] of Object.entries({ dog: [standing(room.eye, middle, 0.44, 0.22, 0.35, 0.02)], legs: [standing(room.eye, middle - 5, 0.44, 0.1, 1.2, 0.02), standing(room.eye, middle + 13, 0.44, 0.1, 1.2, 0.02)] })) {
      const far = apart(first, shot(seen(room, room.eye, boxes), i + 400, { gain: 1.1 }));
      assert.ok(far > somethingMoved, JSON.stringify([i, name, far]));
    }
  });
});

test("so is a dog further off, wherever there's clear floor to see it on", () => {
  let clear = 0;
  rooms.forEach((room, i) => {
    const view = seen(room, room.eye);
    const later = seen(room, room.eye, [standing(room.eye, [-20, 0, 20][i % 3]!, 0.9, 0.22, 0.35, 0.02)]);
    if (view.filter((value, at) => Math.abs(value - later[at]!) > 20).length < view.length / 25) return;
    clear += 1;
    const far = apart(shot(view, i), shot(later, i + 500));
    assert.ok(far > somethingMoved && far < 0.25, JSON.stringify([i, far]));
  });
  assert.ok(clear >= rooms.length / 2, String(clear));
});

test("how far apart two views are doesn't depend on which came first, and is all the way when their shapes differ", () => {
  const [one, other] = rooms.map((room, i) => shot(seen(room, room.eye), i));
  assert.equal(apart(one!, one!), 0);
  assert.equal(apart(one!, other!), apart(other!, one!));
  assert.ok(apart(one!, other!) > 0.1 && apart(one!, other!) <= 1);
  assert.equal(apart(one!, smallOf(jpegOf(high, wide, slope))!), 1);
  assert.equal(apart({ wide: 0, high: 0, light: new Uint8Array(0) }, { wide: 0, high: 0, light: new Uint8Array(0) }), 1);
});

test("the dark, a hand and a wall over the lens are nothing to see; a room is, even a dim one", () => {
  const next = chance(4);
  const noisy = (light: (x: number, y: number) => number) => smallOf(jpegOf(wide, high, (x, y) => light(x, y) + 12 * (next() - 0.5), { colour: true }))!;
  assert.equal(plain(noisy(() => 3)), true);
  assert.equal(plain(noisy((x, y) => (x < 12 && y < 12 ? 200 : 4))), true);
  assert.equal(plain(noisy((x, y) => 40 + (25 * x) / wide + (10 * y) / high)), true);
  assert.equal(plain(noisy((x, y) => 150 * (1 - 0.35 * ((x / wide - 0.5) ** 2 + (y / high - 0.4) ** 2)))), true);
  assert.equal(plain(noisy(() => 255)), true);
  rooms.forEach((room, i) => [1, 0.35].forEach((gain) => assert.equal(plain(shot(seen(room, room.eye), i, { gain })), false, JSON.stringify([i, gain]))));
});
