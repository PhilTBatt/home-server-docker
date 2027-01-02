// @ts-check

/**
 * @typedef {"window" | "tv" | "server" | "printer"} LiveKind
 * @typedef {{ light: number, top: string, bottom: string, stars: boolean, words: string }} LiveSky
 * @typedef {{ state: "on" | "off" | "unknown", title: string, under: string }} LiveTv
 * @typedef {{ state: "good" | "warn" | "bad" | "unknown", words: string }} LiveServer
 * @typedef {{ state: "printing" | "idle" | "paused" | "problem" | "off" | "unknown", percent: number | null, words: string }} LivePrinter
 * @typedef {{ guest: boolean, at: string, sky: LiveSky | null, tv: LiveTv | null, server: LiveServer | null, printer: LivePrinter | null }} RoomLive
 * @typedef {import("./room-twin.js").RoomColours} RoomColours
 * @typedef {import("./room-twin.js").Item} Item
 * @typedef {{ room: RoomColours | null, layouts: Record<string, Record<string, string>> }} RoomLooks
 * @typedef {{ room: RoomColours | null, items: Record<string, string> }} WallLooks
 * @typedef {"on" | "off" | "bad" | "unknown"} LiveTone
 * @typedef {{ now: string, more: string, short: string, tone: LiveTone }} LiveWords
 * @typedef {{ kind: LiveKind, name: string, words: string, tone: LiveTone, page: string | null }} LiveRow
 */

export const liveEveryMs = 10_000;
export const liveOldMs = 30_000;
export const liveUnread = "What's on can't be read just now. Trying again...";
export const makeLiveSays = "Call a box or a screen TV, Server or Printer and it shows what the real one is doing.";
/** @type {LiveKind[]} */
export const liveKinds = ["tv", "server", "printer", "window"];
/** @type {Record<LiveKind, string>} */
export const liveNames = { tv: "TV", server: "Server", printer: "Printer", window: "Window" };
/** @type {Record<LiveKind, { href: string, words: string, wall: string | null }>} */
export const roomDoors = {
  tv: { href: "/#wall/screens", words: "Open the TV's buttons", wall: null },
  server: { href: "/#health", words: "Open the server's health", wall: "server" },
  printer: { href: "/#workshop/print", words: "Open the printer", wall: "printer" },
  window: { href: "/#weather", words: "Open the weather", wall: "weather" },
};
/** @type {Record<string, string>} */
export const roomDoorTitles = { server: "Server", printer: "The printer", weather: "Weather" };
/** @type {Record<LiveKind, { now: string, more: string }>} */
export const notLive = {
  tv: { now: "The hub has no TV paired yet.", more: "Put yours in PROJECTOR_TVS in api/.env, then pair it on the Screens page." },
  server: { now: "The hub can't see how the server is doing.", more: "It shows here once the hub has checked itself." },
  printer: { now: "The hub has no printer set up yet.", more: "Set PRINTER to on in api/.env, and this one shows what it's printing." },
  window: { now: "The hub doesn't know how light it is outside.", more: "It shows here once the hub knows where the sun is." },
};
/** @type {LiveWords} */
export const notKnown = { now: "What it's doing isn't known just now.", more: "", short: "not known", tone: "unknown" };
/** @type {RoomColours} */
export const usualRoom = { floor: "#8f7c68", walls: "#c3c7d1", ceiling: "#eeece7" };

const hidden = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/;
const neverLive = ["speaker", "lamp", "door", "rug", "bed", "sofa", "chair", "plant"];
const named = ["box", "screen"];
const furnitureFor = /\b(?:tv|telly|television|server|printer)[ -]+(?:stand|unit|table|shelf|shelves|cabinet|drawers?|cupboard|desk|rack)s?\b/i;
const furniture = /\b(?:stand|unit|table|shelf|shelves|cabinet|drawers?|cupboard|desk)\b/i;
/** @type {[LiveKind, RegExp][]} */
const liveWordsIn = [["tv", /\b(?:tv|telly|television)\b/i], ["server", /\bserver\b/i], ["printer", /\bprinter\b/i]];
/** @type {[string, RegExp][]} */
const shapesIn = [...liveWordsIn, ["monitor", /\bmonitors?\b/i], ["pullup", /\bpull[ -]?up bar\b|\bgym\b/i], ["basket", /\bbasket\b/i], ["rack", /\bshoe rack\b/i], ["mirror", /\bmirror\b/i]];
const tvStates = ["on", "off", "unknown"];
const serverStates = ["good", "warn", "bad", "unknown"];
const printerStates = ["printing", "idle", "paused", "problem", "off", "unknown"];

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @param {number} most
 * @returns {value is string}
 */
function isWords(value, most) {
  return typeof value === "string" && [...value].length <= most && !hidden.test(value);
}

/**
 * @param {unknown} value
 * @returns {value is string}
 */
export function isColour(value) {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
}

/**
 * @param {unknown} value
 * @returns {value is RoomColours}
 */
export function isRoomColours(value) {
  return isObject(value) && isColour(value.floor) && isColour(value.walls) && isColour(value.ceiling);
}

/**
 * @param {unknown} value
 * @returns {value is Record<string, string>}
 */
export function isItemColours(value) {
  return isObject(value) && Object.keys(value).length <= 60 && Object.entries(value).every(([id, colour]) => /^[a-z0-9]{1,12}$/.test(id) && isColour(colour));
}

/**
 * @param {unknown} value
 * @returns {value is LiveSky}
 */
function isSky(value) {
  return isObject(value) && typeof value.light === "number" && value.light >= 0 && value.light <= 1 && isColour(value.top) && isColour(value.bottom) && typeof value.stars === "boolean" && isWords(value.words, 60);
}

/**
 * @param {unknown} value
 * @returns {value is LiveTv}
 */
function isTv(value) {
  return isObject(value) && tvStates.includes(String(value.state)) && isWords(value.title, 40) && isWords(value.under, 40);
}

/**
 * @param {unknown} value
 * @returns {value is LiveServer}
 */
function isServer(value) {
  return isObject(value) && serverStates.includes(String(value.state)) && isWords(value.words, 60);
}

/**
 * @param {unknown} value
 * @returns {value is LivePrinter}
 */
function isPrinter(value) {
  return isObject(value) && printerStates.includes(String(value.state)) && (value.percent === null || (typeof value.percent === "number" && value.percent >= 0 && value.percent <= 100)) && isWords(value.words, 60);
}

/**
 * @param {unknown} value
 * @returns {RoomLive | null}
 */
export function readRoomLive(value) {
  if (!isObject(value) || typeof value.guest !== "boolean" || typeof value.at !== "string" || value.at.length > 30 || Number.isNaN(Date.parse(value.at))) return null;
  const { guest, at, sky, tv, server, printer } = value;
  if (!(sky === null || isSky(sky)) || !(tv === null || isTv(tv)) || !(server === null || isServer(server)) || !(printer === null || isPrinter(printer))) return null;
  return { guest, at, sky, tv: guest ? null : tv, server: guest ? null : server, printer: guest ? null : printer };
}

/**
 * @param {unknown} value
 * @returns {RoomLooks}
 */
export function readLooks(value) {
  if (!isObject(value)) return { room: null, layouts: {} };
  const layouts = isObject(value.layouts) ? Object.entries(value.layouts).slice(0, 8) : [];
  return { room: isRoomColours(value.room) ? value.room : null, layouts: Object.fromEntries(layouts.flatMap(([id, items]) => (/^[0-9a-f]{8}$/.test(id) && isItemColours(items) ? [[id, items]] : []))) };
}

/**
 * @param {unknown} value
 * @returns {WallLooks}
 */
export function readWallLooks(value) {
  if (!isObject(value)) return { room: null, items: {} };
  return { room: isRoomColours(value.room) ? value.room : null, items: isItemColours(value.items) ? value.items : {} };
}

/**
 * @param {Record<string, string> | undefined} colours
 * @param {string} item
 * @returns {string | null}
 */
export function colourOf(colours, item) {
  return colours !== undefined && Object.hasOwn(colours, item) ? colours[item] : null;
}

/**
 * @param {RoomLooks} looks
 * @param {string} layout
 * @param {string} item
 * @param {string | null} colour
 * @returns {RoomLooks}
 */
export function withColour(looks, layout, item, colour) {
  const { [item]: _was, ...rest } = looks.layouts[layout] ?? {};
  return { ...looks, layouts: { ...looks.layouts, [layout]: colour === null ? rest : { ...rest, [item]: colour } } };
}

/**
 * @param {Pick<Item, "kind" | "name">} item
 * @param {Pick<Item, "kind" | "name">[]} [items]
 * @returns {LiveKind | null}
 */
export function liveOf(item, items = []) {
  if (item.kind === "window") return "window";
  if (neverLive.includes(item.kind)) return null;
  if (item.name.trim() === "") return item.kind === "screen" && items.filter((one) => one.kind === "screen").length === 1 ? "tv" : null;
  if ((named.includes(item.kind) ? furnitureFor : furniture).test(item.name)) return null;
  return liveWordsIn.find(([, words]) => words.test(item.name))?.[0] ?? null;
}

/**
 * @param {Pick<Item, "kind" | "name">} item
 * @returns {string}
 */
export function shapeOf(item) {
  if (!named.includes(item.kind) || furnitureFor.test(item.name)) return item.kind;
  return shapesIn.find(([, words]) => words.test(item.name))?.[0] ?? item.kind;
}

/**
 * @param {LiveKind | null} kind
 * @param {RoomLive | null | undefined} live
 * @returns {import("./room-twin.js").SceneLive | null}
 */
export function sceneLive(kind, live) {
  if (kind === null || live === undefined) return null;
  if (kind === "window") return live === null || live.sky === null ? null : { is: "window" };
  if (live === null) return kind === "tv" ? { is: "tv", state: "unknown", title: "", under: "" } : kind === "server" ? { is: "server", state: "unknown" } : { is: "printer", state: "unknown", percent: null };
  if (kind === "tv") return live.tv === null ? null : { is: "tv", state: live.tv.state === "unknown" && live.tv.title !== "" ? "on" : live.tv.state, title: live.tv.title, under: live.tv.under };
  if (kind === "server") return live.server === null ? null : { is: "server", state: live.server.state };
  return live.printer === null ? null : { is: "printer", state: live.printer.state, percent: live.printer.percent === null ? null : Math.round(live.printer.percent) };
}

/**
 * @param {RoomLive | null | undefined} live
 * @returns {import("./room-twin.js").SceneSky | null}
 */
export function sceneSky(live) {
  if (live === null || live === undefined || live.sky === null) return null;
  const { light, top, bottom, stars } = live.sky;
  return { light: Math.round(light * 20) / 20, top, bottom, stars };
}

/**
 * @param {string} words
 * @returns {string}
 */
function sentence(words) {
  const said = words.trim();
  return `${said.charAt(0).toUpperCase()}${said.slice(1)}${/[.!?]$/.test(said) ? "" : "."}`;
}

/**
 * @param {string} words
 * @returns {string}
 */
function inLine(words) {
  const said = words.trim().replace(/[.]$/, "");
  return /^[A-Z](?:[a-z]| )/.test(said) ? `${said.charAt(0).toLowerCase()}${said.slice(1)}` : said;
}

/**
 * @param {LiveTv} tv
 * @returns {LiveWords}
 */
function tvWords(tv) {
  if (tv.state === "unknown") return tv.title === "" ? { now: "Whether it's on isn't known.", more: "", short: "not known", tone: "unknown" } : { now: `The wall is showing ${tv.title}.`, more: "The TV hasn't told the hub itself that it's on.", short: inLine(tv.title), tone: "on" };
  if (tv.state === "off") return { now: "Off.", more: "", short: "off", tone: "off" };
  return { now: tv.title === "" ? "On." : `On. The wall is showing ${tv.title}.`, more: tv.under === "" ? "" : `Playing: ${sentence(tv.under)}`, short: tv.title === "" ? "on" : `on, ${tv.title}`, tone: "on" };
}

/**
 * @param {LiveServer} server
 * @returns {LiveWords}
 */
function serverWords(server) {
  if (server.state === "unknown") return { now: server.words === "" ? "How it's doing isn't known." : sentence(server.words), more: "", short: "not known", tone: "unknown" };
  const words = server.words !== "" ? server.words : server.state === "good" ? "All good" : "Something needs a look";
  return { now: sentence(words), more: "", short: inLine(words), tone: server.state === "good" ? "on" : "bad" };
}

/**
 * @param {LivePrinter} printer
 * @returns {LiveWords}
 */
function printerWords(printer) {
  const done = printer.percent === null ? "" : `, ${Math.round(printer.percent)}%`;
  /** @type {Record<LivePrinter["state"], { now: string, short: string, tone: LiveTone }>} */
  const usual = {
    printing: { now: `Printing${done}`, short: `printing${done}`, tone: "on" },
    idle: { now: "Nothing printing", short: "nothing printing", tone: "off" },
    paused: { now: `Paused${done}`, short: `paused${done}`, tone: "bad" },
    problem: { now: "It needs a look", short: "needs a look", tone: "bad" },
    off: { now: "Off", short: "off", tone: "off" },
    unknown: { now: "What it's doing isn't known", short: "not known", tone: "unknown" },
  };
  const { now, short, tone } = usual[printer.state];
  return { now: sentence(printer.words === "" ? now : printer.words), more: printer.words === "" || printer.percent === null ? "" : `${Math.round(printer.percent)}% done.`, short, tone };
}

/**
 * @param {LiveKind} kind
 * @param {RoomLive | null} live
 * @returns {LiveWords}
 */
export function liveWords(kind, live) {
  if (live === null) return notKnown;
  if (live.guest && kind !== "window") return { now: "Hidden while guests are here.", more: "", short: "hidden", tone: "unknown" };
  const none = { ...notLive[kind], short: "not set up", tone: /** @type {LiveTone} */ ("unknown") };
  if (kind === "tv") return live.tv === null ? none : tvWords(live.tv);
  if (kind === "server") return live.server === null ? none : serverWords(live.server);
  if (kind === "printer") return live.printer === null ? none : printerWords(live.printer);
  if (live.sky === null) return none;
  const words = live.sky.words === "" ? (live.sky.light < 0.1 ? "Dark outside" : "Light outside") : live.sky.words;
  return { now: sentence(words), more: "", short: inLine(words), tone: live.sky.light < 0.1 ? "off" : "on" };
}

/**
 * @param {LiveKind} kind
 * @param {RoomLive | null} live
 * @returns {boolean}
 */
export function hasSource(kind, live) {
  if (live === null) return true;
  return (kind === "window" ? live.sky : live[kind]) !== null;
}

/**
 * @param {Item[]} items
 * @param {RoomLive | null} live
 * @returns {LiveRow[]}
 */
export function liveRows(items, live) {
  const there = new Set(items.map((item) => liveOf(item, items)));
  return liveKinds.filter((kind) => there.has(kind) && hasSource(kind, live)).map((kind) => {
    const { short, tone } = liveWords(kind, live);
    return { kind, name: liveNames[kind], words: short, tone, page: roomDoors[kind].wall };
  });
}
