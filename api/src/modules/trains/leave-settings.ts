import { clockMinutes, type AlertSettings } from "./alerts.js";

export type LeaveSettings = { nudge: boolean; train: string; walk: number; spare: number; link: string | null };

export const defaultLeaveLink = "https://hub.home/";
export const mostWalkMinutes = 60;
export const mostSpareMinutes = 30;

export function readLeaveLink(text: string): string | null {
  if (text.length > 200 || !/^https:\/\/[\x21-\x7E]+$/.test(text) || /[,;#?]/.test(text) || !URL.canParse(text)) return null;
  const url = new URL(text);
  if (url.protocol !== "https:" || url.username !== "" || url.password !== "") return null;
  return url.href;
}

function wholeIn(text: string, least: number, most: number): number | null {
  if (!/^\d{1,2}$/.test(text)) return null;
  const value = Number(text);
  return value >= least && value <= most ? value : null;
}

export function readLeave(env: Record<string, string | undefined>, base: { trainAlerts: boolean; alerts: AlertSettings }): { settings: LeaveSettings | null; missing: string[]; notOnOrOff: string[]; notAllowed: string[] } {
  const missing: string[] = [];
  const notOnOrOff: string[] = [];
  const notAllowed: string[] = [];
  const value = (name: string) => env[name] ?? "";
  const switchText = value("LEAVE_NUDGE");
  if (switchText !== "" && switchText !== "on" && switchText !== "off") notOnOrOff.push("LEAVE_NUDGE");
  const nudge = switchText === "on";
  if (nudge && !base.trainAlerts) notAllowed.push("LEAVE_NUDGE (on needs TRAIN_ALERTS=on too)");
  const trainText = value("LEAVE_TRAIN");
  if (trainText === "" && nudge) missing.push("LEAVE_TRAIN");
  const train = trainText === "" ? null : clockMinutes(trainText);
  if (trainText !== "" && train === null) notAllowed.push("LEAVE_TRAIN (your usual train's time from the station, a 24-hour time like 07:14)");
  else if (train !== null && base.trainAlerts && (train < base.alerts.start || train > base.alerts.end)) notAllowed.push("LEAVE_TRAIN (a train inside TRAIN_ALERT_WINDOW)");
  if (!nudge) return { settings: train === null || !base.trainAlerts || notAllowed.length > 0 ? null : { nudge: false, train: trainText, walk: 0, spare: 0, link: null }, missing, notOnOrOff, notAllowed };
  const walkText = value("LEAVE_WALK_MINUTES");
  if (walkText === "") missing.push("LEAVE_WALK_MINUTES");
  const walk = walkText === "" ? null : wholeIn(walkText, 1, mostWalkMinutes);
  if (walkText !== "" && walk === null) notAllowed.push(`LEAVE_WALK_MINUTES (the walk to the station, a whole number of minutes from 1 to ${mostWalkMinutes}, like 12)`);
  const spareText = value("LEAVE_SPARE_MINUTES");
  const spare = spareText === "" ? 0 : wholeIn(spareText, 0, mostSpareMinutes);
  if (spare === null) notAllowed.push(`LEAVE_SPARE_MINUTES (the minutes to spare at the station, a whole number from 0 to ${mostSpareMinutes}, like 5)`);
  const linkText = value("LEAVE_APP_URL");
  const link = linkText === "" ? defaultLeaveLink : linkText === "none" ? null : readLeaveLink(linkText);
  if (linkText !== "" && linkText !== "none" && link === null) notAllowed.push("LEAVE_APP_URL (the hub app's https address, with no user, password, ?, #, comma or semicolon, like https://hub.home/, or none)");
  if (notAllowed.length > 0 || missing.length > 0 || notOnOrOff.length > 0 || train === null || walk === null || spare === null) return { settings: null, missing, notOnOrOff, notAllowed };
  return { settings: { nudge: true, train: trainText, walk, spare, link }, missing, notOnOrOff, notAllowed };
}
