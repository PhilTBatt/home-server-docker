import type { Runner } from "../printer/ftps.js";
import type { OpenWire } from "../printer/link.js";
import type { PrinterSettings } from "../printer/settings.js";
import { createStandIn, type StandIn } from "../printer/stand-in.js";

export const labPrintName = "lab-benchy";
export const labLayers = 24;
export const labStepMs = 20_000;
export const labRestMs = 2 * 60_000;

export const labLoginRefused = 67;
export type LabPrinter = { open: OpenWire; openCamera: OpenWire; run: Runner; tick(now: number): void; standIn: StandIn };

export function createLabPrinter(settings: PrinterSettings): LabPrinter {
  const standIn = createStandIn({ serial: settings.serial(), accessCode: settings.accessCode(), mode: "cloud" });
  let nextAt: number | null = null;
  let running = false;
  return {
    standIn,
    open: async (events) => ({ ok: true, wire: standIn.connect(events), first: false, named: true }),
    openCamera: async (events) => ({ ok: true, wire: standIn.camera(events), first: false, named: true }),
    run: async () => ({ code: labLoginRefused, timedOut: false, tooMuch: false }),
    tick(now) {
      standIn.cameraFrame();
      if (nextAt === null) nextAt = now + labStepMs;
      if (now < nextAt) return;
      if (!running) {
        standIn.startPrint(labPrintName, "finish", labLayers);
        running = true;
        nextAt = now + labStepMs;
        return;
      }
      running = standIn.step();
      nextAt = now + (running ? labStepMs : labRestMs);
    },
  };
}
