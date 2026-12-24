import type { LookBody, LookPage, LookRow, LookState, LookTab, LookTone, LookWords } from "./types.js";

export const partMs = 5_000;
export const kickMost = 34;
export const bigMost = 28;
export const subMost = 200;
export const rowNameMost = 18;
export const rowValueMost = 30;

const clockWords = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

export async function within<T>(asked: Promise<T> | T | undefined, ms: number = partMs): Promise<T | null> {
  if (asked === undefined) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([Promise.resolve(asked), new Promise<null>((resolve) => (timer = setTimeout(() => resolve(null), ms)))]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function cut(words: string, most: number): string {
  const tidy = words.replace(/[^\S\u00a0]+/g, " ").trim();
  if (tidy.length <= most) return tidy;
  const short = tidy.slice(0, most - 1);
  const space = short.lastIndexOf(" ");
  return `${(space > most * 0.6 ? short.slice(0, space) : short).replace(/[\s,.;:]+$/, "")}…`;
}

export function clockOf(at: Date | string | number): string {
  return clockWords.format(new Date(at));
}

export function rowsOf(rows: readonly (readonly [string, string | null | undefined] | null | undefined | false)[]): LookRow[] {
  const real: LookRow[] = [];
  for (const row of rows) if (row && typeof row[1] === "string" && row[1] !== "") real.push([cut(row[0], rowNameMost), cut(row[1], rowValueMost)]);
  return real.slice(0, 3);
}

export function wordsOf(words: { kick: string; big: string; sub?: string; rows?: Parameters<typeof rowsOf>[0] }): LookWords {
  return { kick: cut(words.kick, kickMost), big: cut(words.big, bigMost), sub: cut(words.sub ?? "", subMost), rows: rowsOf(words.rows ?? []) };
}

export function bodyOf(given: { kick: string; big: string; sub?: string; rows?: Parameters<typeof rowsOf>[0]; tone: LookTone; draw?: Record<string, unknown> | null; state?: LookState; flip?: LookBody["flip"]; credit?: string | null }): LookBody {
  return { ...wordsOf(given), state: given.state ?? "ok", tone: given.tone, draw: given.draw ?? null, ...(given.flip === undefined ? {} : { flip: given.flip }), ...(given.credit === undefined || given.credit === null ? {} : { credit: given.credit }) };
}

export function failedBody(from: string, lastWorked: Date | string | null = null, rows: Parameters<typeof rowsOf>[0] = []): LookBody {
  return bodyOf({ state: "failed", tone: "stone", kick: "No answer", big: `From ${from}`, sub: lastWorked === null ? "I’ll keep trying." : `It last worked at ${clockOf(lastWorked)}. I’ll keep trying.`, rows });
}

export function emptyBody(given: { kick: string; big: string; sub: string; rows?: Parameters<typeof rowsOf>[0]; tone?: LookTone; draw?: Record<string, unknown> | null }): LookBody {
  return bodyOf({ ...given, tone: given.tone ?? "jarvis", state: "empty" });
}

export function pageOf(given: { id: string; title: string; under: string; bar?: LookPage["bar"]; now: Date; opens?: string | null; guest: boolean; tabs: readonly (LookTab | null | undefined | false)[] }): LookPage {
  const tabs = given.tabs.filter((tab): tab is LookTab => Boolean(tab));
  const opens = given.opens !== undefined && given.opens !== null && tabs.some((tab) => tab.id === given.opens) ? given.opens : (tabs[0]?.id ?? given.id);
  return { kind: "look", id: given.id, title: cut(given.title, 60), under: cut(given.under, 90), bar: given.bar ?? "tabs", at: given.now.toISOString(), opens, guest: given.guest, tabs };
}
