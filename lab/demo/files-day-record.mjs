import { home, office, pub } from "../week/house.mjs";
import { settings } from "./settings.mjs";
import { dayMs, dice, hourMs, minuteMs } from "./files-day-time.mjs";

const cafe = { id: "cafe", name: "Copper Kettle", lat: 10.0038, lon: 20.0062, radius: 60 };
const shore = { id: "shore", name: "Harbour walk", lat: 9.982, lon: 20.021, radius: 250 };
const pitch = { id: "pitch", name: "Five-a-side pitch", lat: 10.017, lon: 19.988, radius: 120 };
const places = [home, office, pub, cafe, shore, pitch].map(({ id, name, lat, lon, radius }) => ({ id, name, lat, lon, radius }));
const weekdays = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const officeDays = settings.OFFICE_DAYS.split(",");

const metresBetween = (a, b) => Math.hypot((a.lat - b.lat) * 111_195, (a.lon - b.lon) * 111_195 * Math.cos((a.lat * Math.PI) / 180));

export function outingsOn(day, { weekday, free, today }) {
  const name = weekdays[weekday(day)];
  const atWork = day !== today && officeDays.includes(name) && !free(day);
  const spot = Number(day.slice(8));
  const walk = { place: null, leave: "08:20", home: "08:50" };
  const evening = name === "thu" ? [{ place: pitch, leave: "19:40", there: "19:52", go: "21:05", home: "21:18" }] : name === "fri" && spot % 2 === 0 ? [{ place: pub, leave: "18:55", there: "19:20", go: "22:10", home: "22:35" }] : [];
  if (atWork) return [{ place: office, leave: "07:19", there: "08:24", go: "17:22", home: "18:31", work: true }, ...evening];
  if (name === "sun") return [{ place: shore, leave: "10:00", there: "10:42", go: "12:05", home: "12:47" }];
  if (name === "sat") return [walk, { place: cafe, leave: "11:10", there: "11:22", go: "12:25", home: "12:40" }];
  return [walk, ...(spot % 3 === 0 ? [] : [{ place: cafe, leave: "12:35", there: "12:46", go: "13:20", home: "13:32" }]), ...evening];
}

export async function recordFiles(kit) {
  const { now, put, load, today, dayOf, at, iso, weekday, back, free } = kit;
  const { whole, pick, chance, next } = dice(97);
  const jot = (day, clock, most = 6) => at(day, clock) + whole(0, most) * minuteMs + whole(0, 59) * 1000;

  const days = back(200);
  const location = await load("location/location.js");
  const trips = days.flatMap((day) => outingsOn(day, kit).map((trip) => ({ ...trip, day, leftAt: jot(day, trip.leave, 2), backAt: jot(day, trip.home, 2), ...(trip.place === null ? {} : { thereAt: jot(day, trip.there, 2), goAt: jot(day, trip.go, 2) }) }))).filter((trip) => trip.backAt < now - 15 * minuteMs);
  const stays = [];
  let homeSince = at(days[0], "00:00");
  for (const trip of trips) {
    stays.push({ place: "home", from: homeSince, to: trip.leftAt });
    if (trip.place !== null) stays.push({ place: trip.place.id, from: trip.thereAt, to: trip.goAt });
    homeSince = trip.backAt;
  }
  stays.push({ place: "home", from: homeSince, to: null });
  const { londonNow } = await load("trains/alerts.js");
  const dayAt = (when) => londonNow(new Date(when)).day;
  const metresOf = (trip) => (trip.place === null ? 2_300 : Math.round(metresBetween(home, trip.place) * 2.3));
  const summary = Object.fromEntries(days.map((day) => [day, { points: 0, metres: 0, visits: [] }]));
  for (const { place, from, to } of stays) summary[dayAt(from)].visits.push({ place, from, to });
  for (const trip of trips) summary[trip.day].metres += metresOf(trip);

  const second = (when) => Math.floor(when / 1000) * 1000;
  const near = (spot, loose = 0.00012) => ({ lat: spot.lat + (next() - 0.5) * loose, lon: spot.lon + (next() - 0.5) * loose });
  const along = (from, to, share, bend) => ({ lat: from.lat + (to.lat - from.lat) * share + Math.sin(share * Math.PI) * bend * (to.lon - from.lon || 0.02), lon: from.lon + (to.lon - from.lon) * share - Math.sin(share * Math.PI) * bend * (to.lat - from.lat || 0.02) });
  const trail = days.slice(-21);
  const fixes = [];
  const fix = (when, spot, vel) => fixes.push({ at: second(when), lat: Math.round(spot.lat * 1e6) / 1e6, lon: Math.round(spot.lon * 1e6) / 1e6, acc: whole(6, 22), vel });
  for (const { place, from, to } of stays) {
    const spot = places.find((one) => one.id === place);
    for (let when = Math.max(from, at(trail[0], "00:00")) + minuteMs; when < (to ?? now - 2 * minuteMs); when += 40 * minuteMs) fix(when, near(spot), 0);
  }
  for (const trip of trips.filter((one) => one.day >= trail[0])) {
    const ways = trip.place === null ? [[home, { lat: home.lat + 0.005, lon: home.lon - 0.006 }, trip.leftAt, (trip.leftAt + trip.backAt) / 2, 0.35], [{ lat: home.lat + 0.005, lon: home.lon - 0.006 }, home, (trip.leftAt + trip.backAt) / 2, trip.backAt, 0.35]] : [[home, trip.place, trip.leftAt, trip.thereAt, 0.12], [trip.place, home, trip.goAt, trip.backAt, -0.12]];
    for (const [from, to, start, end, bend] of ways) {
      const steps = Math.max(6, Math.round((end - start) / (0.75 * minuteMs)));
      const vel = Math.round((metresBetween(from, to) / ((end - start) / hourMs) / 1000) * 1.1);
      for (let step = 1; step < steps; step += 1) fix(start + ((end - start) * step) / steps, along(from, to, step / steps, bend), vel);
    }
  }
  fix(now - 4 * minuteMs, near(home), 0);
  const byDay = Map.groupBy([...new Map(fixes.sort((a, b) => a.at - b.at).map((one) => [one.at, one])).values()], (one) => dayAt(one.at));
  for (const [day, points] of byDay) {
    if (summary[day] === undefined || day < trail[0]) continue;
    summary[day].points = points.length;
    put(`/data/location/trail/${day}.jsonl`, points.map((one) => `${location.trailLine(one)}\n`).join(""));
  }
  for (const day of days.slice(0, -21)) summary[day].points = 60;
  put("/data/location/places.json", { places });
  put("/data/location/days.json", summary);
  put("/data/location/state.json", { place: { at: "home", since: homeSince, candidate: null, last: second(now - 4 * minuteMs) }, anchor: { lat: home.lat, lon: home.lon, at: second(now - 4 * minuteMs) }, starts: {} });

  const worked = trips.filter((trip) => trip.work);
  const lateOn = (index) => [0, 1, 0, 2, 0, 0, 7, 1, 0, 3, 0, 0, 12, 0, 1, 0, 0, 2, 0, 5][index % 20];
  const clockOf = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
  put("/data/commute.json", { journeys: worked.flatMap((trip, index) => [["morning", settings.LEAVE_TRAIN, 7 * 60 + 3, "1", 33], ["evening", "17:34", 17 * 60 + 4, "4", 33]].map(([way, planned, first, platform, ride], turn) => {
    const late = lateOn(index * 2 + turn * 7);
    const off = index % 17 === 9 && turn === 1;
    const taken = off ? "17:49" : planned;
    return { day: trip.day, way, planned, taken, by: "tap", late: off ? 15 : late, cancelled: off, change: null, lost: off ? 15 : late, platform, ride: ride + (late > 5 ? 2 : 0), tram: null, trains: Array.from({ length: 6 }, (_, step) => { const due = clockOf(first + step * 15); return { due, late: off && due === planned ? null : due === taken ? (off ? 0 : late) : whole(0, 10) > 8 ? whole(4, 9) : whole(0, 2), cancelled: off && due === planned }; }) };
  })) });

  const { firstSeq } = await load("events/feed.js");
  const events = (day) => {
    const out = [["backup.ran", at(day, "02:04"), { ok: true }], ["morning.up", jot(day, weekday(day) % 6 === 0 ? "08:02" : "06:41"), { by: "voice" }], ["mode.switched", at(day, "06:30"), { to: "normal", from: "bedtime", by: "schedule" }], ["room.stirred", jot(day, "06:38"), {}], ["dogs.fed", jot(day, "07:25"), {}], ["reminder.due", at(day, "09:30"), { id: "5f1c20ab", urgent: false, late: false }], ["deal.found", jot(day, "10:38"), { count: 1 }], ["note.arrived", jot(day, "14:12"), { count: 1 }], ["lookup.finished", jot(day, "16:27"), { sites: 4 }], ["dogs.fed", jot(day, "17:45"), {}], ["mode.switched", jot(day, "20:05"), { to: "gaming", from: "normal", by: "voice" }], ["game.achievement", jot(day, "21:02"), { platform: "steam", count: 1 }], ["mode.switched", jot(day, "22:10"), { to: "normal", from: "gaming", by: "voice" }], ["mode.switched", at(day, "23:30"), { to: "bedtime", from: "normal", by: "voice" }]];
    for (const trip of trips.filter((one) => one.day === day)) {
      if (trip.place === null) out.push(["dogs.walked", trip.backAt, {}]);
      else out.push(["place.left", trip.leftAt, {}], ["place.arrived", trip.thereAt, {}], ["place.left", trip.goAt, {}]);
      out.push(["place.arrived", trip.backAt, {}]);
      if (trip.work) out.push(["trains.changed", jot(day, "16:58"), { count: 1 }]);
    }
    return out.filter(([, when]) => when < now - minuteMs).sort((a, b) => a[1] - b[1]);
  };
  const feeds = new Map(back(14).map((day) => [day, events(day)]));
  for (const day of back(2)) put(`/data/events/${day}.jsonl`, feeds.get(day).map(([kind, when, facts], index) => `${JSON.stringify({ seq: firstSeq(day) + index + 1, at: iso(when), kind, facts })}\n`).join(""));

  const yesterday = dayOf(-1);
  put("/data/diary/written.json", { day: yesterday });
  put("/data/patterns.json", { since: dayOf(-60), seq: firstSeq(today) + feeds.get(today).length, days: Object.fromEntries(back(14).map((day, index) => [day, { bedtime: null, snoozes: {}, trains: index % 3 === 0 ? 1 : 0, backupsOk: feeds.get(day).some(([kind]) => kind === "backup.ran") ? 1 : 0, backupsFailed: 0 }])), offers: [] });
  put("/data/month-tally.json", { since: dayOf(-60), days: Object.fromEntries(back(30).map((day) => [day, Object.fromEntries(Object.entries({ mornings: day === today && now < at(0, "06:50") ? 0 : 1, trains: worked.some((trip) => trip.day === day) ? whole(1, 3) : 0, reminders: day === today ? 0 : whole(1, 3), bins: weekday(day) === 2 && day !== today ? 1 : 0 }).filter(([, count]) => count > 0))])) });

  const hour = Math.floor((now - at(0, "00:00")) / hourMs);
  const shape = { jarvis: [0, 0, 0, 0, 0, 0, 2, 5, 3, 2, 1, 1, 3, 2, 1, 1, 2, 4, 5, 6, 5, 4, 2, 1, 0], pages: [0, 0, 0, 0, 0, 0, 6, 14, 9, 5, 4, 5, 9, 6, 4, 4, 6, 12, 14, 11, 13, 10, 6, 2, 0], songs: [0, 0, 0, 0, 0, 0, 2, 9, 11, 13, 12, 10, 8, 12, 14, 13, 11, 9, 12, 7, 3, 0, 0, 0, 0] };
  put("/data/daymap/tally.json", Object.fromEntries(back(31).map((day) => [day, { ...Object.fromEntries(Object.entries(shape).map(([kind, most]) => [kind, most.map((count, index) => (day === today && index >= hour ? 0 : Math.max(0, Math.round(count * (0.6 + next() * 0.7)))))])), lastSong: null }])));

  const { openPlaces } = await load("opens/ids.js");
  const usual = { home: 9, more: 2, travel: 3, "travel/now": 3, lists: 2, "lists/reminders": 2, "lists/lists": 2, calendar: 2, weather: 2, jarvis: 3, "jarvis/say": 3, "jarvis/inbox": 1, day: 2, "day/map": 2, media: 2, "media/listen": 2, wall: 2, "wall/wand": 2, room: 3, "room/lights": 3, workshop: 2, "workshop/print": 2, studios: 1, deals: 1, parts: 1, robots: 1, house: 1, "tile:train": 2, "tile:weather": 2, "tile:reminders": 1, "tile:status": 1, "wall:daymap": 2, "wall:weather": 2, "wall:music": 2, "wall:train": 1, "wall:server": 1, "wall:sky": 1, "wall:robots": 1 };
  const counted = Object.entries(usual).filter(([id]) => id.startsWith("wall:") || openPlaces.includes(id));
  put("/data/app-opens.json", { days: Object.fromEntries(back(90).map((day) => [day, Object.fromEntries(counted.flatMap(([id, most]) => { const count = day === today && hour < 7 ? 0 : whole(0, most); return count === 0 ? [] : [[id, count]]; }))])) });
  put("/data/wall-favourites.json", { pages: ["daymap", "train", "weather", "music", "robots", "sky"] });
  put("/data/station-favourites.json", { favourites: settings.STATION_BOARD_NAMES === undefined ? [] : settings.STATION_BOARD_NAMES.split(",").slice(0, 4).map((one) => { const [name, crs] = one.split(":"); return { crs, name }; }) });
  put("/data/page-review.json", { pages: Object.fromEntries(["daymap", "weather", "train", "music", "robots"].map((id, index) => [id, { pile: "finished", note: null, at: kit.ago(12 + index, "19:30") }])) });

  const { leads } = await load("forecast/forecast.js");
  for (const day of back(8)) {
    const start = Date.parse(`${day}T00:00:00Z`);
    const lines = Array.from({ length: 24 }, (_, index) => start + index * hourMs).filter((when) => when < now).flatMap((when) => leads.map((lead) => { const wet = pick([0, 5, 10, 10, 20, 45]); return JSON.stringify({ t: "f", made: iso(when - lead * hourMs), hour: iso(when), lead, openmeteo: { temp: warm(when), rain: wet }, metoffice: { temp: Math.round((warm(when) + (next() - 0.5) * (0.6 + lead / 12)) * 10) / 10, rain: Math.min(100, wet + whole(0, 2) * 5) } }); }));
    if (lines.length > 0) put(`/data/forecast/${day}.jsonl`, `${lines.join("\n")}\n`);
  }

  const { slotKey, mostSlots } = await load("trainexplorer/platforms.js");
  const { trainsOn } = await load("rtt/stand-in.js");
  const seen = back(11).slice(0, 10);
  const slots = new Map();
  for (const train of trainsOn(today)) for (const stop of train.line.stops) {
    if (!["XAC", "XEB"].includes(stop.code) || slots.size >= mostSlots - 20) continue;
    const minutes = train.start + stop.at;
    if (minutes >= 1440) continue;
    slots.set(slotKey(stop.code, clockOf(minutes)), seen.map((day, index) => ({ day, platform: index === 3 && chance(0.2) ? "2" : stop.platform })));
  }
  put("/data/train-explorer/platforms.json", { slots: Object.fromEntries(slots) });

  const { hashOf } = await load("sensors/boards.js");
  const boards = [["room", "Bedroom", "room"], ["room-door", "Bedroom door", "door"], ["room-window", "Bedroom window", "window"], ["filament-box", "Filament box", "filament"]];
  put("/data/sensor-boards.json", { v: 1, boards: boards.map(([id, name, role], index) => ({ id, name, role, hash: hashOf(`demo-sensor-${index + 1}`), addedAt: kit.ago(70 - index * 9, "15:20"), tokenAt: kit.ago(70 - index * 9, "15:20") })) });
  const step = 15 * minuteMs;
  const quarters = Array.from({ length: 190 }, (_, index) => Math.floor(now / step) * step - (190 - index) * step);
  const lastWalk = trips.at(-1)?.backAt ?? now - 5 * hourMs;
  put("/data/sensor-readings.json", { v: 1, boards: Object.fromEntries(boards.map(([id]) => {
    const last = sensorReadings(id, now);
    return [id, { last: { board: id, at: iso(now - 20_000), temp: last.temp, humidity: last.humidity, light: last.light ?? null, pressure: null, motion: id === "room" ? { now: true, lastAt: iso(now - 20_000) } : null, open: id === "room-door" ? { now: false, since: iso(lastWalk) } : id === "room-window" ? { now: false, since: iso(Math.min(at(-1, "18:55"), now - hourMs)) } : null }, steps: quarters.map((when) => { const { temp, humidity } = sensorReadings(id, when); return { at: iso(when), temp, humidity, pressure: null }; }) }];
  })) });
}

const tenth = (value) => Math.round(value * 10) / 10;
const turnOf = (when, from) => Math.sin(((when % dayMs) / dayMs - from) * 2 * Math.PI);
const warm = (when) => tenth(11 + 4 * turnOf(when, 0.375));
const rooms = { room: (when) => [19.6 + 1.6 * turnOf(when, 0.38), 47 - 4 * turnOf(when, 0.25)], "room-door": (when) => [warm(when) + 3, 58], "room-window": (when) => [18.8 + turnOf(when, 0.4), 51], "filament-box": (when) => [21.4, 17 + Math.sin(when / dayMs)] };
const more = { room: { light: 34, motion: true }, "room-door": { open: false }, "room-window": { open: false }, "filament-box": {} };
function sensorReadings(id, when) {
  const [temp, humidity] = rooms[id](when).map(tenth);
  return { temp, humidity, ...more[id] };
}
