import { labDoor, pretendOpenerHost, pretendSensorHost } from "../door/stand-in.js";
import { labJpg, labMp4 } from "./blender-files.js";
import { createStandInPlug } from "../printer/plug-stand-in.js";

export type StandinAsk = { method: string; host: string; path: string; query: URLSearchParams; body: string };

export type StandinAnswer = { status: number; body?: unknown; text?: string; bytes?: { type: string; data: Buffer } };

export type Fixture = (ask: StandinAsk, now: Date) => StandinAnswer;

export const notInLab: StandinAnswer = { status: 404, body: { lab: "not in the lab yet" } };

export const labPlace = { from: "Example Town", to: "Example City" };

export const labGames = [
  { appid: 400, name: "Lab Game One" },
  { appid: 620, name: "Lab Game Two" },
];

function londonClock(at: Date): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(at);
}

function utcLocal(at: Date): string {
  return at.toISOString().slice(0, 16);
}

function board(ask: StandinAsk, now: Date): StandinAnswer {
  const crs = ask.path.split("/").pop() ?? "";
  if (!/^[A-Z]{3}$/.test(crs)) return notInLab;
  const rows = Math.min(Number(ask.query.get("numRows") ?? "5") || 5, 10);
  const trainServices = Array.from({ length: rows }, (_, index) => {
    const due = new Date(now.getTime() + (12 + index * 15) * 60_000);
    const late = index === 1;
    return {
      std: londonClock(due),
      etd: late ? londonClock(new Date(due.getTime() + 6 * 60_000)) : "On time",
      platform: String(1 + (index % 3)),
      isCancelled: index === 3,
      ...(index === 3 ? { cancelReason: "This train has been cancelled in the lab" } : late ? { delayReason: "This train is late in the lab" } : {}),
      destination: [{ locationName: labPlace.to }],
    };
  });
  return { status: 200, body: { generatedAt: now.toISOString(), crs, locationName: labPlace.from, filterLocationName: labPlace.to, trainServices, nrccMessages: [{ Value: "Lab mode: every train here is made up." }] } };
}

function openMeteo(ask: StandinAsk, now: Date): StandinAnswer {
  if (ask.path !== "/v1/forecast") return notInLab;
  const start = Math.floor(now.getTime() / 3_600_000) * 3_600_000;
  const hours = Array.from({ length: 48 }, (_, index) => new Date(start + index * 3_600_000));
  const dayStart = Math.floor(now.getTime() / 86_400_000) * 86_400_000;
  const days = Array.from({ length: 7 }, (_, index) => new Date(dayStart + index * 86_400_000));
  return {
    status: 200,
    body: {
      utc_offset_seconds: 0,
      current: { time: utcLocal(new Date(start)), temperature_2m: 9.5, apparent_temperature: 7.5, weather_code: 3, wind_speed_10m: 11, is_day: 1 },
      hourly: {
        time: hours.map(utcLocal),
        temperature_2m: hours.map((_, index) => 8 + (index % 24 < 12 ? index % 12 : 12 - (index % 12)) / 2),
        apparent_temperature: hours.map(() => 6),
        precipitation_probability: hours.map((_, index) => (index % 6) * 10),
        precipitation: hours.map((_, index) => (index % 6 === 5 ? 0.6 : 0)),
        weather_code: hours.map((_, index) => (index % 6 === 5 ? 61 : 3)),
        wind_speed_10m: hours.map(() => 10),
        wind_gusts_10m: hours.map(() => 22),
        is_day: hours.map((hour) => (hour.getUTCHours() >= 8 && hour.getUTCHours() < 16 ? 1 : 0)),
      },
      daily: {
        time: days.map((day) => day.toISOString().slice(0, 10)),
        weather_code: days.map((_, index) => (index % 2 === 0 ? 3 : 61)),
        temperature_2m_max: days.map((_, index) => 11 + index),
        temperature_2m_min: days.map((_, index) => 3 + index),
        precipitation_probability_max: days.map((_, index) => (index % 2 === 0 ? 20 : 70)),
        precipitation_sum: days.map((_, index) => (index % 2 === 0 ? 0 : 3.2)),
        sunrise: days.map((day) => utcLocal(new Date(day.getTime() + 8 * 3_600_000))),
        sunset: days.map((day) => utcLocal(new Date(day.getTime() + 16 * 3_600_000))),
      },
    },
  };
}

function steam(ask: StandinAsk, now: Date): StandinAnswer {
  if (ask.path === "/ISteamUser/GetPlayerSummaries/v2/") return { status: 200, body: { response: { players: [{ personastate: 1, communityvisibilitystate: 3, gameid: String(labGames[0].appid), gameextrainfo: labGames[0].name }] } } };
  if (ask.path === "/IPlayerService/GetRecentlyPlayedGames/v1/") return { status: 200, body: { response: { total_count: labGames.length, games: labGames.map((game, index) => ({ ...game, playtime_2weeks: 90 - index * 40, playtime_forever: 900 - index * 300 })) } } };
  if (ask.path === "/ISteamUserStats/GetPlayerAchievements/v1/") {
    const game = labGames.find((one) => String(one.appid) === ask.query.get("appid")) ?? labGames[0];
    const unlockedAt = Math.floor(now.getTime() / 1000) - 3600;
    return { status: 200, body: { playerstats: { success: true, gameName: game.name, achievements: [{ apiname: "LAB_FIRST", name: "First steps", achieved: 1, unlocktime: unlockedAt }, { apiname: "LAB_SECOND", name: "Further on", achieved: 0, unlocktime: 0 }] } } };
  }
  return notInLab;
}

function github(ask: StandinAsk, now: Date): StandinAnswer {
  if (!/^\/repos\/[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+\/commits$/.test(ask.path)) return notInLab;
  const commits = ["Lab commit one", "Lab commit two", "Lab commit three"].map((message, index) => {
    const at = new Date(now.getTime() - (index + 1) * 5 * 3_600_000).toISOString();
    return { sha: String(index + 1).repeat(40), commit: { message, author: { date: at }, committer: { date: at } } };
  });
  return { status: 200, body: commits };
}

function ebay(ask: StandinAsk, now: Date): StandinAnswer {
  if (ask.path === "/identity/v1/oauth2/token" && ask.method === "POST") return { status: 200, body: { access_token: "lab-access-token", expires_in: 7200, token_type: "Application Access Token" } };
  if (ask.path !== "/buy/browse/v1/item_summary/search") return notInLab;
  const itemSummaries = [1, 2, 3].map((n) => {
    const number = String(990_000_000_000 + n);
    return {
      itemId: `v1|${number}|0`,
      legacyItemId: number,
      title: `Lab listing number ${n}`,
      price: { value: `${40 + n * 5}.00`, currency: "GBP" },
      condition: "Used",
      conditionId: "3000",
      buyingOptions: ["FIXED_PRICE"],
      itemLocation: { country: "GB", postalCode: "AB1***" },
      itemCreationDate: new Date(now.getTime() - n * 3_600_000).toISOString(),
      itemWebUrl: `https://www.ebay.co.uk/itm/${number}`,
      seller: { username: "lab-seller", feedbackPercentage: "99.0", feedbackScore: 100 },
      shippingOptions: [{ shippingCostType: "FIXED", shippingCost: { value: "3.99", currency: "GBP" } }],
    };
  });
  return { status: 200, body: { total: itemSummaries.length, limit: 50, offset: 0, itemSummaries } };
}

function ntfy(ask: StandinAsk): StandinAnswer {
  if (ask.method !== "POST" && ask.method !== "PUT") return notInLab;
  return { status: 200, body: { id: "lab", event: "message" } };
}

function healthchecks(): StandinAnswer {
  return { status: 200, text: "OK" };
}

export const labStl = ["solid lab-block", ...[[0, 0, 0, 20, 10, 0, 20, 0, 0], [0, 0, 0, 0, 10, 0, 20, 10, 0], [0, 0, 5, 20, 0, 5, 20, 10, 5], [0, 0, 5, 20, 10, 5, 0, 10, 5], [0, 0, 0, 20, 0, 0, 20, 0, 5], [0, 0, 0, 20, 0, 5, 0, 0, 5], [0, 10, 0, 20, 10, 5, 20, 10, 0], [0, 10, 0, 0, 10, 5, 20, 10, 5], [0, 0, 0, 0, 0, 5, 0, 10, 5], [0, 0, 0, 0, 10, 5, 0, 10, 0], [20, 0, 0, 20, 10, 5, 20, 0, 5], [20, 0, 0, 20, 10, 0, 20, 10, 5]].map((p) => ` facet normal 0 0 0\n  outer loop\n   vertex ${p[0]} ${p[1]} ${p[2]}\n   vertex ${p[3]} ${p[4]} ${p[5]}\n   vertex ${p[6]} ${p[7]} ${p[8]}\n  endloop\n endfacet`), "endsolid lab-block", ""].join("\n");

function designer(ask: StandinAsk): StandinAnswer {
  if (ask.method === "GET" && ask.path === "/health") return { status: 200, body: { ok: true } };
  if (ask.method === "POST" && ask.path === "/render") return { status: 200, text: labStl };
  return notInLab;
}

function blender(ask: StandinAsk): StandinAnswer {
  if (ask.method === "GET" && ask.path === "/health") return { status: 200, body: { ok: true } };
  if (ask.method === "GET" && ask.path === "/progress") return { status: 200, body: { busy: false, done: 0, of: 1 } };
  const kind = ask.query.get("kind");
  if (ask.method !== "POST" || ask.path !== "/render" || (kind !== "still" && kind !== "turn")) return notInLab;
  return { status: 200, bytes: kind === "still" ? { type: "image/jpeg", data: labJpg } : { type: "video/mp4", data: labMp4 } };
}

export const labPlugHost = "192.168.1.42";
export const labPlugWatts = 85;
const plugClock = { now: 0 };
const labPlug = createStandInPlug({ now: () => plugClock.now, idleWatts: labPlugWatts });

function printerPlug(ask: StandinAsk, now: Date): StandinAnswer {
  plugClock.now = Math.max(plugClock.now, now.getTime());
  const reply = labPlug.answer({ method: ask.method, path: ask.path, query: ask.query });
  return reply.status === 404 ? notInLab : { status: reply.status, body: reply.body };
}

export const fixtures: Record<string, Fixture> = {
  "raildata.org.uk": board,
  "api.open-meteo.com": openMeteo,
  "api.steampowered.com": steam,
  "api.github.com": github,
  "api.ebay.com": ebay,
  "api.sandbox.ebay.com": ebay,
  "ntfy.sh": ntfy,
  "hc-ping.com": healthchecks,
  [pretendOpenerHost]: labDoor,
  [pretendSensorHost]: labDoor,
  openscad: designer,
  blender,
  [labPlugHost]: printerPlug,
};

export function fixtureFor(host: string): Fixture | null {
  const name = host.toLowerCase();
  if (Object.hasOwn(fixtures, name)) return fixtures[name];
  if (name.endsWith(".raildata.org.uk")) return fixtures["raildata.org.uk"];
  return null;
}

export function labScout(now: Date): string {
  const at = now.toISOString();
  const seen = [1, 2, 3].map((n) => ({ ip: `192.168.1.${100 + n}`, mac: `02:00:00:00:00:0${n}`, state: "reachable" }));
  return JSON.stringify({ scout: 1, at, parts: { neigh: { at, ok: true, seen } } }) + "\n";
}
