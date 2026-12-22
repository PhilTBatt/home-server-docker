import { appLinks } from "../notify/app-links.js";
import type { Notification } from "../notify/notifier.js";
import type { PrintRecord } from "./history.js";

export const namelessPrint = "The print";

export function tookWords(minutes: number): string {
  if (minutes < 1) return "under a minute";
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return hours === 0 ? `${rest} min` : rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

export function printNotification(record: Pick<PrintRecord, "result" | "name" | "minutes" | "layer" | "layers" | "errors" | "hot">): Notification | null {
  const name = record.name ?? namelessPrint;
  if (record.result === "finished") {
    return { title: "Print finished", message: record.minutes === null ? `${name} has finished.` : `${name} finished after ${tookWords(record.minutes)}.`, tags: "white_check_mark", click: appLinks.printer, unbatched: true };
  }
  if (record.result !== "failed") return null;
  const where = record.layer !== null && record.layers !== null && record.layers > 0 ? ` at layer ${Math.min(record.layer, record.layers)} of ${record.layers}` : "";
  const why = record.errors[0]?.text ?? null;
  const hot = record.hot ? " It's still heating." : "";
  return { title: "Print failed", message: `${name} failed${where}${why === null ? "." : `: ${why}${/[.!?]$/.test(why) ? "" : "."}`}${hot}`, tags: "warning", click: appLinks.printer, priority: 4, unbatched: true, ...(record.hot ? { urgent: true } : {}) };
}
