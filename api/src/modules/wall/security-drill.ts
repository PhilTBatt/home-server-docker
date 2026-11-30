import { drillWhys } from "../drill/read.js";
import type { DrillRead } from "../drill/types.js";
import type { SecurityPage, SecurityRow } from "./security.js";

const dayWords = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short" });

export function drillRow(read: DrillRead | null): SecurityRow {
  const k = "Restore drill";
  if (read === null) return { k, v: "Couldn't read it", tone: "plain" };
  if (read.source.state !== "ok") return { k, v: read.source.why === drillWhys.notYet ? "Not run yet" : "Couldn't read it", tone: "plain" };
  const at = read.checkedAt === null ? null : new Date(read.checkedAt);
  const day = at === null || Number.isNaN(at.getTime()) ? null : dayWords.format(at);
  if (read.result === "fail") return { k, v: day === null ? "Failed" : `Failed \u00b7 ${day}`, tone: "warn" };
  if (read.stale) return { k, v: day === null ? "Over a month ago" : `${day} \u00b7 over a month ago`, tone: "warn" };
  return { k, v: day === null ? "Passed" : `Passed \u00b7 ${day}`, tone: "good" };
}

export function withDrill(page: SecurityPage, read: DrillRead | null): SecurityPage {
  const row = drillRow(read);
  const cards = page.cards.map((card) => (card.id === "running" && card.rows.length < 4 ? { ...card, rows: [card.rows[0], row, ...card.rows.slice(1)], look: card.look || row.tone === "warn" } : card));
  const look = cards.reduce((sum, card) => sum + card.rows.filter((one) => one.tone === "warn").length, 0);
  return { ...page, cards, look };
}
