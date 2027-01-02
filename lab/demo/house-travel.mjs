import { hashOf } from "./house-pictures.mjs";
import { json } from "./house-replies.mjs";

const minuteMs = 60_000;
const two = (value) => String(value).padStart(2, "0");
export const stationNames = { XAC: "Fernley", XBJ: "Bracken Junction", XCP: "Copper Lane", XDR: "Saltmarsh Road", XEB: "Marlow Cross", XFX: "Foxhollow", XGL: "Larkfield", XHH: "Tidewell" };
const late = ["a signalling problem at Copper Lane", "a slow-running goods train ahead", "swans on the line near Saltmarsh Road", "a shortage of train crew", "earlier busy platforms"];
const off = ["a fault on the train", "a shortage of train crew", "a points failure at Saltmarsh Road"];

export function nameTheRailway({ standInStations, standInOperator, standInPassing, standInLines }, { standInPlaceList }) {
  for (const one of [...standInStations, ...standInPlaceList]) one.name = stationNames[one.code] ?? one.name;
  standInPassing.name = "Tern Sidings";
  standInOperator.name = "Wren Railways";
  for (const line of standInLines) Object.assign(line, { first: line.first % line.every, last: 24 * 60 - line.every + (line.first % line.every) });
  const branch = standInLines.find((line) => line.id === "C");
  Object.assign(branch, { first: (branch.first + branch.every - 9) % branch.every, last: 24 * 60 - branch.every + ((branch.first + branch.every - 9) % branch.every), stops: [{ code: "XAC", at: 0, platform: "2" }, ...branch.stops.map((stop) => ({ ...stop, at: stop.at + 9 }))] });
}

export function rail(reply) {
  const board = JSON.parse(reply.body);
  for (const train of board.trainServices ?? []) {
    for (const [booked, shown] of [["std", "etd"], ["sta", "eta"]]) {
      const minutes = /^\d\d:\d\d$/.test(train[shown] ?? "") ? ((Number(train[shown].slice(0, 2)) - Number(train[booked].slice(0, 2))) * 60 + Number(train[shown].slice(3)) - Number(train[booked].slice(3)) + 1440) % 1440 : 0;
      if (minutes > 0 && minutes < 5) train[shown] = "On time";
    }
    const pick = hashOf(`${train.std ?? train.sta}${train.platform}`);
    if (train.delayReason) train.delayReason = `This train has been delayed by ${late[pick % late.length]}`;
    if (train.cancelReason) train.cancelReason = `This train has been cancelled because of ${off[pick % off.length]}`;
  }
  board.nrccMessages = [{ Value: "The lift at Marlow Cross is being mended until Friday. Please use the ramp by platform 4, or ask a member of staff." }];
  return json(board);
}

const stops = {
  station: ["Station Approach", 0.004, 0.009], lantern: ["Lantern Square", 0.0015, 0.0165], market: ["Market Cross", -0.0005, 0.0245], brewery: ["Old Brewery", -0.003, 0.033], canal: ["Canal Basin", -0.0045, 0.042], harbour: ["Harbour Steps", -0.0075, 0.051], light: ["Lighthouse Road", -0.0125, 0.06],
  juniper: ["Juniper Lane", 0.0005, 0.002], cricket: ["Cricket Ground", 0.0015, -0.007], park: ["Park Gates", 0.006, -0.015], botanic: ["Botanic Gardens", 0.0115, -0.021], observatory: ["Observatory Hill", 0.0185, -0.026],
  mills: ["Paper Mills", 0.0105, 0.0235], college: ["The College", 0.0175, 0.0225], hospital: ["Infirmary", 0.0245, 0.0275], airfield: ["Airfield", 0.033, 0.0355], dock: ["Salt Dock", -0.0095, 0.021], ferry: ["Ferry Terminal", -0.0175, 0.019],
};
const lines = [
  { id: "H", name: "Harbour line", every: 8, offset: 1, along: ["observatory", "botanic", "park", "cricket", "juniper", "station", "lantern", "market", "brewery", "canal", "harbour", "light"] },
  { id: "F", name: "Ferry line", every: 12, offset: 4, along: ["airfield", "hospital", "college", "mills", "market", "dock", "ferry"] },
  { id: "C", name: "College line", every: 15, offset: 7, along: ["hospital", "college", "mills", "market", "brewery", "canal", "harbour"] },
];
const ways = lines.flatMap((line) => [1, -1].map((way) => {
  const along = way === 1 ? line.along : [...line.along].reverse();
  const minutes = along.map((_, index) => index * 2 + Math.floor(index / 3));
  return { ...line, way, along, minutes, key: `${line.id}${way === 1 ? "O" : "I"}`, offset: way === 1 ? line.offset : (line.offset + 3) % line.every };
}));
const starts = (way) => Array.from({ length: Math.floor(1440 / way.every) }, (_, index) => way.offset + index * way.every);

export function tramLines({ home, now }) {
  const at = ([, lat, lon]) => [home.lat + lat, home.lon + lon];
  const date = (days) => new Date(now + days * 86_400_000).toISOString().slice(0, 10).replaceAll("-", "");
  const clock = (minute) => `${two(Math.floor(minute / 60))}:${two(minute % 60)}:00`;
  const shape = (way) => {
    const places = way.along.map((key) => at(stops[key]));
    let count = 0;
    return places.flatMap(([lat, lon], index) => {
      const [tolat, tolon] = places[index + 1] ?? [lat, lon];
      const bend = (hashOf([way.along[index], way.along[index + 1] ?? ""].sort().join()) % 9 - 4) * 0.00022;
      return Array.from({ length: index === places.length - 1 ? 1 : 8 }, (_, step) => `${way.key},${(lat + (tolat - lat) * (step / 8) + Math.sin((step / 8) * Math.PI) * bend).toFixed(6)},${(lon + (tolon - lon) * (step / 8)).toFixed(6)},${(count += 1)}`);
    });
  };
  const files = {
    "routes.txt": ["route_id,agency_id,route_short_name,route_type", ...lines.map((line) => `${line.id},T,${line.name},0`)],
    "trips.txt": ["route_id,service_id,trip_id,trip_headsign,shape_id", ...ways.flatMap((way) => starts(way).map((start) => `${way.id},ALL,${way.key}${start},${stops[way.along.at(-1)][0]},${way.key}`))],
    "stops.txt": ["stop_id,stop_name,stop_lat,stop_lon,location_type,parent_station", ...Object.entries(stops).map(([key, stop]) => `${key},${stop[0]},${at(stop).map((value) => value.toFixed(6)).join(",")},0,`)],
    "stop_times.txt": ["trip_id,arrival_time,departure_time,stop_id,stop_sequence", ...ways.flatMap((way) => starts(way).flatMap((start) => way.along.map((key, index) => `${way.key}${start},${clock(start + way.minutes[index])},${clock(start + way.minutes[index])},${key},${index + 1}`)))],
    "shapes.txt": ["shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence", ...ways.flatMap(shape)],
    "calendar.txt": ["service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date", `ALL,1,1,1,1,1,1,1,${date(-20)},${date(300)}`],
  };
  return (name) => (files[name] === undefined ? null : (async function* () {
    yield* files[name];
  })());
}

export function trams(ask, now, { londonLocalMs, londonDayOf }) {
  if (!ask.path.endsWith("/Metrolinks")) return null;
  const midnight = londonLocalMs(londonDayOf(now), 0);
  const value = Object.entries(stops).flatMap(([key, [name]]) => ways.filter((way) => way.along.slice(0, -1).includes(key)).map((way, index) => {
    const into = way.minutes[way.along.indexOf(key)];
    const found = [-1, 0, 1].flatMap((day) => starts(way).map((start) => {
      const slip = hashOf(`${way.key}${start}`) % 5 === 0 ? 2 : 0;
      return { at: midnight + (day * 1440 + start + into + slip) * minuteMs, double: start % 3 === 0 };
    })).filter((one) => one.at >= now - 20_000).sort((a, b) => a.at - b.at).slice(0, 3);
    const row = { Id: index + 1, Line: way.name, TLAREF: key.slice(0, 3).toUpperCase(), StationLocation: name, Direction: way.way === 1 ? "Outgoing" : "Incoming", Platform: String(way.way === 1 ? 1 : 2), MessageBoard: "<no message>", LastUpdated: new Date(now).toISOString() };
    found.forEach((one, slot) => {
      const wait = Math.max(0, Math.round((one.at - now) / minuteMs));
      Object.assign(row, { [`Dest${slot}`]: stops[way.along.at(-1)][0], [`Wait${slot}`]: String(wait), [`Status${slot}`]: wait === 0 ? "Arrived" : "Due", [`Carriages${slot}`]: one.double ? "Double" : "Single" });
    });
    return row;
  }));
  return json({ value });
}

const flights = [
  ["FNY204", "A320", "A3", 36_000, 441, 71, 0.05], ["WRN71", "B738", "A3", 31_000, 428, 158, -0.12], ["TDL9K", "AT76", "A2", 12_400, 262, 300, 0.09], ["GULL3", "EC35", "A7", 1_400, 118, 24, 0.02], ["BRK550", "A359", "A5", 39_000, 478, 246, 0.15], ["MRL18", "E190", "A3", 24_500, 396, 118, -0.06], ["LARK7", "C172", "A1", 2_600, 96, 205, -0.03],
];
export function planes(ask, now, home) {
  if (!ask.path.startsWith("/v2/point/")) return null;
  const ac = flights.map(([flight, t, category, feet, gs, track, aside], index) => {
    const turn = (track * Math.PI) / 180;
    const speed = (gs * 1.852) / 111.2 / 3_600_000;
    const span = 0.62;
    const along = ((now * speed + index * 0.17) % span) - span / 2;
    return { hex: `de${two(index)}00`, flight: flight.padEnd(8), t, category, alt_baro: feet, alt_geom: feet + 120, gs, track, seen_pos: 1.2, lat: home.lat + Math.cos(turn) * along - Math.sin(turn) * aside, lon: home.lon + Math.sin(turn) * along + Math.cos(turn) * aside };
  });
  return json({ ac, total: ac.length, now, msg: "No error" });
}
