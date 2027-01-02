import { hashOf } from "./house-pictures.mjs";
import { json } from "./house-replies.mjs";

const hourMs = 3_600_000;
const dayMs = 24 * hourMs;
const warmest = [7.5, 8, 10.5, 13.5, 17, 19.5, 21.5, 21, 18, 14, 10.5, 8];
const wettest = [0.63, 0.66, 0.68, 0.7, 0.72, 0.74, 0.74, 0.72, 0.69, 0.65, 0.63, 0.62];
const tenth = (value) => Math.round(value * 10) / 10;

function drift(name, at, every) {
  const step = Math.floor(at / every);
  const share = (at / every - step) ** 2 * (3 - 2 * (at / every - step));
  const point = (turn) => (hashOf(`${name}|${turn}`) % 10_007) / 10_006;
  return point(step) + (point(step + 1) - point(step)) * share;
}

export function sunOf(day, { lat, lon }) {
  const noon = Date.parse(`${day}T12:00:00Z`);
  const turn = (2 * Math.PI * (noon / dayMs - Date.UTC(new Date(noon).getUTCFullYear(), 0, 1) / dayMs)) / 365.25;
  const tilt = 0.006918 - 0.399912 * Math.cos(turn) + 0.070257 * Math.sin(turn) - 0.006758 * Math.cos(2 * turn) + 0.000907 * Math.sin(2 * turn);
  const slow = 229.18 * (0.000075 + 0.001868 * Math.cos(turn) - 0.032077 * Math.sin(turn) - 0.014615 * Math.cos(2 * turn) - 0.040849 * Math.sin(2 * turn));
  const north = (lat * Math.PI) / 180;
  const half = (Math.acos(Math.cos((90.833 * Math.PI) / 180) / (Math.cos(north) * Math.cos(tilt)) - Math.tan(north) * Math.tan(tilt)) * 180) / Math.PI;
  const middle = noon - (4 * lon + slow) * 60_000;
  return { up: middle - half * 240_000, down: middle + half * 240_000 };
}

export function createWeather({ clock, home }) {
  const { londonDayOf, londonLocalMs, dayAfter, londonClockOf } = clock;
  const suns = new Map();
  const sun = (day) => {
    if (!suns.has(day)) suns.set(day, sunOf(day, home));
    return suns.get(day);
  };
  const month = (at, list) => {
    const date = new Date(at);
    const into = (date.getUTCDate() - 15) / 30;
    const here = date.getUTCMonth();
    const next = (here + (into < 0 ? 11 : 1)) % 12;
    return list[here] + (list[next] - list[here]) * Math.abs(into);
  };
  const damp = (at) => 0.72 * drift("front", at, 15 * hourMs) + 0.28 * drift("shower", at, 2.5 * hourMs);
  const over = (at) => damp(at) - month(at, wettest);
  const isUp = (at) => {
    const { up, down } = sun(londonDayOf(at));
    return at >= up && at < down;
  };
  const warmth = (at) => {
    const hour = ((at - londonLocalMs(londonDayOf(at), 0)) / hourMs) % 24;
    const swing = (isUp(at) ? 3.4 : 3) * Math.cos(((hour - 15) / 24) * 2 * Math.PI);
    return tenth(month(at, warmest) - 3.2 + swing + 5 * (drift("warm", at, 60 * hourMs) - 0.5) - (over(at) > 0 ? 1.4 : 0));
  };
  const wind = (at) => Math.round(4 + 13 * drift("wind", at, 11 * hourMs) + 9 * Math.max(0, over(at) + 0.12) * 4);
  const falls = (at) => (over(at) <= 0 ? 0 : tenth(0.2 + over(at) * 16));
  const chance = (at) => Math.round(Math.min(95, Math.max(2, 46 + over(at) * 330)));
  const code = (at) => {
    const wet = falls(at);
    if (wet > 0 && warmth(at) < 0.8) return wet > 1.2 ? 73 : 71;
    if (wet > 2.6) return warmth(at) > 18 ? 95 : 65;
    if (wet > 1.1) return 63;
    if (wet > 0.5) return 61;
    if (wet > 0) return 51;
    const cloud = damp(at);
    if (cloud < 0.22 && wind(at) < 7 && !isUp(at)) return 45;
    return cloud < 0.36 ? 0 : cloud < 0.46 ? 1 : cloud < 0.56 ? 2 : 3;
  };
  const feels = (at) => tenth(warmth(at) - wind(at) * 0.13);
  const local = (at) => `${londonDayOf(at)}T${londonClockOf(at)}`;
  const hoursOf = (day) => {
    const list = [];
    for (let at = londonLocalMs(day, 0); at < londonLocalMs(dayAfter(day, 1), 0); at += hourMs) list.push(at);
    return list;
  };

  function answer(ask, now) {
    if (ask.path !== "/v1/forecast") return null;
    const today = londonDayOf(now);
    const days = Array.from({ length: Number(ask.query.get("forecast_days") ?? "7") || 7 }, (_, index) => dayAfter(today, index));
    const hours = days.flatMap(hoursOf);
    const minute = Math.floor(now / 900_000) * 900_000;
    const most = (day) => {
      const codes = hoursOf(day).filter((at) => at >= sun(day).up - hourMs && at <= sun(day).down + 2 * hourMs).map(code);
      return Math.max(...codes.filter((one) => one >= 51), -1) > 0 && codes.filter((one) => one >= 51).length > 2 ? Math.max(...codes) : codes.sort((a, b) => a - b)[Math.floor(codes.length / 2)];
    };
    return json({
      utc_offset_seconds: Math.round((Date.parse(`${local(minute)}:00Z`) - minute) / 1000),
      timezone: "Europe/London",
      current: { time: local(minute), temperature_2m: warmth(now), apparent_temperature: feels(now), weather_code: code(now), wind_speed_10m: wind(now), is_day: isUp(now) ? 1 : 0, precipitation: falls(now) },
      hourly: {
        time: hours.map(local),
        temperature_2m: hours.map(warmth),
        apparent_temperature: hours.map(feels),
        precipitation_probability: hours.map(chance),
        precipitation: hours.map(falls),
        weather_code: hours.map(code),
        wind_speed_10m: hours.map(wind),
        wind_gusts_10m: hours.map((at) => Math.round(wind(at) * 1.7 + 3)),
        is_day: hours.map((at) => (isUp(at) ? 1 : 0)),
      },
      daily: {
        time: days,
        weather_code: days.map(most),
        temperature_2m_max: days.map((day) => Math.max(...hoursOf(day).map(warmth))),
        temperature_2m_min: days.map((day) => Math.min(...hoursOf(day).map(warmth))),
        precipitation_probability_max: days.map((day) => Math.max(...hoursOf(day).map(chance))),
        precipitation_sum: days.map((day) => tenth(hoursOf(day).reduce((sum, at) => sum + falls(at), 0))),
        sunrise: days.map((day) => local(sun(day).up)),
        sunset: days.map((day) => local(sun(day).down)),
      },
    });
  }

  return { answer, warmth, falls, code, wind, sun };
}
