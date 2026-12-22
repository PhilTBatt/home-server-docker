import type { Config } from "../../config.js";
import type { LinkLog } from "./link.js";
import { readPrinterSettings } from "./settings.js";
import { createPrinterParts, type PrinterParts } from "./setup.js";
import { createStandIn, type StandIn, type StandInMode } from "./stand-in.js";
import type { Pin } from "./tls.js";

export const rigHost = "192.168.47.203";
export const rigSerial = "03919ZTESTSERIAL";
export const rigCode = "Zx81Qw7k";
export const rigEnv = { PRINTER: "on", PRINTER_HOST: rigHost, PRINTER_SERIAL: rigSerial, PRINTER_ACCESS_CODE: rigCode };
export const rigStart = Date.parse("2026-12-30T10:00:00.000Z");

export type PrinterRig = {
  parts: PrinterParts;
  standIn: StandIn;
  logs: string[];
  facts: { shut: boolean; fail: string | null; pinned: string | null; forgets: number; forgetFails: boolean };
  now(): number;
  tick(ms?: number): Promise<void>;
  run(ms: number, every?: number): Promise<void>;
};

export async function settled(): Promise<void> {
  for (let turns = 0; turns < 3; turns++) await new Promise((resolve) => setImmediate(resolve));
}

export function rigSettings(): NonNullable<Config["printer"]> {
  const read = readPrinterSettings(rigEnv);
  return { on: true, settings: read.settings, waiting: read.missing };
}

export function printerRig(mode: StandInMode = "developer", extra: { accessCode?: string } = {}): PrinterRig {
  let clock = rigStart;
  const standIn = createStandIn({ serial: rigSerial, accessCode: extra.accessCode ?? rigCode, mode });
  const logs: string[] = [];
  const facts: PrinterRig["facts"] = { shut: false, fail: null, pinned: "a".repeat(64), forgets: 0, forgetFails: false };
  const write = (fields: Record<string, unknown>, message: string) => void logs.push(`${JSON.stringify(fields)} ${message}`);
  const log: LinkLog = { info: write, warn: write };
  const pin: Pin = {
    read: async () => facts.pinned,
    keep: async (fingerprint) => void (facts.pinned = fingerprint),
    forget: async () => {
      if (facts.forgetFails) throw new Error("no");
      facts.forgets += 1;
      facts.pinned = null;
    },
  };
  const parts = createPrinterParts({
    settings: rigSettings(),
    shut: () => facts.shut,
    now: () => clock,
    log,
    pin,
    open: async (events) => (facts.fail !== null ? { ok: false, why: facts.fail } : { ok: true, wire: standIn.connect(events), first: false, named: true }),
  });
  const tick = async (ms = 0) => {
    clock += ms;
    parts.tick();
    await settled();
  };
  return {
    parts,
    standIn,
    logs,
    facts,
    now: () => clock,
    tick,
    async run(ms, every = 1000) {
      for (let passed = 0; passed < ms; passed += every) await tick(every);
    },
  };
}

export async function liveRig(mode: StandInMode = "developer"): Promise<PrinterRig> {
  const rig = printerRig(mode);
  await rig.tick();
  await rig.tick(1000);
  await rig.tick(1000);
  return rig;
}
