// @ts-check
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

/**
 * @param {string} file
 * @param {string} name
 * @returns {any}
 */
export function fixture(file, name) {
  const text = readFileSync(new URL(`./${file}.test.js`, import.meta.url), "utf8");
  /** @type {Record<string, unknown>} */
  const known = {};
  for (const found of text.matchAll(/^const (\w+) = (.*|[^\n]*[[{(]\n(?: .*\n|\n)*[\]})]+[^\n]*);$|^function (\w+)\((.*)\) \{\n([^]*?)\n\}$/gm)) {
    const [, constant, value, made, taken, body] = found;
    const source = constant === undefined ? `function (${taken}) {\n${body}\n}` : value;
    try {
      known[constant ?? made] = runInThisContext(`((${Object.keys(known).join(", ")}) => (${source}))`)(...Object.values(known));
    } catch {}
    if ((constant ?? made) === name) break;
  }
  if (!(name in known)) throw new Error(`no ${name} in ${file}.test.js`);
  return typeof known[name] === "function" ? known[name] : structuredClone(known[name]);
}

const now = Date.parse("2026-12-14T08:05:00.000Z");
const minute = 60_000;
const hour = 60 * minute;
const day = 24 * hour;

/**
 * @param {number} ms
 * @returns {string}
 */
export function away(ms) {
  return new Date(now + ms).toISOString();
}

const offNow = ["trainExplorer", "trainJourneys", "trainShare", "trainDiagram", "trainMap", "leavePlan", "shared", "projector", "tvs"];
const always = ["alerts", "heartbeat", "dailySummary", "memoryInbox", "memoryUpload", "deals", "findPhone", "trains", "reminders", "chores", "sessions", "spotify", "talk", "wall", "events", "morning", "switches", "modes", "settings", "loginSessions"];
const others = ["lights", "driveMode", "scenes", "door", "sensors", "trainAlerts", "search", "expiryAlerts", "watchers", "catchUp", "phrases", "routines", "imageUpdates", "trainJourneys", "labNotebook", "bins", "tvs", "trainDiagram", "trainMap", "cast", "trainShare", "trainExplorer", "trackpad", "touch", "hands", "stationBoards", "shared", "settingsGeneral", "roomTwin", "privacy", "phoneInbox", "faultReports", "parts", "leavePlan", "explain", "deliveries", "deckbuilder", "dealsPage", "countdowns", "commute", "canvasPages", "canvas", "calendar", "dayMap", "devices", "explorer", "forecastHere", "houseMap", "mail", "playTime", "projects", "wand", "wrapped", "projector", "lists", "pageReview", "pairWindow", "library", "libraryYoutube", "printer", "models", "emailReader"];
const rest = ["libraryPhone", "libraryPlay", "libraryWall"];

/**
 * @param {"none" | "few" | "most" | "all"} how
 * @returns {Record<string, boolean>}
 */
export function featuresOf(how) {
  const on = how === "none" ? [] : how === "few" ? always : how === "most" ? [...always, ...others].filter((one) => !offNow.includes(one)) : [...always, ...others, ...rest];
  return { ...Object.fromEntries(always.map((one) => [one, false])), ...Object.fromEntries(on.map((one) => [one, true])) };
}

/**
 * @returns {Record<string, any>}
 */
export function pageReplies() {
  const replies = eachReply();
  const log = replies["/api/workshop-log"];
  const byHand = [
    { ...fixture("notebook", "entry"), at: away(-26 * hour) },
    { id: "0123456789ae", kind: "experiment", title: "Servo jitter", notes: "A 470 uF capacitor stopped it", at: away(-4 * day), photos: ["0123456789abcdee", "0123456789abcded"], sentAt: away(-3 * day) },
  ];
  const shows = { build: "boards", board: "boards", print: "prints", simulation: "simulations", experiment: "experiments" };
  const rows = [...log.entries.map((/** @type {any} */ entry) => ({ book: "log", at: entry.at, show: shows[/** @type {keyof typeof shows} */ (entry.kind)], worked: entry.worked, sentAt: null, entry })), ...byHand.map((/** @type {any} */ entry) => ({ book: "notebook", at: entry.at, show: shows[/** @type {keyof typeof shows} */ (entry.kind)], worked: null, sentAt: entry.sentAt, entry }))].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const counts = Object.fromEntries(["boards", "prints", "simulations", "experiments"].map((show) => [show, rows.filter((row) => row.show === show).length]));
  replies["/api/workshop-log/all"] = { at: log.at, damaged: { log: false, notebook: false }, count: rows.length, counts, rows, more: 0, best: log.best, wrong: log.wrong, most: { ...log.most, handNotes: 4000 }, brain: true, show: null, asked: null };
  return replies;
}

/**
 * @returns {Record<string, any>}
 */
function eachReply() {
  const check = (/** @type {string} */ name, /** @type {string} */ state = "ok", /** @type {string} */ detail = "fine", /** @type {string | null} */ next = null) => ({ name, state, detail, next });
  const event = (/** @type {string} */ account, /** @type {string} */ title, /** @type {string} */ on, /** @type {string} */ from, /** @type {string} */ to, /** @type {string | null} */ location = null, tentative = false) => ({ account, title, start: `${on}T${from}:00.000Z`, end: `${on}T${to}:00.000Z`, allDay: false, kind: "event", tentative, location });
  const film = (/** @type {string} */ title, /** @type {number} */ at, more = {}) => ({ id: `${at}`.padStart(32, "a"), title, kind: "film", series: null, season: null, episode: null, year: 2024, poster: null, progress: null, minutesLeft: null, played: false, ...more });
  const phrase = (/** @type {string} */ id, /** @type {string} */ does, /** @type {string[]} */ says, more = {}) => ({ id, does, says, parts: null, room: true, phone: "asks first", typed: "to Claude", when: null, switches: [], hub: [], ...more });
  const listing = (/** @type {string} */ title, /** @type {number} */ price, /** @type {number} */ underGuide, more = {}) => ({ title, price, postage: 320, total: price + 320, condition: "Used", buying: ["FIXED_PRICE"], url: "https://www.ebay.co.uk/itm/1000000001", endsAt: null, sellerType: "private", underGuide, perUnit: null, detailsMatch: true, great: underGuide > 20, cautions: [], ...more });
  const search = (/** @type {string} */ id, /** @type {string} */ name, /** @type {string} */ group, more = {}) => ({ id, name, group, on: true, matches: 6, lastChecked: away(-4 * minute), problem: null, snoozed: false, snoozedUntil: null, hidden: { price: 3 }, options: null, notes: [], source: "ebay", callsToday: 2, health: [], ...more });
  const idea = (/** @type {string} */ id, /** @type {string} */ name, /** @type {string} */ kind, more = {}) => ({ id, name, kind, inside: "A small motor and plastic gears in a yellow case, with a wheel that pushes on.", goodFor: "The usual first robot: cheap, slow enough, and every guide uses them.", price: { low: 2, high: 3, seen: null }, mind: "3 to 6 V. Never wire one straight to a Pico: it needs a driver board between them.", words: id, link: `https://www.ebay.co.uk/sch/i.html?_nkw=${id}&LH_PrefLoc=1&_sop=10`, starred: false, ...more });
  const matches = (/** @type {string} */ id, /** @type {string} */ name, /** @type {string} */ group, /** @type {number} */ count) => ({ id, name, group, source: "ebay", checkedAt: away(-4 * minute), count, listings: Array.from({ length: Math.min(count, 15) }, (_, index) => listing(`${name} number ${index + 1}`, 3800 + index * 300, 24 - index * 4)) });
  const forecast = fixture("here-card", "forecast");
  forecast.fetchedAt = away(-10 * minute);
  forecast.now = { at: away(0), temp: 7.2, feels: 5, rainChance: 60, rainMm: 0.4, sky: "drizzle", windMph: 9, gustMph: 16, day: true };
  forecast.hours = forecast.hours.map((/** @type {Record<string, unknown>} */ one, /** @type {number} */ index) => ({ ...one, at: new Date(Math.floor(now / hour) * hour + index * hour).toISOString() }));
  const session = fixture("devices-card", "phone");
  return {
    "/api/system/status": { uptimeSeconds: 412_000, memoryTotalMB: 7820, memoryAvailableMB: 2310, diskTotalGB: 466, diskAvailableGB: 301 },
    "/api/system/use": {
      memory: { at: away(-1 * minute), totalMB: 7820, freeMB: 2310, alertMB: 782, parts: [["kokoro", "Kokoro", 920], ["jellyfin", "Jellyfin", 710], ["whisper", "Whisper", 610], ["api", "Hub API", 400]].map(([id, name, mb]) => ({ id, name, mb, atLeast: false, inside: [] })).concat(/** @type {any} */ ([{ id: "others", name: "3 more", mb: 416, atLeast: false, inside: [{ name: "Sonarr", mb: 190 }, { name: "Radarr", mb: 122 }, { name: "AdGuard", mb: 104 }] }, { id: "rest", name: "System and the rest", mb: 2454, atLeast: false, inside: [] }])) },
      disk: { at: away(-5 * minute), totalMB: 477184, freeMB: 308224, alertMB: 47718, parts: [
        { id: "films", name: "Films and shows", mb: 61440, atLeast: false, inside: [{ name: "Films", mb: 40960 }, { name: "Shows", mb: 20480 }] },
        { id: "apps", name: "Apps in use", mb: 31744, atLeast: false, inside: [] },
        { id: "data", name: "App data", mb: 14336, atLeast: true, inside: [{ name: "Jellyfin", mb: 6144 }, { name: "The rest", mb: 8192 }] },
        { id: "rest", name: "System and the rest", mb: 61440, atLeast: false, inside: [] },
      ] },
      measuring: { memory: false, disk: false },
      why: { memory: null, disk: null },
    },
    "/api/system/backup": { lastRun: { time: away(-5 * hour), problem: null }, lastSuccess: away(-5 * hour) },
    "/api/system/alerts": { ok: false, problems: [{ code: "disk", message: "Jellyfin's transcode folder is over 20 GB." }] },
    "/api/system/doctor": { state: "warn", summary: "1 thing to look at, 17 fine, 4 switched off.", checkedAt: away(-3 * minute), checks: [...["Caddy", "AdGuard", "Tailscale", "API", "Jarvis", "Ears"].map((name) => check(name)), check("Jellyfin", "warn", "Transcode folder is 23 GB.", "Clear old transcodes in Jellyfin's dashboard."), ...["Whisper", "Kokoro", "qBittorrent", "Sonarr", "Radarr", "Seerr", "Uptime Kuma", "Beszel", "Heartbeat", "Backup", "Disk"].map((name) => check(name)), ...["Projector", "Train explorer", "Shared", "Lab"].map((name) => check(name, "off", "switched off"))] },
    "/api/diagnostics/speed": fixture("speed-check", "fromTheApi"),
    "/api/system/wifi-reconnects": { total: 14, recent: [{ time: away(-2 * day), message: "reconnected" }] },
    "/api/media/downloads": [
      { name: "Ocean Documentary S02E03", percent: 64, speedKBps: 2400, etaSeconds: 610, state: "downloading" },
      { name: "Northern Lights (2019)", percent: 12, speedKBps: 980, etaSeconds: 3900, state: "downloading" },
    ],
    "/api/media/library": { movies: 412, series: 63, episodes: 2871 },
    "/api/mode": { mode: "normal", since: away(-hour), until: null, by: "phone", held: 0, spotify: false },
    "/api/lockdown": fixture("lockdown-card", "open"),
    "/api/auth/sessions": { sessions: [{ ...session, lastSeenAt: away(-minute) }, { ...fixture("devices-card", "laptop"), lastSeenAt: away(-day) }] },
    "/api/explain/latest": { latest: null },
    "/api/image-updates": fixture("updates-card", "fixture"),
    "/api/privacy": fixture("privacy-card", "fixture"),
    "/api/expiry": { today: "2026-12-14", items: [{ name: "Spotify sign-in", date: "2026-12-26", note: null, daysLeft: 12, overdue: false }, { name: "eBay key", date: "2027-01-23", note: null, daysLeft: 40, overdue: false }] },
    "/api/catch-up": { summary: "12 commits in 2 repos this week.", repos: [{ repo: "home-server-docker", count: 9, more: false, days: [{ day: "2026-12-14", commits: [{ at: away(-hour), message: "The readme's test line" }] }] }, { repo: "card-game", count: 3, more: false, days: [{ day: "2026-12-10", commits: [{ at: away(-4 * day), message: "Add burn" }] }] }] },
    "/api/devices": fixture("home-devices", "page"),
    "/api/explorer": fixture("wall-explorer", "fixture"),
    "/api/house-map": fixture("wall-house", "page")(),
    "/api/memory/inbox": { waiting: 2 },
    "/api/office-days": { days: ["mon", "wed"], today: { day: "2026-12-14", weekday: "mon", office: true, oneOff: false }, tomorrow: { day: "2026-12-15", weekday: "tue", office: false, oneOff: false }, next: { day: "2026-12-16", weekday: "wed" } },
    "/api/trains": { to: "Bravo Junction", departures: [{ due: "08:31", expected: "On time", cancelled: false, platform: "2" }, { due: "08:47", expected: "08:52", cancelled: false, platform: "2" }, { due: "09:01", expected: "On time", cancelled: false, platform: "1" }] },
    "/api/trains/leave": { ...fixture("leave-card", "real"), day: "2026-12-14", usual: "08:31", train: "08:31", expected: "08:31", leaveAt: "08:17" },
    "/api/trains/home": { trains: [], on: null },
    "/api/commute": fixture("wall-commute", "fromTheApi"),
    "/api/stations": { names: [{ name: "home", crs: "AAA" }, { name: "work", crs: "BBB" }], home: true, wall: true, favourites: { chosen: true, most: 4, list: [{ crs: "AAA", name: "Alpha" }, { crs: "BBB", name: "Beta Town" }] } },
    "/api/stations/board": fixture("board-card", "fixture"),
    "/api/reminders": { reminders: [
      { id: "0000000a", text: "Take the parcel back", kind: "reminder", at: away(3 * hour), snoozedTo: null, firedAt: null },
      { id: "0000000b", text: "Ring the dentist", kind: "reminder", at: away(6 * hour), snoozedTo: null, firedAt: null },
      { id: "0000000c", text: "Renew the train card", kind: "reminder", at: away(9 * day), snoozedTo: null, firedAt: null },
      { id: "0000000d", text: "Check the backup drive", kind: "home", at: null, snoozedTo: null, firedAt: null },
      { id: "0000000e", text: "Stop the music", kind: "ask", at: away(13 * hour), home: false, snoozedTo: null, firedAt: null },
    ] },
    "/api/lists": fixture("lists-section", "fromTheApi"),
    "/api/print-list": { most: { items: 100, text: 80, note: 200, title: 80 }, items: [{ id: "0000000a", text: "A hook for the hallway", at: away(-2 * day), note: "the wide one", done: null, model: null }, { id: "0000000b", text: "Cable clips", at: away(-3 * day), note: null, done: null, model: { id: "cable-clip-3", title: "Cable clip v3" } }, { id: "0000000c", text: "Phone stand", at: away(-9 * day), note: null, done: away(-day), model: null }] },
    "/api/lights": fixture("room-lights", "fromTheApi"),
    "/api/wake-light": fixture("room-wake", "fromTheApi"),
    "/api/scenes": fixture("room-scenes", "fromTheApi"),
    "/api/door": fixture("room-door", "fromTheApi"),
    "/api/printer": {
      at: away(0), live: true, why: null, trust: "kept", named: true, plate: null, camera: { state: "waiting", line: "Waiting for the camera's first picture", at: null, last: null }, endedClock: null,
      power: { waiting: [], on: true, watts: 87.4, problem: null, auto: true, keepOnce: false, coolBelow: 45, line: null, last: null, off: { allowed: false, why: "The printer is in the middle of a print, so the hub won't cut its power. Stop the print first", confirm: null } },
      upkeep: { due: ["Clean and oil the X rail"], soon: ["Check the fans for dust and strings"] },
      quiet: { on: false, chosen: false, can: true, why: null, holding: false },
      can: { watch: { state: "works", why: null }, light: { state: "works", why: null }, control: { state: "refused", why: "The printer only takes this in LAN Only with Developer Mode" }, speed: { state: "unknown", why: null }, start: { state: "unknown", why: null } },
      printer: { state: "printing", word: "Printing", tone: "ok", stage: null, percent: 42, layer: 63, layers: 150, minutesLeft: 95, doneAt: away(95 * minute), doneClock: "09:40", nozzle: { now: 219.6, target: 220 }, bed: { now: 60, target: 60 }, heating: false, name: "hallway-hook", file: "hallway-hook.gcode.3mf", external: { type: "PLA", colour: "#161616", bambu: false, remain: "unknown", active: true }, ams: [], light: "on", speed: "standard", firmware: "01.09.00.00", errors: [], lastReportAt: away(-1000) },
    },
    "/api/printer/prints": { at: away(0), hours: 3.2, prints: [{ id: "0123456789ab", name: "hallway-hook", title: "Hallway hook", plate: 1, startedAt: away(-3 * hour), endedAt: away(-hour), result: "finished", minutes: 120, layer: 150, layers: 150, percent: 100, estimateMinutes: 115, grams: 12.3, filaments: [{ type: "PLA", colour: "#161616", grams: 12.3 }], loaded: { type: "PLA", colour: "#161616" }, errors: [], frame: true, hot: false, energyWh: 212.4, startedClock: "07:00", endedClock: "09:00", cost: { energyWh: 212.4, pencePerKwh: 27, electricityPence: 5.7, filamentPence: null, totalPence: null } }] },
    "/api/printer/watch": { on: true, state: "watching", everyMinutes: 5, fromLayer: 3, last: { at: away(-2 * minute), clock: "08:03", verdict: "fine", kind: null }, acted: null, proof: false, today: 4, mostADay: 150 },
    "/api/printer/upkeep": { at: away(0), hours: 3.2, checked: false, note: "Intervals are from Bambu's A1 maintenance page as read on 22 December 2026, not yet checked against the live page or the printer's own reminders", tasks: [{ id: "x-rail", title: "Clean and oil the X rail", state: "due", snoozedUntil: null, interval: "Bambu says monthly", guess: false, steps: ["Wipe the rail with a lint-free cloth.", "Put a few drops of lubricating oil on it: oil here, not grease."], link: "https://wiki.bambulab.com/en/a1/maintenance/basic-maintenance", doneAt: null, doneHours: null, hoursSince: null, daysSince: 31, hoursLeft: null, daysLeft: -1 }, { id: "fans", title: "Check the fans for dust and strings", state: "soon", snoozedUntil: null, interval: "Bambu says monthly", guess: false, steps: ["Wipe the rail with a lint-free cloth.", "Put a few drops of lubricating oil on it: oil here, not grease."], link: "https://wiki.bambulab.com/en/a1/maintenance/basic-maintenance", doneAt: null, doneHours: null, hoursSince: null, daysSince: 6, hoursLeft: null, daysLeft: 1 }, { id: "plate", title: "Wash the build plate", state: "fine", snoozedUntil: null, interval: "Bambu says monthly", guess: false, steps: ["Wipe the rail with a lint-free cloth.", "Put a few drops of lubricating oil on it: oil here, not grease."], link: "https://wiki.bambulab.com/en/a1/maintenance/basic-maintenance", doneAt: null, doneHours: null, hoursSince: 3.2, daysSince: null, hoursLeft: 46.8, daysLeft: null }] },
    "/api/workshop-log": {
      at: away(0), damaged: false, count: 3, more: 0, asked: null, wrong: ["didn't stick", "warped", "stringing", "layer shift", "supports", "spaghetti", "blobs", "weak", "wrong size", "ran out", "clogged", "wiring", "code", "a part", "other"], most: { entries: 1000, photos: 6, notes: 600 },
      entries: [
        { id: "0123456789ab", kind: "print", at: away(-hour), title: "Phone stand v3", own: false, print: { id: "0123456789ab", name: "phone-stand-v3", plate: 1, result: "finished", minutes: 91, grams: 12.3, filament: { type: "PLA", colour: "White", hex: "#FFFFFF", brand: "Bambu Basic", spool: "0000000a" }, settings: { layerHeight: 0.2, nozzleTemp: 220, bedTemp: 65, bedType: "Textured PEI Plate", infill: 15, walls: 2, supports: false, profile: "0.20mm Standard @BBL A1", filamentProfile: "Bambu PLA Basic @BBL A1", speed: "standard" } }, guide: null, model: { kind: "library", id: "000000aa", title: "Phone stand", by: "name" }, tag: null, notes: "", worked: null, wrong: [], photos: [], suggest: "phone stand", settingsLine: "0.2 mm layers, nozzle 220 °C, bed 65 °C, Textured PEI Plate, 15% infill, 2 walls, supports off, 0.20mm Standard @BBL A1, standard speed", cost: { energyWh: 212.4, pencePerKwh: 27, electricityPence: 5.7, filamentPence: 22.1, totalPence: 27.8 }, frame: true, inPast: true },
        { id: "0123456789ac", kind: "print", at: away(-2 * day), title: "hallway-hook", own: false, print: { id: "0123456789ac", name: "hallway-hook", plate: 1, result: "failed", minutes: 14, grams: null, filament: { type: "PETG", colour: null, hex: "#161616", brand: null, spool: null }, settings: null }, guide: null, model: null, tag: "hook", notes: "Came off the plate at layer 6", worked: "no", wrong: ["didn't stick"], photos: ["0123456789ac-0000000a"], suggest: null, settingsLine: "settings not known", cost: null, frame: false, inPast: false },
        { id: "0123456789ad", kind: "build", at: away(-3 * day), title: "Room sensor board", own: true, print: null, guide: "room", model: null, tag: null, notes: "", worked: "yes", wrong: [], photos: [], suggest: "room sensor board", settingsLine: null, cost: null, frame: false, inPast: false },
      ],
      best: { fewest: 3, filaments: [{ what: "PETG, brand not known", tag: null, type: "PETG", brand: null, judged: 1, worked: 0, partly: 0, failed: 1, unmarked: 0, enough: false, settings: null, line: "PETG, brand not known: too few to say (0 of 1 worked so far)", entries: ["0123456789ac"] }, { what: "PLA, Bambu Basic", tag: null, type: "PLA", brand: "Bambu Basic", judged: 0, worked: 0, partly: 0, failed: 0, unmarked: 1, enough: false, settings: null, line: "PLA, Bambu Basic: too few to say (none marked yet)", entries: [] }], kinds: [], builds: { what: "Boards you've built", tag: null, type: null, brand: null, judged: 1, worked: 1, partly: 0, failed: 0, unmarked: 0, enough: false, settings: null, line: "Boards you've built: too few to say (1 of 1 worked so far)", entries: ["0123456789ad"] }, picks: [{ type: "PLA", line: "Which PLA has worked best: too few to say (no brand has 3 marked prints yet)", brand: null, entries: [] }], unmarked: 1 },
    },
    "/api/filament": {
      at: away(0), damaged: false, lowGrams: 250, deals: true, most: { spools: 100, grams: 10000 }, limitsGuessed: true,
      spools: [
        { id: "0000000a", type: "PLA", colour: { name: "White", hex: "#FFFFFF" }, brand: "Bambu Basic", pricePence: 1800, bought: "2026-12-28", shop: "3DJake", gramsNew: 1000, gramsLeft: 640.5, boxed: false, since: away(-3 * hour), on: "external", added: away(-2 * day), outMinutes: 180, limitHours: null, dry: false, perKg: 18, printerPercent: 63, uses: [{ at: away(-hour), print: "0123456789ab", grams: 12.3, left: 640.5, pence: 22.1, why: "print" }, { at: away(-day), print: null, grams: null, left: 652.8, pence: null, why: "by hand" }] },
        { id: "0000000b", type: "PETG", colour: { name: "Black", hex: "#161616" }, brand: null, pricePence: null, bought: null, shop: null, gramsNew: 1000, gramsLeft: 120, boxed: false, since: away(-9 * day), on: null, added: away(-20 * day), outMinutes: 12960, limitHours: 168, dry: true, perKg: null, printerPercent: null, uses: [] },
        { id: "0000000c", type: "PLA", colour: { name: "Red", hex: "#C12E1F" }, brand: "eSun", pricePence: 1400, bought: null, shop: null, gramsNew: 1000, gramsLeft: 1000, boxed: true, since: away(-5 * day), on: null, added: away(-5 * day), outMinutes: null, limitHours: null, dry: false, perKg: 14, printerPercent: null, uses: [] },
      ],
      positions: [{ at: "external", label: "The spool holder", type: "PLA", colour: "#FFFFFF", printerPercent: 63, active: true, spool: "0000000a", suggest: null }], uncounted: [],
      box: { state: "fine", humidity: 17.4, temp: 21.5, at: away(-minute), above: 20, dampSince: null, line: "Dry enough (20% or under)" },
      types: [{ type: "PETG", grams: 120, spools: 1, low: true, guide: null, guideFrom: null, watched: false }, { type: "PLA", grams: 1640.5, spools: 2, low: false, guide: 16, guideFrom: "paid", watched: false }],
    },
    "/api/printer/files": { most: { files: 20, fileBytes: 209715200, bytes: 1073741824 }, files: [{ id: "0a1b2c3d", title: "Hallway hook", at: away(-hour), bytes: 2_400_000, plates: [{ plate: 1, minutes: 91, grams: 12.3, filaments: [{ id: 1, type: "PLA", colour: "#161616", grams: 12.3 }], picture: true }, { plate: 2, minutes: 45, grams: 6, filaments: [], picture: false }] }] },
    "/api/renders": { guest: false, running: true, job: null, failed: null, renders: [{ id: "00000be2", model: "000000aa", title: "Cable clip v3", kind: "turn", made: away(-2 * 3600_000), seconds: 540, bytes: 58459 }, { id: "00000be1", model: "000000aa", title: "Cable clip v3", kind: "still", made: away(-day), seconds: 42, bytes: 52805 }] },
    "/api/model-library": { guest: false, models: [{ id: "000000aa", title: "Cable clip v3", author: "maker_one", licence: "CC BY-NC", source: "https://www.printables.com/model/101-cable-clip-v3", ref: "printables-101", origin: "found", added: away(-day), remixOf: null, files: [], picture: "plate", type: "3mf", sliced: false, plates: [1, 2], bytes: 2400000, colour: "#e2572b" }, { id: "000000ab", title: "my hook", author: null, licence: "Your own", source: null, ref: null, origin: "own", added: away(-2 * day), remixOf: null, files: [], picture: null, type: "stl", sliced: false, plates: [], bytes: 84000, colour: null }], room: { bytes: 2484000, mostBytes: 4294967296, models: 2, mostModels: 500, full: false }, mostFileBytes: 104857600 },
    "/api/design": { guest: false, running: true, jarvis: true, today: 0, most: 20, work: null, failed: null, design: null, claude: false, asks: null },
    "/api/design/ready": { parts: [{ id: "spacer", title: "Spacer", group: "gadget", about: "A round tube that holds two things apart with a screw through it.", print: "Stands on its end, no supports." }, { id: "wall-hook", title: "Wall hook", group: "room", about: "A hook with two screw holes.", print: "Lies on its side, no supports." }, { id: "wheel", title: "Wheel", group: "robot", about: "A wheel for a TT motor.", print: "Lies flat, no supports." }] },
    "/api/models": { guest: false, thingiverse: true, found: { query: "cable clip", at: away(-hour), by: "phone", sources: { printables: { state: "ok", found: 2 }, thingiverse: { state: "failed", why: "blocked", says: "Thingiverse put a bot check in front of its API, so the hub leaves it alone" }, makerworld: { search: "https://makerworld.com/en/search/models?keyword=cable%20clip", links: 1 } }, results: [{ ref: "printables-101", source: "printables", title: "Cable clip v3", author: "maker_one", licence: "CC BY-NC", likes: 1240, downloads: 15300, minutes: 95, grams: 12, picture: "0123456789abcdef0123456789abcdef", link: "https://www.printables.com/model/101-cable-clip-v3" }, { ref: "printables-102", source: "printables", title: "Desk cable comb", author: null, licence: "licence not stated", likes: null, downloads: null, minutes: null, grams: null, picture: null, link: "https://www.printables.com/model/102" }, { ref: "makerworld-55", source: "makerworld", title: "Snap cable clip", author: null, licence: "see its page", likes: null, downloads: null, minutes: null, grams: null, picture: null, link: "https://makerworld.com/en/models/55-snap-cable-clip" }], design: "design: cable clip" } },
    "/api/sensors": fixture("room-sensors", "fromTheApi"),
    "/api/guides": fixture("room-guide", "fromTheApi"),
    "/api/countdowns": { today: "2026-12-14", most: 20, countdowns: [{ id: "00000001", name: "Christmas", date: "2026-12-25", createdAt: away(-10 * day), days: 11 }, { id: "00000002", name: "Holiday", date: "2027-02-14", createdAt: away(-10 * day), days: 62 }, { id: "00000003", name: "Concert", date: "2027-03-03", createdAt: away(-4 * day), days: 79 }] },
    "/api/watchers": { most: 10, watchers: [{ id: "w1", what: "the 17:12 is cancelled", expiresAt: away(9 * hour), lastCheck: { at: away(-minute), ok: true }, waitingToSend: false }, { id: "w2", what: "the backup finishes", expiresAt: away(day), lastCheck: null, waitingToSend: false }] },
    "/api/calendar": { source: { state: "ok", why: null }, at: away(-5 * minute), today: "2026-12-14", timeZone: "Europe/London", accounts: [{ id: "a", label: "Home", state: "ok", why: null, more: false }, { id: "b", label: "Work", state: "ok", why: null, more: false }], days: [{ date: "2026-12-14", more: 0, events: [event("b", "Stand-up", "2026-12-14", "09:30", "09:45"), event("b", "Sprint review", "2026-12-14", "14:00", "15:00", "Room 4"), event("a", "Five-a-side", "2026-12-14", "19:00", "20:00", "Sports hall")] }, { date: "2026-12-15", more: 0, events: [event("a", "Birthday tea", "2026-12-15", "17:30", "19:00", null, true)] }, { date: "2026-12-16", more: 1, events: [event("b", "Planning", "2026-12-16", "10:00", "11:00")] }] },
    "/api/mail": { source: { state: "ok", why: null }, at: away(-2 * minute), accounts: [{ id: "a", label: "Home", state: "ok", why: null, unread: 6, more: 3, messages: [{ id: "m1", from: "Parcel Co", subject: "Your parcel is out for delivery", at: away(-40 * minute) }, { id: "m2", from: "Book Club", subject: "December picks", at: away(-3 * hour) }, { id: "m3", from: "Energy Ltd", subject: "Your bill is ready", at: away(-9 * hour) }] }, { id: "b", label: "Work", state: "ok", why: null, unread: 3, more: 1, messages: [{ id: "m5", from: "Team", subject: "Sprint notes", at: away(-hour) }, { id: "m6", from: "IT desk", subject: "Laptop update tonight", at: away(-12 * hour) }] }] },
    "/api/email": {
      on: true,
      jarvis: true,
      accounts: [{ id: "a", label: "Home", ready: true, why: null }, { id: "b", label: "Work", ready: false, why: "Sign out, then sign in again on the hub's Google page" }],
      look: { state: "done", why: null, counted: 12_400, heads: 9_000, costMostUsd: 0.61, minutesAbout: 45, done: 12_400, total: 12_400, asked: 480, spentUsd: 0.41, skipped: 0, skippedWhy: null, finishedAt: away(-2 * day) },
      important: [
        { key: "a-m10", from: "Hollin Lettings", address: "office@hollinlettings.example", subject: "Boiler visit", at: away(-3 * day), kind: "home", line: "The letting agent wants to know which day suits for the boiler visit", doBy: "2026-12-18", waiting: true, secret: false, warn: null, remindAt: null, proved: true, stopped: false },
        { key: "a-m11", from: "Moor Insurance", address: "renewals@moor.example", subject: "Your renewal", at: away(-5 * day), kind: "insurance", line: "Your car insurance renews on 14 January and has gone up to £412", doBy: "2027-01-14", waiting: false, secret: false, warn: null, remindAt: away(day), proved: true, stopped: false },
        { key: "a-m12", from: "Bank", address: "alerts@bank.example", subject: null, at: away(-hour), kind: "account", line: null, doBy: null, waiting: false, secret: true, warn: null, remindAt: null, proved: true, stopped: false },
      ],
      importantOf: 3,
      lately: 1,
      warned: [{ key: "a-m20", from: "Parcel Co", address: "help@parcel-co.invalid", subject: "Pay to redeliver", at: away(-day), why: "It says it's Parcel Co, but it came from parcel-co.invalid" }],
      drafts: [{ id: "d1", to: "office@hollinlettings.example", subject: "Re: Boiler visit", state: "ready", why: null }],
      undo: [{ id: "u1", what: "archived", name: "Book Club", count: 214, at: away(-day), until: away(29 * day) }],
      undoMore: 0,
      late: [],
      missed: [],
      forClaude: 0,
      unread: [],
      aside: [],
    },
    "/api/email/lately": { mail: [{ key: "a-m13", from: "Hollin Dental", address: "desk@hollindental.example", subject: "Your check-up", at: away(-2 * day), secret: false, proved: true, openedAt: away(-hour) }] },
    "/api/email/told": { told: [] },
    "/api/email/senders": { ready: true, why: null, senders: [{ id: "s1", name: "Book Club", address: "hello@bookclub.example", aMonth: 31, unopened: 214, total: 260, stop: "one-press", suspicious: false, proved: true }, { id: "s2", name: "Prize Desk", address: "win@prize.invalid", aMonth: 9.3, unopened: 80, total: 80, stop: "archive-only", suspicious: true, proved: true }], stopped: [{ id: "s9", name: "Shoe Shop", address: "news@shoes.example", proved: true, how: "asked", at: away(-9 * day), archivedSince: 4 }] },
    "/api/deliveries": { source: { state: "ok", why: null }, at: away(-10 * minute), guest: false, today: "2026-12-14", count: 3, todayCount: 1, deliveries: [{ id: "0000000a", shop: "Hollin Tea", ref: "1234", item: "Wool socks", status: "out", day: "2026-12-14", lastDay: null, at: away(-hour), today: true, said: "out for delivery today" }, { id: "0000000b", shop: "Parts Box", ref: "5512", item: "USB-C cables", status: "dated", day: "2026-12-16", lastDay: "2026-12-17", at: away(-day), today: false, said: "due Wed or Thu" }, { id: "0000000c", shop: "Bookshop", ref: null, item: "A novel", status: "dispatched", day: null, lastDay: null, at: away(-day), today: false, said: "on its way" }] },
    "/api/events/today": { events: [{ at: away(-5 * hour), kind: "note.arrived", title: "Nightly tests: all passed" }, { at: away(-3 * hour), kind: "deal.found", title: "Deal: 2x16GB DDR4 at £38" }, { at: away(-2 * hour), kind: "backup.ran", title: "Backup finished in 6 minutes" }, { at: away(-hour), kind: "morning.up", title: "Good morning: you said you're up" }, { at: away(-12 * minute), kind: "lookup.finished", title: "Jarvis answered a question from the phone" }], more: 0 },
    "/api/daymap": { ...fixture("wall-daymap", "page")(), day: "2026-12-14", now: 485 },
    "/api/playtime": playTime(),
    "/api/wrapped": fixture("wall-wrapped", "fixture"),
    "/api/forecast/here": { ...fixture("here-card", "reply"), forecast, where: "home", forecastFor: "home", lastSeen: away(-20 * minute), home: null },
    "/api/bins": { at: away(-2 * hour), updated: away(-2 * day), stale: false, next: [{ date: "2026-12-16", weekday: "Wed", inDays: 2, bins: ["black bin", "green bin"] }, { date: "2026-12-23", weekday: "Wed", inDays: 9, bins: ["brown bin"] }, { date: "2026-12-30", weekday: "Wed", inDays: 16, bins: ["black bin"] }], tomorrow: null, note: null, credit: "Bin days: the council's open data", tried: null, failed: null },
    "/api/inbox": { most: 20, keptDays: 7, items: [{ id: "0a1b2c3d", from: "jarvis", title: null, text: "The next train is at 08:31.\n\nThen 08:47, running 5 minutes late.", at: away(-12 * minute) }, { id: "0a1b2c3e", from: "jarvis", title: "Recipe", text: "Tomato soup: onions, garlic, two tins of tomatoes, stock, 20 minutes.", at: away(-20 * hour) }, { id: "0a1b2c3f", from: "claude", title: null, text: "Saved the link you asked about.", at: away(-2 * day) }] },
    "/api/shared": { most: 30, keptDays: 14, items: [fixture("shared-card", "item")] },
    "/api/phrases": { phrases: [phrase("time", "the time", ["what time is it", "what's the time"]), phrase("bins", "which bins go out, and when", ["which bins", "is it bin day"]), phrase("find-phone", "rings this phone", ["find my phone", "ring my phone"]), phrase("weather", "the weather", ["what's the weather", "will it rain"], { phone: "as a question", typed: "his code" }), phrase("timer", "starts a timer", ["set a timer for"], { phone: null })], toldAt: away(-30 * minute), stale: false },
    "/api/recent": { running: true, told: true, items: [{ kind: "said", id: "1a2b3c4d", at: away(-6 * minute), where: "phone", said: "add milk to the shopping list", answer: "Milk's on the shopping list.", missing: null }, { kind: "did", id: "0a1b2c3d", at: away(-5 * minute), what: "added milk to the shopping list", way: "back", why: null }, { kind: "said", id: "1a2b3c4e", at: away(-2 * minute), where: "room", said: "anything in my email?", answer: null, missing: "outside" }] },
    "/api/roadmap/waiting": {
      seenAt: away(-20 * minute), next: 1260, trouble: null,
      waiting: [{ name: "see-zips", patches: 2, why: "ready", subjects: ["The app shows the zips waiting to go in", "The brain's notes waiting are listed too"] }, { name: "heating-page", patches: 1, why: "clashes", subjects: [] }],
      went: [{ name: "newer-caddy", others: 1, first: 1259, last: 1259, at: away(-hour) }, { name: null, others: 0, first: 1229, last: 1254, at: away(-3 * hour) }],
      notes: { count: 3, notes: [{ title: "Home hub project catch up", day: "2026-12-31" }, { title: "Voice note", day: "2026-12-30" }] },
    },
    "/api/roadmap/apply": { able: true, paired: null, code: null, quiet: false, unfinished: false, ask: null, doing: null, last: null },
    "/api/cant-do": { sentAt: away(-30 * minute), keptDays: 30, most: 30, lines: [{ asked: "dim the hallway lights to twenty percent", kind: "cant", times: 3, last: away(-2 * hour), said: "I can't reach the hallway lights from here.", built: null }, { asked: "play the radio in the kitchen", kind: "misheard", times: 1, last: away(-day), said: null, built: "2026-12-13" }] },
    "/api/faults": { keptDays: 7, most: 20, faults: [{ id: "0a1b2c3d", at: away(-4 * minute), from: "button", words: "the map's stuck", phone: { page: "travel", view: "now" }, wall: { page: "map", tab: null }, turns: 3, picture: true }, { id: "0a1b2c3e", at: away(-day), from: "room", words: "", phone: null, wall: { page: "home", tab: null }, turns: 1, picture: false }] },
    "/api/changes": { told: true, running: true, changes: [{ id: "0a1b2c3d", at: away(-5 * minute), what: "added milk to the shopping list", way: "back", why: null }, { id: "0a1b2c3e", at: away(-20 * minute), what: "set a reminder: Bins", way: "ask", why: null }, { id: "0a1b2c3f", at: away(-60 * minute), what: "asked for a film or show", way: "none", why: "that tool's change can't be put back" }] },
    "/api/search": { query: "bin", sources: { reminders: "ok", settings: "ok" }, results: [{ source: "reminders", id: "0a1b2c3d", title: "bins out", when: away(60 * minute) }], more: 0 },
    "/api/routines": { most: 20, mostSteps: 5, offices: true, next: { id: "0a1b2c3d", name: "I'm heading out", day: "2026-12-16", at: "08:20", when: "Wednesday" }, routines: [{ id: "0a1b2c3d", name: "I'm heading out", steps: ["I'm up", "keep the trains up"], createdAt: away(-5 * day), start: { days: "office", at: "08:20" }, next: { day: "2026-12-16", at: "08:20", when: "Wednesday" }, skipped: [{ day: "2026-12-14", at: "08:20", when: "today" }] }, { id: "0a1b2c3e", name: "Film night", steps: ["evening mode", "dim the wall", "open the library"], createdAt: away(-3 * day) }] },
    "/api/canvas": { cards: [] },
    "/api/canvas/pages": { drafts: [], kept: [] },
    "/api/parts": fixture("parts-card", "fixture"),
    "/api/gadgets": fixture("gadgets-card", "fromTheApi"),
    "/api/gadgets/moves": fixture("gadgets-card", "table"),
    "/api/gadgets/bluetooth": () => ({ ...fixture("gadgets-bluetooth", "fromTheApi"), at: new Date().toISOString() }),
    "/api/gadgets/pico": fixture("gadgets-pico", "kinds"),
    "/api/drive/hand": { pin: "auto", steer: "tilt", set: "menus", driving: false, heardMs: 40, usedMs: 40, does: [{ on: "Tap Z", does: "Pick" }, { on: "Tap C", does: "Back" }], music: true, pointer: false, said: null, sightMs: null },
    "/api/air-moves": { moves: [], needs: 5, mostTakes: 12, mostMoves: 12, lesson: null, alike: [], last: null },
    "/api/controls/order": { order: ["favourites", "pages", "music", "lights", "scenes", "timer", "nunchuk", "jarvis"], off: [] },
    "/api/deckbuilder": fixture("deckbuilder-card", "all"),
    "/api/projects/last": { guest: false, last: { kind: "circuit", id: "0a1b2c3d", name: "Night light", changed: away(-2 * hour) } },
    "/api/projects/making": { guest: false, damaged: false, projects: [{ id: "0a0b0c0d", name: "Walker", next: { text: "Order the servos", at: away(-hour) }, notes: "Four legs", made: away(-3 * day), changed: away(-hour), links: [{ kind: "circuit", id: "0a1b2c3d", name: "Night light", at: away(-2 * day), here: true }, { kind: "model", id: "000000aa", name: "Cable clip v3", at: away(-day), here: true }] }, { id: "0a0b0c0e", name: "Desk lamp", next: null, notes: "", made: away(-5 * day), changed: away(-4 * day), links: [] }], most: { projects: 60, links: 200, name: 60, next: 200, notes: 4000 } },
    "/api/projects": JSON.parse(fixture("projects", "answerText")),
    "/api/deals/status": { lastRun: away(-4 * minute), callsToday: 120, callsPerDay: 1000, alertsToday: 2, alertsPerDay: 20, note: null, problems: [], quiet: null, digest: null },
    "/api/deals/matches": [matches("ram", "DDR4 RAM", "ram", 23), matches("sff", "Small PC", "whole pc", 4), matches("ssd", "NVMe SSD", "storage", 0)],
    "/api/deals/searches": [search("ram", "DDR4 RAM", "ram"), search("sff", "Small PC", "whole pc"), search("ssd", "NVMe SSD", "storage", { matches: 0 })],
    "/api/deals/page": fixture("deals-worth", "reply"),
    "/api/deals/ideas": { damaged: false, ideas: [idea("tt-motors", "Yellow TT motors with wheels", "robot parts", { price: { low: 2, high: 3, seen: { pounds: 2.6, where: "new at The Pi Hut", url: "https://thepihut.com/products/a-motor", on: "2026-12-28" } } }), idea("nunchuks", "Wii Nunchuks", "robot parts", { starred: true }), ...Array.from({ length: 8 }, (_, index) => idea(`robot-bit-${index}`, `Robot bit ${index + 1}`, "robot parts")), idea("cracked-phones", "Cracked Android phones that switch on", "phones"), idea("old-printers", "Old printers", "tools", { price: { low: 0, high: 5, seen: null }, mind: null })] },
    "/api/deals/scan": { callsLeft: 743, scan: { asked: "robot parts", startedAt: away(-20 * minute), finishedAt: away(-19 * minute), running: false, calls: 7, searches: [{ id: "roombas", name: "Old Roombas", kind: "robot parts", why: "two wheels with motors", matches: 9, total: 31, complete: false, problem: null }], leftOut: [], stopped: null, count: 9, listings: matches("roombas", "Old Roombas", "electronics", 9).listings.map((one) => ({ ...one, searchName: "Old Roombas", searchWhy: "two wheels with motors", source: "ebay", conditionNote: "front is scratched", collection: "offered" })) } },
    "/api/morning": { phase: "done", day: "2026-12-14", at: "06:45", speakSlot: 0, upAt: away(-hour), by: "phone", snoozedUntil: null },
    "/api/opens": (/** @type {{ method: string }} */ ask) => (ask.method === "POST" ? new Response(null, { status: 204 }) : fixture("uses-card", "view")),
    "/api/spotify/status": { signedIn: true, scopes: ["user-read-playback-state"], signedInAt: "2026-12-01T09:00:00.000Z", refreshedAt: null, signingIn: false, problem: null },
    "/api/spotify/playing": { playing: true, item: { name: "A song title", by: ["An artist"] }, device: { name: "the desk speaker" } },
    "/api/talk/status": { jarvis: true, taps: false, notMe: false },
    "/api/benchcam": { open: false, mode: null, camera: "off", trouble: null, step: null, waiting: false, saw: null, wrongSoFar: [], looks: { on: false, usedToday: 0, most: 60, thisBuild: 0 }, wanted: false },
    "/api/talk/answers": { taps: true, key: null, answers: [] },
    "/api/wand/state": { seq: 1, pointing: null },
    "/api/wall/pages": { pages: [{ id: "train", title: "Your trains", private: false }, { id: "weather", title: "The weather", private: false }, { id: "mail", title: "Your email", private: true }] },
    "/api/wall/favourites": { most: 12, read: true, starred: ["weather"], favourites: [{ id: "weather", title: "The weather" }], folders: [{ id: "folderday", title: "Your day", pages: [{ id: "train", title: "Your trains" }, { id: "weather", title: "The weather" }, { id: "mail", title: "Your email" }] }] },
    "/api/wall/pair/open": { open: false, seconds: 0, refused: 0 },
    "/api/projector": fixture("projector-card", "paired"),
    "/api/projector/tvs": fixture("tvs-card", "view"),
    "/api/library": { kind: "library", source: { state: "ok", why: null }, counts: { films: 412, shows: 63 }, shelves: [{ id: "continue", name: "Continue watching", kind: "continue", total: null, items: ["Ocean Documentary", "A Space Film", "Quiz Night"].map((title, at) => film(title, at, { minutesLeft: 18 + at })) }, { id: "new", name: "New in the library", kind: "newest", total: null, items: ["Northern Lights", "Kitchen Show", "Mountain Week"].map((title, at) => film(title, at + 4)) }], sessions: [], youtube: { state: "ok", why: null } },
    "/api/library/youtube": { source: { state: "ok", why: null }, videos: [] },
    "/api/leave-plan": { places: [], chosen: [] },
  };
}

/**
 * @returns {unknown}
 */
function playTime() {
  const text = readFileSync(new URL("./wall-playtime.test.js", import.meta.url), "utf8");
  return JSON.parse(/JSON\.parse\('(\{.*\})'\)/.exec(text)?.[1] ?? "null");
}
