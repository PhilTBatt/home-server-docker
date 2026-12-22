import { randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Config } from "../../config.js";
import type { EventSink } from "../events/feed.js";
import type { Notification } from "../notify/notifier.js";
import type { LinkLog } from "./link.js";
import type { Plug, PlugConfig } from "./plug-settings.js";
import type { DayFacts } from "./print-timing.js";
import { readPrinterSettings } from "./settings.js";
import { createPrinterParts, type PrinterParts } from "./setup.js";
import { createStandIn, standInFtps, type StandIn, type StandInFtps, type StandInMode } from "./stand-in.js";
import type { Pin } from "./tls.js";
import type { WatchSettings } from "./watch.js";

export const rigHost = "192.168.47.203";
export const rigSerial = "03919ZTESTSERIAL";
export const rigCode = "Zx81Qw7k";
export const rigEnv = { PRINTER: "on", PRINTER_HOST: rigHost, PRINTER_SERIAL: rigSerial, PRINTER_ACCESS_CODE: rigCode };
export const rigStart = Date.parse("2026-12-30T10:00:00.000Z");

export type PrinterRig = {
  parts: PrinterParts;
  standIn: StandIn;
  ftps: StandInFtps;
  logs: string[];
  facts: { shut: boolean; fail: string | null; pinned: string | null; key: string | null; forgets: number; forgetFails: boolean; cameraFail: string | null };
  now(): number;
  tick(ms?: number): Promise<void>;
  run(ms: number, every?: number): Promise<void>;
};

export async function settled(): Promise<void> {
  for (let turns = 0; turns < 3; turns++) await new Promise((resolve) => setImmediate(resolve));
}

export function rigSettings(plug?: PlugConfig): NonNullable<Config["printer"]> {
  const read = readPrinterSettings(rigEnv);
  return { on: true, settings: read.settings, waiting: read.missing, ...(plug === undefined ? {} : { plug }) };
}

export const rigKey = "q83vEiNcZ4n0IXz3q7fK1b5rT6yU8oP0aS2dF4gH6jk=";

export function printerRig(mode: StandInMode = "developer", extra: { accessCode?: string; dir?: string; events?: EventSink; send?: (notification: Notification) => Promise<void>; quiet?: () => boolean; watch?: WatchSettings; newId?: () => string; plug?: Plug; plugConfig?: PlugConfig; clock?: { now: number }; mode?: () => string; day?: () => DayFacts } = {}): PrinterRig {
  const time = extra.clock ?? { now: rigStart };
  const standIn = createStandIn({ serial: rigSerial, accessCode: extra.accessCode ?? rigCode, mode });
  const logs: string[] = [];
  const facts: PrinterRig["facts"] = { shut: false, fail: null, pinned: "a".repeat(64), key: rigKey, forgets: 0, forgetFails: false, cameraFail: null };
  const ftps = standInFtps(standIn, extra.accessCode ?? rigCode);
  const write = (fields: Record<string, unknown>, message: string) => void logs.push(`${JSON.stringify(fields)} ${message}`);
  const log: LinkLog = { info: write, warn: write };
  const pin: Pin = {
    read: async () => facts.pinned,
    keep: async (fingerprint) => void (facts.pinned = fingerprint),
    key: async () => facts.key,
    forget: async () => {
      if (facts.forgetFails) throw new Error("no");
      facts.forgets += 1;
      facts.pinned = null;
    },
  };
  const parts = createPrinterParts({
    settings: rigSettings(extra.plugConfig),
    plug: extra.plug,
    mode: extra.mode,
    day: extra.day,
    shut: () => facts.shut,
    now: () => time.now,
    log,
    pin,
    run: (args, input) => ftps.run(args, input),
    dir: extra.dir ?? join(tmpdir(), `printer-rig-${randomBytes(8).toString("hex")}`),
    events: extra.events,
    send: extra.send,
    quiet: extra.quiet,
    watch: extra.watch,
    openCamera: async (events) => (facts.cameraFail !== null ? { ok: false, why: facts.cameraFail } : { ok: true, wire: standIn.camera(events), first: false, named: true }),
    open: async (events) => (facts.fail !== null ? { ok: false, why: facts.fail } : { ok: true, wire: standIn.connect(events), first: false, named: true }),
  });
  const tick = async (ms = 0) => {
    time.now += ms;
    parts.tick();
    await settled();
  };
  return {
    parts,
    standIn,
    ftps,
    logs,
    facts,
    now: () => time.now,
    tick,
    async run(ms, every = 1000) {
      for (let passed = 0; passed < ms; passed += every) await tick(every);
    },
  };
}

export async function liveRig(mode: StandInMode = "developer", extra: Parameters<typeof printerRig>[1] = {}): Promise<PrinterRig> {
  const rig = printerRig(mode, extra);
  await rig.parts.ready();
  await rig.tick();
  await rig.tick(1000);
  await rig.tick(1000);
  return rig;
}

export const workedStepMs = 250;
export const workedMostSteps = 2000;

export async function worked<T>(rig: PrinterRig, work: Promise<T>): Promise<T> {
  let done = false;
  void work.then(
    () => (done = true),
    () => (done = true),
  );
  for (let steps = 0; !done; steps++) {
    if (steps >= workedMostSteps) throw new Error("the work never finished");
    await rig.tick(workedStepMs);
    await new Promise((resolve) => setTimeout(resolve, 2));
  }
  return work;
}
