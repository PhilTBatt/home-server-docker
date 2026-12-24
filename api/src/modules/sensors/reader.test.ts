import assert from "node:assert/strict";
import { test } from "node:test";
import { mostUptime, readPost } from "./reader.js";

const good = { v: 1, board: "room", uptime: 120, readings: { temp: 21.46, humidity: 48.04, motion: true, light: 312.6 } };

test("a post in the contract's shape is taken, with only the readings that board has, rounded to what a sensor can tell", () => {
  assert.deepEqual(readPost(good), { board: "room", uptime: 120, readings: { temp: 21.5, humidity: 48, motion: true, light: 313 } });
  assert.deepEqual(readPost({ v: 1, board: "room-door", uptime: 0, readings: { open: false } }), { board: "room-door", uptime: 0, readings: { open: false } });
  assert.deepEqual(readPost({ v: 1, board: "filament-box", uptime: mostUptime, readings: { temp: -40, humidity: 100 } }), { board: "filament-box", uptime: mostUptime, readings: { temp: -40, humidity: 100 } });
  assert.deepEqual(readPost({ v: 1, board: "a", uptime: 1, readings: { temp: 85, humidity: 0, light: 100000 } })?.readings, { temp: 85, humidity: 0, light: 100000 });
  assert.deepEqual(readPost({ v: 1, board: "room-box", uptime: 1, readings: { temp: 21, humidity: 45, pressure: 1013.26, light: 150, motion: false } })?.readings, { temp: 21, humidity: 45, pressure: 1013.3, light: 150, motion: false });
  assert.deepEqual([readPost({ v: 1, board: "a", uptime: 1, readings: { pressure: 300 } })?.readings, readPost({ v: 1, board: "a", uptime: 1, readings: { pressure: 1100 } })?.readings], [{ pressure: 300 }, { pressure: 1100 }]);
});

test("anything else is refused whole: a wrong version, an extra key, a number out of range, a word where a number goes", () => {
  const odd: unknown[] = [
    null, undefined, "x", 5, [], [good],
    { ...good, v: 2 }, { ...good, v: "1" }, { board: "room", uptime: 1, readings: { temp: 1 } }, { ...good, extra: 1 }, { ...good, token: "x" },
    { ...good, board: "Room" }, { ...good, board: "" }, { ...good, board: "r".repeat(25) }, { ...good, board: "room box" }, { ...good, board: 5 }, { ...good, board: "../x" },
    { ...good, uptime: -1 }, { ...good, uptime: 1.5 }, { ...good, uptime: "120" }, { ...good, uptime: mostUptime + 1 }, { ...good, uptime: Number.NaN },
    { ...good, readings: {} }, { ...good, readings: null }, { ...good, readings: [] }, { ...good, readings: "warm" }, { ...good, readings: { temp: 20, co2: 400 } }, { ...good, readings: { pressure: 299.9 } }, { ...good, readings: { pressure: 1100.1 } }, { ...good, readings: { pressure: "1013" } }, { ...good, readings: { __proto__: null, constructor: 1 } },
    { ...good, readings: { temp: -40.1 } }, { ...good, readings: { temp: 85.1 } }, { ...good, readings: { temp: "21" } }, { ...good, readings: { temp: null } }, { ...good, readings: { temp: Number.POSITIVE_INFINITY } }, { ...good, readings: { temp: Number.NaN } }, { ...good, readings: { temp: true } },
    { ...good, readings: { humidity: -0.1 } }, { ...good, readings: { humidity: 100.1 } }, { ...good, readings: { humidity: [50] } },
    { ...good, readings: { light: -1 } }, { ...good, readings: { light: 100000.5 } }, { ...good, readings: { light: "bright" } },
    { ...good, readings: { motion: 1 } }, { ...good, readings: { motion: "true" } }, { ...good, readings: { open: 0 } }, { ...good, readings: { open: null } },
  ];
  for (const body of odd) assert.equal(readPost(body), null, JSON.stringify(body)?.slice(0, 90));
});

test("made-up bodies of every kind never get past it and never throw", () => {
  let seed = 20261222;
  const next = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed;
  };
  const pick = <T>(from: readonly T[]): T => from[next() % from.length];
  const scraps: unknown[] = [null, true, false, 0, 1, -1, 1e9, 21.5, -41, 86, 101, 100001, Number.NaN, Number.POSITIVE_INFINITY, "", "room", "1", [], {}, { temp: 20 }, [1], "x".repeat(30), undefined];
  const keys = ["v", "board", "uptime", "readings", "temp", "humidity", "motion", "light", "open", "extra", "__proto__", "constructor", "toString"];
  const fine: Record<string, () => unknown> = { temp: () => pick([-40, 0, 21.46, 85]), humidity: () => pick([0, 48.2, 100]), light: () => pick([0, 310.4, 100000]), motion: () => pick([true, false]), open: () => pick([true, false]) };
  let taken = 0;
  let refused = 0;
  for (let i = 0; i < 6000; i++) {
    const readings: Record<string, unknown> = {};
    for (let k = 1 + (next() % 3); k > 0; k--) {
      const key = pick(Object.keys(fine));
      readings[key] = fine[key]();
    }
    const body: Record<string, unknown> = { v: 1, board: pick(["room", "filament-box", "room-door", "a", "0-9"]), uptime: pick([0, 60, 86400]), readings };
    for (let changes = next() % 3; changes > 0; changes--) {
      const what = next() % 5;
      if (what === 0) body[pick(keys)] = pick(scraps);
      else if (what === 1) readings[pick(keys)] = pick(scraps);
      else if (what === 2) delete body[pick(["v", "board", "uptime", "readings"])];
      else if (what === 3) body.readings = pick(scraps);
      else delete readings[pick(Object.keys(readings).concat("temp"))];
    }
    const read = readPost(body);
    if (read === null) {
      refused++;
      continue;
    }
    taken++;
    assert.deepEqual(Object.keys(body).sort(), ["board", "readings", "uptime", "v"], JSON.stringify(body));
    assert.equal(body.v, 1);
    assert.match(read.board, /^[a-z0-9-]{1,24}$/);
    assert.ok(Number.isInteger(read.uptime) && read.uptime >= 0);
    const names = Object.keys(read.readings);
    assert.ok(names.length > 0 && names.every((name) => ["temp", "humidity", "motion", "light", "open"].includes(name)), JSON.stringify(read));
    assert.deepEqual(names.sort(), Object.keys(body.readings as object).sort(), "nothing is added or dropped");
    if (read.readings.temp !== undefined) assert.ok(read.readings.temp >= -40 && read.readings.temp <= 85);
    if (read.readings.humidity !== undefined) assert.ok(read.readings.humidity >= 0 && read.readings.humidity <= 100);
    if (read.readings.light !== undefined) assert.ok(read.readings.light >= 0 && read.readings.light <= 100000);
    for (const flag of [read.readings.motion, read.readings.open]) assert.ok(flag === undefined || typeof flag === "boolean");
  }
  assert.ok(taken > 500 && refused > 500, `${taken} taken, ${refused} refused`);
});
