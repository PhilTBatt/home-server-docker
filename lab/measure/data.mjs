import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
export const repo = resolve(here, "../..");
export const minuteMs = 60_000;
export const hourMs = 60 * minuteMs;
export const dayMs = 24 * hourMs;
export const markFile = "made-up.json";
export const defaultNow = "2026-12-28T12:00:00.000Z";
export const folders = ["data", "deals", "expiry", "memory/inbox", "brain/notes", "brain/projects", "chores/requests", "chores/results", "spotify", "google", "projector", "decisions", "var/log/wifi-watchdog", "var/lib/home-hub/scout"];

export function whyNotHere(root = repo) {
  if (process.platform !== "linux") return "it runs on Linux only: anywhere else the hub's own folders wouldn't be the made-up ones";
  if (existsSync(join(root, "api/.env")) || existsSync("/etc/home-hub") || existsSync(join(homedir(), "docker/api/.env"))) return "this looks like the real server, so it won't run here";
  if (!existsSync(join(root, "api/dist/server.js"))) return "build the API first: npx tsc in api/";
  return null;
}

export const isMadeUp = (out) => {
  try {
    return typeof JSON.parse(readFileSync(join(out, markFile), "utf8")).months === "number";
  } catch {
    return false;
  }
};

function dice(seed) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
  const whole = (least, most) => least + Math.floor(next() * (most - least + 1));
  const pick = (list) => list[Math.floor(next() * list.length)];
  const hex = (length) => Array.from({ length }, () => Math.floor(next() * 16).toString(16)).join("");
  const letters = "abcdefghijklmnopqrstuvwxyz";
  const word = (length) => Array.from({ length }, () => letters[Math.floor(next() * 26)]).join("");
  return { next, whole, pick, hex, word, chance: (odds) => next() < odds };
}

const things = ["bracket", "lamp", "shelf", "cable", "box", "wheel", "clip", "stand", "handle", "sensor", "board", "motor", "screw", "gear", "hinge", "plate", "tray", "hook", "case", "spacer"];
const how = ["small", "spare", "blue", "long", "second", "new", "test", "wide", "plain", "strong", "thin", "early", "steady", "loose", "round"];
const doing = ["fitted well after a second go", "needs a wider gap next time", "came out clean", "left for another day", "worked first time", "wants a longer screw", "too tight at the back", "held when pulled", "ran warm but fine", "drew less than expected"];
const colours = [["Black", "#000000"], ["White", "#FFFFFF"], ["Signal Red", "#C1121F"], ["Sky Blue", "#3A86FF"], ["Leaf Green", "#2A9D8F"], ["Orange", "#F77F00"], ["Grey", "#8D99AE"]];
const games = ["Lab Game One", "Lantern Quest", "Paper Harbour", "Nine Doors", "Small Machines", "Kettle Moon", "Bright Side Down", "Field Notes"];

export async function makeData({ out, now = Date.parse(defaultNow), months = 6, seed = 1, tokens = null }) {
  const why = whyNotHere();
  if (why !== null) throw new Error(why);
  const root = resolve(out);
  if (existsSync(root)) {
    if (readdirSync(root).length > 0 && !isMadeUp(root)) throw new Error(`${root} has something else in it, so it's left alone: name a new folder`);
    rmSync(root, { recursive: true, force: true });
  }
  mkdirSync(root, { recursive: true });
  writeFileSync(join(root, markFile), `${JSON.stringify({ months, seed, now: new Date(now).toISOString() })}\n`);
  for (const folder of folders) mkdirSync(join(root, folder), { recursive: true });

  const from = (path) => import(pathToFileURL(join(repo, "api/dist/modules", path)).href);
  const { next, whole, pick, hex, word, chance } = dice(seed);
  const days = Math.round((months * 365) / 12);
  const iso = (at) => new Date(at).toISOString();
  const zDay = (at) => iso(at).slice(0, 10);
  const between = (least, most) => iso(least + next() * (most - least));
  const since = now - days * dayMs;
  const some = () => between(since, now - hourMs);
  const upto = (count) => Array.from({ length: count }, (_, index) => index);
  const inOrder = (count) => upto(count).map((index) => iso(since + ((index + next()) / count) * (now - hourMs - since)));
  const name = (index) => `${pick(how)} ${pick(things)} ${index + 1}`;
  const title = (index) => name(index).replace(/^./, (first) => first.toUpperCase());
  const say = (count) => upto(count).map(() => `The ${pick(how)} ${pick(things)} ${pick(doing)}.`).join(" ");
  const files = [];
  const put = (path, value, options = {}) => {
    const text = typeof value === "string" || Buffer.isBuffer(value) ? value : `${JSON.stringify(value)}\n`;
    const file = join(root, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text, { mode: 0o600 });
    chmodSync(file, 0o600);
    if (options.read !== undefined) {
      const read = options.read(text);
      if (read === null || read === undefined) throw new Error(`${path} isn't what the hub reads any more: bring lab/measure/data.mjs up to date`);
      if (options.count !== undefined && options.count(read) !== options.rows) throw new Error(`${path} keeps ${options.count(read)} of its ${options.rows} rows: bring lab/measure/data.mjs up to date`);
    }
    files.push({ path, bytes: Buffer.byteLength(text), rows: options.rows ?? null });
  };
  const { londonNow } = await from("trains/alerts.js");
  const dayOf = (at) => londonNow(new Date(at)).day;
  const lastDays = (count) => [...new Set(upto(count).map((index) => dayOf(now - index * dayMs)))].sort();

  const events = await from("events/feed.js");
  const eventKinds = [["hub.started", {}], ["reminder.due", { id: "a1b2c3d4", urgent: false, late: false }], ["trains.changed", { count: 2 }], ["place.arrived", {}], ["place.left", {}], ["deal.found", { count: 1 }], ["room.stirred", {}], ["room.emptied", {}], ["note.arrived", { count: 1 }], ["print.started", {}], ["print.finished", { minutes: 84 }], ["mode.switched", { to: "gaming", from: "normal", by: "voice" }], ["lookup.finished", { sites: 3 }], ["container.started", { name: "jellyfin" }]];
  for (const day of lastDays(2)) {
    const midnight = Date.parse(`${day}T00:30:00Z`);
    const until = Math.min(now, midnight + 22 * hourMs);
    const rows = 320;
    const lines = upto(rows).map((index) => {
      const [kind, facts] = pick(eventKinds);
      return JSON.stringify({ seq: events.firstSeq(day) + index + 1, at: iso(midnight + ((until - midnight) * index) / rows), kind, facts });
    });
    put(`data/events/${day}.jsonl`, `${lines.join("\n")}\n`, { rows, read: (text) => text.split("\n").filter(Boolean).map((line) => events.readEvent(line, day)), count: (read) => read.filter((one) => one !== null).length });
  }

  const home = { lat: 10, lon: 20 };
  const work = { lat: 10.3, lon: 20.4 };
  const location = await from("location/location.js");
  put("data/location/places.json", { places: [{ id: "home", name: "Home", ...home, radius: 120 }, { id: "office", name: "Office", ...work, radius: 150 }, { id: "pub", name: "The Lab Arms", lat: 10.01, lon: 20.012, radius: 80 }] });
  const summaries = {};
  for (const day of lastDays(days)) {
    const out = [2, 3, 4].includes(new Date(`${day}T12:00:00Z`).getUTCDay());
    const start = Date.parse(`${day}T06:30:00Z`);
    const points = upto(380).flatMap((index) => {
      const at = start + index * 150_000;
      if (at >= now) return [];
      const hour = 6.5 + (index * 150) / 3600;
      const way = !out ? 0 : hour < 7.4 ? 0 : hour < 8.4 ? hour - 7.4 : hour < 17.4 ? 1 : hour < 18.4 ? 18.4 - hour : 0;
      return [location.trailLine({ at, lat: Math.round((home.lat + (work.lat - home.lat) * way + (next() - 0.5) / 2000) * 1e6) / 1e6, lon: Math.round((home.lon + (work.lon - home.lon) * way + (next() - 0.5) / 2000) * 1e6) / 1e6, acc: whole(5, 40), alt: whole(20, 90), vel: way > 0 && way < 1 ? whole(20, 90) : 0, bear: whole(0, 359) })];
    });
    summaries[day] = { points: points.length, metres: out ? 96_000 : 400, visits: [] };
    if (points.length > 0 && Date.parse(`${day}T12:00:00Z`) > now - 89 * dayMs) put(`data/location/trail/${day}.jsonl`, `${points.join("\n")}\n`, { rows: points.length, read: (text) => location.readTrail(text, day), count: (read) => read.length });
  }
  put("data/location/days.json", summaries, { rows: Object.keys(summaries).length, read: location.readDays, count: (read) => read.size });

  const { searches: dealSearches, state: dealState } = await makeDeals();
  put("deals/searches.json", dealSearches);
  put("deals/state.json", dealState.text, { rows: dealState.rows, read: (text) => dealState.read(text, true), count: (memory) => [...memory.searches.values()].reduce((sum, one) => sum + one.seen.size, 0) });
  const guides = await from("deals/guides.js");
  put("deals/guides.json", { version: 1, searches: Object.fromEntries(dealSearches.searches.slice(0, 50).map((one) => [one.id, upto(12).map((index) => ({ pence: whole(500, 20_000), from: zDay(now - (12 - index) * 14 * dayMs) }))])) }, { read: guides.readGuides });
  const stars = await from("deals/stars.js");
  put("deals/starred-ideas.json", stars.writeStars(dealSearches.searches.slice(0, 40).map((one) => one.id)), { read: stars.readStars });

  async function makeDeals() {
    const kit = await from("deals/searches.js");
    const store = await from("deals/store.js");
    const searches = upto(60).map((index) => ({ id: `made-up-${index + 1}`, name: title(index), switch: "on", query: `${pick(how)} ${pick(things)}` }));
    const body = { searches };
    const list = kit.readSearches(JSON.stringify(body), ["ebay"]).searches;
    const seen = new Map();
    let rows = 0;
    for (const search of list) {
      const own = new Map();
      for (const index of upto(180)) {
        const last = now - 12 * minuteMs - (chance(0.7) ? 0 : next() * 40 * hourMs);
        own.set(`v1|${whole(100_000_000_000, 999_999_999_999)}|${index}`, { first: iso(last - next() * 25 * dayMs), last: iso(last), price: whole(200, 60_000) });
      }
      rows += own.size;
      seen.set(search.id, { criteria: kit.fingerprint(search), since: iso(since), checked: iso(now - 12 * minuteMs), wide: false, known: true, seen: own, matched: some() });
    }
    const memory = { searches: seen, counters: { day: zDay(now), calls: 420, alerts: 6, capNoted: false }, alertsToday: new Map(), callsToday: new Map(), snoozed: new Map(), digested: zDay(now - dayMs), posts: new Map() };
    return { searches: body, state: { text: store.writeMemory(memory, true), rows, read: store.readMemory } };
  }

  const email = await from("email/store.js");
  const senders = upto(1400).map(() => hex(16));
  const judged = inOrder(4000).map((at, index) => {
    const matters = chance(0.2);
    const kind = pick(["bill", "account", "parcel", "booking", "ticket", "work", "person", "other"]);
    return { key: `a-${hex(16)}`, threadId: hex(16), at: Date.parse(at), judgedAt: Date.parse(at) + 90_000, by: chance(0.6) ? "rules" : "claude", verdict: matters ? "matters" : pick(["rest", "rubbish"]), kind, line: matters ? `The ${pick(how)} ${pick(things)} ${pick(doing)}` : null, doBy: null, waiting: false, secret: false, warn: null, sender: pick(senders), state: index > 3960 ? "open" : "done", read: true, inbox: index > 3700, list: !matters, remindAt: null, tell: null, grave: false };
  });
  const counted = email.newData();
  for (const mail of judged) {
    counted.judged.set(mail.key, mail);
    email.countSender(counted, mail.sender, { key: mail.key, at: mail.at, unopened: chance(0.4) });
  }
  for (const sender of senders.slice(0, 300)) counted.wrote.set(sender, Date.parse(some()));
  for (const mail of judged.filter((_, index) => index % 5 === 0)) counted.answered.set(mail.key, mail.at + hourMs);
  counted.lessons = inOrder(120).map((at, index) => ({ sender: senders[index], kind: "account", from: [{ key: judged[index].key, list: false }], at: Date.parse(at) }));
  counted.history.a = "123456";
  counted.look = { ...counted.look, state: "done", finishedAt: since, startedAt: since - hourMs };
  put("data/email/judged.json", email.emailFileText(counted), { rows: judged.length, read: email.readEmailFile, count: (read) => read.judged.size });
  put("data/email/key", `${hex(64)}\n`);
  const undo = await from("email/undo.js");
  put("data/email/undo.json", { v: 1, done: inOrder(600).map((at, index) => ({ id: hex(16), what: "archived", at: Math.max(Date.parse(at), now - 29 * dayMs + index * 1000), last: Math.max(Date.parse(at), now - 29 * dayMs + index * 1000), state: "done", sender: senders[index], key: null, kind: null, was: null, taken: [{ account: "a", label: "INBOX", ids: upto(8).map(() => hex(16)), back: 0 }] })) }, { rows: 600, read: undo.readUndo, count: (read) => read.length });
  const stopped = await from("email/senders.js");
  put("data/email/stopped.json", { v: 1, stopped: upto(90).map((index) => ({ id: senders[index], name: title(index), address: `news${index}@shop${index}.example`, proved: true, how: pick(["asked", "archive-only"]), at: Date.parse(some()), archivedSince: whole(0, 60) })) }, { rows: 90, read: stopped.readStopped, count: (read) => read.length });

  const play = await from("playtime/log.js");
  const plays = inOrder(days * 2).map((start) => {
    const index = whole(0, games.length - 1);
    return { platform: index % 3 === 0 ? "xbox" : "steam", id: String(400 + index * 10), name: games[index], start, end: iso(Math.min(now, Date.parse(start) + whole(10, 170) * minuteMs)) };
  });
  put("data/playtime/sessions.json", { sessions: plays }, { rows: plays.length, read: (text) => play.readSessions(JSON.parse(text)), count: (read) => read.length });

  const party = await from("party/party.js");
  const partyGames = upto(24).map((index) => ({ id: hex(8), name: `Made-up game ${index + 1}`, players: whole(2, 8), rules: null, added: some() }));
  const partyPlays = inOrder(420).map((at) => { const game = pick(partyGames); return { id: hex(8), game: game.id, name: game.name, from: at, to: iso(Date.parse(at) + whole(5, 55) * minuteMs), by: "phone" }; });
  put("data/party.json", { games: partyGames, played: partyPlays }, { rows: partyPlays.length, read: party.readPartyFile, count: (read) => read.played.length });

  const commute = await from("commute/log.js");
  const journeys = lastDays(days).filter((day) => [2, 3, 4].includes(new Date(`${day}T12:00:00Z`).getUTCDay())).flatMap((day) => ["morning", "evening"].map((way) => {
    const late = whole(0, 14);
    const at = way === "morning" ? "07:33" : "17:31";
    return { day, way, planned: at, taken: at, by: "place", late, cancelled: false, change: { planned: at, caught: at, made: true, late: 0 }, lost: late, platform: String(whole(1, 14)), ride: whole(28, 60), tram: null, trains: upto(8).map((index) => ({ due: `${way === "morning" ? "07" : "17"}:${String(index * 7).padStart(2, "0")}`, late: whole(0, 9), cancelled: false })) };
  }));
  const wayBy = await from("commute/record.js");
  for (const journey of journeys) if (!wayBy.takenBys.includes(journey.by)) journey.by = wayBy.takenBys[0];
  put("data/commute.json", { journeys }, { rows: journeys.length, read: commute.readCommuteFile, count: (read) => read.length });

  const opens = await from("opens/opens.js");
  const { openPlaces } = await from("opens/ids.js");
  const places = openPlaces.slice(0, 70);
  put("data/app-opens.json", { days: Object.fromEntries(lastDays(days).map((day) => [day, Object.fromEntries(places.filter(() => chance(0.6)).map((id) => [id, whole(1, 30)]))])) }, { rows: lastDays(days).length, read: opens.readOpensFile, count: (read) => read.size });

  const notebook = await from("notebook/book.js");
  const entryId = [hex(8), hex(12), hex(16)].find((id) => notebook.isEntryId(id))?.length ?? 8;
  const book = { entries: inOrder(500).map((at, index) => ({ id: hex(entryId), kind: pick(notebook.notebookKinds), title: title(index), notes: say(whole(3, 14)), at, photos: [], sentAt: chance(0.3) ? iso(Date.parse(at) + hourMs) : null })) };
  put("data/notebook/entries.json", book, { rows: 500, read: notebook.readNotebookFile, count: (read) => read.length });

  const log = await from("workshoplog/log.js");
  const history = await from("printer/history.js");
  const prints = inOrder(380).map((at, index) => {
    const minutes = whole(20, 600);
    const [, hexColour] = pick(colours);
    return { id: hex(12), name: name(index), title: title(index), plate: 1, startedAt: at, endedAt: iso(Math.min(now - minuteMs, Date.parse(at) + minutes * minuteMs)), result: chance(0.88) ? "finished" : "failed", minutes, layer: 200, layers: 200, percent: 100, estimateMinutes: minutes + 4, grams: whole(4, 260), filaments: [{ type: "PLA", colour: hexColour, grams: whole(4, 260) }], loaded: { type: "PLA", colour: hexColour }, errors: [], frame: false, hot: false, energyWh: whole(60, 900), pencePerKwh: 25, filamentPence: whole(5, 400) };
  });
  put("data/printer/prints.json", { v: 1, minutes: prints.reduce((sum, one) => sum + one.minutes, 0), prints }, { rows: prints.length, read: (text) => history.readHistory(text), count: (read) => read.prints.length });
  const entries = prints.map((print, index) => ({ id: hex(12), kind: "print", at: print.endedAt, title: print.title, own: false, print: { id: print.id, name: print.name, plate: 1, result: print.result, minutes: print.minutes, grams: print.grams, filament: { type: "PLA", colour: pick(colours)[0], hex: print.loaded.colour, brand: "Made-up", spool: null }, settings: null, cost: null }, guide: null, model: null, tag: pick([null, "brackets", "lamp", "robot"]), notes: index % 3 === 0 ? say(3) : "", worked: pick(["yes", "partly", "no", null]), wrong: chance(0.1) ? ["stringing"] : [], photos: [] }));
  const builds = inOrder(60).map((at, index) => ({ id: hex(12), kind: "build", at, title: title(index), own: true, print: null, guide: null, model: null, tag: null, notes: say(4), worked: "yes", wrong: [], photos: [] }));
  put("data/workshop-log.json", { v: 1, entries: [...entries, ...builds].sort((a, b) => a.at.localeCompare(b.at)) }, { rows: entries.length + builds.length, read: log.readLog, count: (read) => read.entries.length });
  const marks = await from("workshoplog/marks.js");
  put("data/workshop-log-marks.json", { v: 1, worked: Object.fromEntries(book.entries.slice(0, 200).map((one) => [one.id, "yes"])), sent: Object.fromEntries(entries.slice(0, 60).map((one) => [one.id, one.at])) }, { read: marks.readMarks });

  const stock = await from("filament/stock.js");
  const spools = inOrder(48).map((at, index) => {
    const [colour, hexColour] = pick(colours);
    const uses = inOrder(40).filter((one) => one > at).map((one) => ({ at: one, print: hex(12), grams: whole(4, 40), left: whole(0, 900), pence: whole(5, 90), why: "print" }));
    return { id: hex(8), type: pick(["PLA", "PETG", "TPU 95A"]), colour: { name: colour, hex: hexColour }, brand: "Made-up", pricePence: whole(900, 2400), bought: zDay(Date.parse(at)), shop: "Example shop", gramsNew: 1000, gramsLeft: index < 20 ? 0 : whole(50, 1000), boxed: index % 2 === 0, since: at, on: null, toldOut: index < 20, added: at, uses };
  });
  put("data/filament.json", { v: 1, spools, box: { wetSince: null, told: false }, runs: [], uncounted: [] }, { rows: spools.length, read: stock.readStock, count: (read) => read.spools.length });

  const library = await from("modellibrary/library.js");
  const solid = Buffer.concat([Buffer.alloc(80), Buffer.from([1, 0, 0, 0]), Buffer.alloc(50)]);
  const { createHash } = await import("node:crypto");
  const solidSum = createHash("sha256").update(solid).digest("hex");
  const models = inOrder(180).map((at, index) => {
    const id = hex(8);
    return { id, title: title(index), author: chance(0.5) ? "Example maker" : null, licence: library.ownLicence, source: null, ref: null, origin: "own", added: at, remixOf: null, files: [{ name: `${id}-1.stl`, as: "part.stl", kind: "stl", bytes: solid.length, sha256: solidSum, sliced: false, plates: [] }], picture: null };
  });
  put("data/models/library.json", { models }, { rows: models.length, read: library.readLibraryFile, count: (read) => read.length });
  for (const model of models) put(`data/models/files/${model.files[0].name}`, solid);

  const deck = await from("deckbuilder/run.js");
  const cards = upto(90).map((index) => `card-${index + 1}`);
  const runs = inOrder(700).map((at, index) => ({ id: `run-${index + 1}-${hex(6)}`, seed: hex(8), version: "0.4.1", startedAt: at, endedAt: iso(Math.min(now - minuteMs, Date.parse(at) + whole(8, 55) * minuteMs)), cards: upto(whole(12, 34)).map(() => pick(cards)), choices: upto(45).map((floor) => ({ floor: floor + 1, kind: "card", offered: [pick(cards), pick(cards), pick(cards)], picked: pick(cards) })), floor: whole(3, 50), won: chance(0.25), endedBy: "Stone Golem", receivedAt: iso(Math.min(now, Date.parse(at) + hourMs)) }));
  put("data/deckbuilder/runs.jsonl", `${runs.map((one) => JSON.stringify(one)).join("\n")}\n`, { rows: runs.length, read: (text) => text.split("\n").filter(Boolean).map((line) => deck.readStoredRun(JSON.parse(line))), count: (read) => read.filter((one) => one !== null).length });

  const robotKit = await from("robots/test-kit.js");
  const robotStore = await from("robots/store.js");
  const evolve = await from("robots/evolve.js");
  const robotRuns = await from("robots/runs.js");
  const robots = upto(14).map((index) => ({ id: hex(8), name: title(index), rev: whole(1, 60), changed: some(), robot: robotKit.walker() }));
  put("data/robots.json", { robots, open: robots[0].id, tries: [] }, { rows: robots.length, read: robotStore.readRobotsFile, count: (read) => read.robots.length });
  for (const index of upto(12)) {
    const robot = robots[index];
    let run = evolve.begin(robot.robot, { ...evolve.defaults, seed: index + 1, size: 24 });
    for (const _ of upto(40)) run = evolve.generation(run, robot.robot, robotKit.fakeScore);
    const id = hex(8);
    const at = some();
    put(`data/robots-runs/${id}.json`, { id, name: title(index), robot: robot.id, robotName: robot.name, base: robot.robot, parent: null, state: "done", why: null, until: { gen: 40, at: null }, started: at, changed: iso(Date.parse(at) + hourMs), perMinute: 30, memory: 300, pinged: null, run }, { read: (text) => robotRuns.readRecord(JSON.parse(text)) });
  }

  const forge = await from("forge/store.js");
  const { emptyDesign } = await from("forge/model.js");
  const design = (parts) => ({ ...emptyDesign(), parts: upto(parts).map((index) => ({ id: `p${index + 1}`, name: `Part ${index + 1}`, colour: "blue", at: [index * 12, 0, 0], turn: [0, 0, 0], shape: { kind: "box", size: [10, whole(4, 40), whole(4, 40)] }, does: "Holds the next one up" })) });
  const designs = upto(32).map((index) => ({ id: hex(8), name: title(index), rev: whole(1, 80), changed: some(), by: pick(["phone", "jarvis"]), design: design(whole(6, 30)) }));
  put("data/forge.json", { designs, open: designs[0].id }, { rows: designs.length, read: forge.readForgeFile, count: (read) => read.designs.length });
  const ideas = await from("forge/ideas.js");
  put("data/forge-ideas.json", { v: 1, request: "A small bracket for a lamp", changed: some(), nodes: upto(40).map((index) => ({ id: `n${index + 1}`, parent: index === 0 ? null : `n${whole(1, index)}`, name: title(index), why: "It holds the lamp and prints flat", design: design(8) })) }, { read: (text) => ideas.readTree(JSON.parse(text)) });

  const circuits = await from("circuits/store.js");
  const { starters } = await from("circuits/starters.js");
  const drawn = upto(26).map((index) => ({ id: hex(8), name: title(index), rev: whole(1, 90), changed: some(), by: "phone", circuit: starters[index % starters.length].circuit }));
  put("data/circuits.json", { circuits: drawn, open: drawn[0].id, lessons: [] }, { rows: drawn.length, read: circuits.readCircuitsFile, count: (read) => read.circuits.length });
  const pc = await from("pc/store.js");
  const { emptyBuild } = await from("pc/model.js");
  const pcs = upto(8).map((index) => ({ id: hex(8), name: title(index), rev: whole(1, 40), changed: some(), by: "phone", build: emptyBuild() }));
  put("data/pc.json", { builds: pcs, open: pcs[0].id, lessons: [] }, { rows: pcs.length, read: pc.readPcFile, count: (read) => read.builds.length });
  const studio = await from("gadgetstudio/store.js");
  const { example: exampleGadget } = await from("gadgetstudio/test-kit.js");
  put("data/gadget-studio.json", { v: 1, gadgets: upto(12).map((index) => { const called = title(index); return { id: hex(8), name: called, rev: whole(1, 9), changed: some(), by: "phone", gadget: exampleGadget(called) }; }) }, { read: studio.readGadgetsFile });
  put("data/gadget-robots.json", { v: 1, gadgets: upto(2).map((index) => { const called = title(index); return { id: hex(8), name: called, rev: whole(1, 9), changed: some(), by: "phone", gadget: exampleGadget(called, ["wheels", "phone"]) }; }) }, { read: studio.readGadgetsFile });
  const explainer = await from("explainer/store.js");
  const { example: exampleFilm } = await from("explainer/test-kit.js");
  put("data/explainer.json", { v: 1, explanations: upto(16).map((index) => { const called = title(index); return { id: hex(8), name: called, rev: whole(1, 9), changed: some(), by: "phone", explanation: { ...exampleFilm(called, upto(8).map(() => say(1))), from: { design: { ...design(24), parts: [{ ...design(1).parts[0], id: "arm" }, ...design(24).parts] } } } }; }) }, { read: explainer.readExplanationsFile });

  const simple = [
    ["data/countdowns.json", "countdowns/countdowns.js", "readCountdownFile", () => ({ countdowns: upto(15).map((index) => ({ id: hex(8), name: title(index), date: zDay(now + whole(2, 300) * dayMs), createdAt: some() })) })],
    ["data/lists.json", "lists/lists.js", "readListsFile", () => ({ lists: ["shopping", "jobs", "gifts", "films", "packing"].map((list) => ({ name: list, items: upto(30).map((index) => ({ id: hex(8), text: name(index), at: some() })) })) })],
    ["data/print-list.json", "printlist/printlist.js", "readPrintListFile", () => ({ items: upto(80).map((index) => ({ id: hex(8), text: name(index), at: some(), note: index % 3 === 0 ? say(1) : null, done: index < 60 ? some() : null, model: null })) })],
    ["data/phone-inbox.json", "inbox/inbox.js", "readInboxFile", () => ({ items: upto(18).map((index) => ({ id: hex(8), from: pick(["jarvis", "claude"]), title: title(index), text: say(16), at: iso(now - index * 8 * hourMs - minuteMs) })) })],
    ["data/shared.json", "shared/shared.js", "readSharedFile", () => ({ items: upto(95).map((index) => ({ id: hex(8), title: title(index), text: say(2), link: `https://example.com/thing/${index}`, print: false, at: some() })) })],
    ["data/parts.json", "parts/drawer.js", "readPartsFile", () => ({ parts: upto(220).map((index) => ({ id: hex(8), name: title(index), code: null, count: whole(0, 60), want: chance(0.2) ? whole(1, 20) : null, place: `Box ${whole(1, 9)}`, deal: null, added: some(), changed: some() })) })],
    ["data/five-a-side.json", "fiveaside/scores.js", "readScoresFile", () => ({ games: upto(Math.floor(days / 7)).map((index) => { const at = now - (index + 1) * 7 * dayMs; return { day: zDay(at), us: whole(0, 12), them: whole(0, 12), at: iso(at) }; }).reverse() })],
    ["data/dogs.json", "dogs/log.js", "readDogFile", () => ({ entries: upto(40).map((index) => ({ what: pick(["fed", "walked"]), at: iso(now - (40 - index) * 4 * hourMs), by: "phone" })) })],
    ["data/cant-do.json", "cantdo/cantdo.js", "readCantDoFile", () => ({ sentAt: iso(now - hourMs), lines: upto(28).map((index) => ({ asked: `can you ${name(index)}`, kind: "cant", times: whole(1, 9), last: zDay(now - index * dayMs), said: null, built: null })) })],
    ["data/deliveries.json", "deliveries/deliveries.js", "readStored", () => ({ deliveries: upto(14).map((index) => ({ id: hex(8), shop: "Example shop", ref: null, item: name(index), status: "on its way", day: null, lastDay: null, at: iso(now - index * 3 * hourMs - hourMs), since: iso(now - index * 3 * hourMs - 2 * dayMs), messages: [hex(16)] })), seen: upto(380).map((index) => ({ key: hex(16), at: iso(now - (380 - index) * 100 * minuteMs) })) })],
    ["data/reminders.json", "reminders/reminders.js", "readKept", () => ({ seq: 900, reminders: upto(44).map((index) => { const at = iso(now + whole(1, 90) * dayMs); return { id: hex(8), text: `Check the ${name(index)}`, kind: "reminder", mode: null, first: at, at, repeat: pick([null, "daily", "weekly"]), urgent: false, snoozedTo: null, firedAt: null, createdAt: some() }; }), due: [] })],
    ["data/routines.json", "routines/routines.js", "readRoutineFile", () => ({ routines: upto(14).map((index) => ({ id: hex(8), name: name(index), steps: ["lights off", "play some music", "what's the weather"], createdAt: some() })) })],
    ["data/train-explorer/platforms.json", "trainexplorer/platforms.js", "readPlatformsFile", () => ({ slots: Object.fromEntries(upto(480).map(() => [hex(20), upto(10).map((index) => ({ day: zDay(now - (10 - index) * 3 * dayMs), platform: String(whole(1, 17)) }))])) })],
    ["data/daymap/tally.json", "daymap/tally.js", "readTally", () => Object.fromEntries(lastDays(31).map((day) => [day, { jarvis: upto(25).map(() => whole(0, 12)), pages: upto(25).map(() => whole(0, 60)), songs: upto(25).map(() => whole(0, 15)), lastSong: null }]))],
    ["data/month-tally.json", "wall/month-tally.js", "readMonthTally", () => ({ since: zDay(since), days: Object.fromEntries(lastDays(30).map((day) => [day, { mornings: 1, trains: whole(1, 6), reminders: whole(1, 9) }])) })],
    ["data/patterns.json", "patterns/patterns.js", "readKept", () => ({ since: zDay(now - 14 * dayMs), seq: events.firstSeq(dayOf(now)) + 320, days: Object.fromEntries(lastDays(14).map((day) => [day, { bedtime: null, snoozes: {}, trains: whole(0, 9), backupsOk: 1, backupsFailed: 0 }])), offers: [] })],
    ["data/page-review.json", "pagereview/review.js", "readReviewFile", () => ({ pages: Object.fromEntries(["trains", "music", "server", "games", "devices"].map((id) => [id, { pile: "finished", note: null, at: some() }])) })],
    ["data/projects/making.json", "projects/making.js", "readMakings", () => ({ v: 1, projects: upto(24).map((index) => ({ id: hex(8), name: title(index), next: null, notes: say(6), made: some(), changed: some(), links: [] })) })],
  ];
  const leftOut = [];
  for (const [path, module, reader, make] of simple) {
    const kit = await from(module);
    const value = make();
    if (value === null || typeof kit[reader] !== "function") {
      leftOut.push(path);
      continue;
    }
    try {
      put(path, value, { read: kit[reader] });
    } catch (error) {
      leftOut.push(`${path}: ${error.message}`);
      rmSync(join(root, path), { force: true });
    }
  }

  const forecast = await from("forecast/forecast.js");
  for (const day of lastDays(30)) {
    const lines = upto(24).flatMap((hour) => forecast.leads.map((lead) => { const at = Date.parse(`${day}T${String(hour).padStart(2, "0")}:00:00.000Z`); return JSON.stringify({ t: "f", made: iso(at - lead * hourMs), hour: iso(at), lead, openmeteo: { temp: whole(-2, 18), rain: whole(0, 100) }, metoffice: { temp: whole(-2, 18), rain: whole(0, 100) } }); }));
    put(`data/forecast/${day}.jsonl`, `${lines.join("\n")}\n`, { rows: lines.length, read: (text) => text.split("\n").filter(Boolean).map(forecast.readLine), count: (read) => read.filter((one) => one !== null).length });
  }

  const canvas = await from("canvas/claude-pages.js");
  for (const index of upto(28)) {
    const id = `made-up-${index + 1}`;
    const at = some();
    const file = `kept.claude-code.${id}.json`;
    put(`data/canvas/pages/${file}`, { version: 1, state: "kept", from: "claude-code", id, made: at, keptAt: iso(Date.parse(at) + hourMs), key: hex(24), page: { version: 1, kind: "page", id, title: title(index), from: "claude-code", showOn: ["phone"], seconds: 60, private: true, body: { type: "explainer", summary: say(1), messages: [], html: `<main><h1>${title(index)}</h1>${upto(60).map(() => `<p>${say(4)}</p>`).join("")}</main>` } } }, { read: (text) => canvas.readStored(text, file) });
  }

  const jobs = ["rebuild-api", "run-tests", "pull-images"];
  for (const at of inOrder(20)) {
    const id = hex(16);
    put(`chores/results/${id}.json`, { id, state: "done", job: pick(jobs), exit: 0, timedOut: false, seconds: whole(30, 900), startedAt: at, endedAt: iso(Date.parse(at) + 10 * minuteMs), limitSeconds: 3600, why: null });
    put(`chores/results/${id}.out`, `${upto(300).map(() => say(1)).join("\n")}\n`);
  }
  for (const at of inOrder(90)) put(`memory/inbox/${zDay(Date.parse(at))}-${word(6)}-${word(8)}.md`, `# ${title(whole(0, 99))}\n\n${say(12)}\n`);
  put("brain/README.md", "# The made-up brain\n");
  put("brain/index.md", `# Index\n\n${upto(200).map((index) => `- ${title(index)}`).join("\n")}\n`);
  for (const index of upto(260)) put(`brain/notes/${word(5)}-${index}.md`, `# ${title(index)}\n\n${upto(6).map(() => say(5)).join("\n\n")}\n`);
  for (const index of upto(14)) put(`brain/projects/project-${index + 1}.md`, `# ${title(index)}\n\n## Next\n\n- ${name(index)}\n\n${upto(8).map(() => say(5)).join("\n\n")}\n`);
  put("brain/roadmap.md", `# Roadmap\n\n${upto(60).map((index) => `- [${index % 3 === 0 ? " " : "x"}] ${title(index)}`).join("\n")}\n`);
  const timeline = await from("wall/timeline.js");
  for (const [index, at] of inOrder(360).entries()) {
    const number = String(index + 1).padStart(4, "0");
    const called = title(index);
    const file = `${number}-made-up-${index + 1}.md`;
    put(`decisions/${file}`, `# ${number}. ${called}\n\n- Date: ${at.slice(0, 10)}\n- Status: accepted\n\n${upto(20).map(() => say(5)).join("\n\n")}\n`, { read: (text) => timeline.readRecord(file, text) });
  }
  put("var/log/wifi-watchdog/reconnects.log", upto(120).map((index) => `${iso(since + index * dayMs)} reconnected\n`).join(""));
  put("expiry/items.json", { items: upto(16).map((index) => ({ name: title(index), date: zDay(now + whole(20, 700) * dayMs) })) });
  put("data/patches/log.jsonl", upto(180).map((index) => `${JSON.stringify({ at: iso(since + index * dayMs).replace(/\.\d{3}Z$/, "Z"), batch: `made-up-${index}`, result: "ok", from: 700 + index * 2, to: 701 + index * 2 })}\n`).join(""));

  if (tokens !== null) {
    const auth = await from("auth/sessions.js");
    const labels = [auth.labelFor("Mozilla/5.0 (Linux; Android 16) Chrome/140 Mobile")];
    put("data/sessions.json", { version: 1, token: auth.tokenFingerprint(tokens.hub), sessions: upto(8).map(() => ({ key: hex(64), label: labels[0], createdAt: iso(now - 40 * dayMs), lastSeenAt: iso(now - whole(1, 200) * hourMs) })) }, { read: auth.readStore });
    const before = iso(since);
    put("google/tokens.json", { accounts: [{ id: "a", label: null, refreshToken: "lab-google-refresh-token", scopes: ["https://www.googleapis.com/auth/calendar.readonly", "https://www.googleapis.com/auth/gmail.modify"], signedInAt: before, refreshedAt: null }] });
    put("spotify/tokens.json", { refreshToken: "lab-spotify-refresh-token", scopes: ["user-read-playback-state", "user-modify-playback-state", "user-read-currently-playing"], signedInAt: before, refreshedAt: null });
  }
  return { root, now, files, leftOut, bytes: files.reduce((sum, one) => sum + one.bytes, 0) };
}

const asked = Object.fromEntries(process.argv.slice(2).map((one) => /^--([a-z-]+)(?:=(.*))?$/.exec(one)).filter(Boolean).map((one) => [one[1], one[2] ?? "on"]));
if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const stop = (why) => {
    process.stderr.write(`the made-up data: ${why}\n`);
    process.exit(2);
  };
  const why = whyNotHere();
  if (why !== null) stop(why);
  if (asked.out === undefined || asked.out === "" || asked.out === "on") stop("say which folder after --out=");
  const { tokens } = await import("../week/settings.mjs");
  const now = asked.now === undefined ? Date.parse(defaultNow) : asked.now === "real" ? Date.now() : Date.parse(asked.now);
  const made = await makeData({ out: asked.out, now, months: Number(asked.months ?? 6), seed: Number(asked.seed ?? 1), tokens }).catch((error) => stop(error.message));
  process.stdout.write(`${made.files.length} files, ${Math.round(made.bytes / 1e5) / 10} MB, in ${made.root}, as they'd be on ${new Date(made.now).toISOString()}\n`);
  for (const one of [...made.files].sort((a, b) => b.bytes - a.bytes).slice(0, 12)) process.stdout.write(`  ${String(Math.round(one.bytes / 1000)).padStart(6)} KB  ${one.path}${one.rows === null ? "" : `, ${one.rows} rows`}\n`);
  for (const one of made.leftOut) process.stdout.write(`  left out: ${one}\n`);
}
