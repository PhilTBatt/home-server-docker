import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { createJarvisDesk } from "../wall/jarvis.js";
import { cardOnlyPages, isPageId } from "../wall/pages.js";
import { gestureBodyLimit, wand } from "./routes.js";
import { createWand, flickNeedsPage, gestureKinds, gestureWrong, handsKinds, handsWrong, mostGestures, moveWrong, readGesture, readMove, touchKinds, touchWrong, twistNeedsTurns } from "./wand.js";

type Random = { next: () => number; int: (low: number, high: number) => number; pick: <T>(list: readonly T[]) => T; chance: (share: number) => boolean; range: (low: number, high: number) => number };

const seed = 452;
const scale = 1;

function randomFrom(start: number): Random {
  let state = start >>> 0;
  const next = () => {
    state = (state + 0x9e3779b9) >>> 0;
    let mixed = state ^ (state >>> 16);
    mixed = Math.imul(mixed, 0x21f0aaad);
    mixed ^= mixed >>> 15;
    mixed = Math.imul(mixed, 0x735a2d97);
    mixed ^= mixed >>> 15;
    return (mixed >>> 0) / 4294967296;
  };
  return {
    next,
    int: (low, high) => low + Math.floor(next() * (high - low + 1)),
    pick: (list) => list[Math.floor(next() * list.length)],
    chance: (share) => next() < share,
    range: (low, high) => low + (high - low) * next(),
  };
}

const edgeNumbers = [0, -0, 1, -1, 0.5, NaN, Infinity, -Infinity, 1e308, -1e308, 5e-324, -5e-324, Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER + 1, -1e-300, 0.2, 0.19999999999999998, 5, 5.000000000000001, 8, 8.000000000000002, -8, 4, -4.000000000000001, 2, -2.0000000000000004, 3, 1.0000000000000002, 2 ** 31, 1e21] as const;
const oddStrings = ["", " ", "1", "NaN", "grab", "Grab", "grab ", "let-go", "stretch", "stretch-end", "spin", "rest", "press", "release", "pause", "resume", "tap", "twist", "swipe", "pinch", "next", "back", "server", "__proto__", "constructor", "prototype", "\u0000", "\ud800", "‮grab", "gr​ab", "\u{1f590}", "a".repeat(600)] as const;
const oddKeys = ["__proto__", "constructor", "prototype", "polluted", "seq", "kind", "x", "y", "vx", "vy", "zoom", "turn", "turns", "speed", "page", "way", "extra", ""] as const;
const allKinds = [...gestureKinds, ...touchKinds, ...handsKinds, "flick", "aim", "wake", "Grab", "grab ", ""] as const;

function own(into: Record<string, unknown>, key: string, value: unknown): void {
  Object.defineProperty(into, key, { value, enumerable: true, writable: true, configurable: true });
}

function anyPrimitive(random: Random): unknown {
  const roll = random.int(0, 9);
  if (roll === 0) return null;
  if (roll === 1) return random.chance(0.5);
  if (roll === 2) return undefined;
  if (roll <= 5) return random.pick(edgeNumbers);
  if (roll === 6) return random.range(-10, 10);
  return random.pick(oddStrings);
}

function anyValue(random: Random, depth = 0): unknown {
  const roll = random.int(0, 9);
  if (depth > 3 || roll < 4) return anyPrimitive(random);
  if (roll < 7) return Array.from({ length: random.int(0, 4) }, () => anyValue(random, depth + 1));
  const made: Record<string, unknown> = random.chance(0.05) ? Object.create(null) : {};
  for (let keys = random.int(0, 6); keys > 0; keys -= 1) own(made, random.pick(oddKeys), anyValue(random, depth + 1));
  return made;
}

function edge(random: Random, least: number, most: number): number {
  return random.chance(0.25) ? random.pick([least, most, (least + most) / 2, least <= 0 && most >= 0 ? -0 : least]) : random.range(least, most);
}

function validBody(random: Random): Record<string, unknown> {
  const seq = random.chance(0.1) ? random.pick([0, Number.MAX_SAFE_INTEGER, 1]) : random.int(0, 1e9);
  const kind = random.pick(allKinds);
  if (kind === "let-go") return { seq, kind, vx: edge(random, -8, 8), vy: edge(random, -8, 8) };
  if (kind === "spin") return { seq, kind, speed: edge(random, -4, 4) };
  if (kind === "stretch") return { seq, kind, zoom: edge(random, 0.2, 5), turn: edge(random, -2, 2), x: edge(random, -1, 1), y: edge(random, -1, 1) };
  if (kind === "twist") return { seq, kind, turns: edge(random, -1, 1) };
  if (kind === "pinch") return { seq, kind, zoom: edge(random, 1, 3), x: edge(random, -1, 1), y: edge(random, -1, 1) };
  if (kind === "swipe") return { seq, kind, way: random.pick(["next", "back"]) };
  if (kind === "flick-up") return { seq, kind, page: random.pick(["server", "weather", "map", "nope", "Server"]) };
  return { seq, kind };
}

function within(value: unknown, least: number, most: number): boolean {
  return typeof value === "number" && Number.isFinite(value) && value >= least && value <= most;
}

function shouldTake(body: unknown, touch: boolean, hands: boolean): boolean {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return false;
  const given = body as Record<string, unknown>;
  const keys = Object.keys(given).sort().join(",");
  if (!(typeof given.seq === "number" && Number.isSafeInteger(given.seq) && given.seq >= 0)) return false;
  const kind = given.kind;
  if (kind === "tap" || kind === "flick-down" || kind === "hold-start" || kind === "hold-end") return keys === "kind,seq";
  if (kind === "flick-up") return keys === "kind,page,seq" && isPageId(given.page) && !cardOnlyPages.includes(given.page as string);
  if (kind === "twist") return keys === "kind,seq,turns" && within(given.turns, -1, 1);
  if (touch && kind === "swipe") return keys === "kind,seq,way" && (given.way === "next" || given.way === "back");
  if (touch && kind === "pinch") return keys === "kind,seq,x,y,zoom" && within(given.zoom, 1, 3) && within(given.x, -1, 1) && within(given.y, -1, 1);
  if (!hands) return false;
  if (kind === "grab" || kind === "press" || kind === "release" || kind === "pause" || kind === "resume" || kind === "stretch-end" || kind === "rest") return keys === "kind,seq";
  if (kind === "let-go") return keys === "kind,seq,vx,vy" && within(given.vx, -8, 8) && within(given.vy, -8, 8);
  if (kind === "spin") return keys === "kind,seq,speed" && within(given.speed, -4, 4);
  if (kind === "stretch") return keys === "kind,seq,turn,x,y,zoom" && within(given.zoom, 0.2, 5) && within(given.turn, -2, 2) && within(given.x, -1, 1) && within(given.y, -1, 1);
  return false;
}

function zeroed(value: unknown): unknown {
  if (typeof value === "number") return value === 0 ? 0 : value;
  if (typeof value === "object" && value !== null) return Object.fromEntries(Object.entries(value).map(([key, one]) => [key, zeroed(one)]));
  return value;
}

const reasons = [gestureWrong, flickNeedsPage, twistNeedsTurns, touchWrong, handsWrong];
const prototypeNames = Object.getOwnPropertyNames(Object.prototype).sort();

function clean(): void {
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
  assert.deepEqual(Object.getOwnPropertyNames(Object.prototype).sort(), prototypeNames);
}

test("any gesture body at all, with HANDS and WALL_TOUCH on or off, is taken exactly when the contract says so, as given, and otherwise refused with one of the plain reasons", () => {
  const random = randomFrom(seed);
  let taken = 0;
  for (let at = 0; at < 6_000 * scale; at += 1) {
    const roll = random.int(0, 9);
    const body: unknown = roll < 4 ? validBody(random) : roll < 8 ? { ...validBody(random) } : anyValue(random);
    if (roll >= 4 && roll < 8) {
      const changed = body as Record<string, unknown>;
      if (random.chance(0.5)) own(changed, random.pick(oddKeys), anyPrimitive(random));
      else delete changed[random.pick(Object.keys(changed))];
    }
    for (const touch of [false, true]) {
      for (const hands of [false, true]) {
        const read = readGesture(body, touch, hands);
        const expected = shouldTake(body, touch, hands);
        assert.equal(!("refused" in read), expected, `${JSON.stringify(body)} touch ${touch} hands ${hands}: ${JSON.stringify(read)}`);
        if ("refused" in read) assert.ok(reasons.includes(read.refused), read.refused);
        else {
          taken += 1;
          assert.deepEqual(zeroed(read), zeroed(body));
          for (const [key, value] of Object.entries(read)) if (key !== "seq") assert.ok(!Object.is(value, -0), `${key} came back as -0`);
        }
      }
    }
  }
  assert.ok(taken > 1_000, `${taken} taken`);
  clean();
});

test("with HANDS off every hand kind is refused, press and release included, however well-formed, and with it on each is taken", () => {
  const random = randomFrom(seed + 1);
  for (let at = 0; at < 2_000 * scale; at += 1) {
    const kind = random.pick(handsKinds);
    let body = validBody(random);
    while (body.kind !== kind) body = validBody(random);
    for (const touch of [false, true]) {
      assert.deepEqual(readGesture(body, touch, false), { refused: gestureWrong });
      assert.ok(!("refused" in readGesture(body, touch, true)), JSON.stringify(body));
    }
  }
});

test("raw gesture text with duplicate keys, __proto__ and constructor keys, numbers past the edges and odd unicode never gets past the reader wrongly or pollutes anything", () => {
  const random = randomFrom(seed + 2);
  const texts = [
    '{"seq":1,"kind":"grab","kind":"rest"}',
    '{"seq":1,"kind":"stretch-end","kind":"grab","seq":2}',
    '{"seq":1,"kind":"let-go","vx":1,"vy":1,"vx":9}',
    '{"seq":1,"kind":"let-go","vx":9,"vy":1,"vx":1}',
    '{"__proto__":{"polluted":true},"seq":1,"kind":"grab"}',
    '{"seq":1,"kind":"grab","__proto__":{"kind":"rest"}}',
    '{"constructor":{"prototype":{"polluted":true}},"seq":1,"kind":"grab"}',
    '{"seq":1e309,"kind":"grab"}',
    '{"seq":-0,"kind":"grab"}',
    '{"seq":1,"kind":"spin","speed":1e309}',
    '{"seq":1,"kind":"spin","speed":-1e-400}',
    '{"seq":1,"kind":"stretch","zoom":1,"turn":0,"x":0,"y":0,"y":2}',
    '{"seq":1,"kind":"\\u0067rab"}',
    '{"seq":1,"kind":"gr\\u200bab"}',
    '{"seq":1,"kind":"\\ud800"}',
    '{"seq":9007199254740993,"kind":"grab"}',
    '{"seq":1.0,"kind":"press"}',
    '{"seq":1.5,"kind":"press"}',
    '[{"seq":1,"kind":"grab"}]',
  ];
  for (let at = 0; at < 1_000 * scale; at += 1) {
    const text = random.chance(0.4) ? random.pick(texts) : JSON.stringify(validBody(random)).replace(/,/, random.pick([',"seq":-1,', ',"kind":"rest",', ',"__proto__":{"x":1},', ",", ',"x":1e999,']));
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      continue;
    }
    for (const hands of [false, true]) {
      const read = readGesture(parsed, false, hands);
      assert.equal(!("refused" in read), shouldTake(parsed, false, hands), text);
    }
  }
  clean();
});

test("any move body is either a move on the wall or refused with the one plain reason, and pollutes nothing", () => {
  const random = randomFrom(seed + 3);
  for (let at = 0; at < 4_000 * scale; at += 1) {
    const base: Record<string, unknown> = { seq: random.chance(0.9) ? random.int(0, 1e9) : random.pick(edgeNumbers), x: random.chance(0.8) ? edge(random, -1, 1) : random.pick(edgeNumbers), y: random.chance(0.8) ? edge(random, -1, 1) : random.pick(edgeNumbers) };
    const body = random.chance(0.2) ? anyValue(random) : base;
    if (body === base && random.chance(0.2)) own(base, random.pick(oddKeys), anyPrimitive(random));
    const read = readMove(body);
    if ("refused" in read) assert.equal(read.refused, moveWrong);
    else {
      assert.deepEqual(Object.keys(read).sort(), ["seq", "x", "y"]);
      assert.ok(Number.isSafeInteger(read.seq) && read.seq >= 0 && within(read.x, -1, 1) && within(read.y, -1, 1));
      assert.ok(!Object.is(read.x, -0) && !Object.is(read.y, -0));
    }
  }
  clean();
});

function wallCouldRead(gesture: Record<string, unknown>): boolean {
  const keys = Object.keys(gesture).sort().join(",");
  if (!Number.isSafeInteger(gesture.seq) || (gesture.seq as number) < 1) return false;
  const kind = gesture.kind;
  if (kind === "grab" || kind === "press" || kind === "release" || kind === "pause" || kind === "resume" || kind === "stretch-end" || kind === "rest" || kind === "tap" || kind === "flick-down" || kind === "hold-start" || kind === "hold-end") return keys === "kind,seq";
  if (kind === "let-go") return keys === "kind,seq,vx,vy" && within(gesture.vx, -8, 8) && within(gesture.vy, -8, 8);
  if (kind === "spin") return keys === "kind,seq,speed" && within(gesture.speed, -4, 4);
  if (kind === "stretch") return keys === "kind,seq,turn,x,y,zoom" && within(gesture.zoom, 0.2, 5) && within(gesture.turn, -2, 2) && within(gesture.x, -1, 1) && within(gesture.y, -1, 1);
  if (kind === "twist") return keys === "kind,seq,turns" && within(gesture.turns, -1, 1);
  if (kind === "flick-up") return keys === "kind,page,seq" && isPageId(gesture.page);
  return false;
}

test("whatever gestures and moves the wand takes, in any order and at any pace, what it shows the wall is always something the wall's reader can take", () => {
  const random = randomFrom(seed + 4);
  for (let run = 0; run < 30 * scale; run += 1) {
    const kept = createWand({ activeMs: random.pick([0, 3_000]) });
    let at = random.int(0, 1e12);
    let lastSeq = 0;
    for (let step = 0; step < 200; step += 1) {
      at += random.pick([0, 1, 5, 50, 100, 1_000, 20_000, -5]);
      if (random.chance(0.4)) {
        const move = readMove({ seq: random.int(0, 300), x: edge(random, -1, 1), y: edge(random, -1, 1) });
        if (!("refused" in move)) kept.move(move, at);
      } else {
        const gesture = readGesture(validBody(random), true, true);
        if (!("refused" in gesture)) kept.gesture({ ...gesture, seq: random.int(0, 300) }, at, () => random.chance(0.05));
      }
      const view = kept.view(random.chance(0.5) ? -1 : random.int(-1, kept.seq() + 2), at);
      assert.ok(view.seq >= lastSeq);
      lastSeq = view.seq;
      assert.ok(view.gestures.length <= mostGestures);
      assert.ok(within(view.x, -1, 1) && within(view.y, -1, 1) && typeof view.active === "boolean");
      for (const gesture of view.gestures) if (!touchKinds.includes(gesture.kind as (typeof touchKinds)[number])) assert.ok(wallCouldRead(gesture), JSON.stringify(gesture));
    }
    kept.close();
  }
});

async function buildApp(hands: boolean) {
  const clock = { at: 1_000_000 };
  const app = Fastify();
  app.register(wand, { on: true, touch: false, hands, desk: createJarvisDesk(), privatePages: [], mode: () => null, pageDetails: {}, wand: createWand(), now: () => clock.at, waitMs: 0, tallyMs: 60_000 });
  await app.ready();
  return { app, clock };
}

test("the gesture route answers hostile raw bodies with a 4xx and never a 5xx, turns a 1 MB body away quickly, and its feed shows only what the wall can read", async () => {
  const random = randomFrom(seed + 5);
  for (const hands of [false, true]) {
    const { app, clock } = await buildApp(hands);
    try {
      const statuses = new Map<number, number>();
      for (let at = 0; at < 150 * scale; at += 1) {
        clock.at += random.pick([0, 20, 120, 1_000]);
        const roll = random.int(0, 9);
        const payload = roll < 5 ? JSON.stringify(validBody(random)) : roll < 7 ? JSON.stringify(anyValue(random)) ?? "null" : random.pick(['{"__proto__":{"polluted":true},"seq":1,"kind":"grab"}', '{"constructor":{"prototype":{"polluted":true}},"seq":1,"kind":"grab"}', '{"seq":1,"kind":"grab","kind":"rest"}', "{", "", "null", "[".repeat(400), '{"seq":1e999,"kind":"grab"}', "\ud800", '{"seq":1,"kind":"grab"}'.padEnd(gestureBodyLimit + 1, " ")]);
        const reply = await app.inject({ method: "POST", url: "/wand/gesture", payload, headers: { "content-type": random.chance(0.95) ? "application/json" : random.pick(["text/plain", "application/x-www-form-urlencoded"]) } });
        statuses.set(reply.statusCode, (statuses.get(reply.statusCode) ?? 0) + 1);
        assert.ok(reply.statusCode < 500, `${reply.statusCode} for ${payload.slice(0, 100)}`);
        assert.ok([200, 400, 403, 409, 413, 415, 429].includes(reply.statusCode), `${reply.statusCode} for ${payload.slice(0, 100)}`);
      }
      assert.ok((statuses.get(200) ?? 0) > 5 && (statuses.get(400) ?? 0) > 10, JSON.stringify([...statuses]));
      const feed = (await app.inject({ method: "GET", url: "/wall/wand?after=-1" })).json() as { gestures: Record<string, unknown>[] };
      for (const gesture of feed.gestures) assert.ok(wallCouldRead(gesture), JSON.stringify(gesture));
      if (!hands) for (const gesture of feed.gestures) assert.ok(!handsKinds.includes(gesture.kind as (typeof handsKinds)[number]));
      for (const payload of ["[".repeat(1_000_000), JSON.stringify({ seq: 1, kind: "grab", pad: "x".repeat(1_000_000) })]) {
        const started = performance.now();
        const reply = await app.inject({ method: "POST", url: "/wand/gesture", payload, headers: { "content-type": "application/json" } });
        assert.equal(reply.statusCode, 413);
        assert.ok(performance.now() - started < 1_000, "a 1 MB body is turned away quickly");
      }
    } finally {
      await app.close();
    }
  }
  clean();
});
