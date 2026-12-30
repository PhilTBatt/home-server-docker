// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { extraOf, isNunchuk, pushOf, readNunchuk } from "./drive-sticks.js";
import { buttons } from "./drive-shared.js";
import { createHost, gadget } from "./drive-nunchuk-rig.js";
import { browsers, homeScreenHears } from "./nunchuk-phone-rig.js";

const says = [0x05, 0x01, 0x09, 0x05, 0xa1, 0x01, 0x05, 0x09, 0x19, 0x01, 0x29, 0x10, 0x15, 0x00, 0x25, 0x01, 0x75, 0x01, 0x95, 0x10, 0x81, 0x02, 0x05, 0x01, 0x09, 0x30, 0x09, 0x31, 0x09, 0x32, 0x09, 0x35, 0x15, 0x81, 0x25, 0x7f, 0x75, 0x08, 0x95, 0x04, 0x81, 0x02, 0xc0];

/** @param {number[]} bytes */
function readSays(bytes) {
  /** @type {Record<number, number>} */
  let global = {};
  /** @type {number[]} */
  let usages = [];
  let range = [0, 0];
  let bits = 0;
  let open = 0;
  const fields = [];
  for (let at = 0; at < bytes.length;) {
    const head = bytes[at] ?? 0;
    const long = [0, 1, 2, 4][head & 3] ?? 0;
    let value = 0;
    for (let i = 0; i < long; i += 1) value |= (bytes[at + 1 + i] ?? 0) << (8 * i);
    const tag = head & 0xfc;
    if (tag === 0x14 || tag === 0x24) value = (value << 24) >> 24;
    if ([0x04, 0x14, 0x24, 0x74, 0x94].includes(tag)) global[tag] = value;
    else if (tag === 0x08) usages.push(value);
    else if (tag === 0x18) range = [value, range[1] ?? 0];
    else if (tag === 0x28) range = [range[0] ?? 0, value];
    else if (tag === 0xa0) {
      open += 1;
      fields.push({ page: global[0x04], opens: usages });
      usages = [];
    } else if (tag === 0xc0) open -= 1;
    else if (tag === 0x80) {
      fields.push({ page: global[0x04], uses: usages.length > 0 ? usages : range, low: global[0x14], high: global[0x24], size: global[0x74], count: global[0x94], flags: value, at: bits });
      bits += (global[0x74] ?? 0) * (global[0x94] ?? 0);
      usages = [];
      range = [0, 0];
    }
    at += 1 + long;
  }
  return { fields, bits, open };
}

test("set to work the whole phone, what it says it is over USB, byte by byte: the Pico's own serial port as it was, then a game controller with sixteen buttons and four axes", () => {
  const host = createHost();
  assert.ok(host.start());
  const before = structuredClone(host.found);
  assert.deepEqual(before.names, ["MicroPython", "Board in FS mode"]);
  host.type("\r\x01");
  host.go(50);
  host.type(gadget(`
MINE["options"]["hubonly"] = False
def move(now):
    return lean(now, 4, 30, 1.2), 0, 0, 0, between(now, 2.8, 3.1), between(now, 2.4, 2.6), between(now, 3.4, 6)
`));
  host.hub(3);
  host.type("\x04");
  assert.ok(host.until(() => host.state.text.includes("began"), 20000), host.state.text.slice(-400));
  const began = host.now();
  host.go(7600);

  const { device, whole, names, reports } = host.found;
  assert.deepEqual(names, ["MicroPython", "Home Hub Nunchuk"]);
  assert.deepEqual(device, before.device.map((byte, i) => (i === 12 ? 1 : byte)), "the same board to Thonny, with a version of its own");
  assert.deepEqual(before.device.slice(8, 12), [0x8a, 0x2e, 0x05, 0x00]);
  const hid = [9, 4, 2, 0, 1, 3, 0, 0, 0, 9, 0x21, 0x11, 0x01, 0, 1, 0x22, says.length, 0, 7, 5, 0x83, 3, 8, 0, 8];
  assert.deepEqual(whole.slice(before.whole.length), hid);
  assert.deepEqual(whole.slice(0, before.whole.length), before.whole.map((byte, i) => (i === 2 ? whole.length : i === 4 ? 3 : byte)));
  assert.deepEqual(host.found.says, says);
  assert.deepEqual(readSays(says), {
    open: 0,
    bits: 48,
    fields: [
      { page: 1, opens: [5] },
      { page: 9, uses: [1, 16], low: 0, high: 1, size: 1, count: 16, flags: 2, at: 0 },
      { page: 1, uses: [0x30, 0x31, 0x32, 0x35], low: -127, high: 127, size: 8, count: 4, flags: 2, at: 16 },
    ],
  });

  const read = reports.map(({ at, bytes }) => ({ at: at - began, down: (bytes[0] ?? 0) | (bytes[1] ?? 0) << 8, axes: bytes.slice(2).map((byte) => (byte << 24) >> 24) }));
  assert.ok(reports.every((one) => one.bytes.length === 6));
  assert.ok(read.length > 40, `${read.length} reports with no Wi-Fi anywhere`);
  for (const one of read) assert.ok(Math.abs(one.axes[3] ?? 0) > 20 && Math.abs(one.axes[3] ?? 0) < 60, "a beat no browser rounds away and no wall takes for a push of a stick");
  for (let i = 1; i < read.length; i += 1) assert.notEqual(read[i]?.axes[3], read[i - 1]?.axes[3], "every report has a new beat");
  assert.ok(read.slice(1).every((one, i) => one.at - (read[i]?.at ?? 0) < 250), "and there's never long between two");
  const pushed = read.filter((one) => pushOf((one.axes[3] ?? 0) / 127) !== 0);
  assert.ok(pushed.length >= 3 && pushed.every((one) => one.at > 2750 && one.at < 3250), "the stick's up and down go in the beat");
  assert.equal(Math.max(...pushed.map((one) => pushOf((one.axes[3] ?? 0) / 127))), 1);
  const held = read.filter((one) => (one.down & 1 << 7) !== 0);
  assert.ok(held.length > 20 && held.every((one) => one.at > 3300 && one.at < 6300));
  assert.ok(Math.min(...held.map((one) => one.axes[1] ?? 0)) < -60, "pushing is up on the stick");
  assert.deepEqual([...new Set(read.map((one) => one.down))], [0, 1 << 6, 1 << 7], "a tap of C, then Z");

  host.hub(0);
  const at = host.state.text.length;
  const seen = reports.length;
  assert.ok(host.until(() => host.state.text.slice(at).includes("I am nunchuk-1"), 30000), "with Wi-Fi about it goes on to join the hub");
  host.go(1000);
  assert.ok(host.found.reports.length > seen + 5);
  assert.ok(!host.state.text.slice(at).includes("would post"), "it's one or the other: nothing over the Wi-Fi while it's plugged in");
  for (const gpio of [9, 10, 13, 14]) host.input(gpio, 1);
  host.go(300);
  const quiet = host.found.reports.length;
  for (const gpio of [9, 10, 13, 14]) {
    host.input(gpio, 0);
    host.go(60);
    host.input(gpio, 1);
    host.go(340);
  }
  const beats = host.found.reports.slice(quiet).map((one) => (((one.bytes[5] ?? 0) << 24) >> 24));
  const extras = beats.map((beat) => extraOf({ id: "Nunchuk", index: 0, mapping: "", axes: [0, 0, 0, beat / 127], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }));
  assert.deepEqual(extras.filter((one, i) => one !== 0 && one !== extras[i - 1]), [1, 2, 4, 8], "each extra button is one press, in the beat's own sizes");
  assert.ok(beats.every((beat, i) => beat !== beats[i - 1] && Math.abs(beat) > 20 && Math.abs(beat) < 60 && pushOf(beat / 127) === 0), "the beat goes on, and to an older page it's a stick at rest");
  assert.ok(host.found.reports.slice(quiet).every((one) => one.bytes[0] === 0 && one.bytes[1] === 0), "and never a button Android would take for Back or OK");
  host.state.awake = false;
  assert.ok(host.until(() => host.state.text.slice(at).includes('"kind": "nunchuk"'), 5000), "pulled out, or the laptop asleep, it goes over to the Wi-Fi");
});

test("a laptop that wakes up late, with no Wi-Fi anywhere, still finds a controller", () => {
  const host = createHost();
  assert.ok(host.start());
  host.type("\r\x01");
  host.go(50);
  host.type(gadget(`
def move(now):
    return 0, 0, 0, 0, 0, False, now > 6
`));
  host.hub(3);
  host.type("\x04");
  assert.ok(host.until(() => host.state.text.includes("began"), 25000), host.state.text.slice(-400));
  host.state.awake = false;
  host.go(4500);
  const from = host.found.reports.length;
  host.state.awake = true;
  host.go(3500);
  const reports = host.found.reports.slice(from);
  assert.ok(reports.length > 20, `${reports.length} reports once it woke`);
  assert.ok(reports.some((one) => ((one.bytes[0] ?? 0) & 0x80) !== 0), "and Z goes");
});

test("holding C as it starts leaves the USB as it was, so a mistake there can always be got past", () => {
  const host = createHost();
  assert.ok(host.start());
  const whole = host.found.whole;
  host.type("\r\x01");
  host.go(50);
  host.type(gadget(`
def move(now):
    return 0, 0, 0, 0, 0, now < 2, False
`));
  host.type("\x04");
  assert.ok(host.until(() => host.state.text.includes("without the USB part"), 25000), host.state.text.slice(-400));
  host.go(1000);
  assert.deepEqual([host.found.whole, host.found.reports.length, host.state.resets], [whole, 0, 1]);
});

const hubSays = [0x05, 0x01, 0x09, 0x05, 0xa1, 0x01, 0x05, 0x09, 0x19, 0x01, 0x29, 0x10, 0x15, 0x00, 0x25, 0x01, 0x75, 0x01, 0x95, 0x10, 0x81, 0x02, 0x05, 0x01, 0x09, 0x30, 0x09, 0x31, 0x09, 0x32, 0x09, 0x35, 0x09, 0x37, 0x09, 0x38, 0x15, 0x81, 0x25, 0x7f, 0x75, 0x08, 0x95, 0x06, 0x81, 0x02, 0x05, 0x02, 0x09, 0xc4, 0x09, 0xc5, 0x95, 0x02, 0x81, 0x02, 0xc0];

/** @param {string} code @param {number} hub */
function begun(code, hub) {
  const host = createHost();
  assert.ok(host.start());
  host.type("\r\x01");
  host.go(50);
  host.type(gadget(`\n${code}`));
  host.hub(hub);
  for (const gpio of [9, 10, 13, 14]) host.input(gpio, 1);
  host.type("\x04");
  assert.ok(host.until(() => host.state.text.includes("began"), 25000), host.state.text.slice(-400));
  return host;
}

/** @param {string} set */
function everything(set) {
  const host = begun(`${set}
def move(now):
    return lean(now, 8.5, 34, 1.4) - lean(now, 10, 34, 1.4), lean(now, 11.5, 34, 1.4) - lean(now, 13, 34, 1.4), 0, 0, 1 if between(now, 5.6, 5.9) else -1 if between(now, 6.4, 6.7) else 0, between(now, 2.4, 2.6) or between(now, 3.2, 4.5) or between(now, 5.2, 7), between(now, 8, 14.8)
`, 3);
  host.go(14500);
  return { ...host.found, reports: host.found.reports.map((one) => one.bytes) };
}

test("as it comes, nothing it does reaches a phone's home screen, and set to work the whole phone, tilting and C both do", () => {
  const { names, device, whole, says: said, reports } = everything("");
  assert.equal(names.at(-1), "Home Hub Nunchuk, hub only");
  assert.deepEqual(device.slice(12, 14), [2, 1], "a version of its own, so a computer looks again");
  assert.deepEqual(said, hubSays);
  assert.deepEqual(readSays(said), {
    open: 0,
    bits: 80,
    fields: [
      { page: 1, opens: [5] },
      { page: 9, uses: [1, 16], low: 0, high: 1, size: 1, count: 16, flags: 2, at: 0 },
      { page: 1, uses: [0x30, 0x31, 0x32, 0x35, 0x37, 0x38], low: -127, high: 127, size: 8, count: 6, flags: 2, at: 16 },
      { page: 2, uses: [0xc4, 0xc5], low: -127, high: 127, size: 8, count: 2, flags: 2, at: 64 },
    ],
  });
  assert.deepEqual(whole.slice(-25), [9, 4, 2, 0, 1, 3, 0, 0, 0, 9, 0x21, 0x11, 0x01, 0, 1, 0x22, hubSays.length, 0, 7, 5, 0x83, 3, 16, 0, 8]);
  assert.ok(reports.length > 200 && reports.every((one) => one.length === 10));
  assert.deepEqual(homeScreenHears(said, reports), []);

  for (const [browser, seenBy] of Object.entries(browsers)) {
    const seen = reports.map((bytes) => seenBy(names.at(-1) ?? "", said, bytes));
    assert.ok(seen.every((pad) => isNunchuk(pad.id)), browser);
    assert.ok(seen.every((pad) => pad.axes[0] === 0 && pad.axes[1] === 0), `${browser}: the two axes a page from before this drives by stay in the middle`);
    const read = seen.map((pad) => readNunchuk(pad));
    const presses = read.map((one) => one.buttons).filter((one, i, all) => one !== 0 && one !== all[i - 1]);
    assert.deepEqual(presses, [buttons.swap, buttons.menu, buttons.faster, buttons.slower], browser);
    assert.ok(read.every((one) => one.y === 0), `${browser}: the stick's at rest whenever C isn't using it`);
    const held = read.filter((one) => one.go);
    assert.ok(held.length > 80 && read.slice(0, 20).every((one) => !one.go), browser);
    const ways = held.map((one) => (one.drive > 0.7 ? "ahead" : one.drive < -0.7 ? "back" : one.slide > 0.7 ? "right" : one.slide < -0.7 ? "left" : "")).filter((one) => one !== "");
    assert.deepEqual(ways.filter((one, i) => one !== ways[i - 1]), ["ahead", "back", "right", "left"], browser);
    assert.ok(read.every((one) => one.extra === undefined), browser);
    assert.deepEqual([held.at(-1)?.drive, held.at(-1)?.slide], [0, 0], `${browser}: held level is still`);
  }

  const old = everything('MINE["options"]["hubonly"] = False');
  assert.equal(old.names.at(-1), "Home Hub Nunchuk");
  assert.deepEqual([...new Set(homeScreenHears(old.says, old.reports))].sort(), ["Down", "Left", "OK", "Right", "Up"]);
});

test("the setting changed on the phone is taken up at the next start, whichever way it was kept", () => {
  for (const [was, now] of [["True", "False"], ["False", "True"]]) {
    const host = begun(`
MINE["options"]["hubonly"] = ${was}
socket.PRETEND["GET /api/gadgets/mine"] = dict(MINE, options={"tilt": True, "hubonly": ${now}})
def move(now):
    return 0, 0, 0, 0, 0, False, now > 14
`, 0);
    assert.ok(host.until(() => host.state.text.includes("I am nunchuk-1"), 40000), host.state.text.slice(-400));
    host.go(4000);
    assert.equal(host.found.names.at(-1), now === "True" ? "Home Hub Nunchuk, hub only" : "Home Hub Nunchuk");
    const from = host.found.reports.length;
    host.go(12000);
    const reports = host.found.reports.slice(from);
    assert.ok(reports.length > 50 && reports.every((one) => one.bytes.length === (now === "True" ? 10 : 6)), "and it goes on talking");
    assert.ok(reports.some((one) => ((one.bytes[0] ?? 0) & 0x80) !== 0), "and Z goes");
  }
});

test("an extra button pressed as C is held never shares a report with the menu, so neither's lost", () => {
  const host = begun(`
def move(now):
    return 0, 0, 0, 0, 0, any(between(now, n, n + 1.2) for n in range(4, 21, 2)), False
`, 3);
  host.go(4800);
  for (let n = 0; n < 9; n += 1) {
    host.go(n === 0 ? 0 : 1625);
    host.input(9, 0);
    host.go(80);
    host.input(9, 1);
    host.go(320);
  }
  host.go(1500);
  const seenBy = browsers["Chrome on a phone"];
  assert.ok(seenBy);
  const read = host.found.reports.map((one) => readNunchuk(seenBy(host.found.names.at(-1) ?? "", host.found.says, one.bytes)));
  const extras = read.filter((one, i) => one.extra === 1 && read[i - 1]?.extra !== 1), menus = read.filter((one, i) => one.buttons === buttons.menu && read[i - 1]?.buttons !== buttons.menu);
  assert.deepEqual([menus.length, extras.length], [9, 9]);
  const times = host.found.reports.map((one) => one.at);
  for (const [i, one] of read.entries()) if (one.extra === 1 && read[i - 1]?.extra !== 1) {
    const over = read.findIndex((later, at) => at > i && later.extra === undefined);
    assert.ok((times[over] ?? 0) - (times[i] ?? 0) >= 90, `shown for ${(times[over] ?? 0) - (times[i] ?? 0)} ms, not cut short by the menu`);
  }
  assert.ok(read.every((one) => one.extra === undefined || one.buttons === 0));
});
