import type { LookReader } from "../types.js";

export type PrinterParts = { made?: never };

export function printerLook(_parts: PrinterParts): LookReader | undefined {
  return undefined;
}
