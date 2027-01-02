// @ts-check
import { wallPages } from "./place-map.js";

/**
 * @typedef {import("./sections.js").Route} Route
 * @typedef {import("./place-map.js").Lead} Lead
 * @typedef {{ name: string, kick: string, big: string, sub: string, facts: [string, string][], bad: boolean, art: string | null }} Head
 * @typedef {{ name: string, line: string, bad: boolean, art: string, route: Route | null, act: string, kind: string }} Need
 * @typedef {{ tone: string, what: string, since: string, tab?: string }} Note
 * @typedef {{ leads: Map<string, Lead>, heads: Map<string, Head>, opens: string, lights: string, needs: Need[], known: Need[], asked: boolean }} Leads
 */

export const factsMost = 3;
export const forHim = ["claude", "bins", "reminder", "jarvis", "patches"];

/** @type {Readonly<Record<string, { art: string, route: Route | null, act: string }>>} */
export const noteGoes = {
  server: { art: "serverbad", route: { page: "health", view: null }, act: "See why" },
  alerts: { art: "health", route: { page: "health", view: null }, act: "See why" },
  backup: { art: "rack", route: { page: "health", view: null }, act: "See why" },
  print: { art: "printer", route: { page: "workshop", view: "print" }, act: "The print" },
  timer: { art: "steps", route: { page: "lists", view: "reminders" }, act: "Reminders" },
  reminder: { art: "folder", route: { page: "lists", view: "reminders" }, act: "Reminders" },
  bins: { art: "kerb", route: { page: "bins", view: null }, act: "The bins" },
  parcels: { art: "van", route: { page: "deliveries", view: null }, act: "Parcels" },
  train: { art: "train", route: { page: "travel", view: "now" }, act: "Your train" },
  claude: { art: "ask", route: { page: "jarvis", view: "claude" }, act: "Open Claude" },
  jarvis: { art: "ask", route: null, act: "" },
  countdown: { art: "calendar", route: { page: "lists", view: "countdowns" }, act: "Countdowns" },
  patches: { art: "updates", route: { page: "jarvis", view: "inbox" }, act: "See them" },
};

/** @type {Readonly<Record<string, string>>} */
export const headTabs = { day: "next", travel: "train", workshop: "print", more: "server", weather: "outside" };

/** @returns {Leads} */
export const nothingYet = () => ({ leads: new Map(), heads: new Map(), opens: "", lights: "", needs: [], known: [], asked: false });

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (/** @type {unknown} */ value) => typeof value === "string";

/**
 * @param {unknown} body
 * @param {string} name
 * @returns {{ is: string, head: Head } | null}
 */
function headOf(body, name) {
  if (!isObject(body) || !isText(body.kick) || !isText(body.big) || !isText(body.sub) || !isText(body.state)) return null;
  const facts = /** @type {[string, string][]} */ ((Array.isArray(body.rows) ? body.rows : []).filter((row) => Array.isArray(row) && isText(row[0]) && isText(row[1])).slice(0, factsMost).map(([name, says]) => [name, says]));
  const draw = isObject(body.draw) ? body.draw : {};
  const art = draw.thing !== "outside" ? null : Number(draw.wet) > 0 ? "rain" : draw.sun === true ? "sun" : "cloud";
  return { is: String(body.state), head: { name, kick: String(body.kick), big: String(body.big), sub: String(body.sub), facts, bad: body.tone === "bad", art } };
}

/**
 * @param {Note} note
 * @returns {Need}
 */
function needOf(note) {
  const goes = noteGoes[note.tab ?? ""];
  return { name: note.what, line: note.since, bad: note.tone === "bad", art: goes?.art ?? "ask", route: goes?.route ?? null, act: goes?.act ?? "", kind: note.tab ?? "" };
}

/**
 * @param {unknown} places
 * @param {unknown} home
 * @returns {Leads}
 */
export function readLeads(places, home) {
  const got = nothingYet();
  const guest = !isObject(places) || places.guest !== false;
  /** @type {Map<string, Lead>} */
  const walls = new Map();
  if (isObject(places) && Array.isArray(places.places)) {
    for (const place of places.places) {
      if (!isObject(place) || !Array.isArray(place.tiles)) continue;
      for (const tile of place.tiles) if (isObject(tile) && isText(tile.id) && Array.isArray(tile.says) && isText(tile.says[0])) walls.set(String(tile.id), { says: String(tile.says[0]), bad: tile.bad === true });
    }
  }
  if (isObject(places) && isObject(places.mail) && isObject(places.mail.says)) got.lights = String(places.mail.says.lights ?? "");
  for (const [page, wall] of Object.entries(wallPages)) {
    const lead = walls.get(wall);
    if (lead !== undefined) got.leads.set(page, lead);
  }
  if (!isObject(home) || !isObject(home.home) || !Array.isArray(home.home.tabs)) return got;
  got.opens = String(home.home.opens ?? "");
  for (const tab of home.home.tabs) {
    const read = isObject(tab) && isText(tab.id) ? headOf(tab.body, String(tab.name ?? "")) : null;
    if (read !== null && read.is !== "failed" && read.is !== "waiting" && read.is !== "off") got.heads.set(String(tab.id), read.head);
  }
  if (guest || home.home.guest !== false || !Array.isArray(home.notes)) return got;
  const notes = /** @type {Note[]} */ (home.notes.filter((note) => isObject(note) && isText(note.what) && isText(note.since)));
  const his = (/** @type {Note} */ note) => note.tone === "bad" || forHim.includes(note.tab ?? "");
  got.asked = true;
  got.needs = notes.filter(his).map(needOf);
  got.known = notes.filter((note) => !his(note)).map(needOf);
  return got;
}

export const leadsOldMs = 90_000;

/**
 * @param {{ fetch: (path: string) => Promise<Response>, heard: (leads: Leads) => void, clock?: () => number }} deps
 */
export function createLeads({ fetch, heard, clock = Date.now }) {
  let now = nothingYet();
  let turn = 0;
  let gotAt = -Infinity;
  /** @param {string} path @returns {Promise<{ status: number, reply: unknown }>} */
  const ask = async (path) => {
    const response = await fetch(path).catch(() => null);
    return { status: response?.status ?? 0, reply: response?.ok === true ? await response.json().catch(() => null) : null };
  };
  const forget = () => {
    turn += 1;
    now = nothingYet();
    heard(now);
  };
  return {
    now: () => now,
    forget,
    serverUnsure() {
      now = { ...now, heads: new Map([...now.heads].filter(([tab]) => tab !== headTabs.more)), leads: new Map([...now.leads].filter(([page]) => page !== "more")) };
      heard(now);
    },
    async read() {
      const mine = ++turn;
      const [places, home] = await Promise.all([ask("/api/wall/look/places"), ask("/api/wall/look/home")]);
      if (mine !== turn) return;
      if (places.status === 423 || home.status === 423) return forget();
      if (places.reply === null && home.reply === null) return clock() - gotAt >= leadsOldMs && now.asked ? forget() : undefined;
      gotAt = clock();
      now = readLeads(places.reply, home.reply);
      heard(now);
    },
  };
}
