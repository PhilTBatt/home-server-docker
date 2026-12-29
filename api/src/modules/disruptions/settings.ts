import { safeBoardUrl } from "../trains/board.js";

export const disruptionSources = ["board", "feed", "both"] as const;
export type DisruptionSource = (typeof disruptionSources)[number];
export type DisruptionSettings = { source: DisruptionSource; url: string; key: string; evening: number; morning: number };

export const defaultEvening = 19 * 60;
export const defaultMorning = 6 * 60 + 30;
export const earliestEvening = 12 * 60;
export const latestEvening = 23 * 60;
export const earliestMorning = 4 * 60;
export const latestMorning = 11 * 60;

export function validFeedKey(value: string): boolean {
  return /^[\x21-\x7E]{8,200}$/.test(value);
}

export function safeFeedUrl(value: string): string | null {
  const url = safeBoardUrl(value);
  return url !== null && /\/incidents$/i.test(url) ? url : null;
}

export function readClock(value: string, earliest: number, latest: number): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  if (match === null) return null;
  const minutes = Number(match[1]) * 60 + Number(match[2]);
  return minutes >= earliest && minutes <= latest ? minutes : null;
}

export function usesFeed(settings: Pick<DisruptionSettings, "source">): boolean {
  return settings.source !== "board";
}

export function usesBoard(settings: Pick<DisruptionSettings, "source">): boolean {
  return settings.source !== "feed";
}

export function readDisruptions(env: Record<string, string | undefined>, context: { trains: boolean; topic: boolean }): { settings: DisruptionSettings | null; notAllowed: string[] } {
  const notAllowed: string[] = [];
  if (!context.trains || !context.topic) return { settings: null, notAllowed };
  const value = (name: string) => (env[name] ?? "").trim();
  const sourceText = value("DISRUPTIONS_SOURCE");
  const wanted = sourceText === "" ? "board" : (disruptionSources as readonly string[]).includes(sourceText) ? (sourceText as DisruptionSource) : null;
  if (wanted === null) notAllowed.push("DISRUPTIONS_SOURCE (board, feed or both: board reads the messages on the departure board the hub already reads, feed asks National Rail's Disruptions API, both does both so you can compare)");
  const urlText = value("DISRUPTIONS_URL");
  const keyText = value("DISRUPTIONS_KEY");
  const source = wanted !== null && urlText !== "" && keyText !== "" ? wanted : "board";
  let url = "";
  let key = "";
  if (source !== "board") {
    const safe = safeFeedUrl(urlText);
    if (safe === null) notAllowed.push("DISRUPTIONS_URL (the Disruptions API's station incidents address from its Specification tab on the Rail Data Marketplace: https on raildata.org.uk, ending in /incidents, with no ?, # or { part)");
    else url = safe;
    if (validFeedKey(keyText)) key = keyText;
    else notAllowed.push("DISRUPTIONS_KEY (the Disruptions API product's consumer key from the Rail Data Marketplace: 8 to 200 printable characters with no spaces)");
  }
  const eveningText = value("DISRUPTIONS_EVENING");
  const evening = eveningText === "" ? defaultEvening : readClock(eveningText, earliestEvening, latestEvening);
  if (evening === null) notAllowed.push("DISRUPTIONS_EVENING (when to check the evening before an office day, London time as HH:MM from 12:00 to 23:00, like 19:00)");
  const morningText = value("DISRUPTIONS_MORNING");
  const morning = morningText === "" ? defaultMorning : readClock(morningText, earliestMorning, latestMorning);
  if (morning === null) notAllowed.push("DISRUPTIONS_MORNING (when to check on an office morning, London time as HH:MM from 04:00 to 11:00, like 06:30)");
  if (notAllowed.length > 0 || evening === null || morning === null) return { settings: null, notAllowed };
  return { settings: { source, url, key, evening, morning }, notAllowed };
}
