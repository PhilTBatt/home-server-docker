import { readdir, readFile } from "node:fs/promises";
import type { BeszelRead, Swap } from "../beszel/types.js";

export type Vitals = { at: number; cpu: number | null; load: [number, number, number] | null; swap: Swap | null; celsius: number | null };
export type VitalsOptions = { now?: () => number; read?: (path: string) => Promise<string>; list?: (path: string) => Promise<string[]> };
export type VitalsReader = { read(): Promise<Vitals> };

export const vitalsKeptMs = 2_000;
export const cpuLeastMs = 900;
export const cpuMostMs = 90_000;
export const sensorsKeptMs = 10 * 60_000;
export const mostSensors = 40;
export const mostFileLength = 4_096;
export const ownSensor = "the server’s own";

export function cpuTimes(stat: string): { busy: number; all: number } | null {
  const line = /^cpu +([0-9 ]+)$/m.exec(stat.slice(0, mostFileLength))?.[1];
  if (line === undefined) return null;
  const parts = line.trim().split(/ +/).map(Number);
  if (parts.length < 4 || parts.some((one) => !Number.isSafeInteger(one) || one < 0)) return null;
  const [user, nice, system, idle, iowait = 0, irq = 0, softirq = 0, steal = 0] = parts;
  const busy = user + nice + system + irq + softirq + steal;
  return { busy, all: busy + idle + iowait };
}

export function cpuShare(from: { busy: number; all: number }, to: { busy: number; all: number }): number | null {
  const all = to.all - from.all;
  const busy = to.busy - from.busy;
  if (all <= 0 || busy < 0 || busy > all) return null;
  return Math.round((busy / all) * 1000) / 10;
}

export function loadOf(text: string): [number, number, number] | null {
  const found = /^(\d+\.\d+) (\d+\.\d+) (\d+\.\d+) /.exec(text.slice(0, 200));
  if (found === null) return null;
  const load: [number, number, number] = [Number(found[1]), Number(found[2]), Number(found[3])];
  return load.every((one) => Number.isFinite(one) && one >= 0) ? load : null;
}

export function swapIn(meminfo: string): Swap | null {
  const kb = (name: string): number | null => {
    const found = new RegExp(`^${name}: +(\\d+) kB$`, "m").exec(meminfo.slice(0, 8 * mostFileLength))?.[1];
    return found === undefined || !Number.isSafeInteger(Number(found)) ? null : Number(found);
  };
  const total = kb("SwapTotal");
  const free = kb("SwapFree");
  if (total === null || free === null || free > total) return null;
  return { totalMB: Math.round(total / 1024), usedMB: Math.round((total - free) / 1024) };
}

export function celsiusIn(text: string): number | null {
  const found = /^-?\d{1,7}$/.exec(text.trim());
  if (found === null) return null;
  const celsius = Number(found[0]) / 1000;
  return celsius >= -50 && celsius <= 150 && celsius !== 0 ? celsius : null;
}

async function sensorFiles(list: (path: string) => Promise<string[]>): Promise<string[]> {
  const inside = async (path: string): Promise<string[]> => list(path).catch(() => []);
  const zones = (await inside("/sys/class/thermal")).filter((name) => /^thermal_zone\d{1,3}$/.test(name)).map((name) => `/sys/class/thermal/${name}/temp`);
  const boards = (await inside("/sys/class/hwmon")).filter((name) => /^hwmon\d{1,3}$/.test(name));
  const inputs = (await Promise.all(boards.map(async (board) => (await inside(`/sys/class/hwmon/${board}`)).filter((name) => /^temp\d{1,3}_input$/.test(name)).map((name) => `/sys/class/hwmon/${board}/${name}`)))).flat();
  return [...inputs, ...zones].slice(0, mostSensors);
}

export function createVitals(options: VitalsOptions = {}): VitalsReader {
  const now = options.now ?? Date.now;
  const read = options.read ?? ((path: string) => readFile(path, "utf8"));
  const list = options.list ?? ((path: string) => readdir(path));
  const text = async (path: string): Promise<string | null> => read(path).then((got) => (typeof got === "string" ? got : null), () => null);
  let kept: { at: number; read: Promise<Vitals> } | null = null;
  let before: { at: number; busy: number; all: number } | null = null;
  let cpu: { at: number; share: number } | null = null;
  let sensors: { at: number; files: string[] } | null = null;

  const fresh = async (at: number): Promise<Vitals> => {
    if (sensors === null || at - sensors.at >= sensorsKeptMs || at < sensors.at) sensors = { at, files: await sensorFiles(list) };
    const [stat, load, meminfo, ...heats] = await Promise.all([text("/proc/stat"), text("/proc/loadavg"), text("/proc/meminfo"), ...sensors.files.map(text)]);
    const times = stat === null ? null : cpuTimes(stat);
    if (times !== null) {
      const since = before === null ? null : at - before.at;
      if (before !== null && since !== null && since >= cpuLeastMs && since <= cpuMostMs) {
        const share = cpuShare(before, times);
        cpu = share === null ? null : { at, share };
      }
      if (since === null || since >= cpuLeastMs || since < 0) before = { at, ...times };
    }
    const hot = heats.flatMap((one) => (one === null ? [] : [celsiusIn(one)])).filter((one): one is number => one !== null);
    return {
      at,
      cpu: cpu !== null && at - cpu.at <= cpuMostMs && at >= cpu.at ? cpu.share : null,
      load: load === null ? null : loadOf(load),
      swap: meminfo === null ? null : swapIn(meminfo),
      celsius: hot.length === 0 ? null : Math.max(...hot),
    };
  };

  return {
    read() {
      const at = now();
      if (kept === null || at - kept.at >= vitalsKeptMs || at < kept.at) kept = { at, read: fresh(at) };
      return kept.read;
    },
  };
}

export function withVitals<T extends BeszelRead | null | undefined>(beszel: T, vitals: Vitals | null | undefined): T {
  if (beszel === null || beszel === undefined || beszel.host === null || beszel.source.state !== "ok" || vitals === null || vitals === undefined) return beszel;
  const host = beszel.host;
  return {
    ...beszel,
    host: {
      ...host,
      cpu: vitals.cpu ?? host.cpu,
      load: vitals.load ?? host.load,
      hottest: vitals.celsius === null ? host.hottest : { sensor: ownSensor, celsius: vitals.celsius },
      ...(host.swap === undefined || vitals.swap === null ? {} : { swap: vitals.swap }),
    },
  } as T;
}
