import { boardAheadMinutes, clockMinutes, readWindow, type AlertSettings } from "./alerts.js";
import type { TrainSettings } from "./board.js";

export type HomeTrains = { trains: TrainSettings; alerts: AlertSettings };

export type TrainWatchSettings = { change: boolean; home: HomeTrains | null };

export const homeTitle = "Evening trains";

const station = /^[A-Z]{3}$/;

export function readTrainWatch(env: Record<string, string | undefined>, base: { trainAlerts: boolean; trains: TrainSettings; alerts: AlertSettings }): { settings: TrainWatchSettings; missing: string[]; notOnOrOff: string[]; notAllowed: string[] } {
  const missing: string[] = [];
  const notOnOrOff: string[] = [];
  const notAllowed: string[] = [];
  const value = (name: string) => env[name] ?? "";
  const toggle = (name: string) => {
    const text = value(name);
    if (text !== "" && text !== "on" && text !== "off") notOnOrOff.push(name);
    return text === "on";
  };
  const change = toggle("TRAINS_CHANGE_WATCH");
  if (change && !base.trainAlerts) notAllowed.push("TRAINS_CHANGE_WATCH (on needs TRAIN_ALERTS=on too)");
  else if (change && base.trains.journey === undefined) notAllowed.push("TRAINS_CHANGE_WATCH (on needs TRAINS_CHANGE_AT and the journey's settings too)");
  const homeOn = toggle("TRAINS_HOME");
  let home: HomeTrains | null = null;
  if (homeOn && !base.trainAlerts) notAllowed.push("TRAINS_HOME (on needs TRAIN_ALERTS=on too)");
  else if (homeOn) {
    const stationOf = (name: string, fallback: string) => {
      const text = value(name);
      if (text !== "" && !station.test(text)) notAllowed.push(`${name} (a station's three-letter code in capitals, like KGX)`);
      return text === "" ? fallback : text;
    };
    const from = stationOf("TRAINS_HOME_FROM", base.trains.to);
    const to = stationOf("TRAINS_HOME_TO", base.trains.from);
    if (from === to) notAllowed.push("TRAINS_HOME_TO (a different station from TRAINS_HOME_FROM)");
    const changeText = value("TRAINS_HOME_CHANGE_AT");
    const journey = base.trains.journey;
    let at = changeText === "none" ? "" : changeText === "" ? (journey?.at ?? "") : changeText;
    if (changeText !== "" && changeText !== "none" && !station.test(changeText)) notAllowed.push("TRAINS_HOME_CHANGE_AT (a station's three-letter code in capitals, like KGX, or none)");
    else if (at !== "" && journey === undefined) notAllowed.push("TRAINS_HOME_CHANGE_AT (a change on the way home needs TRAINS_CHANGE_AT and the journey's settings too, or none)");
    else if (at !== "" && (at === from || at === to)) notAllowed.push("TRAINS_HOME_CHANGE_AT (a different station from TRAINS_HOME_FROM and TRAINS_HOME_TO)");
    if (journey === undefined) at = "";
    const walkText = value("TRAINS_HOME_CHANGE_MINUTES");
    const walk = walkText === "" ? (journey?.walk ?? null) : /^\d{1,2}$/.test(walkText) && Number(walkText) >= 1 && Number(walkText) <= 30 ? Number(walkText) : null;
    if (walkText !== "" && walk === null) notAllowed.push("TRAINS_HOME_CHANGE_MINUTES (a whole number of minutes from 1 to 30, like 3)");
    const windowText = value("TRAINS_HOME_WINDOW");
    if (windowText === "") missing.push("TRAINS_HOME_WINDOW");
    const span = windowText === "" ? null : readWindow(windowText);
    if (windowText !== "" && span === null) notAllowed.push("TRAINS_HOME_WINDOW (two 24-hour times with a dash between, the first earlier and the second no later than 22:59, like 17:00-18:30)");
    else if (span !== null && span.start <= base.alerts.end) notAllowed.push("TRAINS_HOME_WINDOW (a window starting after TRAIN_ALERT_WINDOW ends)");
    const reminderText = value("TRAINS_HOME_REMINDER");
    if (reminderText === "") missing.push("TRAINS_HOME_REMINDER");
    const reminder = reminderText === "" ? null : clockMinutes(reminderText);
    if (reminderText !== "" && reminder === null) notAllowed.push("TRAINS_HOME_REMINDER (a 24-hour time, like 16:45)");
    else if (reminder !== null && span !== null && reminder >= span.end) notAllowed.push("TRAINS_HOME_REMINDER (a time before TRAINS_HOME_WINDOW ends)");
    else if (reminder !== null && span !== null && reminder < span.end - boardAheadMinutes) notAllowed.push(`TRAINS_HOME_REMINDER (no more than ${boardAheadMinutes / 60} hours before TRAINS_HOME_WINDOW ends, since the board only looks about that far ahead)`);
    else if (reminder !== null && reminder <= base.alerts.end) notAllowed.push("TRAINS_HOME_REMINDER (a time after TRAIN_ALERT_WINDOW ends)");
    if (span !== null && reminder !== null) {
      const trains: TrainSettings = { key: base.trains.key, from, to, boardUrl: base.trains.boardUrl, ...(at !== "" && journey !== undefined && walk !== null ? { journey: { ...journey, at, walk } } : {}) };
      home = { trains, alerts: { days: base.alerts.days, start: span.start, end: span.end, reminder, title: homeTitle } };
    }
  }
  return { settings: { change, home: notAllowed.length > 0 || missing.length > 0 ? null : home }, missing, notOnOrOff, notAllowed };
}
