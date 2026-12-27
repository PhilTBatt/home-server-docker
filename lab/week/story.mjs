import { home, minuteMs, office, pub } from "./house.mjs";
import { tokens } from "./settings.mjs";

const hhmm = (text) => Number(text.slice(0, 2)) * 60 + Number(text.slice(3));

export const weeks = {
  spring: { from: "2027-03-25", until: ["2027-04-01", "13:00"], bank: ["2027-03-26", "2027-03-29"] },
  autumn: { from: "2026-10-23", until: ["2026-11-01", "13:00"], bank: [] },
};

export function tellStory(name, kit) {
  const { londonLocalMs, dayAfter } = kit;
  const week = weeks[name];
  if (week === undefined) throw new Error(`the week is ${Object.keys(weeks).join(" or ")}`);
  const at = (day, clock) => londonLocalMs(day, hhmm(clock));
  const iso = (ms) => new Date(ms).toISOString();
  const days = [];
  for (let day = week.from; day <= week.until[0]; day = dayAfter(day, 1)) days.push(day);
  const weekday = (day) => new Date(`${day}T12:00:00Z`).getUTCDay();
  const first = (wanted, after = 0) => days.filter((day) => weekday(day) === wanted)[after] ?? null;
  const inOffice = (day) => [2, 3, 4].includes(weekday(day)) && !week.bank.includes(day);
  const start = at(week.from, "00:00");
  const end = at(...week.until);

  const phil = [{ from: start, place: "home", awake: false }];
  const acts = [];
  const moments = [];
  const events = [];
  const rain = [];
  const frost = [];
  const commits = [];
  const act = (day, clock, what, run, expect) => acts.push({ at: at(day, clock), what, run, expect });
  const moment = (day, clock, what, more = {}) => moments.push({ at: at(day, clock), day, clock, what, wall: [], phone: [], ...more });
  const timed = (day, from, to, summary, more = {}) => {
    const begins = at(day, from);
    let ends = at(day, to);
    if (ends <= begins) ends = at(dayAfter(day, 1), to);
    events.push({ status: "confirmed", summary, start: { dateTime: iso(begins) }, end: { dateTime: iso(ends) }, ...more });
  };
  const allDay = (day, count, summary) => events.push({ status: "confirmed", summary, start: { date: day }, end: { date: dayAfter(day, count) } });

  const mode = (to, by = "phone") => (kit) => kit.phone("POST", "/mode", { mode: to, by });
  const open = (page) => (kit) => kit.phone("POST", "/wall/page", { page, by: "words" });

  const saturday = first(6);
  const sunday = dayAfter(saturday, 1);
  const monday = dayAfter(saturday, 2);
  const tuesday = dayAfter(saturday, 3);
  const wednesday = dayAfter(saturday, 4);
  const friday = days.filter((day) => weekday(day) === 5 && day < saturday)[0];

  for (const day of days) {
    const works = inOffice(day);
    const free = [0, 6].includes(weekday(day)) || week.bank.includes(day);
    commits.push({ at: at(day, "21:15"), message: `Made-up change for ${day}` });
    const up = works ? "06:32" : free ? "09:05" : "07:45";
    phil.push({ from: at(day, up), place: "home", awake: true });
    act(day, up, "gets up", (kit) => kit.phone("POST", "/morning/up", { by: "phone" }), works ? undefined : [200, 409]);
    if (works) {
      phil.push({ from: at(day, "07:19"), place: "out", awake: true }, { from: at(day, "08:31"), place: "office", awake: true }, { from: at(day, "17:08"), place: "out", awake: true }, { from: at(day, "18:22"), place: "home", awake: true });
      act(day, "07:19", "leaves for the train", (kit) => kit.phone("POST", "/trains/on-board", undefined), [200, 409]);
    } else phil.push({ from: at(day, "13:05"), place: "out", awake: true }, { from: at(day, "14:10"), place: "home", awake: true });
    if (day !== saturday) phil.push({ from: at(day, "23:40"), place: "home", awake: false });
    if (day !== saturday) act(day, "23:35", "says goodnight", mode("bedtime"));
    moment(day, "00:01", "just after midnight", { wall: ["calendar", "daymap"], phone: ["home", "calendar/calendar"] });
    moment(day, "03:30", "the middle of the night");
    moment(day, "06:20", "before the alarm");
    moment(day, works ? "06:36" : "07:50", "waking up", { wall: ["overnight", "weather"], phone: ["home"] });
    if (works) {
      moment(day, "07:12", "nearly time to leave", { wall: ["train", "departures"], phone: ["home", "travel/now"] });
      moment(day, "07:40", "on the train", { phone: ["travel/now", "day/timeline"] });
      moment(day, "17:02", "time to go home", { wall: ["train"], phone: ["travel/now"] });
    }
    moment(day, "09:30", "the morning", { wall: ["weather", "calendar"], phone: ["home", "weather"] });
    moment(day, "12:40", "midday", { wall: ["server", "security"], phone: ["more", "health"] });
    moment(day, "18:40", "early evening", { wall: ["daymap", "games", "sky"], phone: ["home", "day/map"] });
    moment(day, "21:20", "late evening", { wall: ["music", "settings", "how"], phone: ["home", "lists/reminders"] });
    moment(day, "23:58", "just before midnight", { wall: ["calendar"], phone: ["calendar/calendar"] });
  }

  timed(dayAfter(week.from, 0), "12:30", "13:15", "Team lunch", { location: "The canteen" });
  timed(friday, "23:30", "01:15", "Late film");
  timed(saturday, "11:00", "12:00", "Dentist", { location: "Lab Street" });
  allDay(saturday, 3, "Lab holiday weekend");
  timed(sunday, "00:45", "03:15", "Radio play through the clock change");
  timed(sunday, "13:00", "15:30", "Lunch with friends", { attendees: [{ self: true, responseStatus: "accepted" }, { responseStatus: "accepted" }, { responseStatus: "needsAction" }] });
  timed(monday, "14:00", "14:30", "Call the bank");
  timed(tuesday, "10:00", "10:30", "Stand-up");
  timed(tuesday, "19:30", "20:30", "Five-a-side");
  timed(wednesday, "09:00", "17:00", "Workshop");
  allDay(wednesday, 1, "Rent day");
  for (const day of days.filter((one) => one > wednesday)) timed(day, "11:00", "11:30", "Planning");
  rain.push({ from: at(friday, "10:00"), to: at(friday, "14:00") }, { from: at(sunday, "00:30"), to: at(sunday, "06:00") }, { from: at(tuesday, "16:30"), to: at(tuesday, "20:00") });
  frost.push({ from: at(tuesday, "01:00"), to: at(tuesday, "07:00") });

  act(week.from, "10:00", "sets a daily reminder", (kit) => kit.phone("POST", "/reminders", { text: "take the vitamins", at: iso(at(dayAfter(week.from, 1), "09:00")), repeat: "daily", urgent: false }), [200, 201]);
  act(friday, "20:00", "sets a reminder for the bins", (kit) => kit.phone("POST", "/reminders", { text: "put the green bin out", at: iso(at(wednesday, "20:00")), repeat: null, urgent: false }), [200, 201]);
  act(friday, "20:01", "sets a reminder just after the clocks change", (kit) => kit.phone("POST", "/reminders", { text: "check the oven clock", at: iso(at(sunday, "03:05")), repeat: null, urgent: true }), [200, 201]);
  act(friday, "20:02", "adds a countdown", (kit) => kit.phone("POST", "/countdowns", { name: "the lab open day", date: wednesday }), [200, 201]);
  act(friday, "20:03", "writes a list", (kit) => kit.phone("POST", "/lists/shopping/items", { text: "milk" }), [200, 201]);
  act(friday, "18:00", "sets a ten-minute timer", (kit) => kit.phone("POST", "/reminders", { text: "pasta", at: iso(at(friday, "18:10")), repeat: null, urgent: true, kind: "reminder", timer: true }), [200, 201]);
  moment(friday, "18:05", "a timer half way", { phone: ["home", "lists/reminders"] });
  moment(friday, "18:09", "a timer's last minute");
  moment(friday, "18:11", "a timer just over", { phone: ["home"] });
  act(friday, "19:00", "puts music on", (kit) => kit.house({ music: { from: at(friday, "19:00"), to: at(friday, "20:30") } }));
  act(friday, "19:30", "starts a print", (kit) => kit.house({ print: { from: at(friday, "19:30"), name: "lab-bracket", layers: 90, stepMs: 2 * minuteMs } }));
  moment(friday, "20:10", "printing with music on", { wall: ["printer", "music", "bench"], phone: ["home", "workshop/print", "media/listen"] });
  act(friday, "21:00", "plays a game", (kit) => kit.house({ gaming: { from: at(friday, "21:00"), to: at(friday, "22:40") } }));
  moment(friday, "21:40", "gaming while it prints", { wall: ["games", "printer"], phone: ["home"] });
  moment(friday, "22:50", "the print has finished", { wall: ["printer"], phone: ["workshop/print"] });

  act(saturday, "10:00", "Jellyfin stops", (kit) => kit.house({ down: ["jellyfin"] }));
  moment(saturday, "10:20", "an app is down", { wall: ["server", "library", "security"], phone: ["home", "health"] });
  act(saturday, "11:30", "Jellyfin is back", (kit) => kit.house({ down: [] }));
  moment(saturday, "11:45", "the app is back", { wall: ["server"], phone: ["health"] });
  act(saturday, "19:00", "guests come", mode("guest"));
  moment(saturday, "19:10", "guests are here", { wall: ["calendar", "daymap", "train", "server", "games", "how", "ask"], phone: ["home", "day/map"] });
  phil.push({ from: at(saturday, "21:00"), place: "pub", awake: true }, { from: at(saturday, "23:10"), place: "home", awake: true }, { from: at(sunday, "00:20"), place: "home", awake: false });
  act(saturday, "23:30", "guests go", mode("normal"));
  act(sunday, "00:10", "says goodnight late", mode("bedtime"));
  moment(sunday, "00:58", "before the clocks change", { wall: ["calendar"], phone: ["home"] });
  moment(sunday, "03:02", "after the clocks change", { wall: ["calendar", "weather"], phone: ["home"] });
  moment(sunday, "03:06", "a reminder in the night");

  act(sunday, "15:00", "the disk fills up", (kit) => kit.disk(true));
  act(sunday, "15:05", "adds a reminder with no room", (kit) => kit.phone("POST", "/reminders", { text: "never saved", at: iso(at(monday, "10:00")), repeat: null, urgent: false }), [500, 507]);
  act(sunday, "15:06", "adds to a list with no room", (kit) => kit.phone("POST", "/lists/shopping/items", { text: "never saved" }), [500, 507]);
  act(sunday, "15:07", "adds a countdown with no room", (kit) => kit.phone("POST", "/countdowns", { name: "never saved", date: wednesday }), [500, 507]);
  act(sunday, "15:08", "goes into coding mode with no room", (kit) => kit.phone("POST", "/mode", { mode: "coding", by: "phone" }));
  moment(sunday, "15:15", "a full disk", { wall: ["server"], phone: ["home", "lists/reminders"] });
  act(sunday, "16:00", "the disk has room again", (kit) => kit.disk(false));
  act(sunday, "16:05", "back to normal", mode("normal"));
  act(sunday, "16:10", "starts the hub again after a full disk", (kit) => kit.restart());
  moment(sunday, "16:20", "after the full disk", { phone: ["home", "lists/reminders"] });

  act(monday, "10:00", "the internet goes", (kit) => kit.house({ internet: false }));
  moment(monday, "10:25", "no internet for a while", { wall: ["train", "weather", "calendar", "music", "server"], phone: ["home", "travel/now"] });
  act(monday, "11:00", "the internet is back", (kit) => kit.house({ internet: true }));
  moment(monday, "11:20", "the internet is back", { wall: ["weather", "calendar"], phone: ["home"] });
  act(monday, "16:00", "the Wi-Fi drops", (kit) => kit.wifi(false));
  act(monday, "16:12", "the Wi-Fi is back", (kit) => kit.wifi(true));
  moment(monday, "16:14", "just after the Wi-Fi came back");
  act(monday, "20:00", "locks the hub down", (kit) => kit.phone("POST", "/lockdown", { by: "phone" }));
  moment(monday, "20:05", "locked down", { wall: ["calendar"], phone: ["home"] });
  act(monday, "20:10", "undoes the lockdown", (kit) => kit.unlock());

  act(tuesday, "12:55", "sets a timer before a restart", (kit) => kit.phone("POST", "/reminders", { text: "tea", at: iso(at(tuesday, "13:10")), repeat: null, urgent: true, kind: "reminder", timer: true }), [200, 201]);
  act(tuesday, "13:00", "the hub starts again", (kit) => kit.restart());
  moment(tuesday, "13:03", "just after a restart", { phone: ["home"] });
  act(wednesday, "03:00", "the server starts again in the night", (kit) => kit.restart(90 * 1000));
  moment(wednesday, "03:04", "just after a restart in the night");

  for (const day of days) if (inOffice(day)) act(day, "20:30", "plays a game", (kit) => kit.house({ gaming: { from: at(day, "20:30"), to: at(day, "22:10") }, music: { from: at(day, "18:50"), to: at(day, "20:20") } }));
  act(week.from, "08:40", "opens a page by voice", open("daymap"));

  const inRange = (one) => one.at >= start && one.at < end;
  phil.sort((a, b) => a.from - b.from);
  return { name, start, end, days, events, rain, frost, commits, phil, acts: acts.filter(inRange).sort((a, b) => a.at - b.at), moments: moments.filter(inRange).sort((a, b) => a.at - b.at), inOffice };
}

const spot = (one) => ({ lat: one.lat, lon: one.lon });
export function whereIs(phil, now, legs = { home, office, pub }) {
  const index = Math.max(0, phil.findLastIndex((one) => one.from <= now));
  const span = phil[index];
  if (span.place !== "out") return { ...spot(legs[span.place]), moving: false, awake: span.awake, place: span.place };
  const was = legs[phil[index - 1]?.place] ?? home;
  const next = phil[index + 1];
  const to = legs[next?.place] ?? home;
  const part = next === undefined ? 0 : (now - span.from) / (next.from - span.from);
  if (was === to) {
    const out = Math.sin(part * Math.PI) * 0.012;
    return { lat: was.lat + out, lon: was.lon + out, moving: true, awake: true, place: "out" };
  }
  return { lat: was.lat + (to.lat - was.lat) * part, lon: was.lon + (to.lon - was.lon) * part, moving: true, awake: true, place: "out" };
}

export function fixesDue(phil, from, to) {
  const list = [];
  for (let at = Math.ceil(from / minuteMs) * minuteMs; at < to; at += minuteMs) {
    const spot = whereIs(phil, at);
    if (!spot.moving && at % (15 * minuteMs) !== 0) continue;
    list.push({ lat: Math.round(spot.lat * 1e5) / 1e5, lon: Math.round(spot.lon * 1e5) / 1e5, acc: 12, vel: spot.moving ? 8 : 0, tst: Math.floor(at / 1000) });
  }
  return list;
}

export const phoneHeaders = { authorization: `Bearer ${tokens.location}`, "x-forwarded-proto": "https", "x-forwarded-for": "100.64.0.7" };
