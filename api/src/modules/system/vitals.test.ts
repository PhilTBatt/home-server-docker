import assert from "node:assert/strict";
import { test } from "node:test";
import type { BeszelHost, BeszelRead } from "../beszel/types.js";
import { celsiusIn, cpuLeastMs, cpuMostMs, cpuShare, cpuTimes, createVitals, loadOf, mostFileLength, mostSensors, ownSensor, sensorsKeptMs, swapIn, vitalsKeptMs, withVitals, type Vitals } from "./vitals.js";

const statOf = (busy: number, idle: number) => `cpu  ${busy} 0 0 ${idle} 0 0 0 0 0 0\ncpu0 ${busy} 0 0 ${idle} 0 0 0 0 0 0\nintr 12345 0 0\nctxt 999\n`;
const meminfo = "MemTotal:        7841236 kB\nMemFree:          412300 kB\nSwapCached:        10240 kB\nSwapTotal:       4194304 kB\nSwapFree:        3145728 kB\nDirty:               120 kB\n";
const loadavg = "0.52 1.10 0.98 2/1234 5678\n";

function machine() {
  const clock = { at: 1_000_000 };
  const files = new Map<string, string>([
    ["/proc/stat", statOf(1_000, 9_000)],
    ["/proc/loadavg", loadavg],
    ["/proc/meminfo", meminfo],
    ["/sys/class/hwmon/hwmon0/temp1_input", "41000\n"],
    ["/sys/class/hwmon/hwmon1/temp1_input", "58500\n"],
    ["/sys/class/hwmon/hwmon1/temp2_input", "47000\n"],
    ["/sys/class/thermal/thermal_zone0/temp", "52000\n"],
  ]);
  const folders = new Map<string, string[]>([
    ["/sys/class/thermal", ["cooling_device0", "thermal_zone0"]],
    ["/sys/class/hwmon", ["hwmon0", "hwmon1"]],
    ["/sys/class/hwmon/hwmon0", ["name", "temp1_input", "temp1_label", "temp1_crit"]],
    ["/sys/class/hwmon/hwmon1", ["temp1_input", "temp2_input", "fan1_input", "uevent"]],
  ]);
  const read: string[] = [];
  const listed: string[] = [];
  const vitals = createVitals({
    now: () => clock.at,
    read: async (path) => {
      read.push(path);
      const found = files.get(path);
      if (found === undefined) throw Object.assign(new Error(`ENOENT: no such file, open '${path}'`), { code: "ENOENT" });
      return found;
    },
    list: async (path) => {
      listed.push(path);
      const found = folders.get(path);
      if (found === undefined) throw Object.assign(new Error(`ENOENT: no such folder, scandir '${path}'`), { code: "ENOENT" });
      return found;
    },
  });
  const after = async (ms: number, busy?: number, idle?: number) => {
    clock.at += ms;
    if (busy !== undefined && idle !== undefined) files.set("/proc/stat", statOf(busy, idle));
    return vitals.read();
  };
  return { clock, files, folders, read, listed, vitals, after };
}

test("cpuTimes adds up the busy time and all the time from the first line of /proc/stat", () => {
  assert.deepEqual(cpuTimes("cpu  100 20 30 400 50 6 7 8 90 91\ncpu0 1 2 3 4 5 6 7 8 9 10\n"), { busy: 171, all: 621 });
});

test("cpuTimes reads the line for every core together, never one core's, wherever it sits", () => {
  assert.deepEqual(cpuTimes("cpu0 1 2 3 4 5 6 7 8 0 0\ncpu1 1 2 3 4 5 6 7 8 0 0\ncpu  10 0 0 90 0 0 0 0 0 0\n"), { busy: 10, all: 100 });
  assert.equal(cpuTimes("cpu0 1 2 3 4 5 6 7 8 0 0\ncpu1 1 2 3 4 5 6 7 8 0 0\n"), null);
});

test("cpuTimes counts waiting on the disk as time but not as busy, and a guest's time not at all", () => {
  assert.deepEqual(cpuTimes("cpu 0 0 0 100 900 0 0 0 5000 5000\n"), { busy: 0, all: 1_000 });
});

test("cpuTimes takes an old kernel's four numbers, with the rest as nothing", () => {
  assert.deepEqual(cpuTimes("cpu  5 6 7 8"), { busy: 18, all: 26 });
  assert.deepEqual(cpuTimes("cpu 5 6 7 8 9\n"), { busy: 18, all: 35 });
});

test("cpuTimes gives nothing for anything odd: no line, too few numbers, a minus, letters, a decimal, or a number too big to count", () => {
  for (const odd of ["", "intr 1 2 3\n", "cpu\n", "cpu  1 2 3\n", "cpu  1 2 -3 4\n", "cpu  1 2 three 4\n", "cpu  1.5 2 3 4\n", "cpu  1 2 3 99999999999999999999\n", "cpu\t1 2 3 4\n", " cpu 1 2 3 4\n", "CPU 1 2 3 4\n"]) {
    assert.equal(cpuTimes(odd), null, JSON.stringify(odd));
  }
});

test("cpuTimes only looks at the start of the file", () => {
  assert.deepEqual(cpuTimes(`${"x".repeat(mostFileLength - 20)}\ncpu 1 2 3 4\n`), { busy: 6, all: 10 });
  assert.equal(cpuTimes(`${"x".repeat(mostFileLength)}\ncpu 1 2 3 4\n`), null);
});

test("cpuShare is the busy part of the time that passed between two looks, as a percent to one decimal", () => {
  assert.equal(cpuShare({ busy: 100, all: 1_000 }, { busy: 150, all: 1_200 }), 25);
  assert.equal(cpuShare({ busy: 0, all: 0 }, { busy: 1, all: 3 }), 33.3);
  assert.equal(cpuShare({ busy: 0, all: 0 }, { busy: 2, all: 3 }), 66.7);
  assert.equal(cpuShare({ busy: 5, all: 10 }, { busy: 5, all: 20 }), 0);
  assert.equal(cpuShare({ busy: 5, all: 10 }, { busy: 15, all: 20 }), 100);
  assert.equal(cpuShare({ busy: 0, all: 0 }, { busy: 1, all: 2_000 }), 0.1);
});

test("cpuShare gives nothing when no time passed or the numbers went backwards", () => {
  assert.equal(cpuShare({ busy: 100, all: 1_000 }, { busy: 100, all: 1_000 }), null);
  assert.equal(cpuShare({ busy: 100, all: 1_000 }, { busy: 120, all: 900 }), null);
  assert.equal(cpuShare({ busy: 100, all: 1_000 }, { busy: 90, all: 1_100 }), null);
  assert.equal(cpuShare({ busy: 100, all: 1_000 }, { busy: 300, all: 1_100 }), null);
});

test("loadOf reads the three load averages", () => {
  assert.deepEqual(loadOf(loadavg), [0.52, 1.1, 0.98]);
  assert.deepEqual(loadOf("0.00 0.00 0.00 1/100 1\n"), [0, 0, 0]);
  assert.deepEqual(loadOf("12.34 105.60 7.00 33/2000 99999\n"), [12.34, 105.6, 7]);
});

test("loadOf gives nothing for a file that isn't three decimals and then more", () => {
  for (const odd of ["", "\n", "0.52 1.10\n", "0.52 1.10 0.98", "1 2 3 4/5 6\n", "-0.52 1.10 0.98 2/3 4\n", " 0.52 1.10 0.98 2/3 4\n", "0.52  1.10 0.98 2/3 4\n", "load 0.52 1.10 0.98 \n", "0.5a 1.10 0.98 2/3 4\n"]) {
    assert.equal(loadOf(odd), null, JSON.stringify(odd));
  }
});

test("swapIn turns the swap lines of /proc/meminfo into megabytes, in all and used", () => {
  assert.deepEqual(swapIn(meminfo), { totalMB: 4_096, usedMB: 1_024 });
  assert.deepEqual(swapIn("SwapTotal:       2097148 kB\nSwapFree:        2097148 kB\n"), { totalMB: 2_048, usedMB: 0 });
  assert.deepEqual(swapIn("SwapFree:              0 kB\nSwapTotal:          1536 kB\n"), { totalMB: 2, usedMB: 2 });
});

test("swapIn says none and none used for a server with no swap, which is an answer and not a gap", () => {
  assert.deepEqual(swapIn("MemTotal: 100 kB\nSwapTotal:             0 kB\nSwapFree:              0 kB\n"), { totalMB: 0, usedMB: 0 });
});

test("swapIn gives nothing when a line is missing, isn't in kB, or more is free than there is", () => {
  for (const odd of ["", "SwapTotal:       4194304 kB\n", "SwapFree:        3145728 kB\n", "SwapTotal: 4194304\nSwapFree: 3145728\n", "SwapTotal: 4194304 MB\nSwapFree: 3145728 MB\n", "SwapTotal: 100 kB\nSwapFree: 200 kB\n", "SwapTotal: -100 kB\nSwapFree: 0 kB\n", "SwapTotal: 99999999999999999999 kB\nSwapFree: 0 kB\n", "XSwapTotal: 100 kB\nXSwapFree: 50 kB\n"]) {
    assert.equal(swapIn(odd), null, JSON.stringify(odd));
  }
});

test("swapIn isn't fooled by SwapCached, which starts the same way", () => {
  assert.deepEqual(swapIn("SwapCached:      9999999 kB\nSwapTotal:          2048 kB\nSwapFree:           1024 kB\n"), { totalMB: 2, usedMB: 1 });
  assert.equal(swapIn("SwapCached:      9999999 kB\nSwapFree:           1024 kB\n"), null);
});

test("celsiusIn turns a sensor's thousandths of a degree into degrees", () => {
  assert.equal(celsiusIn("45000\n"), 45);
  assert.equal(celsiusIn("47500"), 47.5);
  assert.equal(celsiusIn("  61234 \n"), 61.234);
  assert.equal(celsiusIn("-5000\n"), -5);
  assert.equal(celsiusIn("1\n"), 0.001);
});

test("celsiusIn takes the coldest and hottest it believes, and nothing past them", () => {
  assert.equal(celsiusIn("150000"), 150);
  assert.equal(celsiusIn("-50000"), -50);
  assert.equal(celsiusIn("150001"), null);
  assert.equal(celsiusIn("-50001"), null);
  assert.equal(celsiusIn("9999999"), null);
});

test("celsiusIn gives nothing for exactly nought, which is a sensor that isn't there, or for anything that isn't a whole number", () => {
  for (const odd of ["0", "0\n", "-0", "000", "", "\n", "45.5", "45000 C", "hot", "+45000", "4 5000", "12345678", "45000\n46000\n", "NaN"]) {
    assert.equal(celsiusIn(odd), null, JSON.stringify(odd));
  }
});

test("the first read has the load, the swap and the hottest sensor, and no CPU yet as there is nothing to compare with", async () => {
  const { vitals } = machine();
  assert.deepEqual(await vitals.read(), { at: 1_000_000, cpu: null, load: [0.52, 1.1, 0.98], swap: { totalMB: 4_096, usedMB: 1_024 }, celsius: 58.5 });
});

test("it reads the three /proc files and every temperature file, the boards' before the zones', and nothing else", async () => {
  const { vitals, read, listed } = machine();
  await vitals.read();
  assert.deepEqual(read, ["/proc/stat", "/proc/loadavg", "/proc/meminfo", "/sys/class/hwmon/hwmon0/temp1_input", "/sys/class/hwmon/hwmon1/temp1_input", "/sys/class/hwmon/hwmon1/temp2_input", "/sys/class/thermal/thermal_zone0/temp"]);
  assert.deepEqual([...listed].sort(), ["/sys/class/hwmon", "/sys/class/hwmon/hwmon0", "/sys/class/hwmon/hwmon1", "/sys/class/thermal"]);
});

test("a folder or a file with a name that isn't a board's, a zone's or a temperature's is never opened", async () => {
  const { vitals, folders, read, listed } = machine();
  folders.set("/sys/class/thermal", ["thermal_zone0", "thermal_zone1234", "thermal_zone", "thermal_zone0/../../../etc", "xthermal_zone1"]);
  folders.set("/sys/class/hwmon", ["hwmon0", "hwmon", "hwmon1234", "../proc", "hwmon0x"]);
  folders.set("/sys/class/hwmon/hwmon0", ["temp1_input", "temp_input", "temp1234_input", "temp1_input.bak", "xtemp1_input", "../../../../etc/passwd"]);
  await vitals.read();
  assert.deepEqual(read.slice(3), ["/sys/class/hwmon/hwmon0/temp1_input", "/sys/class/thermal/thermal_zone0/temp"]);
  assert.deepEqual([...listed].sort(), ["/sys/class/hwmon", "/sys/class/hwmon/hwmon0", "/sys/class/thermal"]);
});

test("a read is kept for a moment: asks close together share one look at the files", async () => {
  const { vitals, read, clock } = machine();
  const first = vitals.read();
  clock.at += vitalsKeptMs - 1;
  const second = vitals.read();
  assert.equal(second, first);
  await second;
  assert.equal(read.filter((path) => path === "/proc/stat").length, 1);
  clock.at += 1;
  const third = await vitals.read();
  assert.equal(read.filter((path) => path === "/proc/stat").length, 2);
  assert.equal(third.at, 1_000_000 + vitalsKeptMs);
});

test("asks that arrive together before the files have answered share one read", async () => {
  const { vitals, read } = machine();
  const [one, two, three] = await Promise.all([vitals.read(), vitals.read(), vitals.read()]);
  assert.equal(one, two);
  assert.equal(two, three);
  assert.equal(read.filter((path) => path === "/proc/loadavg").length, 1);
});

test("the second read says how busy the processor was since the first", async () => {
  const { vitals, after } = machine();
  await vitals.read();
  assert.equal((await after(vitalsKeptMs, 1_250, 9_750)).cpu, 25);
  assert.equal((await after(vitalsKeptMs, 1_350, 10_650)).cpu, 10);
  assert.equal((await after(vitalsKeptMs, 1_350, 11_650)).cpu, 0);
  assert.equal((await after(vitalsKeptMs, 2_350, 11_650)).cpu, 100);
});

test("a look as far back as it will compare with still gives a share, and one any older gives none", async () => {
  const exact = machine();
  await exact.vitals.read();
  assert.equal((await exact.after(cpuMostMs, 2_000, 12_000)).cpu, 25);
  const late = machine();
  await late.vitals.read();
  assert.equal((await late.after(cpuMostMs + 1, 2_000, 12_000)).cpu, null);
  assert.equal((await late.after(vitalsKeptMs, 2_100, 12_100)).cpu, 50, "but it starts again from that look");
});

test("a share is only shown while it is new: after a long gap it is nothing again until there are two looks close together", async () => {
  const { vitals, after } = machine();
  await vitals.read();
  assert.equal((await after(vitalsKeptMs, 1_250, 9_750)).cpu, 25);
  assert.equal((await after(cpuMostMs + 1, 5_000, 50_000)).cpu, null);
  assert.equal((await after(vitalsKeptMs, 5_300, 50_700)).cpu, 30);
});

test("when the counters go backwards the share is nothing, never a made-up number, and the next look compares with the new counters", async () => {
  const { vitals, after } = machine();
  await vitals.read();
  assert.equal((await after(vitalsKeptMs, 1_250, 9_750)).cpu, 25);
  assert.equal((await after(vitalsKeptMs, 10, 90)).cpu, null);
  assert.equal((await after(vitalsKeptMs, 50, 150)).cpu, 40);
});

test("when the counters haven't moved the share is nothing", async () => {
  const { vitals, after } = machine();
  await vitals.read();
  assert.equal((await after(vitalsKeptMs, 1_000, 9_000)).cpu, null);
});

test("when the clock goes back the look is taken again and the share starts again from it", async () => {
  const { vitals, after, read } = machine();
  await vitals.read();
  assert.equal((await after(vitalsKeptMs, 1_250, 9_750)).cpu, 25);
  const back = await after(-60_000, 1_300, 9_800);
  assert.equal(read.filter((path) => path === "/proc/stat").length, 3);
  assert.deepEqual([back.at, back.cpu], [1_000_000 + vitalsKeptMs - 60_000, null]);
  assert.equal((await after(vitalsKeptMs, 1_400, 9_800)).cpu, 100);
});

test("a look closer to the last than the least it will compare over is not compared, and the older look is kept to compare with", async () => {
  assert.ok(cpuLeastMs < vitalsKeptMs);
  const { vitals, after, clock } = machine();
  await vitals.read();
  assert.equal((await after(vitalsKeptMs, 1_250, 9_750)).cpu, 25);
  clock.at -= 1;
  assert.equal((await after(0, 1_300, 9_800)).cpu, null, "the clock went back a touch, so it looks again");
  assert.equal((await after(cpuLeastMs - 1, 1_350, 9_850)).cpu, null, "the kept read is still in use");
});

test("a look that can't see /proc/stat keeps the last share while it is new, and the look after compares across the gap", async () => {
  const { vitals, after, files } = machine();
  await vitals.read();
  assert.equal((await after(vitalsKeptMs, 1_250, 9_750)).cpu, 25);
  files.delete("/proc/stat");
  const blind = await after(vitalsKeptMs);
  assert.equal(blind.cpu, 25);
  assert.deepEqual(blind.load, [0.52, 1.1, 0.98]);
  assert.equal((await after(vitalsKeptMs, 1_350, 10_650)).cpu, 10);
});

test("a /proc/stat that makes no sense is the same as one that can't be read", async () => {
  const { vitals, after, files, clock } = machine();
  files.set("/proc/stat", "cpu  one two three four\n");
  assert.equal((await vitals.read()).cpu, null);
  assert.equal((await after(vitalsKeptMs, 1_000, 9_000)).cpu, null);
  clock.at += vitalsKeptMs;
  files.set("/proc/stat", "");
  assert.equal((await vitals.read()).cpu, null);
  assert.equal((await after(vitalsKeptMs, 1_500, 9_500)).cpu, 50);
});

test("the heat is the hottest sensor that gives a believable number, whichever kind of file it is in", async () => {
  const { vitals, files, clock } = machine();
  files.set("/sys/class/thermal/thermal_zone0/temp", "71250\n");
  assert.equal((await vitals.read()).celsius, 71.25);
  clock.at += vitalsKeptMs;
  files.set("/sys/class/thermal/thermal_zone0/temp", "999000\n");
  files.set("/sys/class/hwmon/hwmon1/temp1_input", "0\n");
  files.set("/sys/class/hwmon/hwmon1/temp2_input", "warm\n");
  assert.equal((await vitals.read()).celsius, 41);
  clock.at += vitalsKeptMs;
  files.set("/sys/class/hwmon/hwmon0/temp1_input", "-12000\n");
  assert.equal((await vitals.read()).celsius, -12);
  clock.at += vitalsKeptMs;
  files.delete("/sys/class/hwmon/hwmon0/temp1_input");
  assert.equal((await vitals.read()).celsius, null);
});

test("a sensor that can't be read is left out and the rest still count", async () => {
  const { vitals, files } = machine();
  files.delete("/sys/class/hwmon/hwmon1/temp1_input");
  assert.equal((await vitals.read()).celsius, 52);
});

test("a machine with nothing to read gives nothing for each, and never throws", async () => {
  const vitals = createVitals({ now: () => 5, read: async () => { throw new Error("EACCES"); }, list: async () => { throw new Error("ENOENT"); } });
  assert.deepEqual(await vitals.read(), { at: 5, cpu: null, load: null, swap: null, celsius: null });
});

test("a file that can't be read fails only its own part", async () => {
  const { vitals, files, clock } = machine();
  files.delete("/proc/loadavg");
  assert.deepEqual(await vitals.read(), { at: 1_000_000, cpu: null, load: null, swap: { totalMB: 4_096, usedMB: 1_024 }, celsius: 58.5 });
  clock.at += vitalsKeptMs;
  files.set("/proc/loadavg", loadavg);
  files.delete("/proc/meminfo");
  assert.deepEqual(await vitals.read(), { at: 1_000_000 + vitalsKeptMs, cpu: null, load: [0.52, 1.1, 0.98], swap: null, celsius: 58.5 });
});

test("a read that answers with something that isn't text counts as nothing", async () => {
  const vitals = createVitals({ now: () => 5, read: (async () => Buffer.from("45000")) as never, list: async (path) => (path === "/sys/class/thermal" ? ["thermal_zone0"] : []) });
  assert.deepEqual(await vitals.read(), { at: 5, cpu: null, load: null, swap: null, celsius: null });
});

test("a missing folder of sensors leaves the other kind working", async () => {
  const boards = machine();
  boards.folders.delete("/sys/class/thermal");
  assert.equal((await boards.vitals.read()).celsius, 58.5);
  assert.ok(!boards.read.some((path) => path.startsWith("/sys/class/thermal")));
  const zones = machine();
  zones.folders.delete("/sys/class/hwmon");
  assert.equal((await zones.vitals.read()).celsius, 52);
  const oneBoard = machine();
  oneBoard.folders.delete("/sys/class/hwmon/hwmon1");
  assert.equal((await oneBoard.vitals.read()).celsius, 52);
});

test("the list of sensor files is kept for ten minutes, so a new sensor shows after that and the folders aren't listed on every read", async () => {
  const { vitals, folders, files, listed, clock } = machine();
  await vitals.read();
  const once = listed.length;
  folders.set("/sys/class/thermal", ["thermal_zone0", "thermal_zone1"]);
  files.set("/sys/class/thermal/thermal_zone1/temp", "90000\n");
  clock.at += sensorsKeptMs - 1;
  assert.equal((await vitals.read()).celsius, 58.5);
  assert.equal(listed.length, once);
  clock.at += vitalsKeptMs;
  assert.equal((await vitals.read()).celsius, 90);
  assert.equal(listed.length, once * 2);
});

test("the list of sensor files is made again when the clock goes back", async () => {
  const { vitals, folders, files, listed, clock } = machine();
  await vitals.read();
  const once = listed.length;
  folders.set("/sys/class/thermal", ["thermal_zone0", "thermal_zone1"]);
  files.set("/sys/class/thermal/thermal_zone1/temp", "90000\n");
  clock.at -= 1;
  assert.equal((await vitals.read()).celsius, 90);
  assert.equal(listed.length, once * 2);
});

test("it never opens more sensor files than its limit, however many the machine says it has", async () => {
  const { vitals, folders, files, read } = machine();
  const inputs = Array.from({ length: 30 }, (_, index) => `temp${index + 1}_input`);
  folders.set("/sys/class/hwmon", ["hwmon0", "hwmon1"]);
  folders.set("/sys/class/hwmon/hwmon0", inputs);
  folders.set("/sys/class/hwmon/hwmon1", inputs);
  folders.set("/sys/class/thermal", Array.from({ length: 30 }, (_, index) => `thermal_zone${index}`));
  for (const input of inputs) files.set(`/sys/class/hwmon/hwmon0/${input}`, "30000\n").set(`/sys/class/hwmon/hwmon1/${input}`, "35000\n");
  files.set("/sys/class/hwmon/hwmon1/temp10_input", "64000\n").set("/sys/class/hwmon/hwmon1/temp11_input", "99000\n").set("/sys/class/thermal/thermal_zone3/temp", "98000\n");
  const got = await vitals.read();
  const sensors = read.slice(3);
  assert.equal(sensors.length, mostSensors);
  assert.equal(sensors.filter((path) => path.startsWith("/sys/class/hwmon/hwmon0/")).length, 30);
  assert.deepEqual(sensors.slice(30), inputs.slice(0, 10).map((input) => `/sys/class/hwmon/hwmon1/${input}`));
  assert.equal(got.celsius, 64, "the hottest of those it opened");
});

const host: BeszelHost = { name: "hub", status: "up", cpu: 12.5, memoryPct: 61, diskPct: 40, load: [0.1, 0.2, 0.3], hottest: { sensor: "coretemp_package_id_0", celsius: 44 }, temperatures: [{ sensor: "coretemp_package_id_0", celsius: 44 }, { sensor: "nvme", celsius: 38 }], uptimeSeconds: 86_400, updates: null, agent: "0.12.0", seenAt: "2027-01-02T10:00:00Z" };
const beszel: BeszelRead = { source: { state: "ok", why: null }, host, containers: [{ name: "api", health: "healthy", status: "running", cpu: 1, memoryMB: 120, image: "api", seenAt: "2027-01-02T10:00:00Z" }], dropped: 0, stale: 0 };
const live: Vitals = { at: 1, cpu: 73.4, load: [2.5, 1.5, 0.5], swap: { totalMB: 4_096, usedMB: 300 }, celsius: 67.5 };

test("withVitals puts the server's own CPU, load and heat over Beszel's, and leaves everything else as Beszel had it", () => {
  const got = withVitals(beszel, live);
  assert.deepEqual(got, { ...beszel, host: { ...host, cpu: 73.4, load: [2.5, 1.5, 0.5], hottest: { sensor: ownSensor, celsius: 67.5 } } });
  assert.equal(got.containers, beszel.containers);
  assert.equal(got.host?.temperatures, host.temperatures);
  assert.ok(!("swap" in (got.host as BeszelHost)), "no swap where Beszel's read had none");
});

test("withVitals never changes the read it was handed", () => {
  const before = structuredClone(beszel);
  const got = withVitals(beszel, live);
  assert.notEqual(got, beszel);
  assert.notEqual(got.host, beszel.host);
  assert.deepEqual(beszel, before);
});

test("withVitals puts its own swap in only where the host already says something about swap, even that it has none to say", () => {
  assert.deepEqual(withVitals({ ...beszel, host: { ...host, swap: { totalMB: 2_048, usedMB: 2_000 } } }, live).host?.swap, { totalMB: 4_096, usedMB: 300 });
  assert.deepEqual(withVitals({ ...beszel, host: { ...host, swap: null } }, live).host?.swap, { totalMB: 4_096, usedMB: 300 });
  assert.equal(withVitals({ ...beszel, host: { ...host, swap: undefined } }, live).host?.swap, undefined);
});

test("withVitals keeps Beszel's number wherever the server has none of its own", () => {
  const swapped: BeszelRead = { ...beszel, host: { ...host, swap: { totalMB: 2_048, usedMB: 2_000 } } };
  assert.deepEqual(withVitals(swapped, { at: 1, cpu: null, load: null, swap: null, celsius: null }), swapped);
  assert.deepEqual(withVitals(swapped, { ...live, cpu: null }).host, { ...swapped.host, load: [2.5, 1.5, 0.5], hottest: { sensor: ownSensor, celsius: 67.5 }, swap: { totalMB: 4_096, usedMB: 300 } });
  assert.deepEqual(withVitals(swapped, { ...live, load: null }).host?.load, [0.1, 0.2, 0.3]);
  assert.deepEqual(withVitals(swapped, { ...live, celsius: null }).host?.hottest, { sensor: "coretemp_package_id_0", celsius: 44 });
  assert.deepEqual(withVitals(swapped, { ...live, swap: null }).host?.swap, { totalMB: 2_048, usedMB: 2_000 });
});

test("withVitals shows a CPU of nought and a heat below freezing as real numbers, not as gaps", () => {
  const got = withVitals(beszel, { ...live, cpu: 0, celsius: -3 });
  assert.deepEqual([got.host?.cpu, got.host?.hottest], [0, { sensor: ownSensor, celsius: -3 }]);
});

test("withVitals fills in where Beszel had no CPU, load or heat at all", () => {
  const bare: BeszelRead = { ...beszel, host: { ...host, cpu: null, load: null, hottest: null, temperatures: [] } };
  assert.deepEqual(withVitals(bare, live).host, { ...bare.host, cpu: 73.4, load: [2.5, 1.5, 0.5], hottest: { sensor: ownSensor, celsius: 67.5 } });
});

test("withVitals leaves alone a read that failed, is off or has no host, and no read at all", () => {
  const failed: BeszelRead = { ...beszel, source: { state: "failed", why: "Beszel isn't answering" } };
  const off: BeszelRead = { ...beszel, source: { state: "off", why: null } };
  const noHost: BeszelRead = { ...beszel, host: null };
  assert.equal(withVitals(failed, live), failed);
  assert.equal(withVitals(off, live), off);
  assert.equal(withVitals(noHost, live), noHost);
  assert.equal(withVitals(null, live), null);
  assert.equal(withVitals(undefined, live), undefined);
});

test("withVitals leaves Beszel's read alone when the server's own couldn't be had", () => {
  assert.equal(withVitals(beszel, null), beszel);
  assert.equal(withVitals(beszel, undefined), beszel);
});
