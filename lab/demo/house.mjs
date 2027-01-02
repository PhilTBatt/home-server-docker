import * as fs from "./node/fs.mjs";
import { createHouse, home } from "../week/house.mjs";
import { listingsFor } from "./files-day-deals.mjs";
import { createFootball, createGames } from "./house-games.mjs";
import { createCalendar, createMailbox, googleSignIn } from "./house-google.mjs";
import { createMedia } from "./house-media.mjs";
import { createMusic } from "./house-music.mjs";
import { createAdguard, createBeszel, createGithub, createModelSites, createShops, createStation, kuma, tailscale } from "./house-server.mjs";
import { json } from "./house-replies.mjs";
import { partMade } from "./files-making-parts.mjs";
import { filmThePrinter } from "./house-printer.mjs";
import { nameTheRailway, planes, rail, tramLines, trams } from "./house-travel.mjs";
import { createWeather } from "./house-weather.mjs";
import { settings } from "./settings.mjs";

const dayMs = 24 * 3_600_000;
const musicScopes = ["user-read-playback-state", "user-modify-playback-state", "user-read-currently-playing", "playlist-read-private", "playlist-read-collaborative", "playlist-modify-public", "playlist-modify-private", "user-library-modify", "user-follow-modify", "user-read-private", "user-read-recently-played"];
const mediaHosts = ["jellyfin", "qbittorrent", "sonarr", "radarr", "seerr"];
const boardNames = { room: "Bedroom", "filament-box": "Filament box", "room-door": "Bedroom door", "room-window": "Bedroom window" };

function put(path, value) {
  fs.mkdirSync(path.slice(0, path.lastIndexOf("/")), { recursive: true });
  fs.writeFileSync(path, `${JSON.stringify(value)}\n`);
}

export function binDays(today, { dayAfter }) {
  const monday = dayAfter(today, -((new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7));
  return Array.from({ length: 9 }, (_, week) => {
    const date = dayAfter(monday, week * 7 + 3);
    return week % 2 === 0 ? [{ date, bin: "GREEN" }, { date, bin: "FOOD" }] : [{ date, bin: "BLACK" }, { date, bin: "FOOD" }, ...(week % 4 === 1 ? [{ date, bin: "BROWN" }] : [])];
  }).flat().filter((one) => one.date >= today);
}

export async function createDemoHouse({ now, load }) {
  const [clock, rtt, lab, boards, railStations, gtfs, bins, printer] = await Promise.all([load("rtt/clock.js"), load("rtt/stand-in.js"), load("lab/fixtures.js"), load("lab/boards.js"), load("railstations/stand-in.js"), load("trams/gtfs.js"), load("bins/collections.js"), load("printer/fixtures.js")]);
  nameTheRailway(rtt, railStations);
  for (const board of boards.labBoards) board.name = boardNames[board.id] ?? board.name;
  filmThePrinter(printer.cameraPictures, now);
  const house = createHouse({ ...clock, ...rtt, fixtureFor: lab.fixtureFor });
  const music = createMusic(now);
  const weather = createWeather({ clock, home });
  const mailbox = await createMailbox(now, load);
  const calendar = createCalendar(now, clock);
  const media = createMedia(now);
  const games = createGames(now, clock);
  const football = createFootball(now);
  const beszel = createBeszel(now);
  const adguard = createAdguard(clock);
  const github = createGithub(now, clock);
  const shops = createShops(now, listingsFor);
  const models = createModelSites();
  const station = createStation(now);

  put("/spotify/tokens.json", { refreshToken: "demo-spotify-refresh-token", scopes: musicScopes, signedInAt: new Date(now - 90 * dayMs).toISOString(), refreshedAt: new Date(now - dayMs).toISOString() });
  put("/google/tokens.json", googleSignIn(now));
  const today = clock.londonDayOf(now);
  const address = { house: settings.BINS_HOUSE, street: settings.BINS_STREET, postcode: settings.BINS_POSTCODE.replace(" ", "") };
  put("/data/bins/bins.json", { version: 1, built: new Date(now - dayMs / 2).toISOString(), address: bins.addressKey(address), collections: binDays(today, clock), rows: { premises: 4_812, jobs: 31_260 } });
  const out = { from: settings.TRAMS_FROM, to: settings.TRAMS_TO };
  put("/data/tram-timetable/timetable.json", await gtfs.buildTimetable(tramLines({ home, now }), { out, home: { from: out.to, to: out.from }, places: ["Harbour Steps", "Lantern Square"] }, new Date(now), true));

  const answers = [
    [(host) => host.endsWith("raildata.org.uk"), (ask, at) => rail(house.answer(ask, at))],
    [(host) => host === "api.open-meteo.com", weather.answer],
    [(host) => host === "www.googleapis.com", calendar],
    [(host) => host.endsWith("googleapis.com"), mailbox],
    [(host) => host.endsWith("spotify.com") || host === "i.scdn.co", music.answer],
    [(host) => host === "api.adsb.lol", (ask, at) => planes(ask, at, home)],
    [(host) => host.endsWith("tfgm.com"), (ask, at) => trams(ask, at, clock)],
    [(host) => mediaHosts.includes(host), media.answer],
    [(host) => host === "api.steampowered.com", games.steam],
    [(host) => host === "xbl.io" || host === "api.xbl.io", games.xbox],
    [(host) => host === "api.football-data.org", football],
    [(host) => host === "beszel", beszel],
    [(host) => host === "kuma", kuma],
    [(host) => host === "adguard", adguard],
    [(host) => host === "api.tailscale.com", tailscale],
    [(host) => host === "api.github.com", github],
    [(host) => host === "api.ebay.com", shops],
    [(host) => host.endsWith("thingiverse.com"), models],
    [(host) => host === "openscad", (ask) => {
      if (ask.path !== "/render") return json({ ok: true });
      const made = partMade(ask.body);
      return made.bytes === undefined ? json(made.body, made.status) : { status: 200, body: made.bytes, headers: { "content-type": "model/stl" } };
    }],
    [(host) => host === "nasa-public-data.s3.amazonaws.com", station],
  ];

  async function answer(ask, at) {
    if (ask.host === "www.googleapis.com" && !ask.path.startsWith("/calendar/")) return mailbox(ask);
    const mine = answers.find(([fits]) => fits(ask.host));
    return (await mine?.[1](ask, at)) ?? house.answer(ask, at);
  }
  return { answer, state: house.state };
}
